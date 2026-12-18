import type { BoardSurveyRecord, DepartmentReturn, Item, PurchaseRequest, ReorderRecord, Requisition, ReversalProposal, Transaction, UnserviceableRecord, User, UserRole } from "../types/domain";

export type DashboardActivityCategory = "Procurement" | "Inventory" | "Requisitions" | "Returns" | "Unserviceable" | "Board of Survey" | "Reversals" | "Financial";
export type DashboardActivity = {
  id: string;
  occurredAt: string;
  description: string;
  actor: string;
  category: DashboardActivityCategory;
  reference?: string;
  status?: string;
  scopes: ("director-finance" | "head-of-stores")[];
};

export type DashboardActivitySource = {
  users: Pick<User, "id" | "name">[];
  items: Pick<Item, "id" | "name" | "sku">[];
  transactions: Transaction[];
  requisitions: Requisition[];
  purchaseRequests: PurchaseRequest[];
  reorders: ReorderRecord[];
  departmentReturns: DepartmentReturn[];
  unserviceableRecords: UnserviceableRecord[];
  boardSurveys: BoardSurveyRecord[];
  reversalProposals: ReversalProposal[];
  extraActivities: { id: string; occurredAt: string; event: string; reference: string; officer: string; status: string }[];
};

export type DashboardActivityFilters = { category?: string; search?: string; dateFrom?: string; dateTo?: string; page?: number; pageSize?: number };
export type DashboardActivityPage = { activities: DashboardActivity[]; categories: DashboardActivityCategory[]; total: number; page: number; pageSize: number; totalPages: number };

const categoryOrder: DashboardActivityCategory[] = ["Procurement", "Inventory", "Requisitions", "Returns", "Unserviceable", "Board of Survey", "Reversals", "Financial"];

