"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import Image from "next/image";
import { ArrowLeft, Check, ExternalLink, FileText, Send } from "lucide-react";
import { useAuth } from "../../../../components/AuthProvider";
import { StatusBadge } from "../../../../src/components/ui/StatusBadge";
import { useToast } from "../../../../src/components/ui/ToastProvider";
import { inventoryService, type BoardSurveyView } from "../../../../src/lib/inventory-service";
import { buildMockDocumentDataUrl } from "../../../../src/lib/document-preview";
import { formatCurrency } from "../../../../src/lib/money";
import { demoUsers } from "../../../../src/data/mock-data";

const tone = { recorded: "neutral", "under-review": "warning", "approved-for-disposal": "info", disposed: "success" } as const;
const label = { recorded: "Recorded", "under-review": "Under review", "approved-for-disposal": "Approved for disposal", disposed: "Disposed" } as const;
export default function BoardSurveyDetailPage() {
  const params = useParams<{ surveyId: string }>();
  const { user } = useAuth();
  const { showToast } = useToast();
  const [record, setRecord] = useState<BoardSurveyView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [saving, setSaving] = useState(false);
  const load = async () => { setLoading(true); setError(false); try { setRecord(await inventoryService.getBoardSurvey(params.surveyId)); } catch { setError(true); showToast("Could not load this survey record.", "error"); } finally { setLoading(false); } };
  useEffect(() => {
    let active = true;
    inventoryService.getBoardSurvey(params.surveyId).then((value) => { if (active) setRecord(value); }).catch(() => { if (active) { setError(true); showToast("Could not load this survey record.", "error"); } }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [params.surveyId, showToast]);
  if (loading) return <div className="route-loading" role="status">Loading survey record...</div>;
  if (error) return <section className="surface placeholder-page"><h1>Could not load survey record</h1><button className="button" type="button" onClick={() => void load()}>Try again</button></section>;
  if (!record) return <section className="surface placeholder-page"><h1>Survey record not found</h1><Link href="/dashboard/board-of-survey">Return to Board of Survey</Link></section>;
  const canView = user?.role !== "department-user";
  const canViewMoney = user?.role === "director-finance";
  if (!canView) return <section className="surface placeholder-page"><h1>Access restricted</h1><p>This record is not available for this demo role.</p></section>;
  const action = record.unserviceableRecordId && record.status === "recorded" && user?.role === "head-of-stores" ? { next: "under-review" as const, text: "Send for review", icon: <Send size={14} /> }
    : record.unserviceableRecordId && record.status === "under-review" && user?.role === "head-of-stores" ? { next: "approved-for-disposal" as const, text: "Approve for sale or disposal", icon: <Check size={14} /> }
      : record.unserviceableRecordId && record.status === "approved-for-disposal" && user?.role === "head-of-stores" ? { next: "disposed" as const, text: "Record sale or disposal", icon: <Check size={14} /> } : null;
  const transition = async () => {
    if (!action || !user) return;
    setSaving(true);
    try { await inventoryService.transitionBoardSurvey(record.id, action.next, user.id, user.role); showToast(action.next === "disposed" ? "Sale or disposal recorded against the unserviceable register." : `Record updated: ${label[action.next]}.`); await load(); }
    catch (error) { showToast(error instanceof Error ? error.message : "Could not update this record.", "error"); }
    finally { setSaving(false); }
  };
  const movements = [...record.transactions].sort((a, b) => a.occurredAt.localeCompare(b.occurredAt)).reduce((rows, transaction) => {
    const runningBalance = rows.at(-1)?.balance ?? 0;
    const original = transaction.type === "reversal" ? record.transactions.find((entry) => entry.id === transaction.reversedTransactionId) : undefined;
    const originalInbound = original ? original.type === "receipt" || original.type === "return" || (original.type === "adjustment" && original.adjustmentDirection !== "decrease") : false;
    const inbound = transaction.type === "reversal" ? !originalInbound : transaction.type === "receipt" || transaction.type === "return" || (transaction.type === "adjustment" && transaction.adjustmentDirection !== "decrease");
    const heldForUnserviceable = transaction.type === "disposal" && Boolean(transaction.unserviceableRecordId);
    return [...rows, { ...transaction, balance: runningBalance + (heldForUnserviceable ? 0 : (inbound ? 1 : -1) * transaction.quantity), officerName: demoUsers.find((person) => person.id === transaction.postedBy)?.name ?? transaction.postedBy }];
  }, [] as (BoardSurveyView["transactions"][number] & { balance: number; officerName: string })[]);
  return <div className="dashboard-page survey-detail-page"><Link className="back-link" href="/dashboard/board-of-survey"><ArrowLeft size={15} /> Back to Board of Survey</Link>
    <div className="page-heading"><div><p className="eyebrow-label">BOARD OF SURVEY / {record.reference}</p><h1>{record.itemName}</h1><p>{record.itemCode} · {record.quantity} {record.unit} recorded{canViewMoney ? ` · ${formatCurrency(record.value)} estimated book value` : ""}</p></div><StatusBadge tone={tone[record.status]}>{label[record.status]}</StatusBadge></div>
    <section className="survey-summary-grid"><article><span>Condition</span><strong>{record.condition.replaceAll("-", " ")}</strong></article><article><span>Quantity recorded</span><strong>{record.quantity} {record.unit}</strong></article><article><span>Origin</span><strong>{record.originDepartment ?? "Central Stores"}</strong></article>{canViewMoney && <article><span>Estimated value at record</span><strong>{formatCurrency(record.value)}</strong></article>}<article><span>Current stock balance</span><strong>{record.onHand} {record.unit}</strong></article></section>
    <section className="surface survey-detail-panel"><div className="surface-heading"><div><h2>Origin and decision trail</h2><p>Trace from the originating register entry through survey and final status.</p></div></div><dl className="survey-property-grid"><div><dt>Originating department</dt><dd>{record.originDepartment ?? "Central Stores"}</dd></div><div><dt>Recorded date and officer</dt><dd>{new Date(record.recordedAt).toLocaleDateString("en-GB")} · {demoUsers.find((person) => person.id === record.recordedBy)?.name ?? record.recordedBy}</dd></div><div><dt>Current status</dt><dd>{label[record.status]}</dd></div>{record.reviewedAt && <div><dt>Approved / last reviewed</dt><dd>{new Date(record.reviewedAt).toLocaleDateString("en-GB")} · {demoUsers.find((person) => person.id === record.reviewedBy)?.name ?? record.reviewedBy}</dd></div>}{record.disposedAt && <div><dt>Sale or disposal</dt><dd>{new Date(record.disposedAt).toLocaleDateString("en-GB")} · {demoUsers.find((person) => person.id === record.disposedBy)?.name ?? record.disposedBy}</dd></div>}</dl></section>
    <section className="surface survey-detail-panel"><div className="surface-heading"><div><h2>Survey record</h2><p>Reason and recorded details.</p></div>{action && <button className="primary-action survey-transition-button" type="button" disabled={saving} onClick={() => void transition()}>{action.icon} {saving ? "Updating..." : action.text}</button>}</div><dl className="survey-property-grid"><div><dt>Reference</dt><dd>{record.reference}</dd></div><div><dt>Recorded date</dt><dd>{new Date(record.recordedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}</dd></div><div><dt>Recorded by</dt><dd>{demoUsers.find((person) => person.id === record.recordedBy)?.name ?? record.recordedBy}</dd></div>{canViewMoney && <><div><dt>Unit book value</dt><dd>{formatCurrency(record.unitValue)}</dd></div>{record.disposedValue !== undefined && <div><dt>Book value removed</dt><dd>{formatCurrency(record.disposedValue)}</dd></div>}</>}{record.serialNumbers.length > 0 && <div><dt>Serial numbers</dt><dd>{record.serialNumbers.join(", ")}</dd></div>}{record.reviewedAt && <div><dt>Last review update</dt><dd>{new Date(record.reviewedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })} · {demoUsers.find((person) => person.id === record.reviewedBy)?.name ?? record.reviewedBy}</dd></div>}{record.disposedAt && <div><dt>Disposed date</dt><dd>{new Date(record.disposedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}</dd></div>}</dl><div className="survey-reason-box"><strong>Reason</strong><p>{record.reason}</p></div>{record.disposalTransactionId && <p className="survey-disposal-note">A disposal stock transaction was posted when this record was marked Disposed.</p>}</section>
    <section className="surface survey-detail-panel"><div className="surface-heading"><div><h2>Supporting evidence</h2><p>Photos and documents attached to this record.</p></div></div>{record.attachments.length === 0 ? <div className="survey-no-files">No supporting documents were uploaded.</div> : <div className="survey-evidence-grid">{record.attachments.map((attachment) => <article className="survey-evidence-card" key={attachment.id}><header><FileText size={15} /><strong>{attachment.fileName}</strong><a href={attachment.previewData || buildMockDocumentDataUrl(attachment.fileName, record.reference, attachment.mimeType)} target="_blank" rel="noreferrer" aria-label={`Open ${attachment.fileName}`}><ExternalLink size={13} /></a></header>{attachment.previewData && (attachment.mimeType.startsWith("image/") ? <Image className="survey-evidence-image" src={attachment.previewData} alt={attachment.fileName} width={900} height={650} unoptimized /> : <iframe title={`Preview ${attachment.fileName}`} src={attachment.previewData} />)}</article>)}</div>}</section>
    <section className="surface survey-history-panel"><div className="surface-heading"><div><h2>Item history</h2><p>Transaction history from receipt through issue, adjustment or disposal.</p></div><Link className="text-link" href={`/dashboard/inventory/${record.itemId}`}>Open tally card <ExternalLink size={13} /></Link></div>{movements.length === 0 ? <div className="state-message">No stock movements recorded for this item.</div> : <div className="table-scroll"><table className="data-table survey-history-table"><thead><tr><th>Date</th><th>Type</th><th>Reference</th><th>Received</th><th>Issued / disposed</th><th>Balance</th>{canViewMoney && <><th>Unit cost</th><th>Value</th></>}<th>Officer</th></tr></thead><tbody>{movements.map((entry) => { const original = entry.type === "reversal" ? record.transactions.find((tx) => tx.id === entry.reversedTransactionId) : undefined; const originalInbound = original ? original.type === "receipt" || original.type === "return" || (original.type === "adjustment" && original.adjustmentDirection !== "decrease") : false; const inbound = entry.type === "reversal" ? !originalInbound : entry.type === "receipt" || entry.type === "return" || (entry.type === "adjustment" && entry.adjustmentDirection !== "decrease"); const disposal = entry.type === "disposal"; const received = inbound ? entry.quantity : 0; const issued = inbound ? 0 : entry.quantity; return <tr key={entry.id}><td>{new Date(entry.occurredAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}</td><td>{disposal ? "Disposal" : entry.type}</td><td>{entry.reference}</td><td>{received ? `${received} ${record.unit}` : "—"}</td><td>{issued ? `${issued} ${record.unit}` : "—"}</td><td>{entry.balance} {record.unit}</td>{canViewMoney && <><td>{formatCurrency(entry.unitValue)}</td><td>{formatCurrency(entry.quantity * entry.unitValue)}</td></>}<td>{entry.officerName}</td></tr>; })}</tbody></table></div>}</section>
  </div>;
}
