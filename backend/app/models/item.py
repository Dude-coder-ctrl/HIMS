from datetime import datetime
from decimal import Decimal

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, Integer, Numeric, String, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


class Item(Base):
    __tablename__ = "items"
    __table_args__ = (
        CheckConstraint("minimum_quantity IS NULL OR minimum_quantity >= 0", name="ck_items_minimum_nonnegative"),
        CheckConstraint("reorder_level IS NULL OR reorder_level >= 0", name="ck_items_reorder_nonnegative"),
        CheckConstraint("maximum_quantity IS NULL OR maximum_quantity >= 0", name="ck_items_maximum_nonnegative"),
        CheckConstraint("lead_time_days IS NULL OR lead_time_days >= 0", name="ck_items_lead_time_nonnegative"),
        CheckConstraint("unit_value >= 0", name="ck_items_unit_value_nonnegative"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    sku: Mapped[str] = mapped_column(String(80), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    category_id: Mapped[str] = mapped_column(ForeignKey("categories.id", ondelete="RESTRICT"), index=True, nullable=False)
    unit: Mapped[str] = mapped_column(String(48), nullable=False)
    minimum_quantity: Mapped[int | None] = mapped_column(Integer)
    reorder_level: Mapped[int | None] = mapped_column(Integer)
    maximum_quantity: Mapped[int | None] = mapped_column(Integer)
    lead_time_days: Mapped[int | None] = mapped_column(Integer)
    tracks_serial_numbers: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false", nullable=False)
    unit_value: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0"), server_default="0", nullable=False)
    active: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    created_by: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)

    category: Mapped["Category"] = relationship()

