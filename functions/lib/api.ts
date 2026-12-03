import type { AdminSessionView, ApiConfig, PackageView, PulsaResultView, SessionView, SkuInput } from '../../shared/types.ts';
import { adminCookie, adminPassword, adminSessionView, clearedAdminCookie, hasAdminSession, requireAdmin, verifyAdminPassword } from './admin.ts';
import { normalizeMdn, refreshAuth, requestOtp, validateMdn, verifyOtp } from './auth.ts';
import { findPackage, getAccount, getActivePlan, getCatalog, getHistory, getSubInfo } from './catalog.ts';
import type { Env } from './config.ts';
import { BRAND_NAME, VERSION, isDemo, sessionSecret } from './config.ts';
import {
  DEMO_OTP,
  demoAccount,
  demoActivePlan,
  demoCatalog,
  demoHistory,
  demoPackage,
  demoPaymentStatus,
  demoPulsa,
  demoQrisOrder,
  demoQuotePackage,
  packageFromSku,
} from './demo.ts';
import { AppError, appError, assertSameOrigin, errorResponse, jsonResponse, readJson } from './errors.ts';
import { clientKey, takeToken } from './rate-limit.ts';
import { getSkuStore, type SkuQuery } from './sku-store.ts';
import { createQrisOrder, getPaymentStatusDetail, qrisMethod, buyWithBalance } from './payments.ts';
import { demoRedeem, demoRewardDetail, demoRewards, demoRewardSummary, getRewardDetail, getRewards, getRewardSummary, redeemReward } from './rewards.ts';
import { claimDailyCheckIn, demoClaimDaily, demoDailyCheckIn, getDailyCheckIn } from './daily.ts';
import { clearedSessionCookie, readSession, requireSession, sessionCookie, sessionView, type SessionData } from './session.ts';

interface Context {
  request: Request;
  env: Env;
  setCookie: string | null;
  clearCookie: boolean;
  adminSetCookie: string | null;
  adminClearCookie: boolean;
}

const CODE_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

function finish(ctx: Context, data: unknown, status = 200): Response {
  const headers = new Headers();
  if (ctx.setCookie) headers.append('Set-Cookie', ctx.setCookie);
  if (ctx.clearCookie) headers.append('Set-Cookie', clearedSessionCookie(ctx.request));
  if (ctx.adminSetCookie) headers.append('Set-Cookie', ctx.adminSetCookie);
  if (ctx.adminClearCookie) headers.append('Set-Cookie', clearedAdminCookie(ctx.request));
  return jsonResponse(data, status, headers);
}

async function loadUser(ctx: Context): Promise<SessionData> {
  let session: SessionData | null;
  try {
    session = await readSession(ctx.request, ctx.env);
  } catch (err) {
    throw appError(500, 'CONFIG', err instanceof Error ? err.message : 'SESSION_SECRET belum dikonfigurasi.');
  }
  const current = requireSession(session);
  if (current.demo) return current;
  const now = Math.floor(Date.now() / 1000);
  if (current.sessionExp > now + 120) return current;
  try {
    const refreshed = await refreshAuth(ctx.env, current.refreshToken, current.mdn);
    const next: SessionData = {
      ...current,
      refreshToken: refreshed.refreshToken || current.refreshToken,
      sessionId: refreshed.sessionId,
      sessionExp: refreshed.sessionExp,
      email: refreshed.email ?? current.email,
      mdn: refreshed.mdn || current.mdn,
    };
    ctx.setCookie = await sessionCookie(next, ctx.request, ctx.env);
    return next;
  } catch {
    ctx.clearCookie = true;
    throw appError(401, 'SESSION_EXPIRED', 'Sesi berakhir. Masuk lagi dengan OTP.');
  }
}

