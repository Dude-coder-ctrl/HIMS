from datetime import UTC, datetime
from decimal import Decimal
from typing import Annotated
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.api.dependencies import DbSession, require_roles
from app.api.routes.inventory import _audit
from app.models import (BoardSurvey, Department, DepartmentReturn,
                        DepartmentReturnLine, Attachment, InventoryBalance,
                        InventoryTransaction, Item, User)
from app.schemas.returns_survey import ReturnCreate, ReturnReview, SurveyCreate, SurveyTransition
from app.schemas.inventory import AttachmentResponse
from app.services.file_storage import attachment_path, save_data_url

router = APIRouter(tags=["department returns and board of survey"])


def _return_data(db, record):
    department = db.get(Department, record.department_id)
    rows = []
    for line in record.lines:
        item = db.get(Item, line.item_id)
        rows.append({"id": line.id, "item_id": line.item_id, "item_name": item.name if item else "Unknown item", "item_code": item.sku if item else "", "unit": item.unit if item else "unit", "quantity": line.quantity, "purpose": line.purpose, "classification": line.classification, "status": line.status, "reviewed_by": line.reviewed_by, "reviewed_at": line.reviewed_at})
    return {"id": record.id, "reference": record.reference, "department_id": record.department_id, "department": department.name if department else "", "submitted_by": record.submitted_by, "status": record.status, "created_at": record.created_at, "lines": rows}


def _survey_data(db, survey):
    item = db.get(Item, survey.item_id)
    files = db.scalars(select(Attachment).where(Attachment.entity_type == "board-survey", Attachment.entity_id == survey.id).order_by(Attachment.uploaded_at)).all()
    return {"id": survey.id, "reference": survey.reference, "item_id": survey.item_id, "item_name": item.name if item else "Unknown item", "item_code": item.sku if item else "", "unit": item.unit if item else "unit", "return_line_id": survey.return_line_id, "quantity": survey.quantity, "reason": survey.reason, "status": survey.status, "recorded_by": survey.recorded_by, "recorded_at": survey.recorded_at, "reviewed_by": survey.reviewed_by, "reviewed_at": survey.reviewed_at, "disposal_transaction_id": survey.disposal_transaction_id, "attachments": [AttachmentResponse(id=file.id, file_name=file.file_name, mime_type=file.mime_type, document_type=file.document_type, size_bytes=file.size_bytes, uploaded_at=file.uploaded_at, download_url=f"/api/v1/attachments/{file.id}").model_dump() for file in files]}


@router.get("/returns")
def list_returns(db: DbSession, user: Annotated[User, Depends(require_roles("head-of-stores", "storekeeper", "department-user"))], status_filter: str | None = Query(default=None, alias="status"), offset: int = Query(default=0, ge=0), limit: int = Query(default=50, ge=1, le=100)):
    query = select(DepartmentReturn).options(selectinload(DepartmentReturn.lines)).order_by(DepartmentReturn.created_at.desc())
    if user.role == "department-user":
        query = query.where(DepartmentReturn.department_id == user.department_id)
    if status_filter:
        query = query.where(DepartmentReturn.status == status_filter)
    return [_return_data(db, row) for row in db.scalars(query.offset(offset).limit(limit)).all()]


@router.post("/returns", status_code=status.HTTP_201_CREATED)
def create_return(payload: ReturnCreate, db: DbSession, user: Annotated[User, Depends(require_roles("department-user"))]):
    if not user.department_id:
        raise HTTPException(status_code=403, detail="Your account is not assigned to a department")
    if len({line.item_id for line in payload.lines}) != len(payload.lines):
        raise HTTPException(status_code=422, detail="Each item may appear once on a return")
    for line in payload.lines:
        if db.get(Item, line.item_id) is None:
            raise HTTPException(status_code=422, detail="A returned item could not be found")
    now = datetime.now(UTC)
    record = DepartmentReturn(id=str(uuid4()), reference=f"RET-{now.year}-{uuid4().hex[:8].upper()}", department_id=user.department_id, submitted_by=user.id, status="submitted", lines=[DepartmentReturnLine(id=str(uuid4()), item_id=line.item_id, quantity=line.quantity, purpose=line.purpose.strip(), classification="serviceable", status="submitted") for line in payload.lines])
    db.add(record)
    db.flush()
    _audit(db, user, "department_return.submitted", "department_return", record.id, {"reference": record.reference})
    db.commit()
    return _return_data(db, record)


