import type { Attachment, BoardSurveyRecord, Category, Item, PurchaseRequest, Receipt, ReorderRecord, Requisition, ReversalProposal, Transaction, User } from "../types/domain";

export let demoUsers: User[] = [
  { id: "USR-001", name: "Ama Mensah", email: "ama.mensah@htu.edu.gh", role: "head-of-stores" },
  { id: "USR-004", name: "Yaw Boateng", email: "yaw.boateng@htu.edu.gh", role: "storekeeper" },
  { id: "USR-002", name: "Kofi Asare", email: "kofi.asare@htu.edu.gh", role: "department-user", department: "Computer Science" },
  { id: "USR-003", name: "Esi Owusu", email: "esi.owusu@htu.edu.gh", role: "head-of-stores" },
  { id: "USR-005", name: "Director of Finance", email: "director.finance@htu.edu.gh", role: "director-finance" },
  { id: "USR-006", name: "Internal Audit", email: "audit@htu.edu.gh", role: "internal-audit" },
];

export function replaceDemoUsers(users: User[]) { demoUsers = users; }

export const categories: Category[] = [
  { id: "CAT-001", name: "Stationery", description: "Everyday office and classroom supplies", active: true },
  { id: "CAT-002", name: "Teaching materials", description: "Materials and equipment for teaching", active: true },
  { id: "CAT-003", name: "IT accessories", description: "Computer accessories and peripherals", active: true },
];

export const attachments: Attachment[] = [
  { id: "ATT-001", fileName: "delivery-note-104.pdf", mimeType: "application/pdf", sizeBytes: 183204, documentType: "waybill", uploadedAt: "2026-12-08T09:20:00Z" },
  { id: "ATT-002", fileName: "classroom-request.pdf", mimeType: "application/pdf", sizeBytes: 94016, uploadedAt: "2026-12-10T13:05:00Z" },
  { id: "ATT-003", fileName: "survey-condition-report.pdf", mimeType: "application/pdf", sizeBytes: 122880, documentType: "survey-supporting", uploadedAt: "2026-12-11T14:00:00Z" },
];

export const items: Item[] = [
  { id: "ITM-001", sku: "ST-014", name: "A4 copier paper", categoryId: "CAT-001", unit: "ream", minimumQuantity: 40, reorderLevel: 80, leadTimeDays: 5, unitValue: 72, createdAt: "2026-06-11T10:00:00Z" },
  { id: "ITM-002", sku: "ST-028", name: "Whiteboard markers", categoryId: "CAT-001", unit: "box", minimumQuantity: 10, reorderLevel: 25, leadTimeDays: 7, unitValue: 48, createdAt: "2026-06-11T10:00:00Z" },
  { id: "ITM-003", sku: "TM-006", name: "Laboratory safety goggles", categoryId: "CAT-002", unit: "pair", minimumQuantity: 12, reorderLevel: 30, leadTimeDays: 14, unitValue: 95, createdAt: "2026-07-02T10:00:00Z" },
  { id: "ITM-004", sku: "TM-019", name: "Geometry set", categoryId: "CAT-002", unit: "set", minimumQuantity: 8, reorderLevel: 20, leadTimeDays: 7, unitValue: 130, createdAt: "2026-07-02T10:00:00Z" },
  { id: "ITM-005", sku: "IT-003", name: "Wireless mouse", categoryId: "CAT-003", unit: "each", minimumQuantity: 5, reorderLevel: 15, leadTimeDays: 14, unitValue: 185, createdAt: "2026-08-15T10:00:00Z" },
  { id: "ITM-006", sku: "IT-011", name: "HDMI cable, 2 m", categoryId: "CAT-003", unit: "each", minimumQuantity: 4, reorderLevel: 12, leadTimeDays: 10, unitValue: 110, createdAt: "2026-08-15T10:00:00Z" },
];