async function newSession(ctx: Context, result: { mdn: string; email: string | null; refreshToken: string; sessionId: string; sessionExp: number }): Promise<Response> {
  const session: SessionData = {
    v: 1,
    mdn: normalizeMdn(result.mdn),
    email: result.email,
    refreshToken: result.refreshToken,
    sessionId: result.sessionId,
    sessionExp: result.sessionExp,
    issuedAt: Math.floor(Date.now() / 1000),
    demo: isDemo(ctx.env),
  };
  ctx.setCookie = await sessionCookie(session, ctx.request, ctx.env);
  const view: SessionView = sessionView(session, isDemo(ctx.env));
  return finish(ctx, view);
}

function requireCode(value: unknown): string {
  if (typeof value !== 'string' || !CODE_PATTERN.test(value)) {
    throw appError(400, 'INVALID_CODE', 'Kode paket tidak valid.');
  }
  return value;
}

function configFor(env: Env): ApiConfig {
  return {
    brandName: BRAND_NAME,
    version: VERSION,
    demo: isDemo(env),
  };
}

async function sessionEndpoint(ctx: Context): Promise<Response> {
  let session: SessionData | null;
  try {
    session = await readSession(ctx.request, ctx.env);
  } catch (err) {
    throw appError(500, 'CONFIG', err instanceof Error ? err.message : 'SESSION_SECRET belum dikonfigurasi.');
  }
  if (!session) return finish(ctx, sessionView(null, isDemo(ctx.env)));
  if (!session.demo) {
    const now = Math.floor(Date.now() / 1000);
    if (session.sessionExp <= now + 120) {
      try {
        const refreshed = await refreshAuth(ctx.env, session.refreshToken, session.mdn);
        session = {
          ...session,
          refreshToken: refreshed.refreshToken || session.refreshToken,
          sessionId: refreshed.sessionId,
          sessionExp: refreshed.sessionExp,
          email: refreshed.email ?? session.email,
          mdn: refreshed.mdn || session.mdn,
        };
        ctx.setCookie = await sessionCookie(session, ctx.request, ctx.env);
      } catch {
        ctx.clearCookie = true;
        return finish(ctx, sessionView(null, isDemo(ctx.env)));
      }
    }
  }
  return finish(ctx, sessionView(session, isDemo(ctx.env)));
}

async function otpRequest(ctx: Context): Promise<Response> {
  assertSameOrigin(ctx.request);
  const body = await readJson(ctx.request);
  const mdn = typeof body.mdn === 'string' ? body.mdn : '';
  if (!validateMdn(mdn)) throw appError(400, 'INVALID_MDN', 'Nomor SmartFren tidak valid.');
  const ip = clientKey(ctx.request);
  const limit = isDemo(ctx.env) ? 60 : 5;
  if (!takeToken(`otp:${ip}:${normalizeMdn(mdn)}`, limit, 10 * 60 * 1000)) {
    throw appError(429, 'RATE_LIMITED', 'Terlalu banyak permintaan OTP. Coba lagi beberapa menit.');
  }
  if (isDemo(ctx.env)) {
    return finish(ctx, { sent: true, expiresIn: 1800, demoOtp: DEMO_OTP });
  }
  await requestOtp(ctx.env, mdn);
  return finish(ctx, { sent: true, expiresIn: 1800 });
}

async function otpVerify(ctx: Context): Promise<Response> {
  assertSameOrigin(ctx.request);
  const body = await readJson(ctx.request);
  const mdn = typeof body.mdn === 'string' ? body.mdn : '';
  const otp = typeof body.otp === 'string' ? body.otp.trim() : '';
  if (!validateMdn(mdn)) throw appError(400, 'INVALID_MDN', 'Nomor SmartFren tidak valid.');
  // Fail with an actionable configuration error before consuming a valid OTP.
  try {
    sessionSecret(ctx.env);
  } catch {
    throw appError(500, 'CONFIG_SESSION_SECRET', 'Konfigurasi login server belum lengkap. Hubungi administrator.');
  }
  const limit = isDemo(ctx.env) ? 60 : 5;
  if (!takeToken(`otp-verify:${clientKey(ctx.request)}:${normalizeMdn(mdn)}`, limit, 10 * 60 * 1000)) {
    throw appError(429, 'RATE_LIMITED', 'Terlalu banyak percobaan OTP. Coba lagi beberapa menit.');
  }
  if (isDemo(ctx.env)) {
    if (otp !== DEMO_OTP) throw appError(400, 'INVALID_OTP', `Kode demo adalah ${DEMO_OTP}.`);
    return newSession(ctx, {
      mdn: normalizeMdn(mdn),
      email: null,
      refreshToken: 'demo-refresh-token',
      sessionId: 'demo-session',
      sessionExp: Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60,
    });
  }
  const result = await verifyOtp(ctx.env, mdn, otp);
  return newSession(ctx, result);
}

