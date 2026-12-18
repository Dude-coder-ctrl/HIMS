export type UserRole =
  | "department-user"
  | "storekeeper"
  | "head-of-stores"
  | "director-finance"
  | "internal-audit";

export type User = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  department?: string;
  jobTitle?: string;
  avatarUrl?: string;
  active?: boolean;
};

export type Category = { id: string; name: string; description: string; active: boolean };

export type Attachment = {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
  documentType?: "invoice" | "waybill" | "survey-supporting";
  previewData?: string;
};

export type Item = {
  id: string;
  sku: string;
  name: string;
  categoryId: string;
  unit: string;
  minimumQuantity?: number;
  reorderLevel?: number;
  maximumQuantity?: number;
  leadTimeDays?: number;
  tracksSerialNumbers?: boolean;
  unitValue: number;
  createdAt: string;
};

export type TransactionType = "receipt" | "issue" | "disposal" | "return" | "adjustment" | "reversal";
export type TransactionStatus = "draft" | "posted" | "reversed";
export type TransactionSource = "opening-stock-import" | "past-transactions-import";

export type Transaction = {
  id: string;
  reference: string;
  type: TransactionType;
  status: TransactionStatus;
  itemId: string;
  quantity: number;
  unitValue: number;
  valueAdjustment?: number;
  adjustmentDirection?: "increase" | "decrease";
  occurredAt: string;
  postedBy: string;
  reversedTransactionId?: string;
  reversalReason?: string;
  attachmentIds: string[];
  receiptId?: string;
  serialNumbers?: string[];
  department?: string;
  requisitionId?: string;
  receivingOfficer?: string;
  counterparty?: string;
  purpose?: string;
  notes?: string;
  source?: TransactionSource;
  boardSurveyId?: string;
  unserviceableRecordId?: string;
};

export type BoardSurveyStatus = "recorded" | "under-review" | "approved-for-disposal" | "disposed";
export type BoardSurveyCondition = "unserviceable" | "poor" | "damaged" | "obsolete" | "beyond-repair";
export type BoardSurveyRecord = {
  id: string;
  reference: string;
  itemId: string;
  quantity: number;
  unitValue: number;
  value: number;
  reason: string;
  condition: BoardSurveyCondition;
  originDepartment?: string;
  unserviceableRecordId?: string;
  serialNumbers: string[];
  status: BoardSurveyStatus;
  recordedAt: string;
  recordedBy: string;
  reviewedAt?: string;
  reviewedBy?: string;
  disposedAt?: string;
  disposedBy?: string;
  disposedValue?: number;
  disposalTransactionId?: string;
  attachmentIds: string[];
  statusHistory: { status: BoardSurveyStatus; changedAt: string; changedBy: string }[];
};

export type ReturnClassification = "serviceable" | "unserviceable";
export type ReturnLineStatus = "submitted" | "approved" | "rejected";
export type DepartmentReturnLine = {
  id: string;
  itemId: string;
  quantity: number;
  classification: ReturnClassification;
  reason: string;
  attachments?: Attachment[];
  status: ReturnLineStatus;
  reviewedAt?: string;
  reviewedBy?: string;
  reviewedClassification?: ReturnClassification;
  unserviceableRecordId?: string;
};
export type DepartmentReturn = {
  id: string;
  reference: string;
  department: string;
  submittedBy: string;
  submittedAt: string;
  lines: DepartmentReturnLine[];
};
export type UnserviceableRecord = {
  id: string;
  reference: string;
  itemId: string;
  quantity: number;
  reason: string;
  originDepartment: string;
  originReturnId?: string;
  originReturnLineId?: string;
  recordedAt: string;
  approvedAt: string;
  approvedBy: string;
  recordedBy: string;
  surveyReservedQuantity: number;
  disposedQuantity: number;
};

export type RequisitionStatus = "draft" | "submitted" | "approved" | "rejected" | "partly-issued" | "issued";
export type RequisitionLine = { itemId: string; quantity: number; estimatedUnitValue: number; purpose?: string; approvedQuantity?: number; issuedQuantity?: number };

export type Requisition = {
  id: string;
  reference: string;
  requesterId: string;
  department: string;
  status: RequisitionStatus;
  lines: RequisitionLine[];
  createdAt: string;
  attachments: Attachment[];
  purpose?: string;
  rejectionReason?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  voucherReferences?: string[];
  receiptConfirmedAt?: string;
  receiptConfirmedBy?: string;
};

export type IssueVoucherLine = { itemId: string; quantity: number; unitValue: number; serialNumbers: string[]; transactionId: string };
export type IssueVoucher = { id: string; reference: string; requisitionId: string; department: string; receivingOfficer: string; issuedBy: string; issuedAt: string; receivedAt?: string; receivedBy?: string; lines: IssueVoucherLine[] };

export type ReorderRecord = {
  id: string;
  reference: string;
  itemId: string;
  quantity: number;
  requestedAt: string;
  expectedLeadTimeDays?: number;
  expectedDeliveryAt?: string;
  deliveredAt?: string;
  deliveredBy?: string;
  createdBy: string;
};

export type InAppNotification = {
  id: string;
  title: string;
  message: string;
  href: string;
  createdAt: string;
  isRead: boolean;
  tone: "info" | "warning" | "danger" | "success";
};

export type ReceiptLine = {
  itemId: string;
  quantity: number;
  unitCost: number;
  value: number;
  serialNumbers: string[];
  receiptInformation?: {
    supplier: string;
    receivedAt: string;
    purchaseOrder?: string;
    invoiceNumber?: string;
    waybillNumber?: string;
  };
  attachments?: Attachment[];
};

export type Receipt = {
  id: string;
  reference: string;
  supplier: string;
  purchaseOrder?: string;
  transactionId?: string;
  receivedAt: string;
  attachments: Attachment[];
  invoiceNumber?: string;
  waybillNumber?: string;
  purchaseType?: "normal" | "petty-cash";
  pettyCashAmount?: number;
  costedAt?: string;
  budgetDepartment?: string;
  lines?: ReceiptLine[];
  department?: string;
};

export type InventoryBalance = { itemId: string; quantity: number; value: number };

export type PurchaseRequestStatus = "submitted" | "approved" | "rejected";
export type PurchaseRequest = {
  id: string;
  reference: string;
  requestedBy: string;
  purpose: string;
  budgetDepartment?: string;
  fiscalYear?: number;
  status: PurchaseRequestStatus;
  createdAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
  lines: { itemId: string; quantity: number; receivedQuantity?: number; costedQuantity?: number; estimatedUnitCost?: number }[];
};

export type ReversalProposal = { id: string; transactionId: string; reference: string; reason: string; proposedBy: string; proposedAt: string; status: "pending" | "approved" | "rejected"; reviewedBy?: string; reviewedAt?: string };
