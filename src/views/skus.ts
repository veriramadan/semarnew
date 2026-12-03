import type { HotSkuView, PackageView, SkuPageView, SkuView } from '../../shared/types';
import { api, ApiError } from '../lib/api';
import { button, el, linkButton, setBusy } from '../lib/dom';
import { icon } from '../lib/icons';
import type { Route } from '../lib/router';
import { navigate } from '../lib/router';
import { emptyState, errorState, notice, pageHead, skeletonCard, skuCard, statusChip } from '../components';

function number(value: number): string {
  return value.toLocaleString('id-ID');
}

function terms(item: SkuView): string {
  return [item.validity, item.quota].filter(Boolean).join(' · ') || 'Tanpa masa aktif';
}

function skuRow(item: SkuView): HTMLLIElement {
  return el(
    'li',
    {},
    el(
      'a',
      {
        class: 'sku-row sku-row--link',
        attrs: { href: `/checkout?code=${encodeURIComponent(item.code)}`, 'aria-label': `${item.name}, ${item.priceLabel}. Beli` },
      },
      el(
        'div',
        { class: 'sku-row__main' },
        el('span', { class: 'sku-row__name', text: item.name }),
        el('span', { class: 'sku-row__code mono', text: item.code }),
      ),
      el('div', { class: 'sku-row__meta', text: [item.category, item.subcategory].filter(Boolean).join(' · ') }),
      el('div', { class: 'sku-row__terms', text: terms(item) }),
      el('div', { class: 'sku-row__price', text: item.priceLabel }),
    ),
  );
}

function detailCard(pkg: PackageView): HTMLElement {
  return el(
    'article',
    { class: 'card card--pad stack' },
    el(
      'div',
      { class: 'cluster' },
      el('span', { class: 'small muted mono', text: pkg.code }),
      pkg.category ? statusChip(pkg.category) : null,
    ),
    el('h3', { class: 'summary-name', text: pkg.name }),
    el(
      'div',
      { class: 'cluster' },
      el('span', { class: 'price', text: pkg.priceLabel }),
      pkg.validity ? statusChip(pkg.validity) : null,
      pkg.quota ? el('span', { class: 'small muted', text: pkg.quota }) : null,
    ),
    pkg.benefits.length
      ? el(
          'ul',
          { class: 'benefit-list' },
          ...pkg.benefits.map((benefit) => el('li', { class: 'benefit' }, el('span', {}, el('strong', { text: `${benefit.label}: ` }), benefit.value))),
        )
      : null,
    pkg.description ? el('p', { class: 'small muted', text: pkg.description }) : null,
    el('div', { class: 'cluster' }, linkButton(`/checkout?code=${encodeURIComponent(pkg.code)}`, 'Beli sekarang', 'primary')),
  );
}

function skeletonRows(count = 6): HTMLElement {
  return el(
    'div',
    { class: 'sku-list', attrs: { 'aria-hidden': 'true' } },
    ...Array.from({ length: count }, () =>
      el(
        'div',
        { class: 'sku-row sku-row--skeleton' },
        el('div', { class: 'skeleton skeleton--title', style: { width: '46%' } }),
        el('div', { class: 'skeleton skeleton--text', style: { width: '74%' } }),
        el('div', { class: 'skeleton skeleton--text', style: { width: '58%' } }),
        el('div', { class: 'skeleton skeleton--text', style: { width: '64px' } }),
      ),
    ),
  );
}

