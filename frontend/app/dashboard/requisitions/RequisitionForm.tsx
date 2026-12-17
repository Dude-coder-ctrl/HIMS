"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Plus, Trash2 } from "lucide-react";
import { useAuth } from "../../../components/AuthProvider";
import { useToast } from "../../../src/components/ui/ToastProvider";
import { inventoryService, type ItemListRecord } from "../../../src/lib/inventory-service";

const schema = z.object({ lines: z.array(z.object({ itemId: z.string().min(1, "Choose an item."), quantity: z.coerce.number().int().min(1, "Request at least one unit."), purpose: z.string().trim().min(3, "Enter why this item is needed.") })).min(1, "Add at least one item.") });
type Input = z.input<typeof schema>;
type Values = z.output<typeof schema>;
const blankLine = { itemId: "", quantity: 1, purpose: "" };

export function RequisitionForm() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const router = useRouter();
  const [items, setItems] = useState<ItemListRecord[]>([]);
  const form = useForm<Input, unknown, Values>({ resolver: zodResolver(schema), defaultValues: { lines: [blankLine] } });
  const fields = useFieldArray({ control: form.control, name: "lines" });
  const watched = useWatch({ control: form.control, name: "lines" });
  useEffect(() => { inventoryService.getItems().then(setItems).catch(() => showToast("Could not load inventory items.", "error")); }, [showToast]);

  const save = async (values: Values, status: "draft" | "submitted") => {
    if (!user?.id || !user.department) { showToast("Your demo user needs a department to create a requisition.", "error"); return; }
    try {
      const request = await inventoryService.createRequisition({ requesterId: user.id, department: user.department, lines: values.lines, status });
      showToast(status === "draft" ? "Requisition saved as a draft." : "Requisition submitted to the Head of Stores.");
      router.push(`/dashboard/requisitions/${request.id}`);
    } catch (error) { showToast(error instanceof Error ? error.message : "Could not save requisition.", "error"); }
  };

  if (user?.role !== "department-user") return <section className="surface placeholder-page"><h1>Access restricted</h1><p>Department users create requisitions for their department.</p></section>;
  const errors = form.formState.errors;
  return <div className="dashboard-page requisition-form-page">
    <div className="page-heading"><div><p className="eyebrow-label"><Link href="/dashboard/requisitions">My requisitions</Link> / New request</p><h1>New requisition</h1><p>Request supplies from the university store.</p></div></div>
    <form className="surface requisition-form" onSubmit={form.handleSubmit((values) => save(values, "submitted"))} noValidate>
      <div className="requisition-form-section"><h2>Request details</h2><div className="requisition-meta"><div><span>Department</span><strong>{user.department}</strong></div><div><span>Requested by</span><strong>{user.name}</strong></div></div><p>Enter a separate purpose for every requested item.</p></div>
      <div className="requisition-form-section"><div className="receipt-section-heading"><div><h2>Requested items</h2><p>The Head of Stores reviews and issues approved quantities.</p></div><button type="button" className="button button-secondary" onClick={() => fields.append({ ...blankLine })}><Plus size={14} /> Add item</button></div>
        {errors.lines?.message && <small className="field-error">{errors.lines.message}</small>}
        <div className="request-edit-lines">{fields.fields.map((field, index) => { const selected = items.find((item) => item.id === watched?.[index]?.itemId); return <div className="request-edit-line" key={field.id}><div className="form-field"><label htmlFor={`request-item-${index}`}>Item</label><select id={`request-item-${index}`} {...form.register(`lines.${index}.itemId`)}><option value="">Select item</option>{items.map((item) => <option value={item.id} key={item.id}>{item.sku} · {item.name}</option>)}</select>{errors.lines?.[index]?.itemId && <small className="field-error">{errors.lines[index]?.itemId?.message}</small>}{selected && <small>Available now: {selected.quantity} {selected.unit}</small>}</div><div className="form-field"><label htmlFor={`request-qty-${index}`}>Quantity</label><input id={`request-qty-${index}`} type="number" min="1" step="1" {...form.register(`lines.${index}.quantity`)} />{errors.lines?.[index]?.quantity && <small className="field-error">{errors.lines[index]?.quantity?.message}</small>}</div><div className="form-field request-item-purpose"><label htmlFor={"request-purpose-" + index}>Purpose for this item</label><textarea id={"request-purpose-" + index} rows={2} placeholder={selected ? "Why is " + selected.name + " needed?" : "Describe why this item is needed"} {...form.register(("lines." + index + ".purpose") as never)} />{errors.lines?.[index]?.purpose && <small className="field-error">{errors.lines[index]?.purpose?.message}</small>}</div>{fields.fields.length > 1 && <button className="request-remove-line" type="button" aria-label={`Remove line ${index + 1}`} onClick={() => fields.remove(index)}><Trash2 size={15} /></button>}</div>; })}</div>
      </div>
      <div className="requisition-form-actions"><Link className="button button-secondary button-cancel" href="/dashboard/requisitions">Cancel</Link><button className="button button-secondary" type="button" disabled={form.formState.isSubmitting} onClick={form.handleSubmit((values) => save(values, "draft"))}>Save draft</button><button className="primary-action" type="submit" disabled={form.formState.isSubmitting}>{form.formState.isSubmitting ? "Saving..." : "Submit requisition"}</button></div>
    </form>
  </div>;
}
