"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowUpRight, ClipboardCheck } from "lucide-react";
import { useAuth } from "../../../components/AuthProvider";
import { StatusBadge } from "../../../src/components/ui/StatusBadge";
import { inventoryService, type RequisitionView } from "../../../src/lib/inventory-service";
import { formatCurrency } from "../../../src/lib/money";

export default function ApprovalQueuePage() {
  const { user } = useAuth();
  const [requests, setRequests] = useState<RequisitionView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  useEffect(() => { inventoryService.getApprovalQueue(user?.department).then(setRequests).catch(() => setError(true)).finally(() => setLoading(false)); }, [user?.department]);
  if (user?.role !== "hod") return <section className="surface placeholder-page"><h1>Access restricted</h1><p>The Head of Department reviews requests for their department.</p></section>;
  return <div className="dashboard-page approval-queue-page"><div className="page-heading"><div><p className="eyebrow-label">{user.department ?? "DEPARTMENT"}</p><h1>Approval queue</h1><p>Review quantities and make a decision on department requests.</p></div><span className="queue-count"><ClipboardCheck size={15} /> {requests.length} awaiting review</span></div>
    {error ? <section className="surface state-message error-state"><AlertTriangle size={18} />Could not load the approval queue.</section> : loading ? <section className="surface state-message" role="status">Loading approval queue...</section> : requests.length === 0 ? <section className="surface request-empty"><ClipboardCheck size={24} /><h2>All caught up</h2><p>There are no submitted requisitions waiting for your review.</p></section> : <div className="approval-card-list">{requests.map((request) => <article className="surface approval-card" key={request.id}><div className="approval-card-heading"><div><span className="approval-reference">{request.reference}</span><h2>{request.purpose || "Supply request"}</h2><p>Requested by {request.requesterName} · {new Date(request.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</p></div><StatusBadge tone="info">Submitted</StatusBadge></div><div className="approval-lines">{request.lines.map((line) => <div key={line.itemId}><span>{line.itemName} <small>{line.itemCode}</small></span><strong>{line.quantity} {line.unit}</strong><span>{formatCurrency(line.quantity * line.estimatedUnitValue)}</span></div>)}</div><footer><span>Estimated request value <strong>{formatCurrency(request.totalValue)}</strong></span><Link className="button inventory-add-button" href={`/dashboard/requisitions/${request.id}`}>Review request <ArrowUpRight size={14} /></Link></footer></article>)}</div>}
  </div>;
}
