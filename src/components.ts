import type { AppState } from './lib/store';
import { currentTheme, toggleTheme } from './lib/store';
import type { HistoryItem, PackageView, SkuView } from '../shared/types';
import { append, button, el } from './lib/dom';
import { icon } from './lib/icons';
import { formatDateTime, formatMdn, initials } from './lib/format';
import type { IconName } from './lib/icons';

export function brand(demo: boolean, large = false): HTMLElement {
  return el(
    'a',
    { class: `brand${large ? ' brand--lg' : ''}`, attrs: { href: '/', 'aria-label': '©Gavinka Channel X Verys²², ke beranda' } },
    el('span', { class: 'brand__mark', attrs: { 'aria-hidden': 'true' } }),
    el('span', { text: '©Gavinka Channel X Verys²²' }),
    demo ? el('span', { class: 'demo-chip', text: 'demo' }) : null,
  );
}

function navLink(href: string, label: string, active: string): HTMLAnchorElement {
  const current = active === href;
  return el('a', {
    class: 'nav__link',
    text: label,
    attrs: { href, ...(current ? { 'aria-current': 'page' } : {}) },
  });
}

export function socialLinks(): HTMLElement {
  return el(
    'div',
    { class: 'social-links' },
    el('a', {
      class: 'icon-btn',
      attrs: { href: 'https://t.me/veri77', target: '_blank', rel: 'noopener noreferrer', 'aria-label': 'Telegram', title: 'Telegram' },
    }, icon('telegram')),
    el('a', {
      class: 'icon-btn',
      attrs: { href: 'https://github.com/veriramadan', target: '_blank', rel: 'noopener noreferrer', 'aria-label': 'GitHub', title: 'GitHub' },
    }, icon('github')),
  );
}

export function topbar(state: AppState, active: string, onLogout: () => void): HTMLElement {
  const theme = currentTheme();
  return el(
    'header',
    { class: 'topbar' },
    el(
      'div',
      { class: 'topbar__inner' },
      brand(state.config.demo),
      el(
        'nav',
        { class: 'nav', attrs: { 'aria-label': 'Navigasi utama' } },
        navLink('/', 'Beranda', active),
        navLink('/paket', 'Paket', active),
        navLink('/sku', 'All SKU', active),
        navLink('/poin', 'Poin', active),
        navLink('/riwayat', 'Riwayat', active),
      ),
      el(
        'div',
        { class: 'topbar__actions' },
        socialLinks(),
        el('button', {
          class: 'icon-btn',
          attrs: { type: 'button', 'aria-label': theme === 'dark' ? 'Ganti ke mode terang' : 'Ganti ke mode gelap', title: 'Ganti tema' },
          on: {
            click: (event) => {
              const next = toggleTheme();
              const btn = event.currentTarget;
              if (btn instanceof HTMLButtonElement) {
                btn.replaceChildren(icon(next === 'dark' ? 'sun' : 'moon'));
                btn.setAttribute('aria-label', next === 'dark' ? 'Ganti ke mode terang' : 'Ganti ke mode gelap');
              }
            },
          },
        }, icon(theme === 'dark' ? 'sun' : 'moon')),
        el(
          'a',
          { class: 'account-chip', attrs: { href: '/akun', 'aria-label': `Akun ${formatMdn(state.session.mdn)}` } },
          el('span', { class: 'account-chip__avatar', text: initials(state.session.mdn) }),
          el('span', { class: 'account-chip__label', text: formatMdn(state.session.mdn) }),
        ),
        el('button', {
          class: 'icon-btn',
          attrs: { type: 'button', 'aria-label': 'Keluar', title: 'Keluar' },
          on: { click: onLogout },
        }, icon('log-out')),
      ),
    ),
  );
}

function bottomLink(href: string, label: string, iconName: IconName, active: string): HTMLAnchorElement {
  return el(
    'a',
    {
      class: 'bottom-nav__link',
      attrs: { href, ...(active === href ? { 'aria-current': 'page' } : {}) },
    },
    icon(iconName, 20),
    el('span', { text: label }),
  );
}

export function bottomNav(active: string): HTMLElement {
  return el(
    'nav',
    { class: 'bottom-nav', attrs: { 'aria-label': 'Navigasi bawah' } },
    el(
      'div',
      { class: 'bottom-nav__inner' },
      bottomLink('/', 'Beranda', 'wallet', active),
      bottomLink('/paket', 'Paket', 'package', active),
      bottomLink('/sku', 'All SKU', 'layers', active),
      bottomLink('/poin', 'Poin', 'gift', active),
      bottomLink('/riwayat', 'Riwayat', 'history', active),
      bottomLink('/akun', 'Akun', 'user', active),
    ),
  );
}

