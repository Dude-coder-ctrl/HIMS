"""Requisitions and issue vouchers.

Revision ID: 0003_requisitions_issues
Revises: 0002_inventory_receipts
"""

from alembic import op

revision = "0003_requisitions_issues"
down_revision = "0002_inventory_receipts"
branch_labels = None
depends_on = None


def upgrade() -> None:
    from app.models import IssueVoucher, IssueVoucherLine, Requisition, RequisitionLine
    for table in (Requisition.__table__, RequisitionLine.__table__, IssueVoucher.__table__, IssueVoucherLine.__table__):
        table.create(op.get_bind(), checkfirst=True)


def downgrade() -> None:
    from app.models import IssueVoucherLine, IssueVoucher, RequisitionLine, Requisition
    for table in (IssueVoucherLine.__table__, IssueVoucher.__table__, RequisitionLine.__table__, Requisition.__table__):
        table.drop(op.get_bind(), checkfirst=True)
