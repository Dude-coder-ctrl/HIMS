"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowDownToLine, Boxes, ClipboardCheck, FileBarChart, PackageCheck, RotateCcw, Wallet } from "lucide-react";
import { useAuth } from "../../components/AuthProvider";
import { StatusBadge } from "../../src/components/ui/StatusBadge";
import { StockStatusBadges } from "../../src/components/ui/StockStatusBadge";
import { getStockStatus } from "../../src/lib/inventory-rules";
import { inventoryService, type DashboardSnapshot, type ReportsSnapshot, type ReceiptListRecord, type ReorderView, type RequisitionView } from "../../src/lib/inventory-service";
import { formatCurrency } from "../../src/lib/money";
import { buildRoleSafeCsv } from "../../src/lib/csv-export";
import type { PurchaseRequest, UserRole } from "../../src/types/domain";

type BudgetRow = { department: string; fiscalYear: number; allocated: number; spent: number; remaining: number; utilization: number };
type PurchaseRequestView = Omit<PurchaseRequest, "lines"> & { lines: (PurchaseRequest["lines"][number] & { itemName: string; unit: string })[]; totalEstimate?: number };
type ReversalView = Awaited<ReturnType<typeof inventoryService.getReversalProposals>>[number];

const roleTitle: Record<UserRole, string> = {
  "director-finance": "Finance Director dashboard",
  "internal-audit": "Auditor dashboard",
  "head-of-stores": "Head of Stores dashboard",
  storekeeper: "Storekeeper dashboard",
  "department-user": "Requesting Unit dashboard",
};

function SummaryCard({ label, value, href, icon: Icon, tone = "violet" }: { label: string; value: string | number; href: string; icon: typeof Boxes; tone?: string }) {
  return <Link className="stat-card dashboard-summary-card" href={href}><span className={`stat-icon ${tone}`}><Icon size={18} /></span><span className="stat-label">{label}</span><strong>{value}</strong><small>Open matching list</small></Link>;
}

function TableSection({ title, description, id, children }: { title: string; description?: string; id?: string; children: React.ReactNode }) {
  return <section className="surface dashboard-role-section" id={id}><div className="surface-heading"><div><h2>{title}</h2>{description && <p>{description}</p>}</div></div>{children}</section>;
}

function EmptyRow({ columns, text }: { columns: number; text: string }) {
  return <tr><td className="dashboard-empty-cell" colSpan={columns}>{text}</td></tr>;
}

