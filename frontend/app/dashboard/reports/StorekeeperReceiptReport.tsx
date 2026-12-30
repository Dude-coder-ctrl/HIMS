"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Printer, RotateCcw, Search } from "lucide-react";
import { useAuth } from "../../../components/AuthProvider";
import { inventoryService, type ReceiptListRecord } from "../../../src/lib/inventory-service";
import { StatusBadge } from "../../../src/components/ui/StatusBadge";

export function StorekeeperReceiptReport() {
  const { user } = useAuth();
  const [records, setRecords] = useState<ReceiptListRecord[]>([]);
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => { inventoryService.getReceipts().then(setRecords).catch(() => setError(true)).finally(() => setLoading(false)); }, []);
  const filtered = useMemo(() => records.filter((record) => {
    const date = record.receivedAt.slice(0, 10);
    const text = `${record.reference} ${record.supplier} ${record.invoiceNumber ?? ""} ${record.waybillNumber ?? ""}`.toLowerCase();
    return (!search || text.includes(search.trim().toLowerCase())) && (!dateFrom || date >= dateFrom) && (!dateTo || date <= dateTo);
  }), [records, search, dateFrom, dateTo]);
  const clearFilters = () => { setSearch(""); setDateFrom(""); setDateTo(""); };

  if (user?.role !== "storekeeper" && user?.role !== "head-of-stores") return <section className="surface placeholder-page"><h1>Access restricted</h1></section>;
  return <div className="dashboard-page role-reports-page"><div className="page-heading"><div><p className="eyebrow-label">Reports &amp; Oversight</p><h1>Receipts Report</h1><p>Review received goods and receipt details.</p></div><button className="button button-secondary" type="button" onClick={() => window.print()}><Printer size={15} /> Print report</button></div>
    <section className="surface department-return-report"><header className="department-return-report-heading"><div><h2>Goods receipts</h2><p>{filtered.length} {filtered.length === 1 ? "receipt" : "receipts"}</p></div></header>
      <div className="department-return-filters"><label className="department-return-search"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search receipt, supplier or document" aria-label="Search receipts" /></label><label><span>From</span><input type="date" value={dateFrom} max={dateTo || undefined} onChange={(event) => setDateFrom(event.target.value)} /></label><label><span>To</span><input type="date" value={dateTo} min={dateFrom || undefined} onChange={(event) => setDateTo(event.target.value)} /></label><button className="button button-secondary department-return-clear" type="button" onClick={clearFilters}><RotateCcw size={14} /> Clear filters</button></div>
      {error ? <div className="state-message error-state"><AlertTriangle size={18} />Could not load receipts.</div> : loading ? <div className="state-message" role="status">Loading receipts...</div> : <div className="table-scroll"><table className="data-table"><thead><tr><th>Reference</th><th>Date</th><th>Supplier</th><th>Quantity</th><th>Received by</th><th>Purchase type</th><th>Costing</th></tr></thead><tbody>{filtered.map((record) => <tr key={record.id}><td><Link href={`/dashboard/receipts/${record.id}`}>{record.reference}</Link></td><td>{new Date(record.receivedAt).toLocaleDateString("en-GB")}</td><td>{record.supplier}</td><td>{record.totalQuantity}</td><td>{record.receivedByName}</td><td>{record.purchaseType === "petty-cash" ? "Petty cash" : "Normal"}</td><td><StatusBadge tone={record.costingStatus === "Costed" ? "success" : "warning"}>{record.costingStatus}</StatusBadge></td></tr>)}{!filtered.length && <tr><td className="dashboard-empty-cell" colSpan={7}>No receipts match these filters.</td></tr>}</tbody></table></div>}
    </section>
  </div>;
}
