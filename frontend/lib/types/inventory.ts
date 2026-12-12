export type StockTransactionKind = "receipt" | "issue" | "return" | "reversal";

export type StockTransaction = {
  id: string;
  kind: StockTransactionKind;
  quantity: number;
  unitValue: number;
  postedAt: string;
};

export type DepartmentInventoryRecord = {
  id: string;
  name: string;
  category: string;
  transactions: StockTransaction[];
};

export type DepartmentInventoryItem = DepartmentInventoryRecord & {
  onHand: number;
  stockValue: number;
};

export type DepartmentRequest = {
  id: string;
  item: string;
  quantity: number;
  estimatedValue: number;
  submittedAt: string;
  status: "submitted" | "approved" | "ready";
};

export type DepartmentActivity = {
  id: string;
  title: string;
  description: string;
  occurredAt: string;
};

export type DepartmentDashboardData = {
  departmentName: string;
  inventory: DepartmentInventoryItem[];
  requests: DepartmentRequest[];
  activity: DepartmentActivity[];
};

export type CreateDepartmentRequest = Pick<DepartmentRequest, "item" | "quantity" | "estimatedValue">;
