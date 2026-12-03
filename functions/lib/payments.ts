import type { PaymentMethodView, PaymentStatus, QrisOrderView, PulsaResultView } from '../../shared/types.ts';
import type { PackageView } from '../../shared/types.ts';
import type { Env } from './config.ts';
import { HOSTS, lang } from './config.ts';
import { appError } from './errors.ts';
import { asRecord, fetchJson, pick, pickArray, pickNumber, pickString, upstreamMessage } from './http.ts';

const STORE = 'MYSF';

function formatRp(value: number): string {
  return `Rp ${value.toLocaleString('id-ID')}`;
}

async function paggrFetch(
  env: Env,
  session: string,
  path: string,
  init: { method?: string; body?: unknown; timeoutMs?: number } = {},
): Promise<unknown> {
  const res = await fetchJson(`${HOSTS.paggr}${path}`, env, {
    method: init.method ?? 'GET',
    body: init.body,
    headers: { Authorization: `Session ${session}` },
    timeoutMs: init.timeoutMs ?? 80_000,
  });
  if (!res.ok) {
    throw appError(502, 'PAYMENT_HTTP', upstreamMessage(res.json, `Pembayaran gagal (HTTP ${res.status}).`), {
      status: res.status,
      raw: res.json ?? res.text,
    });
  }
  return res.json;
}

export async function qrisMethod(env: Env, session: string, pkg: PackageView): Promise<PaymentMethodView> {
  const query = new URLSearchParams({
    goods: pkg.code,
    store: STORE,
    price: String(pkg.price),
    staging: '0',
    all: 'true',
  });
  let body: unknown;
  try {
    body = await paggrFetch(env, session, `/v3/options?${query.toString()}`);
  } catch (err) {
    return {
      id: 'qris',
      label: 'QRIS',
      description: 'Bayar dengan aplikasi bank atau e-wallet apa pun.',
      enabled: false,
      reason: err instanceof Error ? err.message : 'QRIS tidak tersedia.',
      balance: null,
      minPrice: null,
      maxPrice: null,
    };
  }
  const options = pickArray(pick(body, 'data') ?? body, 'options');
  for (const raw of options) {
    const option = asRecord(raw);
    if ((pickString(option, 'method') ?? '').toUpperCase() !== 'QRIS') continue;
    const status = String(pick(option, 'methodStatus') ?? '1');
    const eligible = option.isEligible !== false;
    const min = pickNumber(option, 'minPrice');
    const max = pickNumber(option, 'maxPrice');
    const inRange = (min === undefined || pkg.price >= min) && (max === undefined || pkg.price <= max);
    const enabled = eligible && status !== '0' && inRange;
    const reason = !eligible
      ? pickString(option, 'infoMessage') || 'QRIS tidak tersedia untuk transaksi ini.'
      : !inRange
        ? 'Harga paket di luar rentang QRIS.'
        : status === '0'
          ? 'QRIS sedang tidak aktif.'
          : null;
    return {
      id: 'qris',
      label: 'QRIS',
      description: pickString(option, 'infoMessage') || 'Bayar dengan aplikasi bank atau e-wallet apa pun.',
      enabled,
      reason,
      balance: null,
      minPrice: min ?? null,
      maxPrice: max ?? null,
    };
  }
  return {
    id: 'qris',
    label: 'QRIS',
    description: 'Bayar dengan aplikasi bank atau e-wallet apa pun.',
    enabled: false,
    reason: 'QRIS tidak tersedia untuk paket ini.',
    balance: null,
    minPrice: null,
    maxPrice: null,
  };
}

