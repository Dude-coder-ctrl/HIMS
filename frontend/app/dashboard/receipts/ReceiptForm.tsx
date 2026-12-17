"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { FileText, ImagePlus, Plus, Trash2, UploadCloud, X } from "lucide-react";
import { useAuth } from "../../../components/AuthProvider";
import { useToast } from "../../../src/components/ui/ToastProvider";
import { inventoryService, type ItemListRecord } from "../../../src/lib/inventory-service";
import type { Attachment } from "../../../src/types/domain";

type DocType = "invoice" | "waybill";
type Upload = Attachment & { documentType: DocType; previewData: string };
const lineSchema = z.object({ itemId: z.string().min(1, "Choose an item."), quantity: z.coerce.number().int().min(1, "Quantity must be at least one."), serialText: z.string(), tracksSerialNumbers: z.boolean(), supplier: z.string().trim().min(2, "Enter the supplier name."), receivedAt: z.string().min(1, "Choose the receipt date."), purchaseOrder: z.string(), invoiceNumber: z.string(), waybillNumber: z.string() }).superRefine((line, context) => {
  if (!line.invoiceNumber.trim() && !line.waybillNumber.trim()) context.addIssue({ code: "custom", path: ["invoiceNumber"], message: "Enter an invoice or waybill number for this item." });
  if (line.tracksSerialNumbers) {
    const serials = line.serialText.split(/[\n,;]/).map((entry) => entry.trim()).filter(Boolean);
    if (serials.length !== line.quantity) context.addIssue({ code: "custom", path: ["serialText"], message: `Enter exactly ${line.quantity} serial number${line.quantity === 1 ? "" : "s"}.` });
    if (new Set(serials.map((entry) => entry.toLowerCase())).size !== serials.length) context.addIssue({ code: "custom", path: ["serialText"], message: "Serial numbers must be unique." });
  }
});
const receiptSchema = z.object({ purchaseType: z.enum(["normal", "petty-cash"]), issueImmediately: z.boolean(), department: z.string(), lines: z.array(lineSchema).min(1, "Add at least one line item.") }).superRefine((value, context) => {
  if (value.purchaseType === "normal") value.lines.forEach((line, index) => { if (!line.purchaseOrder.trim()) context.addIssue({ code: "custom", path: ["lines", index, "purchaseOrder"], message: "Enter an approved purchase request reference." }); });
  if (value.issueImmediately && value.department.trim().length < 2) context.addIssue({ code: "custom", path: ["department"], message: "Enter the receiving department." });
});
type FormInput = z.input<typeof receiptSchema>;
type FormValues = z.output<typeof receiptSchema>;
const blankLine = () => ({ itemId: "", quantity: 1, serialText: "", tracksSerialNumbers: false, supplier: "", receivedAt: new Date().toISOString().slice(0, 10), purchaseOrder: "", invoiceNumber: "", waybillNumber: "" });

function readFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(new Error("Could not read this file.")); reader.readAsDataURL(file); });
}

