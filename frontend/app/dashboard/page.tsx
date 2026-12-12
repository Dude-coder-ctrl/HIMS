"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createColumnHelper, type ColumnDef } from "@tanstack/react-table";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertTriangle, ArrowDownToLine, ArrowUpRight, Boxes, ClipboardCheck, PackageCheck, RefreshCw, Wallet } from "lucide-react";
import { useAuth } from "../../components/AuthProvider";
import { DataTable } from "../../src/components/ui/DataTable";
import { StatusBadge } from "../../src/components/ui/StatusBadge";
import { inventoryService, type DashboardItem, type DashboardSnapshot } from "../../src/lib/inventory-service";
import { formatCurrency } from "../../src/lib/money";
import type { UserRole } from "../../src/types/domain";

const roleIntro: Record<UserRole, { title: string; message: string }> = {
  storekeeper: { title: "Store overview", message: "Monitor stock on hand, receipts, and issues across the university store." },
  "department-user": { title: "Department workspace", message: "Review your department's stock and requisition activity." },
  hod: { title: "Department approvals", message: "Review requisitions submitted for your department." },
  finance: { title: "Finance overview", message: "Review inventory valuations and approved commitments." },
  "director-finance": { title: "Director of Finance", message: "Review high-level inventory values and financial activity." },
  "internal-audit": { title: "Audit overview", message: "Inspect read-only inventory records and transaction history." },
};
const column = createColumnHelper<DashboardItem>();

