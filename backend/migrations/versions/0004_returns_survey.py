"""Department returns and Board of Survey.

Revision ID: 0004_returns_survey
Revises: 0003_requisitions_issues
"""

from alembic import op

revision = "0004_returns_survey"
down_revision = "0003_requisitions_issues"
branch_labels = None
depends_on = None


def upgrade() -> None:
    from app.models import BoardSurvey, DepartmentReturn, DepartmentReturnLine
    for table in (DepartmentReturn.__table__, DepartmentReturnLine.__table__, BoardSurvey.__table__):
        table.create(op.get_bind(), checkfirst=True)


def downgrade() -> None:
    from app.models import BoardSurvey, DepartmentReturnLine, DepartmentReturn
    for table in (BoardSurvey.__table__, DepartmentReturnLine.__table__, DepartmentReturn.__table__):
        table.drop(op.get_bind(), checkfirst=True)
