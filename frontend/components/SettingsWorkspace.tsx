"use client";

import { useEffect, useMemo, useState, type ChangeEvent, type CSSProperties, type FormEvent } from "react";
import NextImage from "next/image";
import { useRouter } from "next/navigation";
import { Accessibility, ArrowLeft, Bell, Building2, Check, ChevronRight, CircleHelp, ImagePlus, KeyRound, LayoutDashboard, LockKeyhole, Monitor, Moon, Palette, Save, Shield, SlidersHorizontal, Sun, Type, UserRound, X } from "lucide-react";
import { useAuth } from "./AuthProvider";
import { Modal } from "../src/components/ui/Modal";
import { useToast } from "../src/components/ui/ToastProvider";
import { accentColorValues, applySettingsToDocument, getLandingPagesForRole, getSystemConfiguration, getUserSettings, isSystemConfigurationEvent, saveSystemConfiguration, saveUserSettings, type DashboardInventoryColumn, type SystemConfiguration, type UserSettings } from "../src/lib/user-settings";
import type { User, UserRole } from "../src/types/domain";

const roleNames: Record<UserRole, string> = { "department-user": "Requesting Unit", storekeeper: "Storekeeper", "head-of-stores": "Head of Stores", "director-finance": "Finance Director", "internal-audit": "Internal Auditor" };
type SettingsCategory = "profile" | "appearance" | "notifications" | "dashboard" | "system" | "security" | "system-configuration" | "accessibility" | "help";
const settingsCategories: { id: SettingsCategory; title: string; description: string; icon: typeof UserRound; adminOnly?: boolean }[] = [
  { id: "profile", title: "Account & Profile", description: "Personal information, account details and profile picture", icon: UserRound },
  { id: "appearance", title: "Appearance", description: "Theme, accent colour, text size and layout density", icon: Palette },
  { id: "notifications", title: "Notifications", description: "Choose which HIMS updates appear in your workspace", icon: Bell },
  { id: "dashboard", title: "Dashboard & Navigation", description: "Arrange dashboard content and navigation preferences", icon: LayoutDashboard },
  { id: "system", title: "System Preferences", description: "Date display and workspace layout preferences", icon: SlidersHorizontal },
  { id: "security", title: "Security & Privacy", description: "Password guidance, sessions and sign-in preferences", icon: Shield },
  { id: "system-configuration", title: "System Configuration", description: "Institution details, stock defaults and receipt preferences", icon: Building2, adminOnly: true },
  { id: "accessibility", title: "Accessibility", description: "Readable text and reduced motion options", icon: Accessibility },
  { id: "help", title: "Help & Support", description: "User guide, common questions and administrator support", icon: CircleHelp },
];

function initialSettings(user: NonNullable<ReturnType<typeof useAuth>["user"]>): UserSettings {
  const stored = getUserSettings(user.id);
  const allowedLandingPage = getLandingPagesForRole(user.role).some((page) => page.value === stored.dashboard.defaultLandingPage);
  return { ...stored, dashboard: { ...stored.dashboard, defaultLandingPage: allowedLandingPage ? stored.dashboard.defaultLandingPage : "/dashboard" }, profile: { name: stored.profile.name || user.name, email: stored.profile.email || user.email, department: stored.profile.department ?? user.department, jobTitle: stored.profile.jobTitle ?? user.jobTitle, avatarUrl: stored.profile.avatarUrl ?? user.avatarUrl } };
}

function SettingsToggle({ checked, onChange, label, description }: { checked: boolean; onChange: (value: boolean) => void; label: string; description: string }) {
  return <div className="settings-toggle-row"><div><strong>{label}</strong><p>{description}</p></div><button className={`settings-toggle${checked ? " is-on" : ""}`} type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}><span /></button></div>;
}

