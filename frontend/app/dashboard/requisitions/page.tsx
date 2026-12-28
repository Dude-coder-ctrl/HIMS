"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Plus, Search } from "lucide-react";
import { useAuth } from "../../../components/AuthProvider";
import { StatusBadge } from "../../../src/components/ui/StatusBadge";
import { inventoryService, type ItemListRecord, type RequisitionView } from "../../../src/lib/inventory-service";

const tone = { draft: "neutral", submitted: "info", approved: "success", rejected: "danger", "partly-issued": "warning", issued: "success" } as const;
const statusText = { draft: "Draft", submitted: "Submitted", approved: "Approved", rejected: "Rejected", "partly-issued": "Partly issued", issued: "Issued" } as const;
export default function MyRequisitionsPage() {
  const { user } = useAuth();
  const [requests, setRequests] = useState<RequisitionView[]>([]);
  const [items, setItems] = useState<ItemListRecord[]>([]);
  const [inventorySearch, setInventorySearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setStatusFilter(new URLSearchParams(window.location.search).get("status") ?? "all"), 0);
    if (user?.id) Promise.all([inventoryService.getMyRequisitions(user.id), inventoryService.getItems()]).then(([records, inventory]) => { setRequests(records); setItems(inventory); }).catch(() => setError(true)).finally(() => setLoading(false));
    return () => window.clearTimeout(timer);
  }, [user?.id]);
  const visibleRequests = useMemo(() => statusFilter === "all" ? requests : requests.filter((request) => statusFilter === "approved" ? ["approved", "partly-issued", "issued"].includes(request.status) : request.status === statusFilter), [requests, statusFilter]);
  if (user?.role !== "department-user") return <section className="surface placeholder-page"><h1>Access restricted</h1><p>This page shows the signed-in department user&apos;s requests.</p></section>;
  const visibleItems = items.filter((item) => `${item.sku} ${item.name} ${item.categoryName}`.toLowerCase().includes(inventorySearch.trim().toLowerCase()));
  return <div className="dashboard-page requisition-list-page"><div className="page-heading"><div><p className="eyebrow-label">{user.department ?? "DEPARTMENT"}</p><h1>Inventory &amp; Requisitions</h1><p>Browse available items and manage your department requests.</p></div><Link className="button inventory-add-button" href="/dashboard/requisitions/new"><Plus size={15} /> New requisition</Link></div>
    <section className="surface inventory-list-surface"><div className="surface-heading"><div><h2>Inventory</h2><p>Current stock available from university stores.</p></div></div><div className="inventory-filterbar"><label className="inventory-search"><Search size={16} /><input value={inventorySearch} onChange={(event) => setInventorySearch(event.target.value)} placeholder="Search by code, item or category" aria-label="Search inventory" /></label></div><div className="table-scroll"><table className="data-table"><thead><tr><th>Item code</th><th>Item</th><th>Category</th><th>On hand</th></tr></thead><tbody>{visibleItems.map((item) => <tr key={item.id}><td>{item.sku}</td><td><Link href={`/dashboard/inventory/${item.id}`}>{item.name}</Link></td><td>{item.categoryName}</td><td>{item.quantity} {item.unit}</td></tr>)}{!visibleItems.length && <tr><td className="dashboard-empty-cell" colSpan={4}>{inventorySearch ? "No inventory items match your search." : "No inventory items."}</td></tr>}</tbody></table></div></section>
    {error ? <section className="surface state-message error-state"><AlertTriangle size={18} />Could not load requisitions.</section> : loading ? <section className="surface state-message" role="status">Loading requisitions...</section> : requests.length === 0 ? <section className="surface request-empty"><h2>No requisitions yet</h2><p>Create a request for supplies from the university store.</p><Link className="button inventory-add-button" href="/dashboard/requisitions/new"><Plus size={15} /> New requisition</Link></section> : <>
      <label className="requisition-status-filter">Status<select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">All requests</option><option value="draft">Draft</option><option value="submitted">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option></select></label>
      <div className="requisition-card-list">
        {visibleRequests.map((request) => <Link className="surface requisition-list-card" href={`/dashboard/requisitions/${request.id}`} key={request.id}><div className="requisition-list-main"><div><strong>{request.reference}</strong><p>{request.lines.map((line) => line.itemName + ": " + (line.purpose ?? "Purpose not recorded")).join(" · ")}</p></div><StatusBadge tone={tone[request.status]}>{statusText[request.status]}</StatusBadge></div><div className="requisition-list-meta"><span>{new Date(request.createdAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}</span><span>{request.lines.length} {request.lines.length === 1 ? "line" : "lines"}</span></div>{request.rejectionReason && <p className="rejection-reason-note">Reason: {request.rejectionReason}</p>}</Link>)}
        {!visibleRequests.length && <section className="surface state-message">No requests match this status.</section>}
      </div>
    </>}
  </div>;
}
