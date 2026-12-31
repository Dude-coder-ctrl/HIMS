from datetime import datetime
from decimal import Decimal

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Integer, Numeric, String, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


class PurchaseRequest(Base):
    __tablename__ = "purchase_requests"
    __table_args__ = (CheckConstraint("status IN ('approved', 'rejected')", name="ck_purchase_requests_status"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    reference: Mapped[str] = mapped_column(String(80), unique=True, nullable=False)
    requested_by: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
    purpose: Mapped[str] = mapped_column(String(500), nullable=False)
    budget_department_id: Mapped[str | None] = mapped_column(ForeignKey("departments.id", ondelete="RESTRICT"))
    fiscal_year: Mapped[int | None] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(16), default="approved", server_default="approved", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    reviewed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    reviewed_by: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)

    lines: Mapped[list["PurchaseRequestLine"]] = relationship(back_populates="request", cascade="all, delete-orphan", order_by="PurchaseRequestLine.line_number")


class PurchaseRequestLine(Base):
    __tablename__ = "purchase_request_lines"
    __table_args__ = (
        CheckConstraint("quantity > 0", name="ck_purchase_request_lines_quantity_positive"),
        CheckConstraint("received_quantity >= 0", name="ck_purchase_request_lines_received_nonnegative"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    purchase_request_id: Mapped[str] = mapped_column(ForeignKey("purchase_requests.id", ondelete="RESTRICT"), index=True, nullable=False)
    line_number: Mapped[int] = mapped_column(Integer, nullable=False)
    item_id: Mapped[str] = mapped_column(ForeignKey("items.id", ondelete="RESTRICT"), index=True, nullable=False)
    quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    received_quantity: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    estimated_unit_cost: Mapped[Decimal | None] = mapped_column(Numeric(14, 2))

    request: Mapped[PurchaseRequest] = relationship(back_populates="lines")

