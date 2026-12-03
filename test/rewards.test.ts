import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { handleApi } from '../functions/lib/api.ts';
import type { Env } from '../functions/lib/config.ts';
import { getRewardDetail, getRewards, redeemReward } from '../functions/lib/rewards.ts';
import { claimDailyCheckIn, getDailyCheckIn } from '../functions/lib/daily.ts';

const env: Env = { SESSION_SECRET: 'test-secret-with-enough-length', SF2_LANG: 'id' };
const originalFetch = globalThis.fetch;
let calls: Array<{ url: string; init: RequestInit }> = [];
let points = 120;
let responder: (url: string, init: RequestInit) => Response = () => json({ status: 0 });

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

function bodyOf(call: { init: RequestInit }): Record<string, unknown> {
  return JSON.parse(String(call.init.body)) as Record<string, unknown>;
}

function rewardRaw(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 67703,
    name: 'Kuota 4GB Spesial Pelanggan Baru',
    image: 'https://loyalty.smartfren.com/images/kuota.jpeg',
    price: 35,
    endAt: '2026-12-31T00:00:00+07:00',
    status: 1,
    stockPercentage: 97,
    rewardCategoryName: ['Pelanggan Baru'],
    description: '<p>Kuota 4GB untuk streaming.</p>',
    tnc: '<ul><li>Berlaku 30 hari.</li></ul>',
    instruction: '<p>Kuota masuk otomatis.</p>',
    maxPerAccount: 1,
    ...overrides,
  };
}

