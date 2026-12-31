from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, model_validator


class RequisitionLineCreate(BaseModel):
    item_id: str
    quantity: int = Field(gt=0)
    purpose: str = Field(min_length=3, max_length=500)


class RequisitionCreate(BaseModel):
    purpose: str = Field(min_length=3, max_length=500)
    status: Literal["draft", "submitted"] = "submitted"
    lines: list[RequisitionLineCreate] = Field(min_length=1)

    @model_validator(mode="after")
    def unique_items(self):
        ids = [line.item_id for line in self.lines]
        if len(ids) != len(set(ids)):
            raise ValueError("Each item may appear only once on a requisition")
        return self


class RequisitionReview(BaseModel):
    decision: Literal["approve", "reject"]
    approved_quantities: list[int] | None = None
    reason: str | None = Field(default=None, max_length=500)


class IssueLineCreate(BaseModel):
    quantity: int = Field(ge=0)
    serial_numbers: list[str] = Field(default_factory=list)


class IssueCreate(BaseModel):
    receiving_officer: str = Field(min_length=2, max_length=160)
    lines: list[IssueLineCreate] = Field(min_length=1)


class RequisitionLineResponse(BaseModel):
    id: str
    item_id: str
    item_name: str
    item_code: str
    unit: str
    quantity: int
    purpose: str
    approved_quantity: int | None
    issued_quantity: int
    available_quantity: int


class RequisitionResponse(BaseModel):
    id: str
    reference: str
    requester_id: str
    requester_name: str
    department_id: str
    department: str
    status: str
    purpose: str
    rejection_reason: str | None
    reviewed_by: str | None
    reviewed_at: datetime | None
    created_at: datetime
    lines: list[RequisitionLineResponse]


class VoucherResponse(BaseModel):
    id: str
    reference: str
    requisition_id: str
    requisition_reference: str
    department: str
    receiving_officer: str
    issued_by: str
    issued_at: datetime
    received_at: datetime | None
    received_by: str | None
    lines: list[dict]
