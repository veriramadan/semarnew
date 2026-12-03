import type { AccountView, ActivePlanView, CatalogView, HistoryView, HotSkuView, PackageView, RewardSummaryView } from '../../shared/types';
import { api, ApiError } from '../lib/api';
import { append, button, el, linkButton } from '../lib/dom';
import { formatMdn, initials } from '../lib/format';
import { icon } from '../lib/icons';
import { getState } from '../lib/store';
import {
  demoNotice,
  emptyState,
  errorState,
  historyRows,
  notice,
  packageCard,
  pageHead,
  skeletonCard,
  skuCard,
  statusChip,
} from '../components';

function errorMessage(err: unknown): string {
  return err instanceof ApiError ? err.message : 'Data tidak bisa dimuat.';
}

function balanceSkeleton(): HTMLElement {
  return el(
    'div',
    { class: 'card card--pad stack' },
    el('div', { class: 'skeleton skeleton--text', style: { width: '34%' } }),
    el('div', { class: 'skeleton', style: { width: '62%', height: '52px' } }),
    el('div', { class: 'skeleton skeleton--text', style: { width: '48%' } }),
    el('div', { class: 'skeleton skeleton--block', style: { height: '44px', marginTop: '28px' } }),
  );
}

function balanceCard(account: AccountView): HTMLElement {
  const active = account.statusLabel.toLowerCase().includes('aktif');
  return el(
    'section',
    { class: 'balance', attrs: { 'aria-label': 'Saldo pulsa' } },
    el(
      'div',
      { class: 'balance__top' },
      el(
        'div',
        { class: 'stack stack--sm' },
        el('span', { class: 'balance__label', text: 'Pulsa' }),
        el('span', { class: 'balance__amount', text: account.balanceLabel }),
      ),
      el(
        'div',
        { class: 'cluster' },
        account.isDemo ? el('span', { class: 'demo-chip', text: 'demo' }) : null,
        statusChip(account.statusLabel, active ? 'success' : 'pending'),
      ),
    ),
    el(
      'div',
      { class: 'balance__meta' },
      account.validUntil ? el('span', { text: `Aktif s/d ${account.validUntil}` }) : null,
      account.locationName ? el('span', { text: account.locationName }) : null,
    ),
    el(
      'div',
      { class: 'balance__foot' },
      el('p', {
        class: 'balance__note',
        text:
          account.balance > 0
            ? 'Saldo ini dipakai saat kamu memilih metode Pulsa.'
            : 'Saldo pulsa kosong. Kamu tetap bisa bayar paket dengan QRIS.',
      }),
      linkButton('/paket', 'Beli paket', 'on-balance'),
    ),
  );
}

function summaryCard(account: AccountView): HTMLElement {
  return el(
    'aside',
    { class: 'card card--pad account-summary', attrs: { 'aria-label': 'Ringkasan akun' } },
    el(
      'div',
      { class: 'account-summary__head' },
      el('span', { class: 'account-summary__name', text: formatMdn(account.mdn) }),
      el('span', { class: 'small muted', text: account.offerName ?? 'Akun SmartFren' }),
    ),
    el(
      'div',
      { class: 'fact-list' },
      fact('Nomor', formatMdn(account.mdn)),
      fact('Status', account.statusLabel),
      fact('Aktif sejak', account.activeSince ?? '—'),
      fact('Berlaku sampai', account.validUntil ?? '—'),
    ),
    el(
      'a',
      { class: 'section-link', attrs: { href: '/akun' } },
      'Lihat detail akun',
      el('span', { attrs: { 'aria-hidden': 'true' }, text: '→' }),
    ),
  );
}

function fact(label: string, value: string): HTMLElement {
  return el(
    'div',
    { class: 'fact-row' },
    el('span', { class: 'fact-row__label', text: label }),
    el('span', { class: 'fact-row__value', text: value }),
  );
}

function poinStrip(summary: RewardSummaryView): HTMLElement {
  return el(
    'section',
    { class: 'poin-strip', attrs: { 'aria-label': 'SmartPoin' } },
    el(
      'div',
      { class: 'poin-strip__main' },
      el('span', { class: 'poin-strip__label' }, icon('gift', 16), 'SmartPoin'),
      el('span', { class: 'poin-strip__amount', text: summary.pointsLabel }),
      summary.tier ? el('span', { class: 'poin-strip__tier', text: summary.tier }) : null,
    ),
    linkButton('/poin', 'Tukar poin', 'primary', { class: 'btn--compact' }),
  );
}

function poinSkeleton(): HTMLElement {
  return el(
    'section',
    { class: 'poin-strip poin-strip--skeleton', attrs: { 'aria-hidden': 'true' } },
    el(
      'div',
      { class: 'poin-strip__main' },
      el('span', { class: 'skeleton skeleton--text', style: { width: '90px' } }),
      el('span', { class: 'skeleton skeleton--text', style: { width: '150px', height: '26px' } }),
    ),
    el('span', { class: 'skeleton skeleton--block', style: { width: '104px', height: '36px' } }),
  );
}

