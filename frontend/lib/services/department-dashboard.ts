import type { CreateDepartmentRequest, DepartmentDashboardData, DepartmentInventoryRecord, DepartmentRequest } from "../types/inventory";

// In-memory adapter. Replace this module with API calls without changing dashboard components.
const inventoryRecords: DepartmentInventoryRecord[] = [
  { id: "INV-001", name: "Desktop computer", category: "Computing", transactions: [
    { id: "TX-001", kind: "receipt", quantity: 20, unitValue: 6400, postedAt: "2026-06-10" },
    { id: "TX-002", kind: "issue", quantity: 2, unitValue: 6400, postedAt: "2026-09-02" },
  ] },
  { id: "INV-002", name: "Projector", category: "AV equipment", transactions: [
    { id: "TX-003", kind: "receipt", quantity: 5, unitValue: 3850, postedAt: "2026-08-18" },
    { id: "TX-004", kind: "issue", quantity: 1, unitValue: 3850, postedAt: "2026-10-22" },
  ] },
  { id: "INV-003", name: "Office chair", category: "Furniture", transactions: [
    { id: "TX-005", kind: "receipt", quantity: 28, unitValue: 980, postedAt: "2026-07-05" },
    { id: "TX-006", kind: "issue", quantity: 2, unitValue: 980, postedAt: "2026-11-14" },
  ] },
  { id: "INV-004", name: "Network switch", category: "Networking", transactions: [
    { id: "TX-007", kind: "receipt", quantity: 3, unitValue: 2750, postedAt: "2026-08-28" },
    { id: "TX-008", kind: "issue", quantity: 1, unitValue: 2750, postedAt: "2026-11-26" },
  ] },
];

let requests: DepartmentRequest[] = [
  { id: "REQ-0248", item: "Projector", quantity: 1, estimatedValue: 3850, submittedAt: "12 Dec 2026", status: "submitted" },
  { id: "REQ-0246", item: "Laboratory chair", quantity: 6, estimatedValue: 5880, submittedAt: "10 Dec 2026", status: "approved" },
  { id: "REQ-0241", item: "Network cable", quantity: 12, estimatedValue: 720, submittedAt: "08 Dec 2026", status: "ready" },
];

const activity = [
  { id: "ACT-01", title: "Equipment received", description: "Two desktop computers added to department stock.", occurredAt: "Today, 10:42 AM" },
  { id: "ACT-02", title: "Request approved", description: "Laboratory chair requisition approved.", occurredAt: "Yesterday" },
];

const signedQuantity = (kind: DepartmentInventoryRecord["transactions"][number]["kind"], quantity: number) =>
  kind === "receipt" || kind === "return" ? quantity : -quantity;

export const departmentDashboardService = {
  async getDashboard(): Promise<DepartmentDashboardData> {
    const inventory = inventoryRecords.map((record) => {
      const onHand = record.transactions.reduce((total, transaction) => total + signedQuantity(transaction.kind, transaction.quantity), 0);
      const stockValue = record.transactions.reduce((total, transaction) => total + signedQuantity(transaction.kind, transaction.quantity) * transaction.unitValue, 0);
      return { ...record, onHand, stockValue };
    });
    return structuredClone({ departmentName: "Computer Science", inventory, requests, activity });
  },

  async createRequest(input: CreateDepartmentRequest): Promise<DepartmentRequest> {
    const request: DepartmentRequest = {
      ...input,
      id: `REQ-${String(Date.now()).slice(-4)}`,
      submittedAt: new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric" }).format(new Date()),
      status: "submitted",
    };
    requests = [request, ...requests];
    return structuredClone(request);
  },
};