export function footer(): HTMLElement {
  return el(
    'footer',
    { class: 'app-footer' },
    '© 2026 smatpren',
  );
}

export function shell(view: HTMLElement, state: AppState, active: string, onLogout: () => void): HTMLElement {
  return el('div', { class: 'app-shell' }, topbar(state, active, onLogout), view, footer(), bottomNav(active));
}

export function themeButton(): HTMLButtonElement {
  const btn = el(
    'button',
    {
      class: 'icon-btn',
      attrs: { type: 'button', 'aria-label': currentTheme() === 'dark' ? 'Ganti ke mode terang' : 'Ganti ke mode gelap' },
      on: {
        click: () => {
          const next = toggleTheme();
          btn.replaceChildren(icon(next === 'dark' ? 'sun' : 'moon'));
          btn.setAttribute('aria-label', next === 'dark' ? 'Ganti ke mode terang' : 'Ganti ke mode gelap');
        },
      },
    },
    icon(currentTheme() === 'dark' ? 'sun' : 'moon'),
  );
  return btn;
}

export function pageHead(title: string, sub?: string, action?: HTMLElement): HTMLElement {
  return el(
    'div',
    { class: 'page-head' },
    el(
      'div',
      { class: action ? 'page-head__row' : undefined },
      el('h1', { class: 'page-title', text: title }),
      action ?? null,
    ),
    sub ? el('p', { class: 'page-sub', text: sub }) : null,
  );
}

export function demoNotice(): HTMLElement {
  return notice('accent', 'Mode demo aktif. Tidak ada pulsa atau uang nyata yang dipotong.', 'info');
}

export function notice(kind: 'info' | 'success' | 'warning' | 'danger' | 'accent', message: string, iconName: IconName = 'info'): HTMLElement {
  return el(
    'div',
    {
      class: `notice${kind === 'info' ? '' : ` notice--${kind}`}`,
      attrs: kind === 'danger' || kind === 'warning' ? { role: 'alert' } : { role: 'status' },
    },
    el('span', { class: 'notice__icon' }, icon(iconName, 17)),
    el('span', { text: message }),
  );
}

export function statusChip(label: string, kind: 'success' | 'pending' | 'failed' | 'neutral' = 'neutral'): HTMLElement {
  return el('span', {
    class: `status-chip${kind === 'neutral' ? '' : ` status-chip--${kind}`}`,
    text: label,
  });
}

export function packageCard(pkg: PackageView): HTMLAnchorElement {
  return el(
    'a',
    {
      class: 'package-card',
      attrs: { href: `/checkout?code=${encodeURIComponent(pkg.code)}`, 'aria-label': `${pkg.name}, ${pkg.priceLabel}` },
    },
    el(
      'div',
      { class: 'package-card__top' },
      el('span', { class: 'package-card__name', text: pkg.name }),
      pkg.validity ? el('span', { class: 'package-card__validity', text: pkg.validity }) : null,
    ),
    el('p', { class: 'package-card__quota', text: pkg.quota || pkg.benefits[0]?.value || 'Paket data' }),
    el(
      'div',
      { class: 'package-card__foot' },
      el('span', { class: 'price', text: pkg.priceLabel }),
      el('span', { class: 'package-card__cta' }, 'Pilih', icon('chevron-right', 15)),
    ),
  );
}

export function skuCard(item: SkuView): HTMLAnchorElement {
  const terms = [item.validity, item.quota].filter(Boolean).join(' · ') || item.subcategory || 'Katalog SKU';
  return el(
    'a',
    {
      class: 'sku-card',
      attrs: { href: `/checkout?code=${encodeURIComponent(item.code)}`, 'aria-label': `${item.name}, ${item.priceLabel}. Beli` },
    },
    el(
      'div',
      { class: 'sku-card__top' },
      el('span', { class: 'sku-card__name', text: item.name }),
      el('span', { class: 'sku-card__category', text: item.category }),
    ),
    el('p', { class: 'sku-card__meta', text: terms }),
    el(
      'div',
      { class: 'sku-card__foot' },
      el('span', { class: 'price', text: item.priceLabel }),
      el('span', { class: 'sku-card__code mono', text: item.code }),
    ),
  );
}

