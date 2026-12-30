"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createColumnHelper, type ColumnDef } from "@tanstack/react-table";
import { AlertTriangle, Archive, CalendarDays, CheckCircle2, ClipboardCheck, ClipboardList, RotateCcw, Search } from "lucide-react";
import { useAuth } from "../../../components/AuthProvider";
import { DataTable } from "../../../src/components/ui/DataTable";
import { StatusBadge } from "../../../src/components/ui/StatusBadge";
import { useToast } from "../../../src/components/ui/ToastProvider";
import { inventoryService, type ItemListRecord, type UnserviceableRecordView } from "../../../src/lib/inventory-service";

type RegisterStatus = "approved" | "listed" | "disposed";
const column = createColumnHelper<UnserviceableRecordView>();

function getRegisterStatus(record: UnserviceableRecordView): { key: RegisterStatus; label: string; tone: "success" | "info" | "warning" } {
  if (record.disposedQuantity >= record.quantity) return { key: "disposed", label: "Disposed", tone: "success" };
  if (record.surveyReservedQuantity > 0) return { key: "listed", label: "Listed for survey", tone: "info" };
  return { key: "approved", label: "Approved", tone: "warning" };
}

function formatDate(value: string) {
  return new Date(value).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

export default function UnserviceableRegisterPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [records, setRecords] = useState<UnserviceableRecordView[]>([]);
  const [items, setItems] = useState<ItemListRecord[]>([]);
  const [itemId, setItemId] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [reason, setReason] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const reload = useCallback(() => {
    setLoading(true);
    setError(false);
    return inventoryService.getUnserviceableRegister().then(setRecords).catch(() => setError(true)).finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    void reload();
    if (user?.role === "head-of-stores") inventoryService.getItems().then(setItems).catch(() => setError(true));
  }, [reload, user?.role]);

  const selected = items.find((item) => item.id === itemId);
  const summary = useMemo(() => ({
    entries: records.length,
    available: records.filter((record) => record.availableForSurvey > 0).length,
    listed: records.filter((record) => getRegisterStatus(record).key === "listed").length,
    disposed: records.filter((record) => getRegisterStatus(record).key === "disposed").length,
  }), [records]);
  const filteredRecords = useMemo(() => records.filter((record) => {
    const query = search.trim().toLowerCase();
    const matchesSearch = !query || `${record.reference} ${record.itemName} ${record.itemCode} ${record.originDepartment} ${record.reason} ${record.approvedByName}`.toLowerCase().includes(query);
    const matchesStatus = statusFilter === "all" || getRegisterStatus(record).key === statusFilter;
    const date = record.recordedAt.slice(0, 10);
    return matchesSearch && matchesStatus && (!dateFrom || date >= dateFrom) && (!dateTo || date <= dateTo);
  }), [records, search, statusFilter, dateFrom, dateTo]);

  // The table columns use different value types, so the heterogeneous array uses any.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const columns = useMemo<ColumnDef<UnserviceableRecordView, any>[]>(() => [
    column.accessor("reference", { header: "Register reference", cell: (info) => <span className="unserviceable-reference">{info.getValue()}</span> }),
    column.accessor("itemName", { header: "Inventory item", cell: ({ row, getValue }) => <span className="unserviceable-item-cell"><strong>{getValue()}</strong><small>{row.original.itemCode}</small></span> }),
    column.accessor("quantity", { header: "Quantity", cell: ({ row, getValue }) => <strong className="unserviceable-quantity">{getValue()} {row.original.unit}</strong> }),
    column.accessor("originDepartment", { header: "Origin" }),
    column.accessor("recordedAt", { header: "Recorded", cell: (info) => formatDate(info.getValue()) }),
    column.accessor("approvedAt", { header: "Approved by", cell: ({ row, getValue }) => <span className="unserviceable-approval-cell"><time>{formatDate(getValue())}</time><small>{row.original.approvedByName}</small></span> }),
    column.accessor("availableForSurvey", { header: "Available for survey", cell: ({ row, getValue }) => `${getValue()} ${row.original.unit}` }),
    column.display({ id: "status", header: "Status", cell: ({ row }) => { const status = getRegisterStatus(row.original); return <StatusBadge tone={status.tone}>{status.label}</StatusBadge>; } }),
    column.accessor("reason", { header: "Reason", cell: (info) => <span className="unserviceable-reason-cell">{info.getValue()}</span> }),
  ], []);

  const addHeld = async () => {
    if (!user) return;
    setBusy(true);
    try {
      await inventoryService.recordHeldUnserviceable({ itemId, quantity, reason }, user.id);
      showToast("Existing store quantity moved to the unserviceable register.");
      setItemId(""); setQuantity(1); setReason("");
      await reload();
    } catch (cause) {
      showToast(cause instanceof Error ? cause.message : "Could not record unserviceable stock.", "error");
    } finally {
      setBusy(false);
    }
  };

  const allowed = user?.role === "head-of-stores" || user?.role === "director-finance" || user?.role === "internal-audit";
  if (!allowed) return <section className="surface placeholder-page"><h1>Access restricted</h1><p>The unserviceable register is available to Stores and read-only oversight roles.</p></section>;

  const canRecord = Boolean(selected && itemId && quantity > 0 && quantity <= selected.quantity && reason.trim().length >= 5 && !busy);

  return <div className="dashboard-page unserviceable-page">
    <div className="page-heading unserviceable-heading">
      <div><p className="eyebrow-label">Store management / asset control</p><h1>Unserviceable Register</h1><p>Track approved items held outside usable stock, their survey availability and final disposal status.</p></div>
      <div className="unserviceable-register-mark"><span><Archive size={18} /></span><div><strong>Controlled register</strong><small>Approved stock records</small></div></div>
    </div>

    <section className="unserviceable-summary-grid" aria-label="Register summary">
      <article><span className="unserviceable-summary-icon summary-violet"><Archive size={17} /></span><div><small>Total entries</small><strong>{summary.entries}</strong><span>approved records</span></div></article>
      <article><span className="unserviceable-summary-icon summary-blue"><ClipboardList size={17} /></span><div><small>Available for survey</small><strong>{summary.available}</strong><span>entries with balance</span></div></article>
      <article><span className="unserviceable-summary-icon summary-amber"><ClipboardCheck size={17} /></span><div><small>Listed for survey</small><strong>{summary.listed}</strong><span>entries in review process</span></div></article>
      <article><span className="unserviceable-summary-icon summary-green"><CheckCircle2 size={17} /></span><div><small>Fully disposed</small><strong>{summary.disposed}</strong><span>completed entries</span></div></article>
    </section>

    {user?.role === "head-of-stores" && <section className="surface held-unserviceable-form">
      <header className="unserviceable-section-heading"><span><Archive size={17} /></span><div><h2>Record stock already held</h2><p>Move unusable stock from Central Stores into this controlled register.</p></div></header>
      <div className="unserviceable-form-grid">
        <label>Inventory item<select value={itemId} onChange={(event) => setItemId(event.target.value)}><option value="">Choose an item</option>{items.map((item) => <option value={item.id} key={item.id}>{item.sku} · {item.name} ({item.quantity} usable)</option>)}</select><small>Select an item with usable stock available.</small></label>
        <label>Quantity<input type="number" min="1" max={selected?.quantity ?? 1} step="1" value={quantity} onChange={(event) => setQuantity(Number(event.target.value))} /><small>{selected ? `${selected.quantity} ${selected.unit} currently usable` : "Choose an item to view available stock."}</small></label>
        <label className="unserviceable-reason-field">Reason<textarea rows={2} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Describe the item's condition and why it cannot be used." /><small>Enter at least five characters.</small></label>
        <div className="unserviceable-form-action"><span>Quantity will be removed from usable stock.</span><button className="primary-action" type="button" disabled={!canRecord} onClick={() => void addHeld()}>{busy ? "Recording..." : <><Archive size={15} /> Record stock</>}</button></div>
      </div>
    </section>}

    <section className="surface unserviceable-list-panel">
      <header className="unserviceable-list-heading"><div><h2>Register entries</h2><p>Search, review and track approved unserviceable stock.</p></div><span className="unserviceable-entry-count">{loading ? "Loading..." : `${filteredRecords.length} ${filteredRecords.length === 1 ? "entry" : "entries"}`}</span></header>
      <div className="unserviceable-filters">
        <label className="unserviceable-search"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search reference, item or reason" aria-label="Search unserviceable register" /></label>
        <label className="unserviceable-status-filter"><span>Status</span><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">All statuses</option><option value="approved">Approved</option><option value="listed">Listed for survey</option><option value="disposed">Disposed</option></select></label>
        <label className="unserviceable-status-filter"><span><CalendarDays size={14} /> From</span><input type="date" value={dateFrom} max={dateTo || undefined} onChange={(event) => setDateFrom(event.target.value)} /></label>
        <label className="unserviceable-status-filter"><span><CalendarDays size={14} /> To</span><input type="date" value={dateTo} min={dateFrom || undefined} onChange={(event) => setDateTo(event.target.value)} /></label>
        <button className="button button-secondary" type="button" onClick={() => { setSearch(""); setStatusFilter("all"); setDateFrom(""); setDateTo(""); }}><RotateCcw size={14} /> Clear</button>
      </div>
      {error ? <div className="state-message error-state"><AlertTriangle size={18} />Could not load the unserviceable register. <button type="button" onClick={() => void reload()}>Try again</button></div> : loading ? <div className="state-message" role="status">Loading unserviceable records...</div> : <DataTable columns={columns} data={filteredRecords} emptyMessage={search || statusFilter !== "all" || dateFrom || dateTo ? "No entries match these filters." : "No unserviceable items have been approved."} />}
    </section>
  </div>;
}