async function accountEndpoint(ctx: Context): Promise<Response> {
  const session = await loadUser(ctx);
  if (session.demo) return finish(ctx, demoAccount(session.mdn));
  return finish(ctx, await getAccount(ctx.env, session.sessionId, session.mdn));
}

async function activePlanEndpoint(ctx: Context): Promise<Response> {
  const session = await loadUser(ctx);
  if (session.demo) return finish(ctx, demoActivePlan());
  return finish(ctx, await getActivePlan(ctx.env, session.sessionId));
}

async function resolvePackage(ctx: Context, session: SessionData, code: string): Promise<PackageView> {
  if (!session.demo) return findPackage(ctx.env, session.sessionId, session.mdn, code);
  try {
    return demoPackage(code);
  } catch {
    const sku = await getSkuStore(ctx.env).get(code);
    if (!sku) throw appError(404, 'SKU_NOT_FOUND', 'Kode SKU tidak ditemukan.');
    return packageFromSku(sku);
  }
}

async function packagesEndpoint(ctx: Context): Promise<Response> {
  const session = await loadUser(ctx);
  if (session.demo) return finish(ctx, demoCatalog());
  return finish(ctx, await getCatalog(ctx.env, session.sessionId, session.mdn));
}

async function packageEndpoint(ctx: Context, code: string): Promise<Response> {
  const session = await loadUser(ctx);
  return finish(ctx, await resolvePackage(ctx, session, code));
}

async function quoteEndpoint(ctx: Context, code: string): Promise<Response> {
  const session = await loadUser(ctx);
  const pkg = await resolvePackage(ctx, session, code);
  if (session.demo) return finish(ctx, demoQuotePackage(pkg));
  const [account, qris] = await Promise.all([
    getAccount(ctx.env, session.sessionId, session.mdn),
    qrisMethod(ctx.env, session.sessionId, pkg),
  ]);
  const canAfford = account.balance >= pkg.price;
  return finish(ctx, {
    package: pkg,
    total: pkg.price,
    totalLabel: pkg.priceLabel,
    balance: {
      amount: account.balance,
      label: account.balanceLabel,
      canAfford,
      field: account.balanceField,
    },
    methods: [
      {
        id: 'pulsa',
        label: 'Pulsa',
        description: 'Potong saldo pulsa di nomor ini.',
        enabled: true,
        reason: null,
        balance: account.balance,
        minPrice: null,
        maxPrice: null,
      },
      qris,
    ],
    demo: false,
  });
}

async function qrisCheckout(ctx: Context): Promise<Response> {
  assertSameOrigin(ctx.request);
  const body = await readJson(ctx.request);
  const code = requireCode(body.code);
  if (body.confirm !== true) throw appError(400, 'CONFIRM_REQUIRED', 'Konfirmasi pembuatan QRIS diperlukan.');
  const session = await loadUser(ctx);
  const pkg = await resolvePackage(ctx, session, code);
  if (session.demo) {
    const quote = demoQuotePackage(pkg);
    if (!quote.methods.find((method) => method.id === 'qris')?.enabled) {
      throw appError(409, 'PAYMENT_UNAVAILABLE', 'QRIS tidak tersedia untuk paket ini.');
    }
    return finish(ctx, demoQrisOrder(pkg.price), 201);
  }
  const [account, qris] = await Promise.all([
    getAccount(ctx.env, session.sessionId, session.mdn),
    qrisMethod(ctx.env, session.sessionId, pkg),
  ]);
  if (!qris.enabled) throw appError(409, 'PAYMENT_UNAVAILABLE', qris.reason ?? 'QRIS tidak tersedia.');
  const order = await createQrisOrder(ctx.env, session.sessionId, pkg, session.mdn, account.locationName ?? '');
  return finish(ctx, order, 201);
}

