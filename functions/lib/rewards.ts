import type {
  RewardDetailView,
  RewardItemView,
  RewardRedeemView,
  RewardSummaryView,
  RewardVoucherView,
  RewardsView,
  RewardCategoryView,
} from '../../shared/types.ts';
import type { Env } from './config.ts';
import { HOSTS, lang } from './config.ts';
import { appError } from './errors.ts';
import { asRecord, fetchJson, pick, pickArray, pickNumber, pickString, type FetchResult } from './http.ts';

const DEFAULT_PAGE_SIZE = 12;
const MAX_PAGE_SIZE = 24;
const DEMO_POINTS = 350;

// sp-web sits behind a WAF that rejects the MySmartfren device headers from
// datacenter egress; it expects a browser-shaped request instead.
const WEB_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/json',
  'Accept-Language': 'id-ID,id;q=0.9',
  Origin: HOSTS.rewardWeb,
  Referer: `${HOSTS.rewardWeb}/`,
};

interface PointSession {
  jwt: string;
  points: number;
  tier: string | null;
}

interface PageQuery {
  page: number;
  pageSize: number;
  categoryId: number | null;
}

function pointsLabel(points: number): string {
  return `${points.toLocaleString('id-ID')} poin`;
}

function plainText(value: string): string {
  return value
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|ul|ol|h[1-6])>/gi, '\n')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(x?[0-9a-f]+);/gi, (_, code: string) => {
      const parsed = code.toLowerCase().startsWith('x') ? Number.parseInt(code.slice(1), 16) : Number.parseInt(code, 10);
      return Number.isFinite(parsed) ? String.fromCodePoint(parsed) : '';
    })
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function safeImage(value: unknown): string | null {
  const url = typeof value === 'string' ? value.trim() : '';
  return /^https:\/\//i.test(url) ? url : null;
}

function upstreamMessage(value: unknown, fallback: string): string {
  const root = asRecord(value);
  const first = asRecord(pickArray(root, 'errors')[0]);
  const display = first.displayMessage;
  if (typeof display === 'string' && display.trim()) return display.trim();
  if (display && typeof display === 'object') {
    const localized = pickString(display, 'id') ?? pickString(display, 'en');
    if (localized) return localized;
  }
  return (
    pickString(first, 'message') ??
    pickString(root, 'message') ??
    pickString(root, 'error', 'message') ??
    pickString(root, 'msg') ??
    fallback
  );
}

async function pointSession(env: Env, session: string): Promise<{ token: string; points: number; tier: string | null }> {
  const res = await fetchJson(`${HOSTS.engine}/v3/smartpoin/status?smartpoin-status`, env, {
    headers: { Authorization: `Bearer ${session}`, 'Accept-Language': lang(env) },
  });
  if (!res.ok) throw appError(502, 'POINT_HTTP', upstreamMessage(res.json, `HTTP ${res.status} dari SmartPoin.`));
  const status = pick(res.json, 'status');
  if (status !== undefined && status !== null && !['0', '1', '00', '200', 'success', 'ok'].includes(String(status).toLowerCase())) {
    throw appError(502, 'POINT_REJECTED', upstreamMessage(res.json, 'SmartPoin menolak permintaan.'));
  }
  const payload = asRecord(pick(res.json, 'data') ?? res.json);
  const result = asRecord(pick(payload, 'result') ?? payload);
  const token = pickString(result, 'token');
  if (!token) throw appError(502, 'POINT_TOKEN', 'Server tidak mengirim akses SmartPoin.');
  return {
    token,
    points: pickNumber(result, 'pointBalance') ?? 0,
    tier: pickString(result, 'tierLabel') ?? null,
  };
}

async function rewardToken(env: Env, pointToken: string): Promise<{ jwt: string; points: number | null; tier: string | null }> {
  const res = await fetchJson(`${HOSTS.rewardWeb}/api/v3/authentication/token`, env, {
    method: 'POST',
    device: false,
    headers: { ...WEB_HEADERS, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ token: pointToken }).toString(),
  });
  const body = asRecord(res.json);
  const jwt = pickString(body, 'jwt') ?? pickString(body, 'data', 'jwt');
  if (!res.ok || !jwt) {
    throw appError(502, 'REWARD_AUTH', upstreamMessage(res.json, 'Katalog hadiah tidak bisa dibuka.'));
  }
  const data = asRecord(pick(body, 'data') ?? body);
  return {
    jwt,
    points: pickNumber(data, 'pointBalance') ?? null,
    tier: pickString(data, 'tierLabel') ?? null,
  };
}

async function openRewardSession(env: Env, session: string): Promise<PointSession> {
  const point = await pointSession(env, session);
  const reward = await rewardToken(env, point.token);
  return {
    jwt: reward.jwt,
    points: reward.points ?? point.points,
    tier: point.tier ?? reward.tier,
  };
}