beforeEach(() => {
  calls = [];
  points = 120;
  globalThis.fetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    calls.push({ url, init });
    return responder(url, init);
  }) as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe('reward adapter', () => {
  test('reads points, categories, and paginated rewards from sp-web', async () => {
    responder = (url) => {
      if (url.includes('/v3/smartpoin/status')) {
        return json({ status: 0, data: { error: { code: 0 }, result: { token: 'point-token', pointBalance: points, tierLabel: 'Red Member' } } });
      }
      if (url.includes('/api/v3/authentication/token')) return json({ jwt: 'reward-jwt', pointBalance: points, tierLabel: 'Red Member' });
      if (url.includes('/api/v3/reward-categories')) {
        return json({ rewardCategories: [{ id: 7, name: 'Paket' }, { id: 90, name: 'Pelanggan Baru' }] });
      }
      if (url.includes('/api/v3/rewards?')) return json({ page: 1, rewards: [rewardRaw()], totalRewards: 1, totalPage: 1, limit: 12 });
      return json({}, 404);
    };
    const result = await getRewards(env, 'session-token', { page: 1, pageSize: 12, categoryId: 90 });
    expect(result.points).toBe(120);
    expect(result.pointsLabel).toBe('120 poin');
    expect(result.tier).toBe('Red Member');
    expect(result.categories.map((item) => item.name)).toEqual(['Paket', 'Pelanggan Baru']);
    expect(result.items[0]).toMatchObject({ id: 67703, points: 35, category: 'Pelanggan Baru', available: true });
    const listCall = calls.find((item) => item.url.includes('/api/v3/rewards?'));
    expect(listCall?.url).toContain('limit=12&page=1&categoryId=90');
    expect(new Headers(listCall?.init.headers).get('Authorization')).toBe('Bearer reward-jwt');
    const auth = calls.find((item) => item.url.includes('/api/v3/authentication/token'));
    expect(String(auth?.init.body)).toBe('token=point-token');
    const spWebHeaders = new Headers(auth?.init.headers);
    expect(spWebHeaders.get('X-Device-Id')).toBeNull();
    expect(spWebHeaders.get('Origin')).toBe('https://sp-web.smartfren.com');
    expect(spWebHeaders.get('User-Agent')).toContain('Mozilla/5.0');
    const status = calls.find((item) => item.url.includes('/v3/smartpoin/status'));
    expect(new Headers(status?.init.headers).get('Authorization')).toBe('Bearer session-token');
  });

  test('normalizes reward detail and blocks an ineligible reward', async () => {
    responder = (url) => {
      if (url.includes('/v3/smartpoin/status')) {
        return json({ status: 0, data: { result: { token: 'point-token', pointBalance: 30, tierLabel: 'Red Member' } } });
      }
      if (url.includes('/api/v3/authentication/token')) return json({ jwt: 'reward-jwt', pointBalance: 30 });
      if (url.includes('/api/v3/rewards/67703')) {
        return json({ reward: rewardRaw(), isEligible: true, isInWaitingTime: false });
      }
      return json({}, 404);
    };
    const detail = await getRewardDetail(env, 'session-token', 67703);
    expect(detail.description).toBe('Kuota 4GB untuk streaming.');
    expect(detail.terms).toBe('Berlaku 30 hari.');
    expect(detail.instruction).toBe('Kuota masuk otomatis.');
    expect(detail.eligible).toBe(false);
    expect(detail.reason).toBe('Poin kamu belum cukup untuk hadiah ini.');
    await expect(redeemReward(env, 'session-token', 67703)).rejects.toMatchObject({ status: 409, code: 'REWARD_NOT_ELIGIBLE' });
    expect(calls.some((item) => item.url.includes('/redemptions'))).toBe(false);
  });

  test('reads and claims the daily check-in once a day', async () => {
    let checked = false;
    let statusCalls = 0;
    responder = (url, init) => {
      if (url.includes('/v3/treasurehunt/check-in')) {
        if (init.method === 'POST') {
          checked = true;
          return json({ code: 200, message: 'success' });
        }
        const dailyCheckin = [1, 2, 3, 4, 5, 6, 7].map((day) => ({
          day,
          smartpoin: 25 + day * 25,
          checkinDate: checked && day === 1 ? '2026-11-29' : '',
          isConsecutive: checked && day === 1,
          rewardName: day === 7 ? '1GB' : undefined,
        }));
        return json({
          status: 0,
          data: {
            isActive: true,
            isCheckin: checked,
            description: checked ? 'Sudah check-in hari ini.' : 'Belum check-in hari ini.',
            alreadyCheckInLabel: 'Kamu sudah check-in hari ini.',
            dailyCheckin,
          },
        });
      }
      if (url.includes('/v3/smartpoin/status')) {
        statusCalls += 1;
        return json({ status: 0, data: { result: { token: 'point-token', pointBalance: checked ? 400 : 350, tierLabel: 'Red Member' } } });
      }
      if (url.includes('/api/v3/authentication/token')) return json({ jwt: 'reward-jwt', pointBalance: 350 });
      return json({}, 404);
    };
    const before = await getDailyCheckIn(env, 'session-token');
    expect(before.canClaim).toBe(true);
    expect(before.nextPoints).toBe(50);
    expect(before.days).toHaveLength(7);
    expect(before.days[6]?.rewardName).toBe('1GB');

    const result = await claimDailyCheckIn(env, 'session-token');
    expect(result.success).toBe(true);
    expect(result.pointsAwarded).toBe(50);
    expect(result.pointsRemaining).toBe(400);
    expect(result.daily.claimedToday).toBe(true);
    expect(result.daily.canClaim).toBe(false);
    const post = calls.find((item) => item.init.method === 'POST' && item.url.includes('/check-in'));
    expect(new Headers(post?.init.headers).get('Authorization')).toBe('Bearer session-token');
    expect(new Headers(post?.init.headers).get('sessionId')).toBe('session-token');
    expect(post?.init.body).toBeUndefined();
    expect(statusCalls).toBe(1);
  });

  test('refuses a daily claim when the account already checked in', async () => {
    responder = (url) => {
      if (url.includes('/v3/treasurehunt/check-in')) {
        return json({
          status: 0,
          data: {
            isActive: true,
            isCheckin: true,
            alreadyCheckInLabel: 'Kamu sudah check-in hari ini.',
            dailyCheckin: [{ day: 1, smartpoin: 50, checkinDate: '2026-11-29' }],
          },
        });
      }
      return json({}, 404);
    };
    await expect(claimDailyCheckIn(env, 'session-token')).rejects.toMatchObject({ status: 409, code: 'DAILY_NOT_AVAILABLE' });
    expect(calls.some((item) => item.init.method === 'POST')).toBe(false);
  });

  test('redeems a reward and refreshes the remaining points', async () => {
    let statusCalls = 0;
    responder = (url) => {
      if (url.includes('/v3/smartpoin/status')) {
        statusCalls += 1;
        return json({ status: 0, data: { result: { token: 'point-token', pointBalance: statusCalls === 1 ? 120 : 85, tierLabel: 'Red Member' } } });
      }
      if (url.includes('/api/v3/authentication/token')) return json({ jwt: 'reward-jwt', pointBalance: 120 });
      if (url.includes('/api/v3/rewards/67703/redemptions')) {
        return json({
          code: 200,
          message: 'Berhasil menukar hadiah.',
          voucherDetails: [{ code: 'ABC123', tab: 'Voucher', expiredAt: '2027-01-01T00:00:00+07:00' }],
        });
      }
      if (url.includes('/api/v3/rewards/67703')) {
        return json({ reward: rewardRaw(), isEligible: true, isInWaitingTime: false });
      }
      return json({}, 404);
    };
    const result = await redeemReward(env, 'session-token', 67703);
    expect(result.success).toBe(true);
    expect(result.pointsRemaining).toBe(85);
    expect(result.pointsRemainingLabel).toBe('85 poin');
    expect(result.vouchers).toEqual([{ code: 'ABC123', label: 'Voucher', expiresAt: '2027-01-01T00:00:00+07:00' }]);
    const redeem = calls.find((item) => item.url.includes('/redemptions'));
    expect(redeem?.url).toContain('quantity=1');
    expect(typeof bodyOf(redeem!).externalId).toBe('string');
    expect(new Headers(redeem?.init.headers).get('Authorization')).toBe('Bearer reward-jwt');
  });

  test('maps an upstream reward rejection to a conflict', async () => {
    responder = (url) => {
      if (url.includes('/v3/smartpoin/status')) {
        return json({ status: 0, data: { result: { token: 'point-token', pointBalance: 120, tierLabel: 'Red Member' } } });
      }
      if (url.includes('/api/v3/authentication/token')) return json({ jwt: 'reward-jwt', pointBalance: 120 });
      if (url.includes('/redemptions')) return json({ code: 400, message: 'Stok hadiah habis.' });
      if (url.includes('/api/v3/rewards/67703')) {
        return json({ reward: rewardRaw(), isEligible: true, isInWaitingTime: false });
      }
      return json({}, 404);
    };
    await expect(redeemReward(env, 'session-token', 67703)).rejects.toMatchObject({
      status: 409,
      code: 'REWARD_REJECTED',
      message: 'Stok hadiah habis.',
    });
  });
});