async function referenceFor(mdn: string): Promise<string> {
  const random = crypto.getRandomValues(new Uint8Array(8));
  const bytes = new TextEncoder().encode(`${mdn}:${Date.now()}:${random.join('-')}`);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

function imageFromPayment(payment: Record<string, unknown>): { image: string | null; redirect: string | null } {
  const redirectUrl = pickString(payment, 'redirectUrl') ?? pickString(payment, 'paymentUrl') ?? null;
  const qrCode = pickString(payment, 'qrCode');
  const mime = pickString(payment, 'mimeContent');
  if (mime) {
    if (/^(data:|https?:\/\/)/i.test(mime)) return { image: mime, redirect: redirectUrl };
    if (/^<svg/i.test(mime)) return { image: `data:image/svg+xml;base64,${btoa(mime)}`, redirect: redirectUrl };
    return { image: `data:image/png;base64,${mime}`, redirect: redirectUrl };
  }
  if (qrCode) {
    if (/^(data:|https?:\/\/)/i.test(qrCode)) return { image: qrCode, redirect: redirectUrl };
    return { image: null, redirect: redirectUrl };
  }
  if (redirectUrl) return { image: redirectUrl, redirect: redirectUrl };
  return { image: null, redirect: null };
}

function expiryFrom(payment: Record<string, unknown>): string | null {
  const expiresAt = pickString(payment, 'expiresAt');
  if (expiresAt) return expiresAt;
  const timer = pickNumber(payment, 'timer');
  if (timer === undefined) return null;
  return new Date(Date.now() + timer * 1000).toISOString();
}

export async function createQrisOrder(
  env: Env,
  session: string,
  pkg: PackageView,
  mdn: string,
  locationName: string,
): Promise<QrisOrderView> {
  const reference = await referenceFor(mdn);
  const checkoutParams = {
    title: `Beli ${pkg.name}`,
    store: STORE,
    reference,
    goods: [
      {
        code: pkg.code,
        price: { currency: 'IDR', value: pkg.price },
        qty: 1,
        extendData: JSON.stringify({ locationName, productType: pkg.productType }),
      },
    ],
    totalPrice: pkg.price,
    payments: [
      {
        method: 'QRIS',
        account: mdn,
        accountName: '',
        accountEmail: '',
        amount: pkg.price,
      },
    ],
    CustomerToken: 'FCM',
    personal: { email: '', fullName: '' },
    guidePackage: '',
    fees: { serviceFee: 0 },
    analytics: { cuid: '', afid: '', appid: '' },
  };
  const body = await paggrFetch(env, session, '/order', {
    method: 'POST',
    body: checkoutParams,
    timeoutMs: 80_000,
  });
  const payload = asRecord(pick(body, 'data') ?? body);
  const payments = pickArray(payload, 'payments');
  const payment = asRecord(payments[0]);
  if (Object.keys(payment).length === 0) {
    throw appError(502, 'QRIS_SHAPE', upstreamMessage(body, 'QRIS tidak mengembalikan data pembayaran.'), { raw: body });
  }
  const { image, redirect } = imageFromPayment(payment);
  return {
    reference: pickString(payload, 'reference') ?? pickString(body, 'reference') ?? reference,
    status: 'pending',
    method: 'QRIS',
    total: pickNumber(payload, 'totalPrice') ?? pkg.price,
    totalLabel: formatRp(pickNumber(payload, 'totalPrice') ?? pkg.price),
    qrImage: image,
    redirectUrl: redirect,
    expiresAt: expiryFrom(payment),
    demo: false,
    message: pickString(payment, 'message') ?? pickString(body, 'message') ?? null,
    raw: body,
  };
}

function classifyPayment(payload: unknown): PaymentStatus {
  const data = asRecord(pick(payload, 'data') ?? payload);
  const result = asRecord(pick(data, 'result'));
  const order = asRecord(pick(data, 'order'));
  const payment = asRecord(pickArray(data, 'payments')[0]);
  const resultCode = pickNumber(result, 'code');
  if (resultCode === 0) return 'paid';
  if (resultCode !== undefined && [72, 93, 408].includes(resultCode)) return 'failed';
  const tokens = [
    pickString(result, 'status'),
    pickString(order, 'status'),
    pickString(payment, 'status'),
    pickString(data, 'status'),
  ]
    .filter((value): value is string => Boolean(value))
    .map((value) => value.toLowerCase());
  if (tokens.some((value) => /paid|success|sukses|settled|completed|fulfilled/.test(value))) return 'paid';
  if (tokens.some((value) => /fail|gagal|expired|kadaluarsa|cancel|batal/.test(value))) return 'failed';
  if (tokens.some((value) => /pending|new|wait|proses/.test(value))) return 'pending';
  const expiresAt = pickString(payment, 'expiresAt') ?? pickString(order, 'expiresAt');
  if (expiresAt && Date.parse(expiresAt) < Date.now()) return 'expired';
  return 'pending';
}

export async function getPaymentStatusDetail(
  env: Env,
  session: string,
  reference: string,
): Promise<{ status: PaymentStatus; raw: unknown }> {
  const body = await paggrFetch(env, session, '/v2/status', {
    method: 'POST',
    body: { reference, store: STORE },
  });
  return { status: classifyPayment(body), raw: body };
}

export async function getPaymentStatus(env: Env, session: string, reference: string): Promise<PaymentStatus> {
  return (await getPaymentStatusDetail(env, session, reference)).status;
}

export async function buyWithBalance(
  env: Env,
  session: string,
  pkg: PackageView,
  locationName: string,
): Promise<PulsaResultView> {
  const reference = await referenceFor('pulsa');
  const res = await fetchJson(`${HOSTS.legacyRpc}?buyPackageByBalance`, env, {
    method: 'POST',
    headers: { Authorization: `Session ${session}` },
    body: {
      id: Date.now().toString(),
      jsonrpc: '2.0',
      method: 'buyPackageByBalance',
      params: [session, '', lang(env), '', pkg.code, pkg.price, locationName],
    },
    timeoutMs: 20_000,
  });
  if (!res.ok || res.json === null) {
    throw appError(502, 'PULSA_HTTP', `Pembelian gagal (HTTP ${res.status}).`, {
      status: res.status,
      raw: res.json ?? res.text,
    });
  }
  let result = pick(res.json, 'result') ?? res.json;
  if (typeof result === 'string') {
    try {
      result = JSON.parse(result);
    } catch {
      result = { status: '0', msg: result };
    }
  }
  const status = String(pick(result, 'status') ?? '');
  const message =
    pickString(result, 'msg') ?? pickString(result, 'message') ?? upstreamMessage(result, 'Pembelian tidak berhasil.');
  return {
    status: status === '1' || status === '00' ? 'success' : 'failed',
    reference,
    message,
    remainingBalance: null,
    demo: false,
    raw: res.json,
  };
}
