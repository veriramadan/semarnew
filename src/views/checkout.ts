import type {
  PaymentMethodId,
  PaymentStatusView,
  PulsaResultView,
  QrisOrderView,
  QuoteView,
} from '../../shared/types';
import { api, ApiError } from '../lib/api';
import { append, button, el, linkButton, setBusy } from '../lib/dom';
import { formatRp } from '../lib/format';
import { icon } from '../lib/icons';
import { currentRoute, navigate } from '../lib/router';
import { getState } from '../lib/store';
import {
  confirmAction,
  copyButton,
  demoNotice,
  errorState,
  notice,
  pageHead,
  skeletonCard,
  statusChip,
} from '../components';

function errorMessage(err: unknown): string {
  return err instanceof ApiError ? err.message : 'Permintaan tidak bisa diproses.';
}

function errorRaw(err: unknown): unknown {
  if (!(err instanceof ApiError)) return undefined;
  const details = err.details;
  return details && typeof details === 'object' && 'raw' in details ? (details as { raw?: unknown }).raw : undefined;
}

function prettyJson(raw: unknown): string {
  if (typeof raw === 'string') {
    try {
      return JSON.stringify(JSON.parse(raw), null, 2);
    } catch {
      return raw;
    }
  }
  try {
    return JSON.stringify(raw, null, 2) ?? String(raw);
  } catch {
    return String(raw);
  }
}

function rawPanel(raw: unknown): HTMLElement | null {
  if (raw === undefined || raw === null) return null;
  const text = prettyJson(raw);
  return el(
    'section',
    { class: 'raw-response', attrs: { 'aria-label': 'Respons SmartFren' } },
    el(
      'div',
      { class: 'raw-response__head' },
      el('h3', { class: 'raw-response__title', text: 'Respons SmartFren' }),
      copyButton(text, 'Salin JSON'),
    ),
    el('pre', {}, el('code', { text })),
  );
}

function countdown(expiresAt: string | null): string {
  if (!expiresAt) return 'Selesaikan pembayaran';
  const diff = Date.parse(expiresAt) - Date.now();
  if (Number.isNaN(diff) || diff <= 0) return 'Kedaluwarsa';
  const total = Math.floor(diff / 1000);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')} tersisa`;
}

function methodIcon(id: PaymentMethodId): 'wallet' | 'qr' {
  return id === 'pulsa' ? 'wallet' : 'qr';
}

