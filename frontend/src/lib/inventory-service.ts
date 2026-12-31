import { attachments as seededAttachments, boardSurveys as seededBoardSurveys, categories as seededCategories, demoUsers, items as seededItems, purchaseRequests as seededPurchaseRequests, receipts as seededReceipts, reorders as seededReorders, requisitions as seededRequisitions, reversalProposals as seededReversalProposals, replaceDemoUsers, transactions as seededTransactions } from "../data/mock-data";
import type { Attachment, BoardSurveyRecord, BoardSurveyStatus, Category, DepartmentReturn, DepartmentReturnLine, InAppNotification, InventoryBalance, IssueVoucher, Item, PurchaseRequest, Receipt, ReceiptLine, ReorderRecord, Requisition, RequisitionLine, ReversalProposal, Transaction, UnserviceableRecord, UserRole } from "../types/domain";
import { calculateBalance, canPerform, canReviewDepartment, type InventoryAction } from "./inventory-rules";
import { buildDashboardActivities, filterDashboardActivities, type DashboardActivityFilters } from "./dashboard-activity";
import type { OpeningStockRow, PastTransactionRow } from "./stock-import";
import { apiInventory } from "./api-inventory";

let categoryStore = structuredClone(seededCategories);
let itemStore = structuredClone(seededItems);
let transactionStore = structuredClone(seededTransactions);
let receiptStore = structuredClone(seededReceipts);
let attachmentStore = structuredClone(seededAttachments);
let requisitionStore = structuredClone(seededRequisitions);
let issueVoucherStore: IssueVoucher[] = [];
let reorderStore = structuredClone(seededReorders);
let boardSurveyStore = structuredClone(seededBoardSurveys);
let departmentReturnStore: DepartmentReturn[] = [];
let unserviceableStore: UnserviceableRecord[] = [];
// Retire the old Finance queue in-place for this demo session so no submitted request stays blocked.
let purchaseRequestStore = structuredClone(seededPurchaseRequests.map((request) => request.status === "submitted" ? { ...request, status: "approved" as const, reviewedAt: request.createdAt, reviewedBy: request.requestedBy } : request));
let reversalProposalStore = structuredClone(seededReversalProposals);
const extraActivities: ReportActivity[] = [];
const costedOpeningItems = new Set<string>();
const openingStockBaselineStore = new Map<string, { quantity: number; date: string; source: "manual" | "import"; unitValue: number; costed: boolean }>();
const readNotificationIds = new Set<string>();
let activeRole: UserRole = "head-of-stores";
let activeUserId = "USR-001";

export function setInventoryServiceRole(role: UserRole, userId?: string) { activeRole = role; if (userId) activeUserId = userId; }

const financialFields = new Set(["unitValue", "unitCost", "estimatedUnitValue", "estimatedUnitCost", "totalEstimate", "value", "valueAdjustment", "stockValue", "totalValue", "disposedValue", "pettyCashAmount", "allocated", "spent", "remaining", "utilization", "committed", "available"]);
function roleSafeResponse<T>(value: T): T {
  const financeDirector = activeRole === "director-finance";
  const clean = (entry: unknown): unknown => {
    if (Array.isArray(entry)) return entry.map(clean).filter((item) => item !== undefined);
    if (!entry || typeof entry !== "object") return entry;
    const record = entry as Record<string, unknown>;
    if (!financeDirector && record.documentType === "invoice") return undefined;
    const output: Record<string, unknown> = {};
    for (const [key, nested] of Object.entries(record)) {
      if (!financeDirector && financialFields.has(key)) continue;
      if (!financeDirector && key === "categoryValues") continue;
      output[key] = clean(nested);
    }
    return output;
  };
  return clean(value) as T;
}

export type ItemInput = Omit<Item, "id" | "createdAt" | "unitValue"> & { unitValue?: number };
export type NewItemInput = ItemInput & { unitValue: number; openingQuantity: number };
export const MAX_RETURN_PHOTOS_PER_ITEM = 5;
export const MAX_RETURN_PHOTO_SIZE_BYTES = 5 * 1024 * 1024;
export type ItemListRecord = Item & { categoryName: string; quantity: number; stockValue: number; onOrderQuantity: number };
export type DashboardItem = ItemListRecord & { category: string; value: number };
export type DashboardSnapshot = { items: DashboardItem[]; transactions: Transaction[]; categoryValues: { name: string; value: number }[]; requisitionCount: number };
export type ReceiptInput = Omit<Receipt, "id" | "reference" | "transactionId" | "attachments"> & {
  lines: (ReceiptLine & { receiptInformation?: NonNullable<ReceiptLine["receiptInformation"]>; attachments?: (Attachment & { documentType: "invoice" | "waybill"; previewData: string })[] })[];
  attachments: (Attachment & { documentType: "invoice" | "waybill"; previewData: string })[];
  issueImmediately?: boolean;
};
export type ReceiptListRecord = Receipt & { totalValue: number; totalQuantity: number; lineCount: number; serialSearchText: string; costingStatus: "Awaiting costing" | "Costed"; receivedByName: string };
export type ReceiptDetail = Omit<ReceiptListRecord, "lines"> & { lines: (ReceiptLine & { itemName: string; itemCode: string; unit: string })[]; transactions: Transaction[] };
export type RequisitionView = Omit<Requisition, "lines"> & { requesterName: string; totalValue: number; lines: (RequisitionLine & { itemName: string; itemCode: string; unit: string; tracksSerialNumbers: boolean; availableQuantity: number; availableSerials: string[] })[] };
export type NewRequisitionLine = { itemId: string; quantity: number; purpose: string };
export type IssueLineInput = { quantity: number; serialNumbers: string[] };
export type ReorderView = ReorderRecord & { itemName: string; itemCode: string; unit: string; actualDays?: number; overdue: boolean };
export type BoardSurveyView = BoardSurveyRecord & { itemName: string; itemCode: string; unit: string; onHand: number; attachments: Attachment[]; transactions: Transaction[] };
export type UnserviceableRecordView = UnserviceableRecord & { itemName: string; itemCode: string; unit: string; unitValue: number; availableForSurvey: number; approvedByName: string; recordedByName: string };
export type DepartmentReturnView = Omit<DepartmentReturn, "lines"> & { lines: (DepartmentReturnLine & { itemName: string; itemCode: string; unit: string; reviewedByName?: string })[]; submittedByName: string };
export type ReportTransaction = Transaction & { itemName: string; itemCode: string; categoryId: string; categoryName: string; officerName: string; departmentName: string };
export type ReportActivity = { id: string; occurredAt: string; event: string; reference: string; itemId?: string; itemName: string; itemCode: string; categoryId?: string; categoryName: string; department: string; quantity: number; value: number; officer: string; status: string; attachmentIds: string[] };
export type AuditDocument = Attachment & { linkedReference: string; context: string; itemName: string; categoryId?: string; department: string };
export type ReportsSnapshot = { items: ItemListRecord[]; receipts: ReceiptListRecord[]; requisitions: RequisitionView[]; transactions: ReportTransaction[]; reorders: ReorderView[]; surveys: BoardSurveyView[]; activities: ReportActivity[]; documents: AuditDocument[] };
export type DashboardAnalyticsSnapshot = {
  receipts: Pick<ReceiptListRecord, "receivedAt" | "purchaseType" | "pettyCashAmount" | "totalValue" | "department" | "budgetDepartment">[];
  transactions: Pick<ReportTransaction, "type" | "occurredAt" | "departmentName" | "itemName" | "itemCode" | "quantity" | "unitValue">[];
  departmentReturns: { reviewedAt: string; department: string }[];
  boardSurveys: { recordedAt: string }[];
};
export type OperationalDashboardAnalyticsSnapshot = {
  receipts: { receivedAt: string; receiptCount: number }[];
  transactions: { type: "issue"; occurredAt: string; departmentName: string; itemName: string; itemCode: string; quantity: number }[];
  approvals: { reviewedAt: string }[];
  departmentReturns: { reviewedAt: string }[];
};

function receiptRecord(receipt: Receipt): ReceiptListRecord {
  const lines = receipt.lines ?? [];
  const relatedTransactions = transactionStore.filter((transaction) => transaction.receiptId === receipt.id || transaction.id === receipt.transactionId);
  const receiptTransaction = relatedTransactions.find((transaction) => transaction.type === "receipt");
  const totalValue = receipt.purchaseType === "petty-cash" ? receipt.pettyCashAmount ?? 0 : lines.length ? lines.reduce((sum, line) => sum + line.value, 0) : relatedTransactions.filter((transaction) => transaction.type === "receipt").reduce((sum, transaction) => sum + transaction.quantity * transaction.unitValue, 0);
  const totalQuantity = lines.length ? lines.reduce((sum, line) => sum + line.quantity, 0) : relatedTransactions.filter((transaction) => transaction.type === "receipt").reduce((sum, transaction) => sum + transaction.quantity, 0);
  const serialSearchText = [...lines.flatMap((line) => line.serialNumbers ?? []), ...relatedTransactions.flatMap((transaction) => transaction.serialNumbers ?? [])].join(" ");
  const costingStatus = receipt.purchaseType === "petty-cash" ? receipt.pettyCashAmount === undefined ? "Awaiting costing" : "Costed" : receipt.costedAt ? "Costed" : "Awaiting costing";
  return { ...receipt, totalValue, totalQuantity, lineCount: lines.length || relatedTransactions.filter((transaction) => transaction.type === "receipt").length, serialSearchText, costingStatus, receivedByName: demoUsers.find((user) => user.id === receiptTransaction?.postedBy)?.name ?? "Not recorded" };
}

function availableSerialNumbers(itemId: string): string[] {
  const serials = new Set<string>();
  for (const transaction of transactionStore.filter((entry) => entry.itemId === itemId && entry.status === "posted")) {
    const list = transaction.serialNumbers ?? [];
    if (transaction.type === "receipt" || transaction.type === "return") list.forEach((serial) => serials.add(serial));
    if (transaction.type === "issue" || transaction.type === "disposal") list.forEach((serial) => serials.delete(serial));
    if (transaction.type === "reversal") {
      const original = transactionStore.find((entry) => entry.id === transaction.reversedTransactionId);
      if (original?.type === "receipt" || original?.type === "return") (original.serialNumbers ?? []).forEach((serial) => serials.delete(serial));
      if (original?.type === "issue") (original.serialNumbers ?? []).forEach((serial) => serials.add(serial));
      if (original?.type === "disposal") (original.serialNumbers ?? []).forEach((serial) => serials.add(serial));
    }
  }
  return [...serials].sort((a, b) => a.localeCompare(b));
}

function requisitionView(request: Requisition): RequisitionView {
  const requester = demoUsers.find((user) => user.id === request.requesterId);
  const lines = request.lines.map((line) => {
    const item = itemStore.find((entry) => entry.id === line.itemId);
    return { ...line, itemName: item?.name ?? "Unknown item", itemCode: item?.sku ?? "—", unit: item?.unit ?? "unit", tracksSerialNumbers: item?.tracksSerialNumbers ?? false, availableQuantity: balanceFor(line.itemId).quantity, availableSerials: availableSerialNumbers(line.itemId) };
  });
    return { ...structuredClone(request), requesterName: requester?.name ?? "Department requester", lines: lines.map((line) => ({ ...line, purpose: line.purpose ?? request.purpose })), totalValue: request.lines.reduce((sum, line) => sum + line.quantity * line.estimatedUnitValue, 0) };
}

function dayDifference(from: string, to: string) {
  return Math.floor((Date.parse(to.slice(0, 10)) - Date.parse(from.slice(0, 10))) / 86_400_000);
}

function reorderView(record: ReorderRecord): ReorderView {
  const item = itemStore.find((entry) => entry.id === record.itemId);
  const now = new Date().toISOString();
  const overdue = !record.deliveredAt && Boolean(record.expectedDeliveryAt && now.slice(0, 10) > record.expectedDeliveryAt.slice(0, 10));
  return { ...record, itemName: item?.name ?? "Unknown item", itemCode: item?.sku ?? "—", unit: item?.unit ?? "unit", actualDays: record.deliveredAt ? dayDifference(record.requestedAt, record.deliveredAt) : undefined, overdue };
}

function boardSurveyView(record: BoardSurveyRecord): BoardSurveyView {
  const item = itemStore.find((entry) => entry.id === record.itemId);
  const transactions = transactionStore.filter((entry) => entry.itemId === record.itemId && entry.status !== "draft").sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
  return { ...structuredClone(record), itemName: item?.name ?? "Unknown item", itemCode: item?.sku ?? "—", unit: item?.unit ?? "unit", onHand: balanceFor(record.itemId).quantity, attachments: record.attachmentIds.map((id) => attachmentStore.find((attachment) => attachment.id === id)).filter((attachment): attachment is Attachment => Boolean(attachment)), transactions };
}

function unserviceableView(record: UnserviceableRecord): UnserviceableRecordView {
  const item = itemStore.find((entry) => entry.id === record.itemId);
  return { ...structuredClone(record), itemName: item?.name ?? "Unknown item", itemCode: item?.sku ?? "—", unit: item?.unit ?? "unit", unitValue: item?.unitValue ?? 0, availableForSurvey: Math.max(0, record.quantity - record.surveyReservedQuantity - record.disposedQuantity), approvedByName: demoUsers.find((user) => user.id === record.approvedBy)?.name ?? record.approvedBy, recordedByName: demoUsers.find((user) => user.id === record.recordedBy)?.name ?? record.recordedBy };
}

function departmentReturnView(record: DepartmentReturn): DepartmentReturnView {
  return { ...structuredClone(record), submittedByName: demoUsers.find((user) => user.id === record.submittedBy)?.name ?? record.submittedBy, lines: record.lines.map((line) => { const item = itemStore.find((entry) => entry.id === line.itemId); return { ...line, itemName: item?.name ?? "Unknown item", itemCode: item?.sku ?? "—", unit: item?.unit ?? "unit", reviewedByName: line.reviewedBy ? demoUsers.find((user) => user.id === line.reviewedBy)?.name ?? line.reviewedBy : undefined }; }) };
}

