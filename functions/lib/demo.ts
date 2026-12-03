import type {
  AccountView,
  ActivePlanView,
  CatalogView,
  HistoryView,
  PackageView,
  PaymentStatus,
  PulsaResultView,
  QrisOrderView,
  QuoteView,
  SkuView,
} from '../../shared/types.ts';
import { appError } from './errors.ts';

export const DEMO_OTP = '123456';
export const DEMO_BALANCE = 50_000;

const DEMO_PACKAGES: CatalogView['packages'] = [
  {
    code: 'SFY1GB',
    name: 'Kuota Youtube 1 GB',
    category: 'Add On',
    subcategory: 'Hiburan',
    price: 3_500,
    priceLabel: 'Rp 3.500',
    validity: '3 Hari',
    quota: '1 GB',
    description: 'Kuota khusus YouTube selama 3 hari.',
    benefits: [
      { label: 'Masa Berlaku', value: '3 Hari' },
      { label: 'Kuota YouTube', value: '1 GB' },
    ],
    recurring: false,
    productType: 'PACKAGE',
    tncUrl: null,
  },
  {
    code: 'SFT1GB',
    name: 'Kuota TikTok 1 GB',
    category: 'Add On',
    subcategory: 'Hiburan',
    price: 3_500,
    priceLabel: 'Rp 3.500',
    validity: '3 Hari',
    quota: '1 GB',
    description: 'Kuota khusus TikTok selama 3 hari.',
    benefits: [
      { label: 'Masa Berlaku', value: '3 Hari' },
      { label: 'Kuota TikTok', value: '1 GB' },
    ],
    recurring: false,
    productType: 'PACKAGE',
    tncUrl: null,
  },
  {
    code: 'NS7GB7D',
    name: 'Kuota Nonstop 7 GB',
    category: 'Internet',
    subcategory: 'Nonstop',
    price: 15_000,
    priceLabel: 'Rp 15.000',
    validity: '7 Hari',
    quota: '7 GB',
    description: 'Kuota utama 7 GB untuk semua jaringan selama 7 hari.',
    benefits: [
      { label: 'Masa Berlaku', value: '7 Hari' },
      { label: 'Kuota Utama', value: '7 GB' },
      { label: 'Jaringan', value: '4G/5G' },
    ],
    recurring: false,
    productType: 'PACKAGE',
    tncUrl: null,
  },
  {
    code: 'NS10GB7D',
    name: 'Kuota Nonstop 10 GB',
    category: 'Internet',
    subcategory: 'Nonstop',
    price: 20_000,
    priceLabel: 'Rp 20.000',
    validity: '7 Hari',
    quota: '10 GB',
    description: 'Kuota utama 10 GB untuk semua jaringan selama 7 hari.',
    benefits: [
      { label: 'Masa Berlaku', value: '7 Hari' },
      { label: 'Kuota Utama', value: '10 GB' },
      { label: 'Jaringan', value: '4G/5G' },
    ],
    recurring: false,
    productType: 'PACKAGE',
    tncUrl: null,
  },
  {
    code: 'UNL40K28D5G_CLM',
    name: 'Unlimited 5G · 28 Hari',
    category: 'Internet',
    subcategory: 'Unlimited',
    price: 40_000,
    priceLabel: 'Rp 40.000',
    validity: '28 Hari',
    quota: 'Sepuasnya',
    description: 'Unlimited 5G tanpa batasan kuota, plus bonus kuota 4G 2 GB per hari.',
    benefits: [
      { label: 'Masa Berlaku', value: '28 Hari' },
      { label: 'Internet 5G', value: 'Sepuasnya' },
      { label: 'Bonus Kuota 4G', value: '2 GB/Hari' },
      { label: 'Sesama operator', value: 'Sepuasnya' },
    ],
    recurring: false,
    productType: 'PACKAGE',
    tncUrl: null,
  },
  {
    code: 'UNL75K28D5G_CL_QB',
    name: 'Unlimited 5G · 28 Hari',
    category: 'Internet',
    subcategory: 'Unlimited',
    price: 75_000,
    priceLabel: 'Rp 75.000',
    validity: '28 Hari',
    quota: 'Sepuasnya',
    description: 'Unlimited 5G untuk pemakaian berat, dengan bonus kuota 4G harian.',
    benefits: [
      { label: 'Masa Berlaku', value: '28 Hari' },
      { label: 'Internet 5G', value: 'Sepuasnya' },
      { label: 'Bonus Kuota 4G', value: '2 GB/Hari' },
      { label: 'Sesama operator', value: 'Sepuasnya' },
    ],
    recurring: false,
    productType: 'PACKAGE',
    tncUrl: null,
  },
  {
    code: 'UNL28D5GGMN',
    name: 'Unlimited 5G Plus Gemini',
    category: 'Internet',
    subcategory: 'Gemini',
    price: 100_000,
    priceLabel: 'Rp 100.000',
    validity: '28 Hari',
    quota: 'Sepuasnya',
    description: 'Unlimited 5G 28 hari dengan bonus akses Google Gemini Plus.',
    benefits: [
      { label: 'Masa Berlaku', value: '28 Hari' },
      { label: 'Internet 5G', value: 'Sepuasnya' },
      { label: 'Google Gemini', value: 'Plus Plan' },
    ],
    recurring: false,
    productType: 'PACKAGE',
    tncUrl: null,
  },
  {
    code: 'VOL5RB',
    name: 'Voucher Pulsa Rp 5.000',
    category: 'Add On',
    subcategory: 'Voucher',
    price: 5_000,
    priceLabel: 'Rp 5.000',
    validity: '30 Hari',
    quota: 'Pulsa',
    description: 'Voucher pulsa untuk nomor SmartFren.',
    benefits: [{ label: 'Nilai Voucher', value: 'Rp 5.000' }],
    recurring: false,
    productType: 'VOUCHER',
    tncUrl: null,
  },
  {
    code: 'SFCFF1',
    name: 'Free Fire 12 Diamonds',
    category: 'Game',
    subcategory: 'Free Fire',
    price: 2_000,
    priceLabel: 'Rp 2.000',
    validity: '1 Hari',
    quota: '12 Diamonds',
    description: 'Top up 12 diamond Free Fire.',
    benefits: [{ label: 'Item', value: '12 Diamonds' }],
    recurring: false,
    productType: 'GAME',
    tncUrl: null,
  },
  {
    code: 'PREPOSTVOIP1DUSA',
    name: 'Nelpon ke AS & Kanada 8 Menit',
    category: 'Internasional',
    subcategory: 'Telepon',
    price: 2_000,
    priceLabel: 'Rp 2.000',
    validity: '1 Hari',
    quota: '8 Menit',
    description: 'Paket telepon internasional ke AS dan Kanada.',
    benefits: [{ label: 'Durasi', value: '8 Menit' }],
    recurring: false,
    productType: 'PACKAGE',
    tncUrl: null,
  },
];

