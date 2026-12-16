"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../../../components/AuthProvider";
import { useToast } from "../../../src/components/ui/ToastProvider";
import { StatusBadge } from "../../../src/components/ui/StatusBadge";
import { inventoryService, type ItemListRecord } from "../../../src/lib/inventory-service";
import type { PurchaseRequest } from "../../../src/types/domain";

type PurchaseRequestView = Omit<PurchaseRequest, "lines"> & { lines: (PurchaseRequest["lines"][number] & { itemName: string; unit: string })[] };
export default function PurchaseRequestsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [requests, setRequests] = useState<PurchaseRequestView[]>([]);
  const [items, setItems] = useState<ItemListRecord[]>([]);
  const [purpose, setPurpose] = useState("");
  const [itemId, setItemId] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const [list, catalog] = await Promise.all([inventoryService.getPurchaseRequests(), inventoryService.getItems()]);
    setRequests(list); setItems(catalog);
  }, []);
  useEffect(() => { const timer = window.setTimeout(() => { void load().catch(() => showToast("Could not load purchase requests.", "error")); }, 0); return () => window.clearTimeout(timer); }, [load, showToast]);
  if (user?.role !== "head-of-stores") return <section className="surface placeholder-page"><h1>Access restricted</h1><p>Purchase requests are managed by the Head of Stores.</p></section>;
  const submitRequest = async (event: React.FormEvent) => {
    event.preventDefault(); if (!user || !itemId) return;
    setBusy(true);
    try { await inventoryService.createPurchaseRequest({ requestedBy: user.id, purpose, lines: [{ itemId, quantity }] }); setPurpose(""); setItemId(""); setQuantity(1); await load(); showToast("Purchase request approved and ready for receiving."); }
    catch (error) { showToast(error instanceof Error ? error.message : "Could not submit request.", "error"); }
    finally { setBusy(false); }
  };
  return <div className="dashboard-page purchase-requests-page">
    <div className="page-heading"><div><p className="eyebrow-label">Procurement</p><h1>Purchase requests</h1><p>Requests are approved by the Head of Stores when submitted and can proceed directly to receiving.</p></div></div>
    <form className="surface purchase-request-form" onSubmit={submitRequest}><h2>Raise a purchase request</h2><label>Purpose<input required minLength={5} value={purpose} onChange={(event) => setPurpose(event.target.value)} placeholder="Reason for purchasing" /></label><div className="purchase-request-line"><label>Item<select required value={itemId} onChange={(event) => setItemId(event.target.value)}><option value="">Select an item</option>{items.map((item) => <option key={item.id} value={item.id}>{item.sku} · {item.name}</option>)}</select></label><label>Quantity<input required type="number" min="1" step="1" value={quantity} onChange={(event) => setQuantity(Number(event.target.value))} /></label></div><button className="button inventory-add-button" disabled={busy}>{busy ? "Submitting..." : "Submit approved purchase request"}</button></form>
    {requests.length === 0 ? <section className="surface state-message">No purchase requests have been recorded.</section> : requests.map((request) => <article className="surface purchase-request-card" key={request.id}><header><div><span>{request.reference}</span><h2>{request.purpose}</h2><small>{new Date(request.createdAt).toLocaleDateString("en-GB")} · {request.status}</small></div><StatusBadge tone={request.status === "approved" ? "success" : request.status === "rejected" ? "danger" : "info"}>{request.status}</StatusBadge></header>{request.lines.map((line, index) => <div className="purchase-request-row" key={`${line.itemId}-${index}`}><strong>{line.itemName}</strong><span>{line.quantity} {line.unit}</span></div>)}</article>)}
  </div>;
}
