import type { AccountView } from '../../shared/types';
import { api, ApiError } from '../lib/api';
import { append, button, el, linkButton } from '../lib/dom';
import { formatDateTime, formatMdn } from '../lib/format';
import { icon } from '../lib/icons';
import { navigate } from '../lib/router';
import { getState, logout } from '../lib/store';
import { demoNotice, errorState, pageHead, skeletonCard, statusChip, themeButton, toast } from '../components';

function fact(label: string, value: string): HTMLElement {
  return el(
    'div',
    { class: 'fact-row' },
    el('span', { class: 'fact-row__label', text: label }),
    el('span', { class: 'fact-row__value', text: value }),
  );
}

export function renderAccount(): HTMLElement {
  const state = getState();
  const root = el('main', { class: 'page' });
  const accountSlot = el('div', {}, skeletonCard(5));

  function accountCard(account: AccountView): HTMLElement {
    const active = account.statusLabel.toLowerCase().includes('aktif');
    return el(
      'section',
      { class: 'card account-card' },
      el(
        'div',
        { class: 'row-between' },
        el('h2', { class: 'account-card__title', text: 'Akun SmartFren' }),
        statusChip(account.statusLabel, active ? 'success' : 'pending'),
      ),
      el('div', { class: 'summary-price' }, account.balanceLabel, el('small', { text: 'pulsa' })),
      el(
        'div',
        { class: 'fact-list' },
        fact('Nomor', formatMdn(account.mdn)),
        fact('Paket aktif', account.offerName ?? '—'),
        fact('Aktif sejak', account.activeSince ?? '—'),
        fact('Berlaku sampai', account.validUntil ?? '—'),
        fact('Lokasi', account.locationName ?? '—'),
      ),
      linkButton('/paket', 'Beli paket', 'primary'),
    );
  }

  async function load(): Promise<void> {
    accountSlot.replaceChildren(skeletonCard(5));
    try {
      accountSlot.replaceChildren(accountCard(await api.account()));
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Akun tidak bisa dimuat.';
      accountSlot.replaceChildren(errorState('Akun gagal dimuat', message, () => void load()));
    }
  }

  const logoutButton = button('Keluar dari akun', 'danger', { class: 'btn--block' });
  logoutButton.addEventListener('click', async () => {
    logoutButton.disabled = true;
    try {
      await logout();
      toast('Kamu sudah keluar.', 'success');
      navigate('/login');
    } catch (err) {
      logoutButton.disabled = false;
      toast(err instanceof ApiError ? err.message : 'Tidak bisa keluar.', 'danger');
    }
  });

  append(
    root,
    pageHead('Akun & akses', 'Detail akun yang sedang masuk.'),
    state.config.demo ? demoNotice() : null,
    el(
      'div',
      { class: 'account-grid' },
      accountSlot,
      el(
        'section',
        { class: 'card account-card' },
        el('h2', { class: 'account-card__title', text: 'Akses' }),
        el(
          'div',
          { class: 'fact-list' },
          fact('Masuk sebagai', formatMdn(state.session.mdn)),
          state.session.email ? fact('Email', state.session.email) : fact('Email', 'Belum terhubung'),
          fact('Berakhir', formatDateTime(state.session.sessionExp)),
          fact('Mode', state.config.demo ? 'Demo' : 'Nyata'),
        ),
        logoutButton,
      ),
      el(
        'section',
        { class: 'card account-card' },
        el('h2', { class: 'account-card__title', text: 'Preferensi' }),
        el(
          'div',
          { class: 'theme-switch' },
          el(
            'div',
            { class: 'theme-switch__copy' },
            el('span', { class: 'theme-switch__label', text: 'Tema tampilan' }),
            el('span', { class: 'theme-switch__hint', text: 'Terang atau gelap, mengikuti pilihanmu.' }),
          ),
          themeButton(),
        ),
        el('div', { class: 'fact-list' }, fact('Versi', state.config.version)),
        el('p', { class: 'small muted' }, 'Metode tersedia: QRIS dan potong pulsa. Harga final dikonfirmasi saat checkout.'),
        el('a', { class: 'section-link', attrs: { href: '/riwayat' } }, 'Buka riwayat', icon('chevron-right', 14)),
      ),
    ),
  );

  void load();
  return root;
}