function balanceFor(itemId: string): InventoryBalance {
  return calculateBalance(transactionStore, itemId);
}

function balanceAt(itemId: string, date: string): InventoryBalance {
  const throughDate = `${date.slice(0, 10)}T23:59:59.999Z`;
  return calculateBalance(transactionStore.filter((transaction) => transaction.occurredAt <= throughDate), itemId);
}

function isIsoCalendarDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function transactionAddsStock(transaction: Transaction) {
  return transaction.type === "receipt" || transaction.type === "return" || (transaction.type === "adjustment" && transaction.adjustmentDirection !== "decrease");
}

function validateItemDescription(input: Pick<Item, "sku" | "name" | "categoryId" | "unit" | "minimumQuantity" | "reorderLevel" | "maximumQuantity" | "leadTimeDays">) {
  if (!input.sku.trim() || !input.name.trim() || !input.unit.trim()) throw new Error("Enter an item code, item name, and unit.");
  if (!categoryStore.some((category) => category.id === input.categoryId && category.active)) throw new Error("Choose an active item category.");
  for (const [label, value] of [["Minimum quantity", input.minimumQuantity], ["Reorder level", input.reorderLevel], ["Maximum quantity", input.maximumQuantity], ["Lead time", input.leadTimeDays]] as const) {
    if (value !== undefined && (!Number.isInteger(value) || value < 0)) throw new Error(`${label} must be a non-negative whole number.`);
  }
}

function assertCan(userId: string, action: InventoryAction) {
  const actor = demoUsers.find((user) => user.id === userId && user.active !== false);
  const role = actor?.role;
  if (userId !== activeUserId || role !== activeRole || !canPerform(role, action)) throw new Error("Your current role cannot perform this action.");
  return role;
}

function assertHeadOfStores(userId: string) {
  const actor = demoUsers.find((user) => user.id === userId && user.active !== false);
  if (userId !== activeUserId || actor?.role !== activeRole || activeRole !== "head-of-stores") throw new Error("Only the Head of Stores can manage this record.");
}

function listRecord(item: Item): ItemListRecord {
  const balance = balanceFor(item.id);
  const onOrderQuantity = purchaseRequestStore.filter((request) => request.status === "approved").flatMap((request) => request.lines).filter((line) => line.itemId === item.id).reduce((sum, line) => sum + Math.max(0, line.quantity - (line.receivedQuantity ?? 0)), 0);
  return { ...item, categoryName: categoryStore.find((category) => category.id === item.categoryId)?.name ?? "Uncategorised", quantity: balance.quantity, stockValue: balance.value, onOrderQuantity };
}

