import { demoUsers } from "../data/mock-data";
import type { User, UserRole } from "../types/domain";

export const authService = {
  getDemoUsers(): User[] { return structuredClone(demoUsers.filter((user) => user.active !== false)); },
  getDemoUserForRole(role: UserRole): User | undefined { return structuredClone(demoUsers.find((user) => user.role === role && user.active !== false)); },
};
