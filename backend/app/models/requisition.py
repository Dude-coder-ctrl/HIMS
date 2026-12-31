from datetime import datetime

from sqlalchemy import JSON, CheckConstraint, DateTime, ForeignKey, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


class Requisition(Base):
    __tablename__ = "requisitions"
    __table_args__ = (CheckConstraint("status IN ('draft','submitted','approved','rejected','partly-issued','issued')", name="ck_requisitions_status"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    reference: Mapped[str] = mapped_column(String(80), unique=True, nullable=False)
    requester_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), index=True, nullable=False)
    department_id: Mapped[str] = mapped_column(ForeignKey("departments.id", ondelete="RESTRICT"), index=True, nullable=False)
    status: Mapped[str] = mapped_column(String(20), default="submitted", nullable=False)
    purpose: Mapped[str] = mapped_column(String(500), nullable=False)
    rejection_reason: Mapped[str | None] = mapped_column(Text)
    reviewed_by: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    receipt_confirmed_by: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    receipt_confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    lines: Mapped[list["RequisitionLine"]] = relationship(back_populates="requisition", cascade="all, delete-orphan", order_by="RequisitionLine.line_number")
    vouchers: Mapped[list["IssueVoucher"]] = relationship(back_populates="requisition")


class RequisitionLine(Base):
    __tablename__ = "requisition_lines"
    __table_args__ = (CheckConstraint("quantity > 0", name="ck_requisition_lines_quantity_positive"), CheckConstraint("approved_quantity IS NULL OR approved_quantity > 0", name="ck_requisition_lines_approved_positive"), CheckConstraint("issued_quantity >= 0", name="ck_requisition_lines_issued_nonnegative"))
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    requisition_id: Mapped[str] = mapped_column(ForeignKey("requisitions.id", ondelete="RESTRICT"), index=True, nullable=False)
    line_number: Mapped[int] = mapped_column(Integer, nullable=False)
    item_id: Mapped[str] = mapped_column(ForeignKey("items.id", ondelete="RESTRICT"), index=True, nullable=False)
    quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    purpose: Mapped[str] = mapped_column(String(500), nullable=False)
    approved_quantity: Mapped[int | None] = mapped_column(Integer)
    issued_quantity: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    requisition: Mapped[Requisition] = relationship(back_populates="lines")


class IssueVoucher(Base):
    __tablename__ = "issue_vouchers"
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    reference: Mapped[str] = mapped_column(String(80), unique=True, nullable=False)
    requisition_id: Mapped[str] = mapped_column(ForeignKey("requisitions.id", ondelete="RESTRICT"), index=True, nullable=False)
    receiving_officer: Mapped[str] = mapped_column(String(160), nullable=False)
    issued_by: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
    issued_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    received_by: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    received_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    requisition: Mapped[Requisition] = relationship(back_populates="vouchers")
    lines: Mapped[list["IssueVoucherLine"]] = relationship(back_populates="voucher", cascade="all, delete-orphan")


class IssueVoucherLine(Base):
    __tablename__ = "issue_voucher_lines"
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    voucher_id: Mapped[str] = mapped_column(ForeignKey("issue_vouchers.id", ondelete="RESTRICT"), index=True, nullable=False)
    item_id: Mapped[str] = mapped_column(ForeignKey("items.id", ondelete="RESTRICT"), nullable=False)
    quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    transaction_id: Mapped[str] = mapped_column(ForeignKey("inventory_transactions.id", ondelete="RESTRICT"), unique=True, nullable=False)
    serial_numbers: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    voucher: Mapped[IssueVoucher] = relationship(back_populates="lines")
