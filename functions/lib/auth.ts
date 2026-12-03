import type { Env } from './config.ts';
import { HOSTS } from './config.ts';
import { appError } from './errors.ts';
import { fetchJson, pick, pickArray, pickString, upstreamMessage } from './http.ts';

export interface LoginResult {
  mdn: string;
  email: string | null;
  refreshToken: string;
  sessionId: string;
  sessionExp: number;
  raw: unknown;
}

export function normalizeMdn(input: string): string {
  let value = input.trim().replace(/[\s\-()]/g, '');
  if (value.startsWith('+')) value = value.slice(1);
  if (value.startsWith('088') || value.startsWith('88')) value = `6288${value.replace(/^0?88/, '')}`;
  return value;
}

export function validateMdn(input: string): boolean {
  const raw = input.trim().replace(/[\s\-()]/g, '');
  if (!/^(\+6288|6288|088|88)\d{7,11}$/.test(raw)) return false;
  return /^6288\d{7,11}$/.test(normalizeMdn(raw));
}

export function decodeJwtExp(token: string): number | null {
  const payload = token.split('.')[1];
  if (!payload) return null;
  try {
    const normalized = payload.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(payload.length / 4) * 4, '=');
    const parsed: unknown = JSON.parse(atob(normalized));
    const exp = pick(parsed, 'exp');
    return typeof exp === 'number' ? exp : null;
  } catch {
    return null;
  }
}

function parseLogin(json: unknown, fallbackMdn?: string): LoginResult {
  const data = pick(json, 'data') ?? json;
  const result = pick(data, 'result') ?? data;
  const refreshToken = pickString(result, 'refresh_token') ?? pickString(data, 'refresh_token') ?? '';
  let sessionId =
    pickString(result, 'session_id') ??
    pickString(result, 'sessionId') ??
    pickString(result, 'session') ??
    pickString(data, 'session_id') ??
    pickString(data, 'session');

  const mdn = pickString(result, 'mdn') ?? pickString(data, 'mdn') ?? fallbackMdn ?? '';
  if (!sessionId) {
    const children = pickArray(pick(data, 'result') ?? data, 'child');
    for (const child of children) {
      const childMdn = pickString(child, 'mdn');
      if (!childMdn || !mdn || normalizeMdn(childMdn) === normalizeMdn(mdn)) {
        sessionId = pickString(child, 'session_id');
        if (sessionId) break;
      }
    }
  }
  if (!sessionId) throw appError(502, 'LOGIN_SHAPE', 'Server login tidak mengirim session.');
  return {
    mdn,
    email: pickString(result, 'email') ?? pickString(data, 'email') ?? null,
    refreshToken,
    sessionId,
    sessionExp: decodeJwtExp(sessionId) ?? Math.floor(Date.now() / 1000) + 25 * 60,
    raw: json,
  };
}

function ensureSuccess(json: unknown, httpStatus: number, ok: boolean, fallback: string): void {
  if (!ok) throw appError(httpStatus === 401 ? 401 : 502, 'UPSTREAM', upstreamMessage(json, fallback));
  const status = pick(json, 'status');
  if (status !== undefined && status !== null && String(status) !== '0' && String(status) !== '00') {
    throw appError(400, 'UPSTREAM_REJECTED', upstreamMessage(json, fallback));
  }
}

export async function requestOtp(env: Env, mdnInput: string): Promise<void> {
  if (!validateMdn(mdnInput)) throw appError(400, 'INVALID_MDN', 'Nomor SmartFren tidak valid.');
  const mdn = normalizeMdn(mdnInput);
  const res = await fetchJson(`${HOSTS.sfpasV4}/signin/mdn/request`, env, {
    method: 'POST',
    body: { mdn },
  });
  ensureSuccess(res.json, res.status, res.ok, 'Gagal mengirim OTP.');
}

export async function verifyOtp(env: Env, mdnInput: string, otp: string): Promise<LoginResult> {
  if (!validateMdn(mdnInput)) throw appError(400, 'INVALID_MDN', 'Nomor SmartFren tidak valid.');
  if (!/^\d{4,8}$/.test(otp)) throw appError(400, 'INVALID_OTP', 'Kode OTP harus 4–8 digit.');
  const mdn = normalizeMdn(mdnInput);
  const res = await fetchJson(`${HOSTS.sfpasV4}/signin/mdn/verify`, env, {
    method: 'POST',
    body: { mdn, otp },
  });
  ensureSuccess(res.json, res.status, res.ok, 'Kode OTP ditolak.');
  const parsed = parseLogin(res.json, mdn);
  if (!parsed.refreshToken) throw appError(502, 'LOGIN_SHAPE', 'Server login tidak mengirim refresh token.');
  try {
    return await refreshAuth(env, parsed.refreshToken, parsed.mdn);
  } catch {
    return parsed;
  }
}

export async function refreshAuth(env: Env, refreshToken: string, fallbackMdn = ''): Promise<LoginResult> {
  const res = await fetchJson(`${HOSTS.sfpasV4}/signin/refresh-token`, env, {
    method: 'POST',
    headers: { Authorization: `Bearer ${refreshToken}` },
    timeoutMs: 20_000,
  });
  if (!res.ok) throw appError(401, 'SESSION_EXPIRED', 'Sesi berakhir. Masuk lagi dengan OTP.');
  if (pick(res.json, 'status') !== undefined && String(pick(res.json, 'status')) !== '0') {
    throw appError(401, 'SESSION_EXPIRED', upstreamMessage(res.json, 'Sesi berakhir.'));
  }
  const parsed = parseLogin(res.json, fallbackMdn);
  return { ...parsed, refreshToken: parsed.refreshToken || refreshToken };
}