function DocumentDropzone({ type, uploads, onChange }: { type: DocType; uploads: Upload[]; onChange: (files: Upload[]) => void }) {
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");
  const addFiles = async (list: FileList | null) => {
    if (!list?.length) return;
    setError("");
    const next: Upload[] = [];
    for (const file of Array.from(list)) {
      if (!(file.type === "application/pdf" || file.type.startsWith("image/"))) { setError("Choose a PDF or image file."); continue; }
      if (file.size > 10 * 1024 * 1024) { setError("Each file must be 10 MB or smaller."); continue; }
      try { next.push({ id: `LOCAL-${crypto.randomUUID()}`, fileName: file.name, mimeType: file.type, sizeBytes: file.size, uploadedAt: new Date().toISOString(), documentType: type, previewData: await readFile(file) }); }
      catch { setError("Could not read one of the selected files."); }
    }
    if (next.length) onChange([...uploads, ...next]);
  };
  return <div className="receipt-upload-block"><h3>{type === "invoice" ? "Invoice" : "Waybill"} files <span>Optional</span></h3>
    <label className={`receipt-dropzone${dragging ? " is-dragging" : ""}`} onDragOver={(event) => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={(event) => { event.preventDefault(); setDragging(false); void addFiles(event.dataTransfer.files); }}>
      <input type="file" accept="application/pdf,image/*" multiple onChange={(event) => { void addFiles(event.target.files); event.currentTarget.value = ""; }} aria-label={`Upload ${type} PDFs or images`} />
      <UploadCloud size={20} /><strong>Drop {type} files here or browse</strong><small>PDF or image · up to 10 MB per file</small>
    </label>
    {error && <p className="field-error" role="alert">{error}</p>}
    {uploads.length > 0 && <div className="receipt-upload-list">{uploads.map((file, index) => <div className="receipt-upload-card" key={file.id}><span className="receipt-file-icon">{file.mimeType.startsWith("image/") ? <ImagePlus size={16} /> : <FileText size={16} />}</span><div className="receipt-upload-meta"><strong>{file.fileName}</strong><small>{(file.sizeBytes / 1024).toFixed(0)} KB · {type === "invoice" ? "uploaded" : "preview ready"}</small></div>{type === "waybill" && file.mimeType.startsWith("image/") && <Image className="receipt-upload-image" src={file.previewData} alt={`Preview of ${file.fileName}`} width={30} height={30} unoptimized />}{type === "waybill" && file.mimeType === "application/pdf" && <a href={file.previewData} target="_blank" rel="noreferrer">Preview</a>}<button type="button" aria-label={`Remove ${file.fileName}`} onClick={() => onChange(uploads.filter((_, fileIndex) => fileIndex !== index))}><X size={15} /></button></div>)}</div>}
  </div>;
}

export function ReceiptForm() {
  const router = useRouter();
  const { user } = useAuth();
  const { showToast } = useToast();
  const [items, setItems] = useState<ItemListRecord[]>([]);
  const [documents, setDocuments] = useState<Record<string, Record<DocType, Upload[]>>>({});
  const form = useForm<FormInput, unknown, FormValues>({ resolver: zodResolver(receiptSchema), defaultValues: { purchaseType: "normal", issueImmediately: false, department: "", lines: [blankLine()] } });
  const fields = useFieldArray({ control: form.control, name: "lines" });
  const watchedLines = useWatch({ control: form.control, name: "lines" });
  const issueImmediately = useWatch({ control: form.control, name: "issueImmediately" });
  const purchaseType = useWatch({ control: form.control, name: "purchaseType" });
  useEffect(() => { inventoryService.getItems().then(setItems).catch(() => showToast("Could not load inventory items.", "error")); }, [showToast]);

  const submit = async (values: FormValues) => {
    const missingDocuments = fields.fields.findIndex((field) => { const uploads = documents[field.id]; return !uploads || uploads.invoice.length + uploads.waybill.length === 0; });
    if (missingDocuments >= 0) { form.setError("root.documents", { message: `Attach at least one invoice or waybill document to line ${missingDocuments + 1}.` }); return; }
    form.clearErrors("root.documents");
    const lines = values.lines.map((line, index) => { const uploads = documents[fields.fields[index].id] ?? { invoice: [], waybill: [] }; return { itemId: line.itemId, quantity: line.quantity, unitCost: 0, value: 0, serialNumbers: line.tracksSerialNumbers ? line.serialText.split(/[\n,;]/).map((entry) => entry.trim()).filter(Boolean) : [], receiptInformation: { supplier: line.supplier, receivedAt: new Date(`${line.receivedAt}T12:00:00`).toISOString(), purchaseOrder: line.purchaseOrder, invoiceNumber: line.invoiceNumber, waybillNumber: line.waybillNumber }, attachments: [...uploads.invoice, ...uploads.waybill] }; });
    const serials = lines.flatMap((line) => line.serialNumbers.map((serial) => serial.toLowerCase()));
    if (new Set(serials).size !== serials.length) { form.setError("lines", { message: "Serial numbers must be unique across the receipt." }); return; }
    try {
      const firstLine = lines[0];
      const receipt = await inventoryService.createReceipt({ supplier: firstLine.receiptInformation.supplier, receivedAt: firstLine.receiptInformation.receivedAt, purchaseOrder: firstLine.receiptInformation.purchaseOrder, invoiceNumber: firstLine.receiptInformation.invoiceNumber, waybillNumber: firstLine.receiptInformation.waybillNumber, purchaseType: values.purchaseType, lines, attachments: lines.flatMap((line) => line.attachments), issueImmediately: values.issueImmediately, department: values.department }, user?.id ?? "USR-001");
      showToast(values.issueImmediately ? "Receipt posted and items issued to the department." : "Goods receipt posted.");
      router.push(`/dashboard/receipts/${receipt.id}`);
    } catch (error) { showToast(error instanceof Error ? error.message : "Could not post this receipt.", "error"); }
  };

  if (user?.role !== "head-of-stores" && user?.role !== "storekeeper") return <section className="surface placeholder-page"><h1>Access restricted</h1><p>Only Stores staff can receive goods.</p></section>;
  const errors = form.formState.errors;
  return <div className="dashboard-page receipt-form-page">
    <div className="page-heading"><div><p className="eyebrow-label"><Link href="/dashboard/receipts">Goods receipts</Link> / New receipt</p><h1>Receive goods</h1><p>Record a supplier delivery and add its quantities to stock.</p></div></div>
    <form className="receipt-form" onSubmit={form.handleSubmit(submit)} noValidate>
      <section className="surface receipt-section"><div className="receipt-section-heading"><div><h2>Items received</h2><p>Each item has its own receipt information and supporting documents.</p></div><button type="button" className="button button-secondary" onClick={() => fields.append(blankLine())}><Plus size={14} /> Add line</button></div>
        {errors.lines?.message && <div className="receipt-form-alert" role="alert">{errors.lines.message}</div>}
        <div className="receipt-form-grid receipt-shared-type"><div className="form-field"><label htmlFor="purchase-type">Purchase type</label><select id="purchase-type" {...form.register("purchaseType")}><option value="normal">Normal purchase</option><option value="petty-cash">Petty cash</option></select></div></div>
        <div className="receipt-lines">{fields.fields.map((field, index) => { const selected = items.find((item) => item.id === watchedLines?.[index]?.itemId); const lineError = errors.lines?.[index]; const lineDocuments = documents[field.id] ?? { invoice: [], waybill: [] }; return <article className="receipt-line-card" key={field.id}><div className="receipt-line-heading"><strong>Line {index + 1}</strong>{fields.fields.length > 1 && <button type="button" aria-label={`Remove line ${index + 1}`} onClick={() => fields.remove(index)}><Trash2 size={15} /> Remove</button>}</div>
          <div className="receipt-line-grid"><div className="form-field receipt-item-field"><label htmlFor={`line-item-${index}`}>Item</label><select id={`line-item-${index}`} {...form.register(`lines.${index}.itemId` as const, { onChange: (event) => { const item = items.find((entry) => entry.id === event.target.value); form.setValue(`lines.${index}.tracksSerialNumbers`, Boolean(item?.tracksSerialNumbers)); } })}><option value="">Select inventory item</option>{items.map((item) => <option value={item.id} key={item.id}>{item.sku} · {item.name}</option>)}</select>{lineError?.itemId && <small className="field-error">{lineError.itemId.message}</small>}</div>
            <div className="form-field"><label htmlFor={`line-quantity-${index}`}>Quantity</label><input id={`line-quantity-${index}`} type="number" min="1" step="1" {...form.register(`lines.${index}.quantity`)} />{lineError?.quantity && <small className="field-error">{lineError.quantity.message}</small>}</div>
          </div>
          {selected?.tracksSerialNumbers && <div className="form-field serial-entry-field"><label htmlFor={`line-serials-${index}`}>Serial numbers <span className="required-mark">Required · one per unit</span></label><textarea id={`line-serials-${index}`} rows={3} placeholder="Enter one serial per line or separate with commas" {...form.register(`lines.${index}.serialText`)} />{lineError?.serialText && <small className="field-error">{lineError.serialText.message}</small>}</div>}
          <div className="receipt-line-information"><h3>Receipt information for this item</h3><div className="receipt-form-grid"><div className="form-field"><label htmlFor={`line-supplier-${index}`}>Supplier <span className="required-mark">*</span></label><input id={`line-supplier-${index}`} placeholder="Supplier or vendor name" {...form.register(`lines.${index}.supplier`)} />{lineError?.supplier && <small className="field-error">{lineError.supplier.message}</small>}</div><div className="form-field"><label htmlFor={`line-date-${index}`}>Receipt date <span className="required-mark">*</span></label><input id={`line-date-${index}`} type="date" {...form.register(`lines.${index}.receivedAt`)} />{lineError?.receivedAt && <small className="field-error">{lineError.receivedAt.message}</small>}</div>{purchaseType === "normal" && <div className="form-field"><label htmlFor={`line-order-${index}`}>Purchase request reference <span className="required-mark">*</span></label><input id={`line-order-${index}`} placeholder="e.g. PR-2026-001" {...form.register(`lines.${index}.purchaseOrder`)} />{lineError?.purchaseOrder && <small className="field-error">{lineError.purchaseOrder.message}</small>}</div>}<div className="form-field"><label htmlFor={`line-invoice-${index}`}>Invoice number</label><input id={`line-invoice-${index}`} placeholder="e.g. INV-2041" {...form.register(`lines.${index}.invoiceNumber`)} />{lineError?.invoiceNumber && <small className="field-error">{lineError.invoiceNumber.message}</small>}</div><div className="form-field"><label htmlFor={`line-waybill-${index}`}>Waybill number</label><input id={`line-waybill-${index}`} placeholder="e.g. WB-0876" {...form.register(`lines.${index}.waybillNumber`)} /></div></div></div>
          <div className="receipt-line-documents"><div className="receipt-line-subheading"><h3>Supporting documents for this item</h3><span>Attach at least one invoice or waybill file</span></div>{errors.root?.documents?.message?.includes(`line ${index + 1}`) && <div className="receipt-form-alert" role="alert">{errors.root.documents.message}</div>}<div className="receipt-document-grid"><DocumentDropzone type="invoice" uploads={lineDocuments.invoice} onChange={(invoice) => setDocuments((current) => ({ ...current, [field.id]: { ...(current[field.id] ?? { invoice: [], waybill: [] }), invoice } }))} /><DocumentDropzone type="waybill" uploads={lineDocuments.waybill} onChange={(waybill) => setDocuments((current) => ({ ...current, [field.id]: { ...(current[field.id] ?? { invoice: [], waybill: [] }), waybill } }))} /></div></div>
        </article>; })}</div>
        <p className="receipt-helper">The Finance Director records unit costs after the quantities are posted.</p>
        <div className="receipt-immediate-issue-panel"><label className="issue-immediately-toggle"><input type="checkbox" {...form.register("issueImmediately")} /><span><strong>Receive and immediately issue to a department</strong><small>Receipt and issue transactions will be recorded together. The received quantity will not remain in store stock.</small></span></label>
          {issueImmediately && <div className="receipt-issue-department form-field"><label htmlFor="department-name">Department <span className="required-mark">*</span></label><input id="department-name" placeholder="e.g. Computer Science" {...form.register("department")} />{errors.department && <small className="field-error">{errors.department.message}</small>}</div>}
        </div>
      </section>

      <div className="receipt-form-actions"><Link className="button button-secondary button-cancel" href="/dashboard/receipts">Cancel</Link><button className="primary-action" type="submit" disabled={form.formState.isSubmitting}>{form.formState.isSubmitting ? "Posting receipt..." : issueImmediately ? "Receive and issue" : "Post goods receipt"}</button></div>
    </form>
  </div>;
}
