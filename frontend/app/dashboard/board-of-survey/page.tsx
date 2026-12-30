"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createColumnHelper, type ColumnDef } from "@tanstack/react-table";
import { AlertTriangle, CalendarDays, Plus, RotateCcw, Search } from "lucide-react";
import { useAuth } from "../../../components/AuthProvider";
import { DataTable } from "../../../src/components/ui/DataTable";
import { StatusBadge } from "../../../src/components/ui/StatusBadge";
import { inventoryService, type BoardSurveyView } from "../../../src/lib/inventory-service";
import { formatCurrency } from "../../../src/lib/money";

const tone = { recorded: "neutral", "under-review": "warning", "approved-for-disposal": "info", disposed: "success" } as const;
const label = { recorded: "Recorded", "under-review": "Under review", "approved-for-disposal": "Approved for disposal", disposed: "Disposed" } as const;
const column = createColumnHelper<BoardSurveyView>();
export default function BoardOfSurveyPage() {
  const { user } = useAuth();
  const [records, setRecords] = useState<BoardSurveyView[]>([]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setStatus(new URLSearchParams(window.location.search).get("status") ?? "all"), 0);
    inventoryService.getBoardSurveys().then(setRecords).catch(() => setError(true)).finally(() => setLoading(false));
    return () => window.clearTimeout(timer);
  }, []);
  const filtered = useMemo(() => records.filter((record) => {
    const date = record.recordedAt.slice(0, 10);
    return `${record.reference} ${record.itemName} ${record.itemCode} ${record.reason}`.toLowerCase().includes(search.trim().toLowerCase()) && (status === "all" || (status === "unserviceable" ? record.status !== "disposed" : record.status === status)) && (!dateFrom || date >= dateFrom) && (!dateTo || date <= dateTo);
  }), [records, search, status, dateFrom, dateTo]);
  // TanStack accessor columns have different value types, so the heterogeneous array uses any.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const columns = useMemo<ColumnDef<BoardSurveyView, any>[]>(() => [
    column.accessor("reference", { header: "Survey reference", cell: ({ row, getValue }) => <Link className="inventory-item-link" href={`/dashboard/board-of-survey/${row.original.id}`}>{getValue()}</Link> }),
    column.accessor("itemName", { header: "Item", cell: ({ row, getValue }) => <span className="survey-list-item">{getValue()}<small>{row.original.itemCode}</small></span> }),
    column.accessor("condition", { header: "Condition", cell: (info) => info.getValue().replaceAll("-", " ") }),
    column.accessor("quantity", { header: "Quantity", cell: (info) => `${info.getValue()} ${info.row.original.unit}` }),
    column.accessor("originDepartment", { header: "Origin", cell: (info) => info.getValue() ?? "Central Stores" }),
    ...(user?.role === "director-finance" ? [column.accessor("value", { header: "Estimated value", cell: (info) => formatCurrency(info.getValue()) })] : []),
    column.accessor("recordedAt", { header: "Date recorded", cell: (info) => new Date(info.getValue()).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) }),
    column.display({ id: "status", header: "Status", cell: ({ row }) => <StatusBadge tone={tone[row.original.status]}>{label[row.original.status]}</StatusBadge> }),
  ], [user?.role]);
  const canRecord = user?.role === "head-of-stores";
  return <div className="dashboard-page survey-list-page"><div className="page-heading"><div><p className="eyebrow-label">Store Management</p><h1>Board of Survey</h1><p></p></div>{canRecord && <Link className="button inventory-add-button" href="/dashboard/board-of-survey/new"><Plus size={15} /> Record item</Link>}</div>
    <section className="surface survey-list-surface"><div className="survey-list-filters"><label className="survey-search"><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search reference, item or reason" aria-label="Search Board of Survey records" /></label><label className="inventory-filter"><span>Status</span><select value={status} onChange={(event) => setStatus(event.target.value)}><option value="all">All statuses</option><option value="unserviceable">Unserviceable only</option><option value="recorded">Recorded</option><option value="under-review">Under review</option><option value="approved-for-disposal">Approved for disposal</option><option value="disposed">Disposed</option></select></label><label className="inventory-filter"><span><CalendarDays size={14} /> From</span><input type="date" value={dateFrom} max={dateTo || undefined} onChange={(event) => setDateFrom(event.target.value)} /></label><label className="inventory-filter"><span><CalendarDays size={14} /> To</span><input type="date" value={dateTo} min={dateFrom || undefined} onChange={(event) => setDateTo(event.target.value)} /></label><button className="button button-secondary" type="button" onClick={() => { setSearch(""); setStatus("all"); setDateFrom(""); setDateTo(""); }}><RotateCcw size={14} /> Clear</button></div>
      <div className="inventory-results-caption">{loading ? "Loading records..." : `${filtered.length} ${filtered.length === 1 ? "record" : "records"}`}</div>
      {error ? <div className="state-message error-state"><AlertTriangle size={18} />Could not load Board of Survey records.</div> : loading ? <div className="state-message" role="status">Loading Board of Survey...</div> : <DataTable columns={columns} data={filtered} emptyMessage={search || status !== "all" || dateFrom || dateTo ? "No records match these filters." : "No unserviceable or obsolete items have been recorded."} />}
    </section>
  </div>;
}