export function renderSkus(route: Route): HTMLElement {
  const page = Math.max(1, Number.parseInt(route.query.get('page') ?? '1', 10) || 1);
  const query = (route.query.get('q') ?? '').trim();
  const category = route.query.get('category') ?? '';

  const root = el('main', { class: 'page' });
  const hotCount = el('span', { class: 'small muted', text: 'Memuat Hot SKU…' });
  const hotSlot = el(
    'div',
    { class: 'sku-hot-grid' },
    skeletonCard(2),
    skeletonCard(2),
    skeletonCard(2),
    skeletonCard(2),
  );
  const searchInput = el('input', {
    class: 'input',
    attrs: {
      type: 'search',
      name: 'q',
      placeholder: 'Cari nama atau kode…',
      'aria-label': 'Cari SKU',
      autocomplete: 'off',
      value: query,
    },
  });
  const searchForm = el(
    'form',
    {
      class: 'sku-search',
      attrs: { role: 'search' },
      on: {
        submit: (event) => {
          event.preventDefault();
          go({ q: searchInput.value.trim(), page: 1 });
        },
      },
    },
    el('div', { class: 'search-box' }, icon('search', 18), searchInput),
    button('Cari', 'secondary', { class: 'btn--compact', attrs: { type: 'submit' } }),
  );
  const tabsSlot = el('div', { class: 'tabs', attrs: { role: 'group', 'aria-label': 'Kategori SKU' } });
  const countLabel = el('span', { class: 'small muted', attrs: { 'aria-live': 'polite' } });
  const listSlot = el('div', {}, skeletonRows());
  const pagerSlot = el('div', { class: 'pager-slot' });
  const codeInput = el('input', {
    class: 'input',
    attrs: {
      type: 'text',
      name: 'code',
      placeholder: 'Contoh: UNL40K28D5G_CLM',
      'aria-label': 'Kode SKU',
      autocomplete: 'off',
      autocapitalize: 'characters',
      spellcheck: 'false',
      required: true,
    },
  });
  const codeSubmit = button('Lihat & beli', 'secondary', { class: 'btn--compact', attrs: { type: 'submit' } });
  const codeSlot = el('div', { class: 'sku-code-result' });
  const codeForm = el(
    'form',
    {
      class: 'sku-search',
      attrs: { role: 'search' },
      on: {
        submit: (event) => {
          event.preventDefault();
          void loadCode(codeInput.value);
        },
      },
    },
    el('div', { class: 'search-box' }, icon('search', 18), codeInput),
    codeSubmit,
  );

  async function loadCode(raw: string): Promise<void> {
    const code = raw.trim().toUpperCase();
    codeInput.value = code;
    if (!code) {
      codeSlot.replaceChildren(notice('warning', 'Masukkan kode SKU.', 'alert-circle'));
      codeInput.focus();
      return;
    }
    setBusy(codeSubmit, true);
    codeSlot.replaceChildren(skeletonCard(3));
    try {
      const pkg = await api.package(code);
      codeSlot.replaceChildren(detailCard(pkg));
    } catch (err) {
      codeSlot.replaceChildren(notice('danger', err instanceof ApiError ? err.message : 'SKU tidak ditemukan.', 'alert-circle'));
    } finally {
      setBusy(codeSubmit, false);
    }
  }

  function go(patch: { page?: number; q?: string; category?: string }): void {
    const params = new URLSearchParams();
    const nextQuery = patch.q ?? query;
    const nextCategory = patch.category ?? category;
    const nextPage = patch.page ?? 1;
    if (nextQuery) params.set('q', nextQuery);
    if (nextCategory) params.set('category', nextCategory);
    if (nextPage > 1) params.set('page', String(nextPage));
    const queryString = params.toString();
    navigate(`/sku${queryString ? `?${queryString}` : ''}`);
  }

  function renderTabs(categories: string[]): void {
    const names = ['Semua', ...categories];
    tabsSlot.replaceChildren(
      ...names.map((name) =>
        el('button', {
          class: 'tab',
          text: name,
          attrs: { type: 'button', 'aria-pressed': String((name === 'Semua' ? '' : name) === category) },
          on: {
            click: () => go({ category: name === 'Semua' ? '' : name, page: 1 }),
          },
        }),
      ),
    );
  }

  function renderPager(result: SkuPageView): void {
    const previous = button('Sebelumnya', 'secondary', {
      class: 'btn--compact pager__btn',
      on: { click: () => go({ page: result.page - 1 }) },
    });
    previous.prepend(icon('chevron-left', 16));
    previous.disabled = result.page <= 1;
    const next = button('Berikutnya', 'secondary', {
      class: 'btn--compact pager__btn',
      on: { click: () => go({ page: result.page + 1 }) },
    });
    next.append(icon('chevron-right', 16));
    next.disabled = result.page >= result.totalPages;
    pagerSlot.replaceChildren(
      el(
        'nav',
        { class: 'pager', attrs: { 'aria-label': 'Halaman All SKU' } },
        previous,
        el('span', { class: 'pager__status', text: `Halaman ${result.page} dari ${result.totalPages}` }),
        next,
      ),
    );
  }

  function renderPage(result: SkuPageView): void {
    countLabel.textContent = `${number(result.total)} SKU · halaman ${result.page} dari ${result.totalPages}`;
    renderTabs(result.categories);
    if (result.items.length === 0) {
      listSlot.replaceChildren(
        emptyState(
          'SKU tidak ditemukan',
          query || category ? 'Tidak ada SKU yang cocok dengan filter ini.' : 'Belum ada SKU di katalog.',
          query || category
            ? button('Hapus filter', 'secondary', { on: { click: () => navigate('/sku') } })
            : linkButton('/admin', 'Buka dashboard admin', 'secondary'),
        ),
      );
      pagerSlot.replaceChildren();
      return;
    }
    listSlot.replaceChildren(
      el(
        'ul',
        { class: 'sku-list' },
        el(
          'li',
          { class: 'sku-row sku-row--head', attrs: { 'aria-hidden': 'true' } },
          el('span', { text: 'SKU' }),
          el('span', { text: 'Kategori' }),
          el('span', { text: 'Masa aktif / kuota' }),
          el('span', { text: 'Harga' }),
        ),
        ...result.items.map(skuRow),
      ),
    );
    renderPager(result);
  }

  async function loadHot(): Promise<void> {
    hotSlot.replaceChildren(skeletonCard(2), skeletonCard(2), skeletonCard(2), skeletonCard(2));
    try {
      const hot: HotSkuView = await api.hotSkus();
      hotCount.textContent = `${hot.items.length} pilihan`;
      hotSlot.replaceChildren(
        ...(hot.items.length
          ? hot.items.map(skuCard)
          : [
              emptyState(
                'Belum ada Hot SKU',
                'Tandai SKU sebagai panas dari dashboard admin supaya muncul di sini.',
                linkButton('/admin', 'Buka dashboard admin', 'secondary'),
              ),
            ]),
      );
      if (hot.items.length === 0) hotSlot.className = '';
      else hotSlot.className = 'sku-hot-grid';
    } catch (err) {
      hotCount.textContent = '';
      hotSlot.className = '';
      hotSlot.replaceChildren(
        errorState('Hot SKU gagal dimuat', err instanceof ApiError ? err.message : 'Coba lagi.', () => void loadHot()),
      );
    }
  }

  async function loadPage(): Promise<void> {
    countLabel.textContent = 'Memuat SKU…';
    listSlot.replaceChildren(skeletonRows());
    pagerSlot.replaceChildren();
    try {
      renderPage(await api.skus({ page, q: query, category }));
      if (window.location.hash === '#all-sku') {
        document.getElementById('all-sku-title')?.scrollIntoView({ block: 'start' });
      }
    } catch (err) {
      countLabel.textContent = '';
      listSlot.replaceChildren(
        errorState('SKU gagal dimuat', err instanceof ApiError ? err.message : 'Coba lagi.', () => void loadPage()),
      );
    }
  }

  root.append(
    pageHead('All SKU', 'Katalog lengkap dengan harga, masa aktif, dan kuota.'),
    el(
      'section',
      { class: 'section section--first', attrs: { 'aria-labelledby': 'sku-code-title' } },
      el(
        'div',
        { class: 'section-head sku-section-head' },
        el(
          'div',
          { class: 'stack stack--sm' },
          el('h2', { class: 'section-title', text: 'Beli dengan kode SKU', attrs: { id: 'sku-code-title' } }),
          el('p', { class: 'small muted', text: 'Masukkan kode SKU untuk melihat detail dan melanjutkan pembelian.' }),
        ),
      ),
      codeForm,
      codeSlot,
    ),
    el(
      'section',
      { class: 'section', attrs: { id: 'hot-sku', 'aria-labelledby': 'hot-sku-title' } },
      el(
        'div',
        { class: 'section-head sku-section-head' },
        el(
          'div',
          { class: 'stack stack--sm' },
          el('h2', { class: 'section-title', text: 'Hot SKU', attrs: { id: 'hot-sku-title' } }),
          el('p', { class: 'small muted', text: 'Paling sering dicari warga, diurutkan oleh admin.' }),
        ),
        hotCount,
      ),
      hotSlot,
    ),
    el(
      'section',
      { class: 'section', attrs: { 'aria-labelledby': 'all-sku-title' } },
      el(
        'div',
        { class: 'section-head sku-section-head' },
        el('h2', { class: 'section-title', text: 'Semua SKU', attrs: { id: 'all-sku-title' } }),
        countLabel,
      ),
      el('div', { class: 'sku-toolbar' }, searchForm, tabsSlot),
      listSlot,
      pagerSlot,
    ),
  );

  void loadHot();
  void loadPage();
  return root;
}
