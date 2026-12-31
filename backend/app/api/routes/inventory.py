from datetime import UTC, datetime
from decimal import Decimal
from typing import Annotated
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.dependencies import CurrentUser, DbSession, require_roles
from app.models.audit_event import AuditEvent
from app.models.category import Category
from app.models.inventory_balance import InventoryBalance
from app.models.inventory_transaction import InventoryTransaction
from app.models.item import Item
from app.models.user import User
from app.schemas.auth import UserRole
from app.schemas.inventory import BalanceResponse, CategoryCreate, CategoryResponse, ItemCreate, ItemResponse, ItemUpdate, TransactionResponse

router = APIRouter(tags=["inventory"])
StoresStaff = Annotated[User, Depends(require_roles("head-of-stores", "storekeeper"))]
HeadOfStores = Annotated[User, Depends(require_roles("head-of-stores"))]
READ_ROLES: tuple[UserRole, ...] = ("head-of-stores", "storekeeper", "department-user", "director-finance", "internal-audit")


def _not_found(entity: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"{entity} not found")


def _audit(db: Session, actor: User, action: str, entity_type: str, entity_id: str, details: dict | None = None) -> None:
    db.add(AuditEvent(id=str(uuid4()), actor_id=actor.id, action=action, entity_type=entity_type, entity_id=entity_id, details=details or {}))


def _item_response(db: Session, item: Item) -> ItemResponse:
    balance = db.get(InventoryBalance, item.id)
    return ItemResponse(
        id=item.id, sku=item.sku, name=item.name, category_id=item.category_id,
        category_name=item.category.name, unit=item.unit,
        minimum_quantity=item.minimum_quantity, reorder_level=item.reorder_level,
        maximum_quantity=item.maximum_quantity, lead_time_days=item.lead_time_days,
        tracks_serial_numbers=item.tracks_serial_numbers, unit_value=item.unit_value, quantity=balance.quantity if balance else 0,
        stock_value=balance.value if balance else Decimal("0.00"), on_order_quantity=0,
        created_at=item.created_at,
    )


def _get_active_category(db: Session, category_id: str) -> Category:
    category = db.get(Category, category_id)
    if category is None or not category.active:
        raise HTTPException(status_code=422, detail="Choose an active item category")
    return category


@router.get("/categories", response_model=list[CategoryResponse])
def list_categories(db: DbSession, _user: Annotated[User, Depends(require_roles(*READ_ROLES))]) -> list[Category]:
    return list(db.scalars(select(Category).where(Category.active.is_(True)).order_by(Category.name)).all())


@router.post("/categories", response_model=CategoryResponse, status_code=status.HTTP_201_CREATED)
def create_category(payload: CategoryCreate, db: DbSession, user: HeadOfStores) -> Category:
    duplicate = db.scalar(select(Category).where(func.lower(Category.name) == payload.name.lower()))
    if duplicate:
        raise HTTPException(status_code=409, detail="A category with this name already exists")
    category = Category(id=str(uuid4()), name=payload.name, description=payload.description.strip())
    db.add(category)
    _audit(db, user, "category.created", "category", category.id, {"name": category.name})
    db.commit()
    db.refresh(category)
    return category


@router.get("/items", response_model=list[ItemResponse])
def list_items(
    db: DbSession,
    _user: Annotated[User, Depends(require_roles(*READ_ROLES))],
    search: str | None = None,
    category_id: str | None = None,
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=100),
) -> list[ItemResponse]:
    query = select(Item).where(Item.active.is_(True)).order_by(Item.name, Item.id)
    if search:
        term = f"%{search.strip()}%"
        query = query.where((Item.name.ilike(term)) | (Item.sku.ilike(term)))
    if category_id:
        query = query.where(Item.category_id == category_id)
    items = db.scalars(query.offset(offset).limit(limit)).all()
    return [_item_response(db, item) for item in items]


