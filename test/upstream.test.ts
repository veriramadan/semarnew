import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { normalizeMdn, requestOtp, validateMdn, verifyOtp } from '../functions/lib/auth.ts';
import { getAccount, getActivePlan, getCatalog, getHistory, getPackageDetail, normalizePackage } from '../functions/lib/catalog.ts';
import { buyWithBalance, createQrisOrder, getPaymentStatus, qrisMethod } from '../functions/lib/payments.ts';
import type { PackageView } from '../shared/types.ts';
import type { Env } from '../functions/lib/config.ts';

const env: Env = { SESSION_SECRET: 'test-secret-with-enough-length', SF2_LANG: 'id' };
const originalFetch = globalThis.fetch;
let calls: Array<{ url: string; init: RequestInit }> = [];
let responder: (url: string, init: RequestInit) => Response = () => json({ status: 0 });

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

function bodyOf(call: { init: RequestInit }): Record<string, unknown> {
  return JSON.parse(String(call.init.body)) as Record<string, unknown>;
}

const pkg: PackageView = {
  code: 'UNL40K28D5G_CLM',
  name: 'Unlimited 5G · 28 Hari',
  category: 'Internet',
  subcategory: 'Unlimited',
  price: 40000,
  priceLabel: 'Rp 40.000',
  validity: '28 Hari',
  quota: 'Sepuasnya',
  description: 'Unlimited 5G',
  benefits: [{ label: 'Internet 5G', value: 'Sepuasnya' }],
  recurring: false,
  productType: 'PACKAGE',
  tncUrl: null,
};

beforeEach(() => {
  calls = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    calls.push({ url, init });
    return responder(url, init);
  }) as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe('auth adapter', () => {
  test('normalizes and validates a SmartFren number', () => {
    expect(normalizeMdn('0881000000001')).toBe('62881000000001');
    expect(normalizeMdn('+62 881-0000-00001')).toBe('62881000000001');
    expect(validateMdn('0881000000001')).toBe(true);
    expect(validateMdn('081234')).toBe(false);
  });

  test('posts the OTP request with app headers', async () => {
    responder = () => json({ status: 0, message: 'Success' });
    await requestOtp(env, '0881000000001');
    const call = calls.find((item) => item.url.includes('/signin/mdn/request'));
    expect(call).toBeDefined();
    expect(bodyOf(call!).mdn).toBe('62881000000001');
    const headers = new Headers(call!.init.headers);
    expect(headers.get('X-App-Version')).toBe('7.58.0');
    expect(headers.get('X-Os-Type')).toBe('Android');
  });

  test('verifies OTP and follows the refresh token rotation', async () => {
    responder = (url) => {
      if (url.includes('/signin/mdn/verify')) {
        return json({ status: 0, data: { result: { refresh_token: 'refresh-1', session_id: 'sess-1', mdn: '62881000000001' } } });
      }
      return json({ status: 0, data: { result: { refresh_token: 'refresh-2', session_id: 'sess-2' } } });
    };
    const result = await verifyOtp(env, '0881000000001', '123456');
    expect(result.refreshToken).toBe('refresh-2');
    expect(result.sessionId).toBe('sess-2');
    expect(result.mdn).toBe('62881000000001');
    const refresh = calls.find((item) => item.url.includes('/signin/refresh-token'));
    expect(new Headers(refresh!.init.headers).get('Authorization')).toBe('Bearer refresh-1');
  });

  test('rejects a business error from the OTP endpoint', async () => {
    responder = () => json({ status: 6, message: 'Kode OTP salah' });
    await expect(requestOtp(env, '0881000000001')).rejects.toThrow('Kode OTP salah');
  });
});