export const transactions: Transaction[] = [
  { id: "TXN-001", reference: "GRN-2026-041", type: "receipt", status: "posted", itemId: "ITM-001", quantity: 180, unitValue: 72, occurredAt: "2026-12-08T09:20:00Z", postedBy: "USR-001", attachmentIds: ["ATT-001"] },
  { id: "TXN-002", reference: "ISS-2026-096", type: "issue", status: "posted", itemId: "ITM-001", quantity: 42, unitValue: 72, occurredAt: "2026-12-09T11:00:00Z", postedBy: "USR-001", attachmentIds: [] },
  { id: "TXN-003", reference: "GRN-2026-044", type: "receipt", status: "posted", itemId: "ITM-002", quantity: 55, unitValue: 48, occurredAt: "2026-12-08T09:20:00Z", postedBy: "USR-001", attachmentIds: ["ATT-001"] },
  { id: "TXN-004", reference: "ISS-2026-101", type: "issue", status: "posted", itemId: "ITM-002", quantity: 38, unitValue: 48, occurredAt: "2026-12-10T14:00:00Z", postedBy: "USR-001", attachmentIds: [] },
  { id: "TXN-005", reference: "GRN-2026-052", type: "receipt", status: "posted", itemId: "ITM-003", quantity: 72, unitValue: 95, occurredAt: "2026-12-06T12:00:00Z", postedBy: "USR-001", attachmentIds: [] },
  { id: "TXN-006", reference: "ISS-2026-105", type: "issue", status: "posted", itemId: "ITM-003", quantity: 18, unitValue: 95, occurredAt: "2026-12-11T09:30:00Z", postedBy: "USR-001", attachmentIds: [] },
  { id: "TXN-007", reference: "GRN-2026-061", type: "receipt", status: "posted", itemId: "ITM-004", quantity: 36, unitValue: 130, occurredAt: "2026-12-05T10:30:00Z", postedBy: "USR-001", attachmentIds: [] },
  { id: "TXN-008", reference: "ISS-2026-108", type: "issue", status: "posted", itemId: "ITM-004", quantity: 9, unitValue: 130, occurredAt: "2026-12-11T10:00:00Z", postedBy: "USR-001", attachmentIds: [] },
  { id: "TXN-009", reference: "GRN-2026-064", type: "receipt", status: "posted", itemId: "ITM-005", quantity: 24, unitValue: 185, occurredAt: "2026-12-07T15:00:00Z", postedBy: "USR-001", attachmentIds: [] },
  { id: "TXN-010", reference: "ISS-2026-112", type: "issue", status: "posted", itemId: "ITM-005", quantity: 8, unitValue: 185, occurredAt: "2026-12-11T15:00:00Z", postedBy: "USR-001", attachmentIds: [] },
  { id: "TXN-011", reference: "GRN-2026-068", type: "receipt", status: "posted", itemId: "ITM-006", quantity: 18, unitValue: 110, occurredAt: "2026-12-08T11:00:00Z", postedBy: "USR-001", attachmentIds: [] },
  { id: "TXN-012", reference: "ISS-2026-115", type: "issue", status: "posted", itemId: "ITM-006", quantity: 8, unitValue: 110, occurredAt: "2026-12-12T08:45:00Z", postedBy: "USR-001", attachmentIds: [] },
  { id: "TXN-013", reference: "IV-2026-028-1", type: "issue", status: "posted", itemId: "ITM-005", quantity: 2, unitValue: 185, occurredAt: "2026-12-12T09:10:00Z", postedBy: "USR-001", attachmentIds: [], department: "Computer Science", requisitionId: "REQ-003", receivingOfficer: "Kofi Asare" },
  { id: "TXN-014", reference: "ISS-2026-121", type: "issue", status: "posted", itemId: "ITM-002", quantity: 10, unitValue: 48, occurredAt: "2026-12-12T09:25:00Z", postedBy: "USR-001", attachmentIds: [], department: "Business Administration" },
];

export const requisitions: Requisition[] = [
    { id: "REQ-001", reference: "REQ-2026-018", requesterId: "USR-002", department: "Computer Science", status: "submitted", lines: [{ itemId: "ITM-005", quantity: 3, purpose: "Replace worn-out mice in the computer lab", estimatedUnitValue: 185 }, { itemId: "ITM-006", quantity: 5, purpose: "Connect presentation displays in lecture rooms", estimatedUnitValue: 110 }], createdAt: "2026-12-12T08:20:00Z", attachments: [attachments[1]] },
    { id: "REQ-002", reference: "REQ-2026-015", requesterId: "USR-002", department: "Computer Science", status: "approved", lines: [{ itemId: "ITM-003", quantity: 12, purpose: "Protect students during practical laboratory sessions", estimatedUnitValue: 95, approvedQuantity: 12, issuedQuantity: 0 }], createdAt: "2026-12-10T13:00:00Z", attachments: [] },
    { id: "REQ-003", reference: "REQ-2026-012", requesterId: "USR-002", department: "Computer Science", status: "partly-issued", lines: [{ itemId: "ITM-005", quantity: 4, purpose: "Equip the new programming lab workstations", estimatedUnitValue: 185, approvedQuantity: 4, issuedQuantity: 2 }], createdAt: "2026-12-06T09:30:00Z", attachments: [] },
    { id: "REQ-004", reference: "REQ-2026-009", requesterId: "USR-002", department: "Computer Science", status: "rejected", lines: [{ itemId: "ITM-004", quantity: 10, purpose: "Support geometry demonstrations in first-year classes", estimatedUnitValue: 130 }], createdAt: "2026-12-03T11:45:00Z", attachments: [], rejectionReason: "Please provide the course and class-size justification.", reviewedBy: "USR-003", reviewedAt: "2026-12-04T10:00:00Z" },
];