function activePlanCard(plan: ActivePlanView): HTMLElement {
  if (!plan.packages.length && !plan.benefits.length) {
    return emptyState('Belum ada paket aktif', 'Paket yang aktif akan tampil di sini.', linkButton('/paket', 'Beli paket', 'secondary'));
  }
  return el(
    'div',
    { class: 'stack' },
    plan.packages.length
      ? el(
          'div',
          { class: 'active-plan__grid' },
          ...plan.packages.map((pkg) =>
            el(
              'article',
              { class: 'card card--pad active-plan__card' },
              el(
                'div',
                { class: 'active-plan__head' },
                statusChip('Aktif', 'success'),
                pkg.expiresLabel
                  ? el('span', { class: 'small muted', text: pkg.expiresLabel })
                  : pkg.expires
                    ? el('span', { class: 'small muted', text: pkg.expires })
                    : null,
              ),
              el('h3', { class: 'active-plan__name', text: pkg.name }),
              pkg.code ? el('span', { class: 'small muted mono', text: `SKU ${pkg.code}` }) : null,
            ),
          ),
        )
      : null,
    plan.benefits.length
      ? el(
          'div',
          { class: 'card card--pad stack' },
          el('h3', { class: 'active-plan__name', text: 'Manfaat aktif' }),
          el(
            'ul',
            { class: 'active-plan__benefits' },
            ...plan.benefits.map((benefit) =>
              el(
                'li',
                { class: 'active-plan__benefit' },
                el(
                  'div',
                  { class: 'stack stack--sm' },
                  el('span', { class: 'active-plan__benefit-label', text: benefit.label || 'Manfaat' }),
                  benefit.expires ? el('span', { class: 'small muted', text: benefit.expires }) : null,
                ),
                el('span', { class: 'active-plan__benefit-value', text: benefit.amount || '—' }),
              ),
            ),
          ),
        )
      : null,
  );
}

