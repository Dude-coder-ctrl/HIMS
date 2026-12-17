"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { ImagePlus, Plus, Trash2, X } from "lucide-react";
import { useAuth } from "../../../../components/AuthProvider";
import { useToast } from "../../../../src/components/ui/ToastProvider";
import { inventoryService, MAX_RETURN_PHOTOS_PER_ITEM, MAX_RETURN_PHOTO_SIZE_BYTES, type ItemListRecord } from "../../../../src/lib/inventory-service";
import type { Attachment } from "../../../../src/types/domain";

type ReturnPhoto = Attachment & { previewData: string };
type ReturnLineInput = { id: string; itemId: string; quantity: number; classification: "serviceable" | "unserviceable"; reason: string; attachments: ReturnPhoto[] };
const blankLine = (): ReturnLineInput => ({ id: crypto.randomUUID(), itemId: "", quantity: 1, classification: "serviceable", reason: "", attachments: [] });

function readPhoto(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read this photo."));
    reader.readAsDataURL(file);
  });
}

export default function NewReturnPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const router = useRouter();
  const [items, setItems] = useState<ItemListRecord[]>([]);
  const [lines, setLines] = useState<ReturnLineInput[]>(() => [blankLine()]);
  const [busy, setBusy] = useState(false);
  const [uploadingLineId, setUploadingLineId] = useState("");
  useEffect(() => { inventoryService.getItems().then(setItems).catch(() => showToast("Could not load inventory items.", "error")); }, [showToast]);
  if (user?.role !== "department-user") return <section className="surface placeholder-page"><h1>Access restricted</h1><p>Department staff submit returns for their assigned unit.</p></section>;
  const update = (lineId: string, patch: Partial<ReturnLineInput>) => setLines((current) => current.map((line) => line.id === lineId ? { ...line, ...patch } : line));
  const addPhotos = async (lineId: string, fileList: FileList | null) => {
    if (!fileList?.length || uploadingLineId === lineId) return;
    const line = lines.find((entry) => entry.id === lineId);
    if (!line) return;
    const remaining = MAX_RETURN_PHOTOS_PER_ITEM - line.attachments.length;
    if (remaining <= 0) { showToast("Each returned item can include up to " + MAX_RETURN_PHOTOS_PER_ITEM + " photos.", "error"); return; }
    const selected = Array.from(fileList);
    const photosToRead = selected.slice(0, remaining);
    let skipped = selected.length > remaining;
    const photos: ReturnPhoto[] = [];
    setUploadingLineId(lineId);
    try {
      for (const file of photosToRead) {
        if (!file.type.startsWith("image/") || file.type === "image/svg+xml" || file.size < 1 || file.size > MAX_RETURN_PHOTO_SIZE_BYTES) { skipped = true; continue; }
        try {
          photos.push({ id: "RETURN-PHOTO-" + crypto.randomUUID(), fileName: file.name, mimeType: file.type, sizeBytes: file.size, uploadedAt: new Date().toISOString(), previewData: await readPhoto(file) });
        } catch {
          skipped = true;
        }
      }
      if (photos.length) setLines((current) => current.map((entry) => entry.id === lineId ? { ...entry, attachments: [...entry.attachments, ...photos].slice(0, MAX_RETURN_PHOTOS_PER_ITEM) } : entry));
      if (skipped) showToast("Some files were skipped. Choose images up to 5 MB each, with no more than " + MAX_RETURN_PHOTOS_PER_ITEM + " photos per item.", "error");
    } finally {
      setUploadingLineId("");
    }
  };
  const removePhoto = (lineId: string, photoId: string) => setLines((current) => current.map((line) => line.id === lineId ? { ...line, attachments: line.attachments.filter((photo) => photo.id !== photoId) } : line));
  const submit = async () => {
    if (!user.department) { showToast("Your account needs an assigned department.", "error"); return; }
    setBusy(true);
    try { await inventoryService.createDepartmentReturn({ department: user.department, lines: lines.map(({ id, ...line }) => line) }, user.id); showToast("Return submitted to the Head of Stores for inspection."); router.push("/dashboard/returns"); }
    catch (error) { showToast(error instanceof Error ? error.message : "Could not submit this return.", "error"); }
    finally { setBusy(false); }
  };
  return <div className="dashboard-page return-form-page"><Link className="back-link" href="/dashboard/returns">Back to returns</Link><div className="page-heading"><div><p className="eyebrow-label">{user.department}</p><h1>Submit returned items</h1><p>List each item, its condition, quantity, and reason. The Head of Stores will inspect and confirm its classification.</p></div></div>
    <section className="surface return-form-lines">{lines.map((line, index) => <article className="return-line-card" key={line.id}>
      <header><h2>Item {index + 1}</h2>{lines.length > 1 && <button className="button button-secondary" type="button" onClick={() => setLines((current) => current.filter((entry) => entry.id !== line.id))}><Trash2 size={14} /> Remove</button>}</header>
      <div className="return-line-fields">
        <label>Item<select value={line.itemId} onChange={(event) => update(line.id, { itemId: event.target.value })}><option value="">Choose item</option>{items.map((item) => <option key={item.id} value={item.id}>{item.sku} · {item.name}</option>)}</select></label>
        <label>Quantity<input type="number" min="1" step="1" value={line.quantity} onChange={(event) => update(line.id, { quantity: Number(event.target.value) })} /></label>
        <label>Initial condition<select value={line.classification} onChange={(event) => update(line.id, { classification: event.target.value as ReturnLineInput["classification"] })}><option value="serviceable">Serviceable</option><option value="unserviceable">Unserviceable</option></select></label>
      </div>
      <label className="return-reason">Reason<textarea rows={3} value={line.reason} onChange={(event) => update(line.id, { reason: event.target.value })} placeholder="Why is the item being returned? Describe its condition." /></label>
      <div className="return-photo-section">
        <div className="return-photo-toolbar"><div className="return-photo-copy"><strong>Item photos <span>Optional</span></strong><small>Add pictures that show the item’s condition. Up to {MAX_RETURN_PHOTOS_PER_ITEM} photos, 5 MB each.</small></div>
          <label className="return-photo-picker"><input type="file" accept="image/*" multiple disabled={uploadingLineId === line.id || line.attachments.length >= MAX_RETURN_PHOTOS_PER_ITEM} onChange={(event) => { const files = event.currentTarget.files; event.currentTarget.value = ""; void addPhotos(line.id, files); }} /><ImagePlus size={15} />{uploadingLineId === line.id ? "Adding photos..." : "Add photos"}</label>
        </div>
        {line.attachments.length > 0 && <div className="return-photo-preview-grid">{line.attachments.map((photo, photoIndex) => <article className="return-photo-preview-card" key={photo.id}>
          <a className="return-photo-thumbnail" href={photo.previewData} target="_blank" rel="noreferrer" aria-label={"Open " + photo.fileName}><Image src={photo.previewData} alt={"Photo " + (photoIndex + 1) + " of returned item"} width={144} height={96} unoptimized /></a>
          <div className="return-photo-preview-meta"><span title={photo.fileName}>{photo.fileName}</span><button type="button" onClick={() => removePhoto(line.id, photo.id)} aria-label={"Remove " + photo.fileName}><X size={14} /></button></div>
        </article>)}</div>}
      </div>
    </article>)}<div className="return-form-actions"><button className="button button-secondary" type="button" onClick={() => setLines((current) => [...current, blankLine()])}><Plus size={14} /> Add item</button><button className="primary-action" type="button" disabled={busy || Boolean(uploadingLineId)} onClick={() => void submit()}>{busy ? "Submitting..." : "Submit return"}</button></div></section>
  </div>;
}
