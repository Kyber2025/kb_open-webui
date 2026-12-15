import type {
  BlacklistEntry,
  Chat,
  CodeSent,
  Config,
  GiftCard,
  GiftList,
  GuestConfig,
  Model,
  Tier,
  SubscriptionCheckout,
  User,
} from "./types";
const V1 = "/api/v1";
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
export function token() {
  const stored = localStorage.getItem("token");
  if (stored) return stored;
  // Existing OAuth callbacks set a same-origin token cookie.
  if (typeof document !== "undefined") {
    const cookie = document.cookie
      .split("; ")
      .find((value) => value.startsWith("token="));
    if (cookie) {
      try {
        return decodeURIComponent(cookie.slice(6));
      } catch {
        return null;
      }
    }
  }
  return null;
}
function errorText(data: any): string {
  const value =
    data?.detail ?? data?.error?.content ?? data?.error?.message ?? data?.error ?? data?.message;
  return typeof value === "string"
    ? value
    : Array.isArray(value)
      ? value.map((v) => v.msg).join("; ")
      : "Request failed. Please try again.";
}
export async function request<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const res = await rawRequest(path, options);
  return res.status === 204 ? (undefined as T) : res.json();
}
export async function rawRequest(path: string, options: RequestInit = {}) {
  const headers = new Headers(options.headers);
  if (token()) headers.set("Authorization", `Bearer ${token()}`);
  const deviceId = localStorage.getItem("guest-device-id");
  if (deviceId) headers.set("X-Guest-Device-Id", deviceId);
  if (options.body && !(options.body instanceof FormData))
    headers.set("Content-Type", "application/json");
  const res = await fetch(path, {
    ...options,
    headers,
    credentials: "include",
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) {
      localStorage.removeItem("token");
      window.dispatchEvent(new Event("session-expired"));
    }
    throw new ApiError(errorText(data), res.status);
  }
  return res;
}
const post = <T>(path: string, body?: unknown) =>
  request<T>(path, {
    method: "POST",
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const del = (path: string) => request(path, { method: "DELETE" });
const sub = `${V1}/subscriptions`;
export type ResellerInvite = { id: string; name: string; token: string; short_code?: string | null; enabled: boolean; created_at: number; customers: number };
export const api = {
  config: () => request<Config>("/api/config"),
  me: () => request<User>(`${V1}/auths/`),
  login: (email: string, password: string) =>
    post<User & { token: string }>(`${V1}/auths/signin`, { email, password }),
  // Sign-up and password reset go through the backend's account-service
  // bridge, which emails a 6-digit code and creates or updates the account.
  sendRegisterCode: (email: string, turnstileToken: string, invite_token?: string) =>
    post<CodeSent>(`${V1}/auths/register/send-code`, { email, turnstileToken, ...(invite_token !== undefined ? { invite_token } : {}) }),
  registerVerify: (form: {
    email: string;
    code: string;
    password: string;
    name?: string;
    invite_token?: string;
  }) => post<User & { token: string }>(`${V1}/auths/register/verify`, form),
  forgotPassword: (email: string) =>
    post<CodeSent>(`${V1}/auths/password/forgot`, { email }),
  resetPassword: (email: string, code: string, newPassword: string) =>
    post<{ success: boolean }>(`${V1}/auths/password/reset`, {
      email,
      code,
      new_password: newPassword,
    }),
  logout: () => post(`${V1}/auths/signout`),
  chat: (id: string) => request<Chat>(`${V1}/chats/${encodeURIComponent(id)}`),
  tiers: () => request<Tier[]>(`${sub}/admin/tiers`),
  catalog: () => request<Model[]>(`${sub}/admin/models`),
  saveTier: (tier: Tier) => post<Tier>(`${sub}/admin/tiers`, tier),
  deleteTier: (id: string) =>
    del(`${sub}/admin/tiers/${encodeURIComponent(id)}`),
  seedTiers: () => post(`${sub}/admin/seed`),
  giftCards: (status = "all", search = "") =>
    request<GiftList>(
      `${sub}/admin/gift-cards?${new URLSearchParams({ status_filter: status, search })}`,
    ),
  generateCards: (data: {
    tier_id: string;
    count: number;
    duration_days: number | null;
    note: string | null;
  }) => post<GiftCard[]>(`${sub}/admin/gift-cards`, data),
  cardStatus: (code: string, enabled: boolean) =>
    post(`${sub}/admin/gift-cards/${encodeURIComponent(code)}/status`, {
      enabled,
    }),
  invalidateCard: (code: string) =>
    post(`${sub}/admin/gift-cards/${encodeURIComponent(code)}/invalidate`),
  deleteCard: (code: string) =>
    del(`${sub}/admin/gift-cards/${encodeURIComponent(code)}`),
  guestConfig: () => request<GuestConfig>(`${V1}/guest/config`),
  saveGuestConfig: (data: GuestConfig) =>
    post<GuestConfig>(`${V1}/guest/config`, data),
  blacklist: () => request<BlacklistEntry[]>(`${V1}/guest/blacklist`),
  blockIp: (ip: string, reason: string) =>
    post<BlacklistEntry>(`${V1}/guest/blacklist`, { ip, reason }),
  unblockIp: (ip: string) =>
    del(`${V1}/guest/blacklist/${encodeURIComponent(ip)}`),
  plans: () => request<Tier[]>(`${sub}/tiers`),
  validateInvite: (token: string) => request<{ valid: boolean }>(`${sub}/invite/${encodeURIComponent(token)}`),
  resellerInvites: () => request<ResellerInvite[]>(`${sub}/admin/reseller-invites`),
  createResellerInvite: (name: string) => post<ResellerInvite>(`${sub}/admin/reseller-invites`, { name }),
  resellerInviteStatus: (id: string, enabled: boolean) => post(`${sub}/admin/reseller-invites/${encodeURIComponent(id)}/status`, { enabled }),
  paymentChains: () => request<{ id: string; name: string }[]>(`${sub}/chains`),
  checkout: (tierId?: string) => request<SubscriptionCheckout | null>(`${sub}/checkout${tierId ? `?tier_id=${encodeURIComponent(tierId)}` : ""}`),
  buySubscription: (tier_id: string, chain_id: string) => post<SubscriptionCheckout>(`${sub}/subscribe`, { tier_id, chain_id }),
  renewSubscription: (tier_id: string, chain_id: string, subscription_id: string, expires_at: number) =>
    post<SubscriptionCheckout>(`${sub}/renew`, { tier_id, chain_id, subscription_id, expires_at }),
  subscriptionOrder: (id: string) => request<SubscriptionCheckout>(`${sub}/order/${encodeURIComponent(id)}`),
  // Releases the stock hold of an unpaid order. `cancelled` is false when a payment won the race.
  cancelSubscriptionOrder: (id: string) => request<{ cancelled: boolean; order: SubscriptionCheckout }>(`${sub}/order/${encodeURIComponent(id)}`, { method: "DELETE" }),
  planModels: (id: string) => request<{ models: Model[] }>(`${sub}/tiers/${encodeURIComponent(id)}/models`),
  subscription: () => request<any>(`${sub}/me`),
  publicTiers: () => request<Tier[]>(`${sub}/tiers`),
  redeem: (code: string) => post(`${sub}/redeem`, { code }),
  usage: () => request<any>(`${V1}/kyber/usage/limits`),
};
