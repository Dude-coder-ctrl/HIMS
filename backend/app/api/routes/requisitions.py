from datetime import UTC, datetime
from decimal import Decimal
from typing import Annotated
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.api.dependencies import CurrentUser, DbSession, require_roles
from app.api.routes.inventory import _audit
from app.models import (Department, InventoryBalance, InventoryTransaction, Item,
                        ItemSerial, IssueVoucher, IssueVoucherLine, Requisition,
                        RequisitionLine, User)
from app.schemas.requisitions import (IssueCreate, RequisitionCreate,
                                      RequisitionResponse, RequisitionReview,
                                      VoucherResponse)

router = APIRouter(tags=["requisitions and issues"])
StoresStaff = Annotated[User, Depends(require_roles("head-of-stores", "storekeeper"))]
RequestReaders = Annotated[User, Depends(require_roles("head-of-stores", "storekeeper", "department-user"))]


def _response(db, record: Requisition) -> RequisitionResponse:
    requester = db.get(User, record.requester_id)
    department = db.get(Department, record.department_id)
    lines = []
    for line in record.lines:
        item = db.get(Item, line.item_id)
        balance = db.get(InventoryBalance, line.item_id)
        lines.append({"id": line.id, "item_id": line.item_id, "item_name": item.name if item else "Unknown item", "item_code": item.sku if item else "", "unit": item.unit if item else "unit", "quantity": line.quantity, "purpose": line.purpose, "approved_quantity": line.approved_quantity, "issued_quantity": line.issued_quantity, "available_quantity": balance.quantity if balance else 0})
    return RequisitionResponse(id=record.id, reference=record.reference, requester_id=record.requester_id, requester_name=requester.name if requester else "Unknown requester", department_id=record.department_id, department=department.name if department else "Unknown department", status=record.status, purpose=record.purpose, rejection_reason=record.rejection_reason, reviewed_by=record.reviewed_by, reviewed_at=record.reviewed_at, created_at=record.created_at, lines=lines)


def _voucher_response(db, voucher: IssueVoucher) -> VoucherResponse:
    request = db.get(Requisition, voucher.requisition_id)
    department = db.get(Department, request.department_id) if request else None
    lines = []
    for line in voucher.lines:
        item = db.get(Item, line.item_id)
        txn = db.get(InventoryTransaction, line.transaction_id)
        lines.append({"item_id": line.item_id, "item_name": item.name if item else "Unknown item", "item_code": item.sku if item else "", "unit": item.unit if item else "unit", "quantity": line.quantity, "unit_value": str(txn.unit_value if txn else Decimal("0.00")), "serial_numbers": line.serial_numbers, "transaction_id": line.transaction_id})
    return VoucherResponse(id=voucher.id, reference=voucher.reference, requisition_id=voucher.requisition_id, requisition_reference=request.reference if request else "", department=department.name if department else "", receiving_officer=voucher.receiving_officer, issued_by=voucher.issued_by, issued_at=voucher.issued_at, received_at=voucher.received_at, received_by=voucher.received_by, lines=lines)


@router.get("/requisitions", response_model=list[RequisitionResponse])
def list_requisitions(db: DbSession, user: RequestReaders, status_filter: str | None = Query(default=None, alias="status"), offset: int = Query(default=0, ge=0), limit: int = Query(default=50, ge=1, le=100)):
    query = select(Requisition).options(selectinload(Requisition.lines)).order_by(Requisition.created_at.desc())
    if user.role == "department-user":
        query = query.where(Requisition.department_id == user.department_id)
    if status_filter:
        query = query.where(Requisition.status == status_filter)
    return [_response(db, record) for record in db.scalars(query.offset(offset).limit(limit)).all()]


@router.post("/requisitions", response_model=RequisitionResponse, status_code=status.HTTP_201_CREATED)
def create_requisition(payload: RequisitionCreate, db: DbSession, user: Annotated[User, Depends(require_roles("department-user"))]):
    if not user.department_id:
        raise HTTPException(status_code=403, detail="Your account is not assigned to a department")
    for line in payload.lines:
        if db.get(Item, line.item_id) is None:
            raise HTTPException(status_code=422, detail="A requested item could not be found")
    now = datetime.now(UTC)
    record = Requisition(id=str(uuid4()), reference=f"REQ-{now.year}-{uuid4().hex[:8].upper()}", requester_id=user.id, department_id=user.department_id, status=payload.status, purpose=payload.purpose.strip(), created_at=now, lines=[RequisitionLine(id=str(uuid4()), line_number=i + 1, item_id=line.item_id, quantity=line.quantity, purpose=line.purpose.strip()) for i, line in enumerate(payload.lines)])
    db.add(record)
    db.flush()
    _audit(db, user, "requisition.created", "requisition", record.id, {"reference": record.reference, "status": record.status})
    db.commit()
    return _response(db, record)


