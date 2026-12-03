import type {
  AccountView,
  ActivePlanView,
  AdminSessionView,
  ApiConfig,
  ApiErrorPayload,
  CatalogView,
  DailyCheckInView,
  DailyClaimView,
  HistoryView,
  HotSkuView,
  OtpRequestView,
  PackageView,
  PaymentStatusView,
  PulsaResultView,
  QrisOrderView,
  QuoteView,
  RewardDetailView,
  RewardRedeemView,
  RewardSummaryView,
  RewardsView,
  SessionView,
  SkuInput,
  SkuPageView,
  SkuView,
} from '../../shared/types';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      signal: init.signal ?? AbortSignal.timeout(15_000),
      credentials: 'same-origin',
      headers: {
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init.headers ?? {}),
      },
    });
  } catch {
    throw new ApiError(0, 'OFFLINE', 'Tidak bisa terhubung. Periksa koneksi.');
  }
  const text = await response.text();
  const contentType = response.headers.get('content-type') ?? '';
  let payload: unknown = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = null;
  }
  // Cloudflare Pages can return index.html for /api/* when Functions routing
  // is missing. Do not let that masquerade as a successful login response.
  if (!contentType.toLowerCase().includes('application/json')) {
    throw new ApiError(
      502,
      'API_ROUTE_UNAVAILABLE',
      'Layanan server belum siap. Pastikan Cloudflare Pages Functions sudah ter-deploy, lalu coba lagi.',
    );
  }
  if (!response.ok) {
    const error = (payload as ApiErrorPayload | null)?.error;
  if (response.status === 401 && !path.startsWith('/api/admin/')) {
      window.dispatchEvent(new CustomEvent('smatpren:unauthorized'));
    }
    throw new ApiError(response.status, error?.code ?? 'HTTP', error?.message ?? `Permintaan gagal (${response.status}).`, error?.details);
  }
  return payload as T;
}

function json(body: unknown): RequestInit {
  return { method: 'POST', body: JSON.stringify(body) };
}

function jsonWith(method: 'POST' | 'PUT' | 'DELETE', body?: unknown): RequestInit {
  return { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) };
}

function skuQuery(params: { page?: number; pageSize?: number; q?: string; category?: string; hot?: boolean } = {}): string {
  const search = new URLSearchParams();
  if (params.page && params.page > 1) search.set('page', String(params.page));
  if (params.pageSize) search.set('pageSize', String(params.pageSize));
  if (params.q) search.set('q', params.q);
  if (params.category) search.set('category', params.category);
  if (params.hot !== undefined) search.set('hot', params.hot ? '1' : '0');
  const value = search.toString();
  return value ? `?${value}` : '';
}

function rewardQuery(params: { page?: number; pageSize?: number; category?: number } = {}): string {
  const search = new URLSearchParams();
  if (params.page && params.page > 1) search.set('page', String(params.page));
  if (params.pageSize) search.set('pageSize', String(params.pageSize));
  if (params.category) search.set('category', String(params.category));
  const value = search.toString();
  return value ? `?${value}` : '';
}

export const api = {
  config: () => request<ApiConfig>('/api/config'),
  session: () => request<SessionView>('/api/session'),
  requestOtp: (mdn: string) => request<OtpRequestView>('/api/auth/otp/request', json({ mdn })),
  verifyOtp: (mdn: string, otp: string) => request<SessionView>('/api/auth/otp/verify', json({ mdn, otp })),
  logout: () => request<{ loggedOut: boolean }>('/api/auth/logout', json({})),
  account: () => request<AccountView>('/api/account'),
  activePlan: () => request<ActivePlanView>('/api/active-plan'),
  packages: () => request<CatalogView>('/api/packages'),
  package: (code: string) => request<PackageView>(`/api/packages/${encodeURIComponent(code)}`),
  quote: (code: string) => request<QuoteView>(`/api/checkout/quote?code=${encodeURIComponent(code)}`),
  createQris: (code: string) => request<QrisOrderView>('/api/checkout/qris', json({ code, confirm: true })),
  paymentStatus: (reference: string) =>
    request<PaymentStatusView>(`/api/checkout/status?reference=${encodeURIComponent(reference)}`),
  payPulsa: (code: string) => request<PulsaResultView>('/api/checkout/pulsa', json({ code, confirm: 'DEBIT' })),
  history: () => request<HistoryView>('/api/history'),
  rewardSummary: () => request<RewardSummaryView>('/api/rewards/summary'),
  dailyCheckIn: () => request<DailyCheckInView>('/api/rewards/daily'),
  claimDaily: () => request<DailyClaimView>('/api/rewards/daily/claim', json({ confirm: true })),
  rewards: (params: { page?: number; pageSize?: number; category?: number } = {}) =>
    request<RewardsView>(`/api/rewards${rewardQuery(params)}`),
  reward: (id: number) => request<RewardDetailView>(`/api/rewards/${id}`),
  redeemReward: (id: number) => request<RewardRedeemView>(`/api/rewards/${id}/redeem`, json({ confirm: true })),
  skus: (params: { page?: number; pageSize?: number; q?: string; category?: string } = {}) =>
    request<SkuPageView>(`/api/skus${skuQuery(params)}`),
  hotSkus: () => request<HotSkuView>('/api/skus/hot'),
  adminSession: () => request<AdminSessionView>('/api/admin/session'),
  adminLogin: (password: string) => request<AdminSessionView>('/api/admin/login', json({ password })),
  adminLogout: () => request<AdminSessionView>('/api/admin/logout', json({})),
  adminSkus: (params: { page?: number; pageSize?: number; q?: string; category?: string; hot?: boolean } = {}) =>
    request<SkuPageView>(`/api/admin/skus${skuQuery(params)}`),
  adminCreateSku: (input: SkuInput) => request<SkuView>('/api/admin/skus', json(input)),
  adminUpdateSku: (code: string, input: SkuInput) =>
    request<SkuView>(`/api/admin/skus/${encodeURIComponent(code)}`, jsonWith('PUT', input)),
  adminDeleteSku: (code: string) =>
    request<{ deleted: boolean; code: string }>(`/api/admin/skus/${encodeURIComponent(code)}`, jsonWith('DELETE')),
  adminHot: () => request<HotSkuView>('/api/admin/hot'),
  adminSetHot: (codes: string[]) => request<HotSkuView>('/api/admin/hot', jsonWith('PUT', { codes })),
};
