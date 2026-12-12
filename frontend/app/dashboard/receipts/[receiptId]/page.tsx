"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import Image from "next/image";
import { ArrowLeft, FileText, PackageCheck } from "lucide-react";
import { StatusBadge } from "../../../../src/components/ui/StatusBadge";
import { inventoryService, type ReceiptDetail } from "../../../../src/lib/inventory-service";
import { formatCurrency } from "../../../../src/lib/money";

export default function ReceiptDetailPage() {
  const params = useParams<{ receiptId: string }>();
  const [receipt, setReceipt] = useState<ReceiptDetail | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => { inventoryService.getReceipt(params.receiptId).then(setReceipt).finally(() => setLoading(false)); }, [params.receiptId]);
  if (loading) return <div className="route-loading" role="status">Loading receipt...</div>;
  if (!receipt) return <section className="surface placeholder-page"><h1>Receipt not found</h1><Link href="/dashboard/receipts">Return to goods receipts</Link></section>;
  return <div className="dashboard-page receipt-detail-page">
    <Link className="back-link" href="/dashboard/receipts"><ArrowLeft size={15} /> Back to goods receipts</Link>
    <div className="page-heading"><div><p className="eyebrow-label">GOODS RECEIPT</p><h1>{receipt.reference}</h1><p>{receipt.supplier} · {new Date(receipt.receivedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}</p></div><StatusBadge tone="success">Posted</StatusBadge></div>
    <section className="receipt-detail-metrics"><article><span>Receipt value</span><strong>{formatCurrency(receipt.totalValue)}</strong></article><article><span>Total quantity</span><strong>{receipt.totalQuantity}</strong></article><article><span>Purchase type</span><strong>{receipt.purchaseType === "petty-cash" ? "Petty cash" : "Normal"}</strong></article><article><span>Department</span><strong>{receipt.department ?? "General store"}</strong></article></section>
    <section className="surface receipt-section"><div className="receipt-section-heading"><div><h2>Receipt information</h2><p>Supplier documents and purchase reference.</p></div></div><dl className="receipt-property-grid"><div><dt>Supplier</dt><dd>{receipt.supplier}</dd></div><div><dt>Invoice number</dt><dd>{receipt.invoiceNumber || "Not provided"}</dd></div><div><dt>Waybill number</dt><dd>{receipt.waybillNumber || "Not provided"}</dd></div><div><dt>Received on</dt><dd>{new Date(receipt.receivedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</dd></div></dl>
      {(receipt.purchaseType || receipt.lines.some((line) => line.serialNumbers.length > 0)) && <div className="receipt-detail-flags">{receipt.lines.some((line) => line.serialNumbers.length > 0) && <span><PackageCheck size={14} /> Serial numbers captured for tracked stock</span>}</div>}
    </section>
    <section className="surface receipt-section"><div className="receipt-section-heading"><div><h2>Received items</h2><p>Line quantities, unit costs and extended values.</p></div></div><div className="table-scroll"><table className="data-table"><thead><tr><th>Item</th><th>Quantity</th><th>Unit cost</th><th>Line value</th><th>Serial numbers</th></tr></thead><tbody>{receipt.lines.map((line, index) => <tr key={`${line.itemId}-${index}`}><td><strong>{line.itemName}</strong><small className="receipt-line-subtitle">{line.itemCode}</small></td><td>{line.quantity} {line.unit}</td><td>{formatCurrency(line.unitCost)}</td><td>{formatCurrency(line.value)}</td><td>{line.serialNumbers.length ? <span className="receipt-serial-list">{line.serialNumbers.join(", ")}</span> : "—"}</td></tr>)}</tbody><tfoot><tr><th colSpan={3}>Receipt total</th><th>{formatCurrency(receipt.totalValue)}</th><th></th></tr></tfoot></table></div></section>
    <section className="surface receipt-section"><div className="receipt-section-heading"><div><h2>Supporting documents</h2><p>Uploaded invoice and waybill files.</p></div></div>{receipt.attachments.length === 0 ? <p className="receipt-empty-docs">No documents were attached to this receipt.</p> : <div className="receipt-preview-grid">{receipt.attachments.map((attachment) => <article className="receipt-preview-card" key={attachment.id}><div className="receipt-preview-heading"><FileText size={16} /><div><strong>{attachment.fileName}</strong><small>{attachment.documentType === "invoice" ? "Invoice" : attachment.documentType === "waybill" ? "Waybill" : "Attachment"}</small></div><a href={attachment.previewData ?? "#"} target="_blank" rel="noreferrer" aria-label={`Open ${attachment.fileName}`}>Open</a></div>{attachment.previewData && (attachment.mimeType.startsWith("image/") ? <Image className="receipt-preview-image" src={attachment.previewData} alt={attachment.fileName} width={900} height={650} unoptimized /> : <iframe title={`Preview ${attachment.fileName}`} src={attachment.previewData} />)}</article>)}</div>}</section>
    {receipt.department && <section className="surface receipt-issued-note"><PackageCheck size={17} /><div><strong>Received and issued to {receipt.department}</strong><p>A corresponding issue transaction was recorded when this receipt was posted.</p></div></section>}
  </div>;
}
