"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../../../components/AuthProvider";
import { useToast } from "../../../src/components/ui/ToastProvider";
import { StatusBadge } from "../../../src/components/ui/StatusBadge";
import { inventoryService, type ItemListRecord } from "../../../src/lib/inventory-service";
import type { PurchaseRequest } from "../../../src/types/domain";
import { formatCurrency } from "../../../src/lib/money";

type PurchaseRequestView = Omit<PurchaseRequest, "lines"> & { lines: (PurchaseRequest["lines"][number] & { itemName: string; unit: string })[]; totalEstimate?: number };
export default function PurchaseRequestsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [requests, setRequests] = useState<PurchaseRequestView[]>([]);
  const [items, setItems] = useState<ItemListRecord[]>([]);
  const [purpose, setPurpose] = useState("");
  const [budgetDepartment, setBudgetDepartment] = useState("General Stores");
  const [itemId, setItemId] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [costs, setCosts] = useState<Record<string, number[]>>({});
  const [budgetRows, setBudgetRows] = useState<{ department: string; fiscalYear: number; allocated: number; spent: number; committed: number; remaining: number }[]>([]);
  const [statusFilter, setStatusFilter] = useState("all");
  const [busy, setBusy] = useState(false);
  const financeDirector = user?.role === "director-finance";
  const headOfStores = user?.role === "head-of-stores";
  const load = useCallback(async () => {
    const [list, catalog] = await Promise.all([inventoryService.getPurchaseRequests(), inventoryService.getItems()]);
    setRequests(list);
    setItems(catalog);
    setCosts(Object.fromEntries(list.map((request) => [request.id, request.lines.map((line) => line.estimatedUnitCost ?? 0)])));
    if (user?.role === "director-finance") setBudgetRows(await inventoryService.getBudgetOverview());
  }, [user?.role]);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setStatusFilter(new URLSearchParams(window.location.search).get("status") ?? "all");
      void load().catch(() => showToast("Could not load purchase requests.", "error"));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load, showToast]);
  if (!financeDirector && !headOfStores) return <section className="surface placeholder-page"><h1>Access restricted</h1><p>Purchase requests are available to the Head of Stores and Finance Director.</p></section>;
  const submitRequest = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!user || !itemId) return;
    setBusy(true);
    try { await inventoryService.createPurchaseRequest({ requestedBy: user.id, purpose, budgetDepartment, lines: [{ itemId, quantity }] }); setPurpose(""); setItemId(""); setQuantity(1); await load(); showToast("Purchase request submitted."); }
    catch (error) { showToast(error instanceof Error ? error.message : "Could not submit request.", "error"); }
    finally { setBusy(false); }
  };
  const review = async (request: PurchaseRequestView, decision: "approve" | "reject") => {
    if (!user) return;
    setBusy(true);
    try { await inventoryService.reviewPurchaseRequest(request.id, { decision, estimatedUnitCosts: costs[request.id] }, user.id); await load(); showToast(decision === "approve" ? "Purchase request approved." : "Purchase request rejected."); }
    catch (error) { showToast(error instanceof Error ? error.message : "Could not review request.", "error"); }
    finally { setBusy(false); }
  };
  const visibleRequests = requests.filter((request) => statusFilter === "all" || request.status === statusFilter);
  return <div className="dashboard-page purchase-requests-page">
    <div className="page-heading"><div><p className="eyebrow-label">Procurement</p><h1>Purchase requests</h1><p>{financeDirector ? "Enter estimated costs and approve purchase requests." : "Raise purchase requests for store replenishment."}</p></div></div>
    {headOfStores && <form className="surface purchase-request-form" onSubmit={submitRequest}><h2>Raise a purchase request</h2><label>Purpose<input required minLength={5} value={purpose} onChange={(event) => setPurpose(event.target.value)} placeholder="Reason for purchasing" /></label><label>Budget department<select value={budgetDepartment} onChange={(event) => setBudgetDepartment(event.target.value)}><option>General Stores</option><option>Computer Science</option><option>Business Administration</option></select></label><div className="purchase-request-line"><label>Item<select required value={itemId} onChange={(event) => setItemId(event.target.value)}><option value="">Select an item</option>{items.map((item) => <option key={item.id} value={item.id}>{item.sku} · {item.name}</option>)}</select></label><label>Quantity<input required type="number" min="1" step="1" value={quantity} onChange={(event) => setQuantity(Number(event.target.value))} /></label></div><button className="button inventory-add-button" disabled={busy}>{busy ? "Submitting..." : "Submit purchase request"}</button></form>}
    <label className="purchase-status-filter">Status<select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">All requests</option><option value="submitted">Pending approval</option><option value="approved">Approved</option><option value="rejected">Rejected</option></select></label>
    {visibleRequests.length === 0 ? <section className="surface state-message">No purchase requests match this status.</section> : visibleRequests.map((request) => <article className="surface purchase-request-card" key={request.id}><header><div><span>{request.reference}</span><h2>{request.purpose}</h2><small>{new Date(request.createdAt).toLocaleDateString("en-GB")} · {request.status}</small></div><StatusBadge tone={request.status === "approved" ? "success" : request.status === "rejected" ? "danger" : "info"}>{request.status}</StatusBadge></header>
      {request.lines.map((line, index) => <div className="purchase-request-row" key={`${line.itemId}-${index}`}><strong>{line.itemName}</strong><span>{line.quantity} {line.unit}</span>{financeDirector && request.status === "submitted" ? <label>Estimated unit cost (GH₵)<input type="number" min="0" step="0.01" value={costs[request.id]?.[index] ?? 0} onChange={(event) => setCosts((current) => ({ ...current, [request.id]: request.lines.map((_entry, lineIndex) => lineIndex === index ? Number(event.target.value) : (current[request.id] ?? [])[lineIndex] ?? 0) }))} /></label> : financeDirector && line.estimatedUnitCost !== undefined ? <span>{formatCurrency(line.estimatedUnitCost)} each</span> : null}</div>)}
      {financeDirector && request.status === "submitted" && <footer><div><strong>Estimated total: {formatCurrency(request.lines.reduce((sum, line, index) => sum + line.quantity * (costs[request.id]?.[index] ?? 0), 0))}</strong><small>{request.budgetDepartment} budget available: {formatCurrency(budgetRows.find((budget) => budget.department === request.budgetDepartment && budget.fiscalYear === request.fiscalYear)?.remaining ?? 0)}</small></div><div><button className="button inventory-add-button" disabled={busy} onClick={() => void review(request, "approve")}>Approve request</button><button className="button button-secondary" disabled={busy} onClick={() => void review(request, "reject")}>Reject</button></div></footer>}
    </article>)}
  </div>;
}
