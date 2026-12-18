import type { User, UserRole } from "../types/domain";

export type DateFormat = "dd/mm/yyyy" | "mm/dd/yyyy" | "yyyy-mm-dd";
export type UserDateFormat = DateFormat | "institution-default";
export type DashboardLayout = "comfortable" | "compact" | "wide";
export type FontSize = "standard" | "large" | "extra-large";
export type AccentColor = "indigo" | "blue" | "teal" | "violet" | "rose";
export type LandingPage = "/dashboard" | "/dashboard/inventory" | "/dashboard/requisitions" | "/dashboard/receipts" | "/dashboard/issues" | "/dashboard/approvals" | "/dashboard/reports" | "/dashboard/finance" | "/dashboard/board-of-survey" | "/dashboard/returns" | "/dashboard/purchase-requests" | "/dashboard/unserviceable" | "/dashboard/reorders" | "/dashboard/users";
export type DashboardInventoryColumn = "code" | "item" | "category" | "quantity" | "status" | "action";

export const landingPageOptions: Record<UserRole, { value: LandingPage; label: string }[]> = {
  "department-user": [{ value: "/dashboard", label: "Dashboard" }, { value: "/dashboard/inventory", label: "Inventory" }, { value: "/dashboard/requisitions", label: "Requisitions" }, { value: "/dashboard/returns", label: "Department returns" }],
  storekeeper: [{ value: "/dashboard", label: "Dashboard" }, { value: "/dashboard/inventory", label: "Inventory" }, { value: "/dashboard/receipts", label: "Receipts" }, { value: "/dashboard/issues", label: "Issue queue" }, { value: "/dashboard/returns", label: "Department returns" }, { value: "/dashboard/reorders", label: "Request tracking" }, { value: "/dashboard/reports", label: "Reports" }],
  "head-of-stores": [{ value: "/dashboard", label: "Dashboard" }, { value: "/dashboard/inventory", label: "Inventory" }, { value: "/dashboard/approvals", label: "Approvals" }, { value: "/dashboard/purchase-requests", label: "Purchase requests" }, { value: "/dashboard/receipts", label: "Receipts" }, { value: "/dashboard/issues", label: "Issue queue" }, { value: "/dashboard/returns", label: "Department returns" }, { value: "/dashboard/unserviceable", label: "Unserviceable register" }, { value: "/dashboard/reorders", label: "Request tracking" }, { value: "/dashboard/board-of-survey", label: "Board of Survey" }, { value: "/dashboard/finance", label: "Expenditure entry" }, { value: "/dashboard/users", label: "Manage users" }, { value: "/dashboard/reports", label: "Reports" }],
  "director-finance": [{ value: "/dashboard", label: "Dashboard" }, { value: "/dashboard/inventory", label: "Inventory" }, { value: "/dashboard/receipts", label: "Receipts" }, { value: "/dashboard/returns", label: "Department returns" }, { value: "/dashboard/unserviceable", label: "Unserviceable register" }, { value: "/dashboard/board-of-survey", label: "Board of Survey" }, { value: "/dashboard/finance", label: "Finance reports" }],
  "internal-audit": [{ value: "/dashboard", label: "Dashboard" }, { value: "/dashboard/inventory", label: "Inventory" }, { value: "/dashboard/receipts", label: "Receipts" }, { value: "/dashboard/returns", label: "Department returns" }, { value: "/dashboard/unserviceable", label: "Unserviceable register" }, { value: "/dashboard/board-of-survey", label: "Board of Survey" }],
};

export type UserSettings = {
  profile: Pick<User, "name" | "email" | "department" | "jobTitle" | "avatarUrl">;
  appearance: { theme: "light" | "dark" | "system"; accentColor: AccentColor; density: "comfortable" | "compact" };
  notifications: { inApp: boolean; lowStock: boolean; procurementRequests: boolean; approvals: boolean; rejections: boolean; issuedItems: boolean; system: boolean; email: boolean };
  system: { dateFormat: UserDateFormat; dashboardLayout: DashboardLayout };
  dashboard: {
    summaryCards: boolean;
    charts: boolean;
    stockOverview: boolean;
    sidebarVisible: boolean;
    rowsPerPage: 5 | 10 | 25 | 50;
    defaultLandingPage: LandingPage;
    inventoryColumns: DashboardInventoryColumn[];
  };
  accessibility: { fontSize: FontSize; reducedMotion: boolean };
  security: { passwordChangeRequestedAt?: string; twoFactorPreference: boolean; newDeviceAlerts: boolean };
};

