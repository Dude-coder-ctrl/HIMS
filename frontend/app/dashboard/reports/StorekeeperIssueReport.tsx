"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Printer, RotateCcw, Search } from "lucide-react";
import { useAuth } from "../../../components/AuthProvider";
import { StatusBadge } from "../../../src/components/ui/StatusBadge";
import { inventoryService, type ReportTransaction } from "../../../src/lib/inventory-service";

export function StorekeeperIssueReport() {
  const { user } = useAuth();
  const [records, setRecords] = useState<ReportTransaction[]>([]);
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => { inventoryService.getCompletedIssues().then(setRecords).catch(() => setError(true)).finally(() => setLoading(false)); }, []);
  const filtered = useMemo(() => records.filter((record) => {
    const date = record.occurredAt.slice(0, 10);
    const text = [record.reference, record.departmentName, record.officerName, record.itemCode, record.itemName].join(" ").toLowerCase();
    return (!search || text.includes(search.trim().toLowerCase())) && (!dateFrom || date >= dateFrom) && (!dateTo || date <= dateTo);
  }), [records, search, dateFrom, dateTo]);
  const clearFilters = () => { setSearch(""); setDateFrom(""); setDateTo(""); };

  if (user?.role !== "storekeeper" && user?.role !== "head-of-stores") return <section className="surface placeholder-page"><h1>Access restricted</h1></section>;
  return <div className="dashboard-page role-reports-page"><div className="page-heading"><div><p className="eyebrow-label">Reports &amp; Oversight</p><h1>Completed Issue Report</h1><p>Posted issue transactions completed by Stores.</p></div><button className="button button-secondary" type="button" onClick={() => window.print()}><Printer size={15} /> Print report</button></div>
    <section className="surface department-return-report"><header className="department-return-report-heading"><div><h2>Completed issues</h2><p>{filtered.length} {filtered.length === 1 ? "item issue" : "item issues"}</p></div></header>
      <div className="department-return-filters"><label className="department-return-search"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search reference, department, item or officer" aria-label="Search completed issues" /></label><label><span>From</span><input type="date" value={dateFrom} max={dateTo || undefined} onChange={(event) => setDateFrom(event.target.value)} /></label><label><span>To</span><input type="date" value={dateTo} min={dateFrom || undefined} onChange={(event) => setDateTo(event.target.value)} /></label><button className="button button-secondary department-return-clear" type="button" onClick={clearFilters}><RotateCcw size={14} /> Clear filters</button></div>
      {error ? <div className="state-message error-state"><AlertTriangle size={18} />Could not load completed issues.</div> : loading ? <div className="state-message" role="status">Loading completed issues...</div> : <div className="table-scroll"><table className="data-table"><thead><tr><th>Reference</th><th>Issued date</th><th>Department</th><th>Item</th><th>Quantity</th><th>Issued by</th><th>Status</th></tr></thead><tbody>{filtered.map((record) => <tr key={record.id}><td>{record.reference}</td><td>{new Date(record.occurredAt).toLocaleDateString("en-GB")}</td><td>{record.departmentName}</td><td>{record.itemCode} / {record.itemName}</td><td>{record.quantity}</td><td>{record.officerName}</td><td><StatusBadge tone="success">Completed</StatusBadge></td></tr>)}{!filtered.length && <tr><td className="dashboard-empty-cell" colSpan={7}>No completed issues match these filters.</td></tr>}</tbody></table></div>}
    </section>
  </div>;
}
