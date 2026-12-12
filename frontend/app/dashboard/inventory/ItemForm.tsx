"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { useAuth } from "../../../components/AuthProvider";
import { inventoryService } from "../../../src/lib/inventory-service";
import { formatCurrency } from "../../../src/lib/money";
import { useToast } from "../../../src/components/ui/ToastProvider";
import { Modal } from "../../../src/components/ui/Modal";
import type { ItemListRecord } from "../../../src/lib/inventory-service";

const optionalQuantity = z.number().int("Use a whole number.").nonnegative("Value cannot be negative.").optional();
const itemSchema = z.object({
  sku: z.string().trim().min(1, "Enter an item code."),
  name: z.string().trim().min(2, "Enter an item name."),
  categoryId: z.string().min(1, "Choose a category."),
  unit: z.string().trim().min(1, "Enter a unit of measure."),
  openingQuantity: z.number().int("Use a whole number.").nonnegative("Opening quantity cannot be negative."),
  unitValue: z.number().nonnegative("Unit cost cannot be negative."),
  minimumQuantity: optionalQuantity,
  reorderLevel: optionalQuantity,
  maximumQuantity: optionalQuantity,
  leadTimeDays: optionalQuantity,
  tracksSerialNumbers: z.boolean(),
}).superRefine((values, context) => {
  if (values.minimumQuantity !== undefined && values.reorderLevel !== undefined && values.minimumQuantity > values.reorderLevel) context.addIssue({ code: "custom", path: ["reorderLevel"], message: "Reorder level must be at least the minimum quantity." });
  if (values.reorderLevel !== undefined && values.maximumQuantity !== undefined && values.reorderLevel > values.maximumQuantity) context.addIssue({ code: "custom", path: ["maximumQuantity"], message: "Maximum quantity must be at least the reorder level." });
  if (values.minimumQuantity !== undefined && values.maximumQuantity !== undefined && values.minimumQuantity > values.maximumQuantity) context.addIssue({ code: "custom", path: ["maximumQuantity"], message: "Maximum quantity must be at least the minimum quantity." });
});
type ItemFormValues = z.infer<typeof itemSchema>;
const categorySchema = z.object({ name: z.string().trim().min(2, "Enter a category name."), description: z.string().trim().min(3, "Add a short description.") });

function numberRegistration(register: ReturnType<typeof useForm<ItemFormValues>>["register"], name: "openingQuantity" | "unitValue" | "minimumQuantity" | "reorderLevel" | "maximumQuantity" | "leadTimeDays") {
  return register(name, { setValueAs: (value) => value === "" ? undefined : Number(value) });
}

