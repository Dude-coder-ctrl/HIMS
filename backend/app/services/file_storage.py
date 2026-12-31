import base64
import binascii
from pathlib import Path
from uuid import uuid4

from fastapi import HTTPException, status

from app.core.config import get_settings

MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024
ALLOWED_MIME_PREFIXES = ("image/",)
ALLOWED_MIME_TYPES = {"application/pdf"}


def save_data_url(file_name: str, mime_type: str, data_url: str) -> tuple[str, int]:
    prefix = f"data:{mime_type};base64,"
    if mime_type not in ALLOWED_MIME_TYPES and not mime_type.startswith(ALLOWED_MIME_PREFIXES):
        raise HTTPException(status_code=422, detail="Only PDF and image attachments are allowed")
    if mime_type == "image/svg+xml" or not data_url.startswith(prefix):
        raise HTTPException(status_code=422, detail="Attachment data does not match its declared file type")
    try:
        content = base64.b64decode(data_url[len(prefix):], validate=True)
    except (binascii.Error, ValueError):
        raise HTTPException(status_code=422, detail="Attachment data is invalid") from None
    if not content or len(content) > MAX_ATTACHMENT_BYTES:
        raise HTTPException(status_code=413, detail="Each attachment must be 10 MB or smaller")
    root = Path(get_settings().upload_dir).resolve()
    root.mkdir(parents=True, exist_ok=True)
    storage_key = f"{uuid4().hex}.blob"
    path = (root / storage_key).resolve()
    if root not in path.parents:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid attachment path")
    path.write_bytes(content)
    return storage_key, len(content)


def attachment_path(storage_key: str) -> Path:
    root = Path(get_settings().upload_dir).resolve()
    path = (root / storage_key).resolve()
    if root not in path.parents or not path.is_file():
        raise HTTPException(status_code=404, detail="Attachment file not found")
    return path