async function rewardRequest(env: Env, jwt: string, path: string, init: { method?: string; body?: unknown } = {}): Promise<FetchResult> {
  const res = await fetchJson(`${HOSTS.rewardWeb}${path}`, env, {
    method: init.method ?? 'GET',
    body: init.body,
    device: false,
    headers: { ...WEB_HEADERS, Authorization: `Bearer ${jwt}` },
  });
  if (!res.ok) throw appError(502, 'REWARD_HTTP', upstreamMessage(res.json, `HTTP ${res.status} dari katalog hadiah.`));
  return res;
}

function normalizeReward(raw: unknown): RewardItemView | null {
  const item = asRecord(raw);
  const id = pickNumber(item, 'id');
  const name = pickString(item, 'name')?.trim();
  if (!id || !name) return null;
  const points = pickNumber(item, 'price') ?? 0;
  const category = pickArray(item, 'rewardCategoryName').map((value) => String(value)).find(Boolean) ?? 'Hadiah';
  const status = pickNumber(item, 'status');
  const stock = pickNumber(item, 'stockPercentage');
  return {
    id,
    name,
    category,
    points,
    pointsLabel: pointsLabel(points),
    image: safeImage(pick(item, 'image')) ?? safeImage(pick(item, 'image2')),
    expiresAt: pickString(item, 'endAt') ?? null,
    available: (status === undefined || status === 1) && (stock === undefined || stock > 0),
  };
}

function categoryList(value: unknown): RewardCategoryView[] {
  const seen = new Set<number>();
  const out: RewardCategoryView[] = [];
  for (const raw of pickArray(value, 'rewardCategories')) {
    const item = asRecord(raw);
    const id = pickNumber(item, 'id');
    const name = pickString(item, 'name')?.trim();
    if (!id || !name || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, name });
  }
  return out;
}

async function categoriesFor(env: Env, jwt: string): Promise<RewardCategoryView[]> {
  try {
    return categoryList((await rewardRequest(env, jwt, '/api/v3/reward-categories')).json);
  } catch {
    return [];
  }
}

function pageQuery(query: PageQuery): string {
  const params = new URLSearchParams({ limit: String(query.pageSize), page: String(query.page) });
  if (query.categoryId) params.set('categoryId', String(query.categoryId));
  return params.toString();
}

function readDetail(env: Env, jwt: string, id: number, points: number): Promise<RewardDetailView> {
  return rewardRequest(env, jwt, `/api/v3/rewards/${id}`).then((res) => {
    const root = asRecord(res.json);
    const reward = asRecord(pick(root, 'reward') ?? root);
    const item = normalizeReward(reward);
    if (!item) throw appError(404, 'REWARD_NOT_FOUND', 'Hadiah tidak ditemukan.');
    const waiting = root.isInWaitingTime === true;
    const eligibleFlag = root.isEligible;
    const available = item.available;
    const enough = points >= item.points;
    let reason: string | null = null;
    if (waiting) reason = 'Kamu baru saja menukar poin. Coba lagi setelah 5 menit.';
    else if (!available) reason = 'Hadiah ini sedang tidak tersedia.';
    else if (!enough) reason = 'Poin kamu belum cukup untuk hadiah ini.';
    else if (eligibleFlag === false) reason = 'Hadiah ini belum tersedia untuk akunmu.';
    return {
      ...item,
      description: plainText(pickString(reward, 'description') ?? '').slice(0, 4000),
      terms: plainText(pickString(reward, 'tnc') ?? '').slice(0, 4000),
      instruction: plainText(pickString(reward, 'instruction') ?? '').slice(0, 2000),
      eligible: reason === null,
      reason,
      maxPerAccount: pickNumber(reward, 'maxPerAccount') ?? null,
    };
  });
}

export async function getRewardSummary(env: Env, session: string): Promise<RewardSummaryView> {
  const point = await pointSession(env, session);
  return { points: point.points, pointsLabel: pointsLabel(point.points), tier: point.tier, demo: false };
}

export async function getRewards(env: Env, session: string, query: PageQuery): Promise<RewardsView> {
  const page = query.page > 0 ? query.page : 1;
  const pageSize = Math.min(Math.max(query.pageSize || DEFAULT_PAGE_SIZE, 1), MAX_PAGE_SIZE);
  const sessionData = await openRewardSession(env, session);
  const [list, categories] = await Promise.all([
    rewardRequest(env, sessionData.jwt, `/api/v3/rewards?${pageQuery({ page, pageSize, categoryId: query.categoryId })}`),
    categoriesFor(env, sessionData.jwt),
  ]);
  const body = asRecord(list.json);
  const items = pickArray(body, 'rewards')
    .map(normalizeReward)
    .filter((item): item is RewardItemView => item !== null);
  const total = pickNumber(body, 'totalRewards') ?? items.length;
  const totalPages = Math.max(1, pickNumber(body, 'totalPage') ?? Math.ceil(total / pageSize));
  return {
    points: sessionData.points,
    pointsLabel: pointsLabel(sessionData.points),
    tier: sessionData.tier,
    categories,
    items,
    page,
    pageSize,
    total,
    totalPages,
    demo: false,
  };
}

