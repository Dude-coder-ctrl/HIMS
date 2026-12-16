"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useAuth } from "../../../components/AuthProvider";
import { StatusBadge } from "../../../src/components/ui/StatusBadge";
import { inventoryService } from "../../../src/lib/inventory-service";
import { useToast } from "../../../src/components/ui/ToastProvider";
import type { User, UserRole } from "../../../src/types/domain";
import type { ReceiptListRecord } from "../../../src/lib/inventory-service";

const roleOptions: { role: UserRole; label: string }[] = [
  { role: "department-user", label: "Requesting Unit" },
  { role: "storekeeper", label: "Storekeeper" },
];

type OpeningCost = Awaited<ReturnType<typeof inventoryService.getOpeningStockCostQueue>>[number];
export function CostingWorkspace() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [receipts, setReceipts] = useState<ReceiptListRecord[]>([]);
  const [opening, setOpening] = useState<OpeningCost[]>([]);
  const [costs, setCosts] = useState<Record<string, number[]>>({});
  const [amounts, setAmounts] = useState<Record<string, number>>({});
  const [openingCosts, setOpeningCosts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const load = async () => {
    const [receiptRows, openingRows] = await Promise.all([inventoryService.getReceipts(), inventoryService.getOpeningStockCostQueue()]);
    setReceipts(receiptRows); setOpening(openingRows);
    setCosts(Object.fromEntries(receiptRows.map((row) => [row.id, row.lines?.map((line) => line.unitCost) ?? []])));
    setAmounts(Object.fromEntries(receiptRows.map((row) => [row.id, row.pettyCashAmount ?? 0])));
    setOpeningCosts(Object.fromEntries(openingRows.map((row) => [row.itemId, row.unitCost])));
  };
  useEffect(() => { let active = true; const timer = window.setTimeout(() => { void load().catch(() => showToast("Could not load expenditure entries.", "error")).finally(() => { if (active) setLoading(false); }); }, 0); return () => { active = false; window.clearTimeout(timer); }; }, [showToast]);
  if (!user || user.role !== "head-of-stores") return <section className="surface placeholder-page"><h1>Access restricted</h1><p>Expenditure entry is managed by the Head of Stores.</p></section>;
  const save = async (key: string, action: () => Promise<unknown>) => { setSaving(key); try { await action(); await load(); showToast("Expenditure entry recorded."); } catch (error) { showToast(error instanceof Error ? error.message : "Could not record expenditure.", "error"); } finally { setSaving(null); } };
  return <div className="dashboard-page finance-workspace"><div className="page-heading"><div><p className="eyebrow-label">Stores</p><h1>Expenditure entry</h1><p>Record unit costs for posted receipts. Expenditure remains available in reports.</p></div></div>
    {loading ? <section className="surface state-message" role="status">Loading expenditure entries...</section> : <>
      <section className="surface finance-cost-panel"><div className="surface-heading"><div><h2>Opening stock costs</h2></div></div><div className="finance-cost-grid">{opening.filter((entry) => !entry.costed).map((entry) => <form key={entry.itemId} onSubmit={(event) => { event.preventDefault(); void save(entry.itemId, () => inventoryService.recordOpeningStockCost(entry.itemId, openingCosts[entry.itemId] ?? 0, user.id)); }}><strong>{entry.sku} · {entry.itemName}</strong><span>{entry.quantity} {entry.unit}</span><label>Unit cost<input type="number" min="0" step="0.01" value={openingCosts[entry.itemId] ?? 0} onChange={(event) => setOpeningCosts((current) => ({ ...current, [entry.itemId]: Number(event.target.value) }))} /></label><button className="button inventory-add-button" disabled={saving === entry.itemId}>Save cost</button></form>)}{opening.every((entry) => entry.costed) && <p>No opening stock is awaiting a cost.</p>}</div></section>
      <section className="surface finance-cost-panel"><div className="surface-heading"><div><h2>Receipts awaiting expenditure entry</h2></div></div><div className="finance-cost-grid">{receipts.filter((entry) => entry.costingStatus === "Awaiting costing").map((receipt) => receipt.purchaseType === "petty-cash" ? <form key={receipt.id} onSubmit={(event) => { event.preventDefault(); void save(receipt.id, () => inventoryService.recordPettyCashAmount(receipt.id, amounts[receipt.id] ?? 0, user.id)); }}><strong>{receipt.reference} · {receipt.supplier}</strong><span>{receipt.totalQuantity} units</span><label>Total expenditure<input type="number" min="0" step="0.01" value={amounts[receipt.id] ?? 0} onChange={(event) => setAmounts((current) => ({ ...current, [receipt.id]: Number(event.target.value) }))} /></label><button className="button inventory-add-button" disabled={saving === receipt.id}>Save expenditure</button></form> : <form key={receipt.id} onSubmit={(event) => { event.preventDefault(); void save(receipt.id, () => inventoryService.recordReceiptCosts(receipt.id, costs[receipt.id] ?? [], user.id)); }}><strong>{receipt.reference} · {receipt.supplier}</strong>{(receipt.lines ?? []).map((line, index) => <label key={`${line.itemId}-${index}`}>Line {index + 1} · {line.quantity} units<input aria-label={`Unit cost for ${receipt.reference} line ${index + 1}`} type="number" min="0" step="0.01" value={costs[receipt.id]?.[index] ?? 0} onChange={(event) => setCosts((current) => ({ ...current, [receipt.id]: (current[receipt.id] ?? []).map((cost, costIndex) => costIndex === index ? Number(event.target.value) : cost) }))} /></label>)}<button className="button inventory-add-button" disabled={saving === receipt.id}>Save receipt costs</button></form>)}{receipts.every((entry) => entry.costingStatus !== "Awaiting costing") && <p>No receipts are awaiting expenditure entry.</p>}</div></section>
    </>}
  </div>;
}

