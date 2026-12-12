"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { FileText, UploadCloud, X } from "lucide-react";
import { useAuth } from "../../../components/AuthProvider";
import { useToast } from "../../../src/components/ui/ToastProvider";
import { inventoryService, type ItemListRecord } from "../../../src/lib/inventory-service";
import { formatCurrency } from "../../../src/lib/money";
import type { Attachment } from "../../../src/types/domain";

type SurveyUpload = Attachment & { documentType: "survey-supporting"; previewData: string };
const schema = z.object({ itemId: z.string().min(1, "Choose an item."), quantity: z.coerce.number().int().min(1, "Enter at least one item."), condition: z.enum(["unserviceable", "poor", "damaged", "obsolete", "beyond-repair"]), reason: z.string().trim().min(5, "Describe the reason for the survey record."), serialText: z.string() });
type Input = z.input<typeof schema>;
type Values = z.output<typeof schema>;

function fileData(file: File) { return new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(new Error("Could not read this file.")); reader.readAsDataURL(file); }); }

export function SurveyForm() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const router = useRouter();
  const [items, setItems] = useState<ItemListRecord[]>([]);
  const [uploads, setUploads] = useState<SurveyUpload[]>([]);
  const [uploadError, setUploadError] = useState("");
  const [dragging, setDragging] = useState(false);
  const form = useForm<Input, unknown, Values>({ resolver: zodResolver(schema), defaultValues: { itemId: "", quantity: 1, condition: "unserviceable", reason: "", serialText: "" } });
  const selectedId = useWatch({ control: form.control, name: "itemId" });
  const quantity = Number(useWatch({ control: form.control, name: "quantity" })) || 0;
  const selected = items.find((item) => item.id === selectedId);
  const unitValue = selected && selected.quantity > 0 ? selected.stockValue / selected.quantity : selected?.unitValue ?? 0;
  useEffect(() => { inventoryService.getItems().then((records) => setItems(records.filter((item) => item.quantity > 0))).catch(() => showToast("Could not load stock balances.", "error")); }, [showToast]);

  const addFiles = async (list: FileList | null) => {
    if (!list?.length) return;
    setUploadError("");
    const next: SurveyUpload[] = [];
    for (const file of Array.from(list)) {
      if (!(file.type === "application/pdf" || file.type.startsWith("image/"))) { setUploadError("Upload supporting photos or PDF documents."); continue; }
      if (file.size > 10 * 1024 * 1024) { setUploadError("Each file must be 10 MB or smaller."); continue; }
      try { next.push({ id: `LOCAL-${crypto.randomUUID()}`, fileName: file.name, mimeType: file.type, sizeBytes: file.size, uploadedAt: new Date().toISOString(), documentType: "survey-supporting", previewData: await fileData(file) }); }
      catch { setUploadError("Could not read one of the selected files."); }
    }
    if (next.length) setUploads((current) => [...current, ...next]);
  };

  const submit = async (values: Values) => {
    if (selected && values.quantity > selected.quantity) { form.setError("quantity", { message: `Only ${selected.quantity} ${selected.unit} are currently available.` }); return; }
    const serialNumbers = selected?.tracksSerialNumbers ? values.serialText.split(/[\n,;]/).map((serial) => serial.trim()).filter(Boolean) : [];
    if (selected?.tracksSerialNumbers && (serialNumbers.length !== values.quantity || new Set(serialNumbers.map((serial) => serial.toLowerCase())).size !== serialNumbers.length)) { form.setError("serialText", { message: `Enter ${values.quantity} unique serial number${values.quantity === 1 ? "" : "s"}.` }); return; }
    try {
      const record = await inventoryService.createBoardSurvey({ itemId: values.itemId, quantity: values.quantity, condition: values.condition, reason: values.reason, serialNumbers, attachments: uploads }, user?.id ?? "USR-001");
      showToast("Board of Survey record added. Stock balance is unchanged until disposal.");
      router.push(`/dashboard/board-of-survey/${record.id}`);
    } catch (error) { showToast(error instanceof Error ? error.message : "Could not record this item.", "error"); }
  };

  if (user?.role !== "storekeeper") return <section className="surface placeholder-page"><h1>Access restricted</h1><p>Storekeepers record unserviceable or obsolete items.</p></section>;
  const errors = form.formState.errors;
  return <div className="dashboard-page survey-form-page"><div className="page-heading"><div><p className="eyebrow-label"><Link href="/dashboard/board-of-survey">Board of Survey</Link> / New record</p><h1>Record item for survey</h1><p>Document the condition and reason for proposed disposal.</p></div></div>
    <form className="surface survey-form" onSubmit={form.handleSubmit(submit)} noValidate>
      <section className="survey-form-section"><h2>Item and condition</h2><p>Choose an item currently on hand. Value is estimated from transaction-derived stock value.</p>
        <div className="survey-form-grid"><label><span>Inventory item <b>*</b></span><select {...form.register("itemId")}><option value="">Select item</option>{items.map((item) => <option value={item.id} key={item.id}>{item.sku} · {item.name} ({item.quantity} {item.unit} on hand)</option>)}</select>{errors.itemId && <small className="field-error">{errors.itemId.message}</small>}</label>
          <label><span>Condition <b>*</b></span><select {...form.register("condition")}><option value="unserviceable">Unserviceable</option><option value="poor">Poor</option><option value="damaged">Damaged</option><option value="obsolete">Obsolete</option><option value="beyond-repair">Beyond repair</option></select></label>
          <label><span>Quantity for survey <b>*</b></span><input type="number" min="1" max={selected?.quantity} step="1" {...form.register("quantity")} />{selected && <small>Available: {selected.quantity} {selected.unit}</small>}{errors.quantity && <small className="field-error">{errors.quantity.message}</small>}</label>
          <div className="survey-value-preview"><span>Estimated book value</span><strong>{formatCurrency(quantity * unitValue)}</strong><small>Unit value {formatCurrency(unitValue)}</small></div>
        </div>
        <label className="survey-reason"><span>Reason <b>*</b></span><textarea rows={4} placeholder="Describe why the item is unserviceable or obsolete" {...form.register("reason")} />{errors.reason && <small className="field-error">{errors.reason.message}</small>}</label>
        {selected?.tracksSerialNumbers && <label className="survey-reason survey-serial-input"><span>Serial numbers <b>* One per unit</b></span><textarea rows={3} placeholder="Enter serial numbers separated by commas or new lines" {...form.register("serialText")} />{errors.serialText && <small className="field-error">{errors.serialText.message}</small>}</label>}
      </section>
      <section className="survey-form-section"><h2>Supporting evidence</h2><p>Add photos of the item or relevant inspection documents.</p>
        <label className={`survey-dropzone${dragging ? " is-dragging" : ""}`} onDragOver={(event) => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={(event) => { event.preventDefault(); setDragging(false); void addFiles(event.dataTransfer.files); }}><input type="file" accept="application/pdf,image/*" multiple aria-label="Upload supporting photos or documents" onChange={(event) => { void addFiles(event.target.files); event.currentTarget.value = ""; }} /><UploadCloud size={21} /><strong>Drop photos or documents here, or browse</strong><small>Images or PDF · up to 10 MB per file</small></label>
        {uploadError && <p className="field-error" role="alert">{uploadError}</p>}
        {uploads.length > 0 && <div className="survey-upload-list">{uploads.map((file) => <article className="survey-upload-card" key={file.id}>{file.mimeType.startsWith("image/") ? <Image className="survey-upload-image" src={file.previewData} alt={`Preview of ${file.fileName}`} width={38} height={38} unoptimized /> : <span className="survey-file-icon"><FileText size={17} /></span>}<div><strong>{file.fileName}</strong><small>{(file.sizeBytes / 1024).toFixed(0)} KB</small></div>{file.mimeType === "application/pdf" && <a href={file.previewData} target="_blank" rel="noreferrer">Preview PDF</a>}<button type="button" aria-label={`Remove ${file.fileName}`} onClick={() => setUploads((current) => current.filter((entry) => entry.id !== file.id))}><X size={14} /></button></article>)}</div>}
      </section>
      <footer className="survey-form-actions"><Link className="button button-secondary" href="/dashboard/board-of-survey">Cancel</Link><button className="primary-action" type="submit" disabled={form.formState.isSubmitting}>{form.formState.isSubmitting ? "Recording..." : "Record for Board of Survey"}</button></footer>
    </form>
  </div>;
}
