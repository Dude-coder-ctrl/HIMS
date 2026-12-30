"use client";

import { defaultUserSettings, formatUserDate, getUserSettings, isSettingsEvent, type DashboardInventoryColumn } from "@/src/lib/user-settings";
import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowDownToLine, ArrowRight, ArrowUpRight, Boxes, ClipboardCheck, FileBarChart, PackageCheck, RotateCcw, Search, Wallet, Truck, ClipboardList, Clock3 } from "lucide-react";
import { useAuth } from "../../components/AuthProvider";
import { StatusBadge } from "../../src/components/ui/StatusBadge";
import { StockStatusBadges } from "../../src/components/ui/StockStatusBadge";
import { getStockStatus } from "../../src/lib/inventory-rules";
import { inventoryService, type DashboardAnalyticsSnapshot, type OperationalDashboardAnalyticsSnapshot, type DashboardSnapshot, type ReportsSnapshot, type ReceiptListRecord, type ReorderView, type RequisitionView } from "../../src/lib/inventory-service";
import { formatCurrency } from "../../src/lib/money";
import { buildRoleSafeCsv } from "../../src/lib/csv-export";
import type { UserRole } from "../../src/types/domain";
import { DirectorDashboardAnalytics } from "./finance/DirectorDashboardAnalytics";
import { DashboardAnalyticsCharts } from "./DashboardAnalyticsCharts";
import { DashboardActivityPanel, DashboardRecentActivity } from "../../components/DashboardActivityFeed";
import type { DashboardActivityCategory } from "../../src/lib/dashboard-activity";
type ReversalView = Awaited<ReturnType<typeof inventoryService.getReversalProposals>>[number];

const roleTitle: Record<UserRole, string> = {
  "director-finance": "Finance Director dashboard",
  "internal-audit": "Auditor dashboard",
  "head-of-stores": "Head of Stores dashboard",
  "storekeeper": "Storekeeper dashboard",
  "department-user": "Requesting Unit dashboard",
};

const roleActions: Record<UserRole, { label: string; href: string; icon: typeof Boxes }[]> = {
  "director-finance": [
    { label: "Finance reports", href: "/dashboard/finance", icon: Wallet },
    { label: "View receipts", href: "/dashboard/receipts", icon: PackageCheck },
  ],
  "internal-audit": [
    { label: "Board of Survey", href: "/dashboard/board-of-survey", icon: ClipboardCheck },
    { label: "View receipts", href: "/dashboard/receipts", icon: PackageCheck },
  ],
  "head-of-stores": [
    { label: "Review approvals", href: "/dashboard/approvals", icon: ClipboardCheck },
    { label: "Issue queue", href: "/dashboard/issues", icon: PackageCheck },
    { label: "Inventory", href: "/dashboard/inventory", icon: Boxes },
  ],
  "storekeeper": [
    { label: "Record receipt", href: "/dashboard/receipts/new", icon: PackageCheck },
    { label: "Issue queue", href: "/dashboard/issues", icon: ClipboardCheck },
    { label: "Inventory", href: "/dashboard/inventory", icon: Boxes },
  ],
  "department-user": [
    { label: "Create requisition", href: "/dashboard/requisitions/new", icon: FileBarChart },
    { label: "My requisitions", href: "/dashboard/requisitions", icon: ClipboardCheck },
  ],
};

function SummaryCard({ label, value, href, icon: Icon, tone = "violet" }: { label: string; value: string | number; href: string; icon: typeof Boxes; tone?: string }) {
  return <Link className="stat-card dashboard-summary-card" data-tone={tone} href={href}><span className={`stat-icon ${tone}`}><Icon size={18} /></span><span className="stat-label">{label}</span><strong>{value}</strong><small>Open matching list</small></Link>;
}

function TableSection({ title, description, id, action, className, icon: Icon, children }: { title: string; description?: string; id?: string; action?: React.ReactNode; className?: string; icon?: typeof Boxes; children: React.ReactNode }) {
  return <section className={`surface dashboard-role-section${className ? ` ${className}` : ""}`} id={id}><div className="surface-heading">{Icon ? <div className="dashboard-section-title"><span className="dashboard-section-icon"><Icon size={17} aria-hidden="true" /></span><div><h2>{title}</h2>{description && <p>{description}</p>}</div></div> : <div><h2>{title}</h2>{description && <p>{description}</p>}</div>}{action}</div>{children}</section>;
}

