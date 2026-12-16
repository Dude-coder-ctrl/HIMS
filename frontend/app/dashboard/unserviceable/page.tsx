"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, ClipboardList } from "lucide-react";
import { useAuth } from "../../../components/AuthProvider";
import { StatusBadge } from "../../../src/components/ui/StatusBadge";
import { useToast } from "../../../src/components/ui/ToastProvider";
import { inventoryService, type ItemListRecord, type UnserviceableRecordView } from "../../../src/lib/inventory-service";

export default function UnserviceableRegisterPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [records, setRecords] = useState<UnserviceableRecordView[]>([]);
  const [items, setItems] = useState<ItemListRecord[]>([]);
  const [itemId, setItemId] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const reload = useCallback(() => { inventoryService.getUnserviceableRegister().then(setRecords).catch(() => setError(true)); }, []);
  useEffect(() => { reload(); if (user?.role === "head-of-stores") inventoryService.getItems().then(setItems).catch(() => setError(true)); }, [reload, user?.role]);
  const selected = items.find((item) => item.id === itemId);
  const addHeld = async () => {
    if (!user) return;
    setBusy(true);
    try { await inventoryService.recordHeldUnserviceable({ itemId, quantity, reason }, user.id); showToast("Existing store quantity moved to the unserviceable register."); setItemId(""); setQuantity(1); setReason(""); reload(); }
    catch (cause) { showToast(cause instanceof Error ? cause.message : "Could not record unserviceable stock.", "error"); }
    finally { setBusy(false); }
  };
  const allowed = user?.role === "head-of-stores" || user?.role === "director-finance" || user?.role === "internal-audit";
  if (!allowed) return <section className="surface placeholder-page"><h1>Access restricted</h1><p>The unserviceable register is available to Stores and read-only oversight roles.</p></section>;
  return <div className="dashboard-page unserviceable-page"><div className="page-heading"><div><p className="eyebrow-label">Store records</p><h1>Unserviceable Register</h1><p>Approved unserviceable quantities are kept separate from usable stock and may be listed for survey.</p></div></div>
    {user?.role === "head-of-stores" && <section className="surface held-unserviceable-form"><div><h2>Record unserviceable stock already held</h2><p>This moves the quantity out of usable stock and records its origin as Central Stores.</p></div><div className="return-line-fields"><label>Inventory item<select value={itemId} onChange={(event) => setItemId(event.target.value)}><option value="">Choose item</option>{items.map((item) => <option value={item.id} key={item.id}>{item.sku} · {item.name} ({item.quantity} usable)</option>)}</select></label><label>Quantity<input type="number" min="1" max={selected?.quantity ?? 1} step="1" value={quantity} onChange={(event) => setQuantity(Number(event.target.value))} /></label><label>Reason<textarea rows={2} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Describe its condition" /></label><button className="primary-action" type="button" disabled={busy} onClick={() => void addHeld()}>{busy ? "Recording..." : "Record in register"}</button></div></section>}
    {error ? <section className="surface state-message error-state"><AlertTriangle size={18} />Could not load the unserviceable register.</section> : records.length === 0 ? <section className="surface state-message"><ClipboardList size={18} />No unserviceable items have been approved.</section> : <div className="table-scroll surface"><table className="data-table"><thead><tr><th>Register reference</th><th>Item</th><th>Quantity</th><th>Origin</th><th>Recorded</th><th>Approved</th><th>Survey available</th><th>Status</th><th>Reason</th></tr></thead><tbody>{records.map((record) => { const status = record.disposedQuantity >= record.quantity ? "Disposed" : record.surveyReservedQuantity ? "Listed for survey" : "Approved"; return <tr key={record.id}><td>{record.reference}</td><td>{record.itemName}<small>{record.itemCode}</small></td><td>{record.quantity} {record.unit}</td><td>{record.originDepartment}</td><td>{new Date(record.recordedAt).toLocaleDateString("en-GB")}</td><td>{new Date(record.approvedAt).toLocaleDateString("en-GB")} · {record.approvedByName}</td><td>{record.availableForSurvey} {record.unit}</td><td><StatusBadge tone={record.disposedQuantity >= record.quantity ? "success" : record.surveyReservedQuantity ? "info" : "warning"}>{status}</StatusBadge></td><td>{record.reason}</td></tr>; })}</tbody></table></div>}
  </div>;
}