async function statusEndpoint(ctx: Context, reference: string): Promise<Response> {
  const session = await loadUser(ctx);
  if (!/^[A-Za-z0-9_-]{3,80}$/.test(reference)) throw appError(400, 'INVALID_REFERENCE', 'Referensi tidak valid.');
  if (session.demo) {
    const status = demoPaymentStatus(reference);
    return finish(ctx, { reference, status, message: null, demo: true, raw: { demo: true, reference, status } });
  }
  const detail = await getPaymentStatusDetail(ctx.env, session.sessionId, reference);
  return finish(ctx, { reference, status: detail.status, message: null, demo: false, raw: detail.raw });
}

async function pulsaCheckout(ctx: Context): Promise<Response> {
  assertSameOrigin(ctx.request);
  const body = await readJson(ctx.request);
  const code = requireCode(body.code);
  if (body.confirm !== 'DEBIT') {
    throw appError(400, 'CONFIRM_REQUIRED', 'Ketik konfirmasi debit untuk melanjutkan.');
  }
  const session = await loadUser(ctx);
  const pkg = await resolvePackage(ctx, session, code);
  if (session.demo) return finish(ctx, demoPulsa(pkg.price));
  const account = await getAccount(ctx.env, session.sessionId, session.mdn);
  const result = await buyWithBalance(ctx.env, session.sessionId, pkg, account.locationName ?? '');
  if (result.status === 'success') {
    try {
      const info = await getSubInfo(ctx.env, session.sessionId);
      const remaining = typeof info.remBal === 'number' ? info.remBal : typeof info.balance === 'number' ? info.balance : null;
      return finish(ctx, { ...result, remainingBalance: remaining } satisfies PulsaResultView);
    } catch {
      return finish(ctx, result);
    }
  }
  return finish(ctx, result, 200);
}

async function historyEndpoint(ctx: Context): Promise<Response> {
  const session = await loadUser(ctx);
  if (session.demo) return finish(ctx, demoHistory());
  return finish(ctx, await getHistory(ctx.env, session.sessionId));
}

function rewardPageQuery(request: Request): { page: number; pageSize: number; categoryId: number | null } {
  const url = new URL(request.url);
  const page = Number.parseInt(url.searchParams.get('page') ?? '1', 10);
  const pageSize = Number.parseInt(url.searchParams.get('pageSize') ?? '12', 10);
  const rawCategory = url.searchParams.get('category') ?? '';
  return {
    page: Number.isFinite(page) && page > 0 ? page : 1,
    pageSize: Number.isFinite(pageSize) && pageSize > 0 ? pageSize : 12,
    categoryId: /^\d{1,9}$/.test(rawCategory) ? Number(rawCategory) : null,
  };
}

function requireRewardId(raw: string): number {
  if (!/^\d{1,9}$/.test(raw)) throw appError(400, 'INVALID_REWARD', 'Hadiah tidak valid.');
  return Number(raw);
}

async function rewardSummaryEndpoint(ctx: Context): Promise<Response> {
  const session = await loadUser(ctx);
  if (session.demo) return finish(ctx, demoRewardSummary());
  return finish(ctx, await getRewardSummary(ctx.env, session.sessionId));
}

async function dailyCheckInEndpoint(ctx: Context): Promise<Response> {
  const session = await loadUser(ctx);
  if (session.demo) return finish(ctx, demoDailyCheckIn());
  return finish(ctx, await getDailyCheckIn(ctx.env, session.sessionId));
}