describe('catalog adapter', () => {
  test('normalizes active plan packages and benefits', async () => {
    responder = () =>
      json({
        result: {
          status: '0',
          data: {
            benefits: {
              resultPackages: [
                { packID: 'SPUNL5G7DDOB', packName: 'Best eSIM 5G Try On 7 Hari', expDateLabel: 'Aktif hingga 04 Dec 2026' },
              ],
              resultMainBenefit: [
                { benName: 'Internet 5G', benAmount: 'Sepuasnya', desc: 'Detik', benRemExpDate: '5 Hari Lagi', benType: 'voice' },
              ],
              resultOtherBenefit: [
                { benName: 'Kuota ISIGO', benAmount: '28746', desc: 'KB', benExpDate: '29/12/2026', benType: 'data' },
              ],
            },
          },
        },
      });
    const plan = await getActivePlan(env, 'session');
    expect(plan.packages[0]).toMatchObject({ code: 'SPUNL5G7DDOB', name: 'Best eSIM 5G Try On 7 Hari' });
    expect(plan.benefits.map((benefit) => benefit.amount)).toEqual(['Sepuasnya', '28,7 MB']);
    const params = bodyOf(calls[0]!).params as string[];
    expect(params.slice(0, 2)).toEqual(['session', 'session']);
  });

  test('converts a FUP-labelled KB benefit to GB', async () => {
    responder = () =>
      json({
        result: {
          status: '0',
          data: {
            benefits: {
              resultMainBenefit: [
                {
                  benName: 'Benefit Akumulatif Harian #AntiHangus',
                  benAmount: '2000000',
                  desc: 'FUP',
                  acctResName: 'SF Limitless Internet (Y) (Kb)',
                  benType: 'data',
                },
              ],
            },
          },
        },
      });
    const plan = await getActivePlan(env, 'session');
    expect(plan.benefits[0]).toMatchObject({ label: 'Benefit Akumulatif Harian #AntiHangus', amount: '2 GB' });
  });

  test('normalizes a package with benefits and price', () => {
    const normalized = normalizePackage(
      {
        PackID: 'SFY1GB',
        PackName: 'Kuota Youtube 1 GB',
        price: 3500,
        filterValidity: '3 Hari',
        benefits: [
          { benefitName: 'Masa Berlaku', benefitValue: '3 Hari' },
          { benefitName: 'Kuota YouTube', benefitValue: '1 GB' },
        ],
      },
      'Add On',
      'Hiburan',
    );
    expect(normalized?.code).toBe('SFY1GB');
    expect(normalized?.benefits.length).toBe(2);
    expect(normalized?.validity).toBe('3 Hari');
    expect(normalizePackage({ PackID: 'FREE', price: 0 }, 'Add On', '')).toBeNull();
  });

  test('flattens and sorts the available package catalogue', async () => {
    responder = () =>
      json({
        result: {
          status: 0,
          data: {
            category: [
              {
                name: 'Internet',
                subCategory: [
                  {
                    name: 'Harian',
                    products: [{ PackID: 'B', PackName: 'Paket B', price: 20000, benefits: [] }],
                  },
                ],
              },
              {
                name: 'Add On',
                subCategory: [
                  {
                    name: 'Hiburan',
                    products: [{ PackID: 'A', PackName: 'Paket A', price: 3500, benefits: [] }],
                  },
                ],
              },
            ],
          },
        },
      });
    const catalog = await getCatalog(env, 'session', '62881000000001');
    expect(catalog.packages.map((item) => item.code)).toEqual(['A', 'B']);
    expect(catalog.categories).toEqual(['Internet', 'Add On']);
  });

  test('reads the package detail from the legacy RPC shape', async () => {
    responder = (url, init) => {
      expect(url).toContain('?getPackageDetail');
      expect(bodyOf({ init }).packId).toBe('UNL40K28D5G_CLM');
      return json({
        result: {
          status: '200',
          data: { PackID: 'UNL40K28D5G_CLM', PackName: 'Unlimited', price: 40000, benefits: [] },
        },
      });
    };
    const detail = await getPackageDetail(env, 'session', 'UNL40K28D5G_CLM');
    expect(detail.price).toBe(40000);
  });

  test('uses known history fields and does not invent a date', async () => {
    responder = () =>
      json({
        result: {
          status: '0',
          data: {
            transactionHistory: [
              { transactionType: 'internet', packName: 'Kuota Nonstop 24 GB', price: 60000, filterValidity: '28 Hari', totalBenefit: '24 GB' },
            ],
          },
        },
      });
    const history = await getHistory(env, 'session');
    expect(history.items[0]?.title).toBe('Kuota Nonstop 24 GB');
    expect(history.items[0]?.subtitle).toBe('28 Hari · 24 GB');
    expect(history.items[0]?.date).toBeNull();
    expect(history.items[0]?.status).toBe('unknown');
  });

  test('maps only explicit history statuses', async () => {
    responder = () =>
      json({
        result: {
          status: '0',
          data: {
            transactionHistory: [
              { packName: 'Gagal', price: 1, status: 'GAGAL' },
              { packName: 'Pending', price: 2, transactionStatus: 'Menunggu' },
              { packName: 'Sukses', price: 3, statusDesc: 'Transaksi berhasil' },
              { packName: 'Tanpa status', price: 4, typeOffer: 'SPECIAL OFFER' },
            ],
          },
        },
      });
    const history = await getHistory(env, 'session');
    expect(history.items.map((item) => item.status)).toEqual(['failed', 'pending', 'success', 'unknown']);
  });

  test('maps subinfo balance and active status', async () => {
    responder = (url) => {
      if (url.includes('get-sub-info-detail')) {
        return json({
          result: {
            status: 0,
            data: { resultCustinfo: { mobileNo: '62881000000001', status: 'A|Aktif', remBal: 25000, actDate: '01/01/2026', expDate: '28/12/2026' } },
          },
        });
      }
      return json({ result: { status: 0, data: { status: 'A' } } });
    };
    const account = await getAccount(env, 'session', '62881000000001');
    expect(account.balance).toBe(25000);
    expect(account.balanceField).toBe('remBal');
    expect(account.statusLabel).toBe('Aktif');
  });
});

