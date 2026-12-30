"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Printer, RotateCcw, Search } from "lucide-react";
import { useAuth } from "../../../components/AuthProvider";
import { inventoryService } from "../../../src/lib/inventory-service";

type HeadReportMode = "purchase-requests" | "unserviceable" | "board-of-survey";
type ReportRow = { id: string; reference: string; date: string; subject: string; details: string; status: string };
const titles: Record<HeadReportMode, string> = {
  "purchase-requests": "Purchase Requests Report",
  unserviceable: "Unserviceable Register Report",
  "board-of-survey": "Board of Survey Report",
};

export function HeadOfStoresReports({ mode }: { mode: HeadReportMode }) {
  const { user } = useAuth();
  const [rows, setRows] = useState<ReportRow[]>([]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (mode === "purchase-requests") {
        const records = await inventoryService.getPurchaseRequests();
        return records.filter((record) => record.status === "approved" || record.status === "rejected").map((record): ReportRow => ({ id: record.id, reference: record.reference, date: record.reviewedAt ?? record.createdAt, subject: record.purpose, details: `${record.lines.map((line) => `${line.itemName} (${line.quantity} ${line.unit})`).join(", ")} · ${record.budgetDepartment ?? "No budget department"}`, status: record.status }));
      }
      if (mode === "unserviceable") {
        const records = await inventoryService.getUnserviceableRegister();
        return records.map((record): ReportRow => ({ id: record.id, reference: record.reference, date: record.recordedAt, subject: `${record.itemCode} · ${record.itemName}`, details: `${record.quantity} ${record.unit} · ${record.reason} · ${record.availableForSurvey} available for survey`, status: record.disposedQuantity >= record.quantity ? "disposed" : record.surveyReservedQuantity > 0 ? "in survey" : "listed" }));
      }
      const records = await inventoryService.getBoardSurveys();
      return records.filter((record) => record.status === "approved-for-disposal" || record.status === "disposed").map((record): ReportRow => ({ id: record.id, reference: record.reference, date: record.status === "disposed" ? record.disposedAt ?? record.recordedAt : record.reviewedAt ?? record.recordedAt, subject: `${record.itemCode} · ${record.itemName}`, details: `${record.quantity} ${record.unit} · ${record.condition} · ${record.reason}`, status: record.status }));
    };
    load().then((records) => { if (active) setRows(records); }).catch(() => { if (active) setError(true); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [mode]);

  const statusOptions = [...new Set(rows.map((row) => row.status))].sort();
  const filtered = useMemo(() => rows.filter((row) => {
    const date = row.date.slice(0, 10);
    const text = `${row.reference} ${row.subject} ${row.details} ${row.status}`.toLowerCase();
    return (!search || text.includes(search.trim().toLowerCase())) && (status === "all" || row.status === status) && (!dateFrom || date >= dateFrom) && (!dateTo || date <= dateTo);
  }), [rows, search, status, dateFrom, dateTo]);
  const clearFilters = () => { setSearch(""); setStatus("all"); setDateFrom(""); setDateTo(""); };

  if (user?.role !== "head-of-stores") return <section className="surface placeholder-page"><h1>Access restricted</h1></section>;
  return <div className="dashboard-page role-reports-page"><div className="page-heading"><div><p className="eyebrow-label">Reports &amp; Oversight</p><h1>{titles[mode]}</h1><p>Review Head of Stores activity for the selected filters.</p></div><button className="button button-secondary" type="button" onClick={() => window.print()}><Printer size={15} /> Print report</button></div>
    <section className="surface department-return-report"><header className="department-return-report-heading"><div><h2>{titles[mode]}</h2><p>{filtered.length} {filtered.length === 1 ? "record" : "records"}</p></div></header>
      <div className="department-return-filters"><label className="department-return-search"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search reference, item or details" aria-label={`Search ${titles[mode].toLowerCase()}`} /></label><label><span>Status</span><select value={status} onChange={(event) => setStatus(event.target.value)}><option value="all">All statuses</option>{statusOptions.map((option) => <option value={option} key={option}>{option}</option>)}</select></label><label><span>From</span><input type="date" value={dateFrom} max={dateTo || undefined} onChange={(event) => setDateFrom(event.target.value)} /></label><label><span>To</span><input type="date" value={dateTo} min={dateFrom || undefined} onChange={(event) => setDateTo(event.target.value)} /></label><button className="button button-secondary department-return-clear" type="button" onClick={clearFilters}><RotateCcw size={14} /> Clear filters</button></div>
      {error ? <div className="state-message error-state"><AlertTriangle size={18} />Could not load this report.</div> : loading ? <div className="state-message" role="status">Loading report...</div> : <div className="table-scroll"><table className="data-table"><thead><tr><th>Reference</th><th>Date</th><th>Item or purpose</th><th>Details</th><th>Status</th></tr></thead><tbody>{filtered.map((row) => <tr key={row.id}><td>{row.reference}</td><td>{new Date(row.date).toLocaleDateString("en-GB")}</td><td>{row.subject}</td><td>{row.details}</td><td>{row.status}</td></tr>)}{!filtered.length && <tr><td className="dashboard-empty-cell" colSpan={5}>No records match these filters.</td></tr>}</tbody></table></div>}
    </section>
  </div>;
}
