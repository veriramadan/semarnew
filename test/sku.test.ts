import { beforeEach, describe, expect, test } from 'bun:test';
import { handleApi } from '../functions/lib/api.ts';
import type { Env } from '../functions/lib/config.ts';
import { getSkuStore, resetSkuStore } from '../functions/lib/sku-store.ts';

const demoEnv: Env = {
  DEMO_MODE: '1',
  SESSION_SECRET: 'demo-secret-for-tests-1234567890',
  ADMIN_PASSWORD: 'test-admin-pass',
};
const base = 'http://localhost';

function req(env: Env, path: string, init: RequestInit = {}): Promise<Response> {
  const url = new URL(path, base);
  return handleApi(new Request(url, init), env, url.pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean));
}

function post(env: Env, path: string, body: unknown, cookie = ''): Promise<Response> {
  return req(env, path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify(body),
  });
}

function cookieOf(response: Response): string {
  return response.headers.get('set-cookie')?.split(';')[0] ?? '';
}

async function userCookie(env: Env = demoEnv): Promise<string> {
  const login = await post(env, '/api/auth/otp/verify', { mdn: '0881000000001', otp: '123456' });
  expect(login.status).toBe(200);
  return cookieOf(login);
}

async function adminCookie(env: Env = demoEnv): Promise<string> {
  const login = await post(env, '/api/admin/login', { password: env.ADMIN_PASSWORD ?? 'admin12345' });
  expect(login.status).toBe(200);
  return cookieOf(login);
}

const skuBody = {
  name: 'QA Test SKU',
  category: 'Internet',
  subcategory: 'Test',
  price: 12345,
  validity: '1 Hari',
  quota: '1 GB',
  packType: '0',
  addon: false,
  recurring: false,
  purchaseModes: 'balance|pulsa',
};

beforeEach(() => {
  resetSkuStore();
});

describe('sku store', () => {
  test('seeds 196 SKUs from the CSV with 8 hot rows', async () => {
    const store = getSkuStore({});
    const first = await store.page();
    expect(first.total).toBe(196);
    expect(first.items.length).toBe(12);
    expect(first.totalPages).toBe(17);
    expect(first.page).toBe(1);
    expect(first.categories).toEqual(['Add On', 'EVO', 'International', 'Internet', 'Package Detail']);
    const hot = await store.hot();
    expect(hot.map((item) => item.code)).toEqual([
      'NS8GB1D',
      'NS6GB3D',
      'UNL2GB3D',
      'NS10GB7D',
      'UNL1GB14H',
      'KUOTAM',
      'NS40GB28D',
      'K100GB30DCLM_QB',
    ]);
    expect(hot.every((item) => item.hot)).toBe(true);
  });

  test('paginates, searches, and filters by category', async () => {
    const store = getSkuStore({});
    const second = await store.page({ page: 2 });
    expect(second.page).toBe(2);
    expect(second.items[0]?.code).not.toBe((await store.page()).items[0]?.code);
    const found = await store.page({ q: 'netflix' });
    expect(found.total).toBeGreaterThan(0);
    expect(found.allTotal).toBe(196);
    expect(found.items.some((item) => item.name.toLowerCase().includes('netflix'))).toBe(true);
    const addOn = await store.page({ category: 'Add On', pageSize: 48 });
    expect(addOn.total).toBe(55);
    expect(addOn.items.every((item) => item.category === 'Add On')).toBe(true);
  });

  test('creates, updates, deletes, and orders hot SKUs', async () => {
    const store = getSkuStore({});
    expect(await store.get('QA_TEST')).toBeNull();
    const created = await store.create({ ...skuBody, code: 'QA_TEST' });
    expect(created?.priceLabel).toBe('Rp 12.345');
    expect(await store.create({ ...skuBody, code: 'QA_TEST' })).toBeNull();
    const updated = await store.update('QA_TEST', { ...skuBody, code: 'QA_TEST', price: 15000, addon: true });
    expect(updated?.price).toBe(15000);
    expect(updated?.addon).toBe(true);
    const renamed = await store.update('QA_TEST', { ...skuBody, code: 'QA_TEST_2', price: 15000, addon: true });
    expect(renamed?.code).toBe('QA_TEST_2');
    expect(await store.get('QA_TEST')).toBeNull();
    expect(await store.update('QA_TEST_2', { ...skuBody, code: 'NS8GB1D' })).toBeNull();
    expect(await store.update('MISSING', { ...skuBody, code: 'MISSING' })).toBeNull();
    expect(await store.setHot(['QA_TEST_2', 'NS8GB1D'])).toBe(true);
    expect((await store.hot()).map((item) => item.code)).toEqual(['QA_TEST_2', 'NS8GB1D']);
    expect(await store.setHot(['NS8GB1D', 'MISSING'])).toBe(false);
    expect(await store.remove('QA_TEST_2')).toBe(true);
    expect(await store.remove('QA_TEST_2')).toBe(false);
    expect((await store.hot()).map((item) => item.code)).toEqual(['NS8GB1D']);
  });
});

