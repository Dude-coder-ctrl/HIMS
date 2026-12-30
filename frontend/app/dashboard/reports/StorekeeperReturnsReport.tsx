"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Printer, RotateCcw, Search } from "lucide-react";
import { useAuth } from "../../../components/AuthProvider";
import { inventoryService, type DepartmentReturnView } from "../../../src/lib/inventory-service";

export function StorekeeperReturnsReport() {
  const { user } = useAuth();
  const [records, setRecords] = useState<DepartmentReturnView[]>([]);
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    inventoryService.getDepartmentReturns().then(setRecords)
      .catch(() => setError(true)).finally(() => setLoading(false));
  }, []);
  const filtered = useMemo(() => records.flatMap((record) => record.lines
    .filter((line) => line.status === "approved")
    .map((line) => ({ record, line, date: line.reviewedAt ?? record.submittedAt }))
    .filter(({ record, line, date }) => {
      const dateValue = date.slice(0, 10);
      const text = `${record.reference} ${record.department} ${line.itemCode} ${line.itemName} ${line.reviewedByName ?? line.reviewedBy ?? ""}`.toLowerCase();
      return (!search || text.includes(search.trim().toLowerCase())) && (!dateFrom || dateValue >= dateFrom) && (!dateTo || dateValue <= dateTo);
    })), [records, search, dateFrom, dateTo]);
  const clearFilters = () => { setSearch(""); setDateFrom(""); setDateTo(""); };

  if (user?.role !== "storekeeper" && user?.role !== "head-of-stores") return <section className="surface placeholder-page"><h1>Access restricted</h1></section>;
  return <div className="dashboard-page role-reports-page"><div className="page-heading"><div><p className="eyebrow-label">Reports &amp; Oversight</p><h1>Department Returns Report</h1><p>Returns received into stock through Stores operations.</p></div><button className="button button-secondary" type="button" onClick={() => window.print()}><Printer size={15} /> Print report</button></div>
    <section className="surface department-return-report"><header className="department-return-report-heading"><div><h2>Returns received into stock</h2><p>{filtered.length} {filtered.length === 1 ? "item" : "items"} received by Stores</p></div></header>
      <div className="department-return-filters"><label className="department-return-search"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search reference, department, item or officer" aria-label="Search received returns" /></label><label><span>From</span><input type="date" value={dateFrom} max={dateTo || undefined} onChange={(event) => setDateFrom(event.target.value)} /></label><label><span>To</span><input type="date" value={dateTo} min={dateFrom || undefined} onChange={(event) => setDateTo(event.target.value)} /></label><button className="button button-secondary department-return-clear" type="button" onClick={clearFilters}><RotateCcw size={14} /> Clear filters</button></div>
      {error ? <div className="state-message error-state"><AlertTriangle size={18} />Could not load received returns.</div> : loading ? <div className="state-message" role="status">Loading received returns...</div> : <div className="table-scroll"><table className="data-table"><thead><tr><th>Reference</th><th>Received date</th><th>Department</th><th>Item</th><th>Quantity</th><th>Received by</th></tr></thead><tbody>{filtered.map(({ record, line, date }) => <tr key={`${record.id}-${line.id}`}><td>{record.reference}</td><td>{new Date(date).toLocaleDateString("en-GB")}</td><td>{record.department}</td><td>{line.itemCode} / {line.itemName}</td><td>{line.quantity} {line.unit}</td><td>{line.reviewedByName ?? "Stores"}</td></tr>)}{!filtered.length && <tr><td className="dashboard-empty-cell" colSpan={6}>No completed store return operations match these filters.</td></tr>}</tbody></table></div>}
    </section>
  </div>;
}