async function dailyClaimEndpoint(ctx: Context): Promise<Response> {
  assertSameOrigin(ctx.request);
  const session = await loadUser(ctx);
  const limit = isDemo(ctx.env) ? 60 : 5;
  if (!takeToken(`daily:${session.mdn}`, limit, 10 * 60 * 1000)) {
    throw appError(429, 'RATE_LIMITED', 'Terlalu banyak percobaan check-in. Coba lagi beberapa menit.');
  }
  const body = await readJson(ctx.request);
  if (body.confirm !== true) throw appError(400, 'CONFIRM_REQUIRED', 'Konfirmasi check-in diperlukan.');
  if (session.demo) return finish(ctx, demoClaimDaily());
  return finish(ctx, await claimDailyCheckIn(ctx.env, session.sessionId));
}

async function rewardsEndpoint(ctx: Context): Promise<Response> {
  const session = await loadUser(ctx);
  const query = rewardPageQuery(ctx.request);
  if (session.demo) return finish(ctx, demoRewards(query));
  return finish(ctx, await getRewards(ctx.env, session.sessionId, query));
}

async function rewardDetailEndpoint(ctx: Context, rawId: string): Promise<Response> {
  const session = await loadUser(ctx);
  const id = requireRewardId(rawId);
  if (session.demo) return finish(ctx, demoRewardDetail(id));
  return finish(ctx, await getRewardDetail(ctx.env, session.sessionId, id));
}

async function rewardRedeemEndpoint(ctx: Context, rawId: string): Promise<Response> {
  assertSameOrigin(ctx.request);
  const session = await loadUser(ctx);
  const id = requireRewardId(rawId);
  const limit = isDemo(ctx.env) ? 60 : 5;
  if (!takeToken(`poin:${session.mdn}`, limit, 10 * 60 * 1000)) {
    throw appError(429, 'RATE_LIMITED', 'Terlalu banyak penukaran poin. Coba lagi beberapa menit.');
  }
  const body = await readJson(ctx.request);
  if (body.confirm !== true) throw appError(400, 'CONFIRM_REQUIRED', 'Konfirmasi penukaran poin diperlukan.');
  if (session.demo) return finish(ctx, demoRedeem(id));
  return finish(ctx, await redeemReward(ctx.env, session.sessionId, id));
}

async function logoutEndpoint(ctx: Context): Promise<Response> {
  assertSameOrigin(ctx.request);
  ctx.clearCookie = true;
  return finish(ctx, { loggedOut: true });
}

function requireSkuCode(value: unknown): string {
  if (typeof value !== 'string' || !CODE_PATTERN.test(value)) {
    throw appError(400, 'INVALID_SKU_CODE', 'Kode SKU tidak valid.');
  }
  return value;
}

function skuQuery(request: Request): SkuQuery {
  const url = new URL(request.url);
  const page = Number.parseInt(url.searchParams.get('page') ?? '1', 10);
  const pageSize = Number.parseInt(url.searchParams.get('pageSize') ?? '12', 10);
  const query: SkuQuery = {
    page: Number.isFinite(page) && page > 0 ? page : 1,
    pageSize: Number.isFinite(pageSize) && pageSize > 0 ? pageSize : 12,
    q: (url.searchParams.get('q') ?? '').slice(0, 80),
    category: (url.searchParams.get('category') ?? '').slice(0, 80),
  };
  const hot = url.searchParams.get('hot');
  if (hot === '1' || hot === '0') query.hot = hot === '1';
  return query;
}

function skuText(body: Record<string, unknown>, key: string, max: number, required = false): string {
  const raw = body[key];
  if (raw === undefined || raw === null) {
    if (required) throw appError(400, 'INVALID_SKU', `Isi ${key}.`);
    return '';
  }
  if (typeof raw !== 'string') throw appError(400, 'INVALID_SKU', `${key} harus berupa teks.`);
  const value = raw.trim();
  if (required && !value) throw appError(400, 'INVALID_SKU', `Isi ${key}.`);
  if (value.length > max) throw appError(400, 'INVALID_SKU', `${key} terlalu panjang.`);
  return value;
}

