"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { useAuth } from "../../../../components/AuthProvider";
import { useToast } from "../../../../src/components/ui/ToastProvider";
import { inventoryService, type ItemListRecord } from "../../../../src/lib/inventory-service";

type ReturnLineInput = { itemId: string; quantity: number; classification: "serviceable" | "unserviceable"; reason: string };
const blankLine = (): ReturnLineInput => ({ itemId: "", quantity: 1, classification: "serviceable", reason: "" });

export default function NewReturnPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const router = useRouter();
  const [items, setItems] = useState<ItemListRecord[]>([]);
  const [lines, setLines] = useState<ReturnLineInput[]>([blankLine()]);
  const [busy, setBusy] = useState(false);
  useEffect(() => { inventoryService.getItems().then(setItems).catch(() => showToast("Could not load inventory items.", "error")); }, [showToast]);
  if (user?.role !== "department-user") return <section className="surface placeholder-page"><h1>Access restricted</h1><p>Department staff submit returns for their assigned unit.</p></section>;
  const update = (index: number, patch: Partial<ReturnLineInput>) => setLines((current) => current.map((line, lineIndex) => lineIndex === index ? { ...line, ...patch } : line));
  const submit = async () => {
    if (!user.department) { showToast("Your account needs an assigned department.", "error"); return; }
    setBusy(true);
    try { await inventoryService.createDepartmentReturn({ department: user.department, lines }, user.id); showToast("Return submitted to the Head of Stores for inspection."); router.push("/dashboard/returns"); }
    catch (error) { showToast(error instanceof Error ? error.message : "Could not submit this return.", "error"); }
    finally { setBusy(false); }
  };
  return <div className="dashboard-page return-form-page"><Link className="back-link" href="/dashboard/returns">Back to returns</Link><div className="page-heading"><div><p className="eyebrow-label">{user.department}</p><h1>Submit returned items</h1><p>List each item, its condition, quantity, and reason. The Head of Stores will inspect and confirm its classification.</p></div></div>
    <section className="surface return-form-lines">{lines.map((line, index) => <article className="return-line-card" key={index}><header><h2>Item {index + 1}</h2>{lines.length > 1 && <button className="button button-secondary" type="button" onClick={() => setLines((current) => current.filter((_, lineIndex) => lineIndex !== index))}><Trash2 size={14} /> Remove</button>}</header><div className="return-line-fields"><label>Item<select value={line.itemId} onChange={(event) => update(index, { itemId: event.target.value })}><option value="">Choose item</option>{items.map((item) => <option key={item.id} value={item.id}>{item.sku} · {item.name}</option>)}</select></label><label>Quantity<input type="number" min="1" step="1" value={line.quantity} onChange={(event) => update(index, { quantity: Number(event.target.value) })} /></label><label>Initial condition<select value={line.classification} onChange={(event) => update(index, { classification: event.target.value as ReturnLineInput["classification"] })}><option value="serviceable">Serviceable</option><option value="unserviceable">Unserviceable</option></select></label></div><label className="return-reason">Reason<textarea rows={3} value={line.reason} onChange={(event) => update(index, { reason: event.target.value })} placeholder="Why is the item being returned? Describe its condition." /></label></article>)}<div className="return-form-actions"><button className="button button-secondary" type="button" onClick={() => setLines((current) => [...current, blankLine()])}><Plus size={14} /> Add item</button><button className="primary-action" type="button" disabled={busy} onClick={() => void submit()}>{busy ? "Submitting..." : "Submit return"}</button></div></section>
  </div>;
}
