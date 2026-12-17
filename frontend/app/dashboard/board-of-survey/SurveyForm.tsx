"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useAuth } from "../../../components/AuthProvider";
import { useToast } from "../../../src/components/ui/ToastProvider";
import { inventoryService, type UnserviceableRecordView } from "../../../src/lib/inventory-service";
import { formatCurrency } from "../../../src/lib/money";

const schema = z.object({ unserviceableRecordId: z.string().min(1, "Choose an approved unserviceable register entry."), quantity: z.coerce.number().int().min(1, "Enter at least one item."), reason: z.string().trim().min(5, "Describe the proposed sale or disposal.") });
type Input = z.input<typeof schema>;
type Values = z.output<typeof schema>;

export function SurveyForm() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const router = useRouter();
  const [entries, setEntries] = useState<UnserviceableRecordView[]>([]);
  const form = useForm<Input, unknown, Values>({ resolver: zodResolver(schema), defaultValues: { unserviceableRecordId: "", quantity: 1, reason: "" } });
  const selectedId = useWatch({ control: form.control, name: "unserviceableRecordId" });
  const quantity = Number(useWatch({ control: form.control, name: "quantity" })) || 0;
  const selected = entries.find((entry) => entry.id === selectedId);
  useEffect(() => { inventoryService.getUnserviceableRegister().then((records) => setEntries(records.filter((entry) => entry.availableForSurvey > 0))).catch(() => showToast("Could not load the unserviceable register.", "error")); }, [showToast]);

  const submit = async (values: Values) => {
    try {
      const record = await inventoryService.createBoardSurvey({ unserviceableRecordId: values.unserviceableRecordId, quantity: values.quantity, reason: values.reason, serialNumbers: [], attachments: [] }, user?.id ?? "");
      showToast("Unserviceable item submitted to Board of Survey.");
      router.push(`/dashboard/board-of-survey/${record.id}`);
    } catch (error) { showToast(error instanceof Error ? error.message : "Could not record this item.", "error"); }
  };

  if (user?.role !== "head-of-stores") return <section className="surface placeholder-page"><h1>Access restricted</h1><p>Only the Head of Stores can list approved unserviceable stock for survey.</p></section>;
  const errors = form.formState.errors;
  return <div className="dashboard-page survey-form-page"><div className="page-heading"><div><p className="eyebrow-label"><Link href="/dashboard/board-of-survey">Board of Survey</Link> / New record</p><h1>List unserviceable stock for survey</h1><p>Only quantities approved in the Unserviceable Register are eligible.</p></div></div>
    <form className="surface survey-form" onSubmit={form.handleSubmit(submit)} noValidate>
      <section className="survey-form-section"><h2>Approved unserviceable stock</h2>
        <div className="survey-form-grid"><label><span>Register entry <b>*</b></span><select {...form.register("unserviceableRecordId")}><option value="">Select approved stock</option>{entries.map((entry) => <option value={entry.id} key={entry.id}>{entry.itemCode} · {entry.itemName} | {entry.originDepartment} | {entry.availableForSurvey} {entry.unit} available</option>)}</select>{errors.unserviceableRecordId && <small className="field-error">{errors.unserviceableRecordId.message}</small>}</label>
          <label><span>Quantity for survey <b>*</b></span><input type="number" min="1" max={selected?.availableForSurvey} step="1" {...form.register("quantity")} />{selected && <small>Available for survey: {selected.availableForSurvey} {selected.unit}</small>}{errors.quantity && <small className="field-error">{errors.quantity.message}</small>}</label>
          <div className="survey-value-preview"><span>Estimated book value</span><strong>{formatCurrency(quantity * (selected?.unitValue ?? 0))}</strong><small>From the originating register entry</small></div>
        </div>
        {selected && <p className="survey-reason-box"><strong>Origin: {selected.originDepartment}</strong><br />{selected.reason}</p>}
        <label className="survey-reason"><span>Proposed sale or disposal reason <b>*</b></span><textarea rows={4} placeholder="Describe the proposed sale or disposal" {...form.register("reason")} />{errors.reason && <small className="field-error">{errors.reason.message}</small>}</label>
      </section>
      <div className="requisition-form-actions"><Link className="button button-secondary button-cancel" href="/dashboard/board-of-survey">Cancel</Link><button className="primary-action" type="submit" disabled={form.formState.isSubmitting}>{form.formState.isSubmitting ? "Submitting..." : "Submit to Board of Survey"}</button></div>
    </form>
  </div>;
}
