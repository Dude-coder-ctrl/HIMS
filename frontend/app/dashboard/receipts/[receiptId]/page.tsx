"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import Image from "next/image";
import { ArrowLeft, FileText, PackageCheck } from "lucide-react";
import { StatusBadge } from "../../../../src/components/ui/StatusBadge";
import { useAuth } from "../../../../components/AuthProvider";
import { inventoryService, type ReceiptDetail } from "../../../../src/lib/inventory-service";
import { formatCurrency } from "../../../../src/lib/money";
import { buildMockDocumentDataUrl } from "../../../../src/lib/document-preview";
import { useToast } from "../../../../src/components/ui/ToastProvider";

export default function ReceiptDetailPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const params = useParams<{ receiptId: string }>();
  const [receipt, setReceipt] = useState<ReceiptDetail | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => { inventoryService.getReceipt(params.receiptId).then(setReceipt).finally(() => setLoading(false)); }, [params.receiptId]);
  if (loading) return <div className="route-loading" role="status">Loading receipt...</div>;
  if (!receipt) return <section className="surface placeholder-page"><h1>Receipt not found</h1><Link href="/dashboard/receipts">Return to goods receipts</Link></section>;
  const canViewMoney = user?.role === "director-finance";
  const reverseCosting = async () => {
    const reason = window.prompt("Why should this costing entry be reversed? Enter at least five characters.");
    if (!reason || !user) return;
    try { await inventoryService.reverseCostingEntry(receipt.id, reason, user.id); setReceipt(await inventoryService.getReceipt(receipt.id)); showToast("Costing entry reversed and added to the activity log."); }
    catch (error) { showToast(error instanceof Error ? error.message : "Could not reverse costing.", "error"); }
  };
  return <div className="dashboard-page receipt-detail-page">
    <Link className="back-link" href="/dashboard/receipts"><ArrowLeft size={15} /> Back to goods receipts</Link>
    <div className="page-heading"><div><p className="eyebrow-label">Goods Receipt</p><h1>{receipt.reference}</h1><p>{receipt.supplier} · {new Date(receipt.receivedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}</p></div><div className="receipt-detail-actions"><StatusBadge tone={receipt.costingStatus === "Costed" ? "success" : "warning"}>{receipt.costingStatus}</StatusBadge>{canViewMoney && receipt.costingStatus === "Costed" && <button className="button button-secondary" type="button" onClick={() => void reverseCosting()}>Reverse costing</button>}</div></div>
    <section className="receipt-detail-metrics">{canViewMoney && <article><span>Receipt value</span><strong>{formatCurrency(receipt.totalValue)}</strong></article>}<article><span>Total quantity</span><strong>{receipt.totalQuantity}</strong></article><article><span>Purchase type</span><strong>{receipt.purchaseType === "petty-cash" ? "Petty cash" : "Normal"}</strong></article><article><span>Department</span><strong>{receipt.department ?? "General store"}</strong></article></section>
    <section className="surface receipt-section"><div className="receipt-section-heading"><div><h2>Items received</h2><p>Each item has its own receipt information and supporting documents.</p></div></div><div className="receipt-detail-lines">{receipt.lines.map((line, index) => { const details = line.receiptInformation; const attachments = line.attachments ?? []; return <article className="receipt-detail-line" key={`${line.itemId}-${index}`}><div className="receipt-detail-line-title"><div><span>Line {index + 1}</span><h3>{line.itemName}</h3><small>{line.itemCode} · {line.quantity} {line.unit}{line.serialNumbers.length ? ` · Serials: ${line.serialNumbers.join(", ")}` : ""}</small></div>{canViewMoney && receipt.purchaseType !== "petty-cash" && <div className="receipt-detail-line-cost"><span>Unit cost</span><strong>{formatCurrency(line.unitCost)}</strong><span>Line value: {formatCurrency(line.value)}</span></div>}</div><div className="receipt-line-detail-columns"><div className="receipt-line-detail-info"><h4>Receipt information</h4><dl className="receipt-property-grid"><div><dt>Supplier</dt><dd>{details?.supplier ?? receipt.supplier}</dd></div><div><dt>Received on</dt><dd>{new Date(details?.receivedAt ?? receipt.receivedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</dd></div><div><dt>Purchase request</dt><dd>{details?.purchaseOrder || receipt.purchaseOrder || "Not provided"}</dd></div><div><dt>Invoice number</dt><dd>{details?.invoiceNumber || "Not provided"}</dd></div><div><dt>Waybill number</dt><dd>{details?.waybillNumber || "Not provided"}</dd></div></dl></div><div className="receipt-line-detail-documents"><h4>Supporting documents</h4>{attachments.length === 0 ? <p className="receipt-empty-docs">No documents attached to this item.</p> : <div className="receipt-preview-grid">{attachments.map((attachment) => <article className="receipt-preview-card" key={attachment.id}><div className="receipt-preview-heading"><FileText size={16} /><div><strong>{attachment.fileName}</strong><small>{attachment.documentType === "invoice" ? "Invoice" : attachment.documentType === "waybill" ? "Waybill" : "Attachment"}</small></div><a href={attachment.previewData || buildMockDocumentDataUrl(attachment.fileName, `${receipt.reference} · ${line.itemName}`, attachment.mimeType)} target="_blank" rel="noreferrer" aria-label={`Open ${attachment.fileName}`}>Open</a></div>{attachment.previewData && (attachment.mimeType.startsWith("image/") ? <Image className="receipt-preview-image" src={attachment.previewData} alt={attachment.fileName} width={900} height={650} unoptimized /> : <iframe title={`Preview ${attachment.fileName}`} src={attachment.previewData} />)}</article>)}</div>}</div></div></article>; })}</div>{canViewMoney && <p className="receipt-total-value">Receipt total: {formatCurrency(receipt.totalValue)}</p>}</section>
    {receipt.department && <section className="surface receipt-issued-note"><PackageCheck size={17} /><div><strong>Received and issued to {receipt.department}</strong><p>A corresponding issue transaction was recorded when this receipt was posted.</p></div></section>}
  </div>;
}
