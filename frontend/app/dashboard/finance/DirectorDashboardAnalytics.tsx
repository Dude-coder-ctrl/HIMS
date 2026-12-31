"use client";

import { useMemo, useState } from "react";
import { ClipboardCheck, PackageCheck, Wallet } from "lucide-react";
import { formatCurrency } from "../../../src/lib/money";
import type { DashboardAnalyticsSnapshot, OperationalDashboardAnalyticsSnapshot } from "../../../src/lib/inventory-service";
import { buildFinanceActivityTimeline, buildHeadOfStoresTimeline, buildReceiptQuantityTimeline, expenditureForReceipt, financePeriodBounds, selectPeriodRecords, summarizeDepartmentIssueQuantities, summarizeDepartmentIssues, type FinancePeriod } from "../../../src/lib/finance-analytics";
import { DashboardAnalyticsCharts } from "../DashboardAnalyticsCharts";

const pad = (value: number) => String(value).padStart(2, "0");
const isoDate = (date: Date) => date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate());
const money = (value: number) => formatCurrency(value);
const readableDate = (value: string) => new Date(value + "T00:00:00").toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });

export function DirectorDashboardAnalytics({ reports, mode = "finance" }: { reports: DashboardAnalyticsSnapshot | OperationalDashboardAnalyticsSnapshot; mode?: "finance" | "operations" }) {
  const financial = mode === "finance";
  const now = new Date();
  const [period, setPeriod] = useState<FinancePeriod>("month");
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [quarter, setQuarter] = useState(Math.floor(now.getMonth() / 3) + 1);
  const [selectedDepartment, setSelectedDepartment] = useState("all");
  const [customFrom, setCustomFrom] = useState(isoDate(new Date(now.getFullYear(), now.getMonth(), 1)));
  const [customTo, setCustomTo] = useState(isoDate(now));
  const availableYears = [...new Set([now.getFullYear(), ...reports.receipts.map((receipt) => Number(receipt.receivedAt.slice(0, 4))), ...reports.transactions.map((transaction) => Number(transaction.occurredAt.slice(0, 4))), ...(financial ? (reports as DashboardAnalyticsSnapshot).departmentReturns.map((entry) => Number(entry.reviewedAt.slice(0, 4))) : (reports as OperationalDashboardAnalyticsSnapshot).approvals.map((entry) => Number(entry.reviewedAt.slice(0, 4)))), ...(financial ? (reports as DashboardAnalyticsSnapshot).boardSurveys.map((entry) => Number(entry.recordedAt.slice(0, 4))) : (reports as OperationalDashboardAnalyticsSnapshot).departmentReturns.map((entry) => Number(entry.reviewedAt.slice(0, 4))))])].filter(Number.isFinite).sort((a, b) => b - a);
  const bounds = useMemo(() => financePeriodBounds(period, year, month, quarter, customFrom, customTo), [period, year, month, quarter, customFrom, customTo]);
  const rangeValid = Boolean(bounds.from && bounds.to && bounds.from <= bounds.to);
  const financialSnapshot = financial ? reports as DashboardAnalyticsSnapshot : null;
  const departmentOptions = [...new Set([...reports.transactions.map((transaction) => transaction.departmentName), ...(financialSnapshot ? [...financialSnapshot.receipts.map((receipt) => receipt.department || receipt.budgetDepartment || "Unassigned"), ...financialSnapshot.departmentReturns.map((entry) => entry.department)] : [])])].filter((value): value is string => Boolean(value)).sort((a, b) => a.localeCompare(b));
  const filteredReceipts = useMemo(() => selectPeriodRecords(reports.receipts as unknown as { receivedAt: string }[], bounds, "receivedAt").filter((receipt) => !financial || selectedDepartment === "all" || (receipt as unknown as DashboardAnalyticsSnapshot["receipts"][number]).department === selectedDepartment || (receipt as unknown as DashboardAnalyticsSnapshot["receipts"][number]).budgetDepartment === selectedDepartment), [reports.receipts, bounds, financial, selectedDepartment]);
  const filteredIssues = useMemo(() => selectPeriodRecords(reports.transactions.filter((transaction) => transaction.type === "issue" && (selectedDepartment === "all" || transaction.departmentName === selectedDepartment)) as unknown as (DashboardAnalyticsSnapshot["transactions"][number] | OperationalDashboardAnalyticsSnapshot["transactions"][number])[], bounds), [reports.transactions, bounds, selectedDepartment]);
  const expenditure = financial ? filteredReceipts.reduce((sum, receipt) => sum + expenditureForReceipt(receipt as DashboardAnalyticsSnapshot["receipts"][number]), 0) : 0;
  const timeline = useMemo(() => financial
    ? buildFinanceActivityTimeline({ ...financialSnapshot!, receipts: filteredReceipts as DashboardAnalyticsSnapshot["receipts"], departmentReturns: financialSnapshot!.departmentReturns.filter((entry) => selectedDepartment === "all" || entry.department === selectedDepartment) }, bounds, period)
    : buildReceiptQuantityTimeline(reports.receipts as OperationalDashboardAnalyticsSnapshot["receipts"], bounds, period), [reports, filteredReceipts, bounds, period, financial, selectedDepartment]);
  const departments = useMemo(() => financial
    ? summarizeDepartmentIssues(filteredIssues as DashboardAnalyticsSnapshot["transactions"])
    : summarizeDepartmentIssueQuantities(filteredIssues as OperationalDashboardAnalyticsSnapshot["transactions"]), [filteredIssues, financial]);
  const operationalReports = financial ? null : reports as OperationalDashboardAnalyticsSnapshot;
  const isWithinPeriod = (date: string) => rangeValid && date.slice(0, 10) >= bounds.from && date.slice(0, 10) <= bounds.to;
  const hasActivity = filteredReceipts.length > 0 || filteredIssues.length > 0 || Boolean(financial
    ? financialSnapshot!.departmentReturns.some((entry) => isWithinPeriod(entry.reviewedAt) && (selectedDepartment === "all" || entry.department === selectedDepartment)) || financialSnapshot!.boardSurveys.some((entry) => isWithinPeriod(entry.recordedAt))
    : operationalReports?.approvals.some((entry) => isWithinPeriod(entry.reviewedAt)) || operationalReports?.departmentReturns.some((entry) => isWithinPeriod(entry.reviewedAt)));
  const chartTrendData = financial
    ? timeline.map((point) => ({ date: point.date, label: point.label, Expenditure: "expenditure" in point ? point.expenditure : 0, "Department Returns": "Department Returns" in point ? point["Department Returns"] : 0, "Board of Survey": "Board of Survey" in point ? point["Board of Survey"] : 0 }))
    : buildHeadOfStoresTimeline(operationalReports!, bounds, period);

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
        {financial && <label>Department<select value={selectedDepartment} onChange={(event) => setSelectedDepartment(event.target.value)}><option value="all">All departments</option>{departmentOptions.map((department) => <option key={department} value={department}>{department}</option>)}</select></label>}
        <p className="finance-period-range">{rangeValid ? "Showing " + readableDate(bounds.from) + " to " + readableDate(bounds.to) : "Choose a valid start and end date."}</p>
      </div>
    </section>
    {!hasActivity && rangeValid && <p className="finance-period-empty" role="status">No {financial ? "expenditure or issued stock" : "stock activity"} is recorded from {readableDate(bounds.from)} to {readableDate(bounds.to)}.</p>}
    <DashboardAnalyticsCharts trendTitle={financial ? "Expenditure over time" : "Store operations over time"} trendDescription={financial ? "Supplier expenditure, department returns and Board of Survey records" : "Completed receipts, approvals, issues and department return reviews"} trendData={chartTrendData} trendValueFormat={financial ? "currency" : "number"} seriesNames={{ Expenditure: "Expenditure", Receipts: "Receipts", Approvals: "Approvals", "Issue Queue": "Issue Queue", "Department Returns": "Department Returns", "Board of Survey": "Board of Survey" }} rangeLabel={rangeValid ? `${readableDate(bounds.from)} – ${readableDate(bounds.to)}` : undefined} distributionTitle="Issue records by department" distributionDescription="Distribution in the selected period" distributionData={[]} distributionValueFormat="number" hideDistribution />
    {!financial && <section className="surface finance-department-table"><header><div className="finance-department-heading"><div><h2>Department issue totals</h2><p>Totals use the same selected date range and underlying posted issue transactions.</p></div></div></header><div className="table-scroll"><table className="data-table"><thead><tr><th>Department</th><th>Issue records</th></tr></thead><tbody>{departments.length ? departments.map((entry) => <tr key={entry.department}><td>{entry.department}</td><td>{"issueCount" in entry ? entry.issueCount : 0}</td></tr>) : <tr><td colSpan={2} className="dashboard-empty-cell">No department issues for this period.</td></tr>}</tbody></table></div></section>}
  </>;
}
