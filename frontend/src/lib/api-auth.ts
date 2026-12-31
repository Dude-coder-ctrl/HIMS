import type { User, UserRole } from "../types/domain";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000";
const ACCESS_TOKEN_KEY = "htu-ims.access-token";
const REFRESH_TOKEN_KEY = "htu-ims.refresh-token";

type ApiUser = Omit<User, "department"> & { department?: string | null; department_id?: string | null };
type TokenResponse = { access_token: string; refresh_token: string; expires_at: string; user: ApiUser };

function normalizeUser(user: ApiUser): User {
  return { id: user.id, name: user.name, email: user.email, role: user.role as UserRole, department: user.department ?? undefined, active: user.active };
}

async function request(path: string, body: unknown): Promise<TokenResponse> {
  const response = await fetch(`${API_BASE_URL}/api/v1/auth/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => null) as { detail?: string } | null;
    throw new Error(payload?.detail ?? "Could not connect to the sign-in service.");
  }
  return response.json() as Promise<TokenResponse>;
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const call = (token: string | null) => fetch(`${API_BASE_URL}/api/v1${path}`, {
    ...init,
    headers: { ...(init.body ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...init.headers },
  });
  let response = await call(sessionStorage.getItem(ACCESS_TOKEN_KEY));
  if (response.status === 401) {
    const refreshToken = sessionStorage.getItem(REFRESH_TOKEN_KEY);
    if (refreshToken) {
      try { saveTokens(await request("refresh", { refresh_token: refreshToken })); response = await call(sessionStorage.getItem(ACCESS_TOKEN_KEY)); }
      catch { apiAuth.clear(); }
    }
  }
  if (!response.ok) {
    const payload = await response.json().catch(() => null) as { detail?: string } | null;
    throw new Error(payload?.detail ?? `Request failed (${response.status}).`);
  }
  return response.json() as Promise<T>;
}

function saveTokens(tokens: TokenResponse): User {
  sessionStorage.setItem(ACCESS_TOKEN_KEY, tokens.access_token);
  sessionStorage.setItem(REFRESH_TOKEN_KEY, tokens.refresh_token);
  return normalizeUser(tokens.user);
}

export const apiAuth = {
  async login(email: string, password: string): Promise<User> {
    return saveTokens(await request("login", { email, password }));
  },
  async restore(): Promise<User | null> {
    const refreshToken = sessionStorage.getItem(REFRESH_TOKEN_KEY);
    if (!refreshToken) return null;
    try {
      return saveTokens(await request("refresh", { refresh_token: refreshToken }));
    } catch {
      this.clear();
      return null;
    }
  },
  async logout(): Promise<void> {
    const refreshToken = sessionStorage.getItem(REFRESH_TOKEN_KEY);
    this.clear();
    if (refreshToken) await request("logout", { refresh_token: refreshToken }).catch(() => undefined);
  },
  clear(): void {
    sessionStorage.removeItem(ACCESS_TOKEN_KEY);
    sessionStorage.removeItem(REFRESH_TOKEN_KEY);
  },
  accessToken(): string | null {
    return sessionStorage.getItem(ACCESS_TOKEN_KEY);
  },
};

