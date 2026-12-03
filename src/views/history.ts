import { api, ApiError } from '../lib/api';
import { append, el, linkButton } from '../lib/dom';
import { getState } from '../lib/store';
import { demoNotice, emptyState, errorState, historyRows, pageHead, skeletonCard } from '../components';

export function renderHistory(): HTMLElement {
  const state = getState();
  const root = el('main', { class: 'page' });
  const slot = el('div', {}, skeletonCard(4));

  async function load(): Promise<void> {
    slot.replaceChildren(skeletonCard(4));
    try {
      const history = await api.history();
      slot.replaceChildren(
        history.items.length
          ? historyRows(history.items)
          : emptyState('Belum ada transaksi', 'Setelah kamu membeli paket, transaksinya akan muncul di sini.', linkButton('/paket', 'Beli paket', 'primary')),
      );
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Riwayat tidak bisa dimuat.';
      slot.replaceChildren(errorState('Riwayat gagal dimuat', message, () => void load()));
    }
  }

  append(
    root,
    pageHead('Riwayat transaksi', 'Pembelian paket dan pembayaran terakhir di akun ini.', linkButton('/paket', 'Beli paket', 'secondary')),
    state.config.demo ? demoNotice() : null,
    slot,
  );

  void load();
  return root;
}
