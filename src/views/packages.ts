import type { CatalogView, PackageView } from '../../shared/types';
import { api, ApiError } from '../lib/api';
import { append, button, el } from '../lib/dom';
import { icon } from '../lib/icons';
import { getState } from '../lib/store';
import { demoNotice, emptyState, errorState, packageCard, pageHead, skeletonCard } from '../components';

const PAGE_SIZE = 12;

export function renderPackages(): HTMLElement {
  const state = getState();
  const root = el('main', { class: 'page' });
  let catalog: CatalogView | null = null;
  let category = 'Semua';
  let query = '';
  let limit = PAGE_SIZE;

  const countLabel = el('span', { class: 'small muted', text: 'Memuat katalog…' });
  const tabsSlot = el('div', { class: 'tabs', attrs: { role: 'group', 'aria-label': 'Kategori paket' } });
  const listSlot = el('div', {}, el('div', { class: 'package-grid' }, skeletonCard(2), skeletonCard(2), skeletonCard(2), skeletonCard(2)));
  const moreSlot = el('div', { class: 'catalog-more' });
  const search = el('input', {
    class: 'input',
    attrs: {
      type: 'search',
      placeholder: 'Cari paket, kuota, atau kode…',
      'aria-label': 'Cari paket',
      autocomplete: 'off',
    },
    on: {
      input: (event) => {
        query = (event.currentTarget as HTMLInputElement).value.trim().toLowerCase();
        limit = PAGE_SIZE;
        renderList();
      },
    },
  });

  function filtered(): PackageView[] {
    if (!catalog) return [];
    return catalog.packages.filter((item) => {
      if (category !== 'Semua' && item.category !== category) return false;
      if (!query) return true;
      return [item.name, item.code, item.category, item.subcategory, item.quota, item.description]
        .join(' ')
        .toLowerCase()
        .includes(query);
    });
  }

  function renderTabs(): void {
    if (!catalog) return;
    const names = ['Semua', ...catalog.categories];
    tabsSlot.replaceChildren(
      ...names.map((name) =>
        el('button', {
          class: 'tab',
          text: name,
          attrs: { type: 'button', 'aria-pressed': String(category === name) },
          on: {
            click: () => {
              category = name;
              limit = PAGE_SIZE;
              renderTabs();
              renderList();
            },
          },
        }),
      ),
    );
  }

  function renderList(): void {
    const items = filtered();
    countLabel.textContent = catalog ? `${items.length} paket untuk nomor ini` : 'Memuat katalog…';
    if (!catalog) return;
    if (items.length === 0) {
      listSlot.replaceChildren(
        emptyState(
          'Paket tidak ditemukan',
          query ? `Tidak ada paket yang cocok dengan “${query}”.` : 'Kategori ini belum punya paket.',
          button('Hapus filter', 'secondary', {
            on: {
              click: () => {
                query = '';
                category = 'Semua';
                limit = PAGE_SIZE;
                search.value = '';
                renderTabs();
                renderList();
              },
            },
          }),
        ),
      );
      moreSlot.replaceChildren();
      return;
    }
    listSlot.replaceChildren(el('div', { class: 'package-grid' }, ...items.slice(0, limit).map(packageCard)));
    if (items.length > limit) {
      moreSlot.replaceChildren(
        button(`Muat ${Math.min(PAGE_SIZE, items.length - limit)} paket lagi`, 'secondary', {
          on: {
            click: () => {
              limit += PAGE_SIZE;
              renderList();
            },
          },
        }),
      );
    } else {
      moreSlot.replaceChildren();
    }
  }

  async function load(): Promise<void> {
    countLabel.textContent = 'Memuat katalog…';
    listSlot.replaceChildren(el('div', { class: 'package-grid' }, skeletonCard(2), skeletonCard(2), skeletonCard(2), skeletonCard(2)));
    moreSlot.replaceChildren();
    try {
      catalog = await api.packages();
      renderTabs();
      renderList();
    } catch (err) {
      countLabel.textContent = '';
      const message = err instanceof ApiError ? err.message : 'Katalog tidak bisa dimuat.';
      listSlot.replaceChildren(errorState('Katalog gagal dimuat', message, () => void load()));
    }
  }

  append(
    root,
    pageHead('Paket data & add-on', 'Semua harga berasal dari katalog nomor yang sedang masuk. Metode bayar dicek ulang saat checkout.'),
    state.config.demo ? demoNotice() : null,
    el(
      'div',
      { class: 'catalog-toolbar' },
      el('div', { class: 'search-box' }, icon('search', 18), search),
      tabsSlot,
      countLabel,
    ),
    listSlot,
    moreSlot,
  );

  void load();
  return root;
}