export function ItemForm({ itemId }: { itemId?: string }) {
  const router = useRouter();
  const { user } = useAuth();
  const { showToast } = useToast();
  const [item, setItem] = useState<ItemListRecord | null>(null);
  const [categories, setCategories] = useState<{ id: string; name: string; description: string; active: boolean }[]>([]);
  const [loading, setLoading] = useState(Boolean(itemId));
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [savingCategory, setSavingCategory] = useState(false);
  const editing = Boolean(itemId);
  const form = useForm<ItemFormValues>({ resolver: zodResolver(itemSchema), defaultValues: { sku: "", name: "", categoryId: "", unit: "each", openingQuantity: 0, unitValue: 0, tracksSerialNumbers: false } });
  const categoryForm = useForm<z.infer<typeof categorySchema>>({ resolver: zodResolver(categorySchema), defaultValues: { name: "", description: "" } });

  useEffect(() => {
    let active = true;
    Promise.all([inventoryService.getCatalog(), itemId ? inventoryService.getItem(itemId) : Promise.resolve(null)]).then(([catalog, record]) => {
      if (!active) return;
      setCategories(catalog.categories);
      if (itemId && record) {
        setItem(record.item);
        form.reset({ sku: record.item.sku, name: record.item.name, categoryId: record.item.categoryId, unit: record.item.unit, openingQuantity: record.item.quantity, unitValue: record.item.unitValue, minimumQuantity: record.item.minimumQuantity, reorderLevel: record.item.reorderLevel, maximumQuantity: record.item.maximumQuantity, leadTimeDays: record.item.leadTimeDays, tracksSerialNumbers: record.item.tracksSerialNumbers ?? false });
      }
      setLoading(false);
    }).catch(() => { if (active) { setLoading(false); showToast("Could not load item form data.", "error"); } });
    return () => { active = false; };
  }, [itemId, form, showToast]);

  const submit = async (values: ItemFormValues) => {
    try {
      if (itemId) {
        const { openingQuantity: _openingQuantity, ...fields } = values;
        void _openingQuantity;
        await inventoryService.updateItem(itemId, fields, user?.id ?? "");
      }
      else await inventoryService.createItem(values, user?.id ?? "USR-001");
      showToast(editing ? "Item details updated." : "Item created and opening stock recorded.");
      router.push(itemId ? `/dashboard/inventory/${itemId}` : "/dashboard/inventory");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Could not save item.", "error");
    }
  };

  const createCategory = async (values: z.infer<typeof categorySchema>) => {
    setSavingCategory(true);
    try {
      const category = await inventoryService.createCategory(values, user?.id ?? "");
      setCategories((current) => [...current, category]);
      form.setValue("categoryId", category.id, { shouldValidate: true });
      categoryForm.reset();
      setCategoryOpen(false);
      showToast("Category added.");
    } catch (error) {
      categoryForm.setError("name", { message: error instanceof Error ? error.message : "Could not create category." });
    } finally { setSavingCategory(false); }
  };

  if (loading) return <div className="route-loading" role="status">Loading item details...</div>;
  if (editing && !item) return <section className="surface placeholder-page"><h1>Item not found</h1><Link href="/dashboard/inventory">Return to inventory</Link></section>;
  if (user?.role !== "storekeeper") return <section className="surface placeholder-page"><h1>Access restricted</h1><p>Only storekeepers can add or edit items.</p></section>;

  const errors = form.formState.errors;
  const field = (_name: keyof ItemFormValues, message?: string) => message && <span className="field-error" role="alert">{message}</span>;
  return <div className="item-form-page">
    <div className="page-heading"><div><p className="eyebrow-label"><Link href="/dashboard/inventory">Inventory</Link> / {editing ? "Edit item" : "New item"}</p><h1>{editing ? "Edit item" : "Add item"}</h1><p>{editing ? "Update catalog details. Existing stock remains transaction-based." : "Add a catalog item and record its opening quantity."}</p></div></div>
    <form className="surface item-form-card" onSubmit={form.handleSubmit(submit)} noValidate>
      <div className="item-form-section"><h2>Item details</h2><p>Identify the item and how it is measured.</p>
        <div className="item-form-grid">
          <div className="form-field"><label htmlFor="item-code">Item code</label><input id="item-code" {...form.register("sku")} aria-invalid={Boolean(errors.sku)} />{field("sku", errors.sku?.message)}</div>
          <div className="form-field"><label htmlFor="item-name">Item name</label><input id="item-name" {...form.register("name")} aria-invalid={Boolean(errors.name)} />{field("name", errors.name?.message)}</div>
          <div className="form-field"><label htmlFor="item-category">Category</label><div className="category-select-row"><select id="item-category" {...form.register("categoryId")}><option value="">Choose a category</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select><button type="button" className="button button-secondary" onClick={() => setCategoryOpen(true)}>Add category</button></div>{field("categoryId", errors.categoryId?.message)}</div>
          <div className="form-field"><label htmlFor="item-unit">Unit of measure</label><input id="item-unit" placeholder="each, box, ream..." {...form.register("unit")} aria-invalid={Boolean(errors.unit)} />{field("unit", errors.unit?.message)}</div>
        </div>
      </div>

      <div className="item-form-section"><h2>Stock and cost</h2><p>Opening stock is recorded as a posted receipt; later changes require transactions.</p>
        <div className="item-form-grid">
          <div className="form-field"><label htmlFor="opening-quantity">{editing ? "Current quantity (read only)" : "Opening quantity"}</label><input id="opening-quantity" type="number" min="0" step="1" readOnly={editing} {...numberRegistration(form.register, "openingQuantity")} />{field("openingQuantity", errors.openingQuantity?.message)}{editing && <small>To change stock, record a receipt or issue transaction.</small>}</div>
          <div className="form-field"><label htmlFor="unit-cost">Unit cost (GH₵)</label><input id="unit-cost" type="number" min="0" step="0.01" {...numberRegistration(form.register, "unitValue")} />{field("unitValue", errors.unitValue?.message)}{editing && item && <small>Current stock value: {formatCurrency(item.stockValue)}</small>}</div>
        </div>
      </div>

      <div className="item-form-section"><h2>Stock controls <span className="optional-label">Optional</span></h2><p>Set thresholds and lead time for stock planning.</p>
        <div className="item-form-grid item-form-grid-four">
          {([ ["minimumQuantity", "Minimum quantity"], ["reorderLevel", "Reorder level"], ["maximumQuantity", "Maximum quantity"], ["leadTimeDays", "Lead time (days)"] ] as const).map(([name, label]) => <div className="form-field" key={name}><label htmlFor={name}>{label}</label><input id={name} type="number" min="0" step="1" placeholder="Not set" {...numberRegistration(form.register, name)} />{field(name, errors[name]?.message)}</div>)}
          <label className="serial-option"><input type="checkbox" {...form.register("tracksSerialNumbers")} /><span><strong>Track serial numbers</strong><small>Record unique serials for each unit.</small></span></label>
        </div>
      </div>

      <div className="item-form-actions"><Link className="button button-secondary" href={editing && itemId ? `/dashboard/inventory/${itemId}` : "/dashboard/inventory"}>Cancel</Link><button className="primary-action" type="submit" disabled={form.formState.isSubmitting}>{form.formState.isSubmitting ? "Saving..." : editing ? "Save changes" : "Create item"}</button></div>
    </form>

    <Modal title="Create category" open={categoryOpen} onClose={() => setCategoryOpen(false)}><form className="category-modal-form" onSubmit={categoryForm.handleSubmit(createCategory)} noValidate><div className="form-field"><label htmlFor="category-name">Category name</label><input id="category-name" {...categoryForm.register("name")} />{categoryForm.formState.errors.name && <span className="field-error">{categoryForm.formState.errors.name.message}</span>}</div><div className="form-field"><label htmlFor="category-description">Description</label><input id="category-description" {...categoryForm.register("description")} />{categoryForm.formState.errors.description && <span className="field-error">{categoryForm.formState.errors.description.message}</span>}</div><div className="modal-actions"><button className="button button-secondary" type="button" onClick={() => setCategoryOpen(false)}>Cancel</button><button className="primary-action" type="submit" disabled={savingCategory}>{savingCategory ? "Saving..." : "Create category"}</button></div></form></Modal>
  </div>;
}
