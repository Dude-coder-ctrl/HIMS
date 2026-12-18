"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowUpRight, ClipboardCheck } from "lucide-react";
import { useAuth } from "../../../components/AuthProvider";
import { StatusBadge } from "../../../src/components/ui/StatusBadge";
import { inventoryService, type RequisitionView } from "../../../src/lib/inventory-service";

export default function ApprovalQueuePage() {
  const { user } = useAuth();
  const [requests, setRequests] = useState<RequisitionView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [reversals, setReversals] = useState<Awaited<ReturnType<typeof inventoryService.getReversalProposals>>>([]);
  const [reviewing, setReviewing] = useState(false);
  useEffect(() => { Promise.all([inventoryService.getApprovalQueue(), inventoryService.getReversalProposals()]).then(([queue, proposals]) => { setRequests(queue); setReversals(proposals); }).catch(() => setError(true)).finally(() => setLoading(false)); }, []);
  const reviewReversal = async (id: string, decision: "approve" | "reject") => {
    if (!user) return;
    setReviewing(true);
    try { await inventoryService.reviewReversalProposal(id, decision, user.id); setReversals((current) => current.filter((proposal) => proposal.id !== id)); }
    catch { setError(true); }
    finally { setReviewing(false); }
  };
  if (user?.role !== "head-of-stores") return <section className="surface placeholder-page"><h1>Access restricted</h1><p>The Head of Stores reviews requisitions.</p></section>;
  return <div className="dashboard-page approval-queue-page"><div className="page-heading"><div><p className="eyebrow-label">{user.department ?? "DEPARTMENT"}</p><h1>Approval queue</h1><p></p></div><span className="queue-count"><ClipboardCheck size={15} /> {requests.length} awaiting review</span></div>
    {error ? <section className="surface state-message error-state"><AlertTriangle size={18} />Could not load or update the approval queue.</section> : loading ? <section className="surface state-message" role="status">Loading approval queue...</section> : requests.length === 0 ? <section className="surface request-empty"><ClipboardCheck size={24} /><h2>All caught up</h2><p>There are no submitted requisitions waiting for your review.</p></section> : <div className="approval-card-list">{requests.map((request) => <article className="surface approval-card" key={request.id}><div className="approval-card-heading"><div><span className="approval-reference">{request.reference}</span><h2>{request.lines.length} requested {request.lines.length === 1 ? "item" : "items"}</h2><p>Requested by {request.requesterName} · {new Date(request.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</p></div><StatusBadge tone="info">Submitted</StatusBadge></div><div className="approval-lines">{request.lines.map((line) => <div key={line.itemId}><span>{line.itemName} <small>{line.itemCode} · {line.purpose ?? request.purpose ?? "Purpose not recorded"}</small></span><strong>{line.quantity} {line.unit}</strong></div>)}</div><footer><Link className="button inventory-add-button" href={`/dashboard/requisitions/${request.id}`}>Review request <ArrowUpRight size={14} /></Link></footer></article>)}</div>}
    <section className="surface reversal-review-panel"><div className="surface-heading"><div><h2>Reversal proposals</h2><p></p></div></div>{reversals.length === 0 ? <p>No reversal proposals are waiting for review.</p> : reversals.map((proposal) => <article key={proposal.id}><div><strong>{proposal.transactionReference} · {proposal.itemName}</strong><span>{proposal.quantity} units · {proposal.reason}</span></div><div className="reversal-proposal-actions"><button className="button inventory-add-button" disabled={reviewing} onClick={() => void reviewReversal(proposal.id, "approve")}>Approve reversal</button><button className="button button-secondary reversal-reject-button" disabled={reviewing} onClick={() => void reviewReversal(proposal.id, "reject")}>Reject</button></div></article>)}</section>
  </div>;
}
