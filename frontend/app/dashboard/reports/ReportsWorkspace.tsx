"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, ArrowDownToLine, Printer, RefreshCw } from "lucide-react";
import { useAuth } from "../../../components/AuthProvider";
import { StatusBadge } from "../../../src/components/ui/StatusBadge";
import { inventoryService, type ReportsSnapshot } from "../../../src/lib/inventory-service";
import { formatCurrency } from "../../../src/lib/money";
import type { UserRole } from "../../../src/types/domain";

const surveyLabels = { recorded: "Recorded", "under-review": "Under review", "approved-for-disposal": "Approved for disposal", disposed: "Disposed" } as const;
const surveyTone = { recorded: "neutral", "under-review": "warning", "approved-for-disposal": "info", disposed: "success" } as const;
type CsvRow = Record<string, string | number>;

function quoteCsv(value: unknown) {
  let text = String(value ?? "");
  if (/^[=+@\-]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

function openMockDocument(fileName: string, context: string, mimeType: string) {
  const body = `<main style="font:16px Arial,sans-serif;max-width:760px;margin:60px auto;color:#283246"><p style="color:#5553a4;font-size:12px;font-weight:bold;letter-spacing:2px">HIMS · AUDIT PREVIEW</p><h1>${fileName.replace(/[<>]/g, "")}</h1><p>This seeded demo attachment has no original file bytes. The record metadata is shown below.</p><hr><p><b>Linked record:</b> ${context.replace(/[<>]/g, "")}</p><p><b>File type:</b> ${mimeType.replace(/[<>]/g, "")}</p><p><b>File name:</b> ${fileName.replace(/[<>]/g, "")}</p></main>`;
  return `data:text/html;charset=utf-8,${encodeURIComponent(body)}`;
}

export function ReportsWorkspace({ mode }: { mode: "finance" | "audit" }) {
  const { user } = useAuth();
  const [snapshot, setSnapshot] = useState<ReportsSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [category, setCategory] = useState("all");
  const [department, setDepartment] = useState("all");
  const allowedRoles: UserRole[] = mode === "audit" ? ["internal-audit"] : ["finance", "director-finance"];
  const load = () => { setLoading(true); setError(false); inventoryService.getReportsSnapshot().then(setSnapshot).catch(() => setError(true)).finally(() => setLoading(false)); };
  useEffect(() => {
    let active = true;
    inventoryService.getReportsSnapshot().then((value) => { if (active) setSnapshot(value); }).catch(() => { if (active) setError(true); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  if (!user || !allowedRoles.includes(user.role)) return <section className="surface placeholder-page"><h1>Access restricted</h1><p>This read-only workspace is not available for your demo role.</p></section>;

  const categories = snapshot?.items ?? [];
  const departments = [...new Set((snapshot?.activities ?? []).map((activity) => activity.department).filter((value) => value && value !== "—"))].sort();
  const inDateRange = (date: string) => { const day = date.slice(0, 10); return (!dateFrom || day >= dateFrom) && (!dateTo || day <= dateTo); };
  const categoryMatches = (categoryId?: string) => category === "all" || categoryId === category;
  const activityRows = (snapshot?.activities ?? []).filter((row) => inDateRange(row.occurredAt) && categoryMatches(row.categoryId) && (department === "all" || row.department === department));
  const stockRows = categories.filter((item) => categoryMatches(item.categoryId));
  const receiptRows = (snapshot?.receipts ?? []).filter((receipt) => inDateRange(receipt.receivedAt) && categoryMatches(receipt.lines?.[0] ? snapshot?.items.find((item) => item.id === receipt.lines?.[0].itemId)?.categoryId : snapshot?.transactions.find((tx) => tx.id === receipt.transactionId)?.categoryId) && (department === "all" || receipt.department === department));
  const issueRows = (snapshot?.transactions ?? []).filter((transaction) => transaction.type === "issue" && inDateRange(transaction.occurredAt) && categoryMatches(transaction.categoryId) && (department === "all" || transaction.departmentName === department));
  const departmentIssues = Object.values(issueRows.reduce<Record<string, { department: string; quantity: number; value: number; count: number }>>((groups, issue) => {
    const name = issue.departmentName === "—" ? "General store" : issue.departmentName;
    const row = groups[name] ?? { department: name, quantity: 0, value: 0, count: 0 };
    row.quantity += issue.quantity; row.value += issue.quantity * issue.unitValue; row.count += 1; groups[name] = row; return groups;
  }, {})).sort((a, b) => b.value - a.value);
  const lowStock = stockRows.filter((item) => (item.minimumQuantity !== undefined && item.quantity < item.minimumQuantity) || (item.reorderLevel !== undefined && item.quantity <= item.reorderLevel));
  const reorderRows = (snapshot?.reorders ?? []).filter((reorder) => inDateRange(reorder.requestedAt) && categoryMatches(snapshot?.items.find((item) => item.id === reorder.itemId)?.categoryId));
  const surveyRows = (snapshot?.surveys ?? []).filter((survey) => inDateRange(survey.recordedAt) && categoryMatches(snapshot?.items.find((item) => item.id === survey.itemId)?.categoryId));
  const receiptValue = receiptRows.reduce((sum, receipt) => sum + receipt.totalValue, 0);
  const stockValue = stockRows.reduce((sum, item) => sum + item.stockValue, 0);
  const issueValue = issueRows.reduce((sum, transaction) => sum + transaction.quantity * transaction.unitValue, 0);
  const openReorders = reorderRows.filter((record) => !record.deliveredAt).length;
  const overdueReorders = reorderRows.filter((record) => record.overdue).length;
  const disposedValue = surveyRows.filter((record) => record.status === "disposed").reduce((sum, record) => sum + (record.disposedValue ?? record.value), 0);
  const filteredDocuments = (snapshot?.documents ?? []).filter((document) => categoryMatches(document.categoryId) && (department === "all" || document.department === department));
  const reportTitle = mode === "audit" ? "Audit dashboard" : "Finance dashboard";

  const exportCsv = () => {
    if (!snapshot) return;
    const rows: CsvRow[] = [];
    for (const item of stockRows) rows.push({ report: "Stock balance and valuation", date: "Current", reference: "", category: item.categoryName, department: "", item: `${item.sku} ${item.name}`, quantity: item.quantity, unit_value: item.quantity ? item.stockValue / item.quantity : 0, value: item.stockValue, officer: "", status: item.minimumQuantity !== undefined && item.quantity < item.minimumQuantity ? "Below minimum" : item.reorderLevel !== undefined && item.quantity <= item.reorderLevel ? "Reorder" : "OK", attachments: "" });
    for (const receipt of receiptRows) rows.push({ report: "Goods receipt", date: receipt.receivedAt, reference: receipt.reference, category: (receipt.lines?.[0] ? snapshot.items.find((item) => item.id === receipt.lines?.[0].itemId)?.categoryName : "") ?? "", department: receipt.department ?? "", item: receipt.supplier, quantity: receipt.totalQuantity, unit_value: "", value: receipt.totalValue, officer: "", status: receipt.purchaseType ?? "normal", attachments: receipt.attachments.map((entry) => entry.fileName).join("; ") });
    for (const activity of activityRows) rows.push({ report: activity.event, date: activity.occurredAt, reference: activity.reference, category: activity.categoryName, department: activity.department, item: `${activity.itemCode} ${activity.itemName}`, quantity: activity.quantity, unit_value: "", value: activity.value, officer: activity.officer, status: activity.status, attachments: activity.attachmentIds.map((id) => snapshot.documents.find((doc) => doc.id === id)?.fileName ?? id).join("; ") });
    for (const reorder of reorderRows) rows.push({ report: "Lead-time performance", date: reorder.requestedAt, reference: reorder.reference, category: snapshot.items.find((item) => item.id === reorder.itemId)?.categoryName ?? "", department: "", item: `${reorder.itemCode} ${reorder.itemName}`, quantity: reorder.quantity, unit_value: reorder.expectedLeadTimeDays ?? "", value: reorder.actualDays ?? "", officer: reorder.deliveredBy ?? reorder.createdBy, status: reorder.overdue ? "Overdue" : reorder.deliveredAt ? "Delivered" : "In transit", attachments: "" });
    for (const survey of surveyRows) rows.push({ report: "Unserviceable / obsolete item", date: survey.recordedAt, reference: survey.reference, category: snapshot.items.find((item) => item.id === survey.itemId)?.categoryName ?? "", department: "", item: `${survey.itemCode} ${survey.itemName}`, quantity: survey.quantity, unit_value: survey.unitValue, value: survey.value, officer: survey.recordedBy, status: surveyLabels[survey.status], attachments: survey.attachments.map((entry) => entry.fileName).join("; ") });
    const columns = ["report", "date", "reference", "category", "department", "item", "quantity", "unit_value", "value", "officer", "status", "attachments"];
    const csv = [columns, ...rows.map((row) => columns.map((column) => row[column] ?? ""))].map((row) => row.map(quoteCsv).join(",")).join("\r\n");
    const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = `${mode}-inventory-report.csv`; anchor.click(); URL.revokeObjectURL(url);
  };

  if (loading) return <div className="route-loading" role="status"><RefreshCw className="spin" size={17} />Loading {mode} reports...</div>;
  if (error || !snapshot) return <section className="surface state-message error-state"><AlertTriangle size={18} />Could not load reports. <button className="button" type="button" onClick={load}>Try again</button></section>;
  return <div className="dashboard-page reports-page">
    <div className="page-heading report-controls"><div><p className="eyebrow-label">READ-ONLY REPORTING</p><h1>{reportTitle}</h1><p>{mode === "audit" ? "Review inventory movements, approvals, disposal records and source documents." : "Review stock valuation, department issues, supplier receipts and lead-time performance."}</p></div><div className="report-action-buttons"><button className="button button-secondary" type="button" onClick={exportCsv}><ArrowDownToLine size={14} /> Export CSV</button><button className="button button-secondary" type="button" onClick={() => window.print()}><Printer size={14} /> Print reports</button></div></div>
    <section className="surface report-filter-panel report-controls"><div className="report-filter-heading"><div><strong>Report filters</strong><small>Date range applies to activity and dated records; category and department apply where relevant.</small></div><button className="report-clear-filters" type="button" onClick={() => { setDateFrom(""); setDateTo(""); setCategory("all"); setDepartment("all"); }}>Clear filters</button></div><div className="report-filter-grid"><label><span>From date</span><input type="date" value={dateFrom} max={dateTo || undefined} onChange={(event) => setDateFrom(event.target.value)} /></label><label><span>To date</span><input type="date" value={dateTo} min={dateFrom || undefined} onChange={(event) => setDateTo(event.target.value)} /></label><label><span>Category</span><select value={category} onChange={(event) => setCategory(event.target.value)}><option value="all">All categories</option>{[...new Map(categories.map((item) => [item.categoryId, item.categoryName])).entries()].map(([id, name]) => <option value={id} key={id}>{name}</option>)}</select></label><label><span>Department</span><select value={department} onChange={(event) => setDepartment(event.target.value)}><option value="all">All departments</option>{departments.map((name) => <option key={name}>{name}</option>)}</select></label></div></section>

    <div className="reports-printable">
      <header className="reports-print-heading"><p>HO TECHNICAL UNIVERSITY · HIMS</p><h1>{reportTitle} and reports</h1><small>Generated {new Date().toLocaleString("en-GB")} · Period {dateFrom || "All dates"} to {dateTo || "Current"}</small></header>
      <section className="report-metric-grid"><article><span>Current inventory value</span><strong>{formatCurrency(stockValue)}</strong><small>{stockRows.length} catalog items</small></article><article><span>Receipts in period</span><strong>{formatCurrency(receiptValue)}</strong><small>{receiptRows.length} receipts</small></article><article><span>Issues in period</span><strong>{formatCurrency(issueValue)}</strong><small>{issueRows.length} issue transactions</small></article><article><span>Low stock items</span><strong>{lowStock.length}</strong><small>At or below reorder point</small></article><article><span>Open reorders</span><strong>{openReorders}</strong><small>{overdueReorders} overdue</small></article><article><span>Disposed book value</span><strong>{formatCurrency(disposedValue)}</strong><small>{surveyRows.filter((record) => record.status === "disposed").length} disposed records</small></article></section>

      <section className="surface report-section"><div className="surface-heading"><div><h2>Stock balance and valuation</h2><p>Balances are calculated from posted transactions; category filter applies.</p></div></div><div className="table-scroll"><table className="data-table report-table"><thead><tr><th>Code</th><th>Item</th><th>Category</th><th>Balance</th><th>Avg. book cost</th><th>Stock value</th><th>Status</th></tr></thead><tbody>{stockRows.map((item) => { const below = item.minimumQuantity !== undefined && item.quantity < item.minimumQuantity; const reorder = item.reorderLevel !== undefined && item.quantity <= item.reorderLevel; return <tr key={item.id}><td>{item.sku}</td><td>{item.name}</td><td>{item.categoryName}</td><td>{item.quantity} {item.unit}</td><td>{formatCurrency(item.quantity ? item.stockValue / item.quantity : 0)}</td><td>{formatCurrency(item.stockValue)}</td><td><StatusBadge tone={below ? "danger" : reorder ? "warning" : "success"}>{below ? "Below minimum" : reorder ? "Reorder" : "OK"}</StatusBadge></td></tr>; })}</tbody></table></div></section>

      <section className="surface report-section"><div className="surface-heading"><div><h2>Goods receipts</h2><p>Supplier receipts with document references and total value.</p></div></div><div className="table-scroll"><table className="data-table report-table"><thead><tr><th>Date</th><th>Receipt</th><th>Supplier</th><th>Invoice</th><th>Waybill</th><th>Type</th><th>Quantity</th><th>Value</th></tr></thead><tbody>{receiptRows.map((receipt) => <tr key={receipt.id}><td>{new Date(receipt.receivedAt).toLocaleDateString("en-GB")}</td><td>{receipt.reference}</td><td>{receipt.supplier}</td><td>{receipt.invoiceNumber ?? "—"}</td><td>{receipt.waybillNumber ?? "—"}</td><td>{receipt.purchaseType === "petty-cash" ? "Petty cash" : "Normal"}</td><td>{receipt.totalQuantity}</td><td>{formatCurrency(receipt.totalValue)}</td></tr>)}</tbody></table></div></section>

      <section className="surface report-section"><div className="surface-heading"><div><h2>Issues by department</h2><p>Posted issue transaction totals, grouped by receiving department.</p></div></div><div className="table-scroll"><table className="data-table report-table"><thead><tr><th>Department</th><th>Issue transactions</th><th>Quantity issued</th><th>Issue value</th></tr></thead><tbody>{departmentIssues.map((entry) => <tr key={entry.department}><td>{entry.department}</td><td>{entry.count}</td><td>{entry.quantity}</td><td>{formatCurrency(entry.value)}</td></tr>)}</tbody></table>{departmentIssues.length === 0 && <div className="report-empty">No issue transactions match these filters.</div>}</div></section>

      <section className="surface report-section"><div className="surface-heading"><div><h2>Low stock</h2><p>Items below minimum or at/below reorder level.</p></div></div><div className="table-scroll"><table className="data-table report-table"><thead><tr><th>Item</th><th>Category</th><th>On hand</th><th>Minimum</th><th>Reorder level</th><th>Lead time</th><th>Alert</th></tr></thead><tbody>{lowStock.map((item) => { const below = item.minimumQuantity !== undefined && item.quantity < item.minimumQuantity; return <tr key={item.id}><td>{item.sku} · {item.name}</td><td>{item.categoryName}</td><td>{item.quantity} {item.unit}</td><td>{item.minimumQuantity ?? "—"}</td><td>{item.reorderLevel ?? "—"}</td><td>{item.leadTimeDays === undefined ? "Not set" : `${item.leadTimeDays} days`}</td><td><StatusBadge tone={below ? "danger" : "warning"}>{below ? "Below minimum" : "Reorder"}</StatusBadge></td></tr>; })}</tbody></table>{lowStock.length === 0 && <div className="report-empty">No low stock items in this category.</div>}</div></section>

      <section className="surface report-section"><div className="surface-heading"><div><h2>Lead-time performance</h2><p>Actual delivery days compared with expected item lead time.</p></div></div><div className="table-scroll"><table className="data-table report-table"><thead><tr><th>Request date</th><th>Reference</th><th>Item</th><th>Expected</th><th>Delivered</th><th>Actual</th><th>Variance / status</th></tr></thead><tbody>{reorderRows.map((record) => { const delta = record.actualDays !== undefined && record.expectedLeadTimeDays !== undefined ? record.actualDays - record.expectedLeadTimeDays : undefined; return <tr key={record.id}><td>{new Date(record.requestedAt).toLocaleDateString("en-GB")}</td><td>{record.reference}</td><td>{record.itemCode} · {record.itemName}</td><td>{record.expectedLeadTimeDays === undefined ? "Not set" : `${record.expectedLeadTimeDays} days`}</td><td>{record.deliveredAt ? new Date(record.deliveredAt).toLocaleDateString("en-GB") : "—"}</td><td>{record.actualDays === undefined ? "Pending" : `${record.actualDays} days`}</td><td>{delta === undefined ? record.overdue ? <StatusBadge tone="danger">Overdue</StatusBadge> : record.deliveredAt ? "Lead time not set" : "In transit" : delta > 0 ? <StatusBadge tone="danger">{delta} days late</StatusBadge> : delta < 0 ? <StatusBadge tone="success">{Math.abs(delta)} days early</StatusBadge> : <StatusBadge tone="success">On time</StatusBadge>}</td></tr>; })}</tbody></table>{reorderRows.length === 0 && <div className="report-empty">No reorder records match this period and category.</div>}</div></section>

      <section className="surface report-section"><div className="surface-heading"><div><h2>Unserviceable and obsolete items</h2><p>Board of Survey records and disposal values.</p></div></div><div className="table-scroll"><table className="data-table report-table"><thead><tr><th>Date</th><th>Reference</th><th>Item</th><th>Condition</th><th>Quantity</th><th>Value</th><th>Status</th></tr></thead><tbody>{surveyRows.map((record) => <tr key={record.id}><td>{new Date(record.recordedAt).toLocaleDateString("en-GB")}</td><td>{record.reference}</td><td>{record.itemCode} · {record.itemName}</td><td>{record.condition.replaceAll("-", " ")}</td><td>{record.quantity} {record.unit}</td><td>{formatCurrency(record.status === "disposed" ? record.disposedValue ?? record.value : record.value)}</td><td><StatusBadge tone={surveyTone[record.status]}>{surveyLabels[record.status]}</StatusBadge></td></tr>)}</tbody></table>{surveyRows.length === 0 && <div className="report-empty">No Board of Survey records match these filters.</div>}</div></section>

      <section className="surface report-section"><div className="surface-heading"><div><h2>Activity log</h2><p>Stock movements, requisition actions, reorder events and survey status changes.</p></div></div><div className="table-scroll"><table className="data-table report-table"><thead><tr><th>Date/time</th><th>Event</th><th>Reference</th><th>Item</th><th>Department</th><th>Quantity</th><th>Value</th><th>Officer</th><th>Status</th></tr></thead><tbody>{activityRows.map((activity) => <tr key={activity.id}><td>{new Date(activity.occurredAt).toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" })}</td><td>{activity.event}</td><td>{activity.reference}</td><td>{activity.itemId ? `${activity.itemCode} · ${activity.itemName}` : "—"}</td><td>{activity.department}</td><td>{activity.quantity || "—"}</td><td>{activity.value ? formatCurrency(activity.value) : "—"}</td><td>{activity.officer}</td><td>{activity.status}</td></tr>)}</tbody></table>{activityRows.length === 0 && <div className="report-empty">No activity matches these filters.</div>}</div></section>

      {mode === "audit" && <section className="surface report-section audit-documents-section"><div className="surface-heading"><div><h2>Attached documents</h2><p>Open invoice, waybill, requisition and survey evidence linked to records.</p></div></div><div className="table-scroll"><table className="data-table report-table"><thead><tr><th>File</th><th>Type</th><th>Linked reference</th><th>Context</th><th>Item</th><th>Department</th><th>Uploaded</th><th>Open</th></tr></thead><tbody>{filteredDocuments.map((document) => <tr key={document.id}><td>{document.fileName}</td><td>{document.mimeType}</td><td>{document.linkedReference}</td><td>{document.context}</td><td>{document.itemName}</td><td>{document.department}</td><td>{new Date(document.uploadedAt).toLocaleDateString("en-GB")}</td><td><a className="audit-document-link" href={document.previewData || openMockDocument(document.fileName, `${document.linkedReference} · ${document.context}`, document.mimeType)} target="_blank" rel="noreferrer">Open document</a></td></tr>)}</tbody></table>{filteredDocuments.length === 0 && <div className="report-empty">No attached documents match the selected filters.</div>}</div></section>}
    </div>
  </div>;
}
