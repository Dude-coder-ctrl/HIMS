from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from sqlalchemy import select

from app.api.dependencies import DbSession, require_roles
from app.models.attachment import Attachment
from app.models.user import User
from app.services.file_storage import attachment_path

router = APIRouter(tags=["attachments"])
DocumentReader = Annotated[User, Depends(require_roles("head-of-stores", "storekeeper", "director-finance", "internal-audit"))]


@router.get("/attachments/{attachment_id}")
def download_attachment(attachment_id: str, db: DbSession, _user: DocumentReader) -> FileResponse:
    attachment = db.scalar(select(Attachment).where(Attachment.id == attachment_id))
    if attachment is None:
        raise HTTPException(status_code=404, detail="Attachment not found")
    return FileResponse(attachment_path(attachment.storage_key), media_type=attachment.mime_type, filename=attachment.file_name, content_disposition_type="inline")

