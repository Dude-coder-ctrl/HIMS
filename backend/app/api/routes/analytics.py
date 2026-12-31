import csv
import io
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse
from sqlalchemy import func, select

from app.api.dependencies import DbSession, require_roles
from app.models import (AuditEvent, BoardSurvey, Department, DepartmentReturn,
                        InventoryBalance, InventoryTransaction, Item, Requisition, User)

router = APIRouter(tags=["dashboards, activity and reports"])
DashboardReader = Annotated[User, Depends(require_roles("head-of-stores", "storekeeper", "department-user", "director-finance", "internal-audit"))]
AuditReader = Annotated[User, Depends(require_roles("head-of-stores", "director-finance", "internal-audit"))]


@router.get("/dashboard/summary")
def dashboard_summary(db: DbSession, user: DashboardReader, date_from: datetime | None = None, date_to: datetime | None = None):
    item_count = db.scalar(select(func.count(Item.id)).where(Item.active.is_(True))) or 0
    qty, value = db.execute(select(func.coalesce(func.sum(InventoryBalance.quantity), 0), func.coalesce(func.sum(InventoryBalance.value), 0)).join(Item, Item.id == InventoryBalance.item_id).where(Item.active.is_(True))).one()
    requests_query = select(func.count(Requisition.id)).where(Requisition.status.in_(("submitted", "approved", "partly-issued")))
    returns_query = select(func.count(DepartmentReturn.id))
    if user.role == "department-user":
        requests_query = requests_query.where(Requisition.department_id == user.department_id)
        returns_query = returns_query.where(DepartmentReturn.department_id == user.department_id)
    transaction_query = select(func.count(InventoryTransaction.id)).where(InventoryTransaction.type == "issue")
    if date_from:
        transaction_query = transaction_query.where(InventoryTransaction.occurred_at >= date_from)
    if date_to:
        transaction_query = transaction_query.where(InventoryTransaction.occurred_at <= date_to)
    return {"item_count": item_count, "quantity_on_hand": int(qty), "inventory_value": str(value), "open_requisitions": db.scalar(requests_query) or 0, "department_returns": db.scalar(returns_query) or 0, "issues_in_range": db.scalar(transaction_query) or 0, "board_surveys": db.scalar(select(func.count(BoardSurvey.id)).where(BoardSurvey.recorded_at >= date_from if date_from else True, BoardSurvey.recorded_at <= date_to if date_to else True)) or 0}


@router.get("/activity-logs")
def activity_logs(db: DbSession, _user: AuditReader, search: str | None = None, date_from: datetime | None = None, date_to: datetime | None = None, action: str | None = None, offset: int = Query(default=0, ge=0), limit: int = Query(default=50, ge=1, le=100)):
    query = select(AuditEvent).order_by(AuditEvent.occurred_at.desc())
    if search:
        term = f"%{search.strip()}%"
        query = query.where((AuditEvent.action.ilike(term)) | (AuditEvent.entity_type.ilike(term)) | (AuditEvent.entity_id.ilike(term)))
    if action:
        query = query.where(AuditEvent.action == action)
    if date_from:
        query = query.where(AuditEvent.occurred_at >= date_from)
    if date_to:
        query = query.where(AuditEvent.occurred_at <= date_to)
    rows = db.scalars(query.offset(offset).limit(limit)).all()
    return [{"id": row.id, "actor_id": row.actor_id, "actor_name": db.get(User, row.actor_id).name if db.get(User, row.actor_id) else "Unknown user", "action": row.action, "entity_type": row.entity_type, "entity_id": row.entity_id, "occurred_at": row.occurred_at, "details": row.details} for row in rows]


@router.get("/reports/inventory-transactions")
def inventory_transaction_report(db: DbSession, _user: Annotated[User, Depends(require_roles("head-of-stores", "storekeeper", "director-finance", "internal-audit"))], date_from: datetime | None = None, date_to: datetime | None = None, item_id: str | None = None, department_id: str | None = None, offset: int = Query(default=0, ge=0), limit: int = Query(default=100, ge=1, le=500)):
    query = select(InventoryTransaction, Item, Department).join(Item, Item.id == InventoryTransaction.item_id).outerjoin(Department, Department.id == InventoryTransaction.department_id).order_by(InventoryTransaction.occurred_at.desc())
    if date_from:
        query = query.where(InventoryTransaction.occurred_at >= date_from)
    if date_to:
        query = query.where(InventoryTransaction.occurred_at <= date_to)
    if item_id:
        query = query.where(InventoryTransaction.item_id == item_id)
    if department_id:
        query = query.where(InventoryTransaction.department_id == department_id)
    return [{"id": txn.id, "reference": txn.reference, "type": txn.type, "item_id": item.id, "item_code": item.sku, "item_name": item.name, "quantity": txn.quantity, "unit_value": str(txn.unit_value), "occurred_at": txn.occurred_at, "department_id": txn.department_id, "department": department.name if department else None, "purpose": txn.purpose, "posted_by": txn.posted_by} for txn, item, department in db.execute(query.offset(offset).limit(limit)).all()]


@router.get("/reports/inventory-transactions.csv")
def export_inventory_transactions(db: DbSession, _user: Annotated[User, Depends(require_roles("head-of-stores", "storekeeper", "director-finance", "internal-audit"))], date_from: datetime | None = None, date_to: datetime | None = None):
    query = select(InventoryTransaction, Item, Department).join(Item, Item.id == InventoryTransaction.item_id).outerjoin(Department, Department.id == InventoryTransaction.department_id).order_by(InventoryTransaction.occurred_at)
    if date_from:
        query = query.where(InventoryTransaction.occurred_at >= date_from)
    if date_to:
        query = query.where(InventoryTransaction.occurred_at <= date_to)
    stream = io.StringIO()
    writer = csv.writer(stream)
    writer.writerow(("Reference", "Type", "Item code", "Item", "Quantity", "Unit value", "Date", "Department", "Purpose"))
    for txn, item, department in db.execute(query).all():
        writer.writerow((txn.reference, txn.type, item.sku, item.name, txn.quantity, txn.unit_value, txn.occurred_at.isoformat(), department.name if department else "", txn.purpose or ""))
    stream.seek(0)
    return StreamingResponse(iter([stream.getvalue()]), media_type="text/csv", headers={"Content-Disposition": "attachment; filename=inventory-transactions.csv"})
