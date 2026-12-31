from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


class DepartmentReturn(Base):
    __tablename__ = "department_returns"
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    reference: Mapped[str] = mapped_column(String(80), unique=True, nullable=False)
    department_id: Mapped[str] = mapped_column(ForeignKey("departments.id", ondelete="RESTRICT"), index=True, nullable=False)
    submitted_by: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
    status: Mapped[str] = mapped_column(String(16), default="submitted", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    lines: Mapped[list["DepartmentReturnLine"]] = relationship(back_populates="return_record", cascade="all, delete-orphan")


class DepartmentReturnLine(Base):
    __tablename__ = "department_return_lines"
    __table_args__ = (CheckConstraint("quantity > 0", name="ck_department_return_quantity_positive"), CheckConstraint("classification IN ('serviceable','unserviceable')", name="ck_department_return_classification"))
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    return_id: Mapped[str] = mapped_column(ForeignKey("department_returns.id", ondelete="RESTRICT"), index=True, nullable=False)
    item_id: Mapped[str] = mapped_column(ForeignKey("items.id", ondelete="RESTRICT"), nullable=False)
    quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    classification: Mapped[str] = mapped_column(String(20), default="serviceable", nullable=False)
    purpose: Mapped[str] = mapped_column(String(500), nullable=False)
    status: Mapped[str] = mapped_column(String(16), default="submitted", nullable=False)
    reviewed_by: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    return_record: Mapped[DepartmentReturn] = relationship(back_populates="lines")


class BoardSurvey(Base):
    __tablename__ = "board_surveys"
    __table_args__ = (CheckConstraint("quantity > 0", name="ck_board_survey_quantity_positive"), CheckConstraint("status IN ('recorded','under-review','approved-for-disposal','disposed')", name="ck_board_survey_status"))
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    reference: Mapped[str] = mapped_column(String(80), unique=True, nullable=False)
    item_id: Mapped[str] = mapped_column(ForeignKey("items.id", ondelete="RESTRICT"), index=True, nullable=False)
    return_line_id: Mapped[str | None] = mapped_column(ForeignKey("department_return_lines.id", ondelete="RESTRICT"))
    quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="recorded", nullable=False)
    recorded_by: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
    recorded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    reviewed_by: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    disposal_transaction_id: Mapped[str | None] = mapped_column(ForeignKey("inventory_transactions.id", ondelete="RESTRICT"), unique=True)