function readSkuInput(body: Record<string, unknown>, code: string): SkuInput {
  const rawPrice = body.price;
  const price = typeof rawPrice === 'number' ? rawPrice : typeof rawPrice === 'string' && rawPrice.trim() ? Number(rawPrice) : Number.NaN;
  if (!Number.isInteger(price) || price < 0 || price > 100_000_000) {
    throw appError(400, 'INVALID_SKU', 'Harga harus bilangan bulat 0 sampai 100.000.000.');
  }
  const purchaseModes = skuText(body, 'purchaseModes', 40);
  if (purchaseModes && !/^[A-Za-z_|]+$/.test(purchaseModes)) {
    throw appError(400, 'INVALID_SKU', 'Mode pembelian hanya boleh berisi huruf, garis bawah, dan pipa.');
  }
  return {
    code,
    name: skuText(body, 'name', 120, true),
    category: skuText(body, 'category', 80, true),
    subcategory: skuText(body, 'subcategory', 80),
    price,
    validity: skuText(body, 'validity', 40),
    quota: skuText(body, 'quota', 80),
    packType: skuText(body, 'packType', 20),
    addon: body.addon === true || body.addon === 'true',
    recurring: body.recurring === true || body.recurring === 'true',
    purchaseModes,
  };
}

function readHotCodes(body: Record<string, unknown>): string[] {
  if (!Array.isArray(body.codes)) throw appError(400, 'INVALID_HOT', 'Kirim daftar kode SKU.');
  if (body.codes.length > 50) throw appError(400, 'INVALID_HOT', 'Maksimal 50 SKU panas.');
  const codes = body.codes.map((code) => requireSkuCode(code));
  if (new Set(codes).size !== codes.length) throw appError(400, 'INVALID_HOT', 'Kode SKU duplikat.');
  return codes;
}

async function skuListEndpoint(ctx: Context): Promise<Response> {
  await loadUser(ctx);
  return finish(ctx, await getSkuStore(ctx.env).page(skuQuery(ctx.request)));
}

async function hotSkuEndpoint(ctx: Context): Promise<Response> {
  await loadUser(ctx);
  return finish(ctx, { items: await getSkuStore(ctx.env).hot() });
}

async function adminSessionEndpoint(ctx: Context): Promise<Response> {
  return finish(ctx, adminSessionView(ctx.env, await hasAdminSession(ctx.request, ctx.env)));
}

async function adminLoginEndpoint(ctx: Context): Promise<Response> {
  assertSameOrigin(ctx.request);
  if (!adminPassword(ctx.env)) {
    throw appError(503, 'ADMIN_NOT_CONFIGURED', 'Dashboard admin belum dikonfigurasi. Set ADMIN_PASSWORD.');
  }
  const limit = isDemo(ctx.env) ? 60 : 5;
  if (!takeToken(`admin:${clientKey(ctx.request)}`, limit, 10 * 60 * 1000)) {
    throw appError(429, 'RATE_LIMITED', 'Terlalu banyak percobaan masuk. Coba lagi beberapa menit.');
  }
  const body = await readJson(ctx.request);
  const password = typeof body.password === 'string' ? body.password : '';
  if (!(await verifyAdminPassword(ctx.env, password))) {
    throw appError(401, 'ADMIN_LOGIN_FAILED', 'Password admin salah.');
  }
  ctx.adminSetCookie = await adminCookie(ctx.request, ctx.env);
  return finish(ctx, adminSessionView(ctx.env, true));
}

async function adminLogoutEndpoint(ctx: Context): Promise<Response> {
  assertSameOrigin(ctx.request);
  ctx.adminClearCookie = true;
  return finish(ctx, adminSessionView(ctx.env, false));
}

