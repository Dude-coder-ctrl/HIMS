from datetime import datetime
from decimal import Decimal

from sqlalchemy import JSON, CheckConstraint, DateTime, ForeignKey, Integer, Numeric, String, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


class Receipt(Base):
    __tablename__ = "receipts"
    __table_args__ = (CheckConstraint("purchase_type IN ('normal', 'petty-cash')", name="ck_receipts_purchase_type"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    reference: Mapped[str] = mapped_column(String(80), unique=True, nullable=False)
    supplier: Mapped[str] = mapped_column(String(200), nullable=False)
    purchase_order: Mapped[str | None] = mapped_column(String(120))
    received_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True, nullable=False)
    invoice_number: Mapped[str | None] = mapped_column(String(120))
    waybill_number: Mapped[str | None] = mapped_column(String(120))
    purchase_type: Mapped[str] = mapped_column(String(16), nullable=False)
    petty_cash_amount: Mapped[Decimal | None] = mapped_column(Numeric(14, 2))
    budget_department_id: Mapped[str | None] = mapped_column(ForeignKey("departments.id", ondelete="RESTRICT"))
    department_id: Mapped[str | None] = mapped_column(ForeignKey("departments.id", ondelete="RESTRICT"))
    created_by: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    lines: Mapped[list["ReceiptLine"]] = relationship(back_populates="receipt", cascade="all, delete-orphan", order_by="ReceiptLine.line_number")


class ReceiptLine(Base):
    __tablename__ = "receipt_lines"
    __table_args__ = (
        CheckConstraint("quantity > 0", name="ck_receipt_lines_quantity_positive"),
        CheckConstraint("unit_cost >= 0", name="ck_receipt_lines_unit_cost_nonnegative"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    receipt_id: Mapped[str] = mapped_column(ForeignKey("receipts.id", ondelete="RESTRICT"), index=True, nullable=False)
    line_number: Mapped[int] = mapped_column(Integer, nullable=False)
    supplier: Mapped[str] = mapped_column(String(200), nullable=False)
    received_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    purchase_order: Mapped[str | None] = mapped_column(String(120))
    invoice_number: Mapped[str | None] = mapped_column(String(120))
    waybill_number: Mapped[str | None] = mapped_column(String(120))
    item_id: Mapped[str] = mapped_column(ForeignKey("items.id", ondelete="RESTRICT"), index=True, nullable=False)
    quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    unit_cost: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0"), server_default="0", nullable=False)
    value: Mapped[Decimal] = mapped_column(Numeric(16, 2), default=Decimal("0"), server_default="0", nullable=False)
    serial_numbers: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    transaction_id: Mapped[str] = mapped_column(ForeignKey("inventory_transactions.id", ondelete="RESTRICT"), unique=True, nullable=False)

    receipt: Mapped[Receipt] = relationship(back_populates="lines")