function EmptyRow({ columns, text }: { columns: number; text: string }) {
  return <tr><td className="dashboard-empty-cell" colSpan={columns}>{text}</td></tr>;
}

function auditActivityCategory(event: string): DashboardActivityCategory {
  const value = event.toLowerCase();
  if (value.includes("reversal")) return "Reversals";
  if (value.includes("requisition") || value.includes("request")) return "Requisitions";
  if (value.includes("return")) return "Returns";
  if (value.includes("survey") || value.includes("dispos")) return "Board of Survey";
  if (value.includes("cost") || value.includes("expenditure") || value.includes("petty cash")) return "Financial";
  if (value.includes("reorder") || value.includes("purchase")) return "Procurement";
  return "Inventory";
}

function buildMonthlyCounts(records: { date: string }[], label: string) {
  const now = new Date();
  const buckets = Array.from({ length: 6 }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - 5 + index, 1);
    return { key: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`, label: date.toLocaleDateString("en-GB", { month: "short" }), [label]: 0 } as { key: string; label: string; [key: string]: string | number };
  });
  for (const record of records) {
    const date = new Date(record.date);
    if (!Number.isFinite(date.getTime())) continue;
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    const bucket = buckets.find((entry) => entry.key === key);
    if (bucket) bucket[label] = Number(bucket[label]) + 1;
  }
  return buckets.map(({ label: month, [label]: count }) => ({ label: month, [label]: Number(count) }));
}

function buildRequestAndReturnCounts(requests: { createdAt: string }[], returns: { submittedAt: string }[]) {
  const requestCounts = buildMonthlyCounts(requests.map(({ createdAt }) => ({ date: createdAt })), "Requests");
  const returnCounts = buildMonthlyCounts(returns.map(({ submittedAt }) => ({ date: submittedAt })), "Department returns");
  return requestCounts.map((row, index) => ({ ...row, "Department returns": Number(returnCounts[index]?.["Department returns"] ?? 0) }));
}

function buildReceiptAndReturnCounts(receipts: { receivedAt: string }[], returns: { submittedAt: string }[], issues: { createdAt: string }[]) {
  const receiptCounts = buildMonthlyCounts(receipts.map(({ receivedAt }) => ({ date: receivedAt })), "Receipts");
  const returnCounts = buildMonthlyCounts(returns.map(({ submittedAt }) => ({ date: submittedAt })), "Department returns");
  const issueCounts = buildMonthlyCounts(issues.map(({ createdAt }) => ({ date: createdAt })), "Issue queue");
  return receiptCounts.map((row, index) => ({ ...row, "Department returns": Number(returnCounts[index]?.["Department returns"] ?? 0), "Issue queue": Number(issueCounts[index]?.["Issue queue"] ?? 0) }));
}

export default function DashboardPage() {
  const { user } = useAuth();
  const userId = user?.id;
  const [stock, setStock] = useState<DashboardSnapshot | null>(null);
  const [reports, setReports] = useState<ReportsSnapshot | null>(null);
  const [analytics, setAnalytics] = useState<DashboardAnalyticsSnapshot | null>(null);
  const [operationalAnalytics, setOperationalAnalytics] = useState<OperationalDashboardAnalyticsSnapshot | null>(null);
  const [activityFeed, setActivityFeed] = useState<Awaited<ReturnType<typeof inventoryService.getDashboardActivity>> | null>(null);
  const [receipts, setReceipts] = useState<ReceiptListRecord[]>([]);
  const [departmentReturns, setDepartmentReturns] = useState<Awaited<ReturnType<typeof inventoryService.getDepartmentReturns>>>([]);
  const [requests, setRequests] = useState<RequisitionView[]>([]);
  const [issues, setIssues] = useState<RequisitionView[]>([]);
  const [reorders, setReorders] = useState<ReorderView[]>([]);
  const [reversals, setReversals] = useState<ReversalView[]>([]);
  const [myRequests, setMyRequests] = useState<RequisitionView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [stockSearch, setStockSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [dashboardPreferences, setDashboardPreferences] = useState(() => userId ? getUserSettings(userId).dashboard : defaultUserSettings.dashboard);

  useEffect(() => {
    if (!userId) return;
    const onSettingsUpdate = (event: Event) => {
      if (isSettingsEvent(event) && event.detail.userId === userId) setDashboardPreferences(event.detail.settings.dashboard);
    };
    window.addEventListener("hims:user-settings-updated", onSettingsUpdate);
    return () => window.removeEventListener("hims:user-settings-updated", onSettingsUpdate);
  }, [userId]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    const load = async () => {
      try {
        const snapshot = await inventoryService.getDashboardSnapshot();
        if (active) setStock(snapshot);
        const safe = <T,>(promise: Promise<T>, update: (value: T) => void) => promise.then((value) => { if (active) update(value); }).catch(() => undefined);
        switch (user.role) {
          case "director-finance":
            await Promise.all([
              safe(inventoryService.getDashboardAnalyticsSnapshot(), setAnalytics),
              safe(inventoryService.getReceipts(), setReceipts),
              safe(inventoryService.getDashboardActivity({ pageSize: 5 }), setActivityFeed),
            ]);
            break;
          case "internal-audit":
            await Promise.all([safe(inventoryService.getReportsSnapshot(), setReports), safe(inventoryService.getOperationalDashboardAnalyticsSnapshot(), setOperationalAnalytics)]);
            break;
          case "head-of-stores":
            await Promise.all([
              safe(inventoryService.getOperationalDashboardAnalyticsSnapshot(), setOperationalAnalytics),
              safe(inventoryService.getReceipts(), setReceipts),
              safe(inventoryService.getApprovalQueue(), setRequests),
              safe(inventoryService.getDepartmentReturns(), setDepartmentReturns),
              safe(inventoryService.getIssueQueue(), setIssues),
              safe(inventoryService.getReorders(), setReorders),
              safe(inventoryService.getReversalProposals(), setReversals),
              safe(inventoryService.getDashboardActivity({ pageSize: 5 }), setActivityFeed),
            ]);
            break;
          case "storekeeper":
            await Promise.all([safe(inventoryService.getReceipts(), setReceipts), safe(inventoryService.getIssueQueue(), setIssues), safe(inventoryService.getReorders(), setReorders), safe(inventoryService.getDepartmentReturns(), setDepartmentReturns)]);
            break;
          case "department-user":
            await Promise.all([
              safe(inventoryService.getMyRequisitions(user.id), setMyRequests),
              safe(inventoryService.getDepartmentReturns(), setDepartmentReturns),
            ]);
            break;
        }
      } catch { if (active) setError(true); }
      finally { if (active) setLoading(false); }
    };
    void load();
    return () => { active = false; };
  }, [user]);

  const items = stock?.items ?? [];
  const lowStockItems = items.filter((item) => ["Critical Low", "Low Stock"].includes(getStockStatus(item)));
  const outOfStockItems = items.filter((item) => item.quantity === 0);
  const inventoryValue = (stock?.items ?? []).reduce((sum, item) => sum + item.stockValue, 0);
  const dateFilteredRequests = myRequests.filter((request) => {
    const date = request.createdAt.slice(0, 10);
    return (!dateFrom || date >= dateFrom) && (!dateTo || date <= dateTo);
  });
  const dateFilteredReturns = departmentReturns.filter((record) => {
    const date = record.submittedAt.slice(0, 10);
    return (!dateFrom || date >= dateFrom) && (!dateTo || date <= dateTo);
  });
  const pendingMyRequests = dateFilteredRequests.filter((request) => request.status === "submitted");
  const approvedMyRequests = dateFilteredRequests.filter((request) => request.status === "approved" || request.status === "partly-issued" || request.status === "issued");
  const searchedItems = items.filter((item) => `${item.sku} ${item.name} ${item.category} ${getStockStatus(item)}`.toLowerCase().includes(stockSearch.trim().toLowerCase())).slice(0, dashboardPreferences.rowsPerPage);
  const configuredInventoryColumns = dashboardPreferences.inventoryColumns.length ? dashboardPreferences.inventoryColumns : defaultUserSettings.dashboard.inventoryColumns;
  const allowedInventoryColumns = configuredInventoryColumns.filter((column) => column !== "status" && column !== "action");
  const visibleInventoryColumns = allowedInventoryColumns.length ? allowedInventoryColumns : ["code", "item", "category", "quantity"] as DashboardInventoryColumn[];
  const hasInventoryColumn = (column: DashboardInventoryColumn) => visibleInventoryColumns.includes(column);
  const today = new Date().toLocaleDateString("en-CA");
  const todaysTransactions = (stock?.transactions ?? []).filter((transaction) => new Date(transaction.occurredAt).toLocaleDateString("en-CA") === today);
  const exportStock = () => {
    if (!stock) return;
    const csvFile = buildRoleSafeCsv(items.map((item) => ({ code: item.sku, item: item.name, category: item.category, quantity: item.quantity, unit: item.unit, unit_value: item.unitValue, stock_value: item.stockValue })), role, "hims-stock-overview");
    const url = URL.createObjectURL(new Blob([csvFile.csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a"); link.href = url; link.download = csvFile.fileName; link.click(); URL.revokeObjectURL(url);
  };

  const role = user?.role ?? "department-user";
  const inDateRange = (value: string) => {
    const date = value.slice(0, 10);
    return (!dateFrom || date >= dateFrom) && (!dateTo || date <= dateTo);
  };
  const dateFilteredReceipts = receipts.filter((receipt) => inDateRange(receipt.receivedAt));
  const dateFilteredIssues = issues.filter((request) => inDateRange(request.createdAt));
  const dateFilteredReorders = reorders.filter((record) => inDateRange(record.requestedAt));
  const dateFilteredTransactions = (stock?.transactions ?? []).filter((transaction) => inDateRange(transaction.occurredAt));
  const dateFilteredReportTransactions = (reports?.transactions ?? []).filter((transaction) => inDateRange(transaction.occurredAt));
  const dateFilteredActivities = (reports?.activities ?? []).filter((activity) => inDateRange(activity.occurredAt));

  return <div className={`dashboard-page dashboard-reference-layout role-dashboard${role === "director-finance" ? " finance-director-dashboard" : ""}`}>
    <div className="page-heading dashboard-reference-heading"><div><p className="eyebrow-label">University Stores</p><h1>{roleTitle[role]}</h1><p className="dashboard-welcome-copy">Welcome back{user?.name ? `, ${user.name.split(/\s+/)[0]}` : ""}. Your role-specific overview is ready.</p>{role === "director-finance" && <p>Read-only expenditure and stock analytics. Use the period filters to scope totals and charts.</p>}{(role === "internal-audit" || role === "head-of-stores") && <p>Read-only stock activity analytics. Use the period filters to scope quantities and charts.</p>}</div><div className="dashboard-header-actions"><button className="button button-secondary dashboard-export" type="button" onClick={exportStock} disabled={!stock}><ArrowDownToLine size={15} /> Export stock CSV</button><nav className="dashboard-quick-actions" aria-label="Quick actions">{roleActions[role].map(({ label, href, icon: Icon }) => <Link className="dashboard-quick-action" href={href} key={href}><Icon size={15} /><span>{label}</span><ArrowUpRight size={13} /></Link>)}</nav></div></div>
    <section className="surface finance-period-panel" aria-label="Dashboard date filters"><div className="finance-period-heading"><div><h2>Filter dashboard by date</h2><p>From and to dates apply to dated counts, charts and activity lists.</p></div><button className="button button-secondary" type="button" onClick={() => { setDateFrom(""); setDateTo(""); }}>Clear dates</button></div><div className="finance-period-controls"><label>From<input type="date" value={dateFrom} max={dateTo || undefined} onChange={(event) => setDateFrom(event.target.value)} /></label><label>To<input type="date" value={dateTo} min={dateFrom || undefined} onChange={(event) => setDateTo(event.target.value)} /></label></div></section>
    {error && <section className="surface state-message error-state"><AlertTriangle size={18} />Some dashboard data could not be loaded.</section>}
    {loading ? <section className="surface state-message" role="status">Loading dashboard...</section> : <>
      {role === "director-finance" && <>
        {analytics ? <DirectorDashboardAnalytics reports={analytics} /> : <section className="surface state-message">Finance analytics could not be loaded.</section>}
        <div className="dashboard-role-grid finance-director-panels"><TableSection title="Recent receipts" description="Most recently recorded supplier receipts." className="finance-receipts-card" icon={Truck}><FinanceReceiptsTable receipts={dateFilteredReceipts} /></TableSection><TableSection title="Current inventory value" description="Current stock valuation across all catalog items." className="finance-inventory-card"><div className="finance-inventory-value"><span className="finance-inventory-value-icon"><Wallet size={22} aria-hidden="true" /></span><strong>{formatCurrency(inventoryValue)}</strong><small>Across {items.length} catalog items</small></div></TableSection></div>
      </>}

      {role === "internal-audit" && <>
        <div className="stat-grid dashboard-role-stats">
          <SummaryCard label="Total Transactions" value={dateFilteredReportTransactions.length} href="/dashboard#stock-movements" icon={PackageCheck} />
          <SummaryCard label="Reversals" value={dateFilteredReportTransactions.filter((transaction) => transaction.type === "reversal").length} href="/dashboard#stock-movements" icon={RotateCcw} tone="amber" />
          <SummaryCard label="Unserviceable Items" value={(reports?.surveys ?? []).filter((survey) => survey.status !== "disposed").length} href="/dashboard/board-of-survey?status=unserviceable" icon={Boxes} tone="blue" />
          <SummaryCard label="Activity Events" value={dateFilteredActivities.length} href="/dashboard#activity-log" icon={FileBarChart} tone="green" />
        </div>
        {operationalAnalytics ? <DirectorDashboardAnalytics reports={operationalAnalytics} mode="operations" /> : <section className="surface state-message">Audit analytics could not be loaded.</section>}
        <div className="dashboard-role-grid">
          <TableSection title="Approval history" description=""><div className="table-scroll"><table className="data-table"><thead><tr><th>Reference</th><th>Department</th><th>Decision</th><th>Reviewed</th></tr></thead><tbody>{(reports?.requisitions ?? []).filter((request) => request.reviewedAt && inDateRange(request.reviewedAt)).slice(0, 8).map((request) => <tr key={request.id}><td>{request.reference}</td><td>{request.department}</td><td>{request.status}</td><td>{request.reviewedAt ? formatUserDate(request.reviewedAt) : "—"}</td></tr>)}{!(reports?.requisitions ?? []).some((request) => request.reviewedAt && inDateRange(request.reviewedAt)) && <EmptyRow columns={4} text="No requisition decisions in this date range." />}</tbody></table></div></TableSection>
          <TableSection title="Stock movements" description="" id="stock-movements"><TransactionsTable transactions={dateFilteredReportTransactions.slice(0, 10)} /></TableSection>
        </div>
      </>}

      {role === "head-of-stores" && <>
        <div className="head-of-stores-dashboard">
        <div className="stat-grid dashboard-role-stats head-of-stores-summary">
          <SummaryCard label="Reorder" value={dateFilteredReorders.length} href="/dashboard/reorders" icon={Clock3} />
          <SummaryCard label="Low Stock" value={lowStockItems.length} href="/dashboard/inventory?status=low" icon={AlertTriangle} tone="amber" />
          <SummaryCard label="Out of Stock" value={outOfStockItems.length} href="/dashboard/inventory?status=Out%20of%20Stock" icon={PackageCheck} tone="blue" />
          <SummaryCard label="Approvals" value={requests.filter((request) => inDateRange(request.createdAt)).length} href="/dashboard/approvals" icon={ClipboardCheck} tone="green" />
          <SummaryCard label="Department Returns" value={dateFilteredReturns.filter((record) => record.lines.some((line) => line.status !== "submitted")).length} href="/dashboard/returns" icon={RotateCcw} tone="violet" />
        </div>
        {operationalAnalytics ? <DirectorDashboardAnalytics reports={operationalAnalytics} mode="operations" /> : <section className="surface state-message">Stores analytics could not be loaded.</section>}
        <div className="dashboard-role-grid">
          <TableSection title="Recent receipts" icon={Truck}><ReceiptsTable receipts={dateFilteredReceipts} /></TableSection>
          <TableSection title="Recent issues" icon={PackageCheck}><TransactionsTable transactions={dateFilteredTransactions.filter((transaction) => transaction.type === "issue").slice(0, 8)} items={items} highlightDashboard /></TableSection>
          <TableSection title="Lead-time delays" description="" icon={Clock3}><div className="table-scroll"><table className="data-table"><thead><tr><th>Item</th><th>Reference</th><th>Quantity</th><th>Expected</th></tr></thead><tbody>{dateFilteredReorders.filter((record) => record.overdue).map((record) => <tr key={record.id}><td>{record.itemName}</td><td>{record.reference}</td><td>{record.quantity} {record.unit}</td><td><span className="stores-delay-cell">{record.expectedDeliveryAt ? formatUserDate(record.expectedDeliveryAt) : "Not set"}<StatusBadge tone="danger">Delayed</StatusBadge></span></td></tr>)}{!dateFilteredReorders.some((record) => record.overdue) && <EmptyRow columns={4} text="No overdue deliveries." />}</tbody></table></div></TableSection>
          <TableSection title="Reversals awaiting approval" icon={ClipboardList}><div className="table-scroll"><table className="data-table"><thead><tr><th>Transaction</th><th>Item</th><th>Quantity</th><th>Reason</th></tr></thead><tbody>{reversals.map((proposal) => <tr key={proposal.id}><td>{proposal.transactionReference}</td><td>{proposal.itemName}</td><td>{proposal.quantity}</td><td>{proposal.reason}</td></tr>)}{!reversals.length && <EmptyRow columns={4} text="No reversal proposals waiting." />}</tbody></table></div><Link className="text-link dashboard-section-link" href="/dashboard/approvals">Review approvals <ArrowRight size={15} aria-hidden="true" /></Link></TableSection>
        </div>
        </div>
      </>}

      {role === "storekeeper" && <>
        <div className="stat-grid dashboard-role-stats">
          <SummaryCard label="Reorder" value={dateFilteredReorders.length} href="/dashboard/reorders" icon={Clock3} />
          <SummaryCard label="Low Stock" value={lowStockItems.length} href="/dashboard/inventory?status=low" icon={AlertTriangle} tone="amber" />
          <SummaryCard label="Out of Stock" value={outOfStockItems.length} href="/dashboard/inventory?status=Out%20of%20Stock" icon={PackageCheck} tone="blue" />
          <SummaryCard label="Awaiting Issue" value={dateFilteredIssues.length} href="/dashboard/issues" icon={ClipboardCheck} tone="green" />
        </div>
        <DashboardAnalyticsCharts trendTitle="Receipts, returns and issue queue" trendDescription="Receipts, returns and issue queue requests by month for the last six months" trendData={buildReceiptAndReturnCounts(dateFilteredReceipts, dateFilteredReturns, dateFilteredIssues)} seriesNames={{ Receipts: "Receipts", "Department returns": "Department returns", "Issue queue": "Issue queue" }} distributionTitle="Stock and reorder status" distributionDescription="Low stock, reorder records and out of stock items" distributionData={[{ name: "Low Stock", value: lowStockItems.length }, { name: "Reorder", value: dateFilteredReorders.length }, { name: "Out of Stock", value: outOfStockItems.length }]} showZeroDistribution />
        <div className="dashboard-role-grid">
          <TableSection title="Expected deliveries"><div className="table-scroll"><table className="data-table"><thead><tr><th>Item</th><th>Reference</th><th>Quantity</th><th>Expected</th><th>Status</th></tr></thead><tbody>{dateFilteredReorders.filter((record) => !record.deliveredAt).slice(0, 10).map((record) => <tr key={record.id}><td>{record.itemName}</td><td>{record.reference}</td><td>{record.quantity} {record.unit}</td><td>{record.expectedDeliveryAt ? formatUserDate(record.expectedDeliveryAt) : "Not set"}</td><td><StatusBadge tone={record.overdue ? "danger" : "info"}>{record.overdue ? "Delayed" : "On time"}</StatusBadge></td></tr>)}{!dateFilteredReorders.some((record) => !record.deliveredAt) && <EmptyRow columns={5} text="No expected deliveries." />}</tbody></table></div></TableSection>
          <TableSection title="Today's movements"><TransactionsTable transactions={todaysTransactions.filter((transaction) => inDateRange(transaction.occurredAt))} /></TableSection>
        </div>
      </>}

      {role === "department-user" && <>
        <div className="stat-grid dashboard-role-stats">
          <SummaryCard label="My Requests" value={dateFilteredRequests.length} href="/dashboard/requisitions" icon={FileBarChart} tone="blue" />
          <SummaryCard label="Pending" value={pendingMyRequests.length} href="/dashboard/requisitions?status=submitted" icon={ClipboardCheck} tone="amber" />
          <SummaryCard label="Approved" value={approvedMyRequests.length} href="/dashboard/requisitions?status=approved" icon={PackageCheck} tone="green" />
          <SummaryCard label="Department Returns" value={dateFilteredReturns.length} href="/dashboard/returns" icon={RotateCcw} tone="violet" />
        </div>
        <DashboardAnalyticsCharts trendTitle="Requests and department returns" trendDescription="Requests and returns by month for the last six months" trendData={buildRequestAndReturnCounts(dateFilteredRequests, dateFilteredReturns)} seriesNames={{ Requests: "Requests", "Department returns": "Department returns" }} distributionTitle="Request status" distributionDescription="Your requisitions grouped by their current status" distributionData={Object.entries(dateFilteredRequests.reduce<Record<string, number>>((counts, request) => { counts[request.status] = (counts[request.status] ?? 0) + 1; return counts; }, {})).map(([name, value]) => ({ name, value }))} />
        <div className="dashboard-role-grid">
          <TableSection title="Rejected requests" description=""><div className="table-scroll"><table className="data-table"><thead><tr><th>Reference</th><th>Purpose</th><th>Date</th><th>Reason</th><th>History</th></tr></thead><tbody>{dateFilteredRequests.filter((request) => request.status === "rejected").map((request) => <tr key={request.id}><td>{request.reference}</td><td>{request.lines.map((line) => line.itemName + ": " + (line.purpose ?? "Purpose not recorded")).join(" · ")}</td><td>{formatUserDate(request.reviewedAt ?? request.createdAt)}</td><td>{request.rejectionReason ?? "No reason provided"}</td><td><Link href={`/dashboard/requisitions/${request.id}`}>Open history</Link></td></tr>)}{!dateFilteredRequests.some((request) => request.status === "rejected") && <EmptyRow columns={5} text="No rejected requests." />}</tbody></table></div></TableSection>
          <TableSection title="Request history"><div className="table-scroll"><table className="data-table"><thead><tr><th>Reference</th><th>Purpose</th><th>Created</th><th>Status</th><th>Details</th></tr></thead><tbody>{dateFilteredRequests.slice(0, 12).map((request) => <tr key={request.id}><td>{request.reference}</td><td>{request.lines.map((line) => line.itemName + ": " + (line.purpose ?? "Purpose not recorded")).join(" · ")}</td><td>{formatUserDate(request.createdAt)}</td><td>{request.status}</td><td><Link href={`/dashboard/requisitions/${request.id}`}>View</Link></td></tr>)}{!dateFilteredRequests.length && <EmptyRow columns={5} text="No requests match this date range." />}</tbody></table></div></TableSection>
        </div>
      </>}

      <TableSection title={role === "department-user" ? "Available stock" : "Inventory status overview"} description="Search current item records and open the inventory list for more." className={`dashboard-stock-overview${role === "head-of-stores" ? " head-of-stores-inventory" : ""}`} icon={role === "head-of-stores" ? Boxes : undefined}>
        <div className="dashboard-table-tools"><label className="dashboard-table-search"><Search size={16} /><input value={stockSearch} onChange={(event) => setStockSearch(event.target.value)} placeholder="Search code, item, category or status" aria-label="Search inventory" /></label><Link className="dashboard-view-all" href="/dashboard/inventory">View all inventory <ArrowUpRight size={14} /></Link></div>
        <div className="table-scroll"><table className="data-table"><thead><tr>{hasInventoryColumn("code") && <th>Code</th>}{hasInventoryColumn("item") && <th>Item</th>}{hasInventoryColumn("category") && <th>Category</th>}{hasInventoryColumn("quantity") && <th>On hand</th>}{hasInventoryColumn("status") && <th>Stock status</th>}{hasInventoryColumn("action") && <th>Action</th>}</tr></thead><tbody>{searchedItems.map((item) => <tr key={item.id}>{hasInventoryColumn("code") && <td>{item.sku}</td>}{hasInventoryColumn("item") && <td><Link href={`/dashboard/inventory/${item.id}`}>{item.name}</Link></td>}{hasInventoryColumn("category") && <td>{item.category}</td>}{hasInventoryColumn("quantity") && <td>{item.quantity} {item.unit}</td>}{hasInventoryColumn("status") && <td><StockStatusBadges item={item} /></td>}{hasInventoryColumn("action") && <td><Link href={`/dashboard/inventory/${item.id}`}>View item</Link></td>}</tr>)}{!searchedItems.length && <EmptyRow columns={visibleInventoryColumns.length} text={stockSearch ? "No items match your search." : "No inventory items."} />}</tbody></table></div>
      </TableSection>
      {role === "director-finance" && <DashboardRecentActivity activities={activityFeed?.activities ?? []} href="/dashboard/activity" />}
      {role === "internal-audit" && <DashboardActivityPanel id="activity-log" title="Activity Log" description="Recent audit and inventory activity available to your role." activities={dateFilteredActivities.slice(0, 12).map((activity) => ({ id: activity.id, occurredAt: activity.occurredAt, description: `${activity.event} · ${activity.itemCode} · ${activity.itemName}${activity.quantity ? ` (${activity.quantity})` : ""}`, actor: activity.officer, category: auditActivityCategory(activity.event), reference: activity.reference, status: activity.status }))} />}
      {role === "head-of-stores" && <DashboardRecentActivity activities={activityFeed?.activities ?? []} href="/dashboard/activity" />}
    </>}
  </div>;
}

function TransactionsTable({ transactions, finance = false, items = [], highlightDashboard = false }: { transactions: ReportsSnapshot["transactions"] | DashboardSnapshot["transactions"]; finance?: boolean; items?: DashboardSnapshot["items"]; highlightDashboard?: boolean }) {
  return <div className="table-scroll"><table className="data-table"><thead><tr><th>Date</th><th>Type</th><th>Reference</th><th>Item</th><th>Quantity</th>{finance && <th>Amount</th>}</tr></thead><tbody>{transactions.map((transaction) => <tr key={transaction.id}><td>{formatUserDate(transaction.occurredAt)}</td><td>{highlightDashboard ? <span className="stores-transaction-type">{transaction.type}</span> : transaction.type}</td><td>{highlightDashboard ? <strong>{transaction.reference}</strong> : transaction.reference}</td><td>{"itemName" in transaction ? `${transaction.itemCode} · ${transaction.itemName}` : items.find((item) => item.id === transaction.itemId)?.name ?? transaction.itemId}</td><td>{transaction.quantity}</td>{finance && <td>{formatCurrency(transaction.quantity * transaction.unitValue)}</td>}</tr>)}{!transactions.length && <EmptyRow columns={finance ? 6 : 5} text="No transactions recorded." />}</tbody></table></div>;
}

function ReceiptsTable({ receipts }: { receipts: ReportsSnapshot["receipts"] | ReceiptListRecord[] }) {
  return <div className="table-scroll"><table className="data-table"><thead><tr><th>Date</th><th>Receipt</th><th>Supplier</th><th>Quantity</th></tr></thead><tbody>{receipts.slice(0, 8).map((receipt) => <tr key={receipt.id}><td>{formatUserDate(receipt.receivedAt)}</td><td><Link href={`/dashboard/receipts/${receipt.id}`}>{receipt.reference}</Link></td><td>{receipt.supplier}</td><td>{receipt.totalQuantity}</td></tr>)}{!receipts.length && <EmptyRow columns={4} text="No receipts recorded." />}</tbody></table></div>;
}

function FinanceReceiptsTable({ receipts }: { receipts: ReceiptListRecord[] }) {
  return <div className="table-scroll"><table className="data-table"><thead><tr><th>Date</th><th>Receipt</th><th>Supplier</th><th>Quantity</th><th>Amount</th></tr></thead><tbody>{receipts.slice(0, 8).map((receipt) => <tr key={receipt.id}><td>{formatUserDate(receipt.receivedAt)}</td><td><Link href={`/dashboard/receipts/${receipt.id}`}>{receipt.reference}</Link></td><td>{receipt.supplier}</td><td>{receipt.totalQuantity}</td><td>{formatCurrency(receipt.totalValue)}</td></tr>)}{!receipts.length && <EmptyRow columns={5} text="No receipts recorded." />}</tbody></table></div>;
}
