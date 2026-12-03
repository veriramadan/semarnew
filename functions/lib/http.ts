import type { Env } from './config.ts';
import { deviceHeaders } from './config.ts';
import { appError } from './errors.ts';

export interface FetchResult {
  status: number;
  ok: boolean;
  json: unknown;
  text: string;
}

export interface FetchSpec {
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
  timeoutMs?: number;
  device?: boolean;
}

export async function fetchJson(url: string, env: Env, spec: FetchSpec = {}): Promise<FetchResult> {
  const method = (spec.method ?? 'GET').toUpperCase();
  const headers = spec.device === false ? { ...(spec.headers ?? {}) } : { ...deviceHeaders(env), ...(spec.headers ?? {}) };
  const body = spec.body === undefined ? undefined : typeof spec.body === 'string' ? spec.body : JSON.stringify(spec.body);
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers,
      body,
      redirect: 'follow',
      signal: AbortSignal.timeout(spec.timeoutMs ?? 20_000),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw appError(504, 'UPSTREAM_TIMEOUT', `Server SmartFren tidak merespons (${message}).`);
  }
  const text = await response.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: response.status, ok: response.ok, json, text };
}

export function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

export function pick(value: unknown, ...keys: string[]): unknown {
  let current: unknown = value;
  for (const key of keys) current = asRecord(current)[key];
  return current;
}

export function pickString(value: unknown, ...keys: string[]): string | undefined {
  const found = pick(value, ...keys);
  if (typeof found === 'string') return found;
  if (typeof found === 'number') return String(found);
  return undefined;
}

export function pickNumber(value: unknown, ...keys: string[]): number | undefined {
  const found = pick(value, ...keys);
  if (typeof found === 'number' && Number.isFinite(found)) return found;
  if (typeof found === 'string' && found.trim() !== '' && Number.isFinite(Number(found))) return Number(found);
  return undefined;
}

export function pickArray(value: unknown, ...keys: string[]): unknown[] {
  const found = pick(value, ...keys);
  return Array.isArray(found) ? found : [];
}

export function envelopeStatus(value: unknown): string | null {
  const status = pick(value, 'status');
  if (typeof status === 'number' || typeof status === 'string') return String(status);
  return null;
}

export function upstreamMessage(value: unknown, fallback: string): string {
  return pickString(value, 'message') ?? pickString(value, 'msg') ?? pickString(value, 'error', 'message') ?? fallback;
}
