"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createColumnHelper, type ColumnDef } from "@tanstack/react-table";
import { AlertTriangle, CalendarDays, Plus, RotateCcw, Search } from "lucide-react";
import { useAuth } from "../../../components/AuthProvider";
import { DataTable } from "../../../src/components/ui/DataTable";
import { inventoryService, type ReceiptListRecord } from "../../../src/lib/inventory-service";
import { formatCurrency } from "../../../src/lib/money";

const column = createColumnHelper<ReceiptListRecord>();
export default function ReceiptsPage() {
  const { user } = useAuth();
  const [receipts, setReceipts] = useState<ReceiptListRecord[]>([]);
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  useEffect(() => { inventoryService.getReceipts().then(setReceipts).catch(() => setError(true)).finally(() => setLoading(false)); }, []);
  const filtered = useMemo(() => receipts.filter((receipt) => {
    const date = receipt.receivedAt.slice(0, 10);
    return `${receipt.reference} ${receipt.supplier} ${receipt.invoiceNumber ?? ""} ${receipt.waybillNumber ?? ""} ${receipt.serialSearchText}`.toLowerCase().includes(search.trim().toLowerCase()) && (!dateFrom || date >= dateFrom) && (!dateTo || date <= dateTo);
  }), [receipts, search, dateFrom, dateTo]);
  const clearFilters = () => { setSearch(""); setDateFrom(""); setDateTo(""); };
  // TanStack accessor columns have different value types, so the heterogeneous array uses any.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const columns = useMemo<ColumnDef<ReceiptListRecord, any>[]>(() => [
    column.accessor("reference", { header: "Receipt", cell: (info) => <Link className="inventory-item-link" href={`/dashboard/receipts/${info.row.original.id}`}>{info.getValue()}</Link> }),
    column.accessor("supplier", { header: "Supplier" }),
    column.display({ id: "documents", header: "Invoice / waybill", cell: ({ row }) => <span className="receipt-document-cell">{row.original.invoiceNumber || "—"}<small>{row.original.waybillNumber ? `Waybill ${row.original.waybillNumber}` : "No waybill number"}</small></span> }),
    column.accessor("receivedAt", { header: "Received", cell: (info) => new Date(info.getValue()).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) }),
    column.accessor("totalQuantity", { header: "Quantity" }),
    column.accessor("costingStatus", { header: "Costing" }),
    ...(user?.role === "director-finance" ? [column.accessor("totalValue", { header: "Value", cell: (info) => formatCurrency(info.getValue()) })] : []),
    column.display({ id: "purchaseType", header: "Purchase type", cell: ({ row }) => row.original.purchaseType === "petty-cash" ? "Petty cash" : "Normal" }),
  ], [user?.role]);
  return <div className="dashboard-page receipt-list-page">
    <div className="page-heading"><div><p className="eyebrow-label">Store Management</p><h1>Goods receipts</h1><p></p></div>{(user?.role === "head-of-stores" || user?.role === "storekeeper") && <Link className="button inventory-add-button" href="/dashboard/receipts/new"><Plus size={15} /> Receive goods</Link>}</div>
    <section className="surface receipt-list-surface"><div className="department-return-filters"><label className="department-return-search"><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search invoice, waybill, receipt or serial number" aria-label="Search goods receipts" /></label><label><span><CalendarDays size={14} /> From</span><input type="date" value={dateFrom} max={dateTo || undefined} onChange={(event) => setDateFrom(event.target.value)} /></label><label><span><CalendarDays size={14} /> To</span><input type="date" value={dateTo} min={dateFrom || undefined} onChange={(event) => setDateTo(event.target.value)} /></label><button className="button button-secondary department-return-clear" type="button" onClick={clearFilters}><RotateCcw size={14} /> Clear filters</button></div>
      <div className="inventory-results-caption">{loading ? "Loading receipts..." : `${filtered.length} ${filtered.length === 1 ? "receipt" : "receipts"}`}</div>
      {error ? <div className="state-message error-state"><AlertTriangle size={18} />Could not load receipts.</div> : loading ? <div className="state-message" role="status">Loading receipts...</div> : <DataTable columns={columns} data={filtered} emptyMessage={search || dateFrom || dateTo ? "No receipts match these filters." : "No goods receipts have been recorded yet."} />}
    </section>
  </div>;
}