@router.post("/requisitions/{requisition_id}/submit", response_model=RequisitionResponse)
def submit_requisition(requisition_id: str, db: DbSession, user: Annotated[User, Depends(require_roles("department-user"))]):
    record = db.scalar(select(Requisition).options(selectinload(Requisition.lines)).where(Requisition.id == requisition_id, Requisition.requester_id == user.id).with_for_update())
    if record is None or record.status != "draft":
        raise HTTPException(status_code=409, detail="This draft cannot be submitted")
    record.status = "submitted"
    _audit(db, user, "requisition.submitted", "requisition", record.id)
    db.commit()
    return _response(db, record)


@router.get("/requisitions/{requisition_id}", response_model=RequisitionResponse)
def get_requisition(requisition_id: str, db: DbSession, user: RequestReaders):
    record = db.scalar(select(Requisition).options(selectinload(Requisition.lines)).where(Requisition.id == requisition_id))
    if record is None or (user.role == "department-user" and record.department_id != user.department_id):
        raise HTTPException(status_code=404, detail="Requisition not found")
    return _response(db, record)


@router.post("/requisitions/{requisition_id}/review", response_model=RequisitionResponse)
def review_requisition(requisition_id: str, payload: RequisitionReview, db: DbSession, user: Annotated[User, Depends(require_roles("head-of-stores"))]):
    record = db.scalar(select(Requisition).options(selectinload(Requisition.lines)).where(Requisition.id == requisition_id).with_for_update())
    if record is None or record.status != "submitted":
        raise HTTPException(status_code=409, detail="This requisition is no longer awaiting review")
    if payload.decision == "reject":
        if not payload.reason or len(payload.reason.strip()) < 5:
            raise HTTPException(status_code=422, detail="Enter a rejection reason of at least five characters")
        record.status = "rejected"
        record.rejection_reason = payload.reason.strip()
    else:
        quantities = payload.approved_quantities or [line.quantity for line in record.lines]
        if len(quantities) != len(record.lines) or any(q < 1 or q > line.quantity for q, line in zip(quantities, record.lines, strict=True)):
            raise HTTPException(status_code=422, detail="Approved quantities must be between one and the requested quantity")
        for line, quantity in zip(record.lines, quantities, strict=True):
            line.approved_quantity = quantity
        record.status = "approved"
    record.reviewed_by = user.id
    record.reviewed_at = datetime.now(UTC)
    _audit(db, user, f"requisition.{record.status}", "requisition", record.id, {"reason": record.rejection_reason})
    db.commit()
    return _response(db, record)