export default function DashboardPage() {
  const { user } = useAuth();
  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  useEffect(() => { inventoryService.getDashboardSnapshot().then(setSnapshot).catch(() => setError(true)).finally(() => setLoading(false)); }, []);
  const rows = snapshot?.items ?? [];
  // TanStack accessor columns have different value types, so the heterogeneous array uses any.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const columns = useMemo<ColumnDef<DashboardItem, any>[]>(() => [
    column.accessor("sku", { header: "Code" }),
    column.accessor("name", { header: "Item" }),
    column.accessor("category", { header: "Category" }),
    column.accessor("quantity", { header: "On hand", cell: (info) => `${info.getValue()} ${info.row.original.unit}` }),
    column.accessor("value", { header: "Stock value", cell: (info) => formatCurrency(info.getValue()) }),
    column.display({ id: "status", header: "Status", cell: (info) => { const item = info.row.original; return item.minimumQuantity !== undefined && item.quantity < item.minimumQuantity ? <StatusBadge tone="danger">Below minimum</StatusBadge> : item.reorderLevel !== undefined && item.quantity <= item.reorderLevel ? <StatusBadge tone="warning">Reorder</StatusBadge> : <StatusBadge tone="success">OK</StatusBadge>; } }),
  ], []);
  const totalValue = rows.reduce((sum, row) => sum + row.value, 0);
  const totalUnits = rows.reduce((sum, row) => sum + row.quantity, 0);
  const attentionRows = rows.filter((row) => (row.minimumQuantity !== undefined && row.quantity < row.minimumQuantity) || (row.reorderLevel !== undefined && row.quantity <= row.reorderLevel));
  const lowStock = attentionRows.length;
  const intro = roleIntro[user?.role ?? "department-user"];
  const exportStock = () => {
    if (!snapshot) return;
    const columns = ["Code", "Item", "Category", "Quantity", "Unit", "Unit cost", "Stock value"];
    const values = rows.map((item) => [item.sku, item.name, item.category, item.quantity, item.unit, item.unitValue, item.value]);
    const csv = [columns, ...values].map((line) => line.map((value) => { const text = String(value); const safe = /^[=+@-]/.test(text) ? `'${text}` : text; return `"${safe.replaceAll('"', '""')}"`; }).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a"); link.href = url; link.download = "hims-stock-overview.csv"; link.click(); URL.revokeObjectURL(url);
  };

  return <div className="dashboard-page dashboard-reference-layout">
    <div className="page-heading dashboard-reference-heading"><div><h1>{intro.title}</h1></div><button className="button button-secondary dashboard-export" type="button" onClick={exportStock} disabled={!snapshot}><ArrowDownToLine size={15} /> Export stock CSV</button></div>
    <div className="stat-grid">
      <article className="stat-card"><span className="stat-icon violet"><Boxes size={17} /></span><span className="stat-label">Catalog items</span><strong>{loading ? "—" : rows.length}</strong><small>Items recorded in the store</small></article>
      <article className="stat-card"><span className="stat-icon green"><Wallet size={17} /></span><span className="stat-label">Units on hand</span><strong>{loading ? "—" : totalUnits.toLocaleString()}</strong><small>Derived from posted transactions</small></article>
      <article className="stat-card"><span className="stat-icon amber"><AlertTriangle size={17} /></span><span className="stat-label">Reorder alerts</span><strong>{loading ? "—" : lowStock}</strong><small>Items at or below reorder level</small></article>
      <article className="stat-card"><span className="stat-icon blue"><ClipboardCheck size={17} /></span><span className="stat-label">Open requisitions</span><strong>{loading ? "—" : snapshot?.requisitionCount ?? 0}</strong><small>Across department workflows</small></article>
    </div>
    <section className="surface dashboard-chart-panel"><div className="surface-heading"><div><h2>Stock by item</h2><p>Current on-hand quantity across the university store</p></div><div className="chart-legend"><span><i className="chart-legend-royal" />In stock</span><span><i className="chart-legend-crimson" />Below minimum</span></div></div><div className="chart-wrap chart-wrap-dark" role="img" aria-label="Bar chart of current on-hand quantity by inventory item. Crimson bars are below minimum stock levels.">{error ? <div className="state-message error-state" role="alert">Could not load chart data.</div> : loading ? <div className="state-message" role="status">Loading stock chart...</div> : rows.length === 0 ? <div className="state-message">No stock data is available to chart.</div> : <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={160}><BarChart data={rows} margin={{ top: 12, right: 14, left: 0, bottom: 2 }}><CartesianGrid stroke="#e5e5ec" strokeDasharray="3 5" vertical={false} /><XAxis dataKey="sku" tick={{ fontSize: 10, fill: "#555762" }} axisLine={false} tickLine={false} tickMargin={8} /><YAxis allowDecimals={false} tick={{ fontSize: 10, fill: "#555762" }} axisLine={false} tickLine={false} width={38} /><Tooltip cursor={{ fill: "#211d5b0d" }} contentStyle={{ border: "1px solid #e5e4ed", borderRadius: 9, background: "#fff", color: "#343443", boxShadow: "0 8px 24px #211d5b1a", fontSize: 11 }} formatter={(value, _name, entry) => [`${value} ${entry.payload.unit}`, entry.payload.name]} /><Bar dataKey="quantity" fill="#211D5B" maxBarSize={28} radius={[6, 6, 0, 0]}>{rows.map((item) => <Cell key={item.id} fill={item.minimumQuantity !== undefined && item.quantity < item.minimumQuantity ? "#D93640" : "#211D5B"} />)}</Bar></BarChart></ResponsiveContainer>}</div>
      <div className="dashboard-microstats"><div><span className="microstat-icon"><Boxes size={15} /></span><span>Items</span><strong>{loading ? "—" : rows.length}</strong></div><div><span className="microstat-icon"><Wallet size={15} /></span><span>Inventory value</span><strong>{loading ? "—" : formatCurrency(totalValue)}</strong></div><div><span className="microstat-icon"><ClipboardCheck size={15} /></span><span>Requests</span><strong>{loading ? "—" : snapshot?.requisitionCount ?? 0}</strong></div><div><span className="microstat-icon"><AlertTriangle size={15} /></span><span>Need attention</span><strong>{loading ? "—" : lowStock}</strong></div></div>
    </section>
    <section className="surface inventory-surface dashboard-stock-panel"><div className="surface-heading"><div><h2>Stock overview</h2><p>Balances and values are calculated from posted transactions.</p></div><Link className="text-link" href="/dashboard/inventory">View inventory <ArrowUpRight size={14} /></Link></div>
      {error ? <div className="state-message error-state"><AlertTriangle size={18} />Could not load inventory. <button type="button" onClick={() => window.location.reload()}>Try again</button></div> : loading ? <div className="state-message" role="status"><RefreshCw className="spin" size={17} />Loading stock balances...</div> : <DataTable columns={columns} data={rows} emptyMessage="No inventory records found." />}
    </section>
    {user?.role === "storekeeper" && <section className="surface dashboard-reorder-alerts"><div className="surface-heading"><div><h2>Items at reorder or minimum level</h2><p>Stock balances that need storekeeper attention.</p></div><Link className="text-link" href="/dashboard/reorders">Reorder tracking <ArrowUpRight size={14} /></Link></div>{attentionRows.length === 0 ? <div className="state-message">No items are currently at their reorder or minimum level.</div> : <div className="dashboard-alert-list">{attentionRows.map((item) => { const belowMinimum = item.minimumQuantity !== undefined && item.quantity < item.minimumQuantity; return <div key={item.id}><div><strong>{item.name}</strong><small>{item.sku} · {item.quantity} {item.unit} on hand</small></div><StatusBadge tone={belowMinimum ? "danger" : "warning"}>{belowMinimum ? "Below minimum" : "Reorder"}</StatusBadge><span className="dashboard-alert-threshold">{belowMinimum ? `Minimum ${item.minimumQuantity}` : `Reorder at ${item.reorderLevel}`}</span><Link className="button button-secondary" href={`/dashboard/reorders?itemId=${item.id}`}>Track reorder</Link></div>; })}</div>}</section>}
    <section className="surface activity-surface"><div className="surface-heading"><div><h2>Recent store activity</h2><p>Latest posted stock movements and requisitions</p></div></div>
      {error ? <div className="state-message error-state" role="alert">Could not load recent activity.</div> : loading ? <div className="state-message" role="status">Loading recent activity...</div> : snapshot?.transactions.length ? snapshot.transactions.map((transaction) => { const item = rows.find((record) => record.id === transaction.itemId); const inbound = transaction.type === "receipt" || transaction.type === "return"; return <div className="transaction-row" key={transaction.id}><span className={`transaction-mark ${inbound ? "inbound" : "outbound"}`}>{inbound ? <PackageCheck size={16} /> : <ArrowUpRight size={16} />}</span><div className="transaction-description"><strong>{transaction.type === "disposal" ? "Stock disposed" : transaction.type === "reversal" ? "Reversal" : inbound ? "Stock received" : "Stock issued"}: {item?.name}</strong><span>{transaction.reference} · Qty {transaction.quantity} {item?.unit} · {formatCurrency(transaction.quantity * transaction.unitValue)}</span></div><time>{new Date(transaction.occurredAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</time></div>; }) : <div className="state-message">No recent stock activity has been recorded.</div>}
    </section>
  </div>;
}
