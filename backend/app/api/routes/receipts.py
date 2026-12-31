from datetime import UTC, datetime
from decimal import Decimal
from typing import Annotated
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.api.dependencies import CurrentUser, DbSession, require_roles
from app.api.routes.inventory import _audit
from app.models.attachment import Attachment
from app.models.category import Category
from app.models.department import Department
from app.models.inventory_balance import InventoryBalance
from app.models.inventory_transaction import InventoryTransaction
from app.models.item import Item
from app.models.item_serial import ItemSerial
from app.models.purchase_request import PurchaseRequest, PurchaseRequestLine
from app.models.receipt import Receipt, ReceiptLine
from app.models.user import User
from app.schemas.inventory import (
    AttachmentResponse,
    PurchaseRequestCreate,
    PurchaseRequestLineResponse,
    PurchaseRequestResponse,
    ReceiptCreate,
    ReceiptLineResponse,
    ReceiptResponse,
)
from app.services.file_storage import attachment_path, save_data_url

router = APIRouter(tags=["receipts and purchase requests"])
StoresStaff = Annotated[User, Depends(require_roles("head-of-stores", "storekeeper"))]
ReceiptReaders = Annotated[User, Depends(require_roles("head-of-stores", "storekeeper", "director-finance", "internal-audit"))]
HeadOfStores = Annotated[User, Depends(require_roles("head-of-stores"))]


def _purchase_response(db: Session, purchase: PurchaseRequest) -> PurchaseRequestResponse:
    lines = []
    for line in purchase.lines:
        item = db.get(Item, line.item_id)
        lines.append(PurchaseRequestLineResponse(id=line.id, item_id=line.item_id, item_name=item.name if item else "Unknown item", quantity=line.quantity, received_quantity=line.received_quantity, estimated_unit_cost=line.estimated_unit_cost))
    return PurchaseRequestResponse(id=purchase.id, reference=purchase.reference, requested_by=purchase.requested_by, purpose=purchase.purpose, budget_department_id=purchase.budget_department_id, fiscal_year=purchase.fiscal_year, status=purchase.status, created_at=purchase.created_at, lines=lines)


def _receipt_response(db: Session, receipt: Receipt) -> ReceiptResponse:
    lines: list[ReceiptLineResponse] = []
    total_value = Decimal("0.00")
    total_quantity = 0
    for line in receipt.lines:
        item = db.get(Item, line.item_id)
        files = db.scalars(select(Attachment).where(Attachment.entity_type == "receipt-line", Attachment.entity_id == line.id).order_by(Attachment.uploaded_at)).all()
        attachments = [AttachmentResponse(id=file.id, file_name=file.file_name, mime_type=file.mime_type, document_type=file.document_type, size_bytes=file.size_bytes, uploaded_at=file.uploaded_at, download_url=f"/api/v1/attachments/{file.id}") for file in files]
        lines.append(ReceiptLineResponse(id=line.id, item_id=line.item_id, item_name=item.name if item else "Unknown item", item_code=item.sku if item else "", unit=item.unit if item else "unit", quantity=line.quantity, unit_cost=line.unit_cost, value=line.value, serial_numbers=line.serial_numbers, transaction_id=line.transaction_id, attachments=attachments))
        total_value += line.value
        total_quantity += line.quantity
    if receipt.purchase_type == "petty-cash" and receipt.petty_cash_amount is not None:
        total_value = receipt.petty_cash_amount
    return ReceiptResponse(id=receipt.id, reference=receipt.reference, supplier=receipt.supplier, purchase_order=receipt.purchase_order, received_at=receipt.received_at, invoice_number=receipt.invoice_number, waybill_number=receipt.waybill_number, purchase_type=receipt.purchase_type, petty_cash_amount=receipt.petty_cash_amount, budget_department_id=receipt.budget_department_id, department_id=receipt.department_id, created_by=receipt.created_by, total_value=total_value, total_quantity=total_quantity, lines=lines)


@router.get("/purchase-requests", response_model=list[PurchaseRequestResponse])
def list_purchase_requests(db: DbSession, _user: HeadOfStores, offset: int = Query(default=0, ge=0), limit: int = Query(default=50, ge=1, le=100)) -> list[PurchaseRequestResponse]:
    requests = db.scalars(select(PurchaseRequest).options(selectinload(PurchaseRequest.lines)).order_by(PurchaseRequest.created_at.desc()).offset(offset).limit(limit)).all()
    return [_purchase_response(db, request) for request in requests]


