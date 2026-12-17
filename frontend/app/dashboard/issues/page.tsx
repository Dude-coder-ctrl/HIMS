"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowUpRight, PackageCheck } from "lucide-react";
import { useAuth } from "../../../components/AuthProvider";
import { StatusBadge } from "../../../src/components/ui/StatusBadge";
import { inventoryService, type RequisitionView } from "../../../src/lib/inventory-service";

export default function IssueQueuePage() {
  const { user } = useAuth();
  const [requests, setRequests] = useState<RequisitionView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  useEffect(() => { inventoryService.getIssueQueue().then(setRequests).catch(() => setError(true)).finally(() => setLoading(false)); }, []);
  if (user?.role !== "head-of-stores" && user?.role !== "storekeeper") return <section className="surface placeholder-page"><h1>Access restricted</h1><p>Stores staff issue approved requisitions.</p></section>;
  return <div className="dashboard-page issue-queue-page"><div className="page-heading"><div><p className="eyebrow-label">University Store</p><h1>Issue queue</h1><p></p></div><span className="queue-count"><PackageCheck size={15} /> {requests.length} ready to issue</span></div>
    {error ? <section className="surface state-message error-state"><AlertTriangle size={18} />Could not load the issue queue.</section> : loading ? <section className="surface state-message" role="status">Loading approved requests...</section> : requests.length === 0 ? <section className="surface request-empty"><PackageCheck size={24} /><h2>No requests ready for issue</h2><p>Approved requests will appear here.</p></section> : <div className="approval-card-list">{requests.map((request) => <article className="surface approval-card" key={request.id}><div className="approval-card-heading"><div><span className="approval-reference">{request.reference}</span><h2>{request.department}</h2><p>{request.lines.length} requested {request.lines.length === 1 ? "item" : "items"} · {request.requesterName}</p></div><StatusBadge tone={request.status === "partly-issued" ? "warning" : "success"}>{request.status === "partly-issued" ? "Partly issued" : "Approved"}</StatusBadge></div><div className="issue-stock-lines">{request.lines.map((line) => { const approved = line.approvedQuantity ?? line.quantity; const issued = line.issuedQuantity ?? 0; return <div key={line.itemId}><span><strong>{line.itemName}</strong><small>{line.itemCode} · {line.purpose ?? request.purpose ?? "Purpose not recorded"}</small><small>{issued} of {approved} {line.unit} issued</small></span><span>Available <strong>{line.availableQuantity} {line.unit}</strong></span></div>; })}</div><footer><span>Requested {new Date(request.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span><Link className="button inventory-add-button" href={`/dashboard/requisitions/${request.id}`}>Prepare issue <ArrowUpRight size={14} /></Link></footer></article>)}</div>}
  </div>;
}
