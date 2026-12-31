from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, String, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class ItemSerial(Base):
    __tablename__ = "item_serials"
    __table_args__ = (
        UniqueConstraint("item_id", "normalized_serial", name="uq_item_serials_item_normalized"),
        CheckConstraint("status IN ('available', 'issued', 'disposed')", name="ck_item_serials_status"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    item_id: Mapped[str] = mapped_column(ForeignKey("items.id", ondelete="RESTRICT"), index=True, nullable=False)
    serial_number: Mapped[str] = mapped_column(String(160), nullable=False)
    normalized_serial: Mapped[str] = mapped_column(String(160), nullable=False)
    status: Mapped[str] = mapped_column(String(16), default="available", server_default="available", nullable=False)
    receipt_line_id: Mapped[str | None] = mapped_column(String(36), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)