async function adminSkuListEndpoint(ctx: Context): Promise<Response> {
  await requireAdmin(ctx.request, ctx.env);
  return finish(ctx, await getSkuStore(ctx.env).page(skuQuery(ctx.request)));
}

async function adminSkuCreateEndpoint(ctx: Context): Promise<Response> {
  assertSameOrigin(ctx.request);
  await requireAdmin(ctx.request, ctx.env);
  const body = await readJson(ctx.request);
  const input = readSkuInput(body, requireSkuCode(body.code));
  const created = await getSkuStore(ctx.env).create(input);
  if (!created) throw appError(409, 'SKU_EXISTS', 'SKU dengan kode ini sudah ada.');
  return finish(ctx, created, 201);
}

async function adminSkuUpdateEndpoint(ctx: Context, rawCode: string): Promise<Response> {
  assertSameOrigin(ctx.request);
  await requireAdmin(ctx.request, ctx.env);
  const code = requireSkuCode(rawCode);
  const body = await readJson(ctx.request);
  const nextCode = body.code === undefined ? code : requireSkuCode(body.code);
  const store = getSkuStore(ctx.env);
  if (nextCode !== code && (await store.get(nextCode))) {
    throw appError(409, 'SKU_EXISTS', 'SKU dengan kode ini sudah ada.');
  }
  const updated = await store.update(code, readSkuInput(body, nextCode));
  if (!updated) throw appError(404, 'SKU_NOT_FOUND', 'SKU tidak ditemukan.');
  return finish(ctx, updated);
}

async function adminSkuDeleteEndpoint(ctx: Context, rawCode: string): Promise<Response> {
  assertSameOrigin(ctx.request);
  await requireAdmin(ctx.request, ctx.env);
  const code = requireSkuCode(rawCode);
  if (!(await getSkuStore(ctx.env).remove(code))) throw appError(404, 'SKU_NOT_FOUND', 'SKU tidak ditemukan.');
  return finish(ctx, { deleted: true, code });
}

async function adminHotEndpoint(ctx: Context): Promise<Response> {
  await requireAdmin(ctx.request, ctx.env);
  return finish(ctx, { items: await getSkuStore(ctx.env).hot() });
}

async function adminSetHotEndpoint(ctx: Context): Promise<Response> {
  assertSameOrigin(ctx.request);
  await requireAdmin(ctx.request, ctx.env);
  const body = await readJson(ctx.request);
  const codes = readHotCodes(body);
  if (!(await getSkuStore(ctx.env).setHot(codes))) {
    throw appError(400, 'INVALID_HOT', 'Ada kode SKU yang tidak ditemukan.');
  }
  return finish(ctx, { items: await getSkuStore(ctx.env).hot() });
}

function routePath(path: string | string[] | undefined): string[] {
  if (Array.isArray(path)) return path;
  if (!path) return [];
  return path.split('/').filter(Boolean);
}

