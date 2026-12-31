import type { DashboardAnalyticsSnapshot, OperationalDashboardAnalyticsSnapshot } from "./inventory-service";

export type FinancePeriod = "month" | "quarter" | "year" | "custom";
export type FinanceBounds = { from: string; to: string };
export type DepartmentIssueSummary = { department: string; value: number; quantity: number };
export type MostIssuedSummary = { item: string; itemCode: string; quantity: number };
export type ExpenditureTimelinePoint = { date: string; label: string; expenditure: number };
export type ReceiptCountTimelinePoint = { date: string; label: string; receipts: number };

const pad = (value: number) => String(value).padStart(2, "0");
const isoDate = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
export const expenditureForReceipt = (receipt: DashboardAnalyticsSnapshot["receipts"][number]) => receipt.purchaseType === "petty-cash" ? receipt.pettyCashAmount ?? 0 : receipt.totalValue;

export function financePeriodBounds(period: FinancePeriod, year: number, month: number, quarter: number, customFrom: string, customTo: string): FinanceBounds {
  if (period === "custom") return { from: customFrom, to: customTo };
  if (period === "year") return { from: `${year}-01-01`, to: `${year}-12-31` };
  if (period === "quarter") {
    const firstMonth = (quarter - 1) * 3;
    return { from: isoDate(new Date(year, firstMonth, 1)), to: isoDate(new Date(year, firstMonth + 3, 0)) };
  }
  return { from: isoDate(new Date(year, month - 1, 1)), to: isoDate(new Date(year, month, 0)) };
}

export function selectPeriodRecords<T extends { occurredAt?: string; receivedAt?: string }>(records: T[], bounds: FinanceBounds, dateField: "occurredAt" | "receivedAt" = "occurredAt") {
  if (!bounds.from || !bounds.to || bounds.from > bounds.to) return [];
  return records.filter((record) => {
    const value = record[dateField];
    if (!value) return false;
    const date = value.slice(0, 10);
    return date >= bounds.from && date <= bounds.to;
  });
}

export function summarizeDepartmentIssues(transactions: DashboardAnalyticsSnapshot["transactions"]): DepartmentIssueSummary[] {
  const groups = new Map<string, { value: number; quantity: number }>();
  for (const transaction of transactions) {
    if (transaction.type !== "issue") continue;
    const department = transaction.departmentName || "Unassigned";
    const row = groups.get(department) ?? { value: 0, quantity: 0 };
    row.value += transaction.quantity * transaction.unitValue;
    row.quantity += transaction.quantity;
    groups.set(department, row);
  }
  return [...groups.entries()].map(([department, value]) => ({ department, ...value })).sort((a, b) => b.value - a.value);
}

export function summarizeDepartmentIssueQuantities(transactions: OperationalDashboardAnalyticsSnapshot["transactions"]): { department: string; issueCount: number }[] {
  const groups = new Map<string, number>();
  for (const transaction of transactions) groups.set(transaction.departmentName || "Unassigned", (groups.get(transaction.departmentName || "Unassigned") ?? 0) + 1);
  return [...groups].map(([department, issueCount]) => ({ department, issueCount })).sort((a, b) => b.issueCount - a.issueCount);
}

export function summarizeMostIssued(transactions: (DashboardAnalyticsSnapshot["transactions"][number] | OperationalDashboardAnalyticsSnapshot["transactions"][number])[], limit = 8): MostIssuedSummary[] {
  const groups = new Map<string, { quantity: number; itemCode: string }>();
  for (const transaction of transactions) {
    if (transaction.type !== "issue") continue;
    const row = groups.get(transaction.itemName) ?? { quantity: 0, itemCode: transaction.itemCode };
    row.quantity += transaction.quantity;
    groups.set(transaction.itemName, row);
  }
  return [...groups.entries()].map(([item, value]) => ({ item, ...value })).sort((a, b) => b.quantity - a.quantity).slice(0, limit);
}

export function buildExpenditureTimeline(receipts: DashboardAnalyticsSnapshot["receipts"], bounds: FinanceBounds, period: FinancePeriod): ExpenditureTimelinePoint[] {
  return buildReceiptTimeline(receipts, bounds, period, (receipt) => expenditureForReceipt(receipt), "expenditure") as ExpenditureTimelinePoint[];
}