function formatRp(value: number): string {
  return `Rp ${value.toLocaleString('id-ID')}`;
}

export function demoCatalog(): CatalogView {
  const categories = [...new Set(DEMO_PACKAGES.map((item) => item.category))];
  return { packages: DEMO_PACKAGES, categories, generatedAt: new Date().toISOString() };
}

export function demoPackage(code: string): CatalogView['packages'][number] {
  const found = DEMO_PACKAGES.find((item) => item.code === code);
  if (!found) throw appError(404, 'PACKAGE_NOT_FOUND', 'Paket demo tidak ditemukan.');
  return structuredClone(found);
}

export function packageFromSku(sku: SkuView): PackageView {
  const benefits = [
    sku.validity ? { label: 'Masa aktif', value: sku.validity } : null,
    sku.quota ? { label: 'Kuota', value: sku.quota } : null,
  ].filter((item): item is { label: string; value: string } => item !== null);
  return {
    code: sku.code,
    name: sku.name,
    category: sku.category || 'Paket',
    subcategory: sku.subcategory,
    price: sku.price,
    priceLabel: formatRp(sku.price),
    validity: sku.validity,
    quota: sku.quota,
    description: '',
    benefits,
    recurring: sku.recurring,
    productType: 'PACKAGE',
    tncUrl: null,
  };
}

export function demoAccount(mdn: string): AccountView {
  const validUntil = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toLocaleDateString('id-ID');
  return {
    mdn,
    status: 'A|Aktif',
    statusLabel: 'Aktif',
    activeSince: 'Hari ini',
    validUntil,
    offerName: 'SF Prepaid Demo Multiproduct',
    balance: DEMO_BALANCE,
    balanceLabel: formatRp(DEMO_BALANCE),
    balanceField: 'remBal',
    canPurchaseWithBalance: true,
    locationName: 'SLEMAN',
    isDemo: true,
  };
}

export function demoActivePlan(): ActivePlanView {
  return {
    packages: [
      {
        code: 'UNL40K28D5G_CLM',
        name: 'Unlimited 5G · 28 Hari',
        expires: null,
        expiresLabel: 'Aktif hingga 28 Des 2026',
      },
    ],
    benefits: [
      { label: 'Internet 5G', amount: 'Sepuasnya', expires: '28 Hari Lagi', type: 'data' },
      { label: 'Bonus Kuota 4G', amount: '2 GB/Hari', expires: '28 Hari Lagi', type: 'data' },
      { label: 'Nelpon ke SMARTFREN, XL, AXIS', amount: 'Sepuasnya', expires: '28 Hari Lagi', type: 'voice' },
    ],
    demo: true,
  };
}

