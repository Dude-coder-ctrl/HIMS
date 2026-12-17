"use client";

import { useEffect, useState } from "react";
import { CalendarClock, Check, Clock3, Plus } from "lucide-react";
import { useAuth } from "../../../components/AuthProvider";
import { StatusBadge } from "../../../src/components/ui/StatusBadge";
import { useToast } from "../../../src/components/ui/ToastProvider";
import { inventoryService, type ItemListRecord, type ReorderView } from "../../../src/lib/inventory-service";

const today = () => new Date().toISOString().slice(0, 10);
export default function ReorderTrackingPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [items, setItems] = useState<ItemListRecord[]>([]);
  const [records, setRecords] = useState<ReorderView[]>([]);
  const [itemId, setItemId] = useState("");
  const [quantityOverride, setQuantityOverride] = useState<number | null>(null);
  const [requestedAt, setRequestedAt] = useState(today());
  const [deliveryDates, setDeliveryDates] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [saving, setSaving] = useState(false);
  const selectedItem = items.find((item) => item.id === itemId);
  const suggestedQuantity = selectedItem ? Math.max(1, Math.max(selectedItem.minimumQuantity ?? 0, selectedItem.reorderLevel ?? 0) - selectedItem.quantity) : 1;
  const quantity = quantityOverride ?? suggestedQuantity;
  const load = async () => { setLoading(true); setError(false); try { const [catalog, reorders] = await Promise.all([inventoryService.getItems(), inventoryService.getReorders()]); setItems(catalog); setRecords(reorders); } catch { setError(true); showToast("Could not load Request Tracking records.", "error"); } finally { setLoading(false); } };
  useEffect(() => {
    let active = true;
    const queryTimer = window.setTimeout(() => { if (active) setItemId(new URLSearchParams(window.location.search).get("itemId") ?? ""); }, 0);
    Promise.all([inventoryService.getItems(), inventoryService.getReorders()]).then(([catalog, reorders]) => { if (active) { setItems(catalog); setRecords(reorders); } }).catch(() => { if (active) { setError(true); showToast("Could not load Request Tracking records.", "error"); } }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; window.clearTimeout(queryTimer); };
  }, [showToast]);
  const setItem = (nextId: string) => {
    setItemId(nextId);
    setQuantityOverride(null);
  };
  const create = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!itemId) { showToast("Choose an item to reorder.", "error"); return; }
    setSaving(true);
    try { await inventoryService.createReorderRequest({ itemId, quantity, requestedAt }, user?.id ?? "USR-001"); await load(); showToast("Request added to tracking."); setItemId(""); setQuantityOverride(null); }
    catch (error) { showToast(error instanceof Error ? error.message : "Could not create request tracking record.", "error"); }
    finally { setSaving(false); }
  };
  const markDelivered = async (record: ReorderView) => {
    try { await inventoryService.markReorderDelivered(record.id, deliveryDates[record.id] || today(), user?.id ?? "USR-001"); await load(); showToast(`${record.reference} marked delivered.`); }
    catch (error) { showToast(error instanceof Error ? error.message : "Could not update delivery date.", "error"); }
  };
  if (user?.role !== "head-of-stores" && user?.role !== "storekeeper") return <section className="surface placeholder-page"><h1>Access restricted</h1><p>Only Stores staff manage Request Tracking.</p></section>;

  return (
    <div className="dashboard-page reorder-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow-label">University Store</p>
          <h1>Request Tracking</h1>
          <p>Record supplier reorder requests and monitor delivery progress.</p>
        </div>
      </div>

      <form className="surface reorder-create-form" onSubmit={create}>
        <div className="surface-heading reorder-section-heading">
          <div>
            <h2>Record a reorder request</h2>
            <p>Choose an item, set a quantity and record the request date.</p>
          </div>
          <span className="reorder-heading-icon" aria-hidden="true"><CalendarClock size={21} /></span>
        </div>
        <div className="reorder-form-grid">
          <label>
            <span>Item</span>
            <select required value={itemId} onChange={(event) => setItem(event.target.value)}>
              <option value="">Select item</option>
              {items.map((item) => <option value={item.id} key={item.id}>{item.sku} &middot; {item.name} ({item.quantity} {item.unit})</option>)}
            </select>
          </label>
          <label>
            <span>Quantity requested</span>
            <input type="number" min="1" step="1" required value={quantity} onChange={(event) => setQuantityOverride(Number(event.target.value))} />
          </label>
          <label>
            <span>Date requested</span>
            <input type="date" required value={requestedAt} onChange={(event) => setRequestedAt(event.target.value)} />
          </label>
          <div className="reorder-lead-preview">
            <span>Expected lead time</span>
            <strong>{selectedItem?.leadTimeDays === undefined ? "Not set" : selectedItem.leadTimeDays + " days"}</strong>
          </div>
        </div>
        <div className="reorder-form-footer">
          {selectedItem && <small className="reorder-stock-summary">Current balance: {selectedItem.quantity} {selectedItem.unit} &middot; Reorder point: {selectedItem.reorderLevel ?? "Not set"} &middot; Minimum: {selectedItem.minimumQuantity ?? "Not set"}</small>}
          <button className="primary-action" type="submit" disabled={saving || loading}><Plus size={16} /> {saving ? "Saving..." : "Add to tracking"}</button>
        </div>
      </form>

      <section className="surface reorder-records">
        <div className="surface-heading reorder-section-heading">
          <div>
            <h2>Delivery tracking</h2>
            <p>Compare expected arrival dates with delivery outcomes.</p>
          </div>
          <span className="reorder-record-count">{records.length} {records.length === 1 ? "record" : "records"}</span>
        </div>
        {error ? <div className="state-message error-state" role="alert">Could not load Request Tracking records. <button type="button" className="button" onClick={() => void load()}>Try again</button></div>
          : loading ? <div className="state-message" role="status">Loading reorder records...</div>
            : records.length === 0 ? <div className="state-message">No requests have been tracked yet.</div>
              : <div className="reorder-record-list">
                {records.map((record) => {
                  const variance = record.actualDays !== undefined && record.expectedLeadTimeDays !== undefined ? record.actualDays - record.expectedLeadTimeDays : undefined;
                  const deliveredLate = variance !== undefined && variance > 0;
                  const status = record.deliveredAt ? deliveredLate ? "Delivered late" : "Delivered" : record.overdue ? "Overdue" : "In transit";
                  const badgeTone = record.overdue || deliveredLate ? "danger" : record.deliveredAt ? "success" : "info";
                  const actualLabel = record.actualDays === undefined
                    ? record.deliveredAt ? "\u2014" : "Pending"
                    : String(record.actualDays) + " days" + (variance === undefined ? "" : variance > 0 ? " \u00b7 " + variance + " late" : variance < 0 ? " \u00b7 " + Math.abs(variance) + " early" : " \u00b7 on time");

                  return (
                    <article className="reorder-record-row" key={record.id}>
                      <header className="reorder-record-heading">
                        <div className="reorder-item-primary">
                          <span className="reorder-record-ref">{record.reference}</span>
                          <strong>{record.itemName}</strong>
                          <small>{record.itemCode} &middot; {record.quantity} {record.unit} requested</small>
                        </div>
                        <div className="reorder-status-action">
                          <StatusBadge tone={badgeTone}>{status}</StatusBadge>
                          {!record.deliveredAt && <div className="reorder-delivery-action">
                            <label className="reorder-delivery-date">
                              <span>Delivery date</span>
                              <input aria-label={"Delivery date for " + record.reference} type="date" min={record.requestedAt.slice(0, 10)} value={deliveryDates[record.id] ?? today()} onChange={(event) => setDeliveryDates((current) => ({ ...current, [record.id]: event.target.value }))} />
                            </label>
                            <button type="button" aria-label={"Mark " + record.reference + " delivered"} onClick={() => void markDelivered(record)}><Check size={16} /> Delivered</button>
                          </div>}
                        </div>
                      </header>
                      <dl className="reorder-record-metrics">
                        <div><dt>Date requested</dt><dd>{new Date(record.requestedAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}</dd></div>
                        <div><dt>Expected</dt><dd>{record.expectedLeadTimeDays === undefined ? "Lead time not set" : record.expectedLeadTimeDays + " days \u00b7 " + new Date(record.expectedDeliveryAt!).toLocaleDateString("en-GB", { day: "2-digit", month: "short" })}</dd></div>
                        <div><dt>Date delivered</dt><dd>{record.deliveredAt ? new Date(record.deliveredAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "Pending"}</dd></div>
                        <div><dt>Actual vs expected</dt><dd>{actualLabel}</dd></div>
                      </dl>
                    </article>
                  );
                })}
              </div>}
      </section>

      <div className="reorder-explainer"><Clock3 size={16} /><span>Overdue flags appear after the expected delivery date. Items without a configured lead time show "Lead time not set" and are not automatically flagged overdue.</span></div>
    </div>
  );
}