export default function DashboardPage() {
  const { user } = useAuth();
  const [stock, setStock] = useState<DashboardSnapshot | null>(null);
  const [reports, setReports] = useState<ReportsSnapshot | null>(null);
  const [receipts, setReceipts] = useState<ReceiptListRecord[]>([]);
  const [budgets, setBudgets] = useState<BudgetRow[]>([]);
  const [requests, setRequests] = useState<RequisitionView[]>([]);
  const [issues, setIssues] = useState<RequisitionView[]>([]);
  const [reorders, setReorders] = useState<ReorderView[]>([]);
  const [reversals, setReversals] = useState<ReversalView[]>([]);
  const [purchaseRequests, setPurchaseRequests] = useState<PurchaseRequestView[]>([]);
  const [myRequests, setMyRequests] = useState<RequisitionView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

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
              safe(inventoryService.getReportsSnapshot(), setReports),
              safe(inventoryService.getBudgetOverview(), setBudgets),
              safe(inventoryService.getPurchaseRequests(), setPurchaseRequests),
            ]);
            break;
          case "internal-audit":
            await safe(inventoryService.getReportsSnapshot(), setReports);
            break;
          case "head-of-stores":
            await Promise.all([
              safe(inventoryService.getReceipts(), setReceipts),
              safe(inventoryService.getApprovalQueue(), setRequests),
              safe(inventoryService.getReorders(), setReorders),
              safe(inventoryService.getReversalProposals(), setReversals),
            ]);
            break;
          case "storekeeper":
            await Promise.all([safe(inventoryService.getIssueQueue(), setIssues), safe(inventoryService.getReorders(), setReorders)]);
            break;
          case "department-user":
            await safe(inventoryService.getMyRequisitions(user.id), setMyRequests);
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
  const totalExpenditure = (reports?.receipts ?? []).reduce((sum, receipt) => sum + (receipt.purchaseType === "petty-cash" && receipt.pettyCashAmount !== undefined ? receipt.pettyCashAmount : receipt.totalValue), 0);
  const inventoryValue = (reports?.items ?? []).reduce((sum, item) => sum + item.stockValue, 0);
  const budgetBalance = budgets.reduce((sum, budget) => sum + budget.remaining, 0);
  const pendingPurchaseApprovals = purchaseRequests.filter((request) => request.status === "submitted");
  const pendingMyRequests = myRequests.filter((request) => request.status === "submitted");
  const approvedMyRequests = myRequests.filter((request) => request.status === "approved" || request.status === "partly-issued" || request.status === "issued");
  const availableItems = items.filter((item) => item.quantity > 0).length;
  const today = new Date().toLocaleDateString("en-CA");
  const todaysTransactions = (stock?.transactions ?? []).filter((transaction) => new Date(transaction.occurredAt).toLocaleDateString("en-CA") === today);
  const transactionsByDepartment = useMemo(() => {
    const groups = new Map<string, { quantity: number; value: number; count: number }>();
    for (const transaction of reports?.transactions ?? []) {
      if (transaction.type !== "issue") continue;
      const department = transaction.departmentName || "Unassigned";
      const row = groups.get(department) ?? { quantity: 0, value: 0, count: 0 };
      row.quantity += transaction.quantity; row.value += transaction.quantity * transaction.unitValue; row.count += 1;
      groups.set(department, row);
    }
    return [...groups.entries()].sort((a, b) => b[1].value - a[1].value);
  }, [reports]);

  const exportStock = () => {
    if (!stock) return;
    const csvFile = buildRoleSafeCsv(items.map((item) => ({ code: item.sku, item: item.name, category: item.category, quantity: item.quantity, unit: item.unit, unit_value: item.unitValue, stock_value: item.stockValue })), role, "hims-stock-overview");
    const url = URL.createObjectURL(new Blob([csvFile.csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a"); link.href = url; link.download = csvFile.fileName; link.click(); URL.revokeObjectURL(url);
  };

  const role = user?.role ?? "department-user";

  return <div className="dashboard-page dashboard-reference-layout role-dashboard">
    <div className="page-heading dashboard-reference-heading"><div><p className="eyebrow-label">University Stores</p><h1>{roleTitle[role]}</h1></div><button className="button button-secondary dashboard-export" type="button" onClick={exportStock} disabled={!stock}><ArrowDownToLine size={15} /> Export stock CSV</button></div>
    {error && <section className="surface state-message error-state"><AlertTriangle size={18} />Some dashboard data could not be loaded.</section>}
    {loading ? <section className="surface state-message" role="status">Loading dashboard...</section> : <>
      {role === "director-finance" && <>
        <div className="stat-grid dashboard-role-stats">
          <SummaryCard label="Total Expenditure" value={formatCurrency(totalExpenditure)} href="/dashboard/reports#expenditure" icon={Wallet} tone="blue" />
          <SummaryCard label="Budget Balance" value={formatCurrency(budgetBalance)} href="/dashboard/finance#budget-overview" icon={Wallet} tone="green" />
          <SummaryCard label="Pending Approvals" value={pendingPurchaseApprovals.length} href="/dashboard/purchase-requests?status=submitted" icon={ClipboardCheck} tone="amber" />
          <SummaryCard label="Inventory Value" value={formatCurrency(inventoryValue)} href="/dashboard/inventory?sort=value" icon={Boxes} />
        </div>
        <div className="dashboard-role-grid">
          <TableSection title="Departmental spending" description="Posted issue value by department."><div className="table-scroll"><table className="data-table"><thead><tr><th>Department</th><th>Transactions</th><th>Quantity</th><th>Expenditure</th></tr></thead><tbody>{transactionsByDepartment.length ? transactionsByDepartment.map(([department, row]) => <tr key={department}><td>{department}</td><td>{row.count}</td><td>{row.quantity}</td><td>{formatCurrency(row.value)}</td></tr>) : <EmptyRow columns={4} text="No departmental spending recorded." />}</tbody></table></div></TableSection>
          <TableSection title="Procurement costs" description="Supplier receipts posted in the system."><div className="table-scroll"><table className="data-table"><thead><tr><th>Receipt</th><th>Supplier</th><th>Quantity</th><th>Cost</th></tr></thead><tbody>{(reports?.receipts ?? []).slice(0, 6).map((receipt) => <tr key={receipt.id}><td><Link href={`/dashboard/receipts/${receipt.id}`}>{receipt.reference}</Link></td><td>{receipt.supplier}</td><td>{receipt.totalQuantity}</td><td>{formatCurrency(receipt.purchaseType === "petty-cash" && receipt.pettyCashAmount !== undefined ? receipt.pettyCashAmount : receipt.totalValue)}</td></tr>)}{!reports?.receipts.length && <EmptyRow columns={4} text="No procurement costs recorded." />}</tbody></table></div></TableSection>
          <TableSection title="Receipts awaiting costing" description="Received quantities with no Finance Director costing entry yet."><div className="table-scroll"><table className="data-table"><thead><tr><th>Receipt</th><th>Supplier</th><th>Items</th><th>Received</th></tr></thead><tbody>{(reports?.receipts ?? []).filter((receipt) => receipt.costingStatus === "Awaiting costing").slice(0, 7).map((receipt) => <tr key={receipt.id}><td><Link href={`/dashboard/receipts/${receipt.id}`}>{receipt.reference}</Link></td><td>{receipt.supplier}</td><td>{receipt.lineCount}</td><td>{receipt.totalQuantity}</td></tr>)}{!(reports?.receipts ?? []).some((receipt) => receipt.costingStatus === "Awaiting costing") && <EmptyRow columns={4} text="All received goods have costs recorded." />}</tbody></table></div></TableSection>
          <TableSection title="Recent transactions" description="Latest posted stock movements."><TransactionsTable transactions={(reports?.transactions ?? []).slice(0, 8)} finance /></TableSection>
        </div>
      </>}

      {role === "internal-audit" && <>
        <div className="stat-grid dashboard-role-stats">
          <SummaryCard label="Total Transactions" value={reports?.transactions.length ?? 0} href="/dashboard/audit?filter=transactions#stock-movements" icon={PackageCheck} />
          <SummaryCard label="Reversals" value={(reports?.transactions ?? []).filter((transaction) => transaction.type === "reversal").length} href="/dashboard/audit?filter=reversals#stock-movements" icon={RotateCcw} tone="amber" />
          <SummaryCard label="Unserviceable Items" value={(reports?.surveys ?? []).filter((survey) => survey.status !== "disposed").length} href="/dashboard/board-of-survey?status=unserviceable" icon={Boxes} tone="blue" />
          <SummaryCard label="Audit Reports" value={4} href="/dashboard/audit#activity-log" icon={FileBarChart} tone="green" />
        </div>
        <div className="dashboard-role-grid">
          <TableSection title="Approval history" description="Reviewed requisitions and their decisions."><div className="table-scroll"><table className="data-table"><thead><tr><th>Reference</th><th>Department</th><th>Decision</th><th>Reviewed</th></tr></thead><tbody>{(reports?.requisitions ?? []).filter((request) => request.reviewedAt).slice(0, 8).map((request) => <tr key={request.id}><td>{request.reference}</td><td>{request.department}</td><td>{request.status}</td><td>{request.reviewedAt ? new Date(request.reviewedAt).toLocaleDateString("en-GB") : "—"}</td></tr>)}{!(reports?.requisitions ?? []).some((request) => request.reviewedAt) && <EmptyRow columns={4} text="No requisition decisions recorded." />}</tbody></table></div></TableSection>
          <TableSection title="Stock movements" description="Quantity-only movement record." id="stock-movements"><TransactionsTable transactions={(reports?.transactions ?? []).slice(0, 10)} /></TableSection>
          <TableSection title="Activity log" description="Auditable record of store events." id="activity-log"><div className="table-scroll"><table className="data-table"><thead><tr><th>Date</th><th>Event</th><th>Reference</th><th>Item</th><th>Quantity</th><th>Status</th></tr></thead><tbody>{(reports?.activities ?? []).slice(0, 12).map((activity) => <tr key={activity.id}><td>{new Date(activity.occurredAt).toLocaleDateString("en-GB")}</td><td>{activity.event}</td><td>{activity.reference}</td><td>{activity.itemCode} · {activity.itemName}</td><td>{activity.quantity || "—"}</td><td>{activity.status}</td></tr>)}{!reports?.activities.length && <EmptyRow columns={6} text="No activity recorded." />}</tbody></table></div></TableSection>
        </div>
      </>}

      {role === "head-of-stores" && <>
        <div className="stat-grid dashboard-role-stats">
          <SummaryCard label="Total Items" value={items.length} href="/dashboard/inventory" icon={Boxes} />
          <SummaryCard label="Low Stock" value={lowStockItems.length} href="/dashboard/inventory?status=low" icon={AlertTriangle} tone="amber" />
          <SummaryCard label="Out of Stock" value={outOfStockItems.length} href="/dashboard/inventory?status=Out%20of%20Stock" icon={PackageCheck} tone="blue" />
          <SummaryCard label="Pending Requests" value={requests.length} href="/dashboard/approvals" icon={ClipboardCheck} tone="green" />
        </div>
        <div className="dashboard-role-grid">
          <TableSection title="Recent receipts"><ReceiptsTable receipts={receipts} /></TableSection>
          <TableSection title="Recent issues"><TransactionsTable transactions={(stock?.transactions ?? []).filter((transaction) => transaction.type === "issue").slice(0, 8)} items={items} /></TableSection>
          <TableSection title="Lead-time delays" description="Overdue deliveries needing follow-up."><div className="table-scroll"><table className="data-table"><thead><tr><th>Item</th><th>Reference</th><th>Quantity</th><th>Expected</th></tr></thead><tbody>{reorders.filter((record) => record.overdue).map((record) => <tr key={record.id}><td>{record.itemName}</td><td>{record.reference}</td><td>{record.quantity} {record.unit}</td><td>{record.expectedDeliveryAt ? new Date(record.expectedDeliveryAt).toLocaleDateString("en-GB") : "Not set"}</td></tr>)}{!reorders.some((record) => record.overdue) && <EmptyRow columns={4} text="No overdue deliveries." />}</tbody></table></div></TableSection>
          <TableSection title="Reversals awaiting approval"><div className="table-scroll"><table className="data-table"><thead><tr><th>Transaction</th><th>Item</th><th>Quantity</th><th>Reason</th></tr></thead><tbody>{reversals.map((proposal) => <tr key={proposal.id}><td>{proposal.transactionReference}</td><td>{proposal.itemName}</td><td>{proposal.quantity}</td><td>{proposal.reason}</td></tr>)}{!reversals.length && <EmptyRow columns={4} text="No reversal proposals waiting." />}</tbody></table></div><Link className="text-link dashboard-section-link" href="/dashboard/approvals">Review approvals <span>→</span></Link></TableSection>
        </div>
      </>}

      {role === "storekeeper" && <>
        <div className="stat-grid dashboard-role-stats">
          <SummaryCard label="In Stock" value={items.filter((item) => getStockStatus(item) === "In Stock").length} href="/dashboard/inventory?status=In%20Stock" icon={Boxes} />
          <SummaryCard label="Low Stock" value={lowStockItems.length} href="/dashboard/inventory?status=low" icon={AlertTriangle} tone="amber" />
          <SummaryCard label="Out of Stock" value={outOfStockItems.length} href="/dashboard/inventory?status=Out%20of%20Stock" icon={PackageCheck} tone="blue" />
          <SummaryCard label="Awaiting Issue" value={issues.length} href="/dashboard/issues" icon={ClipboardCheck} tone="green" />
        </div>
        <div className="dashboard-role-grid">
          <TableSection title="Expected deliveries"><div className="table-scroll"><table className="data-table"><thead><tr><th>Item</th><th>Reference</th><th>Quantity</th><th>Expected</th><th>Status</th></tr></thead><tbody>{reorders.filter((record) => !record.deliveredAt).slice(0, 10).map((record) => <tr key={record.id}><td>{record.itemName}</td><td>{record.reference}</td><td>{record.quantity} {record.unit}</td><td>{record.expectedDeliveryAt ? new Date(record.expectedDeliveryAt).toLocaleDateString("en-GB") : "Not set"}</td><td><StatusBadge tone={record.overdue ? "danger" : "info"}>{record.overdue ? "Delayed" : "On time"}</StatusBadge></td></tr>)}{!reorders.some((record) => !record.deliveredAt) && <EmptyRow columns={5} text="No expected deliveries." />}</tbody></table></div></TableSection>
          <TableSection title="Today's movements"><TransactionsTable transactions={todaysTransactions} /></TableSection>
        </div>
      </>}

      {role === "department-user" && <>
        <div className="stat-grid dashboard-role-stats">
          <SummaryCard label="Available Items" value={availableItems} href="/dashboard/inventory?status=available" icon={Boxes} />
          <SummaryCard label="My Requests" value={myRequests.length} href="/dashboard/requisitions" icon={FileBarChart} tone="blue" />
          <SummaryCard label="Pending" value={pendingMyRequests.length} href="/dashboard/requisitions?status=submitted" icon={ClipboardCheck} tone="amber" />
          <SummaryCard label="Approved" value={approvedMyRequests.length} href="/dashboard/requisitions?status=approved" icon={PackageCheck} tone="green" />
        </div>
        <div className="dashboard-role-grid">
          <TableSection title="Rejected requests" description="Read the decision reason and open the full request history."><div className="table-scroll"><table className="data-table"><thead><tr><th>Reference</th><th>Purpose</th><th>Date</th><th>Reason</th><th>History</th></tr></thead><tbody>{myRequests.filter((request) => request.status === "rejected").map((request) => <tr key={request.id}><td>{request.reference}</td><td>{request.purpose || "Supply request"}</td><td>{new Date(request.reviewedAt ?? request.createdAt).toLocaleDateString("en-GB")}</td><td>{request.rejectionReason ?? "No reason provided"}</td><td><Link href={`/dashboard/requisitions/${request.id}`}>Open history</Link></td></tr>)}{!myRequests.some((request) => request.status === "rejected") && <EmptyRow columns={5} text="No rejected requests." />}</tbody></table></div></TableSection>
          <TableSection title="Request history"><div className="table-scroll"><table className="data-table"><thead><tr><th>Reference</th><th>Purpose</th><th>Created</th><th>Status</th><th>Details</th></tr></thead><tbody>{myRequests.slice(0, 12).map((request) => <tr key={request.id}><td>{request.reference}</td><td>{request.purpose || "Supply request"}</td><td>{new Date(request.createdAt).toLocaleDateString("en-GB")}</td><td>{request.status}</td><td><Link href={`/dashboard/requisitions/${request.id}`}>View</Link></td></tr>)}{!myRequests.length && <EmptyRow columns={5} text="No requests have been raised." />}</tbody></table></div></TableSection>
        </div>
      </>}

      <TableSection title="Stock status overview" description="Status priority: out of stock, critical low, low stock, overstocked, then in stock.">
        <div className="table-scroll"><table className="data-table"><thead><tr><th>Code</th><th>Item</th><th>Category</th><th>On hand</th><th>Status</th></tr></thead><tbody>{items.slice(0, 10).map((item) => <tr key={item.id}><td>{item.sku}</td><td><Link href={`/dashboard/inventory/${item.id}`}>{item.name}</Link></td><td>{item.category}</td><td>{item.quantity} {item.unit}</td><td><StockStatusBadges item={item} /></td></tr>)}{!items.length && <EmptyRow columns={5} text="No inventory items." />}</tbody></table></div>
      </TableSection>
    </>}
  </div>;
}

function TransactionsTable({ transactions, finance = false, items = [] }: { transactions: ReportsSnapshot["transactions"] | DashboardSnapshot["transactions"]; finance?: boolean; items?: DashboardSnapshot["items"] }) {
  return <div className="table-scroll"><table className="data-table"><thead><tr><th>Date</th><th>Type</th><th>Reference</th><th>Item</th><th>Quantity</th>{finance && <th>Amount</th>}</tr></thead><tbody>{transactions.map((transaction) => <tr key={transaction.id}><td>{new Date(transaction.occurredAt).toLocaleDateString("en-GB")}</td><td>{transaction.type}</td><td>{transaction.reference}</td><td>{"itemName" in transaction ? `${transaction.itemCode} · ${transaction.itemName}` : items.find((item) => item.id === transaction.itemId)?.name ?? transaction.itemId}</td><td>{transaction.quantity}</td>{finance && <td>{formatCurrency(transaction.quantity * transaction.unitValue)}</td>}</tr>)}{!transactions.length && <EmptyRow columns={finance ? 6 : 5} text="No transactions recorded." />}</tbody></table></div>;
}

function ReceiptsTable({ receipts }: { receipts: ReportsSnapshot["receipts"] | ReceiptListRecord[] }) {
  return <div className="table-scroll"><table className="data-table"><thead><tr><th>Date</th><th>Receipt</th><th>Supplier</th><th>Quantity</th></tr></thead><tbody>{receipts.slice(0, 8).map((receipt) => <tr key={receipt.id}><td>{new Date(receipt.receivedAt).toLocaleDateString("en-GB")}</td><td><Link href={`/dashboard/receipts/${receipt.id}`}>{receipt.reference}</Link></td><td>{receipt.supplier}</td><td>{receipt.totalQuantity}</td></tr>)}{!receipts.length && <EmptyRow columns={4} text="No receipts recorded." />}</tbody></table></div>;
}