@router.post("/requisitions/{requisition_id}/issue", response_model=VoucherResponse, status_code=status.HTTP_201_CREATED)
def issue_requisition(requisition_id: str, payload: IssueCreate, db: DbSession, user: StoresStaff):
    record = db.scalar(select(Requisition).options(selectinload(Requisition.lines), selectinload(Requisition.vouchers)).where(Requisition.id == requisition_id).with_for_update())
    if record is None or record.status not in ("approved", "partly-issued"):
        raise HTTPException(status_code=409, detail="This requisition is not ready for issue")
    if len(payload.lines) != len(record.lines) or not any(line.quantity > 0 for line in payload.lines):
        raise HTTPException(status_code=422, detail="Provide one issue quantity per requisition line")
    now = datetime.now(UTC)
    voucher = IssueVoucher(id=str(uuid4()), reference=f"IV-{now.year}-{uuid4().hex[:8].upper()}", requisition_id=record.id, receiving_officer=payload.receiving_officer.strip(), issued_by=user.id, issued_at=now)
    db.add(voucher)
    db.flush()
    for request_line, issue_line in zip(record.lines, payload.lines, strict=True):
        remaining = (request_line.approved_quantity or request_line.quantity) - request_line.issued_quantity
        if issue_line.quantity > remaining:
            raise HTTPException(status_code=422, detail="An issue quantity exceeds the remaining approved amount")
        if issue_line.quantity == 0:
            if issue_line.serial_numbers:
                raise HTTPException(status_code=422, detail="Serial numbers require a positive issue quantity")
            continue
        item = db.scalar(select(Item).where(Item.id == request_line.item_id, Item.active.is_(True)).with_for_update())
        balance = db.scalar(select(InventoryBalance).where(InventoryBalance.item_id == request_line.item_id).with_for_update())
        if item is None or balance is None or issue_line.quantity > balance.quantity:
            raise HTTPException(status_code=409, detail="Issue quantity exceeds available stock")
        serials = [serial.strip() for serial in issue_line.serial_numbers]
        if item.tracks_serial_numbers:
            if len(serials) != issue_line.quantity or len({serial.casefold() for serial in serials}) != len(serials):
                raise HTTPException(status_code=422, detail=f"{item.name}: enter one unique serial number per unit")
            serial_rows = db.scalars(select(ItemSerial).where(ItemSerial.item_id == item.id, ItemSerial.normalized_serial.in_([serial.casefold() for serial in serials]), ItemSerial.status == "available").with_for_update()).all()
            if len(serial_rows) != len(serials):
                raise HTTPException(status_code=409, detail=f"{item.name}: one or more serial numbers are not available")
            for serial_row in serial_rows:
                serial_row.status = "issued"
        elif serials:
            raise HTTPException(status_code=422, detail=f"{item.name} does not use serial-number tracking")
        unit_value = item.unit_value
        transaction = InventoryTransaction(id=str(uuid4()), reference=f"{voucher.reference}-{request_line.line_number}", type="issue", item_id=item.id, quantity=issue_line.quantity, unit_value=unit_value, occurred_at=now, posted_by=user.id, department_id=record.department_id, counterparty=payload.receiving_officer.strip(), purpose=request_line.purpose, source="requisition")
        db.add(transaction)
        balance.quantity -= issue_line.quantity
        balance.value = max(Decimal("0.00"), balance.value - unit_value * issue_line.quantity)
        item.unit_value = (balance.value / balance.quantity).quantize(Decimal("0.01")) if balance.quantity else Decimal("0.00")
        request_line.issued_quantity += issue_line.quantity
        db.add(IssueVoucherLine(id=str(uuid4()), voucher_id=voucher.id, item_id=item.id, quantity=issue_line.quantity, transaction_id=transaction.id, serial_numbers=serials))
    record.status = "issued" if all(line.issued_quantity >= (line.approved_quantity or line.quantity) for line in record.lines) else "partly-issued"
    _audit(db, user, "requisition.issued", "issue_voucher", voucher.id, {"requisition_id": record.id, "reference": voucher.reference})
    db.commit()
    return _voucher_response(db, voucher)


@router.get("/vouchers/{voucher_id}", response_model=VoucherResponse)
def get_voucher(voucher_id: str, db: DbSession, user: RequestReaders):
    voucher = db.scalar(select(IssueVoucher).options(selectinload(IssueVoucher.lines)).where(IssueVoucher.id == voucher_id))
    request = db.get(Requisition, voucher.requisition_id) if voucher else None
    if voucher is None or request is None or (user.role == "department-user" and request.department_id != user.department_id):
        raise HTTPException(status_code=404, detail="Issue voucher not found")
    return _voucher_response(db, voucher)


@router.post("/vouchers/{voucher_id}/confirm", response_model=VoucherResponse)
def confirm_voucher(voucher_id: str, db: DbSession, user: Annotated[User, Depends(require_roles("department-user"))]):
    voucher = db.scalar(select(IssueVoucher).options(selectinload(IssueVoucher.lines)).where(IssueVoucher.id == voucher_id).with_for_update())
    request = db.get(Requisition, voucher.requisition_id) if voucher else None
    if voucher is None or request is None or request.department_id != user.department_id:
        raise HTTPException(status_code=404, detail="Issue voucher not found")
    if voucher.received_at is None:
        voucher.received_by = user.id
        voucher.received_at = datetime.now(UTC)
        if all(entry.received_at is not None for entry in request.vouchers if entry.id != voucher.id):
            request.receipt_confirmed_by = user.id
            request.receipt_confirmed_at = voucher.received_at
        _audit(db, user, "issue_voucher.receipt_confirmed", "issue_voucher", voucher.id)
        db.commit()
    return _voucher_response(db, voucher)
