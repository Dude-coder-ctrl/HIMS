import type { UserRole } from "../types/domain";

const moneyColumns = new Set([
  "unitvalue", "unitcost", "valueadjustment", "estimatedunitvalue", "estimatedunitcost", "totalestimate",
  "value", "stockvalue", "totalvalue", "disposedvalue", "pettycashamount", "allocated",
  "spent", "remaining", "utilization", "committed", "available", "amount", "cost", "expenditure",
  "budgetbalance", "budgetremaining", "estimatedcost", "estimatedamount", "expense", "expenses",
]);

const isMoneyColumn = (key: string) => moneyColumns.has(key.toLowerCase().replace(/[^a-z0-9]/g, ""));

export function buildRoleSafeCsv(rows: Record<string, unknown>[], role: UserRole, filePrefix = "hims-report") {
  const financeDirector = role === "director-finance";
  const safeRows = rows.map((row) => Object.fromEntries(Object.entries(row).filter(([key]) => financeDirector || !isMoneyColumn(key))));
  const columns = [...new Set(safeRows.flatMap((row) => Object.keys(row)))];
  const quote = (value: unknown) => {
    let text = String(value ?? "");
    if (/^[=+@\-]/.test(text)) text = `'${text}`;
    return `"${text.replaceAll('"', '""')}"`;
  };
  const csv = [columns, ...safeRows.map((row) => columns.map((column) => row[column] ?? ""))]
    .map((line) => line.map(quote).join(",")).join("\r\n");
  return { fileName: `${filePrefix}.csv`, csv: `\uFEFF${csv}` };
}
