import type { AdminSessionView, SkuInput, SkuPageView, SkuView } from '../../shared/types';
import { api, ApiError } from '../lib/api';
import { append, button, el, linkButton, setBusy } from '../lib/dom';
import { icon } from '../lib/icons';
import type { IconName } from '../lib/icons';
import { getState } from '../lib/store';
import {
  brand,
  confirmAction,
  emptyState,
  errorState,
  notice,
  pageHead,
  skeletonCard,
  themeButton,
  toast,
} from '../components';

function errorText(err: unknown, fallback: string): string {
  return err instanceof ApiError ? err.message : fallback;
}

function field(label: string, control: HTMLElement, hint?: string, wide = false): HTMLElement {
  return el(
    'label',
    { class: `field${wide ? ' field--wide' : ''}` },
    el('span', { class: 'field__label', text: label }),
    control,
    hint ? el('span', { class: 'field__hint', text: hint }) : null,
  );
}

function textInput(name: string, value: string, options: { required?: boolean; disabled?: boolean; placeholder?: string } = {}): HTMLInputElement {
  return el('input', {
    class: 'input',
    attrs: {
      type: 'text',
      name,
      value,
      placeholder: options.placeholder ?? '',
      required: options.required ?? false,
      disabled: options.disabled ?? false,
    },
  });
}

function iconAction(name: IconName, label: string, onClick: () => void, danger = false, disabled = false): HTMLButtonElement {
  return el(
    'button',
    {
      class: `icon-btn${danger ? ' icon-btn--danger' : ''}`,
      attrs: { type: 'button', 'aria-label': label, title: label, disabled },
      on: { click: onClick },
    },
    icon(name, 17),
  );
}

function adminTabs(
  active: 'all' | 'hot',
  allTotal: number | null,
  hotTotal: number | null,
  onSelect: (tab: 'all' | 'hot') => void,
): HTMLElement {
  return el(
    'div',
    { class: 'tabs admin-tabs', attrs: { role: 'tablist', 'aria-label': 'Bagian dashboard admin' } },
    el('button', {
      class: 'tab',
      text: allTotal === null ? 'All SKU' : `All SKU (${allTotal.toLocaleString('id-ID')})`,
      attrs: {
        type: 'button',
        role: 'tab',
        id: 'admin-tab-all',
        'aria-controls': 'admin-panel',
        'aria-selected': String(active === 'all'),
        tabindex: active === 'all' ? 0 : -1,
      },
      on: {
        click: () => onSelect('all'),
        keydown: (event) => {
          if ((event as KeyboardEvent).key === 'ArrowRight' || (event as KeyboardEvent).key === 'ArrowLeft') {
            event.preventDefault();
            onSelect('hot');
          }
        },
      },
    }),
    el('button', {
      class: 'tab',
      text: hotTotal === null ? 'Hot SKU' : `Hot SKU (${hotTotal})`,
      attrs: {
        type: 'button',
        role: 'tab',
        id: 'admin-tab-hot',
        'aria-controls': 'admin-panel',
        'aria-selected': String(active === 'hot'),
        tabindex: active === 'hot' ? 0 : -1,
      },
      on: {
        click: () => onSelect('hot'),
        keydown: (event) => {
          if ((event as KeyboardEvent).key === 'ArrowRight' || (event as KeyboardEvent).key === 'ArrowLeft') {
            event.preventDefault();
            onSelect('all');
          }
        },
      },
    }),
  );
}