export function buildFinanceActivityTimeline(reports: DashboardAnalyticsSnapshot, bounds: FinanceBounds, period: FinancePeriod) {
  const timeline = buildExpenditureTimeline(reports.receipts, bounds, period);
  const days = Math.floor((Date.parse(`${bounds.to}T00:00:00Z`) - Date.parse(`${bounds.from}T00:00:00Z`)) / 86_400_000) + 1;
  const bucket = period === "year" ? "month" : days <= 45 ? "day" : "week";
  const bucketKey = (value: string) => {
    const date = value.slice(0, 10);
    if (date < bounds.from || date > bounds.to) return "";
    if (bucket === "month") return date.slice(0, 7);
    if (bucket === "week") {
      const monday = new Date(`${date}T00:00:00`);
      monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
      return isoDate(monday);
    }
    return date;
  };
  const countEvents = (dates: string[], key: string) => dates.reduce((total, date) => total + (bucketKey(date) === key ? 1 : 0), 0);
  return timeline.map((point) => ({
    ...point,
    "Department Returns": countEvents(reports.departmentReturns.map((entry) => entry.reviewedAt), point.date),
    "Board of Survey": countEvents(reports.boardSurveys.map((entry) => entry.recordedAt), point.date),
  }));
}

export function buildReceiptQuantityTimeline(receipts: OperationalDashboardAnalyticsSnapshot["receipts"], bounds: FinanceBounds, period: FinancePeriod): ReceiptCountTimelinePoint[] {
  return buildReceiptTimeline(receipts, bounds, period, (receipt) => receipt.receiptCount, "receipts") as ReceiptCountTimelinePoint[];
}

export function buildHeadOfStoresTimeline(reports: OperationalDashboardAnalyticsSnapshot, bounds: FinanceBounds, period: FinancePeriod) {
  const receipts = buildReceiptQuantityTimeline(reports.receipts, bounds, period);
  const days = Math.floor((Date.parse(`${bounds.to}T00:00:00Z`) - Date.parse(`${bounds.from}T00:00:00Z`)) / 86_400_000) + 1;
  const bucket = period === "year" ? "month" : days <= 45 ? "day" : "week";
  const keyFor = (value: string) => {
    const date = value.slice(0, 10);
    if (date < bounds.from || date > bounds.to) return "";
    if (bucket === "month") return date.slice(0, 7);
    if (bucket === "week") {
      const monday = new Date(`${date}T00:00:00`);
      monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
      return isoDate(monday);
    }
    return date;
  };
  const count = (dates: string[], key: string) => dates.reduce((total, date) => total + (keyFor(date) === key ? 1 : 0), 0);
  return receipts.map((point) => ({
    date: point.date,
    label: point.label,
    Receipts: point.receipts,
    Approvals: count(reports.approvals.map((entry) => entry.reviewedAt), point.date),
    "Issue Queue": count(reports.transactions.map((entry) => entry.occurredAt), point.date),
    "Department Returns": count(reports.departmentReturns.map((entry) => entry.reviewedAt), point.date),
  }));
}

function buildReceiptTimeline<T extends { receivedAt: string }>(receipts: T[], bounds: FinanceBounds, period: FinancePeriod, amount: (receipt: T) => number, metric: "expenditure" | "receipts"): (ExpenditureTimelinePoint | ReceiptCountTimelinePoint)[] {
  const { from, to } = bounds;
  if (!from || !to || from > to) return [];
  const days = Math.floor((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
  const bucket = period === "year" ? "month" : days <= 45 ? "day" : "week";
  const dateKeys: string[] = [];
  if (bucket === "month") {
    for (let month = 0; month < 12; month += 1) dateKeys.push(`${from.slice(0, 4)}-${pad(month + 1)}`);
  } else {
    const cursor = new Date(`${from}T00:00:00`);
    if (bucket === "week") cursor.setDate(cursor.getDate() - ((cursor.getDay() + 6) % 7));
    while (isoDate(cursor) <= to) {
      dateKeys.push(isoDate(cursor));
      cursor.setDate(cursor.getDate() + (bucket === "day" ? 1 : 7));
    }
  }
  const grouped = new Map(dateKeys.map((key) => [key, 0]));
  for (const receipt of receipts) {
    const date = receipt.receivedAt.slice(0, 10);
    if (date < from || date > to) continue;
    let key = date;
    if (bucket === "month") key = date.slice(0, 7);
    if (bucket === "week") {
      const monday = new Date(`${date}T00:00:00`);
      monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
      key = isoDate(monday);
    }
    grouped.set(key, (grouped.get(key) ?? 0) + amount(receipt));
  }
  return [...grouped].map(([key, value]) => {
    const label = bucket === "month" ? new Date(`${key}-01T00:00:00`).toLocaleDateString("en-GB", { month: "short" }) : new Date(`${key}T00:00:00`).toLocaleDateString("en-GB", { day: "2-digit", month: "short" });
    return metric === "expenditure" ? { date: key, label, expenditure: value } : { date: key, label, receipts: value };
  });
}