export function UserManagementWorkspace() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [accounts, setAccounts] = useState<User[]>([]);
  const [newAccount, setNewAccount] = useState({ name: "", email: "", role: "department-user" as UserRole, department: "" });
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    inventoryService.getUserAccounts().then((rows) => { if (active) setAccounts(rows); }).catch(() => { if (active) showToast("Could not load user accounts.", "error"); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [showToast]);
  if (!user || user.role !== "head-of-stores") return <section className="surface placeholder-page"><h1>Access restricted</h1><p>Only the Head of Stores can manage staff accounts.</p></section>;

  const createAccount = async (event: FormEvent) => {
    event.preventDefault(); setSaving(true);
    try { const created = await inventoryService.createUserAccount(newAccount, user.id); setAccounts((current) => [...current, created]); setNewAccount({ name: "", email: "", role: "department-user", department: "" }); showToast("Staff account created."); }
    catch (error) { showToast(error instanceof Error ? error.message : "Could not create staff account.", "error"); }
    finally { setSaving(false); }
  };
  const editAccount = async (account: User) => {
    const name = window.prompt("Staff member name", account.name); if (name === null) return;
    const email = window.prompt("Staff email", account.email); if (email === null) return;
    const department = window.prompt("Department (leave blank for none)", account.department ?? ""); if (department === null) return;
    const role = window.prompt("Access level: department-user or storekeeper", account.role);
    if (!role || (role !== "department-user" && role !== "storekeeper")) { showToast("Choose a permitted access level.", "error"); return; }
    try { const updated = await inventoryService.updateUserAccount(account.id, { name, email, department, role }, user.id); setAccounts((current) => current.map((entry) => entry.id === account.id ? updated : entry)); showToast("Staff account updated."); }
    catch (error) { showToast(error instanceof Error ? error.message : "Could not update account.", "error"); }
  };
  const toggleAccount = async (account: User) => {
    try { const updated = await inventoryService.setUserAccountActive(account.id, account.active === false, user.id); setAccounts((current) => current.map((entry) => entry.id === account.id ? updated : entry)); showToast(updated.active ? "Account activated." : "Account deactivated."); }
    catch (error) { showToast(error instanceof Error ? error.message : "Could not update account.", "error"); }
  };

  return <div className="dashboard-page user-management-page"><div className="page-heading"><div><p className="eyebrow-label">Head of Stores</p><h1>Manage staff</h1><p>Enrol staff, assign permitted access levels, edit details or deactivate accounts.</p></div></div>
    <section className="surface finance-cost-panel"><div className="surface-heading"><div><h2>Staff accounts</h2><p>You can grant Requesting Unit or Storekeeper access.</p></div></div>
      <form className="finance-account-form" onSubmit={(event) => void createAccount(event)}><label>Name<input required minLength={2} value={newAccount.name} onChange={(event) => setNewAccount((current) => ({ ...current, name: event.target.value }))} /></label><label>Email<input required type="email" value={newAccount.email} onChange={(event) => setNewAccount((current) => ({ ...current, email: event.target.value }))} /></label><label>Access level<select value={newAccount.role} onChange={(event) => setNewAccount((current) => ({ ...current, role: event.target.value as UserRole }))}>{roleOptions.map((option) => <option key={option.role} value={option.role}>{option.label}</option>)}</select></label><label>Department<input value={newAccount.department} onChange={(event) => setNewAccount((current) => ({ ...current, department: event.target.value }))} /></label><button className="button inventory-add-button" disabled={saving}>{saving ? "Creating..." : "Create account"}</button></form>
      {loading ? <p role="status">Loading staff accounts...</p> : <div className="finance-account-list">{accounts.map((account) => <div key={account.id}><span><strong>{account.name}</strong><small>{account.email} · {roleOptions.find((option) => option.role === account.role)?.label ?? account.role}{account.department ? ` · ${account.department}` : ""}</small></span><StatusBadge tone={account.active === false ? "neutral" : "success"}>{account.active === false ? "Inactive" : "Active"}</StatusBadge><button className="button button-secondary" type="button" onClick={() => void editAccount(account)}>Edit</button><button className="button button-secondary" type="button" onClick={() => void toggleAccount(account)} disabled={account.id === user.id}>{account.active === false ? "Activate" : "Deactivate"}</button></div>)}{accounts.length === 0 && <p>No staff accounts are available.</p>}</div>}
    </section>
  </div>;
}