export type SystemConfiguration = {
  institutionName: string;
  logoDataUrl?: string;
  inventoryUnits: string[];
  minimumStockThreshold: number;
  reorderThreshold: number;
  currency: "GHS";
  dateFormat: DateFormat;
  receiptPrefix: string;
  requireWaybill: boolean;
};

const STORAGE_PREFIX = "hims.user-settings.v1:";
const SYSTEM_CONFIGURATION_KEY = "hims.system-configuration.v1";
const SETTINGS_EVENT = "hims:user-settings-updated";
const SYSTEM_CONFIGURATION_EVENT = "hims:system-configuration-updated";
const defaultProfile = { name: "", email: "", department: undefined, jobTitle: undefined, avatarUrl: undefined };
let activeUserId: string | null = null;

export const accentColorValues: Record<AccentColor, string> = { indigo: "#211d5b", blue: "#2563eb", teal: "#0f766e", violet: "#7c3aed", rose: "#be3455" };

export const defaultUserSettings: UserSettings = {
  profile: defaultProfile,
  appearance: { theme: "light", accentColor: "indigo", density: "comfortable" },
  notifications: { inApp: true, lowStock: true, procurementRequests: true, approvals: true, rejections: true, issuedItems: true, system: true, email: false },
  system: { dateFormat: "dd/mm/yyyy", dashboardLayout: "comfortable" },
  dashboard: { summaryCards: true, charts: true, stockOverview: true, sidebarVisible: true, rowsPerPage: 10, defaultLandingPage: "/dashboard", inventoryColumns: ["code", "item", "category", "quantity", "status", "action"] },
  accessibility: { fontSize: "standard", reducedMotion: false },
  security: { twoFactorPreference: false, newDeviceAlerts: true },
};

export const defaultSystemConfiguration: SystemConfiguration = {
  institutionName: "HO Technical University",
  inventoryUnits: ["each", "box", "pack", "ream", "set", "pair", "bottle"],
  minimumStockThreshold: 5,
  reorderThreshold: 10,
  currency: "GHS",
  dateFormat: "dd/mm/yyyy",
  receiptPrefix: "GRN",
  requireWaybill: false,
};