@router.post("/returns/{return_id}/review")
def review_return(return_id: str, payload: ReturnReview, db: DbSession, user: Annotated[User, Depends(require_roles("head-of-stores", "storekeeper"))]):
    record = db.scalar(select(DepartmentReturn).options(selectinload(DepartmentReturn.lines)).where(DepartmentReturn.id == return_id).with_for_update())
    if record is None or record.status != "submitted":
        raise HTTPException(status_code=409, detail="This return is no longer awaiting review")
    by_id = {entry.line_id: entry for entry in payload.lines}
    if not set(by_id).issubset({line.id for line in record.lines}):
        raise HTTPException(status_code=422, detail="A returned line could not be found")
    now = datetime.now(UTC)
    for line in record.lines:
        if line.id not in by_id:
            continue
        review = by_id[line.id]
        if line.status != "submitted":
            raise HTTPException(status_code=409, detail="A return line has already been reviewed")
        classification = review.classification
        if user.role == "storekeeper" and classification != "serviceable":
            raise HTTPException(status_code=403, detail="Storekeepers can receive only serviceable items as submitted")
        if review.decision == "reject":
            line.status = "rejected"
            line.reviewed_by = user.id
            line.reviewed_at = now
            continue
        item = db.scalar(select(Item).where(Item.id == line.item_id).with_for_update())
        balance = db.scalar(select(InventoryBalance).where(InventoryBalance.item_id == line.item_id).with_for_update())
        if item is None or balance is None:
            raise HTTPException(status_code=409, detail="Returned item balance is unavailable")
        transaction = InventoryTransaction(id=str(uuid4()), reference=f"{record.reference}-{line.id[:6]}", type="return", item_id=item.id, quantity=line.quantity, unit_value=item.unit_value, occurred_at=now, posted_by=user.id, department_id=record.department_id, purpose=line.purpose, source="department-return")
        db.add(transaction)
        balance.quantity += line.quantity
        balance.value += item.unit_value * line.quantity
        line.classification = classification
        line.status = "approved"
        line.reviewed_by = user.id
        line.reviewed_at = now
        if classification == "unserviceable":
            survey = BoardSurvey(id=str(uuid4()), reference=f"BOS-{now.year}-{uuid4().hex[:8].upper()}", item_id=item.id, return_line_id=line.id, quantity=line.quantity, reason=line.purpose, status="recorded", recorded_by=user.id, recorded_at=now)
            db.add(survey)
    record.status = "approved" if all(line.status != "submitted" for line in record.lines) else "submitted"
    _audit(db, user, "department_return.reviewed", "department_return", record.id, {"line_count": len(record.lines)})
    db.commit()
    return _return_data(db, record)


@router.get("/board-surveys")
def list_surveys(db: DbSession, _user: Annotated[User, Depends(require_roles("head-of-stores", "storekeeper", "director-finance", "internal-audit"))], status_filter: str | None = Query(default=None, alias="status"), offset: int = Query(default=0, ge=0), limit: int = Query(default=50, ge=1, le=100)):
    query = select(BoardSurvey).order_by(BoardSurvey.recorded_at.desc())
    if status_filter:
        query = query.where(BoardSurvey.status == status_filter)
    return [_survey_data(db, row) for row in db.scalars(query.offset(offset).limit(limit)).all()]


@router.get("/unserviceable")
def list_unserviceable(db: DbSession, _user: Annotated[User, Depends(require_roles("head-of-stores", "storekeeper", "director-finance", "internal-audit"))], offset: int = Query(default=0, ge=0), limit: int = Query(default=50, ge=1, le=100)):
    rows = db.execute(select(DepartmentReturnLine, DepartmentReturn, Item).join(DepartmentReturn, DepartmentReturnLine.return_id == DepartmentReturn.id).join(Item, Item.id == DepartmentReturnLine.item_id).where(DepartmentReturnLine.classification == "unserviceable", DepartmentReturnLine.status == "approved").order_by(DepartmentReturnLine.reviewed_at.desc()).offset(offset).limit(limit)).all()
    return [{"id": line.id, "reference": f"UNS-{line.id[:8].upper()}", "item_id": line.item_id, "item_name": item.name, "item_code": item.sku, "unit": item.unit, "quantity": line.quantity, "reason": line.purpose, "origin_department": (db.get(Department, record.department_id).name if db.get(Department, record.department_id) else ""), "origin_return_id": record.id, "origin_return_line_id": line.id, "recorded_at": line.reviewed_at, "approved_at": line.reviewed_at, "approved_by": line.reviewed_by, "recorded_by": record.submitted_by, "survey_reserved_quantity": 0, "disposed_quantity": 0} for line, record, item in rows]