function resizeImage(file: File, edge: number, quality = 0.78): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("The selected image could not be opened."));
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error("The selected image could not be opened."));
      image.onload = () => {
        const canvas = document.createElement("canvas");
        const scale = Math.min(1, edge / Math.max(image.width, image.height));
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        const context = canvas.getContext("2d");
        if (!context) { reject(new Error("Image editing is not available in this browser.")); return; }
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      image.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

const inventoryColumns: { value: DashboardInventoryColumn; label: string }[] = [
  { value: "code", label: "Item code" }, { value: "item", label: "Item name" }, { value: "category", label: "Category" },
  { value: "quantity", label: "On hand" }, { value: "status", label: "Stock status" }, { value: "action", label: "Action" },
];

export function SettingsWorkspace() {
  const { user } = useAuth();
  if (!user) return <section className="settings-loading" role="status" aria-label="Loading settings"><div className="settings-skeleton-heading" /><div className="settings-skeleton-list"><i /><i /><i /><i /></div></section>;
  return <SettingsWorkspaceContent key={`${user.id}:${user.role}`} user={user} />;
}

function SettingsWorkspaceContent({ user }: { user: User }) {
  const { updateProfile, signOut } = useAuth();
  const router = useRouter();
  const { showToast } = useToast();
  const [draft, setDraft] = useState<UserSettings>(() => initialSettings(user));
  const [saved, setSaved] = useState<UserSettings>(() => initialSettings(user));
  const [selectedCategory, setSelectedCategory] = useState<SettingsCategory | null>(null);
  const [feedback, setFeedback] = useState("");
  const [imageBusy, setImageBusy] = useState(false);
  const [systemDraft, setSystemDraft] = useState<SystemConfiguration>(() => getSystemConfiguration());
  const [systemSaved, setSystemSaved] = useState<SystemConfiguration>(() => getSystemConfiguration());
  const [systemLogoBusy, setSystemLogoBusy] = useState(false);
  const [unitDialogOpen, setUnitDialogOpen] = useState(false);
  const [newUnit, setNewUnit] = useState("");
  const [guideOpen, setGuideOpen] = useState(false);
  const [password, setPassword] = useState({ current: "", next: "", confirm: "" });
  const [passwordMessage, setPasswordMessage] = useState("");
  const hasChanges = useMemo(() => JSON.stringify(draft) !== JSON.stringify(saved), [draft, saved]);
  const hasSystemChanges = useMemo(() => JSON.stringify(systemDraft) !== JSON.stringify(systemSaved), [systemDraft, systemSaved]);
  const visibleCategories = settingsCategories.filter((category) => !category.adminOnly || user?.role === "head-of-stores");
  const activeCategory = visibleCategories.find((category) => category.id === selectedCategory);

  useEffect(() => {
    const refresh = (event: Event) => {
      const next = isSystemConfigurationEvent(event) ? event.detail : getSystemConfiguration();
      setSystemDraft(next);
      setSystemSaved(next);
    };
    const onStorage = (event: StorageEvent) => { if (event.key === "hims.system-configuration.v1") refresh(event); };
    window.addEventListener("hims:system-configuration-updated", refresh);
    window.addEventListener("storage", onStorage);
    return () => { window.removeEventListener("hims:system-configuration-updated", refresh); window.removeEventListener("storage", onStorage); };
  }, []);

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onSystemThemeChange = () => { if (draft.appearance.theme === "system") applySettingsToDocument(draft); };
    media.addEventListener("change", onSystemThemeChange);
    return () => media.removeEventListener("change", onSystemThemeChange);
  }, [draft]);

  const updateDraft = (next: UserSettings) => {
    setDraft(next);
    applySettingsToDocument(next);
    setFeedback("");
  };
  const updateProfileField = (field: keyof UserSettings["profile"], value: string) => {
    setDraft((current) => ({ ...current, profile: { ...current.profile, [field]: value } }));
    setFeedback("");
  };
  const savePersonalSettings = () => {
    if (!draft.profile.name.trim() || !draft.profile.email.trim()) { setFeedback("Enter a name and email address before saving."); showToast("Add a name and valid email before saving.", "error"); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.profile.email.trim())) { setFeedback("Enter a valid email address before saving."); showToast("Enter a valid email address before saving.", "error"); return; }
    try {
      const settings = saveUserSettings(user.id, { ...draft, profile: { ...draft.profile, name: draft.profile.name.trim(), email: draft.profile.email.trim() } });
      updateProfile(settings.profile);
      setDraft(settings);
      setSaved(settings);
      applySettingsToDocument(settings);
      setFeedback("");
      showToast("Your account preferences were saved on this device.");
    } catch {
      setFeedback("Settings could not be saved on this device. Check local storage availability and try again.");
      showToast("Settings could not be saved on this device.", "error");
    }
  };
  const saveSystemSettings = () => {
    if (user?.role !== "head-of-stores") return;
    const institutionName = systemDraft.institutionName.trim();
    const receiptPrefix = systemDraft.receiptPrefix.trim();
    if (!institutionName || !receiptPrefix || !systemDraft.inventoryUnits.length) { setFeedback("Enter an institution name, receipt prefix and at least one inventory unit."); return; }
    try {
      const next = saveSystemConfiguration({ ...systemDraft, institutionName, receiptPrefix });
      setSystemDraft(next);
      setSystemSaved(next);
      setFeedback("");
      showToast("System configuration was saved on this device.");
    } catch {
      setFeedback("System configuration could not be saved on this device. Check local storage availability and try again.");
      showToast("System configuration could not be saved on this device.", "error");
    }
  };
  const discardChanges = () => {
    if (selectedCategory === "system-configuration") { setSystemDraft(systemSaved); setFeedback(""); }
    else updateDraft(saved);
    setPassword({ current: "", next: "", confirm: "" });
    setPasswordMessage("");
  };
  const chooseImage = async (event: ChangeEvent<HTMLInputElement>, target: "profile" | "institution") => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) { setFeedback("Choose an image file."); return; }
    if (file.size > 8 * 1024 * 1024) { setFeedback("Choose an image smaller than 8 MB."); return; }
    if (target === "profile") setImageBusy(true); else setSystemLogoBusy(true);
    try {
      const image = await resizeImage(file, target === "profile" ? 360 : 600);
      if (target === "profile") updateProfileField("avatarUrl", image);
      else { setSystemDraft((current) => ({ ...current, logoDataUrl: image })); setFeedback(""); }
    } catch (error) { setFeedback(error instanceof Error ? error.message : "The selected image could not be opened."); }
    finally { if (target === "profile") setImageBusy(false); else setSystemLogoBusy(false); }
  };
  const updateSystem = (field: keyof SystemConfiguration, value: string | number | boolean) => setSystemDraft((current) => ({ ...current, [field]: value }));
  const addUnit = (event: FormEvent) => {
    event.preventDefault();
    const unit = newUnit.trim();
    if (!unit) return;
    if (systemDraft.inventoryUnits.some((savedUnit) => savedUnit.toLocaleLowerCase() === unit.toLocaleLowerCase())) { setFeedback("That inventory unit is already listed."); return; }
    setSystemDraft((current) => ({ ...current, inventoryUnits: [...current.inventoryUnits, unit] }));
    setNewUnit("");
    setUnitDialogOpen(false);
    setFeedback("");
  };
  const handlePasswordRequest = (event: FormEvent) => {
    event.preventDefault();
    if (!password.current) { setPasswordMessage("Enter your current password to continue."); return; }
    if (password.next.length < 8) { setPasswordMessage("Use at least 8 characters for your new password."); return; }
    if (password.next !== password.confirm) { setPasswordMessage("The new password and confirmation do not match."); return; }
    setPassword({ current: "", next: "", confirm: "" });
    setPasswordMessage("This frontend-only build cannot change your password. No password was changed.");
  };
  const initials = draft.profile.name.trim().split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase() || "HU";
  const dateExample = new Date(2026, 11, 17);

  const categorySaveable = selectedCategory === "system-configuration" ? hasSystemChanges : hasChanges;
  const saveSelected = selectedCategory === "system-configuration" ? saveSystemSettings : savePersonalSettings;

  return <div className="dashboard-page settings-page">
    <div className="page-heading settings-page-heading"><div className="settings-heading-copy">{activeCategory ? <button className="settings-back-button" type="button" onClick={() => { setSelectedCategory(null); setFeedback(""); }}><ArrowLeft size={15} /> Back to Settings</button> : <p className="eyebrow-label">Your workspace</p>}<h1>{activeCategory?.title ?? "Settings"}</h1><p>{activeCategory?.description ?? "Manage your account and tailor HIMS to the way you work."}</p></div>{activeCategory && activeCategory.id !== "help" && <div className="settings-save-actions"><span className={`settings-save-state${categorySaveable ? " is-pending" : ""}`}><span />{categorySaveable ? "Unsaved changes" : "All changes saved"}</span>{categorySaveable && <button className="button settings-cancel-button" type="button" onClick={discardChanges}><X size={15} /> Discard</button>}<button className="primary-action settings-save-button" type="button" onClick={saveSelected} disabled={!categorySaveable}><Save size={15} /> Save changes</button></div>}</div>
    {selectedCategory && feedback && <p className={`settings-feedback${feedback.includes("could not") || feedback.includes("Enter") || feedback.includes("already") ? " is-error" : ""}`} role="status"><Check size={15} />{feedback}</p>}
    {!selectedCategory ? <div className="settings-directory" aria-label="Settings categories">{visibleCategories.map((category) => { const Icon = category.icon; return <button className="settings-category-row" type="button" key={category.id} onClick={() => { setSelectedCategory(category.id); setFeedback(""); }}><span className="settings-category-icon"><Icon size={18} strokeWidth={1.8} /></span><span className="settings-category-copy"><strong>{category.title}</strong><small>{category.description}</small></span><ChevronRight className="settings-category-chevron" size={17} /></button>; })}</div> : <div className="settings-detail">
      {selectedCategory === "profile" && <section className="surface settings-card" id="profile-settings">
        <div className="settings-section-intro"><span className="settings-section-icon"><UserRound size={17} /></span><div><h2>Personal information</h2><p>Update the details associated with your HIMS account.</p></div></div>
        <div className="settings-profile-row"><div className="settings-avatar">{draft.profile.avatarUrl ? <NextImage src={draft.profile.avatarUrl} alt="Profile preview" width={54} height={54} unoptimized /> : initials}</div><div className="settings-avatar-copy"><strong>Profile picture</strong><span>JPG or PNG, up to 8 MB. Image processing stays on this device.</span></div><label className="button settings-upload-button"><ImagePlus size={15} />{imageBusy ? "Preparing..." : "Upload photo"}<input type="file" accept="image/*" onChange={(event) => void chooseImage(event, "profile")} disabled={imageBusy} /></label>{draft.profile.avatarUrl && <button className="settings-remove-avatar" type="button" onClick={() => updateProfileField("avatarUrl", "")}>Remove</button>}</div>
        <div className="settings-form-grid"><label>Full name<input value={draft.profile.name} onChange={(event) => updateProfileField("name", event.target.value)} autoComplete="name" /></label><label>Email address<input type="email" value={draft.profile.email} onChange={(event) => updateProfileField("email", event.target.value)} autoComplete="email" /></label><label>Department<input value={draft.profile.department ?? ""} onChange={(event) => updateProfileField("department", event.target.value)} placeholder="Add a department" /></label><label>Job title<input value={draft.profile.jobTitle ?? ""} onChange={(event) => updateProfileField("jobTitle", event.target.value)} placeholder="Add a job title" /></label><label>Account role<input value={roleNames[user.role]} readOnly aria-describedby="settings-role-note" /></label><div className="settings-linked-setting"><span>Password</span><button type="button" onClick={() => setSelectedCategory("security")}>Manage in Security <ChevronRight size={14} /></button></div></div><p className="settings-field-note" id="settings-role-note">Your role is managed by your HIMS administrator and cannot be changed here.</p>
      </section>}

      {selectedCategory === "appearance" && <section className="surface settings-card" id="appearance-settings">
        <div className="settings-section-intro"><span className="settings-section-icon"><Palette size={17} /></span><div><h2>Make HIMS yours</h2><p>Your choices preview immediately and apply across the existing workspace.</p></div></div>
        <div className="settings-control-section"><h3>Theme</h3><div className="settings-theme-options" role="radiogroup" aria-label="Color theme">{(["light", "dark", "system"] as const).map((theme) => <button type="button" role="radio" aria-checked={draft.appearance.theme === theme} className={`settings-theme-choice${draft.appearance.theme === theme ? " is-selected" : ""}`} key={theme} onClick={() => updateDraft({ ...draft, appearance: { ...draft.appearance, theme } })}><span className={`settings-theme-preview ${theme}`}><i /><i /><i /><b /></span><span>{theme === "light" ? <Sun size={15} /> : theme === "dark" ? <Moon size={15} /> : <Monitor size={15} />}{theme === "light" ? "Light" : theme === "dark" ? "Dark" : "System Default"}</span>{draft.appearance.theme === theme && <Check className="settings-choice-check" size={15} />}</button>)}</div></div>
        <div className="settings-form-grid settings-preference-grid"><label><span>Accent colour</span><div className="settings-accent-options" role="radiogroup" aria-label="Accent colour">{Object.entries(accentColorValues).map(([name, color]) => <button type="button" key={name} role="radio" aria-label={`${name} accent`} aria-checked={draft.appearance.accentColor === name} className={`settings-accent-choice${draft.appearance.accentColor === name ? " is-selected" : ""}`} style={{ "--accent-choice": color } as CSSProperties} onClick={() => updateDraft({ ...draft, appearance: { ...draft.appearance, accentColor: name as UserSettings["appearance"]["accentColor"] } })}>{draft.appearance.accentColor === name && <Check size={14} />}</button>)}</div></label><label><span><Type size={15} />Interface text size</span><select value={draft.accessibility.fontSize} onChange={(event) => updateDraft({ ...draft, accessibility: { ...draft.accessibility, fontSize: event.target.value as UserSettings["accessibility"]["fontSize"] } })}><option value="standard">Standard</option><option value="large">Large</option><option value="extra-large">Extra large</option></select></label><label>Layout density<select value={draft.appearance.density} onChange={(event) => updateDraft({ ...draft, appearance: { ...draft.appearance, density: event.target.value as UserSettings["appearance"]["density"] } })}><option value="comfortable">Comfortable</option><option value="compact">Compact</option></select></label></div>
        <div className="settings-live-preview"><div className="settings-live-preview-copy"><span>Live preview</span><strong>Inventory overview</strong><small>Changes preview immediately</small></div><span className="settings-preview-action">Open inventory <ChevronRight size={14} /></span></div>
      </section>}

      {selectedCategory === "notifications" && <section className="surface settings-card" id="notification-settings"><div className="settings-section-intro"><span className="settings-section-icon"><Bell size={17} /></span><div><h2>Notification preferences</h2><p>Choose which updates are shown in the HIMS notification centre.</p></div></div><div className="settings-toggle-list">
        <SettingsToggle checked={draft.notifications.inApp} onChange={(inApp) => updateDraft({ ...draft, notifications: { ...draft.notifications, inApp } })} label="In-app notifications" description="Show notification updates in the top bar." />
        <SettingsToggle checked={draft.notifications.lowStock} onChange={(lowStock) => updateDraft({ ...draft, notifications: { ...draft.notifications, lowStock } })} label="Low-stock alerts" description="Items that are low or out of stock." />
        <SettingsToggle checked={draft.notifications.procurementRequests} onChange={(procurementRequests) => updateDraft({ ...draft, notifications: { ...draft.notifications, procurementRequests } })} label="Procurement requests" description="Updates on purchase and procurement requests." />
        <SettingsToggle checked={draft.notifications.approvals} onChange={(approvals) => updateDraft({ ...draft, notifications: { ...draft.notifications, approvals } })} label="Approvals" description="Requests that are waiting for review or approval." />
        <SettingsToggle checked={draft.notifications.rejections} onChange={(rejections) => updateDraft({ ...draft, notifications: { ...draft.notifications, rejections } })} label="Rejections" description="Decisions and reasons for rejected requests." />
        <SettingsToggle checked={draft.notifications.issuedItems} onChange={(issuedItems) => updateDraft({ ...draft, notifications: { ...draft.notifications, issuedItems } })} label="Issued items" description="Items issued to departments and requesting units." />
        <SettingsToggle checked={draft.notifications.system} onChange={(system) => updateDraft({ ...draft, notifications: { ...draft.notifications, system } })} label="System notifications" description="General workspace updates and service notices." />
        <SettingsToggle checked={draft.notifications.email} onChange={(email) => updateDraft({ ...draft, notifications: { ...draft.notifications, email } })} label="Email delivery preference" description="Preference only; email delivery is not connected in this build." />
      </div></section>}

      {selectedCategory === "dashboard" && <section className="surface settings-card" id="dashboard-settings"><div className="settings-section-intro"><span className="settings-section-icon"><LayoutDashboard size={17} /></span><div><h2>Your dashboard</h2><p>Choose what appears on your overview and how you move around the workspace.</p></div></div><div className="settings-toggle-list settings-toggle-list-spaced">
        <SettingsToggle checked={draft.dashboard.summaryCards} onChange={(summaryCards) => updateDraft({ ...draft, dashboard: { ...draft.dashboard, summaryCards } })} label="Summary cards" description="Show the role-specific inventory and request totals." />
        <SettingsToggle checked={draft.dashboard.charts} onChange={(charts) => updateDraft({ ...draft, dashboard: { ...draft.dashboard, charts } })} label="Analytics and charts" description="Show dashboard charts and activity summaries." />
        <SettingsToggle checked={draft.dashboard.stockOverview} onChange={(stockOverview) => updateDraft({ ...draft, dashboard: { ...draft.dashboard, stockOverview } })} label="Stock overview table" description="Show the searchable inventory table on your dashboard." />
        <SettingsToggle checked={draft.dashboard.sidebarVisible} onChange={(sidebarVisible) => updateDraft({ ...draft, dashboard: { ...draft.dashboard, sidebarVisible } })} label="Show navigation sidebar" description="Keep the main navigation visible on desktop screens." />
      </div><div className="settings-form-grid settings-preference-grid settings-dashboard-fields"><label>Rows per page<select value={draft.dashboard.rowsPerPage} onChange={(event) => updateDraft({ ...draft, dashboard: { ...draft.dashboard, rowsPerPage: Number(event.target.value) as UserSettings["dashboard"]["rowsPerPage"] } })}><option value={5}>5 rows</option><option value={10}>10 rows</option><option value={25}>25 rows</option><option value={50}>50 rows</option></select></label><label>Default landing page<select value={draft.dashboard.defaultLandingPage} onChange={(event) => updateDraft({ ...draft, dashboard: { ...draft.dashboard, defaultLandingPage: event.target.value as UserSettings["dashboard"]["defaultLandingPage"] } })}>{getLandingPagesForRole(user.role).map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select><small>Only destinations available to your role are listed.</small></label></div><div className="settings-control-section"><h3>Inventory table columns</h3><div className="settings-checkbox-grid">{inventoryColumns.map((column) => <label className="settings-checkbox-choice" key={column.value}><input type="checkbox" checked={draft.dashboard.inventoryColumns.includes(column.value)} onChange={(event) => { const current = draft.dashboard.inventoryColumns; const nextColumns = event.target.checked ? [...current, column.value] : current.filter((value) => value !== column.value); if (nextColumns.length) updateDraft({ ...draft, dashboard: { ...draft.dashboard, inventoryColumns: nextColumns } }); else showToast("Keep at least one inventory column visible.", "error"); }} /><span>{column.label}</span></label>)}</div><p className="settings-field-note">Choose at least one column. These options apply to the dashboard stock overview.</p></div></section>}

      {selectedCategory === "system" && <section className="surface settings-card" id="system-settings"><div className="settings-section-intro"><span className="settings-section-icon"><SlidersHorizontal size={17} /></span><div><h2>System preferences</h2><p>Personal display preferences for dates and working space.</p></div></div><div className="settings-form-grid settings-preference-grid"><label>Date format<select value={draft.system.dateFormat} onChange={(event) => updateDraft({ ...draft, system: { ...draft.system, dateFormat: event.target.value as UserSettings["system"]["dateFormat"] } })}><option value="institution-default">Institution default</option><option value="dd/mm/yyyy">DD/MM/YYYY · {dateExample.toLocaleDateString("en-GB")}</option><option value="mm/dd/yyyy">MM/DD/YYYY · {dateExample.toLocaleDateString("en-US")}</option><option value="yyyy-mm-dd">YYYY-MM-DD · 2026-12-17</option></select></label><label>Workspace layout<select value={draft.system.dashboardLayout} onChange={(event) => updateDraft({ ...draft, system: { ...draft.system, dashboardLayout: event.target.value as UserSettings["system"]["dashboardLayout"] } })}><option value="comfortable">Comfortable spacing</option><option value="compact">Compact spacing</option><option value="wide">Wide workspace</option></select></label></div><p className="settings-field-note">These personal preferences apply to your account on this device.</p></section>}

      {selectedCategory === "security" && <section className="surface settings-card" id="security-settings"><div className="settings-section-intro"><span className="settings-section-icon"><LockKeyhole size={17} /></span><div><h2>Security & privacy</h2><p>Review this sign-in and manage your local security preferences.</p></div></div>
        <div className="settings-session-row"><span className="settings-session-icon"><Monitor size={17} /></span><div><strong>This device</strong><p>Signed in to HIMS as {user.email}. Session details are not available in this frontend build.</p></div><span className="settings-session-status"><i />Active</span><button type="button" className="settings-signout-button" onClick={() => { signOut(); router.replace("/"); }}>Sign out</button></div>
        <form className="settings-password-form" onSubmit={handlePasswordRequest}><div className="settings-password-heading"><KeyRound size={16} /><div><strong>Change password</strong><span>Password changes require the HIMS authentication service.</span></div></div><div className="settings-form-grid settings-password-fields"><label>Current password<input type="password" value={password.current} onChange={(event) => setPassword({ ...password, current: event.target.value })} autoComplete="current-password" /></label><label>New password<input type="password" value={password.next} onChange={(event) => setPassword({ ...password, next: event.target.value })} autoComplete="new-password" minLength={8} /></label><label>Confirm new password<input type="password" value={password.confirm} onChange={(event) => setPassword({ ...password, confirm: event.target.value })} autoComplete="new-password" minLength={8} /></label><button className="button settings-password-submit" type="submit">Check password form</button></div>{passwordMessage && <p className="settings-password-message" role="status">{passwordMessage}</p>}<p className="settings-security-note">No password is stored or changed here. This form checks that the requested values are complete before an authentication service is connected.</p></form>
        <div className="settings-toggle-list settings-toggle-list-spaced"><SettingsToggle checked={draft.security.twoFactorPreference} onChange={(twoFactorPreference) => updateDraft({ ...draft, security: { ...draft.security, twoFactorPreference } })} label="Two-step verification preference" description="Save your preference for a future account security setup. This does not enable two-step verification yet." /><SettingsToggle checked={draft.security.newDeviceAlerts} onChange={(newDeviceAlerts) => updateDraft({ ...draft, security: { ...draft.security, newDeviceAlerts } })} label="New device alerts preference" description="Save your preference for sign-in alerts when account notifications are connected." /></div>
      </section>}

      {selectedCategory === "system-configuration" && user.role === "head-of-stores" && <section className="surface settings-card" id="system-configuration-settings"><div className="settings-section-intro"><span className="settings-section-icon"><Building2 size={17} /></span><div><h2>Institution configuration</h2><p>Administrator-level defaults are stored separately from personal preferences on this device.</p></div></div><div className="settings-institution-logo-row"><div className="settings-institution-logo">{systemDraft.logoDataUrl ? <NextImage src={systemDraft.logoDataUrl} alt="Institution logo preview" width={52} height={52} unoptimized /> : <Building2 size={22} />}</div><div className="settings-avatar-copy"><strong>Institution logo</strong><span>Used in the dashboard brand area. JPG or PNG, up to 8 MB.</span></div><label className="button settings-upload-button"><ImagePlus size={15} />{systemLogoBusy ? "Preparing..." : "Upload logo"}<input type="file" accept="image/*" onChange={(event) => void chooseImage(event, "institution")} disabled={systemLogoBusy} /></label>{systemDraft.logoDataUrl && <button className="settings-remove-avatar" type="button" onClick={() => updateSystem("logoDataUrl", "")}>Remove</button>}</div>
        <div className="settings-form-grid settings-configuration-grid"><label>Institution name<input value={systemDraft.institutionName} onChange={(event) => updateSystem("institutionName", event.target.value)} /></label><label>Currency<input value="GHS · Ghana cedi" readOnly /></label><label>Minimum stock threshold<input type="number" min={0} value={systemDraft.minimumStockThreshold} onChange={(event) => updateSystem("minimumStockThreshold", Math.max(0, Number(event.target.value)))} /></label><label>Reorder threshold<input type="number" min={0} value={systemDraft.reorderThreshold} onChange={(event) => updateSystem("reorderThreshold", Math.max(0, Number(event.target.value)))} /></label><label>Default date format<select value={systemDraft.dateFormat} onChange={(event) => updateSystem("dateFormat", event.target.value)}><option value="dd/mm/yyyy">DD/MM/YYYY</option><option value="mm/dd/yyyy">MM/DD/YYYY</option><option value="yyyy-mm-dd">YYYY-MM-DD</option></select></label><label>Receipt reference prefix<input value={systemDraft.receiptPrefix} maxLength={12} onChange={(event) => updateSystem("receiptPrefix", event.target.value.toUpperCase())} /></label></div>
        <div className="settings-units-header"><div><h3>Inventory units</h3><p>Units available for inventory records and forms.</p></div><button className="button settings-password-submit" type="button" onClick={() => { setNewUnit(""); setUnitDialogOpen(true); }}>Add unit</button></div><div className="settings-unit-list">{systemDraft.inventoryUnits.map((unit) => <span className="settings-unit-chip" key={unit}>{unit}<button type="button" aria-label={`Remove ${unit}`} title={`Remove ${unit}`} disabled={systemDraft.inventoryUnits.length <= 1} onClick={() => setSystemDraft((current) => ({ ...current, inventoryUnits: current.inventoryUnits.filter((savedUnit) => savedUnit !== unit) }))}><X size={13} /></button></span>)}</div>
        <div className="settings-toggle-list"><SettingsToggle checked={systemDraft.requireWaybill} onChange={(requireWaybill) => updateSystem("requireWaybill", requireWaybill)} label="Require waybill on receipt" description="Save the institution preference for receipt records. Existing receipt workflows are unchanged in this frontend build." /></div><p className="settings-field-note">These administrator defaults are local configuration and are not sent to a server.</p></section>}

      {selectedCategory === "accessibility" && <section className="surface settings-card" id="accessibility-settings"><div className="settings-section-intro"><span className="settings-section-icon"><Accessibility size={17} /></span><div><h2>Accessibility preferences</h2><p>Adjust readability and motion across the HIMS interface.</p></div></div><div className="settings-form-grid settings-accessibility-grid"><label><span><Type size={15} />Interface text size</span><select value={draft.accessibility.fontSize} onChange={(event) => updateDraft({ ...draft, accessibility: { ...draft.accessibility, fontSize: event.target.value as UserSettings["accessibility"]["fontSize"] } })}><option value="standard">Standard</option><option value="large">Large</option><option value="extra-large">Extra large</option></select></label></div><div className="settings-toggle-list"><SettingsToggle checked={draft.accessibility.reducedMotion} onChange={(reducedMotion) => updateDraft({ ...draft, accessibility: { ...draft.accessibility, reducedMotion } })} label="Reduce interface motion" description="Limit animation and transition effects throughout HIMS." /></div><p className="settings-inline-hint">Text size is also available in Appearance. Changes preview immediately and are saved with your preferences.</p></section>}

      {selectedCategory === "help" && <section className="surface settings-card settings-help-card" id="help-settings"><div className="settings-section-intro"><span className="settings-section-icon"><CircleHelp size={17} /></span><div><h2>Help & support</h2><p>Get familiar with HIMS and find the right person for account assistance.</p></div></div><div className="settings-help-actions"><div><strong>HIMS user guide</strong><p>Learn the basics of inventory, requisitions and approvals.</p></div><button className="button settings-password-submit" type="button" onClick={() => setGuideOpen(true)}>Open guide</button></div><div className="settings-faq-list"><h3>Frequently asked questions</h3><details><summary>How do I request an inventory item?</summary><p>Open Requisitions from the main navigation, add the required items and submit the request for review.</p></details><details><summary>Where can I check stock levels?</summary><p>Open Inventory for the complete catalogue, or use the stock overview on your dashboard.</p></details><details><summary>Who can update institution settings?</summary><p>Institution-level configuration is available to the Head of Stores role. Contact your HIMS administrator if your access needs to change.</p></details></div><div className="settings-contact-admin"><span className="settings-section-icon"><Shield size={17} /></span><div><strong>Contact your administrator</strong><p>For account access, password changes or institution configuration, contact your HIMS administrator through your institution&apos;s approved support channel. Include your name, department and the page where you need help.</p></div></div></section>}
      {selectedCategory !== "help" && <div className="settings-bottom-actions"><p><Check size={15} />{selectedCategory === "system-configuration" ? "Institution defaults are separate from your personal account preferences." : "Personal preferences are stored for your account on this device."}</p></div>}
    </div>}
    <Modal title="Add inventory unit" open={unitDialogOpen} onClose={() => setUnitDialogOpen(false)}><form className="settings-modal-form" onSubmit={addUnit}><label>Unit name<input autoFocus value={newUnit} onChange={(event) => setNewUnit(event.target.value)} placeholder="For example: carton" maxLength={24} /></label><div className="modal-actions"><button className="button settings-cancel-button" type="button" onClick={() => setUnitDialogOpen(false)}>Cancel</button><button className="primary-action" type="submit" disabled={!newUnit.trim()}>Add unit</button></div></form></Modal>
    <Modal title="HIMS user guide" open={guideOpen} onClose={() => setGuideOpen(false)}><div className="settings-guide-content"><p>Use the main navigation to open your role&apos;s workspace. Your available pages depend on your HIMS role.</p><ol><li>Review the dashboard for current stock and request updates.</li><li>Open Inventory to search items and review availability.</li><li>Use Requisitions or the store operations pages for the workflows available to your role.</li><li>Visit Settings to manage personal preferences for this device.</li></ol><p>Contact your institution&apos;s HIMS administrator for account or access support.</p><div className="modal-actions"><button className="primary-action" type="button" onClick={() => setGuideOpen(false)}>Done</button></div></div></Modal>
  </div>;
}