export function renderAdmin(): HTMLElement {
  const shell = el('div', { class: 'admin-shell' });
  const main = el('main', { class: 'page' });
  shell.append(main);
  let session: AdminSessionView | null = null;
  let tab: 'all' | 'hot' = 'all';
  let listPage = 1;
  let listQuery = '';
  let listCategory = '';
  let allResult: SkuPageView | null = null;
  let hotItems: SkuView[] = [];
  let hotLoaded = false;
  let hotBusy = false;
  let deleting: string | null = null;

  function paintHeader(): void {
    const top = el(
      'header',
      { class: 'admin-topbar' },
      el(
        'div',
        { class: 'admin-topbar__inner' },
        el('div', { class: 'cluster' }, brand(getState().config.demo), el('span', { class: 'badge', text: 'Admin' })),
        el(
          'div',
          { class: 'topbar__actions' },
          themeButton(),
          linkButton('/', 'Lihat app', 'ghost', { class: 'btn--compact admin-view-app' }),
          session?.authenticated
            ? button('Keluar', 'secondary', {
                class: 'btn--compact',
                on: {
                  click: async () => {
                    try {
                      session = await api.adminLogout();
                      paintLogin();
                      toast('Kamu sudah keluar dari admin.', 'success');
                    } catch (err) {
                      toast(errorText(err, 'Tidak bisa keluar.'), 'danger');
                    }
                  },
                },
              })
            : null,
        ),
      ),
    );
    const current = shell.querySelector('.admin-topbar');
    if (current) current.replaceWith(top);
    else shell.prepend(top);
  }

  function paintLogin(message?: string): void {
    paintHeader();
    const password = el('input', {
      class: 'input',
      attrs: { type: 'password', name: 'password', autocomplete: 'current-password', required: true },
    });
    const errorSlot = el('div', { class: 'stack stack--sm' });
    const submit = button('Masuk', 'primary', { class: 'btn--block', attrs: { type: 'submit' } });
    const configured = session?.configured !== false;
    const form = el(
      'form',
      { class: 'stack' },
      field('Password admin', password, 'Dipakai hanya untuk dashboard ini.'),
      errorSlot,
      submit,
    );
    if (session?.demoPassword) {
      errorSlot.append(
        notice('accent', `Mode demo. Password admin: ${session.demoPassword}`, 'info'),
      );
    }
    if (!configured) {
      errorSlot.append(
        notice('warning', 'ADMIN_PASSWORD belum diset. Dashboard admin nonaktif di mode nyata.', 'alert-circle'),
      );
      password.disabled = true;
      submit.disabled = true;
    }
    if (message) errorSlot.append(notice('danger', message, 'alert-circle'));
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!configured) return;
      setBusy(submit, true);
      try {
        session = await api.adminLogin(password.value);
        paintDashboard();
        toast('Masuk sebagai admin.', 'success');
      } catch (err) {
        errorSlot.append(notice('danger', errorText(err, 'Tidak bisa masuk.'), 'alert-circle'));
      } finally {
        setBusy(submit, false);
      }
    });
    main.replaceChildren(
      el(
        'div',
        { class: 'admin-login-page' },
        pageHead('Dashboard admin', 'Masuk untuk mengubah All SKU dan Hot SKU.'),
        el('section', { class: 'card card--pad admin-login' }, form),
      ),
    );
    (configured ? password : submit).focus();
  }

  function paintLoading(): void {
    paintHeader();
    main.replaceChildren(pageHead('Dashboard admin', 'Memeriksa akses admin…'), skeletonCard(4));
  }

  function handleAuthError(err: unknown, fallback: string): boolean {
    if (err instanceof ApiError && err.status === 401) {
      session = null;
      paintLogin('Akses admin berakhir. Masuk lagi.');
      return true;
    }
    toast(errorText(err, fallback), 'danger');
    return false;
  }

  function paintDashboard(): void {
    paintHeader();
    const body = el('div', { class: 'admin-panel', attrs: { id: 'admin-panel', role: 'tabpanel' } });
    const tabsSlot = el('div');
    let pendingFocus: string | null = null;
    let listRequest = 0;
    let candidateRequest = 0;

    function focusPending(): void {
      const key = pendingFocus;
      pendingFocus = null;
      if (!key) return;
      requestAnimationFrame(() => body.querySelector<HTMLElement>(`[data-focus-key="${key}"]`)?.focus());
    }
    const addButton = button('Tambah SKU', 'primary', {
      on: {
        click: () => openSkuDialog(),
      },
    });
    addButton.prepend(icon('plus', 16));
    const head = el(
      'div',
      { class: 'page-head admin-head' },
      el(
        'div',
        { class: 'admin-head__copy' },
        el('h1', { class: 'page-title', text: 'Dashboard SKU' }),
        el('p', { class: 'page-sub', text: 'Kelola daftar All SKU dan urutan Hot SKU.' }),
      ),
      addButton,
    );
    main.replaceChildren(head, tabsSlot, body);

    function renderTabs(): void {
      tabsSlot.replaceChildren(
        adminTabs(tab, allResult?.allTotal ?? null, hotLoaded ? hotItems.length : null, (next) => {
          if (next === tab) return;
          tab = next;
          renderTabs();
          renderBody();
          requestAnimationFrame(() => tabsSlot.querySelector<HTMLElement>('[aria-selected="true"]')?.focus());
        }),
      );
      body.setAttribute('aria-labelledby', tab === 'all' ? 'admin-tab-all' : 'admin-tab-hot');
    }

    function renderBody(): void {
      addButton.hidden = tab !== 'all';
      if (tab === 'all') paintAll();
      else paintHot();
    }

    function paintAll(): void {
      const searchInput = el('input', {
        class: 'input',
        dataset: { focusKey: 'search' },
        attrs: {
          type: 'search',
          name: 'q',
          value: listQuery,
          placeholder: 'Cari SKU…',
          'aria-label': 'Cari SKU',
          autocomplete: 'off',
        },
      });
      const categories = allResult?.categories ?? [];
      const select = el(
        'select',
        { class: 'input admin-select', dataset: { focusKey: 'category' }, attrs: { 'aria-label': 'Filter kategori' } },
        el('option', { text: 'Semua kategori', attrs: { value: '' } }),
        ...categories.map((name) => el('option', { text: name, attrs: { value: name, selected: name === listCategory } })),
      );
      select.addEventListener('change', () => {
        listCategory = select.value;
        listPage = 1;
        pendingFocus = 'category';
        void loadAll();
      });
      const form = el(
        'form',
        {
          class: 'admin-toolbar',
          attrs: { role: 'search' },
          on: {
            submit: (event) => {
              event.preventDefault();
              listQuery = searchInput.value.trim();
              listPage = 1;
              pendingFocus = 'search';
              void loadAll();
            },
          },
        },
        el('div', { class: 'search-box' }, icon('search', 18), searchInput),
        select,
        button('Cari', 'secondary', { class: 'btn--compact', attrs: { type: 'submit' } }),
      );
      const listSlot = el('div', {}, skeletonCard(3));
      const pagerSlot = el('div', { class: 'pager-slot' });
      body.replaceChildren(
        el(
          'div',
          { class: 'section section--first' },
          form,
          el('div', { class: 'sku-count', attrs: { 'aria-live': 'polite' } }),
          listSlot,
          pagerSlot,
        ),
      );
      const count = body.querySelector('.sku-count');
      const request = ++listRequest;
      void (async () => {
        try {
          const result = await api.adminSkus({
            page: listPage,
            q: listQuery,
            category: listCategory,
          });
          if (request !== listRequest) return;
          allResult = result;
          renderTabs();
          const categoriesNow = result.categories;
          const current = select.value;
          select.replaceChildren(
            el('option', { text: 'Semua kategori', attrs: { value: '' } }),
            ...categoriesNow.map((name) => el('option', { text: name, attrs: { value: name, selected: name === current } })),
          );
          if (count) count.textContent = `${result.total.toLocaleString('id-ID')} SKU · halaman ${result.page} dari ${result.totalPages}`;
          if (result.items.length === 0) {
            listSlot.replaceChildren(
              emptyState(
                'SKU tidak ditemukan',
                listQuery || listCategory ? 'Tidak ada SKU yang cocok dengan filter ini.' : 'Tambahkan SKU pertama.',
                listQuery || listCategory
                  ? button('Hapus filter', 'secondary', {
                      on: {
                        click: () => {
                          listQuery = '';
                          listCategory = '';
                          listPage = 1;
                          paintAll();
                        },
                      },
                    })
                  : button('Tambah SKU', 'primary', { on: { click: () => openSkuDialog() } }),
              ),
            );
            pagerSlot.replaceChildren();
            focusPending();
            return;
          }
          listSlot.replaceChildren(
            el(
              'div',
              { class: 'sku-list' },
              el(
                'div',
                { class: 'sku-row sku-row--head sku-row--admin', attrs: { 'aria-hidden': 'true' } },
                el('span', { text: 'SKU' }),
                el('span', { text: 'Kategori' }),
                el('span', { text: 'Masa aktif / kuota' }),
                el('span', { text: 'Harga' }),
                el('span', { text: 'Aksi' }),
              ),
              ...result.items.map(adminRow),
            ),
          );
          renderAdminPager(result, pagerSlot);
          focusPending();
        } catch (err) {
          if (request !== listRequest) return;
          if (count) count.textContent = '';
          if (!handleAuthError(err, 'SKU gagal dimuat.')) {
            listSlot.replaceChildren(errorState('SKU gagal dimuat', errorText(err, 'Coba lagi.'), () => paintAll()));
          }
          focusPending();
        }
      })();
    }

    function adminRow(item: SkuView): HTMLElement {
      return el(
        'div',
        { class: 'sku-row sku-row--admin' },
        el(
          'div',
          { class: 'sku-row__main' },
          el('span', { class: 'sku-row__name', text: item.name }),
          el('span', { class: 'sku-row__code mono', text: item.code }),
        ),
        el('div', { class: 'sku-row__meta', text: [item.category, item.subcategory].filter(Boolean).join(' · ') }),
        el('div', { class: 'sku-row__terms', text: [item.validity, item.quota].filter(Boolean).join(' · ') || 'Tanpa masa aktif' }),
        el('div', { class: 'sku-row__price', text: item.priceLabel }),
        el(
          'div',
          { class: 'row-actions' },
          iconAction('pencil', `Ubah ${item.name}`, () => openSkuDialog(item)),
          iconAction('trash', `Hapus ${item.name}`, () => void removeSku(item), true),
        ),
      );
    }

    function renderAdminPager(result: SkuPageView, slot: HTMLElement): void {
      const previous = button('Sebelumnya', 'secondary', {
        class: 'btn--compact pager__btn',
        dataset: { focusKey: 'prev' },
        on: {
          click: () => {
            listPage = result.page - 1;
            pendingFocus = 'prev';
            void loadAll();
          },
        },
      });
      previous.prepend(icon('chevron-left', 16));
      previous.disabled = result.page <= 1;
      const next = button('Berikutnya', 'secondary', {
        class: 'btn--compact pager__btn',
        dataset: { focusKey: 'next' },
        on: {
          click: () => {
            listPage = result.page + 1;
            pendingFocus = 'next';
            void loadAll();
          },
        },
      });
      next.append(icon('chevron-right', 16));
      next.disabled = result.page >= result.totalPages;
      slot.replaceChildren(
        el(
          'nav',
          { class: 'pager', attrs: { 'aria-label': 'Halaman All SKU admin' } },
          previous,
          el('span', { class: 'pager__status', text: `Halaman ${result.page} dari ${result.totalPages}` }),
          next,
        ),
      );
    }

    async function loadAll(): Promise<void> {
      paintAll();
    }

    function paintHot(): void {
      const hotListSlot = el('div', { attrs: { tabindex: -1 } }, skeletonCard(3));
      const hotErrorSlot = el('div');
      const resultsSlot = el('div', { class: 'hot-add__results' });
      const searchInput = el('input', {
        class: 'input',
        attrs: {
          type: 'search',
          name: 'hot-q',
          placeholder: 'Cari SKU…',
          'aria-label': 'Cari SKU untuk Hot SKU',
          autocomplete: 'off',
        },
      });
      const searchForm = el(
        'form',
        {
          class: 'admin-toolbar',
          attrs: { role: 'search' },
          on: {
            submit: (event) => {
              event.preventDefault();
              void searchCandidates(searchInput.value.trim());
            },
          },
        },
        el('div', { class: 'search-box' }, icon('search', 18), searchInput),
        button('Cari', 'secondary', { class: 'btn--compact', attrs: { type: 'submit' } }),
      );
      body.replaceChildren(
        el(
          'div',
          { class: 'section section--first stack' },
          notice('info', 'Urutan di sini menentukan urutan Hot SKU di halaman All SKU.', 'info'),
          hotErrorSlot,
          hotListSlot,
          el(
            'section',
            { class: 'card card--pad stack hot-add' },
            el('div', { class: 'stack stack--sm' }, el('h2', { class: 'card-title', text: 'Tambah ke Hot SKU' }), el('p', { class: 'small muted', text: 'Cari SKU yang belum panas, lalu tambahkan.' })),
            searchForm,
            resultsSlot,
          ),
        ),
      );
      void loadHot();

      async function loadHot(): Promise<void> {
        hotListSlot.replaceChildren(skeletonCard(3));
        try {
          const result = await api.adminHot();
          hotItems = result.items;
          hotLoaded = true;
          renderTabs();
          renderHotList();
        } catch (err) {
          if (!handleAuthError(err, 'Hot SKU gagal dimuat.')) {
            hotListSlot.replaceChildren(errorState('Hot SKU gagal dimuat', errorText(err, 'Coba lagi.'), () => void loadHot()));
          }
        }
      }

      function renderHotList(): void {
        if (hotItems.length === 0) {
          hotListSlot.replaceChildren(
            emptyState('Belum ada Hot SKU', 'Cari SKU di bawah untuk menambahkan yang pertama.'),
          );
          return;
        }
        hotListSlot.replaceChildren(
          el(
            'div',
            { class: 'hot-list' },
            ...hotItems.map((item, index) =>
              el(
                'div',
                { class: 'hot-row' },
                el('span', { class: 'hot-rank mono', text: String(index + 1) }),
                el(
                  'div',
                  { class: 'hot-row__body' },
                  el('span', { class: 'sku-row__name', text: item.name }),
                  el('span', { class: 'sku-row__code mono', text: item.code }),
                ),
                el('span', { class: 'sku-row__price', text: item.priceLabel }),
                el(
                  'div',
                  { class: 'row-actions' },
                  iconAction('chevron-up', `Naikkan ${item.name}`, () => void move(index, -1), false, index === 0),
                  iconAction('chevron-down', `Turunkan ${item.name}`, () => void move(index, 1), false, index === hotItems.length - 1),
                  iconAction('trash', `Keluarkan ${item.name} dari Hot SKU`, () => void saveHot(hotItems.filter((row) => row.code !== item.code).map((row) => row.code)), true),
                ),
              ),
            ),
          ),
        );
      }

      async function saveHot(codes: string[]): Promise<void> {
        if (hotBusy) return;
        hotBusy = true;
        hotListSlot.classList.add('is-busy');
        try {
          hotErrorSlot.replaceChildren();
          const result = await api.adminSetHot(codes);
          hotItems = result.items;
          hotLoaded = true;
          renderTabs();
          renderHotList();
          hotListSlot.focus({ preventScroll: true });
          await searchCandidates(searchInput.value.trim());
          toast('Hot SKU diperbarui.', 'success');
        } catch (err) {
          if (!handleAuthError(err, 'Hot SKU gagal disimpan.')) {
            hotErrorSlot.replaceChildren(notice('danger', errorText(err, 'Hot SKU gagal disimpan.'), 'alert-circle'));
            await loadHot();
          }
        } finally {
          hotBusy = false;
          hotListSlot.classList.remove('is-busy');
        }
      }

      async function move(index: number, direction: -1 | 1): Promise<void> {
        const target = index + direction;
        if (target < 0 || target >= hotItems.length) return;
        const codes = hotItems.map((item) => item.code);
        const [moved] = codes.splice(index, 1);
        if (!moved) return;
        codes.splice(target, 0, moved);
        await saveHot(codes);
      }

      async function searchCandidates(needle: string): Promise<void> {
        if (!needle) {
          resultsSlot.replaceChildren(el('p', { class: 'small muted', text: 'Ketik nama atau kode SKU untuk mencari.' }));
          return;
        }
        const request = ++candidateRequest;
        resultsSlot.replaceChildren(el('div', { class: 'skeleton skeleton--block' }));
        try {
          const result = await api.adminSkus({ q: needle, hot: false, pageSize: 6 });
          if (request !== candidateRequest) return;
          const items = result.items.filter((item) => !hotItems.some((hot) => hot.code === item.code));
          if (items.length === 0) {
            resultsSlot.replaceChildren(el('p', { class: 'small muted', text: 'Tidak ada SKU yang cocok atau semuanya sudah panas.' }));
            return;
          }
          resultsSlot.replaceChildren(
            ...items.map((item) =>
              el(
                'div',
                { class: 'hot-candidate' },
                el(
                  'div',
                  { class: 'hot-row__body' },
                  el('span', { class: 'sku-row__name', text: item.name }),
                  el('span', { class: 'sku-row__code mono', text: `${item.code} · ${item.priceLabel}` }),
                ),
                button('Tambah', 'secondary', {
                  class: 'btn--compact',
                  on: { click: () => void saveHot([...hotItems.map((row) => row.code), item.code]) },
                }),
              ),
            ),
          );
        } catch (err) {
          if (request !== candidateRequest) return;
          if (!handleAuthError(err, 'Pencarian SKU gagal.')) {
            resultsSlot.replaceChildren(errorState('Pencarian gagal', errorText(err, 'Coba lagi.'), () => void searchCandidates(needle)));
          }
        }
      }

      resultsSlot.replaceChildren(el('p', { class: 'small muted', text: 'Ketik nama atau kode SKU untuk mencari.' }));
    }

    function openSkuDialog(item?: SkuView): void {
      const editing = item !== undefined;
      const dialog = el('dialog', {
        class: 'dialog--wide',
        attrs: { 'aria-labelledby': 'sku-dialog-title' },
      });
      const codeInput = textInput('code', item?.code ?? '', { required: true, placeholder: 'KODE_SKU' });
      const nameInput = textInput('name', item?.name ?? '', { required: true });
      const categoryInput = textInput('category', item?.category ?? '', { required: true });
      const subcategoryInput = textInput('subcategory', item?.subcategory ?? '');
      const priceInput = el('input', {
        class: 'input',
        attrs: { type: 'number', name: 'price', value: item?.price ?? 0, min: 0, step: 1, required: true, inputmode: 'numeric' },
      });
      const validityInput = textInput('validity', item?.validity ?? '', { placeholder: '7 Hari' });
      const quotaInput = textInput('quota', item?.quota ?? '', { placeholder: '10 GB' });
      const packTypeInput = textInput('packType', item?.packType ?? '0', { placeholder: '0' });
      const addonInput = el('input', { attrs: { type: 'checkbox', name: 'addon', checked: item?.addon ?? false } });
      const recurringInput = el('input', { attrs: { type: 'checkbox', name: 'recurring', checked: item?.recurring ?? false } });
      const errorSlot = el('div');
      const closeWarningSlot = el('div');
      let saving = false;
      let allowClose = false;
      let warningShown = false;

      function values(): SkuInput {
        return {
          code: codeInput.value.trim(),
          name: nameInput.value.trim(),
          category: categoryInput.value.trim(),
          subcategory: subcategoryInput.value.trim(),
          price: Number(priceInput.value),
          validity: validityInput.value.trim(),
          quota: quotaInput.value.trim(),
          packType: packTypeInput.value.trim(),
          addon: addonInput.checked,
          recurring: recurringInput.checked,
          purchaseModes: item?.purchaseModes ?? '',
        };
      }

      const original = JSON.stringify(values());
      const isDirty = (): boolean => JSON.stringify(values()) !== original;
      const closeButton = iconAction('x', 'Tutup dialog', () => requestClose());
      const cancel = button('Batal', 'secondary', { on: { click: () => requestClose() } });
      const submit = button(editing ? 'Simpan perubahan' : 'Tambah SKU', 'primary', { attrs: { type: 'submit' } });

      function requestClose(): void {
        if (saving) return;
        if (!isDirty()) {
          allowClose = true;
          dialog.close();
          return;
        }
        if (!warningShown) {
          warningShown = true;
          closeWarningSlot.replaceChildren(
            notice('warning', 'Perubahan belum disimpan.', 'alert-circle'),
            el(
              'div',
              { class: 'dialog__actions' },
              button('Lanjutkan edit', 'secondary', {
                on: {
                  click: () => {
                    warningShown = false;
                    closeWarningSlot.replaceChildren();
                  },
                },
              }),
              button('Tutup tanpa simpan', 'danger', {
                on: {
                  click: () => {
                    allowClose = true;
                    dialog.close();
                  },
                },
              }),
            ),
          );
        }
        closeWarningSlot.querySelector<HTMLButtonElement>('button')?.focus();
      }

      const form = el(
        'form',
        { class: 'dialog__body' },
        el(
          'div',
          { class: 'dialog__head' },
          el('h2', { class: 'dialog__title', text: editing ? 'Ubah SKU' : 'Tambah SKU', attrs: { id: 'sku-dialog-title' } }),
          closeButton,
        ),
        el(
          'div',
          { class: 'form-grid' },
          field('Kode SKU', codeInput, 'Huruf, angka, garis bawah, dan strip.', !editing),
          field('Nama SKU', nameInput, undefined, !editing),
          field('Kategori', categoryInput, 'Contoh: Internet, Add On.'),
          field('Subkategori', subcategoryInput, 'Contoh: Combo, Unlimited.'),
          field('Harga (Rp)', priceInput),
          field('Masa aktif', validityInput),
          field('Kuota', quotaInput),
          field('Tipe paket', packTypeInput),
          el(
            'div',
            { class: 'field field--wide' },
            el('span', { class: 'field__label', text: 'Penanda' }),
            el('div', { class: 'check-row' },
              el('label', { class: 'check' }, addonInput, el('span', { text: 'Add-on' })),
              el('label', { class: 'check' }, recurringInput, el('span', { text: 'Berulang' })),
            ),
          ),
        ),
        el('div', { class: 'dialog__footer' }, errorSlot, closeWarningSlot, el('div', { class: 'dialog__actions' }, cancel, submit)),
      );
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (saving) return;
        errorSlot.replaceChildren();
        closeWarningSlot.replaceChildren();
        warningShown = false;
        const input = values();
        saving = true;
        cancel.disabled = true;
        closeButton.disabled = true;
        setBusy(submit, true);
        try {
          if (editing) await api.adminUpdateSku(item.code, input);
          else await api.adminCreateSku(input);
          allowClose = true;
          dialog.close();
          toast(editing ? 'SKU diperbarui.' : 'SKU ditambahkan.', 'success');
          listPage = 1;
          paintAll();
        } catch (err) {
          const message = notice('danger', errorText(err, 'SKU gagal disimpan.'), 'alert-circle');
          errorSlot.replaceChildren(message);
          errorSlot.scrollIntoView({ block: 'nearest' });
        } finally {
          saving = false;
          cancel.disabled = false;
          closeButton.disabled = false;
          setBusy(submit, false);
        }
      });
      dialog.addEventListener('close', () => {
        if (allowClose) dialog.remove();
      });
      dialog.addEventListener('cancel', (event) => {
        event.preventDefault();
        requestClose();
      });
      append(dialog, form);
      document.body.appendChild(dialog);
      dialog.showModal();
      (editing ? nameInput : codeInput).focus();
    }

    async function removeSku(item: SkuView): Promise<void> {
      if (deleting) return;
      deleting = item.code;
      document.querySelectorAll<HTMLButtonElement>('.sku-row--admin button[aria-label^="Hapus "]').forEach((button) => {
        button.disabled = true;
      });
      const confirmed = await confirmAction({
        title: 'Hapus SKU?',
        body: `${item.name} (${item.code}) dihapus dari All SKU dan Hot SKU. Tindakan ini tidak bisa dibatalkan.`,
        confirmLabel: 'Hapus SKU',
        danger: true,
      });
      if (!confirmed) {
        deleting = null;
        document.querySelectorAll<HTMLButtonElement>('.sku-row--admin button[aria-label^="Hapus "]').forEach((button) => {
          button.disabled = false;
        });
        return;
      }
      try {
        await api.adminDeleteSku(item.code);
        hotItems = hotItems.filter((row) => row.code !== item.code);
        hotLoaded = true;
        renderTabs();
        toast('SKU dihapus.', 'success');
        paintAll();
      } catch (err) {
        if (!handleAuthError(err, 'SKU gagal dihapus.')) toast(errorText(err, 'SKU gagal dihapus.'), 'danger');
      } finally {
        deleting = null;
      }
    }

    renderTabs();
    renderBody();
    void (async () => {
      try {
        hotItems = (await api.adminHot()).items;
        hotLoaded = true;
        renderTabs();
      } catch (err) {
        handleAuthError(err, 'Hot SKU gagal dimuat.');
      }
    })();
  }

  async function boot(): Promise<void> {
    paintLoading();
    try {
      session = await api.adminSession();
      if (session.authenticated) paintDashboard();
      else paintLogin();
    } catch (err) {
      main.replaceChildren(
        pageHead('Dashboard admin', 'Status admin tidak bisa dibaca.'),
        errorState('Gagal memuat status admin', errorText(err, 'Coba lagi.'), () => void boot()),
      );
    }
  }

  void boot();
  return shell;
}