@router.post("/purchase-requests", response_model=PurchaseRequestResponse, status_code=status.HTTP_201_CREATED)
def create_purchase_request(payload: PurchaseRequestCreate, db: DbSession, user: HeadOfStores) -> PurchaseRequestResponse:
    if payload.budget_department_id and db.get(Department, payload.budget_department_id) is None:
        raise HTTPException(status_code=422, detail="Budget department not found")
    for line in payload.lines:
        if db.get(Item, line.item_id) is None:
            raise HTTPException(status_code=422, detail="A requested item could not be found")
    now = datetime.now(UTC)
    request = PurchaseRequest(id=str(uuid4()), reference=f"PR-{now.year}-{uuid4().hex[:8].upper()}", requested_by=user.id, purpose=payload.purpose.strip(), budget_department_id=payload.budget_department_id, fiscal_year=payload.fiscal_year, status="approved", created_at=now, reviewed_at=now, reviewed_by=user.id, lines=[PurchaseRequestLine(id=str(uuid4()), line_number=index + 1, item_id=line.item_id, quantity=line.quantity, estimated_unit_cost=line.estimated_unit_cost) for index, line in enumerate(payload.lines)])
    db.add(request)
    db.flush()
    _audit(db, user, "purchase_request.created_and_approved", "purchase_request", request.id, {"reference": request.reference, "line_count": len(request.lines)})
    db.commit()
    db.refresh(request)
    return _purchase_response(db, request)


@router.get("/receipts", response_model=list[ReceiptResponse])
def list_receipts(db: DbSession, _user: ReceiptReaders, offset: int = Query(default=0, ge=0), limit: int = Query(default=50, ge=1, le=100)) -> list[ReceiptResponse]:
    records = db.scalars(select(Receipt).options(selectinload(Receipt.lines)).order_by(Receipt.received_at.desc()).offset(offset).limit(limit)).all()
    return [_receipt_response(db, receipt) for receipt in records]


@router.get("/receipts/{receipt_id}", response_model=ReceiptResponse)
def get_receipt(receipt_id: str, db: DbSession, _user: ReceiptReaders) -> ReceiptResponse:
    receipt = db.scalar(select(Receipt).options(selectinload(Receipt.lines)).where(Receipt.id == receipt_id))
    if receipt is None:
        raise HTTPException(status_code=404, detail="Receipt not found")
    return _receipt_response(db, receipt)