export async function handleApi(request: Request, env: Env, rawPath: string | string[] | undefined): Promise<Response> {
  const ctx: Context = { request, env, setCookie: null, clearCookie: false, adminSetCookie: null, adminClearCookie: false };
  const path = routePath(rawPath);
  const method = request.method.toUpperCase();
  try {
    if (method === 'GET' && path.length === 1 && path[0] === 'config') return finish(ctx, configFor(env));
    if (method === 'GET' && path.length === 1 && path[0] === 'session') return await sessionEndpoint(ctx);
    if (method === 'GET' && path.length === 1 && path[0] === 'health') return finish(ctx, { ok: true, demo: isDemo(env) });
    if (method === 'POST' && path.join('/') === 'auth/otp/request') return await otpRequest(ctx);
    if (method === 'POST' && path.join('/') === 'auth/otp/verify') return await otpVerify(ctx);
    if (method === 'POST' && path.join('/') === 'auth/logout') return await logoutEndpoint(ctx);
    if (method === 'GET' && path.join('/') === 'admin/session') return await adminSessionEndpoint(ctx);
    if (method === 'POST' && path.join('/') === 'admin/login') return await adminLoginEndpoint(ctx);
    if (method === 'POST' && path.join('/') === 'admin/logout') return await adminLogoutEndpoint(ctx);
    if (method === 'GET' && path.join('/') === 'admin/skus') return await adminSkuListEndpoint(ctx);
    if (method === 'POST' && path.join('/') === 'admin/skus') return await adminSkuCreateEndpoint(ctx);
    if (path.length === 3 && path[0] === 'admin' && path[1] === 'skus') {
      if (method === 'PUT') return await adminSkuUpdateEndpoint(ctx, path[2] ?? '');
      if (method === 'DELETE') return await adminSkuDeleteEndpoint(ctx, path[2] ?? '');
    }
    if (method === 'GET' && path.join('/') === 'admin/hot') return await adminHotEndpoint(ctx);
    if (method === 'PUT' && path.join('/') === 'admin/hot') return await adminSetHotEndpoint(ctx);
    if (method === 'GET' && path.join('/') === 'skus/hot') return await hotSkuEndpoint(ctx);
    if (method === 'GET' && path.length === 1 && path[0] === 'skus') return await skuListEndpoint(ctx);
    if (method === 'GET' && path.length === 1 && path[0] === 'account') return await accountEndpoint(ctx);
    if (method === 'GET' && path.length === 1 && path[0] === 'active-plan') return await activePlanEndpoint(ctx);
    if (method === 'GET' && path.length === 1 && path[0] === 'packages') return await packagesEndpoint(ctx);
    if (method === 'GET' && path.length === 2 && path[0] === 'packages') return await packageEndpoint(ctx, requireCode(path[1]));
    if (method === 'GET' && path.join('/') === 'checkout/quote') {
      const code = new URL(request.url).searchParams.get('code') ?? '';
      return await quoteEndpoint(ctx, requireCode(code));
    }
    if (method === 'POST' && path.join('/') === 'checkout/qris') return await qrisCheckout(ctx);
    if (method === 'GET' && path.join('/') === 'checkout/status') {
      const reference = new URL(request.url).searchParams.get('reference') ?? '';
      return await statusEndpoint(ctx, reference);
    }
    if (method === 'POST' && path.join('/') === 'checkout/pulsa') return await pulsaCheckout(ctx);
    if (method === 'GET' && path.length === 1 && path[0] === 'history') return await historyEndpoint(ctx);
    if (method === 'GET' && path.join('/') === 'rewards/summary') return await rewardSummaryEndpoint(ctx);
    if (method === 'GET' && path.join('/') === 'rewards/daily') return await dailyCheckInEndpoint(ctx);
    if (method === 'POST' && path.join('/') === 'rewards/daily/claim') return await dailyClaimEndpoint(ctx);
    if (method === 'GET' && path.length === 1 && path[0] === 'rewards') return await rewardsEndpoint(ctx);
    if (method === 'POST' && path.length === 3 && path[0] === 'rewards' && path[2] === 'redeem') {
      return await rewardRedeemEndpoint(ctx, path[1] ?? '');
    }
    if (method === 'GET' && path.length === 2 && path[0] === 'rewards') return await rewardDetailEndpoint(ctx, path[1] ?? '');
    throw appError(404, 'NOT_FOUND', 'Endpoint tidak ditemukan.');
  } catch (err) {
    if (err instanceof AppError && (err.code === 'UNAUTHORIZED' || err.code === 'SESSION_EXPIRED')) ctx.clearCookie = true;
    const response = errorResponse(err);
    if (ctx.setCookie) response.headers.append('Set-Cookie', ctx.setCookie);
    if (ctx.clearCookie) response.headers.append('Set-Cookie', clearedSessionCookie(request));
    if (ctx.adminSetCookie) response.headers.append('Set-Cookie', ctx.adminSetCookie);
    if (ctx.adminClearCookie) response.headers.append('Set-Cookie', clearedAdminCookie(request));
    return response;
  }
}