export function renderCheckout(): HTMLElement {
  const state = getState();
  const code = currentRoute().query.get('code') ?? '';
  const root = el('main', { class: 'page' });
  const content = el('div');
  let quote: QuoteView | null = null;
  let selected: PaymentMethodId = 'pulsa';
  let busy = false;
  let error: string | null = null;
  let errorRawBody: unknown = undefined;
  let order: QrisOrderView | null = null;
  let pulsaResult: PulsaResultView | null = null;
  let pollTimer: number | null = null;
  let tickTimer: number | null = null;

  function stopTimers(): void {
    if (pollTimer !== null) window.clearInterval(pollTimer);
    if (tickTimer !== null) window.clearInterval(tickTimer);
    pollTimer = null;
    tickTimer = null;
  }

  function summaryCard(): HTMLElement {
    if (!quote) return el('div');
    const pkg = quote.package;
    return el(
      'section',
      { class: 'card checkout-summary' },
      el(
        'div',
        { class: 'summary-head' },
        el('h2', { class: 'summary-name', text: pkg.name }),
        el(
          'div',
          { class: 'summary-meta' },
          pkg.validity ? statusChip(pkg.validity) : null,
          pkg.category ? statusChip(pkg.category) : null,
        ),
        el('div', { class: 'summary-price' }, pkg.priceLabel, el('small', { text: 'total' })),
      ),
      pkg.benefits.length
        ? el(
            'ul',
            { class: 'benefit-list' },
            ...pkg.benefits.map((benefit) =>
              el(
                'li',
                { class: 'benefit' },
                icon('check', 16),
                el('span', {}, el('strong', { text: `${benefit.label}: ` }), benefit.value),
              ),
            ),
          )
        : pkg.description
          ? el('p', { class: 'small muted', text: pkg.description })
          : null,
      el(
        'div',
        { class: 'checkout-summary__foot' },
        el('span', { text: 'Nomor tujuan: ' + (state.session.mdn ?? '—') }),
        pkg.tncUrl
          ? el(
              'a',
              { class: 'section-link', attrs: { href: pkg.tncUrl, target: '_blank', rel: 'noopener noreferrer' } },
              'Syarat & ketentuan',
              icon('external-link', 14),
            )
          : null,
        el('span', { text: 'Harga dan ketersediaan final dikonfirmasi sebelum transaksi.' }),
      ),
    );
  }

  function methodRow(method: QuoteView['methods'][number]): HTMLButtonElement {
    return el(
      'button',
      {
        class: 'method',
        attrs: {
          type: 'button',
          role: 'radio',
          'aria-checked': String(selected === method.id),
          disabled: !method.enabled,
        },
        on: {
          click: () => {
            selected = method.id;
            error = null;
            errorRawBody = undefined;
            renderPayment();
          },
        },
      },
      el('span', { class: 'method__icon' }, icon(methodIcon(method.id), 20)),
      el(
        'span',
        { class: 'method__body' },
        el('span', { class: 'method__title', text: method.label }),
        el('span', { class: 'method__desc', text: method.description }),
        !method.enabled && method.reason ? el('span', { class: 'method__reason', text: method.reason }) : null,
      ),
      el(
        'span',
        { class: 'method__trailing' },
        method.id === 'pulsa' && method.balance !== null
          ? el('span', { class: 'method__balance', text: `Saldo ${formatRp(method.balance)}` })
          : el('span', { class: 'method__balance', text: method.id === 'qris' ? 'Instan' : '' }),
        el('span', { class: 'method__check', attrs: { 'aria-hidden': 'true' } }, icon('check', 14)),
      ),
    );
  }

  function selectedMethod(): QuoteView['methods'][number] | undefined {
    return quote?.methods.find((method) => method.id === selected);
  }

  async function confirmPulsa(): Promise<void> {
    if (!quote || busy) return;
    const method = selectedMethod();
    if (!method?.enabled) return;
    const after = method.balance !== null ? method.balance - quote.total : null;
    const remaining = after !== null && after >= 0 ? `, sisa setelah transaksi ${formatRp(after)}` : '';
    const body = el(
      'div',
      { class: 'stack' },
      el('p', { class: 'dialog__copy', text: `${quote.package.name} · ${quote.totalLabel}` }),
      el('p', {
        class: 'dialog__copy',
        text:
          method.balance !== null
            ? `Saldo pulsa saat ini ${formatRp(method.balance)}${remaining}.`
            : 'Saldo pulsa akan dipotong sesuai total transaksi.',
      }),
      state.config.demo
        ? notice('accent', 'Mode demo: tidak ada saldo nyata yang dipotong.', 'info')
        : notice('warning', 'Transaksi pulsa langsung memotong saldo dan tidak bisa dibatalkan.', 'alert-circle'),
    );
    const ok = await confirmAction({
      title: 'Potong pulsa?',
      body,
      confirmLabel: 'Ya, potong pulsa',
      cancelLabel: 'Batal',
      danger: true,
    });
    if (!ok || !quote) return;
    busy = true;
    error = null;
    errorRawBody = undefined;
    renderPayment();
    try {
      pulsaResult = await api.payPulsa(quote.package.code);
      busy = false;
      renderResult();
    } catch (err) {
      busy = false;
      error = errorMessage(err);
      errorRawBody = errorRaw(err);
      renderPayment();
    }
  }

  async function startQris(): Promise<void> {
    if (!quote || busy) return;
    busy = true;
    error = null;
    errorRawBody = undefined;
    renderPayment();
    try {
      order = await api.createQris(quote.package.code);
      busy = false;
      renderQris();
    } catch (err) {
      busy = false;
      error = errorMessage(err);
      errorRawBody = errorRaw(err);
      renderPayment();
    }
  }

  function actionButton(): HTMLButtonElement {
    const method = selectedMethod();
    const disabled = busy || !method?.enabled;
    const label = selected === 'pulsa' ? 'Bayar dengan pulsa' : 'Buat kode QRIS';
    const btn = button(label, 'primary', { class: 'btn--block', attrs: { type: 'button', disabled } });
    btn.addEventListener('click', () => {
      if (selected === 'pulsa') void confirmPulsa();
      else void startQris();
    });
    if (busy) setBusy(btn, true);
    return btn;
  }

  function paymentPanel(): HTMLElement {
    if (!quote) return el('div');
    const method = selectedMethod();
    return el(
      'section',
      { class: 'card payment-panel' },
      el(
        'div',
        { class: 'payment-panel__head' },
        el('h2', { class: 'payment-panel__title', text: 'Metode pembayaran' }),
        el('p', { class: 'small muted', text: 'Pilih satu metode. Detail transaksi akan dikonfirmasi lagi.' }),
      ),
      state.config.demo ? demoNotice() : null,
      error ? notice('danger', error, 'alert-circle') : null,
      error ? rawPanel(errorRawBody) : null,
      el(
        'div',
        { class: 'method-list', attrs: { role: 'radiogroup', 'aria-label': 'Metode pembayaran' } },
        ...quote.methods.map(methodRow),
      ),
      el(
        'div',
        { class: 'checkout-total' },
        el('span', { class: 'checkout-total__label', text: 'Total pembayaran' }),
        el('span', { class: 'checkout-total__value', text: quote.totalLabel }),
      ),
      !method?.enabled && method?.reason ? notice('warning', method.reason, 'alert-circle') : null,
      actionButton(),
    );
  }

  function renderPayment(): void {
    if (!quote) return;
    content.replaceChildren(el('div', { class: 'checkout-grid' }, summaryCard(), paymentPanel()));
  }

  function resultPanel(options: {
    kind: 'success' | 'danger';
    title: string;
    copy: string;
    facts?: Array<[string, string]>;
    actions: HTMLElement[];
    raw?: unknown;
  }): HTMLElement {
    return el(
      'section',
      { class: 'card result-panel' },
      el('span', { class: `result-icon${options.kind === 'danger' ? ' result-icon--danger' : ''}` }, icon(options.kind === 'danger' ? 'alert-circle' : 'circle-check', 24)),
      el('h2', { class: 'result-title', text: options.title }),
      el('p', { class: 'result-copy', text: options.copy }),
      state.config.demo ? notice('accent', 'Mode demo: hasil ini simulasi, bukan pembayaran nyata.', 'info') : null,
      options.facts?.length
        ? el('div', { class: 'fact-list' }, ...options.facts.map(([label, value]) => el('div', { class: 'fact-row' }, el('span', { class: 'fact-row__label', text: label }), el('span', { class: 'fact-row__value', text: value }))))
        : null,
      rawPanel(options.raw),
      el('div', { class: 'result-actions' }, ...options.actions),
    );
  }

  function backActions(retryLabel = 'Coba lagi'): HTMLElement[] {
    return [
      linkButton('/', 'Kembali ke beranda', 'primary'),
      button(retryLabel, 'secondary', {
        on: {
          click: () => {
            pulsaResult = null;
            order = null;
            error = null;
            errorRawBody = undefined;
            busy = false;
            renderPayment();
          },
        },
      }),
    ];
  }

  function renderResult(): void {
    if (!quote || !pulsaResult) return;
    const success = pulsaResult.status === 'success';
    content.replaceChildren(
      resultPanel({
        kind: success ? 'success' : 'danger',
        title: success ? 'Pembelian berhasil' : 'Pembelian belum berhasil',
        copy: pulsaResult.message,
        facts: [
          ['Paket', quote.package.name],
          ['Total', quote.totalLabel],
          ['Referensi', pulsaResult.reference],
          ...(pulsaResult.remainingBalance !== null ? [['Sisa pulsa', formatRp(pulsaResult.remainingBalance)] as [string, string]] : []),
        ],
        actions: backActions(success ? 'Beli lagi' : 'Coba lagi'),
        raw: pulsaResult.raw,
      }),
    );
  }

  async function checkStatus(manual = false): Promise<void> {
    if (!order) return;
    const statusLine = content.querySelector<HTMLElement>('[data-status-line]');
    if (manual && statusLine) statusLine.textContent = 'Memeriksa status…';
    try {
      const status: PaymentStatusView = await api.paymentStatus(order.reference);
      if (status.status === 'paid') {
        stopTimers();
        content.replaceChildren(
          resultPanel({
            kind: 'success',
            title: 'Pembayaran diterima',
            copy: 'QRIS sudah dibayar. Paket diproses oleh SmartFren.',
            facts: [
              ['Paket', quote?.package.name ?? '—'],
              ['Total', order.totalLabel],
              ['Referensi', order.reference],
            ],
            actions: [
              linkButton('/', 'Kembali ke beranda', 'primary'),
              linkButton('/riwayat', 'Lihat riwayat', 'secondary'),
            ],
            raw: status.raw,
          }),
        );
        return;
      }
      if (status.status === 'failed' || status.status === 'expired') {
        stopTimers();
        content.replaceChildren(
          resultPanel({
            kind: 'danger',
            title: status.status === 'expired' ? 'QRIS kedaluwarsa' : 'Pembayaran gagal',
            copy: status.message ?? 'Kode QRIS tidak lagi bisa dipakai. Buat kode baru untuk mencoba lagi.',
            facts: [
              ['Paket', quote?.package.name ?? '—'],
              ['Total', order.totalLabel],
              ['Referensi', order.reference],
            ],
            actions: backActions('Buat QR baru'),
            raw: status.raw,
          }),
        );
        return;
      }
      if (statusLine) statusLine.textContent = 'Menunggu pembayaran…';
    } catch (err) {
      if (statusLine) statusLine.textContent = errorMessage(err);
    }
  }

  function startTimers(): void {
    stopTimers();
    pollTimer = window.setInterval(() => {
      if (!root.isConnected) {
        stopTimers();
        return;
      }
      void checkStatus();
    }, 5000);
    tickTimer = window.setInterval(() => {
      if (!root.isConnected || !order) {
        stopTimers();
        return;
      }
      const target = content.querySelector<HTMLElement>('[data-countdown]');
      if (target) target.textContent = countdown(order.expiresAt);
    }, 1000);
  }

  function renderQris(): void {
    if (!quote || !order) return;
    const qr = order.qrImage
      ? el('img', {
          class: 'qr-image',
          attrs: { src: order.qrImage, alt: 'Kode QRIS pembayaran', loading: 'eager', referrerpolicy: 'no-referrer' },
        })
      : null;
    const openLink = order.redirectUrl
      ? el(
          'a',
          { class: 'btn btn--secondary btn--block', attrs: { href: order.redirectUrl, target: '_blank', rel: 'noopener noreferrer' } },
          'Buka halaman pembayaran',
          icon('external-link', 15),
        )
      : null;
    const status = el('span', { class: 'status-chip status-chip--pending', text: 'Menunggu pembayaran', attrs: { 'data-status-line': 'true' } });
    content.replaceChildren(
      el(
        'div',
        { class: 'checkout-grid' },
        summaryCard(),
        el(
          'section',
          { class: 'card qr-panel' },
          el(
            'div',
            { class: 'qr-panel__head' },
            el('h2', { class: 'payment-panel__title', text: 'Scan untuk membayar' }),
            el('p', { class: 'small muted', text: 'Pakai aplikasi bank atau e-wallet apa pun yang mendukung QRIS.' }),
          ),
          qr,
          !qr ? notice('warning', order.message ?? 'Gambar QR belum tersedia. Buka halaman pembayaran atau cek status transaksi.', 'alert-circle') : null,
          openLink,
          el('div', { class: 'summary-price' }, order.totalLabel, el('small', { text: 'total' })),
          el(
            'div',
            { class: 'qr-reference' },
            el('span', { text: 'Referensi pembayaran' }),
            el('code', { text: order.reference }),
          ),
          el('div', { class: 'cluster' }, copyButton(order.reference, 'Salin referensi'), status),
          el('p', { class: 'countdown' }, 'Berlaku ', el('strong', { text: countdown(order.expiresAt), attrs: { 'data-countdown': 'true' } })),
          order.demo ? notice('accent', 'Mode demo: QR ini tidak bisa dibayar dan akan berubah lunas otomatis setelah beberapa detik.', 'info') : null,
          button('Cek status', 'secondary', { class: 'btn--block', on: { click: () => void checkStatus(true) } }),
          rawPanel(order.raw),
        ),
      ),
    );
    startTimers();
  }

  async function load(): Promise<void> {
    stopTimers();
    if (!code) {
      content.replaceChildren(
        errorState('Paket belum dipilih', 'Buka katalog dan pilih paket yang ingin dibeli.', linkButton('/paket', 'Buka katalog', 'primary')),
      );
      return;
    }
    content.replaceChildren(el('div', { class: 'checkout-grid' }, skeletonCard(4), skeletonCard(3)));
    try {
      quote = await api.quote(code);
      if (!quote.methods.some((method) => method.id === selected && method.enabled)) {
        selected = quote.methods.find((method) => method.enabled)?.id ?? 'pulsa';
      }
      busy = false;
      error = null;
      errorRawBody = undefined;
      renderPayment();
    } catch (err) {
      content.replaceChildren(
        errorState('Detail paket gagal dimuat', errorMessage(err), linkButton('/paket', 'Kembali ke katalog', 'secondary')),
      );
    }
  }

  append(
    root,
    el('a', { class: 'back-link', attrs: { href: '/paket' } }, icon('arrow-left', 16), 'Kembali ke paket'),
    pageHead('Konfirmasi pembelian', 'Periksa paket, lalu pilih QRIS atau potong pulsa.'),
    content,
  );

  void load();
  return root;
}
