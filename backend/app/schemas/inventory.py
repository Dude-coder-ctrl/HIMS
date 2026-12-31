from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class CategoryCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=500)

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        return value.strip()


class CategoryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    name: str
    description: str
    active: bool


class ItemFields(BaseModel):
    sku: str = Field(min_length=1, max_length=80)
    name: str = Field(min_length=1, max_length=200)
    category_id: str
    unit: str = Field(min_length=1, max_length=48)
    minimum_quantity: int | None = Field(default=None, ge=0)
    reorder_level: int | None = Field(default=None, ge=0)
    maximum_quantity: int | None = Field(default=None, ge=0)
    lead_time_days: int | None = Field(default=None, ge=0)
    tracks_serial_numbers: bool = False

    @field_validator("sku", "name", "unit")
    @classmethod
    def trim_required_text(cls, value: str) -> str:
        return value.strip()


class ItemCreate(ItemFields):
    opening_quantity: int = Field(default=0, ge=0)
    unit_value: Decimal = Field(default=Decimal("0.00"), ge=0, max_digits=14, decimal_places=2)


class ItemUpdate(ItemFields):
    pass


class ItemResponse(ItemFields):
    model_config = ConfigDict(from_attributes=True)

    id: str
    category_name: str
    quantity: int
    stock_value: Decimal
    unit_value: Decimal
    on_order_quantity: int = 0
    created_at: datetime


class BalanceResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    item_id: str
    quantity: int
    value: Decimal
    updated_at: datetime


class TransactionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    reference: str
    type: str
    item_id: str
    quantity: int
    unit_value: Decimal
    value_adjustment: Decimal
    occurred_at: datetime
    posted_at: datetime
    posted_by: str
    department_id: str | None
    purpose: str | None
    notes: str | None
    reverses_transaction_id: str | None


class PurchaseRequestLineCreate(BaseModel):
    item_id: str
    quantity: int = Field(gt=0)
    estimated_unit_cost: Decimal | None = Field(default=None, ge=0, max_digits=14, decimal_places=2)


class PurchaseRequestCreate(BaseModel):
    purpose: str = Field(min_length=5, max_length=500)
    budget_department_id: str | None = None
    fiscal_year: int | None = Field(default=None, ge=2000, le=2200)
    lines: list[PurchaseRequestLineCreate] = Field(min_length=1)

    @model_validator(mode="after")
    def unique_items(self):
        ids = [line.item_id for line in self.lines]
        if len(ids) != len(set(ids)):
            raise ValueError("Each item may appear only once on a purchase request")
        return self


class PurchaseRequestLineResponse(BaseModel):
    id: str
    item_id: str
    item_name: str
    quantity: int
    received_quantity: int
    estimated_unit_cost: Decimal | None


class PurchaseRequestResponse(BaseModel):
    id: str
    reference: str
    requested_by: str
    purpose: str
    budget_department_id: str | None
    fiscal_year: int | None
    status: Literal["approved", "rejected"]
    created_at: datetime
    lines: list[PurchaseRequestLineResponse]


class ReceiptLineCreate(BaseModel):
    item_id: str
    quantity: int = Field(gt=0)
    serial_numbers: list[str] = Field(default_factory=list)
    supplier: str = Field(min_length=2, max_length=200)
    received_at: datetime
    purchase_order: str | None = Field(default=None, max_length=120)
    invoice_number: str | None = Field(default=None, max_length=120)
    waybill_number: str | None = Field(default=None, max_length=120)
    unit_cost: Decimal = Field(default=Decimal("0.00"), ge=0, max_digits=14, decimal_places=2)
    attachments: list["AttachmentCreate"] = Field(min_length=1)


class AttachmentCreate(BaseModel):
    file_name: str = Field(min_length=1, max_length=255)
    mime_type: str = Field(min_length=3, max_length=120)
    document_type: Literal["invoice", "waybill", "survey-supporting"]
    data_url: str = Field(min_length=20, max_length=14_000_000)


class ReceiptCreate(BaseModel):
    supplier: str = Field(min_length=1, max_length=200)
    received_at: datetime
    purchase_type: Literal["normal", "petty-cash"]
    purchase_order: str | None = Field(default=None, max_length=120)
    invoice_number: str | None = Field(default=None, max_length=120)
    waybill_number: str | None = Field(default=None, max_length=120)
    petty_cash_amount: Decimal | None = Field(default=None, ge=0, max_digits=14, decimal_places=2)
    budget_department_id: str | None = None
    issue_immediately_department_id: str | None = None
    issue_immediately_department_name: str | None = Field(default=None, min_length=2, max_length=120)
    lines: list[ReceiptLineCreate] = Field(min_length=1)

    @field_validator("supplier")
    @classmethod
    def trim_supplier(cls, value: str) -> str:
        return value.strip()

    @model_validator(mode="after")
    def unique_items_and_reference(self):
        ids = [line.item_id for line in self.lines]
        if len(ids) != len(set(ids)):
            raise ValueError("Each item may appear only once per receipt")
        if any(not any(file.document_type in ("invoice", "waybill") for file in line.attachments) for line in self.lines):
            raise ValueError("Attach an invoice or waybill document to every receipt line")
        if not (self.invoice_number or self.waybill_number):
            raise ValueError("Enter an invoice or waybill number")
        if self.purchase_type == "normal" and any(not line.purchase_order for line in self.lines):
            raise ValueError("Normal purchases require an approved purchase request for every line")
        if self.purchase_type == "petty-cash" and self.petty_cash_amount is None:
            raise ValueError("Enter the petty-cash amount")
        if any(not (line.invoice_number or line.waybill_number) for line in self.lines):
            raise ValueError("Enter an invoice or waybill number for every line")
        return self


class ReceiptLineResponse(BaseModel):
    id: str
    item_id: str
    item_name: str
    item_code: str
    unit: str
    quantity: int
    unit_cost: Decimal
    value: Decimal
    serial_numbers: list[str]
    transaction_id: str
    attachments: list["AttachmentResponse"]


class AttachmentResponse(BaseModel):
    id: str
    file_name: str
    mime_type: str
    document_type: str
    size_bytes: int
    uploaded_at: datetime
    download_url: str


class ReceiptResponse(BaseModel):
    id: str
    reference: str
    supplier: str
    purchase_order: str | None
    received_at: datetime
    invoice_number: str | None
    waybill_number: str | None
    purchase_type: str
    petty_cash_amount: Decimal | None
    budget_department_id: str | None
    department_id: str | None
    created_by: str
    total_value: Decimal
    total_quantity: int
    lines: list[ReceiptLineResponse]

