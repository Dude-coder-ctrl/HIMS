"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { apiAuth } from "../src/lib/api-auth";
import { setInventoryServiceRole } from "../src/lib/inventory-service";
import { applySettingsToDocument, getUserSettings, saveUserSettings, setActiveSettingsUser } from "../src/lib/user-settings";
import type { User } from "../src/types/domain";

type AuthContextValue = { user: User | null; loading: boolean; signIn: (email: string, password: string) => Promise<User>; signOut: () => void; updateProfile: (profile: Partial<Pick<User, "name" | "email" | "department" | "jobTitle" | "avatarUrl">>) => User | null };
const AuthContext = createContext<AuthContextValue | null>(null);

function applySignedInUser(account: User): User {
  setActiveSettingsUser(account.id);
  const settings = getUserSettings(account.id);
  const currentUser = { ...account, name: settings.profile.name || account.name, email: account.email, department: account.department, jobTitle: settings.profile.jobTitle ?? account.jobTitle, avatarUrl: settings.profile.avatarUrl };
  applySettingsToDocument(settings);
  setInventoryServiceRole(currentUser.role, currentUser.id);
  return currentUser;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!loading) document.title = user ? "HTU IMS" : "Sign in | HTU IMS";
  }, [user, loading]);
  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      void apiAuth.restore().then((account) => {
        if (!active) return;
        if (account) setUser(applySignedInUser(account));
        else { setActiveSettingsUser(null); applySettingsToDocument(getUserSettings("")); }
      }).finally(() => { if (active) setLoading(false); });
    }, 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, []);
  const signIn = useCallback(async (email: string, password: string) => {
    const account = await apiAuth.login(email, password);
    const next = applySignedInUser(account);
    setUser(next);
    return next;
  }, []);
  const signOut = useCallback(() => {
    void apiAuth.logout();
    setUser(null);
    setActiveSettingsUser(null);
    applySettingsToDocument(getUserSettings(""));
    setInventoryServiceRole("head-of-stores", "USR-001");
  }, []);
  const updateProfile = useCallback((profile: Partial<Pick<User, "name" | "email" | "department" | "jobTitle" | "avatarUrl">>) => {
    if (!user) return null;
    const settings = getUserSettings(user.id);
    const next = { ...user, ...profile, email: user.email, department: user.department };
    saveUserSettings(user.id, { ...settings, profile: { ...settings.profile, name: next.name, email: user.email, department: user.department, jobTitle: next.jobTitle, avatarUrl: next.avatarUrl } });
    setUser(next);
    return next;
  }, [user]);
  const value = useMemo(() => ({ user, loading, signIn, signOut, updateProfile }), [user, loading, signIn, signOut, updateProfile]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider");
  return context;
}

