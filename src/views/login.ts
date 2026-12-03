import { api, ApiError } from '../lib/api';
import { button, el, setBusy } from '../lib/dom';
import { formatMdn, normalizeMdn } from '../lib/format';
import { icon } from '../lib/icons';
import { navigate } from '../lib/router';
import { getState, setSession } from '../lib/store';
import { brand, demoNotice, fieldError, notice, socialLinks, themeButton } from '../components';

type Phase = 'phone' | 'otp';

interface Draft {
  mdn: string;
  otp: string;
}

export function renderLogin(): HTMLElement {
  const state = getState();
  const draft: Draft = { mdn: '', otp: '' };
  let phase: Phase = 'phone';
  let busy = false;
  let error: string | null = null;
  let demoOtp: string | null = null;
  let resendAt = 0;
  let resendTimer: number | null = null;

  const root = el('main', { class: 'auth' });

  function remaining(): number {
    return Math.max(0, Math.ceil((resendAt - Date.now()) / 1000));
  }

  function stopTimer(): void {
    if (resendTimer !== null) {
      window.clearInterval(resendTimer);
      resendTimer = null;
    }
  }

  function startTimer(): void {
    stopTimer();
    resendTimer = window.setInterval(() => {
      if (!root.isConnected) {
        stopTimer();
        return;
      }
      const label = root.querySelector<HTMLElement>('[data-resend] .btn__label');
      if (!label) return;
      const seconds = remaining();
      label.textContent = seconds > 0 ? `Kirim ulang dalam ${seconds} detik` : 'Kirim ulang kode';
      const btn = label.closest('button');
      if (btn instanceof HTMLButtonElement) btn.disabled = seconds > 0 || busy;
      if (seconds === 0) stopTimer();
    }, 1000);
  }

  function readDraft(form: HTMLFormElement): void {
    const data = new FormData(form);
    for (const [key, value] of data.entries()) {
      if (key in draft && typeof value === 'string') draft[key as keyof Draft] = value;
    }
  }

  async function requestOtp(form: HTMLFormElement): Promise<void> {
    readDraft(form);
    if (busy) return;
    error = null;
    busy = true;
    render();
    try {
      const result = await api.requestOtp(draft.mdn);
      draft.mdn = normalizeMdn(draft.mdn);
      demoOtp = result.demoOtp ?? null;
      phase = 'otp';
      draft.otp = '';
      resendAt = Date.now() + 30_000;
    } catch (err) {
      error = err instanceof ApiError ? err.message : 'Gagal mengirim OTP.';
    } finally {
      busy = false;
      render();
      if (phase === 'otp') root.querySelector<HTMLInputElement>('[name="otp"]')?.focus();
    }
  }

  async function verifyOtp(form: HTMLFormElement): Promise<void> {
    readDraft(form);
    if (busy) return;
    error = null;
    busy = true;
    render();
    try {
      const session = await api.verifyOtp(draft.mdn, draft.otp);
      setSession(session);
      navigate('/');
    } catch (err) {
      error = err instanceof ApiError ? err.message : 'Kode OTP tidak bisa diverifikasi.';
      busy = false;
      render();
      root.querySelector<HTMLInputElement>('[name="otp"]')?.focus();
    }
  }

  function render(): void {
    stopTimer();
    const phoneForm = el(
      'form',
      {
        class: 'auth-form',
        on: {
          submit: (event) => {
            event.preventDefault();
            const form = event.currentTarget as HTMLFormElement;
            if (phase === 'phone') void requestOtp(form);
            else void verifyOtp(form);
          },
        },
      },
      phase === 'phone'
        ? el(
            'div',
            { class: 'field' },
            el('label', { class: 'field__label', text: 'Nomor SmartFren', attrs: { for: 'mdn' } }),
            el('input', {
              class: 'input',
              attrs: {
                id: 'mdn',
                name: 'mdn',
                type: 'tel',
                inputmode: 'tel',
                autocomplete: 'tel',
                placeholder: '0812 3456 7890',
                value: draft.mdn,
                required: true,
              },
            }),
            el('span', { class: 'field__hint', text: 'Gunakan nomor SmartFren yang aktif menerima SMS.' }),
          )
        : el(
            'div',
            { class: 'stack' },
            el(
              'div',
              { class: 'stack stack--sm' },
              el('span', { class: 'field__label', text: 'Kode OTP' }),
              el('p', { class: 'field__hint', text: `Kode dikirim ke ${formatMdn(draft.mdn)}.` }),
            ),
            el('input', {
              class: 'input input--otp',
              attrs: {
                name: 'otp',
                type: 'text',
                inputmode: 'numeric',
                autocomplete: 'one-time-code',
                pattern: '[0-9]{4,8}',
                maxlength: 8,
                placeholder: '••••••',
                value: draft.otp,
                required: true,
                'aria-label': 'Kode OTP',
              },
            }),
            demoOtp ? notice('accent', `Kode demo: ${demoOtp}`, 'info') : null,
            fieldError(error),
            el(
              'div',
              { class: 'row-between' },
              el('button', {
                class: 'auth-form__switch',
                text: 'Ubah nomor',
                attrs: { type: 'button' },
                on: {
                  click: () => {
                    phase = 'phone';
                    error = null;
                    render();
                  },
                },
              }),
              button(remaining() > 0 ? `Kirim ulang dalam ${remaining()} detik` : 'Kirim ulang kode', 'ghost', {
                class: 'btn--compact',
                attrs: { type: 'button', 'data-resend': 'true', disabled: remaining() > 0 || busy },
                on: {
                  click: () => {
                    if (remaining() > 0 || busy) return;
                    const form = root.querySelector('form');
                    if (form) void requestOtp(form);
                  },
                },
              }),
            ),
          ),
      phase === 'phone' ? fieldError(error) : null,
      el(
        'div',
        { class: 'auth-form__actions' },
        button(phase === 'phone' ? 'Kirim kode OTP' : 'Masuk', 'primary', {
          class: 'btn--block',
          attrs: { type: 'submit', 'data-submit': 'true' },
        }),
        phase === 'otp'
          ? el('span', { class: 'field__hint', text: 'Belum menerima kode? Tunggu 30 detik lalu kirim ulang.' })
          : null,
      ),
    );

    const submitButton = phoneForm.querySelector<HTMLButtonElement>('button[type="submit"]');
    if (submitButton) setBusy(submitButton, busy);

    const card = el(
      'div',
      { class: 'auth-card' },
      el(
        'div',
        { class: 'auth-card__head' },
        el('h2', { class: 'auth-card__title', text: phase === 'otp' ? 'Masukkan kode OTP' : 'Masuk ke akunmu' }),
        el('p', {
          class: 'auth-card__sub',
          text:
            phase === 'otp'
              ? 'Periksa SMS dari SmartFren. Kode berlaku terbatas, jangan bagikan ke siapa pun.'
              : 'Masuk dengan nomor SmartFren yang aktif menerima SMS.',
        }),
      ),
      phoneForm,
      state.config.demo ? el('div', { class: 'auth-demo' }, demoNotice()) : null,
    );

    const authPanel = el(
      'section',
      { class: 'auth__panel' },
      el('div', { class: 'auth__top' }, themeButton()),
      card,
      socialLinks(),
    );

    const brandPanel = el(
      'aside',
      { class: 'auth__brand' },
      brand(state.config.demo, true),
      el(
        'div',
        { class: 'auth__brand-copy' },
        el(
          'h1',
          { class: 'auth__statement' },
          'Pulsa, paket, dan pembayaran. ',
          el('em', { text: 'Satu tempat.' }),
        ),
        el('p', {
          class: 'auth__lede',
          text: 'Masuk dengan OTP, cek saldo, lalu selesaikan pembelian dengan QRIS atau potong pulsa.',
        }),
        el(
          'ul',
          { class: 'auth__points' },
          point('qr', 'QRIS dibuat oleh halaman pembayaran SmartFren.'),
          point('wallet', 'Harga dan saldo terbaru selalu tampil sebelum transaksi.'),
        ),
      ),
      el('div', { class: 'auth__brand-foot', text: '©Gavinka Channel X Verys²² · pulsa & paket data' }),
    );

    root.replaceChildren(brandPanel, authPanel);
    if (remaining() > 0) startTimer();
    if (phase === 'otp') root.querySelector<HTMLInputElement>('[name="otp"]')?.focus();
  }

  render();
  return root;
}

function point(iconName: 'shield' | 'qr' | 'wallet', text: string): HTMLElement {
  return el('li', { class: 'auth__point' }, icon(iconName, 16), el('span', { text }));
}
