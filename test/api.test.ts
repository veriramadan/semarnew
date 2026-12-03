import { describe, expect, test } from 'bun:test';
import { handleApi } from '../functions/lib/api.ts';

const env = { DEMO_MODE: '1', SESSION_SECRET: 'demo-secret-for-tests-1234567890' };
const base = 'http://localhost';

function req(path: string, init: RequestInit = {}): Promise<Response> {
  const pathname = new URL(path, base).pathname;
  return handleApi(new Request(base + path, init), env, pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean));
}

function post(path: string, body: unknown, cookie?: string): Promise<Response> {
  return req(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify(body),
  });
}

async function login(): Promise<string> {
  const verified = await post('/api/auth/otp/verify', { mdn: '0881000000001', otp: '123456' });
  expect(verified.status).toBe(200);
  return verified.headers.get('set-cookie')?.split(';')[0] ?? '';
}

describe('demo api', () => {
  test('requests a demo OTP and verifies a session', async () => {
    const requested = await post('/api/auth/otp/request', { mdn: '0881000000001' });
    expect(requested.status).toBe(200);
    expect((await requested.json()).demoOtp).toBe('123456');
    const cookie = await login();
    expect(cookie.startsWith('smatpren_session=')).toBe(true);
    const session = await req('/api/session', { headers: { Cookie: cookie } });
    expect((await session.json()).loggedIn).toBe(true);
  });

  test('serves account, catalogue, quote, qris and pulsa', async () => {
    const cookie = await login();
    const account = await req('/api/account', { headers: { Cookie: cookie } });
    const accountBody = await account.json();
    expect(account.status).toBe(200);
    expect(accountBody.balance).toBe(50000);

    const catalog = await req('/api/packages', { headers: { Cookie: cookie } });
    const catalogBody = await catalog.json();
    expect(catalogBody.packages.length).toBeGreaterThan(5);

    const quote = await req('/api/checkout/quote?code=UNL40K28D5G_CLM', { headers: { Cookie: cookie } });
    const quoteBody = await quote.json();
    expect(quoteBody.methods.map((method: { id: string }) => method.id)).toEqual(['pulsa', 'qris']);

    const qris = await post('/api/checkout/qris', { code: 'UNL40K28D5G_CLM', confirm: true }, cookie);
    const qrisBody = await qris.json();
    expect(qris.status).toBe(201);
    expect(qrisBody.qrImage).toBe('/demo-qris.png');
    expect(qrisBody.status).toBe('pending');
    expect(qrisBody.raw).toBeDefined();

    const status = await req(`/api/checkout/status?reference=${encodeURIComponent(qrisBody.reference)}`, {
      headers: { Cookie: cookie },
    });
    const statusBody = await status.json();
    expect(statusBody.status).toBe('pending');
    expect(statusBody.raw).toBeDefined();

    const pulsa = await post('/api/checkout/pulsa', { code: 'UNL40K28D5G_CLM', confirm: 'DEBIT' }, cookie);
    const pulsaBody = await pulsa.json();
    expect(pulsaBody.status).toBe('success');
    expect(pulsaBody.remainingBalance).toBe(10000);
    expect(pulsaBody.raw).toBeDefined();

    const history = await req('/api/history', { headers: { Cookie: cookie } });
    expect((await history.json()).items.length).toBe(3);
  });

  test('serves the active plan for the dashboard', async () => {
    const cookie = await login();
    const res = await req('/api/active-plan', { headers: { Cookie: cookie } });
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.packages.length).toBeGreaterThan(0);
    expect(body.benefits.length).toBeGreaterThan(0);
  });

  test('resolves a custom SKU code for detail, quote and purchase', async () => {
    const cookie = await login();
    const detail = await req('/api/packages/GB1GB', { headers: { Cookie: cookie } });
    const pkg = await detail.json();
    expect(detail.status).toBe(200);
    expect(pkg).toMatchObject({ code: 'GB1GB', price: 3500, validity: '3 Hari', quota: '4 GB' });

    const quote = await req('/api/checkout/quote?code=GB1GB', { headers: { Cookie: cookie } });
    const quoteBody = await quote.json();
    expect(quoteBody.total).toBe(3500);
    expect(quoteBody.methods.map((method: { id: string }) => method.id)).toEqual(['pulsa', 'qris']);

    const qris = await post('/api/checkout/qris', { code: 'GB1GB', confirm: true }, cookie);
    expect(qris.status).toBe(201);

    const pulsa = await post('/api/checkout/pulsa', { code: 'GB1GB', confirm: 'DEBIT' }, cookie);
    const pulsaBody = await pulsa.json();
    expect(pulsaBody.status).toBe('success');
    expect(pulsaBody.remainingBalance).toBe(46500);

    const missing = await req('/api/packages/NOPE_MISSING', { headers: { Cookie: cookie } });
    expect(missing.status).toBe(404);
  });

  test('guards auth, confirmations and cross-origin writes', async () => {
    const unauthorized = await req('/api/account');
    expect(unauthorized.status).toBe(401);

    const cookie = await login();
    const noConfirm = await post('/api/checkout/pulsa', { code: 'UNL40K28D5G_CLM' }, cookie);
    expect(noConfirm.status).toBe(400);

    const crossOrigin = await req('/api/auth/otp/request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' },
      body: JSON.stringify({ mdn: '0881000000001' }),
    });
    expect(crossOrigin.status).toBe(403);
  });

  test('reports the active mode from the environment', async () => {
    const config = await req('/api/config');
    expect((await config.json()).demo).toBe(true);
    const real = await handleApi(new Request(base + '/api/config'), {}, 'config');
    const body = await real.json();
    expect(body.demo).toBe(false);
    expect(body.purchaseEnabled).toBeUndefined();
  });

  test('clears the session on logout', async () => {
    const cookie = await login();
    const out = await post('/api/auth/logout', {}, cookie);
    expect(out.status).toBe(200);
    expect(out.headers.get('set-cookie')).toContain('Max-Age=0');
  });

  test('rate limits OTP verify per number and IP', async () => {
    const headers = { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.10' };
    const attempt = () =>
      req('/api/auth/otp/verify', {
        method: 'POST',
        headers,
        body: JSON.stringify({ mdn: '0881000000077', otp: '123456' }),
      });
    for (let i = 0; i < 60; i += 1) expect((await attempt()).status).toBe(200);
    const blocked = await attempt();
    expect(blocked.status).toBe(429);
    expect((await blocked.json()).error.code).toBe('RATE_LIMITED');
  });
});