function pickFeatured(packages: PackageView[]): PackageView[] {
  const excluded = /diamond|free fire|mobile legends|gtunes|google play|voucher|steam|pulsa/i;
  const dataName = /unlimited|nonstop|kuota|internet|data/i;
  const seen = new Set<string>();
  const eligible = packages.filter((item) => {
    if (excluded.test(item.name)) return false;
    if (item.productType.toUpperCase() === 'GAME' || item.productType.toUpperCase() === 'VOUCHER') return false;
    const key = item.name.toLowerCase().replace(/\s+/g, ' ').trim();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const internet = eligible.filter((item) => item.category.toLowerCase() === 'internet' && dataName.test(item.name));
  const rest = eligible.filter((item) => !internet.includes(item));
  return [...internet, ...rest].slice(0, 4);
}

export function renderDashboard(): HTMLElement {
  const state = getState();
  const root = el('main', { class: 'page' });
  const balanceSlot = el('div', {}, balanceSkeleton());
  const summarySlot = el('div', {}, skeletonCard(4));
  const poinSlot = el('div', {}, poinSkeleton());
  const activePlanSlot = el('div', {}, skeletonCard(3));
  const packagesSlot = el('div', {}, el('div', { class: 'package-grid' }, skeletonCard(2), skeletonCard(2), skeletonCard(2), skeletonCard(2)));
  const hotSlot = el('div', { class: 'sku-hot-grid' }, skeletonCard(2), skeletonCard(2), skeletonCard(2), skeletonCard(2));
  const historySlot = el('div', {}, skeletonCard(3));

  async function loadAccount(): Promise<void> {
    balanceSlot.replaceChildren(balanceSkeleton());
    summarySlot.replaceChildren(skeletonCard(4));
    try {
      const account = await api.account();
      balanceSlot.replaceChildren(balanceCard(account));
      summarySlot.replaceChildren(summaryCard(account));
    } catch (err) {
      const message = errorMessage(err);
      balanceSlot.replaceChildren(errorState('Saldo belum bisa dimuat', message, () => void loadAccount()));
      summarySlot.replaceChildren(errorState('Akun belum bisa dimuat', message, () => void loadAccount()));
    }
  }

  async function loadPoints(): Promise<void> {
    poinSlot.replaceChildren(poinSkeleton());
    try {
      poinSlot.replaceChildren(poinStrip(await api.rewardSummary()));
    } catch (err) {
      poinSlot.replaceChildren(
        el(
          'section',
          { class: 'poin-strip poin-strip--error' },
          el(
            'div',
            { class: 'poin-strip__main' },
            el('span', { class: 'poin-strip__label' }, icon('gift', 16), 'SmartPoin'),
            el('span', { class: 'small muted', text: errorMessage(err) }),
          ),
          button('Coba lagi', 'secondary', { class: 'btn--compact', on: { click: () => void loadPoints() } }),
        ),
      );
    }
  }

  async function loadActivePlan(): Promise<void> {
    activePlanSlot.replaceChildren(skeletonCard(3));
    try {
      activePlanSlot.replaceChildren(activePlanCard(await api.activePlan()));
    } catch (err) {
      activePlanSlot.replaceChildren(errorState('Paket aktif belum bisa dimuat', errorMessage(err), () => void loadActivePlan()));
    }
  }

  async function loadPackages(): Promise<void> {
    packagesSlot.replaceChildren(el('div', { class: 'package-grid' }, skeletonCard(2), skeletonCard(2), skeletonCard(2), skeletonCard(2)));
    try {
      const catalog: CatalogView = await api.packages();
      const featured = pickFeatured(catalog.packages);
      packagesSlot.replaceChildren(
        featured.length
          ? el('div', { class: 'package-grid' }, ...featured.map(packageCard))
          : emptyState('Belum ada paket', 'Katalog paket untuk nomor ini sedang kosong.', linkButton('/paket', 'Buka katalog', 'secondary')),
      );
    } catch (err) {
      packagesSlot.replaceChildren(errorState('Paket belum bisa dimuat', errorMessage(err), () => void loadPackages()));
    }
  }

  async function loadHot(): Promise<void> {
    hotSlot.className = 'sku-hot-grid';
    hotSlot.replaceChildren(skeletonCard(2), skeletonCard(2), skeletonCard(2), skeletonCard(2));
    try {
      const hot: HotSkuView = await api.hotSkus();
      hotSlot.replaceChildren(
        ...(hot.items.length
          ? hot.items.slice(0, 4).map(skuCard)
          : [
              emptyState(
                'Belum ada Hot SKU',
                'Pilihan populer akan muncul di sini setelah ditandai dari dashboard admin.',
                linkButton('/sku', 'Buka katalog SKU', 'secondary'),
              ),
            ]),
      );
      if (hot.items.length === 0) hotSlot.className = '';
    } catch (err) {
      hotSlot.className = '';
      hotSlot.replaceChildren(errorState('Hot SKU belum bisa dimuat', errorMessage(err), () => void loadHot()));
    }
  }

  async function loadHistory(): Promise<void> {
    historySlot.replaceChildren(skeletonCard(3));
    try {
      const history: HistoryView = await api.history();
      historySlot.replaceChildren(
        history.items.length
          ? historyRows(history.items.slice(0, 3))
          : emptyState('Belum ada aktivitas', 'Transaksi pertama akan muncul di sini setelah kamu membeli paket.'),
      );
    } catch (err) {
      historySlot.replaceChildren(errorState('Riwayat belum bisa dimuat', errorMessage(err), () => void loadHistory()));
    }
  }

  append(
    root,
    pageHead(`Halo, ${formatMdn(state.session.mdn)}`, 'Ringkasan pulsa, paket, dan aktivitas terakhir akun SmartFren-mu.'),
    state.config.demo ? demoNotice() : null,
    el('div', { class: 'dashboard-grid' }, balanceSlot, summarySlot),
    poinSlot,
    el(
      'section',
      { class: 'section', attrs: { 'aria-labelledby': 'active-plan-title' } },
      el(
        'div',
        { class: 'section-head' },
        el('h2', { class: 'section-title', text: 'Paket aktif', attrs: { id: 'active-plan-title' } }),
        el('a', { class: 'section-link', attrs: { href: '/paket' } }, 'Beli paket', el('span', { attrs: { 'aria-hidden': 'true' }, text: '→' })),
      ),
      activePlanSlot,
    ),
    el(
      'section',
      { class: 'section', attrs: { 'aria-labelledby': 'packages-title' } },
      el(
        'div',
        { class: 'section-head' },
        el('h2', { class: 'section-title', text: 'Paket pilihan', attrs: { id: 'packages-title' } }),
        el('a', { class: 'section-link', attrs: { href: '/paket' } }, 'Lihat semua', el('span', { attrs: { 'aria-hidden': 'true' }, text: '→' })),
      ),
      packagesSlot,
    ),
    el(
      'section',
      { class: 'section', attrs: { 'aria-labelledby': 'hot-sku-title' } },
      el(
        'div',
        { class: 'section-head' },
        el('h2', { class: 'section-title', text: 'Paket untuk kamu', attrs: { id: 'hot-sku-title' } }),
        el('a', { class: 'section-link', attrs: { href: '/sku#hot-sku' } }, 'Lihat semua', el('span', { attrs: { 'aria-hidden': 'true' }, text: '→' })),
      ),
      hotSlot,
    ),
    el(
      'section',
      { class: 'section', attrs: { 'aria-labelledby': 'activity-title' } },
      el(
        'div',
        { class: 'section-head' },
        el('h2', { class: 'section-title', text: 'Aktivitas terakhir', attrs: { id: 'activity-title' } }),
        el('a', { class: 'section-link', attrs: { href: '/riwayat' } }, 'Lihat riwayat', el('span', { attrs: { 'aria-hidden': 'true' }, text: '→' })),
      ),
      historySlot,
    ),
    state.config.demo ? notice('warning', 'Demo memakai saldo contoh Rp 50.000 dan tidak menyimpan riwayat pembelian.', 'info') : null,
  );

  void loadAccount();
  void loadPoints();
  void loadActivePlan();
  void loadPackages();
  void loadHot();
  void loadHistory();
  return root;
}
