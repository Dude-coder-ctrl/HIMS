"use client";

import { useMemo, useState } from "react";
import { CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ClipboardCheck, PackageCheck, Wallet } from "lucide-react";
import { formatCurrency } from "../../../src/lib/money";
import type { DashboardAnalyticsSnapshot, OperationalDashboardAnalyticsSnapshot } from "../../../src/lib/inventory-service";
import { buildExpenditureTimeline, buildReceiptQuantityTimeline, expenditureForReceipt, financePeriodBounds, selectPeriodRecords, summarizeDepartmentIssueQuantities, summarizeDepartmentIssues, type FinancePeriod } from "../../../src/lib/finance-analytics";

const pad = (value: number) => String(value).padStart(2, "0");
const isoDate = (date: Date) => date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate());
const money = (value: number) => formatCurrency(value);
const readableDate = (value: string) => new Date(value + "T00:00:00").toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
const chartColors = ["#4f7fd4", "#55a783", "#e2ad50", "#8d79c9", "#d8786f", "#5e9da5"];

export function DirectorDashboardAnalytics({ reports, mode = "finance" }: { reports: DashboardAnalyticsSnapshot | OperationalDashboardAnalyticsSnapshot; mode?: "finance" | "operations" }) {
  const financial = mode === "finance";
  const now = new Date();
  const [period, setPeriod] = useState<FinancePeriod>("month");
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [quarter, setQuarter] = useState(Math.floor(now.getMonth() / 3) + 1);
  const [customFrom, setCustomFrom] = useState(isoDate(new Date(now.getFullYear(), now.getMonth(), 1)));
  const [customTo, setCustomTo] = useState(isoDate(now));
  const availableYears = [...new Set([now.getFullYear(), ...reports.receipts.map((receipt) => Number(receipt.receivedAt.slice(0, 4))), ...reports.transactions.map((transaction) => Number(transaction.occurredAt.slice(0, 4)))])].filter(Number.isFinite).sort((a, b) => b - a);
  const bounds = useMemo(() => financePeriodBounds(period, year, month, quarter, customFrom, customTo), [period, year, month, quarter, customFrom, customTo]);
  const rangeValid = Boolean(bounds.from && bounds.to && bounds.from <= bounds.to);
  const filteredReceipts = useMemo(() => selectPeriodRecords(reports.receipts as unknown as { receivedAt: string }[], bounds, "receivedAt"), [reports.receipts, bounds]);
  const filteredIssues = useMemo(() => selectPeriodRecords(reports.transactions.filter((transaction) => transaction.type === "issue") as unknown as (DashboardAnalyticsSnapshot["transactions"][number] | OperationalDashboardAnalyticsSnapshot["transactions"][number])[], bounds), [reports.transactions, bounds]);
  const expenditure = financial ? filteredReceipts.reduce((sum, receipt) => sum + expenditureForReceipt(receipt as DashboardAnalyticsSnapshot["receipts"][number]), 0) : 0;
  const timeline = useMemo(() => financial
    ? buildExpenditureTimeline(reports.receipts as DashboardAnalyticsSnapshot["receipts"], bounds, period)
    : buildReceiptQuantityTimeline(reports.receipts as OperationalDashboardAnalyticsSnapshot["receipts"], bounds, period), [reports.receipts, bounds, period, financial]);
  const departments = useMemo(() => financial
    ? summarizeDepartmentIssues(filteredIssues as DashboardAnalyticsSnapshot["transactions"])
    : summarizeDepartmentIssueQuantities(filteredIssues as OperationalDashboardAnalyticsSnapshot["transactions"]), [filteredIssues, financial]);
  const hasActivity = filteredReceipts.length > 0 || filteredIssues.length > 0;
  const timelineHasData = financial
    ? timeline.some((point) => "expenditure" in point && point.expenditure > 0)
    : timeline.some((point) => "receipts" in point && point.receipts > 0);

  return <>
    {financial && <div className="stat-grid dashboard-role-stats finance-period-stats">
      <article className="stat-card dashboard-summary-card" data-tone="blue"><span className="stat-icon blue"><Wallet size={18} /></span><span className="stat-label">Total Expenditure</span><strong className="finance-expenditure-total">{money(expenditure)}</strong><small>{rangeValid ? readableDate(bounds.from) + " to " + readableDate(bounds.to) : "Invalid date range"}</small></article>
      <article className="stat-card dashboard-summary-card" data-tone="green"><span className="stat-icon green"><ClipboardCheck size={18} /></span><span className="stat-label">Receipts Recorded</span><strong>{filteredReceipts.length}</strong><small>In selected period</small></article>
      <article className="stat-card dashboard-summary-card" data-tone="amber"><span className="stat-icon amber"><PackageCheck size={18} /></span><span className="stat-label">Stock Issues</span><strong>{filteredIssues.length}</strong><small>Posted in selected period</small></article>
      <article className="stat-card dashboard-summary-card" data-tone="violet"><span className="stat-icon violet"><ClipboardCheck size={18} /></span><span className="stat-label">Departments Served</span><strong>{departments.length}</strong><small>In selected period</small></article>
    </div>}
    <section className="surface finance-period-panel" aria-label="Dashboard date filters">
      <div className="finance-period-heading"><div><h2>Reporting period</h2><p>All period figures and charts use these inclusive dates.</p></div><label>Period<select value={period} onChange={(event) => setPeriod(event.target.value as FinancePeriod)}><option value="month">Month</option><option value="quarter">Quarter</option><option value="year">Year</option><option value="custom">Custom range</option></select></label></div>
      <div className="finance-period-controls">
        {period !== "custom" && <label>Year<select value={year} onChange={(event) => setYear(Number(event.target.value))}>{availableYears.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>}
        {period === "month" && <label>Month<select value={month} onChange={(event) => setMonth(Number(event.target.value))}>{Array.from({ length: 12 }, (_, index) => index + 1).map((value) => <option key={value} value={value}>{new Date(2000, value - 1, 1).toLocaleDateString("en-GB", { month: "long" })}</option>)}</select></label>}
        {period === "quarter" && <label>Quarter<select value={quarter} onChange={(event) => setQuarter(Number(event.target.value))}><option value={1}>Quarter 1</option><option value={2}>Quarter 2</option><option value={3}>Quarter 3</option><option value={4}>Quarter 4</option></select></label>}
        {period === "custom" && <><label>Start date<input type="date" value={customFrom} max={customTo || undefined} onChange={(event) => setCustomFrom(event.target.value)} /></label><label>End date<input type="date" value={customTo} min={customFrom || undefined} onChange={(event) => setCustomTo(event.target.value)} /></label></>}
        <p className="finance-period-range">{rangeValid ? "Showing " + readableDate(bounds.from) + " to " + readableDate(bounds.to) : "Choose a valid start and end date."}</p>
      </div>
    </section>
    {!hasActivity && rangeValid && <p className="finance-period-empty" role="status">No {financial ? "expenditure or issued stock" : "stock activity"} is recorded from {readableDate(bounds.from)} to {readableDate(bounds.to)}.</p>}
    <div className="finance-analytics-grid">
      <section className="surface finance-chart-card"><header><div><h2>{financial ? "Expenditure over time" : "Receipts over time"}</h2><p>{financial ? "Supplier receipt expenditure" : "Number of receipts"} · {rangeValid ? readableDate(bounds.from) + " – " + readableDate(bounds.to) : "Invalid period"}</p></div></header>{timelineHasData ? <div className="finance-chart"><ResponsiveContainer width="100%" height="100%"><LineChart data={timeline as never} margin={{ top: 8, right: 18, left: 8, bottom: 8 }}><CartesianGrid stroke="#e9edf3" vertical={false} /><XAxis dataKey="label" tickLine={false} axisLine={false} minTickGap={24} /><YAxis tickFormatter={financial ? (value: number) => Math.round(value / 1000) + "k" : undefined} tickLine={false} axisLine={false} width={38} /><Tooltip formatter={(value) => financial ? money(Number(value ?? 0)) : Number(value ?? 0) + " receipts"} /><Line type="monotone" dataKey={financial ? "expenditure" : "receipts"} name={financial ? "Expenditure" : "Receipts"} stroke="#4f7fd4" strokeWidth={2.7} dot={{ r: 3 }} activeDot={{ r: 5 }} /></LineChart></ResponsiveContainer></div> : <div className="finance-chart-empty">No {financial ? "expenditure" : "receipt"} records for this period.</div>}</section>
      <section className="surface finance-chart-card"><header><div><h2>{financial ? "Issued value by department" : "Issue records by department"}</h2><p>Distribution in the selected period</p></div></header>{departments.length ? <div className="finance-chart"><ResponsiveContainer width="100%" height="100%"><PieChart><Tooltip formatter={(value) => financial ? money(Number(value ?? 0)) : Number(value ?? 0) + " records"} /><Pie data={departments as never} dataKey={financial ? "value" : "issueCount"} nameKey="department" innerRadius="52%" outerRadius="76%" paddingAngle={3} stroke="#fff" strokeWidth={2}>{departments.map((entry, index) => <Cell key={entry.department} fill={chartColors[index % chartColors.length]} />)}</Pie></PieChart></ResponsiveContainer></div> : <div className="finance-chart-empty">No department issues for this period.</div>}</section>
      <section className="surface finance-department-table"><header><div><h2>Department issue totals</h2><p>Totals use the same selected date range and underlying posted issue transactions.</p></div></header><div className="table-scroll"><table className="data-table"><thead><tr><th>Department</th><th>{financial ? "Quantity issued" : "Issue records"}</th>{financial && <th>Issued value</th>}</tr></thead><tbody>{departments.length ? departments.map((entry) => <tr key={entry.department}><td>{entry.department}</td><td>{("quantity" in entry ? entry.quantity : entry.issueCount)}</td>{financial && <td>{money("value" in entry ? entry.value : 0)}</td>}</tr>) : <tr><td colSpan={financial ? 3 : 2} className="dashboard-empty-cell">No department issues for this period.</td></tr>}</tbody></table></div></section>
    </div>
  </>;
}
