import type {
  AccountView,
  ActivePlanBenefitView,
  ActivePlanPackageView,
  ActivePlanView,
  BenefitView,
  CatalogView,
  HistoryItem,
  HistoryView,
  PackageView,
} from '../../shared/types.ts';
import type { Env } from './config.ts';
import { DEVICE, HOSTS, lang } from './config.ts';
import { appError } from './errors.ts';
import { asRecord, fetchJson, pick, pickArray, pickNumber, pickString, upstreamMessage } from './http.ts';

const catalogCache = new Map<string, { at: number; value: CatalogView }>();

function formatRp(value: number): string {
  return `Rp ${value.toLocaleString('id-ID')}`;
}

function text(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return '';
}

function stripHtml(value: string): string {
  return value
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function quotaAmount(amount: string, unit: string): string {
  const raw = amount.trim();
  const value = Number(raw.replace(',', '.'));
  if (!raw || !Number.isFinite(value)) return raw;
  const normalizedUnit = unit.trim().toUpperCase();
  if (normalizedUnit === 'KB') {
    if (value >= 1_000_000) return `${(value / 1_000_000).toLocaleString('id-ID', { maximumFractionDigits: 1 })} GB`;
    if (value >= 1000) return `${(value / 1000).toLocaleString('id-ID', { maximumFractionDigits: 1 })} MB`;
    return `${value.toLocaleString('id-ID')} KB`;
  }
  if (normalizedUnit === 'DETIK') {
    if (value >= 60) return `${(value / 60).toLocaleString('id-ID', { maximumFractionDigits: 1 })} Menit`;
    return `${value.toLocaleString('id-ID')} Detik`;
  }
  return [value.toLocaleString('id-ID'), unit].filter(Boolean).join(' ');
}

const UNIT_LABELS = /^(kb|mb|gb|tb|detik)$/i;

function benefitUnit(row: Record<string, unknown>): string {
  const desc = (pickString(row, 'desc') ?? pickString(row, 'unit') ?? '').trim();
  if (UNIT_LABELS.test(desc)) return desc;
  const resource = pickString(row, 'acctResName') ?? '';
  const match = /\((kb|mb|gb|tb)\)/i.exec(resource);
  return match ? (match[1] ?? '').toUpperCase() : desc;
}

function benefitValue(product: Record<string, unknown>, matcher: RegExp): string {
  for (const raw of pickArray(product, 'benefits')) {
    const benefit = asRecord(raw);
    if (matcher.test(text(benefit.benefitName))) return text(benefit.benefitValue);
  }
  return '';
}

function benefitsOf(product: Record<string, unknown>): BenefitView[] {
  const out: BenefitView[] = [];
  const seen = new Set<string>();
  for (const raw of pickArray(product, 'benefits')) {
    const item = asRecord(raw);
    const label = text(item.benefitName).trim();
    const value = text(item.benefitValue).trim();
    if (!label || !value || seen.has(`${label}:${value}`)) continue;
    seen.add(`${label}:${value}`);
    out.push({ label, value });
    if (out.length >= 6) break;
  }
  return out;
}

export function normalizePackage(
  raw: unknown,
  category: string,
  subcategory: string,
): PackageView | null {
  const product = asRecord(raw);
  const code = pickString(product, 'PackID') ?? pickString(product, 'packID') ?? pickString(product, 'code');
  if (!code) return null;
  const price = pickNumber(product, 'price') ?? pickNumber(product, 'promoPrice') ?? pickNumber(product, 'basePrice') ?? 0;
  if (price <= 0) return null;
  const name = pickString(product, 'PackName') ?? pickString(product, 'PackName1') ?? code;
  const validity =
    pickString(product, 'filterValidity') ||
    benefitValue(product, /masa\s*berlaku|validity/i) ||
    pickString(product, 'labelTerm') ||
    '';
  const quota =
    pickString(product, 'totalBenefit') ||
    benefitValue(product, /internet|kuota|quota|data/i) ||
    '';
  const description = stripHtml(pickString(product, 'desc') ?? pickString(product, 'descHtml') ?? '');
  const tnc = pickArray(product, 'tnc')[0];
  return {
    code,
    name,
    category: category || 'Paket',
    subcategory,
    price,
    priceLabel: formatRp(price),
    validity,
    quota,
    description: description.slice(0, 600),
    benefits: benefitsOf(product),
    recurring: product.isRecurringPaggr === true || product.isRecurringPaggr === 'true',
    productType: pickString(product, 'productType') ?? 'PACKAGE',
    tncUrl: pickString(product, 'tncPackage') || pickString(tnc, 'url') || null,
  };
}

function mergePackage(map: Map<string, PackageView>, item: PackageView | null): void {
  if (!item) return;
  const existing = map.get(item.code);
  if (!existing) {
    map.set(item.code, item);
    return;
  }
  if (!existing.validity && item.validity) existing.validity = item.validity;
  if (!existing.quota && item.quota) existing.quota = item.quota;
  if (!existing.description && item.description) existing.description = item.description;
  if (existing.benefits.length === 0 && item.benefits.length > 0) existing.benefits = item.benefits;
}

function rpcParams(session: string, env: Env, layout: 'A12' | 'A13' = 'A12'): unknown[] {
  const params = [
    session,
    DEVICE.deviceOS,
    DEVICE.manufacturer,
    DEVICE.model,
    DEVICE.osVersion,
    DEVICE.appName,
    DEVICE.appVersion,
    DEVICE.smsid,
    DEVICE.width,
    lang(env),
    DEVICE.smsNotif,
    DEVICE.display,
  ];
  if (layout === 'A13') params.splice(1, 0, session);
  return params;
}

async function rpc(
  env: Env,
  session: string,
  base: string,
  path: string,
  method: string,
  extra: Record<string, unknown> = {},
): Promise<unknown> {
  const url = `${base}${path ? `/${path}` : ''}?${method}`;
  const res = await fetchJson(url, env, {
    method: 'POST',
    body: { id: 0, jsonrpc: '2.0', method, params: rpcParams(session, env), ...extra },
  });
  if (!res.ok) throw appError(502, 'UPSTREAM_HTTP', upstreamMessage(res.json, `HTTP ${res.status} dari SmartFren.`));
  const result = pick(res.json, 'result') ?? res.json;
  const status = pick(result, 'status');
  if (status !== undefined && status !== null && !['0', '1', '00', '200'].includes(String(status))) {
    throw appError(400, 'UPSTREAM_REJECTED', upstreamMessage(result, 'Permintaan ditolak server.'));
  }
  return pick(result, 'data') ?? result;
}

export async function getSubInfo(env: Env, session: string): Promise<Record<string, unknown>> {
  const data = await rpc(env, session, HOSTS.info, 'get-sub-info-detail', 'getSubInfoDetailRev', { lang: lang(env) });
  return asRecord(pick(data, 'resultCustinfo') ?? data);
}

export async function getStatus(env: Env, session: string): Promise<string | null> {
  try {
    const data = await rpc(env, session, HOSTS.info, 'get-status-subscriber', 'getStatusSubscriber');
    return pickString(data, 'status') ?? null;
  } catch {
    return null;
  }
}

export async function getAccount(env: Env, session: string, mdn: string): Promise<AccountView> {
  const [info, status] = await Promise.all([getSubInfo(env, session), getStatus(env, session)]);
  const mobile = pickString(info, 'mobileNo') ?? mdn;
  const statusRaw = text(info.status) || status || '';
  const statusLabel = statusRaw.split('|')[1]?.split('\n')[0]?.trim() || statusRaw || 'Tidak diketahui';
  const balance = pickNumber(info, 'remBal') ?? pickNumber(info, 'balance') ?? 0;
  const field = pickNumber(info, 'remBal') !== undefined ? 'remBal' : 'balance';
  return {
    mdn: mobile,
    status: statusRaw,
    statusLabel,
    activeSince: pickString(info, 'actDate') ?? null,
    validUntil: pickString(info, 'expDate') ?? null,
    offerName: pickString(info, 'offerName') ?? null,
    balance,
    balanceLabel: formatRp(balance),
    balanceField: field,
    canPurchaseWithBalance: balance > 0,
    locationName: pickString(info, 'LocationName') ?? pickString(info, 'locationName') ?? null,
    isDemo: false,
  };
}

export async function getActivePlan(env: Env, session: string): Promise<ActivePlanView> {
  const res = await fetchJson(`${HOSTS.info}/get-active-plan-info?getActivePlanInfo`, env, {
    method: 'POST',
    body: {
      id: 0,
      jsonrpc: '2.0',
      method: 'getActivePlanInfo',
      params: rpcParams(session, env, 'A13'),
    },
  });
  if (!res.ok) throw appError(502, 'UPSTREAM_HTTP', upstreamMessage(res.json, `HTTP ${res.status} dari SmartFren.`));
  const result = pick(res.json, 'result') ?? res.json;
  const status = pick(result, 'status');
  if (status !== undefined && status !== null && !['0', '1', '00', '200'].includes(String(status))) {
    return { packages: [], benefits: [], demo: false };
  }
  const data = asRecord(pick(result, 'data') ?? result);
  const benefitsRoot = asRecord(pick(data, 'benefits') ?? data);
  const packageRows = pickArray(benefitsRoot, 'resultPackages').length
    ? pickArray(benefitsRoot, 'resultPackages')
    : pickArray(data, 'resultPackages');
  const packages = packageRows
    .map((raw): ActivePlanPackageView | null => {
      const row = asRecord(raw);
      const name = pickString(row, 'packName') ?? pickString(row, 'name') ?? '';
      if (!name) return null;
      return {
        code: pickString(row, 'packID') ?? pickString(row, 'partCode') ?? '',
        name,
        expires: pickString(row, 'packExpDate') ?? null,
        expiresLabel: pickString(row, 'expDateLabel') ?? null,
      };
    })
    .filter((row): row is ActivePlanPackageView => row !== null);
  const benefitRows = [
    ...pickArray(benefitsRoot, 'resultMainBenefit'),
    ...pickArray(benefitsRoot, 'resultOtherBenefit'),
  ];
  const source = benefitRows.length ? benefitRows : pickArray(data, 'resultRemainingMyActivePlan');
  const seen = new Set<string>();
  const benefits: ActivePlanBenefitView[] = [];
  for (const raw of source) {
    const row = asRecord(raw);
    const label =
      pickString(row, 'benName') ?? pickString(row, 'benLabel') ?? pickString(row, 'acctResName') ?? pickString(row, 'label') ?? '';
    const amountRaw = pickString(row, 'benAmount') ?? pickString(row, 'amount') ?? '';
    const unit = benefitUnit(row);
    if (!label && !amountRaw) continue;
    const amount = amountRaw ? quotaAmount(amountRaw, unit) : '';
    const expires = pickString(row, 'benRemExpDate') ?? pickString(row, 'benExpDate') ?? null;
    const key = `${label}|${amount}|${expires ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    benefits.push({ label, amount, expires, type: pickString(row, 'benType') ?? pickString(row, 'type') ?? '' });
  }
  return { packages, benefits, demo: false };
}

export async function getCatalog(env: Env, session: string, mdn: string): Promise<CatalogView> {
  const cached = catalogCache.get(mdn);
  if (cached && Date.now() - cached.at < 120_000) return cached.value;
  const data = await rpc(env, session, HOSTS.info, 'get-avail-package-rev', 'getAvailPackageRev');
  const map = new Map<string, PackageView>();
  const categories: string[] = [];
  for (const rawCategory of pickArray(data, 'category')) {
    const category = asRecord(rawCategory);
    const categoryName = text(category.name);
    if (categoryName && !categories.includes(categoryName)) categories.push(categoryName);
    for (const rawSub of pickArray(category, 'subCategory')) {
      const sub = asRecord(rawSub);
      const subName = text(sub.name);
      for (const rawProduct of pickArray(sub, 'products')) {
        mergePackage(map, normalizePackage(rawProduct, categoryName, subName));
      }
    }
  }
  const packages = [...map.values()].sort((a, b) => a.price - b.price || a.name.localeCompare(b.name, 'id'));
  if (packages.length === 0) throw appError(502, 'CATALOG_EMPTY', 'Katalog paket kosong atau tidak terbaca.');
  const value: CatalogView = { packages, categories, generatedAt: new Date().toISOString() };
  catalogCache.set(mdn, { at: Date.now(), value });
  return value;
}

export async function getPackageDetail(env: Env, session: string, code: string): Promise<PackageView> {
  const res = await fetchJson(`${HOSTS.legacyRpc}?getPackageDetail`, env, {
    method: 'POST',
    body: { id: 1, jsonrpc: '2.0', method: 'getPackageDetail', params: rpcParams(session, env), packId: code },
  });
  const result = pick(res.json, 'result') ?? res.json;
  const status = pick(result, 'status');
  if (!res.ok || (status !== undefined && status !== null && !['0', '1', '00', '200'].includes(String(status)))) {
    throw appError(404, 'PACKAGE_NOT_FOUND', upstreamMessage(result, 'Paket tidak ditemukan untuk nomor ini.'));
  }
  const data = pick(result, 'data') ?? result;
  const normalized = normalizePackage(data, 'Paket', '');
  if (!normalized) throw appError(404, 'PACKAGE_NOT_FOUND', 'Detail paket tidak lengkap.');
  return normalized;
}

export async function findPackage(env: Env, session: string, mdn: string, code: string): Promise<PackageView> {
  try {
    return await getPackageDetail(env, session, code);
  } catch {
    const catalog = await getCatalog(env, session, mdn);
    const found = catalog.packages.find((item) => item.code === code);
    if (!found) throw appError(404, 'PACKAGE_NOT_FOUND', 'Paket tidak ditemukan untuk nomor ini.');
    return found;
  }
}

const HISTORY_STATUS_FIELDS = [
  'status',
  'transactionStatus',
  'trxStatus',
  'paymentStatus',
  'orderStatus',
  'state',
  'statusDesc',
  'transactionStatusDesc',
  'statusMessage',
  'resultMessage',
];

function historyStatus(item: Record<string, unknown>): HistoryItem['status'] {
  const raw = HISTORY_STATUS_FIELDS.map((field) => pickString(item, field) ?? '').filter(Boolean).join(' ').toLowerCase();
  if (/fail|gagal|batal|cancel|expire|kadaluarsa|tolak|reject|error|denied|tidak berhasil/.test(raw)) return 'failed';
  if (/pending|proses|process|wait|menunggu|unpaid|belum|initiat|created/.test(raw)) return 'pending';
  if (/success|sukses|berhasil|paid|lunas|settle|complete|selesai|fulfil|done/.test(raw)) return 'success';
  return 'unknown';
}

function historyItem(raw: unknown): HistoryItem | null {
  const item = asRecord(raw);
  const title =
    pickString(item, 'title') ??
    pickString(item, 'productName') ??
    pickString(item, 'packName') ??
    pickString(item, 'transactionType') ??
    'Transaksi';
  const price = pickNumber(item, 'amount') ?? pickNumber(item, 'price') ?? null;
  const status = historyStatus(item);
  const date = pickString(item, 'date') ?? pickString(item, 'transactionDate') ?? pickString(item, 'createdAt') ?? null;
  const validity = pickString(item, 'filterValidity') ?? '';
  const quota = pickString(item, 'totalBenefit') ?? '';
  const subtitle =
    pickString(item, 'subtitle') ??
    ([validity, quota].filter(Boolean).join(' · ') || pickString(item, 'description') || 'Pembelian paket');
  return {
    id: pickString(item, 'id') ?? pickString(item, 'transactionId') ?? `${title}-${date ?? ''}-${price ?? ''}`,
    title,
    subtitle,
    date,
    amount: price,
    amountLabel: price === null ? '' : formatRp(price),
    status,
    type: pickString(item, 'transactionType') ?? pickString(item, 'type') ?? '',
  };
}

export async function getHistory(env: Env, session: string): Promise<HistoryView> {
  const res = await fetchJson(`${HOSTS.legacyRpc}?getTransactionHistoryRev`, env, {
    method: 'POST',
    body: {
      id: 1,
      jsonrpc: '2.0',
      method: 'getTransactionHistoryRev',
      params: rpcParams(session, env),
      requestType: 'history',
    },
  });
  if (!res.ok) throw appError(502, 'UPSTREAM_HTTP', upstreamMessage(res.json, 'Riwayat tidak bisa dimuat.'));
  const result = pick(res.json, 'result') ?? res.json;
  const data = pick(result, 'data') ?? result;
  const list = Array.isArray(data)
    ? data
    : pickArray(data, 'transactionHistory').length
      ? pickArray(data, 'transactionHistory')
      : pickArray(data, 'data');
  const items = list.map(historyItem).filter((item): item is HistoryItem => item !== null);
  return { items: items.slice(0, 50), demo: false };
}