export function historyRows(items: HistoryItem[]): HTMLElement {
  return el(
    'div',
    { class: 'history' },
    ...items.map((item) =>
      el(
        'div',
        { class: 'history__row' },
        el(
          'div',
          { class: 'stack stack--sm' },
          el('span', { class: 'history__title', text: item.title }),
          el('span', {
            class: 'history__meta',
            text: [item.subtitle, item.date ? formatDateTime(item.date) : ''].filter(Boolean).join(' · '),
          }),
        ),
        el(
          'div',
          { class: 'history__amount' },
          item.amountLabel || '—',
          el(
            'div',
            {},
            statusChip(
              item.status === 'success'
                ? 'Berhasil'
                : item.status === 'pending'
                  ? 'Menunggu'
                  : item.status === 'failed'
                    ? 'Gagal'
                    : 'Tanpa status',
              item.status === 'success'
                ? 'success'
                : item.status === 'pending'
                  ? 'pending'
                  : item.status === 'failed'
                    ? 'failed'
                    : 'neutral',
            ),
          ),
        ),
      ),
    ),
  );
}

export function emptyState(title: string, copy: string, action?: HTMLElement): HTMLElement {
  return el(
    'div',
    { class: 'empty-state' },
    el('div', { class: 'empty-state__title', text: title }),
    el('p', { text: copy }),
    action ?? null,
  );
}

export function errorState(title: string, message: string, action?: HTMLElement | (() => void)): HTMLElement {
  const resolved =
    typeof action === 'function'
      ? button('Coba lagi', 'secondary', { class: 'btn--compact', on: { click: action } })
      : action ?? null;
  return el(
    'div',
    { class: 'error-state', attrs: { role: 'alert' } },
    el('div', { class: 'error-state__title', text: title }),
    el('p', { text: message }),
    resolved,
  );
}

export function skeletonCard(lines = 3): HTMLElement {
  return el(
    'div',
    { class: 'card card--pad stack' },
    el('div', { class: 'skeleton skeleton--title' }),
    ...Array.from({ length: lines }, (_, index) => el('div', { class: 'skeleton skeleton--text', style: { width: `${88 - index * 12}%` } })),
  );
}

export function fieldError(message: string | null): HTMLElement | null {
  return message ? el('span', { class: 'field__error', text: message, attrs: { role: 'alert' } }) : null;
}

export function copyButton(value: string, label = 'Salin'): HTMLButtonElement {
  const btn = button(label, 'secondary', { class: 'btn--compact' });
  btn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(value);
      btn.querySelector('.btn__label')!.textContent = 'Tersalin';
      window.setTimeout(() => {
        btn.querySelector('.btn__label')!.textContent = label;
      }, 1600);
    } catch {
      toast('Tidak bisa menyalin. Pilih teksnya manual.', 'danger');
    }
  });
  return btn;
}

export function toast(message: string, kind: 'info' | 'success' | 'danger' = 'info'): void {
  const region = document.getElementById('toast-region');
  if (!region) return;
  const node = el('div', {
    class: `toast${kind === 'info' ? '' : ` toast--${kind}`}`,
    text: message,
    attrs: { role: kind === 'danger' ? 'alert' : 'status' },
  });
  append(region, node);
  window.setTimeout(() => node.remove(), 4200);
}

export interface ConfirmOptions {
  title: string;
  body: string | Node;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
}

export function confirmAction(options: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    const dialog = el('dialog', { attrs: { 'aria-labelledby': 'confirm-title' } });
    let settled = false;
    const finish = (value: boolean) => {
      if (settled) return;
      settled = true;
      dialog.close();
      dialog.remove();
      resolve(value);
    };
    const cancel = button(options.cancelLabel ?? 'Batal', 'secondary');
    const confirm = button(options.confirmLabel, options.danger ? 'danger' : 'primary');
    cancel.addEventListener('click', () => finish(false));
    confirm.addEventListener('click', () => finish(true));
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      finish(false);
    });
    append(
      dialog,
      el(
        'div',
        { class: 'dialog__body' },
        el('h2', { class: 'dialog__title', text: options.title, attrs: { id: 'confirm-title' } }),
        typeof options.body === 'string' ? el('p', { class: 'dialog__copy', text: options.body }) : options.body,
        el('div', { class: 'dialog__actions' }, cancel, confirm),
      ),
    );
    document.body.appendChild(dialog);
    dialog.showModal();
    (options.danger ? cancel : confirm).focus();
  });
}