describe('sku api', () => {
  test('requires a user session for the public catalogue', async () => {
    expect((await req(demoEnv, '/api/skus')).status).toBe(401);
    expect((await req(demoEnv, '/api/skus/hot')).status).toBe(401);
    const cookie = await userCookie();
    const page = await req(demoEnv, '/api/skus?page=1&pageSize=12', { headers: { Cookie: cookie } });
    const body = await page.json();
    expect(page.status).toBe(200);
    expect(body.total).toBe(196);
    expect(body.items.length).toBe(12);
    expect(body.totalPages).toBe(17);
    const hot = await req(demoEnv, '/api/skus/hot', { headers: { Cookie: cookie } });
    expect((await hot.json()).items.length).toBe(8);
  });

  test('gates admin endpoints and accepts the configured password', async () => {
    expect((await req(demoEnv, '/api/admin/skus')).status).toBe(401);
    const session = await req(demoEnv, '/api/admin/session');
    expect(await session.json()).toEqual({ authenticated: false, configured: true, demo: true, demoPassword: null });
    const wrong = await post(demoEnv, '/api/admin/login', { password: 'nope' });
    expect(wrong.status).toBe(401);
    const login = await post(demoEnv, '/api/admin/login', { password: 'test-admin-pass' });
    expect(login.status).toBe(200);
    expect(login.headers.get('set-cookie')).toContain('HttpOnly');
    expect(login.headers.get('set-cookie')).toContain('SameSite=Strict');
    const cookie = cookieOf(login);
    const list = await req(demoEnv, '/api/admin/skus?pageSize=12', { headers: { Cookie: cookie } });
    expect((await list.json()).total).toBe(196);
    const logged = await req(demoEnv, '/api/admin/session', { headers: { Cookie: cookie } });
    expect((await logged.json()).authenticated).toBe(true);
  });

  test('creates, edits, and deletes a SKU through the admin API', async () => {
    const cookie = await adminCookie();
    const created = await post(demoEnv, '/api/admin/skus', { ...skuBody, code: 'QA_TEST' }, cookie);
    const createdBody = await created.json();
    expect(created.status).toBe(201);
    expect(createdBody.priceLabel).toBe('Rp 12.345');
    const duplicate = await post(demoEnv, '/api/admin/skus', { ...skuBody, code: 'QA_TEST' }, cookie);
    expect(duplicate.status).toBe(409);
    const updated = await req(demoEnv, '/api/admin/skus/QA_TEST', {
      method: 'PUT',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...skuBody, code: 'QA_TEST_RENAMED', name: 'QA Test Edited', price: 15000 }),
    });
    const updatedBody = await updated.json();
    expect(updated.status).toBe(200);
    expect(updatedBody.code).toBe('QA_TEST_RENAMED');
    expect(updatedBody.name).toBe('QA Test Edited');
    expect(updatedBody.price).toBe(15000);
    const publicCookie = await userCookie();
    const search = await req(demoEnv, '/api/skus?q=QA_TEST_RENAMED', { headers: { Cookie: publicCookie } });
    expect((await search.json()).items[0].name).toBe('QA Test Edited');
    const adminSearch = await req(demoEnv, '/api/admin/skus?q=QA_TEST_RENAMED', { headers: { Cookie: cookie } });
    const adminSearchBody = await adminSearch.json();
    expect(adminSearchBody.total).toBe(1);
    expect(adminSearchBody.allTotal).toBe(197);
    const duplicateRename = await req(demoEnv, '/api/admin/skus/QA_TEST_RENAMED', {
      method: 'PUT',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...skuBody, code: 'NS8GB1D' }),
    });
    expect(duplicateRename.status).toBe(409);
    const removed = await req(demoEnv, '/api/admin/skus/QA_TEST_RENAMED', { method: 'DELETE', headers: { Cookie: cookie } });
    expect(removed.status).toBe(200);
    expect((await req(demoEnv, '/api/admin/skus/QA_TEST_RENAMED', { method: 'DELETE', headers: { Cookie: cookie } })).status).toBe(404);
  });

  test('reorders hot SKUs and validates the code list', async () => {
    const cookie = await adminCookie();
    const current = await req(demoEnv, '/api/admin/hot', { headers: { Cookie: cookie } });
    const codes = (await current.json()).items.map((item: { code: string }) => item.code);
    const reordered = [...codes].reverse();
    const saved = await req(demoEnv, '/api/admin/hot', {
      method: 'PUT',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ codes: reordered }),
    });
    expect(saved.status).toBe(200);
    const savedBody = await saved.json();
    expect(savedBody.items.map((item: { code: string }) => item.code)).toEqual(reordered);
    const unknown = await req(demoEnv, '/api/admin/hot', {
      method: 'PUT',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ codes: ['NS8GB1D', 'MISSING'] }),
    });
    expect(unknown.status).toBe(400);
  });

  test('rejects cross-origin admin writes', async () => {
    const cookie = await adminCookie();
    const response = await req(demoEnv, '/api/admin/skus', {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json', Origin: 'https://evil.example' },
      body: JSON.stringify({ ...skuBody, code: 'QA_TEST' }),
    });
    expect(response.status).toBe(403);
  });

  test('uses the demo password when none is configured and disables admin otherwise', async () => {
    const demo = await req({ DEMO_MODE: '1', SESSION_SECRET: 'demo-secret-for-tests-1234567890' }, '/api/admin/session');
    expect(await demo.json()).toEqual({
      authenticated: false,
      configured: true,
      demo: true,
      demoPassword: 'admin12345',
    });
    const login = await post(
      { DEMO_MODE: '1', SESSION_SECRET: 'demo-secret-for-tests-1234567890' },
      '/api/admin/login',
      { password: 'admin12345' },
    );
    expect(login.status).toBe(200);
    const real: Env = { SESSION_SECRET: 'real-mode-secret-with-enough-length' };
    const session = await req(real, '/api/admin/session');
    expect(await session.json()).toEqual({ authenticated: false, configured: false, demo: false, demoPassword: null });
    const blocked = await post(real, '/api/admin/login', { password: 'admin12345' });
    expect(blocked.status).toBe(503);
  });
});
