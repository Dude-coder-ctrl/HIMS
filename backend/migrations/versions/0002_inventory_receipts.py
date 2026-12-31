"""Inventory catalog, immutable stock ledger, receipts and attachments.

Revision ID: 0002_inventory_receipts
Revises: 0001_authentication
"""

from alembic import op

revision = "0002_inventory_receipts"
down_revision = "0001_authentication"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Keep the migration definitions in SQLAlchemy metadata so application and
    # migration constraints stay aligned. These tables are additive to stage 1.
    from app.models import (  # noqa: PLC0415
        Attachment, AuditEvent, Category, InventoryBalance, InventoryTransaction,
        Item, ItemSerial, PurchaseRequest, PurchaseRequestLine, Receipt, ReceiptLine,
    )
    tables = [Category.__table__, Item.__table__, InventoryBalance.__table__,
              InventoryTransaction.__table__, PurchaseRequest.__table__,
              PurchaseRequestLine.__table__, Receipt.__table__, ReceiptLine.__table__,
              ItemSerial.__table__, Attachment.__table__, AuditEvent.__table__]
    for table in tables:
        table.create(op.get_bind(), checkfirst=True)


def downgrade() -> None:
    from app.models import (  # noqa: PLC0415
        Attachment, AuditEvent, InventoryBalance, InventoryTransaction, ItemSerial,
        PurchaseRequestLine, ReceiptLine, Receipt, PurchaseRequest, Item, Category,
    )
    for table in [AuditEvent.__table__, Attachment.__table__, ItemSerial.__table__,
                  ReceiptLine.__table__, Receipt.__table__, PurchaseRequestLine.__table__,
                  PurchaseRequest.__table__, InventoryTransaction.__table__,
                  InventoryBalance.__table__, Item.__table__, Category.__table__]:
        table.drop(op.get_bind(), checkfirst=True)