describe('payment adapter', () => {
  test('selects an eligible QRIS option within the price range', async () => {
    responder = () =>
      json({
        status: 0,
        data: { options: [{ method: 'QRIS', methodStatus: 1, isEligible: true, minPrice: 1, maxPrice: 100000 }] },
      });
    const method = await qrisMethod(env, 'session', pkg);
    expect(method.enabled).toBe(true);
    expect(method.reason).toBeNull();
  });

  test('builds the Paggr order body and extracts the QR image', async () => {
    responder = (url) => {
      expect(url).toContain('/order');
      return json({
        status: 0,
        data: {
          reference: 'ref-1',
          totalPrice: 40000,
          payments: [{ method: 'QRIS', redirectUrl: 'https://cdn.example/qr.png', expiresAt: '2030-01-01 00:00:00' }],
        },
      });
    };
    const order = await createQrisOrder(env, 'session', pkg, '62881000000001', 'SLEMAN');
    expect(order.qrImage).toBe('https://cdn.example/qr.png');
    expect(order.reference).toBe('ref-1');
    expect(order.raw).toMatchObject({ status: 0, data: { reference: 'ref-1' } });
    const call = calls[0]!;
    const body = bodyOf(call);
    expect(body.store).toBe('MYSF');
    expect(body.totalPrice).toBe(40000);
    expect(body).not.toHaveProperty('staging');
    expect(body).not.toHaveProperty('confirmAction');
    const goods = (body.goods as Array<{ code: string; extendData: string }>)[0];
    expect(goods?.code).toBe('UNL40K28D5G_CLM');
    expect(JSON.parse(goods?.extendData ?? '{}')).toMatchObject({ locationName: 'SLEMAN' });
    expect((body.payments as Array<{ method: string; account: string; amount: number }>)[0]).toMatchObject({
      method: 'QRIS',
      account: '62881000000001',
      amount: 40000,
    });
    expect(new Headers(call.init.headers).get('Authorization')).toBe('Session session');
  });

  test('treats status 1 as a successful pulsa debit and status 0 as failure', async () => {
    responder = () => json({ result: { status: '1', msg: 'Pembelian paket Anda berhasil.' } });
    const success = await buyWithBalance(env, 'session', pkg, 'SLEMAN');
    expect(success.status).toBe('success');
    expect(success.raw).toMatchObject({ result: { status: '1' } });
    const call = calls[0]!;
    expect(bodyOf(call).params).toEqual(['session', '', 'id', '', 'UNL40K28D5G_CLM', 40000, 'SLEMAN']);

    responder = () => json({ result: { status: '0', msg: 'Maaf, pulsa tidak mencukupi.' } });
    const failed = await buyWithBalance(env, 'session', pkg, 'SLEMAN');
    expect(failed.status).toBe('failed');
    expect(failed.message).toContain('tidak mencukupi');
    expect(failed.raw).toMatchObject({ result: { status: '0' } });
  });

  test('attaches the upstream body to payment errors', async () => {
    responder = () => json({ message: 'DECLINED', code: 'PAYMENT_REJECTED' }, 400);
    const err = await createQrisOrder(env, 'session', pkg, '62881000000001', 'SLEMAN').catch((error: unknown) => error);
    expect((err as { details?: { raw?: unknown } }).details?.raw).toMatchObject({ message: 'DECLINED' });
  });

  test('classifies paid, failed and pending statuses', async () => {
    responder = () => json({ status: 0, data: { result: { code: 0 } } });
    expect(await getPaymentStatus(env, 'session', 'ref')).toBe('paid');
    responder = () => json({ status: 0, data: { result: { code: 93 } } });
    expect(await getPaymentStatus(env, 'session', 'ref')).toBe('failed');
    responder = () => json({ status: 0, data: { order: { status: 'PENDING' } } });
    expect(await getPaymentStatus(env, 'session', 'ref')).toBe('pending');
  });
});
