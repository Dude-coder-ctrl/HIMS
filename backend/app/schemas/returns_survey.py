from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.inventory import AttachmentCreate


class ReturnLineCreate(BaseModel):
    item_id: str
    quantity: int = Field(gt=0)
    purpose: str = Field(min_length=3, max_length=500)


class ReturnCreate(BaseModel):
    lines: list[ReturnLineCreate] = Field(min_length=1)


class ReturnReviewLine(BaseModel):
    line_id: str
    decision: Literal["approve", "reject"] = "approve"
    classification: Literal["serviceable", "unserviceable"]


class ReturnReview(BaseModel):
    lines: list[ReturnReviewLine] = Field(min_length=1)


class SurveyCreate(BaseModel):
    item_id: str
    return_line_id: str | None = None
    quantity: int = Field(gt=0)
    reason: str = Field(min_length=5, max_length=2000)
    attachments: list[AttachmentCreate] = Field(default_factory=list)


class SurveyTransition(BaseModel):
    status: Literal["under-review", "approved-for-disposal", "disposed"]
