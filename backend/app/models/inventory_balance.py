from datetime import datetime
from decimal import Decimal

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Integer, Numeric, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class InventoryBalance(Base):
    __tablename__ = "inventory_balances"
    __table_args__ = (
        CheckConstraint("quantity >= 0", name="ck_inventory_balances_quantity_nonnegative"),
        CheckConstraint("value >= 0", name="ck_inventory_balances_value_nonnegative"),
    )

    item_id: Mapped[str] = mapped_column(ForeignKey("items.id", ondelete="RESTRICT"), primary_key=True)
    quantity: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    value: Mapped[Decimal] = mapped_column(Numeric(16, 2), default=Decimal("0"), server_default="0", nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)

