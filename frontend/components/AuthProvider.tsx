"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { authService } from "../src/lib/auth-service";
import { setInventoryServiceRole } from "../src/lib/inventory-service";
import { applySettingsToDocument, getUserSettings, saveUserSettings, setActiveSettingsUser } from "../src/lib/user-settings";
import type { User, UserRole } from "../src/types/domain";

type AuthContextValue = { user: User | null; loading: boolean; signIn: (role: UserRole) => User | null; signOut: () => void; switchRole: (role: UserRole) => User | null; updateProfile: (profile: Partial<Pick<User, "name" | "email" | "department" | "jobTitle" | "avatarUrl">>) => User | null };
const AuthContext = createContext<AuthContextValue | null>(null);
const STORAGE_KEY = "hims.demo-user";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!loading) document.title = user ? "HTU IMS" : "Sign in | HTU IMS";
  }, [user, loading]);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const value = sessionStorage.getItem(STORAGE_KEY);
        if (value) {
          const saved = JSON.parse(value) as User;
          const currentAccount = authService.getDemoUserForRole(saved.role);
          if (currentAccount) {
            setActiveSettingsUser(currentAccount.id);
            const profile = getUserSettings(currentAccount.id).profile;
            const currentUser = { ...currentAccount, name: profile.name || currentAccount.name, email: profile.email || currentAccount.email, department: profile.department ?? currentAccount.department, jobTitle: profile.jobTitle ?? currentAccount.jobTitle, avatarUrl: profile.avatarUrl };
            setUser(currentUser);
            applySettingsToDocument(getUserSettings(currentAccount.id));
            setInventoryServiceRole(currentAccount.role, currentAccount.id);
          } else { sessionStorage.removeItem(STORAGE_KEY); setActiveSettingsUser(null); }
        }
      } catch {
        sessionStorage.removeItem(STORAGE_KEY);
        setActiveSettingsUser(null);
        applySettingsToDocument(getUserSettings(""));
      } finally {
        setLoading(false);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);
  const saveUser = useCallback((role: UserRole) => {
    const account = authService.getDemoUserForRole(role) ?? null;
    const settings = account ? getUserSettings(account.id) : null;
    const next = account && settings ? { ...account, ...settings.profile, name: settings.profile.name || account.name, email: settings.profile.email || account.email, department: settings.profile.department ?? account.department, jobTitle: settings.profile.jobTitle ?? account.jobTitle } : null;
    if (next && settings) { setActiveSettingsUser(next.id); applySettingsToDocument(settings); sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next)); setUser(next); setInventoryServiceRole(next.role, next.id); }
    return next;
  }, []);
  const signOut = useCallback(() => { sessionStorage.removeItem(STORAGE_KEY); setUser(null); setActiveSettingsUser(null); applySettingsToDocument(getUserSettings("")); setInventoryServiceRole("head-of-stores", "USR-001"); }, []);
  const updateProfile = useCallback((profile: Partial<Pick<User, "name" | "email" | "department" | "jobTitle" | "avatarUrl">>) => {
    if (!user) return null;
    const settings = getUserSettings(user.id);
    const next = { ...user, ...profile };
    saveUserSettings(user.id, { ...settings, profile: { ...settings.profile, name: next.name, email: next.email, department: next.department, jobTitle: next.jobTitle, avatarUrl: next.avatarUrl } });
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    setUser(next);
    return next;
  }, [user]);
  const value = useMemo(() => ({ user, loading, signIn: saveUser, switchRole: saveUser, signOut, updateProfile }), [user, loading, saveUser, signOut, updateProfile]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider");
  return context;
}