function settingsKey(userId: string) { return `${STORAGE_PREFIX}${userId}`; }

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function getUserSettings(userId: string): UserSettings {
  if (typeof window === "undefined") return structuredClone(defaultUserSettings);
  try {
    const stored = window.localStorage.getItem(settingsKey(userId));
    if (!stored) return structuredClone(defaultUserSettings);
    const value: unknown = JSON.parse(stored);
    if (!isObject(value)) return structuredClone(defaultUserSettings);
    const appearance = isObject(value.appearance) ? value.appearance : {};
    const notifications = isObject(value.notifications) ? value.notifications : {};
    const system = isObject(value.system) ? value.system : {};
    const accessibility = isObject(value.accessibility) ? value.accessibility : {};
    const security = isObject(value.security) ? value.security : {};
    const dashboard = isObject(value.dashboard) ? value.dashboard : {};
    const appearanceAccent = appearance.accentColor;
    const validLandingPages = [...new Set(Object.values(landingPageOptions).flatMap((options) => options.map((option) => option.value)))];
    const profile = isObject(value.profile) ? value.profile : {};
    return {
      profile: {
        name: typeof profile.name === "string" ? profile.name : "",
        email: typeof profile.email === "string" ? profile.email : "",
        department: typeof profile.department === "string" ? profile.department : undefined,
        jobTitle: typeof profile.jobTitle === "string" ? profile.jobTitle : undefined,
        avatarUrl: typeof profile.avatarUrl === "string" ? profile.avatarUrl : undefined,
      },
      appearance: {
        theme: appearance.theme === "dark" || appearance.theme === "system" ? appearance.theme : "light",
        accentColor: appearanceAccent === "blue" || appearanceAccent === "teal" || appearanceAccent === "violet" || appearanceAccent === "rose" ? appearanceAccent : "indigo",
        density: appearance.density === "compact" ? "compact" : "comfortable",
      },
      notifications: {
        inApp: notifications.inApp !== false,
        lowStock: typeof notifications.lowStock === "boolean" ? notifications.lowStock : notifications.stockUpdates !== false,
        procurementRequests: typeof notifications.procurementRequests === "boolean" ? notifications.procurementRequests : notifications.approvals !== false,
        approvals: notifications.approvals !== false,
        rejections: typeof notifications.rejections === "boolean" ? notifications.rejections : notifications.approvals !== false,
        issuedItems: typeof notifications.issuedItems === "boolean" ? notifications.issuedItems : notifications.stockUpdates !== false,
        system: notifications.system !== false,
        email: notifications.email === true,
      },
      system: {
        dateFormat: system.dateFormat === "institution-default" ? "institution-default" : system.dateFormat === "mm/dd/yyyy" || system.dateFormat === "yyyy-mm-dd" ? system.dateFormat : "dd/mm/yyyy",
        dashboardLayout: system.dashboardLayout === "compact" || system.dashboardLayout === "wide" ? system.dashboardLayout : "comfortable",
      },
      dashboard: {
        summaryCards: dashboard.summaryCards !== false,
        charts: dashboard.charts !== false,
        stockOverview: dashboard.stockOverview !== false,
        sidebarVisible: dashboard.sidebarVisible !== false,
        rowsPerPage: dashboard.rowsPerPage === 5 || dashboard.rowsPerPage === 25 || dashboard.rowsPerPage === 50 ? dashboard.rowsPerPage : 10,
        defaultLandingPage: typeof dashboard.defaultLandingPage === "string" && validLandingPages.includes(dashboard.defaultLandingPage as LandingPage) ? dashboard.defaultLandingPage as LandingPage : "/dashboard",
        inventoryColumns: Array.isArray(dashboard.inventoryColumns) ? dashboard.inventoryColumns.filter((column): column is DashboardInventoryColumn => ["code", "item", "category", "quantity", "status", "action"].includes(String(column))) : [...defaultUserSettings.dashboard.inventoryColumns],
      },
      accessibility: {
        fontSize: accessibility.fontSize === "large" || accessibility.fontSize === "extra-large" ? accessibility.fontSize : "standard",
        reducedMotion: accessibility.reducedMotion === true,
      },
      security: {
        passwordChangeRequestedAt: typeof security.passwordChangeRequestedAt === "string" ? security.passwordChangeRequestedAt : undefined,
        twoFactorPreference: security.twoFactorPreference === true,
        newDeviceAlerts: security.newDeviceAlerts !== false,
      },
    };
  } catch {
    return structuredClone(defaultUserSettings);
  }
}

export function saveUserSettings(userId: string, settings: UserSettings): UserSettings {
  const normalized = getUserSettingsFromValue(settings);
  if (typeof window !== "undefined") {
    window.localStorage.setItem(settingsKey(userId), JSON.stringify(normalized));
    window.dispatchEvent(new CustomEvent(SETTINGS_EVENT, { detail: { userId, settings: normalized } }));
  }
  return normalized;
}

function getUserSettingsFromValue(value: UserSettings): UserSettings {
  return {
    ...value,
    profile: { ...value.profile },
    appearance: { ...value.appearance },
    notifications: { ...value.notifications },
    system: { ...value.system },
    dashboard: { ...value.dashboard, inventoryColumns: [...value.dashboard.inventoryColumns] },
    accessibility: { ...value.accessibility },
    security: { ...value.security },
  };
}

export function setActiveSettingsUser(userId: string | null) {
  activeUserId = userId;
}