@router.post("/receipts", response_model=ReceiptResponse, status_code=status.HTTP_201_CREATED)
def create_receipt(payload: ReceiptCreate, db: DbSession, user: StoresStaff) -> ReceiptResponse:
    if payload.budget_department_id and db.get(Department, payload.budget_department_id) is None:
        raise HTTPException(status_code=422, detail="Budget department not found")
    issue_department = db.get(Department, payload.issue_immediately_department_id) if payload.issue_immediately_department_id else None
    if issue_department is None and payload.issue_immediately_department_name:
        issue_department = db.scalar(select(Department).where(Department.name.ilike(payload.issue_immediately_department_name.strip())))
        if issue_department is None:
            issue_department = Department(id=str(uuid4()), name=payload.issue_immediately_department_name.strip())
            db.add(issue_department)
            db.flush()
    if payload.issue_immediately_department_id and issue_department is None:
        raise HTTPException(status_code=422, detail="Issue department not found")
    line_purchases: dict[str, PurchaseRequestLine] = {}
    locked_balances: dict[str, InventoryBalance] = {}
    items: dict[str, Item] = {}
    for line in sorted(payload.lines, key=lambda entry: entry.item_id):
        item = db.scalar(select(Item).where(Item.id == line.item_id, Item.active.is_(True)).with_for_update())
        if item is None:
            raise HTTPException(status_code=422, detail="A selected item could not be found")
        items[line.item_id] = item
        balance = db.scalar(select(InventoryBalance).where(InventoryBalance.item_id == item.id).with_for_update())
        if balance is None:
            raise HTTPException(status_code=409, detail=f"{item.name} does not have an inventory balance row")
        locked_balances[item.id] = balance
        serials = [value.strip() for value in line.serial_numbers]
        if item.tracks_serial_numbers and len(serials) != line.quantity:
            raise HTTPException(status_code=422, detail=f"{item.name} requires one serial number per received unit")
        if not item.tracks_serial_numbers and serials:
            raise HTTPException(status_code=422, detail=f"{item.name} does not use serial-number tracking")
        if len({serial.casefold() for serial in serials}) != len(serials):
            raise HTTPException(status_code=422, detail="Serial numbers must be unique across the receipt")
        if serials:
            exists = db.scalar(select(ItemSerial.id).where(ItemSerial.item_id == item.id, ItemSerial.normalized_serial.in_([serial.casefold() for serial in serials])))
            if exists:
                raise HTTPException(status_code=409, detail=f"{item.name} has a serial number already recorded")
        if payload.purchase_type == "normal":
            purchase = db.scalar(select(PurchaseRequest).where(PurchaseRequest.reference == line.purchase_order, PurchaseRequest.status == "approved").with_for_update())
            purchase_line = db.scalar(select(PurchaseRequestLine).where(PurchaseRequestLine.purchase_request_id == purchase.id, PurchaseRequestLine.item_id == item.id).with_for_update()) if purchase else None
            if purchase_line is None or purchase_line.received_quantity + line.quantity > purchase_line.quantity:
                raise HTTPException(status_code=422, detail="Receipt quantity exceeds the remaining approved purchase quantity")
            line_purchases[line.item_id] = purchase_line
    now = datetime.now(UTC)
    first_line = payload.lines[0]
    receipt = Receipt(id=str(uuid4()), reference=f"GRN-{now.year}-{uuid4().hex[:8].upper()}", supplier=first_line.supplier.strip(), purchase_order=first_line.purchase_order, received_at=first_line.received_at, invoice_number=first_line.invoice_number, waybill_number=first_line.waybill_number, purchase_type=payload.purchase_type, petty_cash_amount=payload.petty_cash_amount, budget_department_id=payload.budget_department_id, department_id=issue_department.id if issue_department else None, created_by=user.id)
    db.add(receipt)
    db.flush()
    created_files: list[str] = []
    try:
        for index, line in enumerate(payload.lines):
            item = items[line.item_id]
            balance = locked_balances[item.id]
            unit_cost = line.unit_cost
            line_value = unit_cost * line.quantity
            transaction = InventoryTransaction(id=str(uuid4()), reference=f"{receipt.reference}-{index + 1}", type="receipt", item_id=item.id, quantity=line.quantity, unit_value=unit_cost, occurred_at=line.received_at, posted_by=user.id, counterparty=line.supplier.strip(), purpose="Goods receipt", source="receipt")
            db.add(transaction)
            db.flush()
            receipt_line = ReceiptLine(id=str(uuid4()), receipt_id=receipt.id, line_number=index + 1, supplier=line.supplier.strip(), received_at=line.received_at, purchase_order=line.purchase_order, invoice_number=line.invoice_number, waybill_number=line.waybill_number, item_id=item.id, quantity=line.quantity, unit_cost=unit_cost, value=line_value, serial_numbers=[serial.strip() for serial in line.serial_numbers], transaction_id=transaction.id)
            db.add(receipt_line)
            balance.quantity += line.quantity
            balance.value += line_value
            item.unit_value = (balance.value / balance.quantity).quantize(Decimal("0.01")) if balance.quantity else Decimal("0.00")
            if item.id in line_purchases:
                line_purchases[item.id].received_quantity += line.quantity
            for serial in receipt_line.serial_numbers:
                db.add(ItemSerial(id=str(uuid4()), item_id=item.id, serial_number=serial, normalized_serial=serial.casefold(), status="available", receipt_line_id=receipt_line.id))
            for attachment in line.attachments:
                storage_key, size_bytes = save_data_url(attachment.file_name, attachment.mime_type, attachment.data_url)
                created_files.append(storage_key)
                db.add(Attachment(id=str(uuid4()), entity_type="receipt-line", entity_id=receipt_line.id, file_name=attachment.file_name, mime_type=attachment.mime_type, document_type=attachment.document_type, size_bytes=size_bytes, storage_key=storage_key, uploaded_by=user.id))
            if issue_department:
                issue_unit_value = item.unit_value
                issue = InventoryTransaction(id=str(uuid4()), reference=f"{receipt.reference}-ISS-{index + 1}", type="issue", item_id=item.id, quantity=line.quantity, unit_value=issue_unit_value, occurred_at=line.received_at, posted_by=user.id, department_id=issue_department.id, counterparty=issue_department.name, purpose="Immediate issue with receipt", source="receipt")
                db.add(issue)
                balance.quantity -= line.quantity
                balance.value -= issue_unit_value * line.quantity
                item.unit_value = (balance.value / balance.quantity).quantize(Decimal("0.01")) if balance.quantity else Decimal("0.00")
                for serial in receipt_line.serial_numbers:
                    serial_row = db.scalar(select(ItemSerial).where(ItemSerial.item_id == item.id, ItemSerial.normalized_serial == serial.casefold()).with_for_update())
                    if serial_row:
                        serial_row.status = "issued"
            _audit(db, user, "receipt.line_posted", "inventory_transaction", transaction.id, {"receipt_id": receipt.id, "item_id": item.id, "quantity": line.quantity})
        db.flush()
        _audit(db, user, "receipt.created", "receipt", receipt.id, {"reference": receipt.reference, "line_count": len(payload.lines)})
        db.commit()
    except Exception:
        db.rollback()
        for key in created_files:
            path = attachment_path(key)
            path.unlink(missing_ok=True)
        raise
    return get_receipt(receipt.id, db, user)

