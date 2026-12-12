"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Plus } from "lucide-react";
import { useAuth } from "../../../components/AuthProvider";
import { StatusBadge } from "../../../src/components/ui/StatusBadge";
import { inventoryService, type RequisitionView } from "../../../src/lib/inventory-service";
import { formatCurrency } from "../../../src/lib/money";

const tone = { draft: "neutral", submitted: "info", approved: "success", rejected: "danger", "partly-issued": "warning", issued: "success" } as const;
const statusText = { draft: "Draft", submitted: "Submitted", approved: "Approved", rejected: "Rejected", "partly-issued": "Partly issued", issued: "Issued" } as const;
export default function MyRequisitionsPage() {
  const { user } = useAuth();
  const [requests, setRequests] = useState<RequisitionView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  useEffect(() => { if (user?.id) inventoryService.getMyRequisitions(user.id).then(setRequests).catch(() => setError(true)).finally(() => setLoading(false)); }, [user?.id]);
  if (user?.role !== "department-user") return <section className="surface placeholder-page"><h1>Access restricted</h1><p>This page shows the signed-in department user&apos;s requests.</p></section>;
  return <div className="dashboard-page requisition-list-page"><div className="page-heading"><div><p className="eyebrow-label">{user.department ?? "DEPARTMENT"}</p><h1>My requisitions</h1><p>Track requests from draft through approval and issue.</p></div><Link className="button inventory-add-button" href="/dashboard/requisitions/new"><Plus size={15} /> New requisition</Link></div>
    {error ? <section className="surface state-message error-state"><AlertTriangle size={18} />Could not load requisitions.</section> : loading ? <section className="surface state-message" role="status">Loading requisitions...</section> : requests.length === 0 ? <section className="surface request-empty"><h2>No requisitions yet</h2><p>Create a request for supplies from the university store.</p><Link className="button inventory-add-button" href="/dashboard/requisitions/new"><Plus size={15} /> New requisition</Link></section> : <div className="requisition-card-list">{requests.map((request) => <Link className="surface requisition-list-card" href={`/dashboard/requisitions/${request.id}`} key={request.id}><div className="requisition-list-main"><div><strong>{request.reference}</strong><p>{request.purpose || "Supply request"}</p></div><StatusBadge tone={tone[request.status]}>{statusText[request.status]}</StatusBadge></div><div className="requisition-list-meta"><span>{new Date(request.createdAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}</span><span>{request.lines.length} {request.lines.length === 1 ? "line" : "lines"}</span><strong>{formatCurrency(request.totalValue)}</strong></div>{request.rejectionReason && <p className="rejection-reason-note">Reason: {request.rejectionReason}</p>}</Link>)}</div>}
  </div>;
}
