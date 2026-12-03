import { describe, expect, test } from 'bun:test';
import {
  clearedSessionCookie,
  openSession,
  sealSession,
  sessionCookie,
  sessionView,
  type SessionData,
} from '../functions/lib/session.ts';
import type { Env } from '../functions/lib/config.ts';

const env: Env = { SESSION_SECRET: 'test-secret-with-enough-length-123', DEMO_MODE: '1' };
const session: SessionData = {
  v: 1,
  mdn: '62881000000001',
  email: null,
  refreshToken: 'refresh-token',
  sessionId: 'session-id',
  sessionExp: Math.floor(Date.now() / 1000) + 3600,
  issuedAt: Math.floor(Date.now() / 1000),
  demo: true,
};

describe('session cookie', () => {
  test('seals and opens without exposing the token', async () => {
    const sealed = await sealSession(session, env);
    expect(sealed.startsWith('v1.')).toBe(true);
    expect(sealed.includes('refresh-token')).toBe(false);
    const opened = await openSession(sealed, env);
    expect(opened?.mdn).toBe(session.mdn);
    expect(opened?.refreshToken).toBe(session.refreshToken);
  });

  test('rejects a tampered or foreign-secret cookie', async () => {
    const sealed = await sealSession(session, env);
    const parts = sealed.split('.');
    const cipher = parts[2] ?? '';
    const index = Math.floor(cipher.length / 2);
    const replacement = cipher[index] === 'A' ? 'B' : 'A';
    parts[2] = `${cipher.slice(0, index)}${replacement}${cipher.slice(index + 1)}`;
    expect(await openSession(parts.join('.'), env)).toBeNull();
    expect(await openSession(sealed, { SESSION_SECRET: 'another-secret-with-enough-length' })).toBeNull();
  });

  test('builds HttpOnly cookie flags and a matching clear cookie', async () => {
    const http = await sessionCookie(session, new Request('http://localhost/'), env);
    expect(http).toContain('HttpOnly');
    expect(http).toContain('SameSite=Lax');
    expect(http).not.toContain('Secure');
    const https = await sessionCookie(session, new Request('https://example.com/'), env);
    expect(https).toContain('Secure');
    expect(clearedSessionCookie(new Request('https://example.com/'))).toContain('Max-Age=0');
  });

  test('maps a session to a safe view', () => {
    const view = sessionView(session, true);
    expect(view.loggedIn).toBe(true);
    expect(view.mdn).toBe(session.mdn);
    expect(view.demo).toBe(true);
    expect(sessionView(null, false).loggedIn).toBe(false);
  });
});
