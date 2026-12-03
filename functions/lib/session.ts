import type { Env } from './config.ts';
import { sessionSecret } from './config.ts';
import { appError } from './errors.ts';
import type { SessionView } from '../../shared/types.ts';

export interface SessionData {
  v: 1;
  mdn: string;
  email: string | null;
  refreshToken: string;
  sessionId: string;
  sessionExp: number;
  issuedAt: number;
  demo: boolean;
}

export const SESSION_COOKIE = 'smatpren_session';
const SESSION_MAX_AGE = 7 * 24 * 60 * 60;
const SESSION_AAD = 'smatpren-session-v1';

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function keyFor(env: Env): Promise<CryptoKey> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(sessionSecret(env)));
  return crypto.subtle.importKey('raw', digest, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export async function sealValue(value: unknown, env: Env, aad: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = new TextEncoder().encode(JSON.stringify(value));
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(aad) },
    await keyFor(env),
    plaintext,
  );
  return `v1.${toBase64Url(iv)}.${toBase64Url(new Uint8Array(ciphertext))}`;
}

export async function openValue<T>(value: string, env: Env, aad: string): Promise<T | null> {
  const parts = value.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') return null;
  try {
    const iv = fromBase64Url(parts[1] ?? '');
    const ciphertext = fromBase64Url(parts[2] ?? '');
    const plaintext = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(aad) },
      await keyFor(env),
      ciphertext,
    );
    const parsed: unknown = JSON.parse(new TextDecoder().decode(plaintext));
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
    return parsed as T;
  } catch {
    return null;
  }
}

export async function sealSession(session: SessionData, env: Env): Promise<string> {
  return sealValue(session, env, SESSION_AAD);
}

export async function openSession(value: string, env: Env): Promise<SessionData | null> {
  const session = await openValue<SessionData>(value, env, SESSION_AAD);
  if (!session || session.v !== 1 || typeof session.mdn !== 'string' || typeof session.refreshToken !== 'string') {
    return null;
  }
  return session;
}

export function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get('Cookie');
  if (!header) return null;
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return rest.join('=');
  }
  return null;
}

export function buildCookie(
  name: string,
  value: string,
  request: Request,
  maxAge: number,
  sameSite: 'Lax' | 'Strict' = 'Lax',
): string {
  const secure = new URL(request.url).protocol === 'https:';
  return `${name}=${value}; Path=/; HttpOnly; SameSite=${sameSite}; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
}

export async function readSession(request: Request, env: Env): Promise<SessionData | null> {
  const raw = readCookie(request, SESSION_COOKIE);
  if (!raw) return null;
  return openSession(raw, env);
}

export async function sessionCookie(session: SessionData, request: Request, env: Env): Promise<string> {
  return buildCookie(SESSION_COOKIE, await sealSession(session, env), request, SESSION_MAX_AGE);
}

export function clearedSessionCookie(request: Request): string {
  return buildCookie(SESSION_COOKIE, '', request, 0);
}

export function requireSession(session: SessionData | null): SessionData {
  if (!session) throw appError(401, 'UNAUTHORIZED', 'Masuk dulu untuk melanjutkan.');
  return session;
}

export function sessionView(session: SessionData | null, demo: boolean): SessionView {
  if (!session) {
    return { loggedIn: false, mdn: null, email: null, sessionExp: null, demo };
  }
  return {
    loggedIn: true,
    mdn: session.mdn,
    email: session.email,
    sessionExp: new Date(session.sessionExp * 1000).toISOString(),
    demo: session.demo,
  };
}