@router.post("/board-surveys", status_code=status.HTTP_201_CREATED)
def create_survey(payload: SurveyCreate, db: DbSession, user: Annotated[User, Depends(require_roles("head-of-stores"))]):
    item = db.get(Item, payload.item_id)
    if item is None:
        raise HTTPException(status_code=422, detail="Item not found")
    if payload.return_line_id:
        line = db.get(DepartmentReturnLine, payload.return_line_id)
        if line is None or line.item_id != item.id or line.classification != "unserviceable":
            raise HTTPException(status_code=422, detail="Board of Survey records must reference an unserviceable return line")
    now = datetime.now(UTC)
    survey = BoardSurvey(id=str(uuid4()), reference=f"BOS-{now.year}-{uuid4().hex[:8].upper()}", item_id=item.id, return_line_id=payload.return_line_id, quantity=payload.quantity, reason=payload.reason.strip(), status="recorded", recorded_by=user.id, recorded_at=now)
    db.add(survey)
    db.flush()
    stored_keys: list[str] = []
    try:
        for file in payload.attachments:
            key, size_bytes = save_data_url(file.file_name, file.mime_type, file.data_url)
            stored_keys.append(key)
            db.add(Attachment(id=str(uuid4()), entity_type="board-survey", entity_id=survey.id, file_name=file.file_name, mime_type=file.mime_type, document_type="survey-supporting", size_bytes=size_bytes, storage_key=key, uploaded_by=user.id))
        _audit(db, user, "board_survey.recorded", "board_survey", survey.id, {"reference": survey.reference})
        db.commit()
    except Exception:
        db.rollback()
        for key in stored_keys:
            attachment_path(key).unlink(missing_ok=True)
        raise
    return _survey_data(db, survey)


@router.post("/board-surveys/{survey_id}/transition")
def transition_survey(survey_id: str, payload: SurveyTransition, db: DbSession, user: Annotated[User, Depends(require_roles("head-of-stores"))]):
    survey = db.scalar(select(BoardSurvey).where(BoardSurvey.id == survey_id).with_for_update())
    transitions = {"recorded": "under-review", "under-review": "approved-for-disposal", "approved-for-disposal": "disposed"}
    if survey is None or transitions.get(survey.status) != payload.status:
        raise HTTPException(status_code=409, detail="This Board of Survey transition is not allowed")
    now = datetime.now(UTC)
    if payload.status == "disposed":
        item = db.scalar(select(Item).where(Item.id == survey.item_id).with_for_update())
        balance = db.scalar(select(InventoryBalance).where(InventoryBalance.item_id == survey.item_id).with_for_update())
        if item is None or balance is None or balance.quantity < survey.quantity:
            raise HTTPException(status_code=409, detail="Disposal quantity exceeds available recorded stock")
        transaction = InventoryTransaction(id=str(uuid4()), reference=f"{survey.reference}-DISP", type="disposal", item_id=item.id, quantity=survey.quantity, unit_value=item.unit_value, occurred_at=now, posted_by=user.id, purpose=survey.reason, source="board-of-survey")
        db.add(transaction)
        balance.quantity -= survey.quantity
        balance.value = max(Decimal("0.00"), balance.value - item.unit_value * survey.quantity)
        survey.disposal_transaction_id = transaction.id
        item.unit_value = (balance.value / balance.quantity).quantize(Decimal("0.01")) if balance.quantity else Decimal("0.00")
    survey.status = payload.status
    survey.reviewed_by = user.id
    survey.reviewed_at = now
    _audit(db, user, f"board_survey.{payload.status}", "board_survey", survey.id)
    db.commit()
    return _survey_data(db, survey)