export function buildDashboardActivities(source: DashboardActivitySource): DashboardActivity[] {
  const userName = (id?: string) => id ? source.users.find((user) => user.id === id)?.name ?? id : "Unknown user";
  const itemName = (id: string) => source.items.find((item) => item.id === id)?.name ?? "Inventory item";
  const events: DashboardActivity[] = [];
  const push = (entry: DashboardActivity) => events.push(entry);

  const linkedReversalIds = new Set(source.reversalProposals.map((proposal) => proposal.transactionId));
  for (const transaction of source.transactions) {
    if (transaction.status === "draft" || (transaction.type === "reversal" && transaction.reversedTransactionId && linkedReversalIds.has(transaction.reversedTransactionId))) continue;
    const names = { receipt: "Stock received", issue: "Stock issued", disposal: "Stock disposed", return: "Stock returned", adjustment: "Stock adjusted", reversal: "Transaction reversed" };
    push({ id: `transaction:${transaction.id}`, occurredAt: transaction.occurredAt, description: `${names[transaction.type]} · ${itemName(transaction.itemId)}`, actor: userName(transaction.postedBy), category: "Inventory", reference: transaction.reference, status: transaction.status, scopes: ["director-finance", "head-of-stores"] });
  }

  for (const request of source.requisitions) {
    if (request.status !== "draft") push({ id: `requisition:submitted:${request.id}`, occurredAt: request.createdAt, description: `Departmental issue request submitted · ${request.department}`, actor: userName(request.requesterId), category: "Requisitions", reference: request.reference, status: request.status, scopes: ["director-finance", "head-of-stores"] });
    if (request.reviewedAt) push({ id: `requisition:reviewed:${request.id}`, occurredAt: request.reviewedAt, description: `Departmental issue request ${request.status} · ${request.department}`, actor: userName(request.reviewedBy), category: "Requisitions", reference: request.reference, status: request.status, scopes: ["director-finance", "head-of-stores"] });
  }

  for (const request of source.purchaseRequests) {
    push({ id: `purchase-request:submitted:${request.id}`, occurredAt: request.createdAt, description: `Purchase request submitted · ${request.purpose}`, actor: userName(request.requestedBy), category: "Procurement", reference: request.reference, status: request.status, scopes: ["director-finance", "head-of-stores"] });
    if (request.reviewedAt && (request.reviewedAt !== request.createdAt || request.reviewedBy !== request.requestedBy)) push({ id: `purchase-request:reviewed:${request.id}`, occurredAt: request.reviewedAt, description: `Purchase request ${request.status}`, actor: userName(request.reviewedBy), category: "Procurement", reference: request.reference, status: request.status, scopes: ["director-finance", "head-of-stores"] });
  }

  for (const reorder of source.reorders) {
    push({ id: `reorder:requested:${reorder.id}`, occurredAt: reorder.requestedAt, description: `Reorder requested · ${itemName(reorder.itemId)} (${reorder.quantity})`, actor: userName(reorder.createdBy), category: "Procurement", reference: reorder.reference, status: reorder.deliveredAt ? "delivered" : "in transit", scopes: ["director-finance", "head-of-stores"] });
    if (reorder.deliveredAt) push({ id: `reorder:delivered:${reorder.id}`, occurredAt: reorder.deliveredAt, description: `Reorder delivered · ${itemName(reorder.itemId)}`, actor: userName(reorder.deliveredBy), category: "Procurement", reference: reorder.reference, status: "delivered", scopes: ["director-finance", "head-of-stores"] });
  }

  for (const record of source.departmentReturns) {
    push({ id: `return:submitted:${record.id}`, occurredAt: record.submittedAt, description: `Department return submitted · ${record.department}`, actor: userName(record.submittedBy), category: "Returns", reference: record.reference, status: "submitted", scopes: ["director-finance", "head-of-stores"] });
    for (const line of record.lines) if (line.reviewedAt) push({ id: `return:reviewed:${record.id}:${line.id}`, occurredAt: line.reviewedAt, description: `Returned ${itemName(line.itemId)} ${line.status} · ${line.reviewedClassification ?? line.classification}`, actor: userName(line.reviewedBy), category: "Returns", reference: record.reference, status: line.status, scopes: ["director-finance", "head-of-stores"] });
  }

  for (const record of source.unserviceableRecords) {
    if (record.originReturnLineId) continue;
    push({ id: `unserviceable:${record.id}`, occurredAt: record.recordedAt, description: `Unserviceable stock registered · ${itemName(record.itemId)} (${record.quantity})`, actor: userName(record.recordedBy), category: "Unserviceable", reference: record.reference, status: record.disposedQuantity >= record.quantity ? "disposed" : "registered", scopes: ["director-finance", "head-of-stores"] });
  }

  for (const survey of source.boardSurveys) for (const history of survey.statusHistory) push({ id: `survey:${survey.id}:${history.status}:${history.changedAt}`, occurredAt: history.changedAt, description: `Board of Survey ${history.status.replaceAll("-", " ")} · ${itemName(survey.itemId)}`, actor: userName(history.changedBy), category: "Board of Survey", reference: survey.reference, status: history.status, scopes: ["director-finance", "head-of-stores"] });

  for (const proposal of source.reversalProposals) {
    push({ id: `reversal:proposed:${proposal.id}`, occurredAt: proposal.proposedAt, description: "Transaction reversal proposed", actor: userName(proposal.proposedBy), category: "Reversals", reference: proposal.reference, status: proposal.status, scopes: ["director-finance", "head-of-stores"] });
    if (proposal.reviewedAt) push({ id: `reversal:reviewed:${proposal.id}`, occurredAt: proposal.reviewedAt, description: `Transaction reversal ${proposal.status}`, actor: userName(proposal.reviewedBy), category: "Reversals", reference: proposal.reference, status: proposal.status, scopes: ["director-finance", "head-of-stores"] });
  }

  for (const activity of source.extraActivities) {
    const financial = /cost|expenditure|petty cash/i.test(activity.event);
    push({ id: `activity:${activity.id}`, occurredAt: activity.occurredAt, description: activity.event, actor: activity.officer, category: financial ? "Financial" : "Inventory", reference: activity.reference, status: activity.status, scopes: ["director-finance", "head-of-stores"] });
  }

  return [...new Map(events.map((event) => [event.id, event])).values()].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt) || b.id.localeCompare(a.id));
}

export function filterDashboardActivities(activities: DashboardActivity[], role: UserRole, filters: DashboardActivityFilters = {}): DashboardActivityPage {
  if (role !== "director-finance" && role !== "head-of-stores") return { activities: [], categories: [], total: 0, page: 1, pageSize: 5, totalPages: 0 };
  const visible = activities.filter((activity) => activity.scopes.includes(role));
  const categories = categoryOrder.filter((category) => visible.some((activity) => activity.category === category));
  const search = filters.search?.trim().toLowerCase() ?? "";
  const filtered = visible.filter((activity) => {
    const day = activity.occurredAt.slice(0, 10);
    return (filters.category === undefined || filters.category === "all" || activity.category === filters.category)
      && (!filters.dateFrom || day >= filters.dateFrom)
      && (!filters.dateTo || day <= filters.dateTo)
      && (!search || `${activity.description} ${activity.actor} ${activity.reference ?? ""} ${activity.category} ${activity.status ?? ""}`.toLowerCase().includes(search));
  });
  const pageSize = Math.min(50, Math.max(1, Math.floor(filters.pageSize ?? 10)));
  const total = filtered.length;
  const totalPages = Math.ceil(total / pageSize);
  const page = totalPages ? Math.min(totalPages, Math.max(1, Math.floor(filters.page ?? 1))) : 1;
  return { activities: filtered.slice((page - 1) * pageSize, page * pageSize), categories, total, page, pageSize, totalPages };
}