export async function getRewardDetail(env: Env, session: string, id: number): Promise<RewardDetailView> {
  const sessionData = await openRewardSession(env, session);
  return readDetail(env, sessionData.jwt, id, sessionData.points);
}

function voucherList(value: unknown): RewardVoucherView[] {
  const root = asRecord(value);
  const rows = [
    ...pickArray(root, 'voucherDetails'),
    ...pickArray(root, 'vouchers'),
    ...pickArray(root, 'data', 'voucherDetails'),
    ...pickArray(root, 'data', 'vouchers'),
  ];
  const seen = new Set<string>();
  const out: RewardVoucherView[] = [];
  for (const raw of rows) {
    const item = asRecord(raw);
    const code =
      pickString(item, 'code') ??
      pickString(item, 'voucherCode') ??
      pickString(item, 'serialNumber') ??
      pickString(item, 'voucherNo') ??
      pickString(item, 'voucher', 'code') ??
      pickString(item, 'voucher', 'voucherCode') ??
      null;
    const label = pickString(item, 'name') ?? pickString(item, 'title') ?? pickString(item, 'tab') ?? 'Voucher';
    const expiresAt = pickString(item, 'expiredAt') ?? pickString(item, 'expiry') ?? pickString(item, 'endAt') ?? null;
    const key = `${code ?? ''}|${label}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ code, label, expiresAt });
  }
  return out;
}

export async function redeemReward(env: Env, session: string, id: number): Promise<RewardRedeemView> {
  const sessionData = await openRewardSession(env, session);
  const detail = await readDetail(env, sessionData.jwt, id, sessionData.points);
  if (!detail.eligible) throw appError(409, 'REWARD_NOT_ELIGIBLE', detail.reason ?? 'Hadiah ini belum bisa ditukar.');
  const now = Date.now();
  const res = await fetchJson(`${HOSTS.rewardWeb}/api/v3/rewards/${id}/redemptions?quantity=1`, env, {
    method: 'POST',
    device: false,
    headers: { ...WEB_HEADERS, Authorization: `Bearer ${sessionData.jwt}` },
    body: { externalId: String(now), externalDate: new Date(now).toISOString() },
  });
  const body = asRecord(res.json);
  const code = pick(body, 'code');
  if (!res.ok || (code !== undefined && String(code) !== '200')) {
    throw appError(409, 'REWARD_REJECTED', upstreamMessage(body, 'Penukaran poin gagal. Coba lagi.'));
  }
  let remaining: number | null = null;
  try {
    remaining = (await pointSession(env, session)).points;
  } catch {
    remaining = Math.max(0, sessionData.points - detail.points);
  }
  return {
    success: true,
    message: upstreamMessage(body, 'Poin berhasil ditukar.'),
    pointsRemaining: remaining,
    pointsRemainingLabel: remaining === null ? null : pointsLabel(remaining),
    vouchers: voucherList(body),
    demo: false,
  };
}

const DEMO_REWARDS: RewardDetailView[] = [
  {
    id: 67703,
    name: 'Kuota 4GB Spesial Pelanggan Baru',
    category: 'Pelanggan Baru',
    points: 35,
    pointsLabel: pointsLabel(35),
    image: 'https://loyalty.smartfren.com/images/5c8d1ecc58effb6e1b17ebac05eab631.jpeg',
    expiresAt: '2026-12-31T00:00:00+07:00',
    available: true,
    description: 'Kuota 4GB (2GB YouTube & 2GB TikTok) berlaku selama 30 hari.',
    terms: 'Bonus gratis kuota 2GB TikTok + 2GB YouTube berlaku 30 hari sejak klaim.',
    instruction: 'Kuota ditambahkan otomatis setelah penukaran berhasil.',
    eligible: true,
    reason: null,
    maxPerAccount: 1,
  },
  {
    id: 67701,
    name: 'GRATIS Google Drive 400GB & Gemini AI PLUS',
    category: 'Paket',
    points: 88,
    pointsLabel: pointsLabel(88),
    image: 'https://loyalty.smartfren.com/images/99f1ab3297c46b8a736c9ca80f0c769d.jpeg',
    expiresAt: '2026-12-31T00:00:00+07:00',
    available: true,
    description: 'Langganan Google Drive 400GB dan Gemini AI Plus untuk pelanggan SmartFren.',
    terms: 'Hadiah demo. Ketentuan asli mengikuti halaman SmartPoin.',
    instruction: 'Ikuti petunjuk aktivasi yang dikirim setelah penukaran.',
    eligible: true,
    reason: null,
    maxPerAccount: 1,
  },
  {
    id: 67707,
    name: 'Diskon Max Rp1juta di Hotel Cove',
    category: 'Zona Diskon',
    points: 100,
    pointsLabel: pointsLabel(100),
    image: 'https://loyalty.smartfren.com/images/42a7f5ebdc2188e05c047f8bea642484.jpg',
    expiresAt: '2027-10-31T00:00:00+07:00',
    available: true,
    description: 'Diskon eksklusif 20% hingga Rp1 juta untuk menginap di properti Cove.',
    terms: 'Hadiah demo. Ketentuan asli mengikuti halaman SmartPoin.',
    instruction: 'Gunakan kode voucher saat memesan kamar.',
    eligible: true,
    reason: null,
    maxPerAccount: 1,
  },
  {
    id: 67641,
    name: 'Jungleland Theme Park - Promo Spesial High Season',
    category: 'Infotainment',
    points: 100,
    pointsLabel: pointsLabel(100),
    image: 'https://loyalty.smartfren.com/images/482687f8b9fd24f9ec6d20c0314ab745.jpg',
    expiresAt: '2027-05-31T23:59:59+07:00',
    available: true,
    description: 'Tiket promosi Jungleland Theme Park untuk musim ramai.',
    terms: 'Hadiah demo. Ketentuan asli mengikuti halaman SmartPoin.',
    instruction: 'Tukarkan kode di loket Jungleland.',
    eligible: true,
    reason: null,
    maxPerAccount: 2,
  },
  {
    id: 67642,
    name: 'Jungleland Theme Park - Promo Spesial Regular Weekdays',
    category: 'Infotainment',
    points: 100,
    pointsLabel: pointsLabel(100),
    image: 'https://loyalty.smartfren.com/images/c1e97edab7caae8b1cc728013ede3ee2.jpg',
    expiresAt: '2027-05-31T23:59:59+07:00',
    available: true,
    description: 'Tiket promosi Jungleland Theme Park untuk hari kerja.',
    terms: 'Hadiah demo. Ketentuan asli mengikuti halaman SmartPoin.',
    instruction: 'Tukarkan kode di loket Jungleland.',
    eligible: true,
    reason: null,
    maxPerAccount: 2,
  },
];

const DEMO_CATEGORIES: RewardCategoryView[] = [
  { id: 7, name: 'Paket' },
  { id: 68, name: 'Zona Diskon' },
  { id: 90, name: 'Pelanggan Baru' },
  { id: 71, name: 'Infotainment' },
];

function demoCategoryId(name: string): number {
  return DEMO_CATEGORIES.find((category) => category.name === name)?.id ?? 0;
}

export function demoRewardSummary(): RewardSummaryView {
  return { points: DEMO_POINTS, pointsLabel: pointsLabel(DEMO_POINTS), tier: 'Red Member', demo: true };
}

export function demoRewards(query: PageQuery): RewardsView {
  const filtered = query.categoryId
    ? DEMO_REWARDS.filter((item) => demoCategoryId(item.category) === query.categoryId)
    : DEMO_REWARDS;
  const pageSize = Math.min(Math.max(query.pageSize || DEFAULT_PAGE_SIZE, 1), MAX_PAGE_SIZE);
  const page = Math.max(1, query.page);
  const start = (page - 1) * pageSize;
  const items = filtered.slice(start, start + pageSize);
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  return {
    ...demoRewardSummary(),
    categories: DEMO_CATEGORIES,
    items,
    page,
    pageSize,
    total: filtered.length,
    totalPages,
  };
}

export function demoRewardDetail(id: number): RewardDetailView {
  const found = DEMO_REWARDS.find((item) => item.id === id);
  if (!found) throw appError(404, 'REWARD_NOT_FOUND', 'Hadiah demo tidak ditemukan.');
  return {
    ...found,
    description: found.description,
    terms: found.terms,
    instruction: found.instruction,
    maxPerAccount: found.maxPerAccount,
  };
}

export function demoRedeem(id: number): RewardRedeemView {
  const found = demoRewardDetail(id);
  if (DEMO_POINTS < found.points) throw appError(409, 'REWARD_NOT_ELIGIBLE', 'Poin demo belum cukup.');
  const remaining = DEMO_POINTS - found.points;
  return {
    success: true,
    message: 'Hadiah demo berhasil ditukar. Tidak ada poin nyata yang berkurang.',
    pointsRemaining: remaining,
    pointsRemainingLabel: pointsLabel(remaining),
    vouchers: [
      {
        code: `DEMO-${found.id}-${Date.now().toString(36).toUpperCase()}`,
        label: found.name,
        expiresAt: found.expiresAt,
      },
    ],
    demo: true,
  };
}
