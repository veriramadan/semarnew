import type { AdminSessionView } from '../../shared/types.ts';
import type { Env } from './config.ts';
import { isDemo } from './config.ts';
import { appError } from './errors.ts';
import { buildCookie, openValue, readCookie, sealValue } from './session.ts';

export const ADMIN_COOKIE = 'smatpren_admin';
const ADMIN_AAD = 'smatpren-admin-v1';
const ADMIN_MAX_AGE = 12 * 60 * 60;
const DEMO_ADMIN_PASSWORD = 'admin12345';

interface AdminSession {
  v: 1;
  exp: number;
}

export function adminPassword(env: Env): string | null {
  const configured = env.ADMIN_PASSWORD?.trim();
  if (configured && configured.length >= 8) return configured;
  return isDemo(env) ? DEMO_ADMIN_PASSWORD : null;
}

export function adminSessionView(env: Env, authenticated: boolean): AdminSessionView {
  const configured = env.ADMIN_PASSWORD?.trim();
  return {
    authenticated,
    configured: adminPassword(env) !== null,
    demo: isDemo(env),
    demoPassword: isDemo(env) && (!configured || configured.length < 8) ? DEMO_ADMIN_PASSWORD : null,
  };
}

async function digest(value: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
}

export async function verifyAdminPassword(env: Env, password: string): Promise<boolean> {
  const expected = adminPassword(env);
  if (!expected) return false;
  const [given, wanted] = await Promise.all([digest(password), digest(expected)]);
  let difference = given.length ^ wanted.length;
  for (let index = 0; index < given.length; index += 1) difference |= given[index]! ^ wanted[index]!;
  return difference === 0;
}

export async function adminCookie(request: Request, env: Env): Promise<string> {
  const token = await sealValue(
    { v: 1, exp: Math.floor(Date.now() / 1000) + ADMIN_MAX_AGE } satisfies AdminSession,
    env,
    ADMIN_AAD,
  );
  return buildCookie(ADMIN_COOKIE, token, request, ADMIN_MAX_AGE, 'Strict');
}

export function clearedAdminCookie(request: Request): string {
  return buildCookie(ADMIN_COOKIE, '', request, 0, 'Strict');
}

export async function hasAdminSession(request: Request, env: Env): Promise<boolean> {
  const raw = readCookie(request, ADMIN_COOKIE);
  if (!raw) return false;
  const session = await openValue<AdminSession>(raw, env, ADMIN_AAD);
  return session !== null && session.v === 1 && typeof session.exp === 'number' && session.exp > Date.now() / 1000;
}

export async function requireAdmin(request: Request, env: Env): Promise<void> {
  if (!(await hasAdminSession(request, env))) {
    throw appError(401, 'ADMIN_UNAUTHORIZED', 'Masuk sebagai admin dulu.');
  }
}
