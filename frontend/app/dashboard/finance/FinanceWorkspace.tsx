"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useAuth } from "../../../components/AuthProvider";
import { StatusBadge } from "../../../src/components/ui/StatusBadge";
import { inventoryService, type ReportsSnapshot } from "../../../src/lib/inventory-service";
import { formatCurrency } from "../../../src/lib/money";
import { useToast } from "../../../src/components/ui/ToastProvider";
import type { User, UserRole } from "../../../src/types/domain";

type OpeningCostRecord = Awaited<ReturnType<typeof inventoryService.getOpeningStockCostQueue>>[number];
type BudgetRecord = Awaited<ReturnType<typeof inventoryService.getBudgetOverview>>[number];

export function FinanceWorkspace() {
  const { user } = useAuth();
  const [snapshot, setSnapshot] = useState<ReportsSnapshot | null>(null);
  const [opening, setOpening] = useState<OpeningCostRecord[]>([]);
  const [budgets, setBudgets] = useState<BudgetRecord[]>([]);
  const [openingCosts, setOpeningCosts] = useState<Record<string, number>>({});
  const [receiptCosts, setReceiptCosts] = useState<Record<string, number[]>>({});
  const [pettyCashAmounts, setPettyCashAmounts] = useState<Record<string, number>>({});
  const [budgetEdits, setBudgetEdits] = useState<Record<string, number>>({});
  const [completedReceiptCosts, setCompletedReceiptCosts] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const { showToast } = useToast();

  useEffect(() => {
    let active = true;
    Promise.all([inventoryService.getReportsSnapshot(), inventoryService.getOpeningStockCostQueue(), inventoryService.getBudgetOverview()])
      .then(([reportData, openingRows, budgetRows]) => {
        if (!active) return;
        setSnapshot(reportData);
        setOpening(openingRows);
        setOpeningCosts(Object.fromEntries(openingRows.map((row) => [row.itemId, row.unitCost])));
        setBudgets(budgetRows);
        setBudgetEdits(Object.fromEntries(budgetRows.map((row) => [`${row.department}:${row.fiscalYear}`, row.allocated])));
      })
      .catch(() => { if (active) showToast("Could not load Finance Director controls.", "error"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [showToast]);

  if (!user || user.role !== "director-finance") return <section className="surface placeholder-page"><h1>Access restricted</h1><p>This Finance workspace is only available to the Finance Director.</p></section>;

  const saveOpening = async (itemId: string) => {
    setSaving(itemId);
    try { await inventoryService.recordOpeningStockCost(itemId, Number(openingCosts[itemId]), user.id); setOpening((rows) => rows.map((row) => row.itemId === itemId ? { ...row, costed: true } : row)); showToast("Opening stock cost recorded."); }
    catch (error) { showToast(error instanceof Error ? error.message : "Could not update cost.", "error"); }
    finally { setSaving(null); }
  };
  const reverseOpening = async (itemId: string) => {
    const reason = window.prompt("Why should this opening stock cost be reversed? Enter at least five characters.");
    if (!reason) return;
    try { await inventoryService.reverseOpeningStockCost(itemId, reason, user.id); setOpening((rows) => rows.map((row) => row.itemId === itemId ? { ...row, costed: false, unitCost: 0 } : row)); showToast("Opening stock cost reversed and logged."); }
    catch (error) { showToast(error instanceof Error ? error.message : "Could not reverse cost.", "error"); }
  };
  const saveReceipt = async (receiptId: string, count: number) => {
    setSaving(receiptId);
    try { await inventoryService.recordReceiptCosts(receiptId, (receiptCosts[receiptId] ?? []).slice(0, count), user.id); setCompletedReceiptCosts((current) => new Set(current).add(receiptId)); showToast("Receipt costs recorded."); }
    catch (error) { showToast(error instanceof Error ? error.message : "Could not update costs.", "error"); }
    finally { setSaving(null); }
  };
  const savePettyCash = async (receiptId: string) => {
    setSaving(`petty-${receiptId}`);
    try { await inventoryService.recordPettyCashAmount(receiptId, Number(pettyCashAmounts[receiptId] ?? 0), user.id); setCompletedReceiptCosts((current) => new Set(current).add(receiptId)); showToast("Petty cash amount recorded."); }
    catch (error) { showToast(error instanceof Error ? error.message : "Could not save petty cash amount.", "error"); }
    finally { setSaving(null); }
  };
  const saveBudget = async (department: string, fiscalYear: number) => {
    const key = `${department}:${fiscalYear}`;
    setSaving(key);
    try { setBudgets(await inventoryService.setBudgetAllocation(department, fiscalYear, Number(budgetEdits[key]), user.id)); showToast("Budget allocation updated."); }
    catch (error) { showToast(error instanceof Error ? error.message : "Could not update the budget.", "error"); }
    finally { setSaving(null); }
  };

  return <div className="dashboard-page finance-workspace">
    <div className="page-heading"><div><p className="eyebrow-label">Finance Director</p><h1>Finance</h1><p>Cost received goods, enter petty cash amounts, and monitor budgets.</p></div></div>
    {loading ? <section className="surface state-message" role="status">Loading Finance workspace...</section> : !snapshot ? <section className="surface state-message error-state">Finance data could not be loaded. Refresh the page to try again.</section> : <>
      <section className="surface finance-cost-panel"><div className="surface-heading"><div><h2>Unit cost entry</h2><p>Enter costs for received goods and opening stock. Storekeepers record quantities.</p></div></div>
        <h3>Opening stock</h3>{opening.length === 0 ? <p>No opening stock quantities are awaiting cost entry.</p> : <div className="finance-cost-grid">{opening.map((record) => <form key={record.itemId} onSubmit={(event) => { event.preventDefault(); void saveOpening(record.itemId); }}><strong>{record.sku} · {record.itemName}</strong><span>{record.quantity} {record.unit}</span>{record.costed ? <><span>Unit cost: {formatCurrency(record.unitCost)}</span><button className="button button-secondary" type="button" onClick={() => void reverseOpening(record.itemId)}>Reverse opening cost</button></> : <><label>Unit cost (GH₵)<input type="number" min="0" step="0.01" value={openingCosts[record.itemId] ?? 0} onChange={(event) => setOpeningCosts((current) => ({ ...current, [record.itemId]: Number(event.target.value) }))} /></label><button className="button inventory-add-button" disabled={saving === record.itemId}>{saving === record.itemId ? "Saving..." : "Save cost"}</button></>}</form>)}</div>}
        <h3>Received goods awaiting costing</h3><div className="finance-cost-grid">{snapshot.receipts.filter((receipt) => receipt.lines?.length && receipt.purchaseType !== "petty-cash" && receipt.costingStatus === "Awaiting costing" && !completedReceiptCosts.has(receipt.id)).map((receipt) => { const lines = receipt.lines ?? []; const values = receiptCosts[receipt.id] ?? lines.map((line) => line.unitCost); return <form key={receipt.id} onSubmit={(event) => { event.preventDefault(); void saveReceipt(receipt.id, lines.length); }}><strong>{receipt.reference} · {receipt.supplier}</strong>{lines.map((line, index) => <label key={`${line.itemId}-${index}`}>{snapshot.items.find((item) => item.id === line.itemId)?.name ?? line.itemId} · {line.quantity} units<input aria-label={`Unit cost for ${receipt.reference} line ${index + 1}`} type="number" min="0" step="0.01" value={values[index] ?? 0} onChange={(event) => setReceiptCosts((current) => ({ ...current, [receipt.id]: lines.map((_entry, lineIndex) => lineIndex === index ? Number(event.target.value) : (current[receipt.id] ?? lines.map((entry) => entry.unitCost))[lineIndex]) }))} /></label>)}<button className="button inventory-add-button" disabled={saving === receipt.id}>{saving === receipt.id ? "Saving..." : "Save receipt costs"}</button></form>; })}{!snapshot.receipts.some((receipt) => receipt.lines?.length && receipt.purchaseType !== "petty-cash" && receipt.costingStatus === "Awaiting costing" && !completedReceiptCosts.has(receipt.id)) && <p>No received goods are awaiting costing.</p>}</div>
        <h3>Petty cash amounts</h3><div className="finance-cost-grid">{snapshot.receipts.filter((receipt) => receipt.purchaseType === "petty-cash" && receipt.costingStatus === "Awaiting costing" && !completedReceiptCosts.has(receipt.id)).map((receipt) => <form key={receipt.id} onSubmit={(event) => { event.preventDefault(); void savePettyCash(receipt.id); }}><strong>{receipt.reference} · {receipt.supplier}</strong><span>{receipt.totalQuantity} units · {receipt.budgetDepartment ?? "Unassigned"}</span><label>Petty cash amount (GH₵)<input type="number" min="0" step="0.01" value={pettyCashAmounts[receipt.id] ?? 0} onChange={(event) => setPettyCashAmounts((current) => ({ ...current, [receipt.id]: Number(event.target.value) }))} /></label><button className="button inventory-add-button" disabled={saving === `petty-${receipt.id}`}>{saving === `petty-${receipt.id}` ? "Saving..." : "Save petty cash amount"}</button></form>)}{!snapshot.receipts.some((receipt) => receipt.purchaseType === "petty-cash" && receipt.costingStatus === "Awaiting costing" && !completedReceiptCosts.has(receipt.id)) && <p>No petty cash purchases are awaiting an amount.</p>}</div>
      </section>
      <section className="surface finance-cost-panel" id="budget-overview"><div className="surface-heading"><div><h2>Budgets</h2><p>Review expenditure and update allocated budgets by department and fiscal year.</p></div></div><div className="finance-cost-grid">{budgets.map((budget) => { const key = `${budget.department}:${budget.fiscalYear}`; return <form key={key} onSubmit={(event) => { event.preventDefault(); void saveBudget(budget.department, budget.fiscalYear); }}><strong>{budget.department} · {budget.fiscalYear}</strong><span>Spent {formatCurrency(budget.spent)} · Remaining {formatCurrency(budget.remaining)}</span><label>Allocated budget (GH₵)<input type="number" min="0" step="0.01" value={budgetEdits[key] ?? budget.allocated} onChange={(event) => setBudgetEdits((current) => ({ ...current, [key]: Number(event.target.value) }))} /></label><span>{Math.round(budget.utilization * 100)}% used</span><button className="button inventory-add-button" disabled={saving === key}>{saving === key ? "Saving..." : "Save budget"}</button></form>; })}{budgets.length === 0 && <p>No budget records are configured.</p>}</div></section>
    </>}
  </div>;
}

const roleOptions: { role: UserRole; label: string }[] = [
  { role: "storekeeper", label: "Storekeeper" },
  { role: "department-user", label: "Requesting Unit" },
  { role: "head-of-stores", label: "Head of Stores" },
  { role: "director-finance", label: "Finance Director" },
  { role: "internal-audit", label: "Auditor" },
];

export function UserManagementWorkspace() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [accounts, setAccounts] = useState<User[]>([]);
  const [newAccount, setNewAccount] = useState({ name: "", email: "", role: "storekeeper" as UserRole, department: "" });
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    inventoryService.getUserAccounts().then((rows) => { if (active) setAccounts(rows); }).catch(() => { if (active) showToast("Could not load user accounts.", "error"); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [showToast]);
  if (!user || user.role !== "director-finance") return <section className="surface placeholder-page"><h1>Access restricted</h1><p>User accounts are only available to the Finance Director.</p></section>;

  const createAccount = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try { const created = await inventoryService.createUserAccount(newAccount, user.id); setAccounts((current) => [...current, created]); setNewAccount({ name: "", email: "", role: "storekeeper", department: "" }); showToast("User account created."); }
    catch (error) { showToast(error instanceof Error ? error.message : "Could not create user account.", "error"); }
    finally { setSaving(false); }
  };
  const toggleAccount = async (account: User) => {
    try { const updated = await inventoryService.setUserAccountActive(account.id, account.active === false, user.id); setAccounts((current) => current.map((entry) => entry.id === account.id ? updated : entry)); showToast(updated.active ? "Account activated." : "Account deactivated."); }
    catch (error) { showToast(error instanceof Error ? error.message : "Could not update account.", "error"); }
  };

  return <div className="dashboard-page user-management-page"><div className="page-heading"><div><p className="eyebrow-label">Finance Director</p><h1>Manage users</h1><p>Create and manage access for the five system roles.</p></div></div>
    <section className="surface finance-cost-panel"><div className="surface-heading"><div><h2>User accounts</h2><p>Set a role and department for each account.</p></div></div>
      <form className="finance-account-form" onSubmit={(event) => void createAccount(event)}><label>Name<input required minLength={2} value={newAccount.name} onChange={(event) => setNewAccount((current) => ({ ...current, name: event.target.value }))} /></label><label>Email<input required type="email" value={newAccount.email} onChange={(event) => setNewAccount((current) => ({ ...current, email: event.target.value }))} /></label><label>Role<select value={newAccount.role} onChange={(event) => setNewAccount((current) => ({ ...current, role: event.target.value as UserRole }))}>{roleOptions.map((option) => <option key={option.role} value={option.role}>{option.label}</option>)}</select></label><label>Department (optional)<input value={newAccount.department} onChange={(event) => setNewAccount((current) => ({ ...current, department: event.target.value }))} /></label><button className="button inventory-add-button" disabled={saving}>{saving ? "Creating..." : "Create account"}</button></form>
      {loading ? <p role="status">Loading user accounts...</p> : <div className="finance-account-list">{accounts.map((account) => <div key={account.id}><span><strong>{account.name}</strong><small>{account.email} · {roleOptions.find((option) => option.role === account.role)?.label ?? account.role}{account.department ? ` · ${account.department}` : ""}</small></span><StatusBadge tone={account.active === false ? "neutral" : "success"}>{account.active === false ? "Inactive" : "Active"}</StatusBadge><button className="button button-secondary" type="button" onClick={() => void toggleAccount(account)} disabled={account.id === user.id}>{account.active === false ? "Activate" : "Deactivate"}</button></div>)}{accounts.length === 0 && <p>No user accounts are available.</p>}</div>}
    </section>
  </div>;
}
