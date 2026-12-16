"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Check, Printer, X } from "lucide-react";
import { useAuth } from "../../../../components/AuthProvider";
import { StatusBadge } from "../../../../src/components/ui/StatusBadge";
import { useToast } from "../../../../src/components/ui/ToastProvider";
import { inventoryService, type RequisitionView } from "../../../../src/lib/inventory-service";

const statusTone = { draft: "neutral", submitted: "info", approved: "success", rejected: "danger", "partly-issued": "warning", issued: "success" } as const;
const statusLabel = { draft: "Draft", submitted: "Submitted", approved: "Approved", rejected: "Rejected", "partly-issued": "Partly issued", issued: "Issued" } as const;
export default function RequisitionDetailPage() {
  const params = useParams<{ requisitionId: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const { showToast } = useToast();
  const [request, setRequest] = useState<RequisitionView | null>(null);
  const [vouchers, setVouchers] = useState<{ id: string; reference: string; issuedAt: string; receivedAt?: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [approvedQuantities, setApprovedQuantities] = useState<number[]>([]);
  const [rejectionReason, setRejectionReason] = useState("");
  const [receivingOfficer, setReceivingOfficer] = useState("");
  const [issueQuantities, setIssueQuantities] = useState<number[]>([]);
  const [serialTexts, setSerialTexts] = useState<string[]>([]);
  const load = async () => {
    setLoading(true); setLoadError(false);
    try {
    const [record, issuedVouchers] = await Promise.all([inventoryService.getRequisition(params.requisitionId), inventoryService.getIssueVouchersForRequisition(params.requisitionId)]);
    setRequest(record);
    setApprovedQuantities(record?.lines.map((line) => line.approvedQuantity ?? line.quantity) ?? []);
    setIssueQuantities(record?.lines.map((line) => Math.max(0, Math.min((line.approvedQuantity ?? line.quantity) - (line.issuedQuantity ?? 0), line.availableQuantity))) ?? []);
      setSerialTexts(record?.lines.map(() => "") ?? []);
    setVouchers(issuedVouchers);
    } catch { setLoadError(true); showToast("Could not load this requisition.", "error"); }
    finally { setLoading(false); }
  };
  useEffect(() => {
    let active = true;
    Promise.all([inventoryService.getRequisition(params.requisitionId), inventoryService.getIssueVouchersForRequisition(params.requisitionId)]).then(([record, issuedVouchers]) => {
      if (!active) return;
      setRequest(record);
      setApprovedQuantities(record?.lines.map((line) => line.approvedQuantity ?? line.quantity) ?? []);
      setIssueQuantities(record?.lines.map((line) => Math.max(0, Math.min((line.approvedQuantity ?? line.quantity) - (line.issuedQuantity ?? 0), line.availableQuantity))) ?? []);
      setSerialTexts(record?.lines.map(() => "") ?? []);
      setVouchers(issuedVouchers);
    }).catch(() => { if (active) { setLoadError(true); showToast("Could not load this requisition.", "error"); } }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [params.requisitionId, showToast]);
  if (loading) return <div className="route-loading" role="status">Loading requisition...</div>;
  if (loadError) return <section className="surface placeholder-page"><h1>Could not load requisition</h1><button type="button" className="button" onClick={() => void load()}>Try again</button></section>;
  if (!request) return <section className="surface placeholder-page"><h1>Requisition not found</h1><Link href="/dashboard/requisitions">Return to requisitions</Link></section>;
  const canReview = user?.role === "head-of-stores" && request.status === "submitted";
  const canIssue = (user?.role === "head-of-stores" || user?.role === "storekeeper") && (request.status === "approved" || request.status === "partly-issued");
  const canView = user?.role === "head-of-stores" || user?.role === "storekeeper" || user?.id === request.requesterId;
  if (!canView) return <section className="surface placeholder-page"><h1>Access restricted</h1><p>You cannot view this requisition.</p></section>;

  const review = async (decision: "approve" | "reject") => {
    setSaving(true);
    try {
      await inventoryService.reviewRequisition(request.id, { decision, approvedQuantities, reason: rejectionReason }, user?.id ?? "USR-003");
      showToast(decision === "approve" ? "Requisition approved and sent to the store." : "Requisition rejected.");
      await load();
    } catch (error) { showToast(error instanceof Error ? error.message : "Could not update requisition.", "error"); }
    finally { setSaving(false); }
  };
  const submitDraft = async () => {
    setSaving(true);
    try { await inventoryService.submitDraftRequisition(request.id, user?.id ?? ""); showToast("Draft submitted to the Head of Stores."); await load(); }
    catch (error) { showToast(error instanceof Error ? error.message : "Could not submit this draft.", "error"); }
    finally { setSaving(false); }
  };
  const issue = async () => {
    setSaving(true);
    try {
      const voucher = await inventoryService.issueRequisition(request.id, issueQuantities.map((quantity, index) => ({ quantity, serialNumbers: serialTexts[index].split(/[\n,;]/).map((value) => value.trim()).filter(Boolean) })), receivingOfficer, user?.id ?? "USR-001");
      showToast("Issue posted. The issue voucher is ready to print.");
      router.push(`/dashboard/vouchers/${voucher.id}`);
    } catch (error) { showToast(error instanceof Error ? error.message : "Could not issue these items.", "error"); }
    finally { setSaving(false); }
  };
  const confirmReceipt = async (voucherId: string) => {
    if (!user) return;
    setSaving(true);
    try { await inventoryService.confirmIssueVoucherReceipt(voucherId, user.id); showToast("Receipt confirmed."); await load(); }
    catch (error) { showToast(error instanceof Error ? error.message : "Could not confirm receipt.", "error"); }
    finally { setSaving(false); }
  };
  const navBack = user?.role === "head-of-stores" ? (request.status === "submitted" ? "/dashboard/approvals" : "/dashboard/issues") : user?.role === "storekeeper" ? "/dashboard/issues" : "/dashboard/requisitions";
  return <div className="dashboard-page requisition-detail-page"><Link className="back-link" href={navBack}><ArrowLeft size={15} /> Back to {user?.role === "head-of-stores" ? (request.status === "submitted" ? "approval queue" : "issue queue") : user?.role === "storekeeper" ? "issue queue" : "my requisitions"}</Link>
    <div className="page-heading"><div><p className="eyebrow-label">Requisition</p><h1>{request.reference}</h1><p>{request.department} · Requested by {request.requesterName} · {new Date(request.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}</p></div><StatusBadge tone={statusTone[request.status]}>{statusLabel[request.status]}</StatusBadge></div>
    {request.purpose && <section className="surface requisition-purpose-panel"><span>Purpose</span><p>{request.purpose}</p></section>}
    <section className="surface requisition-detail-lines"><div className="surface-heading"><div><h2>Requested items</h2><p>Requested quantities and current fulfillment.</p></div></div><div className="table-scroll"><table className="data-table"><thead><tr><th>Item</th><th>Requested</th><th>Approved</th><th>Issued</th></tr></thead><tbody>{request.lines.map((line) => <tr key={line.itemId}><td><strong>{line.itemName}</strong><small className="receipt-line-subtitle">{line.itemCode}</small></td><td>{line.quantity} {line.unit}</td><td>{line.approvedQuantity ?? (request.status === "submitted" || request.status === "rejected" || request.status === "draft" ? "—" : line.quantity)} {line.approvedQuantity !== undefined ? line.unit : ""}</td><td>{line.issuedQuantity ?? 0} {line.unit}</td></tr>)}</tbody></table></div></section>
    {request.rejectionReason && <section className="surface rejection-reason-panel"><strong>Rejection reason</strong><p>{request.rejectionReason}</p></section>}

    {user?.id === request.requesterId && request.status === "draft" && <section className="surface requisition-action-panel"><div className="surface-heading"><div><h2>Draft requisition</h2><p>Submit this draft when it is ready for approval.</p></div><button className="primary-action" type="button" disabled={saving} onClick={() => void submitDraft()}><Check size={15} /> Submit draft</button></div></section>}

    {canReview && <section className="surface requisition-action-panel"><div className="surface-heading"><div><h2>Review requisition</h2><p>Reduce approved quantities if needed, then approve or reject with a reason.</p></div></div><div className="approval-quantity-list">{request.lines.map((line, index) => <label key={line.itemId}><span><strong>{line.itemName}</strong><small>Requested {line.quantity} {line.unit}</small></span><span className="approval-quantity-control"><span>Approve quantity</span><input type="number" min="1" max={line.quantity} value={approvedQuantities[index] ?? line.quantity} onChange={(event) => setApprovedQuantities((current) => current.map((value, i) => i === index ? Number(event.target.value) : value))} /><small>Max {line.quantity}</small></span></label>)}</div><div className="approval-action-buttons"><button className="primary-action" type="button" disabled={saving} onClick={() => void review("approve")}><Check size={15} /> Approve request</button></div><div className="reject-action"><label htmlFor="rejection-reason">Reject with reason</label><textarea id="rejection-reason" rows={2} value={rejectionReason} onChange={(event) => setRejectionReason(event.target.value)} placeholder="Explain why this request cannot be approved" /><button className="reject-button" type="button" disabled={saving} onClick={() => void review("reject")}><X size={14} /> Reject request</button></div></section>}

    {canIssue && <section className="surface requisition-action-panel issue-action-panel"><div className="surface-heading"><div><h2>Issue approved items</h2><p>Enter quantities available to issue. A partial issue keeps the request open.</p></div></div><div className="approval-quantity-list issue-quantity-list">{request.lines.map((line, index) => { const remaining = (line.approvedQuantity ?? line.quantity) - (line.issuedQuantity ?? 0); return <div className="issue-quantity-row" key={line.itemId}><div className="issue-item-name"><strong>{line.itemName}</strong><small>{line.itemCode} · {line.issuedQuantity ?? 0} of {line.approvedQuantity ?? line.quantity} already issued</small><small className={line.availableQuantity < remaining ? "stock-insufficient" : ""}>Available stock: {line.availableQuantity} {line.unit}</small></div><label className="approval-quantity-control"><span>Issue now</span><input type="number" min="0" max={Math.min(remaining, line.availableQuantity)} value={issueQuantities[index] ?? 0} onChange={(event) => setIssueQuantities((current) => current.map((value, i) => i === index ? Number(event.target.value) : value))} /><small>Remaining approved: {remaining}</small></label>{line.tracksSerialNumbers && <label className="issue-serial-field"><span>Serial numbers required</span><small>Available: {line.availableSerials.length ? line.availableSerials.join(", ") : "No serials recorded in stock"}</small><textarea rows={2} value={serialTexts[index] ?? ""} onChange={(event) => setSerialTexts((current) => current.map((value, i) => i === index ? event.target.value : value))} placeholder="One serial per unit, separated by commas" /></label>}</div>; })}</div><label className="receiving-officer-field"><span>Receiving officer <b>*</b></span><input value={receivingOfficer} onChange={(event) => setReceivingOfficer(event.target.value)} placeholder="Name of person collecting the items" /></label><div className="approval-action-buttons"><button className="primary-action" type="button" disabled={saving} onClick={() => void issue()}><Printer size={15} /> Post issue and create voucher</button></div></section>}

    {vouchers.length > 0 && <section className="surface requisition-voucher-links"><div className="surface-heading"><div><h2>Issue vouchers</h2><p>Printable records of stock issued for this request.</p></div></div>{vouchers.map((voucher) => <div className="requisition-voucher-row" key={voucher.id}>{(user?.role === "head-of-stores" || user?.role === "storekeeper" || user?.role === "department-user") ? <Link href={`/dashboard/vouchers/${voucher.id}`}><Printer size={14} /> {voucher.reference} <span>{new Date(voucher.issuedAt).toLocaleDateString("en-GB")}</span></Link> : <span>{voucher.reference} · {new Date(voucher.issuedAt).toLocaleDateString("en-GB")}</span>}{user?.role === "department-user" && (voucher.receivedAt ? <StatusBadge tone="success">Receipt confirmed</StatusBadge> : <button className="button inventory-add-button" type="button" disabled={saving} onClick={() => void confirmReceipt(voucher.id)}>Confirm receipt</button>)}</div>)}</section>}
  </div>;
}