const inventoryServiceMethods = {
  async getCatalog() {
    if (typeof window !== "undefined") return apiInventory.getCatalog();
    return { items: structuredClone(itemStore), categories: structuredClone(categoryStore) };
  },

  async getItems(): Promise<ItemListRecord[]> {
    if (typeof window !== "undefined") return apiInventory.getItems();
    return structuredClone(itemStore.map(listRecord));
  },

  async getOpeningStockBaselines() {
    return structuredClone([...openingStockBaselineStore.entries()].map(([itemId, baseline]) => ({ stockNo: itemStore.find((item) => item.id === itemId)?.sku ?? "", quantity: baseline.quantity, date: baseline.date })));
  },

  async importOpeningStock(rows: OpeningStockRow[], actorId: string) {
    assertCan(actorId, "stock:import");
    if (!rows.length) throw new Error("There are no valid opening stock rows to import.");
    const seen = new Set<string>();
    const prepared = rows.map((row) => {
      const sku = row.stockNo.trim();
      const key = sku.toLowerCase();
      if (!sku || seen.has(key)) throw new Error(`Stock No. ${sku || "(blank)"} is missing or duplicated.`);
      seen.add(key);
      if (!row.article.trim() || !row.unit.trim() || !Number.isFinite(row.quantity) || row.quantity < 0 || !Number.isFinite(row.minimumStock) || row.minimumStock < 0 || !isIsoCalendarDate(row.stockTakingDate)) throw new Error(`Stock No. ${sku} has invalid opening stock fields.`);
      if (row.unitValue !== undefined && (!Number.isFinite(row.unitValue) || row.unitValue < 0)) throw new Error(`Stock No. ${sku} has an invalid Unit Value.`);
      if (row.totalValue !== undefined && (!Number.isFinite(row.totalValue) || row.totalValue < 0)) throw new Error(`Stock No. ${sku} has an invalid Total Value.`);
      if (row.totalValue !== undefined && row.unitValue !== undefined && Math.abs(row.totalValue - row.quantity * row.unitValue) > 0.01) throw new Error(`Stock No. ${sku} Total Value does not match Quantity × Unit Value.`);
      const item = itemStore.find((entry) => entry.sku.toLowerCase() === key);
      const category = item ? undefined : categoryStore.find((entry) => entry.active);
      if (!item && !category) throw new Error(`Stock No. ${sku} cannot be imported because no active category exists.`);
      return { row, sku, item, category };
    });

    const now = new Date().toISOString();
    const updatedItems: Item[] = [];
    const newTransactions: Transaction[] = [];
    for (const { row, sku, item, category } of prepared) {
      const importedItem: Item = item
        ? { ...item, name: row.article, unit: row.unit, minimumQuantity: row.minimumStock, reorderLevel: row.minimumStock, unitValue: row.unitValue ?? item.unitValue }
        : { id: `ITM-${crypto.randomUUID()}`, sku, name: row.article, categoryId: category!.id, unit: row.unit, minimumQuantity: row.minimumStock, reorderLevel: row.minimumStock, unitValue: row.unitValue ?? 0, createdAt: now };
      const before = balanceAt(importedItem.id, row.stockTakingDate);
      const delta = row.quantity - before.quantity;
      const direction = delta >= 0 ? "increase" : "decrease";
      const absDelta = Math.abs(delta);
      const unitValue = row.unitValue ?? (item ? item.unitValue : 0);
      const signedValue = (direction === "increase" ? 1 : -1) * absDelta * unitValue;
      const targetValue = row.unitValue === undefined ? before.value : row.quantity * row.unitValue;
      const transaction: Transaction = {
        id: `TXN-${crypto.randomUUID()}`, reference: `OPEN-${sku}`, type: item ? "adjustment" : "receipt", status: "posted", itemId: importedItem.id,
        quantity: item ? absDelta : row.quantity, unitValue: row.unitValue ?? 0, adjustmentDirection: item ? direction : undefined,
        valueAdjustment: row.unitValue === undefined ? undefined : targetValue - before.value - signedValue,
        occurredAt: new Date(`${row.stockTakingDate}T12:00:00.000Z`).toISOString(), postedBy: actorId, attachmentIds: [], source: "opening-stock-import",
      };
      updatedItems.push(importedItem);
      newTransactions.push(transaction);
    }
    const itemIds = new Set(updatedItems.map((item) => item.id));
    itemStore = [...itemStore.filter((item) => !itemIds.has(item.id)), ...updatedItems];
    transactionStore = [...transactionStore, ...newTransactions];
    for (const { row, sku, item } of prepared) {
      const importedItem = updatedItems.find((entry) => entry.sku.toLowerCase() === sku.toLowerCase())!;
      const hasUnitValue = row.unitValue !== undefined || Boolean(item && item.unitValue > 0);
      openingStockBaselineStore.set(importedItem.id, { quantity: row.quantity, date: row.stockTakingDate, source: "import", unitValue: row.unitValue ?? item?.unitValue ?? 0, costed: hasUnitValue });
      if (hasUnitValue) costedOpeningItems.add(importedItem.id); else costedOpeningItems.delete(importedItem.id);
    }
    return { imported: rows.length, items: structuredClone(updatedItems) };
  },

  async importPastTransactions(rows: PastTransactionRow[], actorId: string) {
    assertCan(actorId, "stock:import");
    if (!rows.length) throw new Error("There are no valid past transaction rows to import.");
    const seen = new Set<string>();
    const sortedRows = [...rows].sort((a, b) => a.stockNo.localeCompare(b.stockNo) || a.date.localeCompare(b.date) || a.rowNumber - b.rowNumber);
    const itemByStockNo = new Map(itemStore.map((item) => [item.sku.toLowerCase(), item]));
    const running = new Map<string, number>();
    for (const [itemId, baseline] of openingStockBaselineStore) {
      const sku = itemStore.find((item) => item.id === itemId)?.sku.toLowerCase();
      if (!sku) continue;
      running.set(sku, baseline.quantity);
      const priorImports = transactionStore.filter((transaction) => transaction.itemId === itemId && transaction.source === "past-transactions-import" && transaction.occurredAt.slice(0, 10) >= baseline.date).sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
      for (const transaction of priorImports) running.set(sku, (running.get(sku) ?? 0) + (transaction.type === "receipt" ? transaction.quantity : -transaction.quantity));
    }
    for (const row of sortedRows) {
      const key = row.stockNo.trim().toLowerCase();
      const item = itemByStockNo.get(key);
      const baseline = item && openingStockBaselineStore.get(item.id);
      if (!item || !baseline) throw new Error(`Stock No. ${row.stockNo} has no imported opening stock record.`);
      if (!isIsoCalendarDate(row.date) || !row.voucherNumber.trim() || !row.counterparty.trim() || !row.purpose.trim() || !Number.isFinite(row.receipts) || !Number.isFinite(row.issues) || row.receipts < 0 || row.issues < 0 || (row.receipts > 0) === (row.issues > 0) || !Number.isFinite(row.balance) || row.balance < 0) throw new Error(`Row ${row.rowNumber}: transaction fields are invalid.`);
      if (row.date < baseline.date) throw new Error(`Row ${row.rowNumber}: transaction date is before the opening stock-taking date.`);
      const referenceKey = `${key}:${row.voucherNumber.trim().toLowerCase()}`;
      if (!row.voucherNumber.trim() || seen.has(referenceKey) || transactionStore.some((transaction) => transaction.itemId === item.id && transaction.reference.toLowerCase() === row.voucherNumber.trim().toLowerCase())) throw new Error(`Row ${row.rowNumber}: voucher number is missing or already recorded for ${row.stockNo}.`);
      seen.add(referenceKey);
      const expected = (running.get(key) ?? baseline.quantity) + row.receipts - row.issues;
      if (Math.abs(expected - row.balance) > 0.0001) throw new Error(`Row ${row.rowNumber}: balance is ${row.balance}; expected ${expected}.`);
      running.set(key, row.balance);
    }
    const imported = sortedRows.map((row) => {
      const item = itemByStockNo.get(row.stockNo.trim().toLowerCase())!;
      return { id: `TXN-${crypto.randomUUID()}`, reference: row.voucherNumber.trim(), type: row.receipts > 0 ? "receipt" as const : "issue" as const, status: "posted" as const, itemId: item.id, quantity: row.receipts > 0 ? row.receipts : row.issues, unitValue: item.unitValue, occurredAt: new Date(`${row.date}T12:00:00.000Z`).toISOString(), postedBy: actorId, attachmentIds: [], counterparty: row.counterparty, purpose: row.purpose, notes: row.notes || undefined, source: "past-transactions-import" as const };
    });
    transactionStore = [...transactionStore, ...imported];
    return { imported: imported.length };
  },

  async getItem(itemId: string) {
    if (typeof window !== "undefined") return apiInventory.getItem(itemId);
    const item = itemStore.find((record) => record.id === itemId);
    if (!item) return null;
    return structuredClone({ item: listRecord(item), transactions: transactionStore.filter((transaction) => transaction.itemId === itemId && transaction.status !== "draft").sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)) });
  },

  async getBalances(): Promise<InventoryBalance[]> {
    return itemStore.map((item) => balanceFor(item.id));
  },

  async getReceipts(): Promise<ReceiptListRecord[]> {
    if (typeof window !== "undefined") return apiInventory.getReceipts();
    return structuredClone(receiptStore.map(receiptRecord).sort((a, b) => b.receivedAt.localeCompare(a.receivedAt)));
  },

  async getPurchaseRequests(): Promise<(Omit<PurchaseRequest, "lines"> & { lines: (PurchaseRequest["lines"][number] & { itemName: string; unit: string })[]; totalEstimate?: number })[]> {
    if (typeof window !== "undefined") return apiInventory.purchaseRequests();
    if (activeRole !== "head-of-stores") throw new Error("Purchase requests are not available for this role.");
    return structuredClone(purchaseRequestStore.map((request) => ({ ...request, lines: request.lines.map((line) => ({ ...line, itemName: itemStore.find((item) => item.id === line.itemId)?.name ?? "Unknown item", unit: itemStore.find((item) => item.id === line.itemId)?.unit ?? "unit" })), totalEstimate: request.lines.reduce((sum, line) => sum + line.quantity * (line.estimatedUnitCost ?? 0), 0) })));
  },

  async getReversalProposals(): Promise<(ReversalProposal & { transactionReference: string; itemName: string; quantity: number })[]> {
    if (activeRole !== "head-of-stores") throw new Error("Only the Head of Stores can review reversal proposals.");
    return structuredClone(reversalProposalStore.filter((proposal) => proposal.status === "pending").map((proposal) => {
      const transaction = transactionStore.find((entry) => entry.id === proposal.transactionId);
      return { ...proposal, transactionReference: transaction?.reference ?? proposal.reference, itemName: itemStore.find((item) => item.id === transaction?.itemId)?.name ?? "Unknown item", quantity: transaction?.quantity ?? 0 };
    }));
  },

  async proposeTransactionReversal(transactionId: string, reason: string, actorId: string): Promise<ReversalProposal> {
    assertCan(actorId, "transaction:reverse");
    const original = transactionStore.find((transaction) => transaction.id === transactionId);
    if (!original || original.status !== "posted" || original.type === "reversal") throw new Error("Only a posted transaction can be proposed for reversal.");
    if (original.unserviceableRecordId) throw new Error("This movement is linked to the unserviceable register and must be corrected through its survey record.");
    if (transactionStore.some((transaction) => transaction.reversedTransactionId === transactionId) || reversalProposalStore.some((proposal) => proposal.transactionId === transactionId && proposal.status === "pending")) throw new Error("This transaction already has a reversal or pending proposal.");
    if (reason.trim().length < 5) throw new Error("Enter a reversal reason of at least five characters.");
    const proposal: ReversalProposal = { id: `RVP-${crypto.randomUUID()}`, transactionId, reference: original.reference, reason: reason.trim(), proposedBy: actorId, proposedAt: new Date().toISOString(), status: "pending" };
    reversalProposalStore = [...reversalProposalStore, proposal];
    return structuredClone(proposal);
  },

  async reviewReversalProposal(proposalId: string, decision: "approve" | "reject", reviewerId: string): Promise<ReversalProposal> {
    assertHeadOfStores(reviewerId);
    const proposal = reversalProposalStore.find((entry) => entry.id === proposalId && entry.status === "pending");
    if (!proposal) throw new Error("This reversal proposal is no longer pending.");
    const original = transactionStore.find((entry) => entry.id === proposal.transactionId);
    if (decision === "approve" && (!original || original.status !== "posted" || transactionStore.some((entry) => entry.reversedTransactionId === original.id))) throw new Error("The original transaction can no longer be reversed.");
    if (decision === "approve" && original && transactionAddsStock(original) && original.quantity > balanceFor(original.itemId).quantity) throw new Error("This inbound transaction cannot be reversed because some of its quantity has already left stock.");
    const reviewed: ReversalProposal = { ...proposal, status: decision === "approve" ? "approved" : "rejected", reviewedBy: reviewerId, reviewedAt: new Date().toISOString() };
    reversalProposalStore = reversalProposalStore.map((entry) => entry.id === proposalId ? reviewed : entry);
    if (decision === "approve") {
      if (!original) throw new Error("The original transaction can no longer be reversed.");
      const reversal: Transaction = { id: `TXN-${crypto.randomUUID()}`, reference: `REV-${original.reference}`, type: "reversal", status: "posted", itemId: original.itemId, quantity: original.quantity, unitValue: original.unitValue, occurredAt: new Date().toISOString(), postedBy: reviewerId, reversedTransactionId: original.id, reversalReason: proposal.reason, attachmentIds: [] };
      transactionStore = [...transactionStore, reversal];
    }
    return structuredClone(reviewed);
  },

  async getBudgetOverview(): Promise<{ department: string; fiscalYear: number; allocated: number; spent: number; committed: number; remaining: number }[]> {
    throw new Error("Budget management has been retired.");
  },

  async setBudgetAllocation(department: string, fiscalYear: number, allocated: number, actorId: string) {
    void department; void fiscalYear; void allocated; void actorId;
    throw new Error("Budget management has been retired.");
  },

  async getUserAccounts() {
    if (activeRole !== "head-of-stores") throw new Error("Only the Head of Stores can manage staff accounts.");
    return structuredClone(demoUsers.filter((entry) => entry.role === "storekeeper" || entry.role === "department-user"));
  },

  async createUserAccount(input: { name: string; email: string; role: UserRole; department?: string }, actorId: string) {
    assertHeadOfStores(actorId);
    if (input.role !== "storekeeper" && input.role !== "department-user") throw new Error("The Head of Stores can only grant Storekeeper or Requesting Unit access.");
    if (input.name.trim().length < 2 || !/^\S+@\S+\.\S+$/.test(input.email) || demoUsers.some((entry) => entry.email.toLowerCase() === input.email.trim().toLowerCase())) throw new Error("Enter a valid name and unique email address.");
    const account = { id: `USR-${crypto.randomUUID()}`, name: input.name.trim(), email: input.email.trim(), role: input.role, department: input.department?.trim() || undefined, active: true };
    replaceDemoUsers([...demoUsers, account]);
    return structuredClone(account);
  },

  async updateUserAccount(userId: string, input: { name: string; email: string; role: UserRole; department?: string }, actorId: string) {
    assertHeadOfStores(actorId);
    if (input.role !== "storekeeper" && input.role !== "department-user") throw new Error("The Head of Stores can only grant Storekeeper or Requesting Unit access.");
    if (input.name.trim().length < 2 || !/^\S+@\S+\.\S+$/.test(input.email) || demoUsers.some((entry) => entry.id !== userId && entry.email.toLowerCase() === input.email.trim().toLowerCase())) throw new Error("Enter a valid name and unique email address.");
    const existing = demoUsers.find((entry) => entry.id === userId);
    if (!existing) throw new Error("User account not found.");
    if (existing.role !== "storekeeper" && existing.role !== "department-user") throw new Error("You can only manage staff working under the Head of Stores.");
    const updated = { ...existing, name: input.name.trim(), email: input.email.trim(), role: input.role, department: input.department?.trim() || undefined };
    replaceDemoUsers(demoUsers.map((entry) => entry.id === userId ? updated : entry));
    return structuredClone(updated);
  },

  async setUserAccountActive(userId: string, active: boolean, actorId: string) {
    assertHeadOfStores(actorId);
    if (userId === actorId) throw new Error("You cannot deactivate your own account.");
    const account = demoUsers.find((entry) => entry.id === userId);
    if (!account) throw new Error("User account not found.");
    if (account.role !== "storekeeper" && account.role !== "department-user") throw new Error("You can only manage staff working under the Head of Stores.");
    replaceDemoUsers(demoUsers.map((entry) => entry.id === userId ? { ...entry, active } : entry));
    return structuredClone({ ...account, active });
  },

  async createPurchaseRequest(input: { requestedBy: string; purpose: string; lines: { itemId: string; quantity: number }[] }): Promise<PurchaseRequest> {
    if (typeof window !== "undefined") return apiInventory.createPurchaseRequest(input);
    assertCan(input.requestedBy, "purchase-request:create");
    if (input.purpose.trim().length < 5 || !input.lines.length) throw new Error("Add a purpose and at least one requested item.");
    if (new Set(input.lines.map((line) => line.itemId)).size !== input.lines.length) throw new Error("Each item can only appear once per request.");
    for (const line of input.lines) if (!itemStore.some((item) => item.id === line.itemId) || !Number.isInteger(line.quantity) || line.quantity < 1) throw new Error("Choose valid items and positive whole quantities.");
    const now = new Date().toISOString();
    const request: PurchaseRequest = { id: `PUR-${crypto.randomUUID()}`, reference: `PR-${new Date().getFullYear()}-${String(purchaseRequestStore.length + 1).padStart(3, "0")}`, requestedBy: input.requestedBy, purpose: input.purpose.trim(), status: "approved", createdAt: now, reviewedAt: now, reviewedBy: input.requestedBy, lines: input.lines.map((line) => ({ ...line })) };
    purchaseRequestStore = [...purchaseRequestStore, request];
    return structuredClone(request);
  },

  async reviewPurchaseRequest(requestId: string, input: { decision: "approve" | "reject"; estimatedUnitCosts?: number[] }, actorId: string): Promise<PurchaseRequest> {
    void requestId; void input; void actorId;
    throw new Error("Purchase requests are approved by the Head of Stores when submitted; Finance finalisation is retired.");
  },

  async getOpeningStockCostQueue() {
    const importedItems = new Set(openingStockBaselineStore.keys());
    const imported = [...openingStockBaselineStore.entries()].flatMap(([itemId, baseline]) => {
      if (baseline.source !== "import") return [];
      const item = itemStore.find((entry) => entry.id === itemId);
      return item ? [{ itemId, sku: item.sku, itemName: item.name, quantity: baseline.quantity, unit: item.unit, unitCost: baseline.unitValue, costed: baseline.costed }] : [];
    });
    const legacy = itemStore.filter((item) => !importedItems.has(item.id)).flatMap((item) => {
      const opening = transactionStore.find((transaction) => transaction.itemId === item.id && transaction.type === "receipt" && transaction.reference === `OPEN-${item.sku}`);
      return opening ? [{ itemId: item.id, sku: item.sku, itemName: item.name, quantity: opening.quantity, unit: item.unit, unitCost: opening.unitValue, costed: costedOpeningItems.has(item.id) }] : [];
    });
    return [...imported, ...legacy];
  },

  async recordOpeningStockCost(itemId: string, unitCost: number, actorId: string) {
    assertHeadOfStores(actorId);
    if (!Number.isFinite(unitCost) || unitCost < 0) throw new Error("Enter a valid non-negative unit cost.");
    const item = itemStore.find((entry) => entry.id === itemId);
    const baseline = openingStockBaselineStore.get(itemId);
    if (baseline?.source === "import") {
      if (!item) throw new Error("Opening stock entry not found.");
      if (baseline.costed) throw new Error("This opening stock cost is already recorded. Reverse it before entering a correction.");
      const current = balanceFor(itemId);
      const occurredAt = new Date().toISOString();
      const adjustment: Transaction = { id: `TXN-${crypto.randomUUID()}`, reference: `OPEN-COST-${item.sku}`, type: "adjustment", status: "posted", itemId, quantity: 0, unitValue: 0, adjustmentDirection: "increase", valueAdjustment: current.quantity * unitCost - current.value, occurredAt, postedBy: actorId, attachmentIds: [], source: "opening-stock-import" };
      itemStore = itemStore.map((entry) => entry.id === itemId ? { ...entry, unitValue: unitCost } : entry);
      transactionStore = [...transactionStore, adjustment];
      openingStockBaselineStore.set(itemId, { ...baseline, unitValue: unitCost, costed: true });
      costedOpeningItems.add(itemId);
      extraActivities.push({ id: `OPEN-COST-${itemId}-${occurredAt}`, occurredAt, event: "Opening stock costing recorded", reference: adjustment.reference, itemId, itemName: item.name, itemCode: item.sku, categoryId: item.categoryId, categoryName: categoryStore.find((entry) => entry.id === item.categoryId)?.name ?? "Uncategorised", department: "—", quantity: current.quantity, value: current.quantity * unitCost, officer: demoUsers.find((entry) => entry.id === actorId)?.name ?? actorId, status: "costed", attachmentIds: [] });
      return { itemId, unitCost, value: current.quantity * unitCost };
    }
    const opening = item && transactionStore.find((transaction) => transaction.itemId === itemId && transaction.type === "receipt" && transaction.reference === `OPEN-${item.sku}`);
    if (!item || !opening) throw new Error("Opening stock entry not found.");
    if (costedOpeningItems.has(itemId)) throw new Error("This opening stock cost is already recorded. Reverse it before entering a correction.");
    itemStore = itemStore.map((entry) => entry.id === itemId ? { ...entry, unitValue: unitCost } : entry);
    transactionStore = transactionStore.map((entry) => entry.id === opening.id ? { ...entry, unitValue: unitCost } : entry);
    costedOpeningItems.add(itemId);
    const occurredAt = new Date().toISOString();
    extraActivities.push({ id: `OPEN-COST-${itemId}-${occurredAt}`, occurredAt, event: "Opening stock costing recorded", reference: opening.reference, itemId, itemName: item.name, itemCode: item.sku, categoryId: item.categoryId, categoryName: categoryStore.find((entry) => entry.id === item.categoryId)?.name ?? "Uncategorised", department: "—", quantity: opening.quantity, value: opening.quantity * unitCost, officer: demoUsers.find((entry) => entry.id === actorId)?.name ?? actorId, status: "costed", attachmentIds: [] });
    return { itemId, unitCost, value: opening.quantity * unitCost };
  },

  async reverseOpeningStockCost(itemId: string, reason: string, actorId: string) {
    assertHeadOfStores(actorId);
    const item = itemStore.find((entry) => entry.id === itemId);
    const opening = item && transactionStore.find((transaction) => transaction.itemId === itemId && transaction.type === "receipt" && transaction.reference === `OPEN-${item.sku}`);
    if (!item || !opening || !costedOpeningItems.has(itemId) || reason.trim().length < 5) throw new Error("Choose a costed opening stock entry and provide a reason of at least five characters.");
    const reversedValue = opening.quantity * opening.unitValue;
    itemStore = itemStore.map((entry) => entry.id === itemId ? { ...entry, unitValue: 0 } : entry);
    transactionStore = transactionStore.map((entry) => entry.id === opening.id ? { ...entry, unitValue: 0 } : entry);
    costedOpeningItems.delete(itemId);
    const occurredAt = new Date().toISOString();
    extraActivities.push({ id: `OPEN-COST-REV-${itemId}-${occurredAt}`, occurredAt, event: "Opening stock costing reversed", reference: opening.reference, itemId, itemName: item.name, itemCode: item.sku, categoryId: item.categoryId, categoryName: categoryStore.find((entry) => entry.id === item.categoryId)?.name ?? "Uncategorised", department: "—", quantity: opening.quantity, value: reversedValue, officer: demoUsers.find((entry) => entry.id === actorId)?.name ?? actorId, status: reason.trim(), attachmentIds: [] });
    return { itemId, reversedValue };
  },

  async recordReceiptCosts(receiptId: string, unitCosts: number[], actorId: string) {
    assertHeadOfStores(actorId);
    const receipt = receiptStore.find((entry) => entry.id === receiptId);
    if (!receipt?.lines?.length || receipt.purchaseType === "petty-cash" || receipt.costedAt || unitCosts.length !== receipt.lines.length || unitCosts.some((cost) => !Number.isFinite(cost) || cost < 0)) throw new Error("This receipt is not awaiting unit costing or the costs are invalid.");
    const lines = receipt.lines.map((line, index) => ({ ...line, unitCost: unitCosts[index], value: line.quantity * unitCosts[index] }));
    const total = lines.reduce((sum, line) => sum + line.value, 0);
    transactionStore = transactionStore.map((transaction) => {
      if (transaction.receiptId !== receiptId) return transaction;
      const line = lines.find((entry) => entry.itemId === transaction.itemId);
      return line ? { ...transaction, unitValue: line.unitCost } : transaction;
    });
    const costedAt = new Date().toISOString();
    const updated = { ...receipt, lines, costedAt };
    receiptStore = receiptStore.map((entry) => entry.id === receiptId ? updated : entry);
    const purchaseQuantities = new Map<string, Map<string, number>>();
    for (const line of lines) {
      const reference = line.receiptInformation?.purchaseOrder ?? receipt.purchaseOrder;
      if (!reference) continue;
      const quantities = purchaseQuantities.get(reference) ?? new Map<string, number>();
      quantities.set(line.itemId, (quantities.get(line.itemId) ?? 0) + line.quantity);
      purchaseQuantities.set(reference, quantities);
    }
    if (purchaseQuantities.size) purchaseRequestStore = purchaseRequestStore.map((request) => {
      const quantities = purchaseQuantities.get(request.reference);
      return quantities ? { ...request, lines: request.lines.map((line) => ({ ...line, costedQuantity: Math.min(line.quantity, (line.costedQuantity ?? 0) + (quantities.get(line.itemId) ?? 0)) })) } : request;
    });
    const first = lines[0]; const item = itemStore.find((entry) => entry.id === first.itemId);
    extraActivities.push({ id: `COST-${receipt.id}-${costedAt}`, occurredAt: costedAt, event: "Receipt costing recorded", reference: receipt.reference, itemId: first.itemId, itemName: item?.name ?? "Unknown item", itemCode: item?.sku ?? "—", categoryId: item?.categoryId, categoryName: categoryStore.find((entry) => entry.id === item?.categoryId)?.name ?? "Uncategorised", department: receipt.budgetDepartment ?? "—", quantity: lines.reduce((sum, line) => sum + line.quantity, 0), value: total, officer: demoUsers.find((entry) => entry.id === actorId)?.name ?? actorId, status: "costed", attachmentIds: [] });
    return structuredClone(updated);
  },

  async recordPettyCashAmount(receiptId: string, amount: number, actorId: string) {
    assertHeadOfStores(actorId);
    if (!Number.isFinite(amount) || amount < 0) throw new Error("Enter a valid non-negative petty cash amount.");
    const receipt = receiptStore.find((entry) => entry.id === receiptId && entry.purchaseType === "petty-cash");
    if (!receipt) throw new Error("Petty cash receipt not found.");
    if (receipt.costedAt) throw new Error("This petty cash amount is already costed. Reverse it before recording a correction.");
    const costedAt = new Date().toISOString();
    const updated = { ...receipt, pettyCashAmount: amount, costedAt };
    receiptStore = receiptStore.map((entry) => entry.id === receiptId ? updated : entry);
    const first = receipt.lines?.[0]; const item = itemStore.find((entry) => entry.id === first?.itemId);
    extraActivities.push({ id: `PETTY-${receipt.id}-${costedAt}`, occurredAt: costedAt, event: "Petty cash amount recorded", reference: receipt.reference, itemId: first?.itemId, itemName: item?.name ?? "Petty cash purchase", itemCode: item?.sku ?? "—", categoryId: item?.categoryId, categoryName: categoryStore.find((entry) => entry.id === item?.categoryId)?.name ?? "Uncategorised", department: receipt.budgetDepartment ?? "—", quantity: receipt.lines?.reduce((sum, line) => sum + line.quantity, 0) ?? 0, value: amount, officer: demoUsers.find((entry) => entry.id === actorId)?.name ?? actorId, status: "costed", attachmentIds: [] });
    return structuredClone(updated);
  },

  async reverseCostingEntry(receiptId: string, reason: string, actorId: string) {
    assertHeadOfStores(actorId);
    const receipt = receiptStore.find((entry) => entry.id === receiptId);
    if (!receipt?.costedAt || reason.trim().length < 5) throw new Error("Choose a costed receipt and provide a reason of at least five characters.");
    const reversedValue = receipt.purchaseType === "petty-cash" ? receipt.pettyCashAmount ?? 0 : (receipt.lines ?? []).reduce((sum, line) => sum + line.value, 0);
    const lines = receipt.purchaseType === "petty-cash" ? receipt.lines : (receipt.lines ?? []).map((line) => ({ ...line, unitCost: 0, value: 0 }));
    const updated = { ...receipt, lines, pettyCashAmount: receipt.purchaseType === "petty-cash" ? undefined : receipt.pettyCashAmount, costedAt: undefined };
    receiptStore = receiptStore.map((entry) => entry.id === receiptId ? updated : entry);
    if (receipt.purchaseType !== "petty-cash") transactionStore = transactionStore.map((entry) => entry.receiptId === receiptId ? { ...entry, unitValue: 0 } : entry);
    const reversedPurchaseQuantities = new Map<string, Map<string, number>>();
    for (const line of receipt.lines ?? []) {
      const reference = line.receiptInformation?.purchaseOrder ?? receipt.purchaseOrder;
      if (!reference) continue;
      const quantities = reversedPurchaseQuantities.get(reference) ?? new Map<string, number>();
      quantities.set(line.itemId, (quantities.get(line.itemId) ?? 0) + line.quantity);
      reversedPurchaseQuantities.set(reference, quantities);
    }
    if (reversedPurchaseQuantities.size) purchaseRequestStore = purchaseRequestStore.map((request) => {
      const quantities = reversedPurchaseQuantities.get(request.reference);
      return quantities ? { ...request, lines: request.lines.map((line) => ({ ...line, costedQuantity: Math.max(0, (line.costedQuantity ?? 0) - (quantities.get(line.itemId) ?? 0)) })) } : request;
    });
    const first = receipt.lines?.[0]; const item = itemStore.find((entry) => entry.id === first?.itemId); const occurredAt = new Date().toISOString();
    extraActivities.push({ id: `COST-REV-${receipt.id}-${occurredAt}`, occurredAt, event: "Receipt costing reversed", reference: receipt.reference, itemId: first?.itemId, itemName: item?.name ?? "Unknown item", itemCode: item?.sku ?? "—", categoryId: item?.categoryId, categoryName: categoryStore.find((entry) => entry.id === item?.categoryId)?.name ?? "Uncategorised", department: receipt.budgetDepartment ?? "—", quantity: receipt.lines?.reduce((sum, line) => sum + line.quantity, 0) ?? 0, value: reversedValue, officer: demoUsers.find((entry) => entry.id === actorId)?.name ?? actorId, status: reason.trim(), attachmentIds: [] });
    return structuredClone(updated);
  },

  async getReceipt(receiptId: string): Promise<ReceiptDetail | null> {
    if (typeof window !== "undefined") return apiInventory.getReceipt(receiptId);
    /* demo implementation retired after API connection */
    const receipt = receiptStore.find((entry) => entry.id === receiptId);
    if (!receipt) return null;
    const record = receiptRecord(receipt);
    const transactionRecords = transactionStore.filter((transaction) => transaction.receiptId === receipt.id || transaction.id === receipt.transactionId).sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
    const lines: ReceiptLine[] = receipt.lines ?? transactionRecords.filter((transaction) => transaction.type === "receipt").map((transaction) => ({ itemId: transaction.itemId, quantity: transaction.quantity, unitCost: transaction.unitValue, value: transaction.quantity * transaction.unitValue, serialNumbers: transaction.serialNumbers ?? [] }));
    const enrichedLines = lines.map((line) => {
      const item = itemStore.find((entry) => entry.id === line.itemId);
      return { ...line, attachments: line.attachments?.map((attachment) => attachmentStore.find((entry) => entry.id === attachment.id) ?? attachment), itemName: item?.name ?? "Unknown item", itemCode: item?.sku ?? "—", unit: item?.unit ?? "unit" };
    });
    const attachments = receipt.attachments.map((attachment) => attachmentStore.find((entry) => entry.id === attachment.id) ?? attachment);
    return structuredClone({ ...record, lines: enrichedLines, attachments, transactions: transactionRecords });
  },

  async createReceipt(input: ReceiptInput, actorId: string): Promise<Receipt> {
    if (typeof window !== "undefined") return apiInventory.createReceipt(input, actorId);
    /* demo implementation retired after API connection */
    assertCan(actorId, "receipt:create");
    const receiptLines: (ReceiptLine & { receiptInformation: NonNullable<ReceiptLine["receiptInformation"]>; attachments: ReceiptInput["attachments"] })[] = input.lines.map((line) => ({ ...line, receiptInformation: line.receiptInformation ?? { supplier: input.supplier, receivedAt: input.receivedAt, purchaseOrder: input.purchaseOrder, invoiceNumber: input.invoiceNumber, waybillNumber: input.waybillNumber }, attachments: (line.attachments as ReceiptInput["attachments"] | undefined) ?? input.attachments }));
    if (!receiptLines.length) throw new Error("Add at least one receipt line.");
    if (new Set(receiptLines.map((line) => line.itemId)).size !== receiptLines.length) throw new Error("Each item can only appear once per receipt.");
    if (input.issueImmediately && !input.department?.trim()) throw new Error("Enter a department for quick receive-and-issue.");
    const linePurchases = new Map<string, PurchaseRequest>();
    const seenSerials = new Set<string>();
    for (const line of receiptLines) {
      const details = line.receiptInformation;
      if (!details || !details.supplier.trim()) throw new Error("Enter a supplier for every received item.");
      const receivedDate = new Date(details.receivedAt);
      if (!Number.isFinite(receivedDate.getTime())) throw new Error("Enter a valid receipt date for every received item.");
      if (!details.invoiceNumber?.trim() && !details.waybillNumber?.trim()) throw new Error("Enter an invoice or waybill number for every received item.");
      if (!line.attachments?.some((attachment) => attachment.documentType === "invoice" || attachment.documentType === "waybill")) throw new Error("Attach at least one invoice or waybill document to every received item.");
      const purchaseOrder = details.purchaseOrder?.trim();
      const purchase = purchaseOrder ? purchaseRequestStore.find((request) => request.reference === purchaseOrder && request.status === "approved") : undefined;
      if (purchaseOrder && !purchase) throw new Error(`Purchase request ${purchaseOrder} is not approved or could not be found.`);
      if (input.purchaseType !== "petty-cash" && !purchase) throw new Error("Enter an approved purchase request for every normal purchase item.");
      if (purchase) {
        const ordered = purchase.lines.find((entry) => entry.itemId === line.itemId);
        if (!ordered || (ordered.receivedQuantity ?? 0) + line.quantity > ordered.quantity) throw new Error("Receipt quantities cannot exceed the remaining approved purchase quantities.");
        linePurchases.set(line.itemId, purchase);
      }
      const item = itemStore.find((entry) => entry.id === line.itemId);
      if (!item) throw new Error("A selected item could not be found.");
      if (!Number.isInteger(line.quantity) || line.quantity < 1) throw new Error("Receipt quantities must be valid positive whole numbers.");
      if (item.tracksSerialNumbers && line.serialNumbers.length !== line.quantity) throw new Error(`${item.name} requires one serial number per unit.`);
      if (!item.tracksSerialNumbers && line.serialNumbers.length) throw new Error(`${item.name} does not use serial-number tracking.`);
      for (const serial of line.serialNumbers) {
        const normalized = serial.trim().toLowerCase();
        if (!normalized || seenSerials.has(normalized)) throw new Error("Serial numbers must be present and unique across this receipt.");
        if (availableSerialNumbers(item.id).some((available) => available.toLowerCase() === normalized)) throw new Error(`${item.name}: a serial number is already recorded in available stock.`);
        seenSerials.add(normalized);
      }
    }
    const now = new Date().toISOString();
    const lineAttachmentRecords = new Map<string, (Attachment & { previewData?: string })[]>();
    for (const line of receiptLines) lineAttachmentRecords.set(line.itemId, (line.attachments ?? []).map((attachment) => ({ ...attachment, id: `ATT-${crypto.randomUUID()}`, uploadedAt: now })));
    const attachmentRecords = [...lineAttachmentRecords.values()].flat();
    attachmentStore = [...attachmentStore, ...attachmentRecords];
    const id = `RCT-${crypto.randomUUID()}`;
    const firstReceiptDate = new Date(receiptLines[0].receiptInformation.receivedAt);
    const reference = `GRN-${firstReceiptDate.getFullYear()}-${String(receiptStore.length + 1).padStart(3, "0")}`;
    const postedLines = receiptLines.map((line) => ({ ...line, unitCost: 0, value: 0, serialNumbers: line.serialNumbers.map((serial) => serial.trim()), attachments: (lineAttachmentRecords.get(line.itemId) ?? []).map(({ previewData, ...attachment }) => { void previewData; return attachment; }) }));
    const receivedByPurchase = new Map<string, Map<string, number>>();
    for (const line of postedLines) {
      const purchase = linePurchases.get(line.itemId);
      if (!purchase) continue;
      const quantities = receivedByPurchase.get(purchase.reference) ?? new Map<string, number>();
      quantities.set(line.itemId, (quantities.get(line.itemId) ?? 0) + line.quantity);
      receivedByPurchase.set(purchase.reference, quantities);
    }
    if (receivedByPurchase.size) purchaseRequestStore = purchaseRequestStore.map((request) => {
      const quantities = receivedByPurchase.get(request.reference);
      return quantities ? { ...request, lines: request.lines.map((line) => ({ ...line, receivedQuantity: (line.receivedQuantity ?? 0) + (quantities.get(line.itemId) ?? 0) })) } : request;
    });
    const transactions: Transaction[] = [];
    for (const [index, line] of postedLines.entries()) {
      const receivedAt = new Date(line.receiptInformation.receivedAt).toISOString();
      const attachments = line.attachments ?? [];
      transactions.push({ id: `TXN-${crypto.randomUUID()}`, reference: `${reference}-${index + 1}`, type: "receipt", status: "posted", itemId: line.itemId, quantity: line.quantity, unitValue: line.unitCost, occurredAt: receivedAt, postedBy: actorId, attachmentIds: attachments.map((attachment) => attachment.id), receiptId: id, serialNumbers: line.serialNumbers });
      if (input.issueImmediately && input.department?.trim()) transactions.push({ id: `TXN-${crypto.randomUUID()}`, reference: `${reference}-ISS-${index + 1}`, type: "issue", status: "posted", itemId: line.itemId, quantity: line.quantity, unitValue: line.unitCost, occurredAt: receivedAt, postedBy: actorId, attachmentIds: [], receiptId: id, serialNumbers: line.serialNumbers, department: input.department.trim() });
    }
    transactionStore = [...transactionStore, ...transactions];
    const firstLine = postedLines[0]; const firstInfo = firstLine.receiptInformation; const firstPurchase = linePurchases.get(firstLine.itemId);
    const receipt: Receipt = {
      id, reference, supplier: firstInfo.supplier.trim(), purchaseOrder: firstInfo.purchaseOrder?.trim() || undefined, receivedAt: firstReceiptDate.toISOString(),
      invoiceNumber: firstInfo.invoiceNumber?.trim() || undefined, waybillNumber: firstInfo.waybillNumber?.trim() || undefined,
      purchaseType: input.purchaseType, lines: postedLines, transactionId: transactions[0].id, budgetDepartment: firstPurchase?.budgetDepartment ?? input.budgetDepartment,
      attachments: attachmentRecords.map(({ previewData, ...attachment }) => { void previewData; return attachment; }),
      department: input.issueImmediately ? input.department?.trim() : undefined,
    };
    receiptStore = [...receiptStore, receipt];
    return structuredClone(receipt);
  },

  async getMyRequisitions(requesterId: string): Promise<RequisitionView[]> {
    if (typeof window !== "undefined") return apiInventory.requisitions();
    if (activeRole !== "department-user" || requesterId !== activeUserId) throw new Error("You can only view your own requisitions.");
    return structuredClone(requisitionStore.filter((request) => request.requesterId === requesterId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(requisitionView));
  },

  async getRequisitionsForReport(): Promise<RequisitionView[]> {
    if (typeof window !== "undefined") return apiInventory.requisitions();
    if (activeRole === "department-user") {
      return structuredClone(requisitionStore.filter((request) => request.requesterId === activeUserId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(requisitionView));
    }
    if (activeRole !== "head-of-stores") throw new Error("Requisition reports are not available for this role.");
    return structuredClone(requisitionStore.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(requisitionView));
  },

  async getApprovalQueue(department?: string): Promise<RequisitionView[]> {
    if (typeof window !== "undefined") return (await apiInventory.requisitions("submitted")).filter((request) => !department || request.department === department);
    if (activeRole !== "head-of-stores") throw new Error("Only the Head of Stores can access the requisition approval queue.");
    return structuredClone(requisitionStore.filter((request) => request.status === "submitted" && (!department || request.department === department)).sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map(requisitionView));
  },

  async getIssueQueue(): Promise<RequisitionView[]> {
    if (typeof window !== "undefined") return (await apiInventory.requisitions()).filter((request) => request.status === "approved" || request.status === "partly-issued");
    if (activeRole !== "head-of-stores" && activeRole !== "storekeeper") throw new Error("Only Stores staff can access the issue queue.");
    return structuredClone(requisitionStore.filter((request) => request.status === "approved" || request.status === "partly-issued").sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map(requisitionView));
  },

  async getCompletedIssues(): Promise<ReportTransaction[]> {
    if (activeRole !== "head-of-stores" && activeRole !== "storekeeper") throw new Error("Only Stores staff can access completed issue reports.");
    const itemLookup = new Map(itemStore.map((item) => [item.id, item]));
    const requestLookup = new Map(requisitionStore.map((request) => [request.id, request]));
    const userLookup = new Map(demoUsers.map((user) => [user.id, user]));
    return structuredClone(transactionStore.filter((transaction) => transaction.type === "issue" && transaction.status === "posted").map((transaction) => {
      const item = itemLookup.get(transaction.itemId);
      const request = transaction.requisitionId ? requestLookup.get(transaction.requisitionId) : undefined;
      return { ...transaction, itemName: item?.name ?? "Unknown item", itemCode: item?.sku ?? "—", categoryId: item?.categoryId ?? "", categoryName: categoryStore.find((category) => category.id === item?.categoryId)?.name ?? "Uncategorised", officerName: userLookup.get(transaction.postedBy)?.name ?? transaction.postedBy, departmentName: transaction.department ?? request?.department ?? "—" };
    }).sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)));
  },

  async getRequisition(requisitionId: string): Promise<RequisitionView | null> {
    if (typeof window !== "undefined") { try { return await apiInventory.requisition(requisitionId); } catch { return null; } }
    const request = requisitionStore.find((entry) => entry.id === requisitionId);
    if (request && activeRole === "department-user" && request.requesterId !== activeUserId) throw new Error("You can only view your own requisitions.");
    if (activeRole === "internal-audit" || activeRole === "director-finance") throw new Error("Requisitions are not available for this role.");
    return request ? structuredClone(requisitionView(request)) : null;
  },

  async createRequisition(input: { requesterId: string; department: string; lines: NewRequisitionLine[]; status: "draft" | "submitted" }): Promise<Requisition> {
    if (typeof window !== "undefined") return apiInventory.createRequisition(input);
    assertCan(input.requesterId, "requisition:create");
    const requester = demoUsers.find((user) => user.id === input.requesterId);
    if (!requester?.department || input.department.trim() !== requester.department) throw new Error("A requisition must belong to the signed-in user's department.");
    if (!input.lines.length) throw new Error("Add at least one requested item.");
    if (new Set(input.lines.map((line) => line.itemId)).size !== input.lines.length) throw new Error("Add each item once and update its quantity on that line.");
    const lines: RequisitionLine[] = input.lines.map((line) => {
      const item = itemStore.find((entry) => entry.id === line.itemId);
      if (!item) throw new Error("A requested item could not be found.");
      if (!Number.isInteger(line.quantity) || line.quantity < 1) throw new Error("Requested quantities must be whole numbers greater than zero.");
      if (typeof line.purpose !== "string" || line.purpose.trim().length < 3) throw new Error(`Enter a purpose of at least three characters for ${item.name}.`);
      return { itemId: line.itemId, quantity: line.quantity, purpose: line.purpose.trim(), estimatedUnitValue: item.unitValue };
    });
    const now = new Date();
    const request: Requisition = { id: `REQ-${crypto.randomUUID()}`, reference: `REQ-${now.getFullYear()}-${String(requisitionStore.length + 1).padStart(3, "0")}`, requesterId: input.requesterId, department: input.department.trim(), status: input.status, lines, createdAt: now.toISOString(), attachments: [] };
    requisitionStore = [...requisitionStore, request];
    return structuredClone(request);
  },

  async submitDraftRequisition(requisitionId: string, requesterId: string): Promise<Requisition> {
    if (typeof window !== "undefined") return apiInventory.submitRequisition(requisitionId);
    assertCan(requesterId, "requisition:submit");
    const request = requisitionStore.find((entry) => entry.id === requisitionId && entry.requesterId === requesterId);
    if (!request || request.status !== "draft") throw new Error("This draft cannot be submitted.");
    const updated = { ...request, status: "submitted" as const };
    requisitionStore = requisitionStore.map((entry) => entry.id === requisitionId ? updated : entry);
    return structuredClone(updated);
  },

  async reviewRequisition(requisitionId: string, input: { decision: "approve" | "reject"; approvedQuantities?: number[]; reason?: string }, reviewerId: string): Promise<Requisition> {
    if (typeof window !== "undefined") return apiInventory.reviewRequisition(requisitionId, input);
    assertCan(reviewerId, "requisition:review");
    const request = requisitionStore.find((entry) => entry.id === requisitionId);
    if (!request || request.status !== "submitted") throw new Error("This requisition is no longer awaiting approval.");
    const reviewer = demoUsers.find((user) => user.id === reviewerId);
    if (!canReviewDepartment(reviewer?.role, reviewer?.department, request.department)) throw new Error("You can only review requisitions from your department.");
    if (input.decision === "reject") {
      if (!input.reason?.trim() || input.reason.trim().length < 5) throw new Error("Enter a rejection reason of at least five characters.");
      const rejected: Requisition = { ...request, status: "rejected", rejectionReason: input.reason.trim(), reviewedBy: reviewerId, reviewedAt: new Date().toISOString() };
      requisitionStore = requisitionStore.map((entry) => entry.id === requisitionId ? rejected : entry);
      return structuredClone(rejected);
    }
    const approvedQuantities = input.approvedQuantities ?? request.lines.map((line) => line.quantity);
    if (approvedQuantities.length !== request.lines.length || approvedQuantities.some((quantity, index) => !Number.isInteger(quantity) || quantity < 1 || quantity > request.lines[index].quantity)) throw new Error("Approved quantities must be whole numbers from one up to the requested quantities.");
    const approved: Requisition = { ...request, status: "approved", reviewedBy: reviewerId, reviewedAt: new Date().toISOString(), lines: request.lines.map((line, index) => ({ ...line, approvedQuantity: approvedQuantities[index], issuedQuantity: 0 })) };
    requisitionStore = requisitionStore.map((entry) => entry.id === requisitionId ? approved : entry);
    return structuredClone(approved);
  },

  async issueRequisition(requisitionId: string, lineInputs: IssueLineInput[], receivingOfficer: string, issuerId: string): Promise<IssueVoucher> {
    if (typeof window !== "undefined") return apiInventory.issueRequisition(requisitionId, lineInputs, receivingOfficer);
    assertCan(issuerId, "requisition:issue");
    const request = requisitionStore.find((entry) => entry.id === requisitionId);
    if (!request || (request.status !== "approved" && request.status !== "partly-issued")) throw new Error("This requisition is not ready for issue.");
    if (receivingOfficer.trim().length < 2) throw new Error("Enter the receiving officer's name.");
    if (lineInputs.length !== request.lines.length || !lineInputs.some((line) => line.quantity > 0)) throw new Error("Enter at least one quantity to issue.");
    const postedAt = new Date().toISOString();
    const voucherId = `VCH-${crypto.randomUUID()}`;
    const voucherReference = `IV-${new Date().getFullYear()}-${String(issueVoucherStore.length + 1).padStart(3, "0")}`;
    const voucherLines: IssueVoucher["lines"] = [];
    const createdTransactions: Transaction[] = [];
    const updatedLines = request.lines.map((line, index) => {
      const issue = lineInputs[index];
      if (!Number.isInteger(issue.quantity) || issue.quantity < 0) throw new Error("Issue quantities must be whole numbers and cannot be negative.");
      const alreadyIssued = line.issuedQuantity ?? 0;
      const remaining = (line.approvedQuantity ?? line.quantity) - alreadyIssued;
      const available = balanceFor(line.itemId).quantity;
      if (issue.quantity > remaining) throw new Error("An issue quantity exceeds the remaining approved amount.");
      if (issue.quantity > available) throw new Error("An issue quantity exceeds available stock.");
      const item = itemStore.find((entry) => entry.id === line.itemId);
      const serials = issue.serialNumbers.map((serial) => serial.trim()).filter(Boolean);
      if (item?.tracksSerialNumbers && issue.quantity > 0) {
        const availableSerials = availableSerialNumbers(line.itemId);
        if (serials.length !== issue.quantity || new Set(serials.map((serial) => serial.toLowerCase())).size !== serials.length) throw new Error(`${item.name}: enter one unique serial number per unit being issued.`);
        if (serials.some((serial) => !availableSerials.some((availableSerial) => availableSerial.toLowerCase() === serial.toLowerCase()))) throw new Error(`${item.name}: one or more serial numbers are not currently available.`);
      } else if (serials.length > issue.quantity) throw new Error("Remove serial numbers for quantities that are not being issued.");
      if (issue.quantity > 0) {
        const transactionId = `TXN-${crypto.randomUUID()}`;
        const transaction: Transaction = { id: transactionId, reference: `${voucherReference}-${index + 1}`, type: "issue", status: "posted", itemId: line.itemId, quantity: issue.quantity, unitValue: line.estimatedUnitValue, occurredAt: postedAt, postedBy: issuerId, attachmentIds: [], serialNumbers: serials, department: request.department, requisitionId, receivingOfficer: receivingOfficer.trim() };
        createdTransactions.push(transaction);
        voucherLines.push({ itemId: line.itemId, quantity: issue.quantity, unitValue: line.estimatedUnitValue, serialNumbers: serials, transactionId });
      }
      return { ...line, issuedQuantity: alreadyIssued + issue.quantity };
    });
    transactionStore = [...transactionStore, ...createdTransactions];
    const isComplete = updatedLines.every((line) => (line.issuedQuantity ?? 0) >= (line.approvedQuantity ?? line.quantity));
    const updatedRequest: Requisition = { ...request, status: isComplete ? "issued" : "partly-issued", lines: updatedLines, voucherReferences: [...(request.voucherReferences ?? []), voucherReference], receiptConfirmedAt: undefined, receiptConfirmedBy: undefined };
    requisitionStore = requisitionStore.map((entry) => entry.id === requisitionId ? updatedRequest : entry);
    const voucher: IssueVoucher = { id: voucherId, reference: voucherReference, requisitionId, department: request.department, receivingOfficer: receivingOfficer.trim(), issuedBy: issuerId, issuedAt: postedAt, lines: voucherLines };
    issueVoucherStore = [...issueVoucherStore, voucher];
    return structuredClone(voucher);
  },

  async getIssueVoucher(voucherId: string): Promise<(Omit<IssueVoucher, "lines"> & { requisitionReference: string; issuerName: string; lines: (IssueVoucher["lines"][number] & { itemName: string; itemCode: string; unit: string })[] }) | null> {
    if (typeof window !== "undefined") { try { return await apiInventory.voucher(voucherId); } catch { return null; } }
    const voucher = issueVoucherStore.find((entry) => entry.id === voucherId);
    if (!voucher) return null;
    const request = requisitionStore.find((entry) => entry.id === voucher.requisitionId);
    if (activeRole !== "head-of-stores" && activeRole !== "storekeeper" && !(activeRole === "department-user" && request?.requesterId === activeUserId)) throw new Error("Issue vouchers are available only to Stores staff and the requesting unit owner.");
    const lines = voucher.lines.map((line) => { const item = itemStore.find((entry) => entry.id === line.itemId); return { ...line, itemName: item?.name ?? "Unknown item", itemCode: item?.sku ?? "—", unit: item?.unit ?? "unit" }; });
    return structuredClone({ ...voucher, requisitionReference: request?.reference ?? "—", issuerName: demoUsers.find((user) => user.id === voucher.issuedBy)?.name ?? voucher.issuedBy, lines });
  },

  async getIssueVoucherReference(voucherReference: string): Promise<IssueVoucher | null> {
    if (activeRole !== "head-of-stores") throw new Error("Only the Head of Stores can access issue vouchers.");
    const voucher = issueVoucherStore.find((entry) => entry.reference === voucherReference);
    return voucher ? structuredClone(voucher) : null;
  },

  async getIssueVouchersForRequisition(requisitionId: string): Promise<{ id: string; reference: string; issuedAt: string }[]> {
    const request = requisitionStore.find((entry) => entry.id === requisitionId);
    const allowed = activeRole === "head-of-stores" || activeRole === "storekeeper" || (activeRole === "department-user" && request?.requesterId === activeUserId);
    if (!allowed) throw new Error("Issue voucher references are not available for this role.");
    return structuredClone(issueVoucherStore.filter((voucher) => voucher.requisitionId === requisitionId).map(({ id, reference, issuedAt, receivedAt }) => ({ id, reference, issuedAt, receivedAt })));
  },

  async confirmIssueVoucherReceipt(voucherId: string, requesterId: string) {
    if (typeof window !== "undefined") return apiInventory.confirmVoucher(voucherId);
    assertCan(requesterId, "requisition:confirm-receipt");
    const voucher = issueVoucherStore.find((entry) => entry.id === voucherId);
    const request = voucher && requisitionStore.find((entry) => entry.id === voucher.requisitionId);
    if (!voucher || !request || request.requesterId !== requesterId) throw new Error("This issue voucher does not belong to your requisition.");
    if (voucher.receivedAt) throw new Error("Receipt for this issue voucher has already been confirmed.");
    const receivedAt = new Date().toISOString();
    issueVoucherStore = issueVoucherStore.map((entry) => entry.id === voucherId ? { ...entry, receivedAt, receivedBy: requesterId } : entry);
    const related = issueVoucherStore.filter((entry) => entry.requisitionId === request.id);
    const allConfirmed = related.every((entry) => entry.receivedAt);
    if (allConfirmed) requisitionStore = requisitionStore.map((entry) => entry.id === request.id ? { ...entry, receiptConfirmedAt: receivedAt, receiptConfirmedBy: requesterId } : entry);
    return { voucherId, receivedAt };
  },

  async getReorders(): Promise<ReorderView[]> {
    if (activeRole !== "head-of-stores" && activeRole !== "storekeeper") throw new Error("Request tracking records are not available for this role.");
    return structuredClone(reorderStore.map(reorderView).sort((a, b) => b.requestedAt.localeCompare(a.requestedAt)));
  },

  async createReorderRequest(input: { itemId: string; quantity: number; requestedAt: string }, actorId: string): Promise<ReorderView> {
    assertCan(actorId, "reorder:create");
    const item = itemStore.find((entry) => entry.id === input.itemId);
    if (!item) throw new Error("Choose a valid inventory item.");
    if (!Number.isInteger(input.quantity) || input.quantity < 1) throw new Error("Reorder quantity must be a whole number greater than zero.");
    const requestedAt = new Date(`${input.requestedAt.slice(0, 10)}T12:00:00`).toISOString();
    const expected = item.leadTimeDays === undefined ? undefined : new Date(Date.parse(`${input.requestedAt.slice(0, 10)}T00:00:00Z`) + item.leadTimeDays * 86_400_000).toISOString();
    const record: ReorderRecord = { id: `RDO-${crypto.randomUUID()}`, reference: `RO-${new Date(requestedAt).getFullYear()}-${String(reorderStore.length + 1).padStart(3, "0")}`, itemId: item.id, quantity: input.quantity, requestedAt, expectedLeadTimeDays: item.leadTimeDays, expectedDeliveryAt: expected, createdBy: actorId };
    reorderStore = [...reorderStore, record];
    return structuredClone(reorderView(record));
  },

  async markReorderDelivered(reorderId: string, deliveredAtDate: string, actorId: string): Promise<ReorderView> {
    assertCan(actorId, "reorder:deliver");
    const record = reorderStore.find((entry) => entry.id === reorderId);
    if (!record) throw new Error("Reorder record not found.");
    if (record.deliveredAt) throw new Error("This reorder is already marked delivered.");
    const deliveredAt = new Date(`${deliveredAtDate.slice(0, 10)}T12:00:00`).toISOString();
    if (dayDifference(record.requestedAt, deliveredAt) < 0) throw new Error("Delivery date cannot be earlier than request date.");
    const updated = { ...record, deliveredAt, deliveredBy: actorId };
    reorderStore = reorderStore.map((entry) => entry.id === reorderId ? updated : entry);
    return structuredClone(reorderView(updated));
  },

  async getNotifications(userId: string, role: UserRole): Promise<InAppNotification[]> {
    const notifications: InAppNotification[] = [];
    const now = new Date().toISOString();
    if (role === "head-of-stores") {
      for (const item of itemStore) {
        const quantity = balanceFor(item.id).quantity;
        const belowMinimum = item.minimumQuantity !== undefined && quantity < item.minimumQuantity;
        const atReorder = item.reorderLevel !== undefined && quantity <= item.reorderLevel;
        if (belowMinimum || atReorder) notifications.push({ id: `stock:${item.id}`, title: belowMinimum ? "Below minimum stock" : "Reorder level reached", message: `${item.sku} ${item.name} has ${quantity} ${item.unit} remaining.`, href: `/dashboard/inventory/${item.id}`, createdAt: now, isRead: readNotificationIds.has(`stock:${item.id}`), tone: belowMinimum ? "danger" : "warning" });
      }
      for (const reorder of reorderStore.map(reorderView).filter((entry) => entry.overdue)) notifications.push({ id: `overdue:${reorder.id}`, title: "Request is overdue", message: `${reorder.itemCode} ${reorder.itemName} passed its expected delivery date.`, href: "/dashboard/reorders", createdAt: reorder.expectedDeliveryAt ?? now, isRead: readNotificationIds.has(`overdue:${reorder.id}`), tone: "danger" });
      for (const request of requisitionStore.filter((entry) => entry.status === "approved" || entry.status === "partly-issued")) notifications.push({ id: `issue:${request.id}`, title: "Approved requisition ready", message: `${request.reference} for ${request.department} is ready for issue.`, href: "/dashboard/issues", createdAt: request.reviewedAt ?? request.createdAt, isRead: readNotificationIds.has(`issue:${request.id}`), tone: "info" });
      for (const record of departmentReturnStore.filter((entry) => entry.lines.some((line) => line.status === "submitted"))) notifications.push({ id: `return:${record.id}`, title: "Department return needs inspection", message: `${record.reference} from ${record.department} is awaiting inspection.`, href: "/dashboard/returns", createdAt: record.submittedAt, isRead: readNotificationIds.has(`return:${record.id}`), tone: "info" });
      for (const record of boardSurveyStore.filter((entry) => entry.status === "approved-for-disposal")) notifications.push({ id: `survey-disposal:${record.id}`, title: "Disposal approved", message: `${record.reference} is ready for disposal posting.`, href: `/dashboard/board-of-survey/${record.id}`, createdAt: record.reviewedAt ?? record.recordedAt, isRead: readNotificationIds.has(`survey-disposal:${record.id}`), tone: "warning" });
    }
    if (role === "storekeeper") {
      for (const item of itemStore) {
        const quantity = balanceFor(item.id).quantity;
        if (item.minimumQuantity !== undefined && quantity < item.minimumQuantity) notifications.push({ id: `stock:${item.id}`, title: "Below minimum stock", message: `${item.sku} ${item.name} has ${quantity} ${item.unit} remaining.`, href: `/dashboard/inventory/${item.id}`, createdAt: now, isRead: readNotificationIds.has(`stock:${item.id}`), tone: "warning" });
      }
      for (const request of requisitionStore.filter((entry) => entry.status === "approved" || entry.status === "partly-issued")) notifications.push({ id: `issue:${request.id}`, title: "Approved requisition ready", message: `${request.reference} for ${request.department} is ready for issue.`, href: "/dashboard/issues", createdAt: request.reviewedAt ?? request.createdAt, isRead: readNotificationIds.has(`issue:${request.id}`), tone: "info" });
      for (const reorder of reorderStore.map(reorderView).filter((entry) => entry.overdue)) notifications.push({ id: `overdue:${reorder.id}`, title: "Request is overdue", message: `${reorder.itemCode} ${reorder.itemName} passed its expected delivery date.`, href: "/dashboard/reorders", createdAt: reorder.expectedDeliveryAt ?? now, isRead: readNotificationIds.has(`overdue:${reorder.id}`), tone: "warning" });
    }
    if (role === "head-of-stores") for (const record of boardSurveyStore.filter((entry) => entry.status === "under-review")) notifications.push({ id: `survey-review:${record.id}`, title: "Board of Survey review", message: `${record.reference} is ready for disposal review.`, href: `/dashboard/board-of-survey/${record.id}`, createdAt: record.recordedAt, isRead: readNotificationIds.has(`survey-review:${record.id}`), tone: "info" });
    if (role === "head-of-stores") for (const request of requisitionStore.filter((entry) => entry.status === "submitted")) notifications.push({ id: `approval:${request.id}`, title: "Requisition needs review", message: `${request.reference} was submitted by ${demoUsers.find((candidate) => candidate.id === request.requesterId)?.name ?? "a department user"}.`, href: "/dashboard/approvals", createdAt: request.createdAt, isRead: readNotificationIds.has(`approval:${request.id}`), tone: "info" });
    if (role === "department-user") for (const request of requisitionStore.filter((entry) => entry.requesterId === userId && ["approved", "rejected", "partly-issued", "issued"].includes(entry.status))) notifications.push({ id: `request:${request.id}:${request.status}`, title: `Requisition ${request.status === "partly-issued" ? "partly issued" : request.status}`, message: `${request.reference} · ${request.department}`, href: `/dashboard/requisitions/${request.id}`, createdAt: request.reviewedAt ?? request.createdAt, isRead: readNotificationIds.has(`request:${request.id}:${request.status}`), tone: request.status === "rejected" ? "danger" : "success" });
    return structuredClone(notifications.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  },

  async markNotificationRead(notificationId: string): Promise<void> {
    readNotificationIds.add(notificationId);
  },

  async getDepartmentReturns(): Promise<DepartmentReturnView[]> {
    if (typeof window !== "undefined") return apiInventory.getReturns();
    if (!["department-user", "storekeeper", "head-of-stores", "director-finance", "internal-audit"].includes(activeRole)) throw new Error("Returns are not available for this role.");
    const records = activeRole === "department-user" ? departmentReturnStore.filter((entry) => entry.submittedBy === activeUserId) : departmentReturnStore;
    return structuredClone(records.map(departmentReturnView).sort((a, b) => b.submittedAt.localeCompare(a.submittedAt)));
  },

  async createDepartmentReturn(input: { department: string; lines: { itemId: string; quantity: number; classification: "serviceable" | "unserviceable"; reason: string; attachments?: Attachment[] }[] }, actorId: string): Promise<DepartmentReturnView> {
    if (typeof window !== "undefined") return apiInventory.createReturn(input);
    assertCan(actorId, "return:create");
    const actor = demoUsers.find((entry) => entry.id === actorId)!;
    if (!actor.department || input.department.trim() !== actor.department.trim()) throw new Error("Returns must be submitted for your assigned department.");
    if (!input.lines.length) throw new Error("Add at least one item to the return.");
    const seen = new Set<string>();
    const lines: DepartmentReturnLine[] = input.lines.map((line) => {
      const item = itemStore.find((entry) => entry.id === line.itemId);
      if (!item) throw new Error("Choose a valid inventory item.");
      if (seen.has(item.id)) throw new Error("Each item can only appear once on a return.");
      seen.add(item.id);
      if (!Number.isInteger(line.quantity) || line.quantity < 1) throw new Error(`${item.name}: quantity must be a positive whole number.`);
      if (!(line.classification === "serviceable" || line.classification === "unserviceable") || line.reason.trim().length < 5) throw new Error(`${item.name}: choose a condition and enter a reason of at least five characters.`);
      const attachments = line.attachments ?? [];
      if (attachments.length > MAX_RETURN_PHOTOS_PER_ITEM) throw new Error(`${item.name}: attach no more than ${MAX_RETURN_PHOTOS_PER_ITEM} photos.`);
      const photos = attachments.map((attachment) => {
        if (!attachment.mimeType.startsWith("image/") || attachment.mimeType === "image/svg+xml" || !attachment.previewData?.startsWith("data:" + attachment.mimeType + ";base64,")) throw new Error(`${item.name}: each attachment must be a valid image.`);
        if (!Number.isFinite(attachment.sizeBytes) || attachment.sizeBytes < 1 || attachment.sizeBytes > MAX_RETURN_PHOTO_SIZE_BYTES) throw new Error(`${item.name}: each photo must be 5 MB or smaller.`);
        return structuredClone(attachment);
      });
      return { id: `RET-LN-${crypto.randomUUID()}`, itemId: item.id, quantity: line.quantity, classification: line.classification, reason: line.reason.trim(), attachments: photos, status: "submitted" };
    });
    const record: DepartmentReturn = { id: `RET-${crypto.randomUUID()}`, reference: `RET-${new Date().getFullYear()}-${String(departmentReturnStore.length + 1).padStart(3, "0")}`, department: actor.department, submittedBy: actorId, submittedAt: new Date().toISOString(), lines };
    departmentReturnStore = [...departmentReturnStore, record];
    return structuredClone(departmentReturnView(record));
  },

  async reviewDepartmentReturn(returnId: string, lineId: string, decision: "approve" | "reject", classification: "serviceable" | "unserviceable", actorId: string): Promise<DepartmentReturnView> {
    if (typeof window !== "undefined") return apiInventory.reviewReturn(returnId, lineId, decision, classification);
    if (activeRole === "storekeeper") assertCan(actorId, "return:receive");
    else assertCan(actorId, "return:review");
    const record = departmentReturnStore.find((entry) => entry.id === returnId);
    const line = record?.lines.find((entry) => entry.id === lineId);
    if (!record || !line) throw new Error("Return line not found.");
    if (activeRole === "storekeeper" && (decision !== "approve" || classification !== "serviceable" || line.classification !== "serviceable")) throw new Error("Storekeepers can only receive returns classified as serviceable by the department.");
    if (line.status !== "submitted") throw new Error("This return line has already been reviewed.");
    const item = itemStore.find((entry) => entry.id === line.itemId);
    if (!item) throw new Error("The returned item no longer exists.");
    const now = new Date().toISOString();
    let reviewedLine: DepartmentReturnLine = { ...line, status: decision === "approve" ? "approved" : "rejected", reviewedAt: now, reviewedBy: actorId, reviewedClassification: classification };
    if (decision === "approve" && classification === "serviceable") {
      const transaction: Transaction = { id: `TXN-${crypto.randomUUID()}`, reference: record.reference, type: "return", status: "posted", itemId: item.id, quantity: line.quantity, unitValue: item.unitValue, occurredAt: now, postedBy: actorId, attachmentIds: [], department: record.department, counterparty: record.department, purpose: line.reason, notes: `Approved serviceable return from ${record.department}` };
      transactionStore = [...transactionStore, transaction];
    } else if (decision === "approve" && classification === "unserviceable") {
      const unserviceable: UnserviceableRecord = { id: `UNS-${crypto.randomUUID()}`, reference: `UNS-${new Date().getFullYear()}-${String(unserviceableStore.length + 1).padStart(3, "0")}`, itemId: item.id, quantity: line.quantity, reason: line.reason, originDepartment: record.department, originReturnId: record.id, originReturnLineId: line.id, recordedAt: now, approvedAt: now, approvedBy: actorId, recordedBy: record.submittedBy, surveyReservedQuantity: 0, disposedQuantity: 0 };
      unserviceableStore = [...unserviceableStore, unserviceable];
      reviewedLine = { ...reviewedLine, unserviceableRecordId: unserviceable.id };
    }
    const updated: DepartmentReturn = { ...record, lines: record.lines.map((entry) => entry.id === lineId ? reviewedLine : entry) };
    departmentReturnStore = departmentReturnStore.map((entry) => entry.id === returnId ? updated : entry);
    return structuredClone(departmentReturnView(updated));
  },

  async getUnserviceableRegister(): Promise<UnserviceableRecordView[]> {
    if (typeof window !== "undefined") return apiInventory.getUnserviceable();
    if (!["head-of-stores", "director-finance", "internal-audit"].includes(activeRole)) throw new Error("The unserviceable register is not available for this role.");
    return structuredClone(unserviceableStore.map(unserviceableView).sort((a, b) => b.approvedAt.localeCompare(a.approvedAt)));
  },

  async recordHeldUnserviceable(input: { itemId: string; quantity: number; reason: string }, actorId: string): Promise<UnserviceableRecordView> {
    assertCan(actorId, "unserviceable:create");
    const item = itemStore.find((entry) => entry.id === input.itemId);
    if (!item || !Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > balanceFor(input.itemId).quantity || input.reason.trim().length < 5) throw new Error("Choose an item with sufficient usable stock, a positive quantity, and a reason of at least five characters.");
    const now = new Date().toISOString();
    const recordId = `UNS-${crypto.randomUUID()}`;
    const reference = `UNS-${new Date().getFullYear()}-${String(unserviceableStore.length + 1).padStart(3, "0")}`;
    const transaction: Transaction = { id: `TXN-${crypto.randomUUID()}`, reference, type: "issue", status: "posted", itemId: item.id, quantity: input.quantity, unitValue: item.unitValue, occurredAt: now, postedBy: actorId, attachmentIds: [], department: "Central Stores", counterparty: "Central Stores", purpose: "Transfer to unserviceable register", notes: input.reason.trim(), unserviceableRecordId: recordId };
    transactionStore = [...transactionStore, transaction];
    const record: UnserviceableRecord = { id: recordId, reference, itemId: item.id, quantity: input.quantity, reason: input.reason.trim(), originDepartment: "Central Stores", recordedAt: now, approvedAt: now, approvedBy: actorId, recordedBy: actorId, surveyReservedQuantity: 0, disposedQuantity: 0 };
    unserviceableStore = [...unserviceableStore, record];
    return structuredClone(unserviceableView(record));
  },

  async getBoardSurveys(): Promise<BoardSurveyView[]> {
    if (typeof window !== "undefined") return apiInventory.getSurveys();
    if (!["head-of-stores", "director-finance", "internal-audit"].includes(activeRole)) throw new Error("Board of Survey records are not available for this role.");
    return structuredClone(boardSurveyStore.map(boardSurveyView).sort((a, b) => b.recordedAt.localeCompare(a.recordedAt)));
  },

  async getBoardSurvey(surveyId: string): Promise<BoardSurveyView | null> {
    if (!["head-of-stores", "director-finance", "internal-audit"].includes(activeRole)) throw new Error("Board of Survey records are not available for this role.");
    const record = boardSurveyStore.find((entry) => entry.id === surveyId);
    return record ? structuredClone(boardSurveyView(record)) : null;
  },

  async createBoardSurvey(input: { unserviceableRecordId: string; quantity: number; reason: string; serialNumbers: string[]; attachments: (Attachment & { documentType: "survey-supporting"; previewData: string })[] }, actorId: string): Promise<BoardSurveyView> {
    if (typeof window !== "undefined") return apiInventory.createSurvey(input);
    assertCan(actorId, "survey:create");
    const unserviceable = unserviceableStore.find((entry) => entry.id === input.unserviceableRecordId);
    if (!unserviceable) throw new Error("Choose an approved item from the unserviceable register.");
    const registerView = unserviceableView(unserviceable);
    if (registerView.availableForSurvey < 1) throw new Error("This unserviceable quantity is already fully listed for survey or disposed.");
    const item = itemStore.find((entry) => entry.id === unserviceable.itemId);
    if (!item) throw new Error("The registered item no longer exists.");
    if (!Number.isInteger(input.quantity) || input.quantity < 1) throw new Error("Quantity must be a whole number greater than zero.");
    if (input.quantity > registerView.availableForSurvey) throw new Error("The quantity exceeds the approved unserviceable balance available for survey.");
    if (input.reason.trim().length < 5) throw new Error("Describe why the item is unserviceable or obsolete.");
    const serials = input.serialNumbers.map((serial) => serial.trim());
    if (item.tracksSerialNumbers && (serials.length !== input.quantity || new Set(serials.map((serial) => serial.toLowerCase())).size !== serials.length || serials.some((serial) => !availableSerialNumbers(item.id).some((available) => available.toLowerCase() === serial.toLowerCase())))) throw new Error(`${item.name}: enter one unique available serial number per unit being surveyed.`);
    if (!item.tracksSerialNumbers && serials.length) throw new Error(`${item.name} does not use serial-number tracking.`);
    const balance = balanceFor(item.id);
    const unitValue = item.unitValue || (balance.quantity > 0 ? balance.value / balance.quantity : 0);
    const now = new Date().toISOString();
    const attachments = input.attachments.map((attachment) => ({ ...attachment, id: `ATT-${crypto.randomUUID()}`, uploadedAt: now }));
    attachmentStore = [...attachmentStore, ...attachments];
    const record: BoardSurveyRecord = { id: `BSV-${crypto.randomUUID()}`, reference: `BOS-${new Date().getFullYear()}-${String(boardSurveyStore.length + 1).padStart(3, "0")}`, itemId: item.id, quantity: input.quantity, unitValue, value: input.quantity * unitValue, reason: input.reason.trim(), condition: "unserviceable", originDepartment: unserviceable.originDepartment, unserviceableRecordId: unserviceable.id, serialNumbers: serials, status: "recorded", recordedAt: now, recordedBy: actorId, attachmentIds: attachments.map((attachment) => attachment.id), statusHistory: [{ status: "recorded", changedAt: now, changedBy: actorId }] };
    boardSurveyStore = [...boardSurveyStore, record];
    unserviceableStore = unserviceableStore.map((entry) => entry.id === unserviceable.id ? { ...entry, surveyReservedQuantity: entry.surveyReservedQuantity + input.quantity } : entry);
    return structuredClone(boardSurveyView(record));
  },

  async transitionBoardSurvey(surveyId: string, nextStatus: BoardSurveyStatus, actorId: string, role: UserRole): Promise<BoardSurveyView> {
    if (typeof window !== "undefined") return apiInventory.transitionSurvey(surveyId, nextStatus);
    const requiredAction: InventoryAction = nextStatus === "under-review" ? "survey:review" : nextStatus === "approved-for-disposal" ? "survey:approve-disposal" : "survey:dispose";
    const actorRole = assertCan(actorId, requiredAction);
    if (actorRole !== role) throw new Error("The supplied role does not match the signed-in demo user.");
    const record = boardSurveyStore.find((entry) => entry.id === surveyId);
    if (!record) throw new Error("Board of Survey record not found.");
    if (!record.unserviceableRecordId && nextStatus !== "under-review") throw new Error("Legacy survey record has no approved unserviceable-register source and cannot be listed for sale or disposal.");
    const allowed = (record.status === "recorded" && nextStatus === "under-review" && role === "head-of-stores")
      || (record.status === "under-review" && nextStatus === "approved-for-disposal" && role === "head-of-stores")
      || (record.status === "approved-for-disposal" && nextStatus === "disposed" && role === "head-of-stores");
    if (!allowed) throw new Error("This role cannot make that Board of Survey status change.");
    const now = new Date().toISOString();
    let updated: BoardSurveyRecord = { ...record, status: nextStatus, statusHistory: [...record.statusHistory, { status: nextStatus, changedAt: now, changedBy: actorId }] };
    if (nextStatus === "under-review" || nextStatus === "approved-for-disposal") updated = { ...updated, reviewedAt: now, reviewedBy: actorId };
    if (nextStatus === "disposed") {
      const unserviceable = unserviceableStore.find((entry) => entry.id === record.unserviceableRecordId);
      if (!unserviceable || record.quantity > unserviceable.surveyReservedQuantity - unserviceable.disposedQuantity) throw new Error("The approved unserviceable register quantity is no longer available for disposal.");
      const transaction: Transaction = { id: `TXN-${crypto.randomUUID()}`, reference: record.reference, type: "disposal", status: "posted", itemId: record.itemId, quantity: record.quantity, unitValue: record.unitValue, occurredAt: now, postedBy: actorId, attachmentIds: record.attachmentIds, boardSurveyId: record.id, unserviceableRecordId: unserviceable.id, serialNumbers: record.serialNumbers, department: record.originDepartment ?? "Central Stores", counterparty: record.originDepartment ?? "Central Stores", purpose: "Dispose approved unserviceable stock", notes: record.reason };
      transactionStore = [...transactionStore, transaction];
      unserviceableStore = unserviceableStore.map((entry) => entry.id === unserviceable.id ? { ...entry, disposedQuantity: entry.disposedQuantity + record.quantity } : entry);
      updated = { ...updated, disposedAt: now, disposedBy: actorId, disposedValue: record.quantity * record.unitValue, disposalTransactionId: transaction.id };
    }
    boardSurveyStore = boardSurveyStore.map((entry) => entry.id === surveyId ? updated : entry);
    return structuredClone(boardSurveyView(updated));
  },

  async getReportsSnapshot(): Promise<ReportsSnapshot> {
    if (activeRole !== "director-finance" && activeRole !== "internal-audit") throw new Error("Reports are not available for this role.");
    const items = itemStore.map(listRecord);
    const itemLookup = new Map(itemStore.map((item) => [item.id, item]));
    const userLookup = new Map(demoUsers.map((user) => [user.id, user]));
    const requestLookup = new Map(requisitionStore.map((request) => [request.id, request]));
    const receipts = receiptStore.map(receiptRecord).sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
    const requisitionRecords = requisitionStore.map(requisitionView);
    const transactions: ReportTransaction[] = transactionStore.filter((entry) => entry.status !== "draft").map((transaction) => {
      const item = itemLookup.get(transaction.itemId);
      const request = transaction.requisitionId ? requestLookup.get(transaction.requisitionId) : undefined;
      return { ...transaction, itemName: item?.name ?? "Unknown item", itemCode: item?.sku ?? "—", categoryId: item?.categoryId ?? "", categoryName: categoryStore.find((category) => category.id === item?.categoryId)?.name ?? "Uncategorised", officerName: userLookup.get(transaction.postedBy)?.name ?? transaction.postedBy, departmentName: transaction.department ?? request?.department ?? "—" };
    }).sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
    const reorders = reorderStore.map(reorderView);
    const surveys = boardSurveyStore.map(boardSurveyView);
    const activities: ReportActivity[] = [];
    for (const transaction of transactions) activities.push({ id: transaction.id, occurredAt: transaction.occurredAt, event: transaction.type === "receipt" ? "Goods received" : transaction.type === "issue" ? "Stock issued" : transaction.type === "disposal" ? "Stock disposed" : transaction.type === "reversal" ? "Transaction reversed" : transaction.type === "adjustment" ? "Stock adjusted" : "Stock returned", reference: transaction.reference, itemId: transaction.itemId, itemName: transaction.itemName, itemCode: transaction.itemCode, categoryId: transaction.categoryId, categoryName: transaction.categoryName, department: transaction.departmentName, quantity: transaction.quantity, value: transaction.quantity * transaction.unitValue, officer: transaction.officerName, status: transaction.status, attachmentIds: transaction.attachmentIds });
    for (const request of requisitionStore) for (const line of request.lines) {
      const item = itemLookup.get(line.itemId);
      const categoryName = categoryStore.find((category) => category.id === item?.categoryId)?.name ?? "Uncategorised";
      const value = line.quantity * line.estimatedUnitValue;
      const requester = userLookup.get(request.requesterId)?.name ?? request.requesterId;
      activities.push({ id: `${request.id}:created:${line.itemId}`, occurredAt: request.createdAt, event: request.status === "draft" ? "Requisition draft created" : "Requisition submitted", reference: request.reference, itemId: line.itemId, itemName: item?.name ?? "Unknown item", itemCode: item?.sku ?? "—", categoryId: item?.categoryId, categoryName, department: request.department, quantity: line.quantity, value, officer: requester, status: request.status, attachmentIds: request.attachments.map((attachment) => attachment.id) });
      if (request.reviewedAt) activities.push({ id: `${request.id}:review:${line.itemId}`, occurredAt: request.reviewedAt, event: request.status === "rejected" ? "Requisition rejected" : "Requisition approved", reference: request.reference, itemId: line.itemId, itemName: item?.name ?? "Unknown item", itemCode: item?.sku ?? "—", categoryId: item?.categoryId, categoryName, department: request.department, quantity: line.approvedQuantity ?? line.quantity, value: (line.approvedQuantity ?? line.quantity) * line.estimatedUnitValue, officer: userLookup.get(request.reviewedBy ?? "")?.name ?? request.reviewedBy ?? "—", status: request.status, attachmentIds: request.attachments.map((attachment) => attachment.id) });
    }
    for (const reorder of reorderStore) {
      const item = itemLookup.get(reorder.itemId);
      const categoryName = categoryStore.find((category) => category.id === item?.categoryId)?.name ?? "Uncategorised";
      activities.push({ id: `${reorder.id}:request`, occurredAt: reorder.requestedAt, event: "Reorder requested", reference: reorder.reference, itemId: reorder.itemId, itemName: item?.name ?? "Unknown item", itemCode: item?.sku ?? "—", categoryId: item?.categoryId, categoryName, department: "—", quantity: reorder.quantity, value: 0, officer: userLookup.get(reorder.createdBy)?.name ?? reorder.createdBy, status: reorder.deliveredAt ? "delivered" : reorderView(reorder).overdue ? "overdue" : "in transit", attachmentIds: [] });
      if (reorder.deliveredAt) activities.push({ id: `${reorder.id}:delivered`, occurredAt: reorder.deliveredAt, event: "Reorder delivered", reference: reorder.reference, itemId: reorder.itemId, itemName: item?.name ?? "Unknown item", itemCode: item?.sku ?? "—", categoryId: item?.categoryId, categoryName, department: "—", quantity: reorder.quantity, value: 0, officer: userLookup.get(reorder.deliveredBy ?? "")?.name ?? reorder.deliveredBy ?? "—", status: "delivered", attachmentIds: [] });
    }
    for (const survey of boardSurveyStore) for (const history of survey.statusHistory) {
      const item = itemLookup.get(survey.itemId);
      const categoryName = categoryStore.find((category) => category.id === item?.categoryId)?.name ?? "Uncategorised";
      activities.push({ id: `${survey.id}:${history.status}:${history.changedAt}`, occurredAt: history.changedAt, event: `Board of Survey ${history.status.replaceAll("-", " ")}`, reference: survey.reference, itemId: survey.itemId, itemName: item?.name ?? "Unknown item", itemCode: item?.sku ?? "—", categoryId: item?.categoryId, categoryName, department: "—", quantity: survey.quantity, value: history.status === "disposed" ? survey.disposedValue ?? survey.value : survey.value, officer: userLookup.get(history.changedBy)?.name ?? history.changedBy, status: history.status, attachmentIds: survey.attachmentIds });
    }
    activities.push(...structuredClone(extraActivities));
    activities.sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));

    const documentMap = new Map<string, AuditDocument>();
    const addDocument = (attachmentId: string, linkedReference: string, context: string, itemId?: string, department = "—") => {
      const attachment = attachmentStore.find((entry) => entry.id === attachmentId);
      if (!attachment) return;
      const item = itemId ? itemLookup.get(itemId) : undefined;
      const existing = documentMap.get(attachmentId);
      if (existing) { existing.context = `${existing.context}; ${context}`; return; }
      documentMap.set(attachmentId, { ...attachment, linkedReference, context, itemName: item?.name ?? "—", categoryId: item?.categoryId, department });
    };
    for (const receipt of receiptStore) {
      const itemId = receipt.lines?.[0]?.itemId ?? transactionStore.find((entry) => entry.id === receipt.transactionId)?.itemId;
      for (const attachment of receipt.attachments) addDocument(attachment.id, receipt.reference, `Supplier receipt · ${receipt.supplier}`, itemId, receipt.department ?? "—");
    }
    for (const request of requisitionStore) for (const attachment of request.attachments) addDocument(attachment.id, request.reference, "Department requisition", request.lines[0]?.itemId, request.department);
    for (const survey of boardSurveyStore) for (const attachmentId of survey.attachmentIds) addDocument(attachmentId, survey.reference, "Board of Survey evidence", survey.itemId);
    for (const transaction of transactionStore) for (const attachmentId of transaction.attachmentIds) addDocument(attachmentId, transaction.reference, `Stock ${transaction.type}`, transaction.itemId, transaction.department ?? "—");
    return structuredClone({ items, receipts, requisitions: requisitionRecords, transactions, reorders, surveys, activities, documents: [...documentMap.values()] });
  },

  async getDashboardAnalyticsSnapshot(): Promise<DashboardAnalyticsSnapshot> {
    if (activeRole !== "director-finance") throw new Error("Financial dashboard analytics are only available to the Finance Director.");
    const receipts = receiptStore.map((receipt) => {
      const row = receiptRecord(receipt);
      return { receivedAt: row.receivedAt, purchaseType: row.purchaseType, pettyCashAmount: row.pettyCashAmount, totalValue: row.totalValue, department: row.department ?? row.budgetDepartment ?? "Unassigned", budgetDepartment: row.budgetDepartment };
    });
    const transactions = transactionStore.filter((transaction) => transaction.status === "posted" && transaction.type === "issue").map((transaction) => {
      const item = itemStore.find((entry) => entry.id === transaction.itemId);
      const departmentName = transaction.department ?? (transaction.requisitionId ? requisitionStore.find((entry) => entry.id === transaction.requisitionId)?.department : undefined);
      return { type: transaction.type, occurredAt: transaction.occurredAt, departmentName: departmentName ?? "Unassigned", itemName: item?.name ?? "Unknown item", itemCode: item?.sku ?? transaction.itemId, quantity: transaction.quantity, unitValue: transaction.unitValue };
    });
    const departmentReturns = departmentReturnStore.flatMap((record) => record.lines.filter((line) => Boolean(line.reviewedAt)).map((line) => ({ reviewedAt: line.reviewedAt!, department: record.department })));
    const boardSurveys = boardSurveyStore.map((record) => ({ recordedAt: record.recordedAt }));
    return structuredClone({ receipts, transactions, departmentReturns, boardSurveys });
  },

  async getOperationalDashboardAnalyticsSnapshot(): Promise<OperationalDashboardAnalyticsSnapshot> {
    if (activeRole !== "internal-audit" && activeRole !== "head-of-stores") throw new Error("Operational analytics are not available for this role.");
    const receipts = receiptStore.map((receipt) => {
      const row = receiptRecord(receipt);
      return { receivedAt: row.receivedAt, receiptCount: 1 };
    });
    const transactions = transactionStore.filter((transaction) => transaction.status === "posted" && transaction.type === "issue").map((transaction) => {
      const item = itemStore.find((entry) => entry.id === transaction.itemId);
      const departmentName = transaction.department ?? (transaction.requisitionId ? requisitionStore.find((entry) => entry.id === transaction.requisitionId)?.department : undefined);
      return { type: "issue" as const, occurredAt: transaction.occurredAt, departmentName: departmentName ?? "Unassigned", itemName: item?.name ?? "Unknown item", itemCode: item?.sku ?? transaction.itemId, quantity: transaction.quantity };
    });
    const approvals = requisitionStore.filter((request) => Boolean(request.reviewedAt)).map((request) => ({ reviewedAt: request.reviewedAt! }));
    const departmentReturns = departmentReturnStore.flatMap((record) => record.lines.filter((line) => Boolean(line.reviewedAt)).map((line) => ({ reviewedAt: line.reviewedAt! })));
    return structuredClone({ receipts, transactions, approvals, departmentReturns });
  },

  async createCategory(input: Pick<Category, "name" | "description">, actorId: string): Promise<Category> {
    if (typeof window !== "undefined") return apiInventory.createCategory(input);
    /* demo implementation retired after API connection */
    assertCan(actorId, "category:create");
    if (!input.name.trim()) throw new Error("Enter a category name.");
    if (categoryStore.some((category) => category.name.trim().toLowerCase() === input.name.trim().toLowerCase())) throw new Error("A category with this name already exists.");
    const category = { id: `CAT-${crypto.randomUUID()}`, name: input.name.trim(), description: input.description.trim(), active: true };
    categoryStore = [...categoryStore, category];
    return structuredClone(category);
  },

  async createItem(input: NewItemInput, actorId: string): Promise<Item> {
    if (typeof window !== "undefined") return apiInventory.createItem(input, actorId);
    /* demo implementation retired after API connection */
    assertCan(actorId, "item:create");
    if (!Number.isInteger(input.openingQuantity) || input.openingQuantity < 0) throw new Error("Opening quantity must be a non-negative whole number.");
    validateItemDescription(input);
    if (itemStore.some((item) => item.sku.toLowerCase() === input.sku.trim().toLowerCase())) throw new Error("An item with this code already exists.");
    const { openingQuantity, ...fields } = input;
    const item: Item = { ...fields, unitValue: 0, sku: fields.sku.trim(), name: fields.name.trim(), id: `ITM-${crypto.randomUUID()}`, createdAt: new Date().toISOString() };
    itemStore = [...itemStore, item];
    const openingDate = new Date().toISOString();
    if (openingQuantity > 0) {
      transactionStore = [...transactionStore, {
        id: `TXN-${crypto.randomUUID()}`, reference: `OPEN-${item.sku}`, type: "receipt", status: "posted", itemId: item.id,
        quantity: openingQuantity, unitValue: 0, occurredAt: openingDate, postedBy: actorId, attachmentIds: [],
      }];
    }
    openingStockBaselineStore.set(item.id, { quantity: openingQuantity, date: openingDate.slice(0, 10), source: "manual", unitValue: 0, costed: false });
    return structuredClone(item);
  },

  async updateItem(itemId: string, input: ItemInput, actorId: string): Promise<Item> {
    if (typeof window !== "undefined") return apiInventory.updateItem(itemId, input, actorId);
    /* demo implementation retired after API connection */
    assertCan(actorId, "item:update");
    validateItemDescription(input);
    const current = itemStore.find((item) => item.id === itemId);
    if (!current) throw new Error("Item not found.");
    if (itemStore.some((item) => item.id !== itemId && item.sku.toLowerCase() === input.sku.trim().toLowerCase())) throw new Error("An item with this code already exists.");
    const updated = { ...current, ...input, unitValue: current.unitValue, sku: input.sku.trim(), name: input.name.trim() };
    itemStore = itemStore.map((item) => item.id === itemId ? updated : item);
    return structuredClone(updated);
  },

  async getDashboardSnapshot(): Promise<DashboardSnapshot> {
    const inventory = itemStore.map(listRecord);
    return structuredClone({
      items: inventory.map((item) => ({ ...item, category: item.categoryName, value: item.stockValue })),
      transactions: transactionStore.filter((transaction) => transaction.status === "posted").slice(-4).reverse(),
      categoryValues: categoryStore.map((category) => ({ name: category.name, value: inventory.filter((item) => item.categoryId === category.id).reduce((sum, item) => sum + item.stockValue, 0) })),
      requisitionCount: requisitionStore.filter((request) => ["submitted", "approved", "partly-issued"].includes(request.status)).length,
    });
  },

  async getDashboardActivity(filters: DashboardActivityFilters = {}) {
    if (typeof window !== "undefined") return apiInventory.activities(filters);
    if (activeRole !== "director-finance" && activeRole !== "head-of-stores") throw new Error("Recent activity is not available for this demo role.");
    const activities = buildDashboardActivities({
      users: demoUsers.map(({ id, name }) => ({ id, name })),
      items: itemStore.map(({ id, name, sku }) => ({ id, name, sku })),
      transactions: transactionStore,
      requisitions: requisitionStore,
      purchaseRequests: purchaseRequestStore,
      reorders: reorderStore,
      departmentReturns: departmentReturnStore,
      unserviceableRecords: unserviceableStore,
      boardSurveys: boardSurveyStore,
      reversalProposals: reversalProposalStore,
      extraActivities: extraActivities.map(({ id, occurredAt, event, reference, officer, status }) => ({ id, occurredAt, event, reference, officer, status })),
    });
    return filterDashboardActivities(activities, activeRole, filters);
  },

  async reversePostedTransaction(transactionId: string, reason: string, actorId: string): Promise<Transaction> {
    void transactionId; void reason; void actorId;
    throw new Error("Direct reversals are disabled. Submit a proposal and await Head of Stores review.");
  },
};

// Every service response is filtered at this boundary so financial fields and invoice
// files cannot reach a non-Finance-Director screen, export, print view, or search index.
export const inventoryService = new Proxy(inventoryServiceMethods, {
  get(target, property, receiver) {
    const member = Reflect.get(target, property, receiver) as unknown;
    if (typeof member !== "function") return member;
    return async (...args: unknown[]) => {
      const result = await (member as (...parameters: unknown[]) => Promise<unknown>).apply(target, args);
      return property === "getDashboardAnalyticsSnapshot" || property === "getOperationalDashboardAnalyticsSnapshot" ? result : roleSafeResponse(result);
    };
  },
}) as typeof inventoryServiceMethods;

export const roleHome: Record<UserRole, string> = {
  "head-of-stores": "Stores overview", "storekeeper": "Storekeeper workspace", "department-user": "Requesting unit workspace", "director-finance": "Finance Director overview", "internal-audit": "Audit overview",
};