describe('reward demo api', () => {
  const demoEnv = { DEMO_MODE: '1', SESSION_SECRET: 'demo-secret-for-tests-1234567890' };
  const base = 'http://localhost';

  function req(path: string, init: RequestInit = {}): Promise<Response> {
    const pathname = new URL(path, base).pathname;
    return handleApi(new Request(base + path, init), demoEnv, pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean));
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
    return verified.headers.get('set-cookie')?.split(';')[0] ?? '';
  }

  test('serves the summary, catalogue, detail, and redemption', async () => {
    const cookie = await login();
    const summary = await req('/api/rewards/summary', { headers: { Cookie: cookie } });
    expect(summary.status).toBe(200);
    expect(await summary.json()).toMatchObject({ points: 350, tier: 'Red Member', demo: true });

    const list = await req('/api/rewards?category=90', { headers: { Cookie: cookie } });
    const body = await list.json();
    expect(list.status).toBe(200);
    expect(body.items).toHaveLength(1);
    expect(body.items[0].name).toContain('Kuota 4GB');

    const detail = await req('/api/rewards/67703', { headers: { Cookie: cookie } });
    expect((await detail.json()).eligible).toBe(true);

    const daily = await req('/api/rewards/daily', { headers: { Cookie: cookie } });
    const dailyBody = await daily.json();
    expect(daily.status).toBe(200);
    expect(dailyBody).toMatchObject({ canClaim: true, claimedToday: false, demo: true });
    expect(dailyBody.days).toHaveLength(7);

    const dailyNoConfirm = await post('/api/rewards/daily/claim', {}, cookie);
    expect(dailyNoConfirm.status).toBe(400);

    const dailyClaim = await post('/api/rewards/daily/claim', { confirm: true }, cookie);
    const dailyClaimBody = await dailyClaim.json();
    expect(dailyClaim.status).toBe(200);
    expect(dailyClaimBody).toMatchObject({ success: true, pointsAwarded: 50, pointsRemaining: 400, demo: true });
    expect(dailyClaimBody.daily.claimedToday).toBe(true);

    const missingConfirm = await post('/api/rewards/67703/redeem', {}, cookie);
    expect(missingConfirm.status).toBe(400);

    const redeem = await post('/api/rewards/67703/redeem', { confirm: true }, cookie);
    const result = await redeem.json();
    expect(redeem.status).toBe(200);
    expect(result).toMatchObject({ success: true, pointsRemaining: 315, demo: true });
    expect(result.vouchers[0].code).toStartWith('DEMO-');
  });

  test('guards rewards behind a session and same-origin writes', async () => {
    const unauthorized = await req('/api/rewards');
    expect(unauthorized.status).toBe(401);
    const cookie = await login();
    const crossOrigin = await req('/api/rewards/67703/redeem', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: 'https://evil.example' },
      body: JSON.stringify({ confirm: true }),
    });
    expect(crossOrigin.status).toBe(403);
  });
});