export const receipts: Receipt[] = [
  { id: "RCT-001", reference: "GRN-2026-041", supplier: "Accra Office Supplies Ltd.", purchaseOrder: "PO-2026-077", transactionId: "TXN-001", receivedAt: "2026-12-08T09:20:00Z", invoiceNumber: "INV-HTU-104", waybillNumber: "WB-104", purchaseType: "normal", costedAt: "2026-12-08T10:00:00Z", lines: [{ itemId: "ITM-001", quantity: 180, unitCost: 72, value: 12960, serialNumbers: [] }], attachments: [attachments[0]] },
  { id: "RCT-002", reference: "GRN-2026-044", supplier: "Campus Learning Supplies", transactionId: "TXN-003", receivedAt: "2026-12-08T09:20:00Z", invoiceNumber: "CLS-8807", purchaseType: "petty-cash", pettyCashAmount: 2640, costedAt: "2026-12-08T10:00:00Z", lines: [{ itemId: "ITM-002", quantity: 55, unitCost: 0, value: 0, serialNumbers: [] }], attachments: [attachments[0]] },
];

export const purchaseRequests: PurchaseRequest[] = [
  { id: "PUR-001", reference: "PR-2026-001", requestedBy: "USR-003", purpose: "Restock copier paper", budgetDepartment: "General Stores", fiscalYear: 2026, status: "approved", createdAt: "2026-12-10T10:00:00Z", reviewedAt: "2026-12-10T11:00:00Z", reviewedBy: "USR-005", lines: [{ itemId: "ITM-001", quantity: 12, receivedQuantity: 0, costedQuantity: 0, estimatedUnitCost: 70 }] },
];

export const reversalProposals: ReversalProposal[] = [
  { id: "RVP-001", transactionId: "TXN-014", reference: "ISS-2026-121", reason: "Duplicate issue record entered in error.", proposedBy: "USR-001", proposedAt: "2026-12-12T10:00:00Z", status: "pending" },
];

export const reorders: ReorderRecord[] = [
  { id: "RDO-001", reference: "RO-2026-006", itemId: "ITM-002", quantity: 60, requestedAt: "2026-12-02T12:00:00Z", expectedLeadTimeDays: 7, expectedDeliveryAt: "2026-12-09T00:00:00Z", createdBy: "USR-001" },
  { id: "RDO-002", reference: "RO-2026-004", itemId: "ITM-006", quantity: 24, requestedAt: "2026-11-10T12:00:00Z", expectedLeadTimeDays: 10, expectedDeliveryAt: "2026-11-20T00:00:00Z", deliveredAt: "2026-11-22T12:00:00Z", deliveredBy: "USR-001", createdBy: "USR-001" },
];

export const boardSurveys: BoardSurveyRecord[] = [
  { id: "BSV-001", reference: "BOS-2026-001", itemId: "ITM-003", quantity: 2, unitValue: 95, value: 190, reason: "Protective coatings have cracked and no longer provide a safe seal.", condition: "unserviceable", serialNumbers: [], status: "recorded", recordedAt: "2026-12-11T14:00:00Z", recordedBy: "USR-001", attachmentIds: ["ATT-003"], statusHistory: [{ status: "recorded", changedAt: "2026-12-11T14:00:00Z", changedBy: "USR-001" }] },
  { id: "BSV-002", reference: "BOS-2026-002", itemId: "ITM-004", quantity: 1, unitValue: 130, value: 130, reason: "Damaged hinge; awaiting the Head of Stores inspection.", condition: "damaged", serialNumbers: [], status: "under-review", recordedAt: "2026-12-09T10:00:00Z", recordedBy: "USR-001", reviewedAt: "2026-12-10T10:30:00Z", reviewedBy: "USR-001", attachmentIds: [], statusHistory: [{ status: "recorded", changedAt: "2026-12-09T10:00:00Z", changedBy: "USR-001" }, { status: "under-review", changedAt: "2026-12-10T10:30:00Z", changedBy: "USR-001" }] },
];