export function demoQuotePackage(pkg: PackageView): QuoteView {
  const canAfford = DEMO_BALANCE >= pkg.price;
  return {
    package: pkg,
    total: pkg.price,
    totalLabel: pkg.priceLabel,
    balance: {
      amount: DEMO_BALANCE,
      label: formatRp(DEMO_BALANCE),
      canAfford,
      field: 'remBal',
    },
    methods: [
      {
        id: 'pulsa',
        label: 'Pulsa',
        description: 'Potong saldo pulsa di nomor ini.',
        enabled: true,
        reason: null,
        balance: DEMO_BALANCE,
        minPrice: null,
        maxPrice: null,
      },
      {
        id: 'qris',
        label: 'QRIS',
        description: 'Scan dengan aplikasi bank atau e-wallet apa pun.',
        enabled: pkg.price <= 4_000_000,
        reason: pkg.price <= 4_000_000 ? null : 'Nominal di luar batas QRIS.',
        balance: null,
        minPrice: 1,
        maxPrice: 4_000_000,
      },
    ],
    demo: true,
  };
}

export function demoQuote(code: string): QuoteView {
  return demoQuotePackage(demoPackage(code));
}

export function demoQrisOrder(price: number): QrisOrderView {
  const stamp = Date.now();
  const reference = `DEMO-${stamp.toString(36)}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const expiresAt = new Date(stamp + 15 * 60 * 1000).toISOString();
  return {
    reference,
    status: 'pending',
    method: 'QRIS',
    total: price,
    totalLabel: formatRp(price),
    qrImage: '/demo-qris.png',
    redirectUrl: null,
    expiresAt,
    demo: true,
    message: 'Mode demo: QR ini tidak bisa dibayar.',
    raw: {
      demo: true,
      data: {
        reference,
        totalPrice: price,
        payments: [{ method: 'QRIS', status: 'pending', qrCode: '/demo-qris.png', expiresAt }],
      },
    },
  };
}

export function demoPaymentStatus(reference: string): PaymentStatus {
  const stampPart = reference.split('-')[1] ?? '';
  const stamp = Number.parseInt(stampPart, 36);
  if (!Number.isFinite(stamp)) return 'failed';
  const age = Date.now() - stamp;
  if (age > 15 * 60 * 1000) return 'expired';
  if (age > 12_000) return 'paid';
  return 'pending';
}

export function demoPulsa(price: number): PulsaResultView {
  if (price > DEMO_BALANCE) {
    return {
      status: 'failed',
      reference: `DEMO-PULSA-${Date.now().toString(36)}`,
      message: 'Maaf, pulsa tidak mencukupi. Silakan isi ulang pulsa.',
      remainingBalance: DEMO_BALANCE,
      demo: true,
      raw: { demo: true, result: { status: '0', msg: 'Maaf, pulsa tidak mencukupi. Silakan isi ulang pulsa.' } },
    };
  }
  return {
    status: 'success',
    reference: `DEMO-PULSA-${Date.now().toString(36)}`,
    message: 'Pembelian paket demo berhasil. Tidak ada pulsa nyata yang dipotong.',
    remainingBalance: DEMO_BALANCE - price,
    demo: true,
    raw: { demo: true, result: { status: '1', msg: 'Pembelian paket demo berhasil. Tidak ada pulsa nyata yang dipotong.' } },
  };
}

export function demoHistory(): HistoryView {
  const day = 24 * 60 * 60 * 1000;
  return {
    items: [
      {
        id: 'demo-h1',
        title: 'Kuota Nonstop 10 GB',
        subtitle: 'Pembelian paket · demo',
        date: new Date(Date.now() - day).toISOString(),
        amount: 20_000,
        amountLabel: formatRp(20_000),
        status: 'success',
        type: 'internet',
      },
      {
        id: 'demo-h2',
        title: 'Kuota Youtube 1 GB',
        subtitle: 'Pembelian paket · demo',
        date: new Date(Date.now() - 4 * day).toISOString(),
        amount: 3_500,
        amountLabel: formatRp(3_500),
        status: 'success',
        type: 'addon',
      },
      {
        id: 'demo-h3',
        title: 'Pembayaran QRIS',
        subtitle: 'Belum diselesaikan · demo',
        date: new Date(Date.now() - 6 * day).toISOString(),
        amount: 40_000,
        amountLabel: formatRp(40_000),
        status: 'pending',
        type: 'payment',
      },
    ],
    demo: true,
  };
}