export function applySettingsToDocument(settings: UserSettings) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const resolvedTheme = settings.appearance.theme === "system"
    ? window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"
    : settings.appearance.theme;
  root.dataset.theme = resolvedTheme;
  root.dataset.themePreference = settings.appearance.theme;
  root.dataset.fontSize = settings.accessibility.fontSize;
  root.dataset.reducedMotion = String(settings.accessibility.reducedMotion);
  root.dataset.dashboardLayout = settings.system.dashboardLayout;
  root.dataset.interfaceDensity = settings.appearance.density;
  root.dataset.sidebarVisible = String(settings.dashboard.sidebarVisible);
  root.dataset.dashboardSummary = String(settings.dashboard.summaryCards);
  root.dataset.dashboardCharts = String(settings.dashboard.charts);
  root.dataset.dashboardStock = String(settings.dashboard.stockOverview);
  root.style.setProperty("--royal", accentColorValues[settings.appearance.accentColor]);
  root.style.colorScheme = resolvedTheme;
}

export function formatUserDate(value: string | Date, options?: Intl.DateTimeFormatOptions): string {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) return "—";
  const userFormat = activeUserId && typeof window !== "undefined" ? getUserSettings(activeUserId).system.dateFormat : "institution-default";
  const format = userFormat === "institution-default" ? getSystemConfiguration().dateFormat : userFormat;
  const opts = options ?? {};
  if (Object.keys(opts).some((key) => key === "month") && !("day" in opts) && !("year" in opts)) {
    return date.toLocaleDateString("en-GB", opts);
  }
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = String(date.getFullYear());
  if (format === "mm/dd/yyyy") return `${month}/${day}/${year}`;
  if (format === "yyyy-mm-dd") return `${year}-${month}-${day}`;
  return `${day}/${month}/${year}`;
}

export function getLandingPagesForRole(role: UserRole) { return landingPageOptions[role]; }

export function getSystemConfiguration(): SystemConfiguration {
  if (typeof window === "undefined") return structuredClone(defaultSystemConfiguration);
  try {
    const raw = window.localStorage.getItem(SYSTEM_CONFIGURATION_KEY);
    if (!raw) return structuredClone(defaultSystemConfiguration);
    const value: unknown = JSON.parse(raw);
    if (!isObject(value)) return structuredClone(defaultSystemConfiguration);
    return {
      institutionName: typeof value.institutionName === "string" ? value.institutionName : defaultSystemConfiguration.institutionName,
      logoDataUrl: typeof value.logoDataUrl === "string" ? value.logoDataUrl : undefined,
      inventoryUnits: Array.isArray(value.inventoryUnits) ? [...new Set(value.inventoryUnits.filter((unit): unit is string => typeof unit === "string" && unit.trim().length > 0))] : [...defaultSystemConfiguration.inventoryUnits],
      minimumStockThreshold: typeof value.minimumStockThreshold === "number" && value.minimumStockThreshold >= 0 ? value.minimumStockThreshold : defaultSystemConfiguration.minimumStockThreshold,
      reorderThreshold: typeof value.reorderThreshold === "number" && value.reorderThreshold >= 0 ? value.reorderThreshold : defaultSystemConfiguration.reorderThreshold,
      currency: "GHS",
      dateFormat: value.dateFormat === "mm/dd/yyyy" || value.dateFormat === "yyyy-mm-dd" ? value.dateFormat : "dd/mm/yyyy",
      receiptPrefix: typeof value.receiptPrefix === "string" ? value.receiptPrefix : defaultSystemConfiguration.receiptPrefix,
      requireWaybill: value.requireWaybill === true,
    };
  } catch { return structuredClone(defaultSystemConfiguration); }
}

export function saveSystemConfiguration(configuration: SystemConfiguration) {
  const next = { ...configuration, inventoryUnits: [...new Set(configuration.inventoryUnits.map((unit) => unit.trim()).filter(Boolean))], currency: "GHS" as const };
  if (typeof window !== "undefined") {
    window.localStorage.setItem(SYSTEM_CONFIGURATION_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(SYSTEM_CONFIGURATION_EVENT, { detail: next }));
  }
  return next;
}

export function isSystemConfigurationEvent(event: Event): event is CustomEvent<SystemConfiguration> {
  return event instanceof CustomEvent && event.type === SYSTEM_CONFIGURATION_EVENT;
}

export function isSettingsEvent(event: Event): event is CustomEvent<{ userId: string; settings: UserSettings }> {
  return event instanceof CustomEvent && event.type === SETTINGS_EVENT;
}