@router.post("/items", response_model=ItemResponse, status_code=status.HTTP_201_CREATED)
def create_item(payload: ItemCreate, db: DbSession, user: StoresStaff) -> ItemResponse:
    _get_active_category(db, payload.category_id)
    duplicate = db.scalar(select(Item.id).where(func.lower(Item.sku) == payload.sku.lower()))
    if duplicate:
        raise HTTPException(status_code=409, detail="An item with this code already exists")
    now = datetime.now(UTC)
    item = Item(id=str(uuid4()), sku=payload.sku, name=payload.name, category_id=payload.category_id, unit=payload.unit, minimum_quantity=payload.minimum_quantity, reorder_level=payload.reorder_level, maximum_quantity=payload.maximum_quantity, lead_time_days=payload.lead_time_days, tracks_serial_numbers=payload.tracks_serial_numbers, unit_value=payload.unit_value, created_by=user.id)
    db.add(item)
    db.flush()
    value = payload.unit_value * payload.opening_quantity
    balance = InventoryBalance(item_id=item.id, quantity=payload.opening_quantity, value=value)
    db.add(balance)
    if payload.opening_quantity:
        transaction = InventoryTransaction(id=str(uuid4()), reference=f"OPEN-{item.sku}", type="opening", item_id=item.id, quantity=payload.opening_quantity, unit_value=payload.unit_value, occurred_at=now, posted_by=user.id, purpose="Opening stock on item creation")
        db.add(transaction)
        _audit(db, user, "inventory.opening_stock_posted", "inventory_transaction", transaction.id, {"item_id": item.id, "quantity": payload.opening_quantity})
    _audit(db, user, "item.created", "item", item.id, {"sku": item.sku, "name": item.name})
    db.commit()
    db.refresh(item)
    return _item_response(db, item)


@router.get("/items/{item_id}", response_model=ItemResponse)
def get_item(item_id: str, db: DbSession, _user: Annotated[User, Depends(require_roles(*READ_ROLES))]) -> ItemResponse:
    item = db.get(Item, item_id)
    if item is None or not item.active:
        raise _not_found("Item")
    return _item_response(db, item)


@router.patch("/items/{item_id}", response_model=ItemResponse)
def update_item(item_id: str, payload: ItemUpdate, db: DbSession, user: StoresStaff) -> ItemResponse:
    item = db.scalar(select(Item).where(Item.id == item_id).with_for_update())
    if item is None or not item.active:
        raise _not_found("Item")
    _get_active_category(db, payload.category_id)
    duplicate = db.scalar(select(Item.id).where(func.lower(Item.sku) == payload.sku.lower(), Item.id != item_id))
    if duplicate:
        raise HTTPException(status_code=409, detail="An item with this code already exists")
    before = {"sku": item.sku, "name": item.name, "category_id": item.category_id, "unit": item.unit}
    for field in ("sku", "name", "category_id", "unit", "minimum_quantity", "reorder_level", "maximum_quantity", "lead_time_days", "tracks_serial_numbers"):
        setattr(item, field, getattr(payload, field))
    _audit(db, user, "item.updated", "item", item.id, {"before": before, "after": {"sku": item.sku, "name": item.name, "category_id": item.category_id, "unit": item.unit}})
    db.commit()
    db.refresh(item)
    return _item_response(db, item)


@router.get("/balances", response_model=list[BalanceResponse])
def list_balances(db: DbSession, _user: Annotated[User, Depends(require_roles(*READ_ROLES))], offset: int = Query(default=0, ge=0), limit: int = Query(default=100, ge=1, le=100)) -> list[InventoryBalance]:
    return list(db.scalars(select(InventoryBalance).join(Item).where(Item.active.is_(True)).order_by(InventoryBalance.item_id).offset(offset).limit(limit)).all())


@router.get("/items/{item_id}/transactions", response_model=list[TransactionResponse])
def item_history(item_id: str, db: DbSession, _user: Annotated[User, Depends(require_roles(*READ_ROLES))], offset: int = Query(default=0, ge=0), limit: int = Query(default=50, ge=1, le=100)) -> list[InventoryTransaction]:
    if db.get(Item, item_id) is None:
        raise _not_found("Item")
    query = select(InventoryTransaction).where(InventoryTransaction.item_id == item_id).order_by(InventoryTransaction.occurred_at.desc(), InventoryTransaction.posted_at.desc()).offset(offset).limit(limit)
    return list(db.scalars(query).all())

