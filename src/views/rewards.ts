import type { DailyCheckInView, RewardDetailView, RewardItemView, RewardRedeemView, RewardsView } from '../../shared/types';
import { api, ApiError } from '../lib/api';
import { append, button, el, setBusy } from '../lib/dom';
import { formatDateTime } from '../lib/format';
import { icon } from '../lib/icons';
import type { Route } from '../lib/router';
import { navigate } from '../lib/router';
import { getState } from '../lib/store';
import {
  confirmAction,
  copyButton,
  demoNotice,
  emptyState,
  errorState,
  notice,
  pageHead,
  skeletonCard,
  toast,
} from '../components';

function errorMessage(err: unknown): string {
  return err instanceof ApiError ? err.message : 'Hadiah tidak bisa dimuat. Coba lagi.';
}

function number(value: number): string {
  return value.toLocaleString('id-ID');
}

function rewardImage(item: RewardItemView): HTMLElement {
  const media = el('span', { class: 'reward-card__media' });
  if (item.image) {
    const img = el('img', {
      attrs: { src: item.image, alt: '', loading: 'lazy', decoding: 'async' },
    });
    media.appendChild(img);
  } else {
    media.appendChild(el('span', { class: 'reward-card__placeholder' }, icon('gift', 28)));
  }
  return media;
}

function rewardCard(item: RewardItemView, onOpen: (item: RewardItemView) => void): HTMLButtonElement {
  const card = el(
    'button',
    {
      class: 'reward-card',
      attrs: { type: 'button', 'aria-label': `${item.name}, ${item.pointsLabel}. Lihat hadiah` },
      on: { click: () => onOpen(item) },
    },
    rewardImage(item),
    el(
      'span',
      { class: 'reward-card__body' },
      el('span', { class: 'reward-card__category', text: item.category }),
      el('span', { class: 'reward-card__name', text: item.name }),
      el(
        'span',
        { class: 'reward-card__foot' },
        el('span', { class: 'reward-card__points' }, icon('gift', 14), item.pointsLabel),
        el('span', { class: 'reward-card__cta' }, 'Lihat', icon('chevron-right', 14)),
      ),
    ),
  );
  if (!item.available) card.classList.add('reward-card--disabled');
  return card;
}

function skeletonGrid(): HTMLElement {
  return el(
    'div',
    { class: 'reward-grid', attrs: { 'aria-hidden': 'true' } },
    ...Array.from({ length: 6 }, () =>
      el(
        'div',
        { class: 'reward-card reward-card--skeleton' },
        el('span', { class: 'reward-card__media skeleton' }),
        el(
          'span',
          { class: 'reward-card__body' },
          el('span', { class: 'skeleton skeleton--text', style: { width: '38%' } }),
          el('span', { class: 'skeleton skeleton--title', style: { width: '82%' } }),
          el('span', { class: 'skeleton skeleton--text', style: { width: '52%' } }),
        ),
      ),
    ),
  );
}

function hero(points: number, tier: string | null): HTMLElement {
  return el(
    'section',
    { class: 'poin-hero', attrs: { 'aria-label': 'Saldo SmartPoin' } },
    el(
      'div',
      { class: 'poin-hero__top' },
      el('span', { class: 'poin-hero__label', text: 'SmartPoin' }),
      tier ? el('span', { class: 'poin-hero__tier', text: tier }) : null,
    ),
    el('span', { class: 'poin-hero__amount', text: `${number(points)} poin` }),
    el('p', { class: 'poin-hero__note', text: 'Tukarkan poin dengan paket, voucher, dan hadiah pilihan.' }),
  );
}

function heroSkeleton(): HTMLElement {
  return el(
    'section',
    { class: 'poin-hero poin-hero--skeleton', attrs: { 'aria-hidden': 'true' } },
    el('span', { class: 'skeleton skeleton--text', style: { width: '22%' } }),
    el('span', { class: 'skeleton', style: { width: '42%', height: '52px' } }),
    el('span', { class: 'skeleton skeleton--text', style: { width: '58%' } }),
  );
}

function dailySkeleton(): HTMLElement {
  return el(
    'section',
    { class: 'daily-card daily-card--skeleton', attrs: { 'aria-hidden': 'true' } },
    el('span', { class: 'skeleton skeleton--title', style: { width: '38%' } }),
    el('span', { class: 'skeleton skeleton--text', style: { width: '70%' } }),
    el('span', { class: 'skeleton skeleton--block', style: { height: '58px' } }),
  );
}

function dailyCard(daily: DailyCheckInView, onClaim: () => void): HTMLElement {
  const claim = button(
    daily.canClaim ? `Klaim +${daily.nextPoints ?? 0} poin` : daily.claimedToday ? 'Sudah check-in hari ini' : 'Check-in tidak tersedia',
    daily.canClaim ? 'primary' : 'secondary',
    { class: 'btn--compact', on: { click: onClaim } },
  );
  claim.disabled = !daily.canClaim;
  return el(
    'section',
    { class: 'daily-card', attrs: { 'aria-labelledby': 'daily-title' } },
    el(
      'div',
      { class: 'daily-card__head' },
      el(
        'div',
        { class: 'stack stack--sm' },
        el('h2', { class: 'daily-card__title', text: 'Klaim poin harian', attrs: { id: 'daily-title' } }),
        el('p', { class: 'daily-card__sub', text: daily.message }),
      ),
      daily.day ? el('span', { class: 'daily-card__day', text: `Hari ${daily.day} dari 7` }) : null,
    ),
    el(
      'div',
      { class: 'daily-days', attrs: { role: 'list', 'aria-label': 'Hadiah check-in tujuh hari' } },
      ...daily.days.map((day) =>
        el(
          'div',
          {
            class: `daily-day${day.checked ? ' daily-day--checked' : ''}${day.current ? ' daily-day--current' : ''}`,
            attrs: { role: 'listitem' },
          },
          el('span', { class: 'daily-day__label', text: `Hari ${day.day}` }),
          el('span', { class: 'daily-day__points', text: `+${day.points}` }),
          day.rewardName ? el('span', { class: 'daily-day__reward', text: day.rewardName }) : null,
          day.checked ? el('span', { class: 'daily-day__check' }, icon('check', 13)) : null,
        ),
      ),
    ),
    el('div', { class: 'daily-card__foot' }, claim),
  );
}

function detailRows(detail: RewardDetailView): HTMLElement[] {
  const rows: HTMLElement[] = [];
  if (detail.description) {
    rows.push(el('p', { class: 'reward-detail__description', text: detail.description }));
  }
  if (detail.instruction) {
    rows.push(
      el(
        'details',
        { class: 'reward-detail__accordion' },
        el('summary', { text: 'Cara penggunaan' }),
        el('p', { text: detail.instruction }),
      ),
    );
  }
  if (detail.terms) {
    rows.push(
      el(
        'details',
        { class: 'reward-detail__accordion' },
        el('summary', { text: 'Syarat dan ketentuan' }),
        el('p', { text: detail.terms }),
      ),
    );
  }
  return rows;
}

function successPanel(result: RewardRedeemView, detail: RewardDetailView, onDone: () => void): HTMLElement {
  const vouchers = result.vouchers.filter((voucher) => Boolean(voucher.code));
  const message = result.message && !/^poin berhasil ditukar\.?$/i.test(result.message.trim()) ? result.message : null;
  return el(
    'div',
    { class: 'reward-success' },
    el('span', { class: 'reward-success__icon' }, icon('circle-check', 40)),
    el('h2', { class: 'reward-success__title', text: 'Poin berhasil ditukar' }),
    message ? el('p', { class: 'reward-success__copy', text: message }) : null,
    result.pointsRemainingLabel
      ? el('p', { class: 'reward-success__points', text: `Sisa ${result.pointsRemainingLabel}` })
      : null,
    vouchers.length
      ? el(
          'div',
          { class: 'reward-vouchers' },
          ...vouchers.map((voucher) =>
            el(
              'div',
              { class: 'reward-voucher' },
              el(
                'div',
                { class: 'stack stack--sm' },
                el('span', { class: 'reward-voucher__label', text: voucher.label }),
                voucher.code ? el('span', { class: 'reward-voucher__code mono', text: voucher.code }) : null,
                voucher.expiresAt
                  ? el('span', { class: 'small muted', text: `Berlaku sampai ${formatDateTime(voucher.expiresAt)}` })
                  : null,
              ),
              voucher.code ? copyButton(voucher.code) : null,
            ),
          ),
        )
      : el('p', { class: 'small muted', text: `${detail.name} akan diproses otomatis oleh SmartFren.` }),
    el(
      'div',
      { class: 'dialog__actions' },
      button('Selesai', 'primary', { on: { click: onDone } }),
    ),
    result.demo ? el('p', { class: 'small muted', text: `${detail.name} hanya contoh di mode demo.` }) : null,
  );
}

async function openReward(item: RewardItemView, onRedeemed: (result: RewardRedeemView) => void): Promise<void> {
  const dialog = el('dialog', { class: 'reward-dialog', attrs: { 'aria-labelledby': 'reward-title' } });
  const body = el('div', { class: 'dialog__body reward-detail' });
  append(dialog, body);
  document.body.appendChild(dialog);

  const close = () => {
    dialog.close();
    dialog.remove();
  };
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    close();
  });
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) close();
  });
  dialog.showModal();

  const closeRow = el(
    'div',
    { class: 'reward-detail__top' },
    el('span', { class: 'reward-detail__category', text: item.category }),
    el(
      'button',
      {
        class: 'icon-btn',
        attrs: { type: 'button', 'aria-label': 'Tutup' },
        on: { click: close },
      },
      icon('x', 18),
    ),
  );

  async function load(): Promise<void> {
    body.replaceChildren(closeRow, el('div', { class: 'stack' }, skeletonCard(3)));
    try {
      const detail = await api.reward(item.id);
      const image = detail.image
        ? el('img', { class: 'reward-detail__image', attrs: { src: detail.image, alt: '', decoding: 'async' } })
        : null;
      const redeem = button('Tukar sekarang', 'primary', { class: 'btn--block' });
      const reason = detail.reason ? notice('warning', detail.reason, 'alert-circle') : null;
      redeem.disabled = !detail.eligible;
      redeem.addEventListener('click', () => {
        void (async () => {
          const confirmed = await confirmAction({
            title: 'Tukar poin?',
            body: `Tukar ${detail.name} dengan ${detail.pointsLabel}? Poin tidak bisa dikembalikan.`,
            confirmLabel: 'Tukar',
          });
          if (!confirmed) return;
          setBusy(redeem, true);
          try {
            const result = await api.redeemReward(detail.id);
            onRedeemed(result);
            body.replaceChildren(successPanel(result, detail, close));
            toast('Poin berhasil ditukar.', 'success');
          } catch (err) {
            setBusy(redeem, false);
            const slot = el('div', {}, notice('danger', errorMessage(err), 'alert-circle'));
            redeem.before(slot);
          }
        })();
      });
      body.replaceChildren(
        closeRow,
        image ?? el('span', {}),
        el(
          'div',
          { class: 'reward-detail__head' },
          el('h2', { class: 'dialog__title', text: detail.name, attrs: { id: 'reward-title' } }),
          el(
            'div',
            { class: 'cluster' },
            el('span', { class: 'reward-detail__points' }, icon('gift', 15), detail.pointsLabel),
            detail.expiresAt ? el('span', { class: 'small muted', text: `s/d ${formatDateTime(detail.expiresAt)}` }) : null,
          ),
        ),
        ...detailRows(detail),
        ...(reason ? [reason] : []),
        el('div', { class: 'dialog__actions' }, button('Batal', 'secondary', { on: { click: close } }), redeem),
      );
    } catch (err) {
      body.replaceChildren(closeRow, errorState('Hadiah belum bisa dimuat', errorMessage(err), () => void load()));
    }
  }

  await load();
}

export function renderRewards(route: Route): HTMLElement {
  const initialPage = Math.max(1, Number.parseInt(route.query.get('page') ?? '1', 10) || 1);
  const rawCategory = Number.parseInt(route.query.get('category') ?? '', 10);
  const category = Number.isFinite(rawCategory) && rawCategory > 0 ? rawCategory : null;
  let page = initialPage;
  let displayPoints: number | null = null;
  let displayTier: string | null = null;

  const root = el('main', { class: 'page' });
  const heroSlot = el('div', {}, heroSkeleton());
  const dailySlot = el('div', {}, dailySkeleton());
  const countLabel = el('span', { class: 'small muted', attrs: { 'aria-live': 'polite' } });
  const tabsSlot = el('div', { class: 'tabs', attrs: { role: 'group', 'aria-label': 'Kategori hadiah' } });
  const gridSlot = el('div', {}, skeletonGrid());
  const pagerSlot = el('div', { class: 'pager-slot' });

  function renderTabs(categories: RewardsView['categories']): void {
    const names = [{ id: 0, name: 'Semua' }, ...categories];
    tabsSlot.replaceChildren(
      ...names.map((item) =>
        el('button', {
          class: 'tab',
          text: item.name,
          attrs: { type: 'button', 'aria-pressed': String(item.id === (category ?? 0)) },
          on: { click: () => go({ category: item.id || null, page: 1 }) },
        }),
      ),
    );
  }

  function renderPager(result: RewardsView): void {
    if (result.totalPages <= 1) {
      pagerSlot.replaceChildren();
      return;
    }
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
        { class: 'pager', attrs: { 'aria-label': 'Halaman hadiah' } },
        previous,
        el('span', { class: 'pager__status', text: `Halaman ${result.page} dari ${result.totalPages}` }),
        next,
      ),
    );
  }

  function renderPage(result: RewardsView): void {
    page = result.page;
    displayTier = result.tier;
    heroSlot.replaceChildren(hero(displayPoints ?? result.points, result.tier));
    renderTabs(result.categories);
    countLabel.textContent = `${number(result.total)} hadiah`;
    if (result.items.length === 0) {
      gridSlot.replaceChildren(
        emptyState(
          'Belum ada hadiah',
          category ? 'Tidak ada hadiah di kategori ini.' : 'Hadiah akan muncul di sini saat tersedia.',
          category ? button('Lihat semua', 'secondary', { on: { click: () => go({ category: null, page: 1 }) } }) : undefined,
        ),
      );
      pagerSlot.replaceChildren();
      return;
    }
    gridSlot.replaceChildren(
      el(
        'div',
        { class: 'reward-grid' },
        ...result.items.map((item) =>
          rewardCard(item, (selected) => {
            void openReward(selected, (redeemed) => {
              if (redeemed.pointsRemaining !== null) displayPoints = redeemed.pointsRemaining;
              heroSlot.replaceChildren(hero(displayPoints ?? result.points, displayTier));
            });
          }),
        ),
      ),
    );
    renderPager(result);
  }

  async function loadDaily(): Promise<void> {
    dailySlot.replaceChildren(dailySkeleton());
    try {
      renderDaily(await api.dailyCheckIn());
    } catch (err) {
      dailySlot.replaceChildren(
        el(
          'section',
          { class: 'daily-card daily-card--error' },
          el('h2', { class: 'daily-card__title', text: 'Klaim poin harian' }),
          el('p', { class: 'small muted', text: errorMessage(err) }),
          button('Coba lagi', 'secondary', { class: 'btn--compact', on: { click: () => void loadDaily() } }),
        ),
      );
    }
  }

  function renderDaily(daily: DailyCheckInView): void {
    const claim = () => {
      void (async () => {
        const btn = dailySlot.querySelector<HTMLButtonElement>('.daily-card__foot .btn');
        if (btn) setBusy(btn, true);
        try {
          const result = await api.claimDaily();
          if (result.pointsRemaining !== null) displayPoints = result.pointsRemaining;
          renderDaily(result.daily);
          if (displayPoints !== null) heroSlot.replaceChildren(hero(displayPoints, displayTier));
          toast(result.message, 'success');
        } catch (err) {
          if (btn) setBusy(btn, false);
          const slot = dailySlot.querySelector<HTMLElement>('.daily-card__foot');
          if (slot) slot.prepend(notice('danger', errorMessage(err), 'alert-circle'));
        }
      })();
    };
    dailySlot.replaceChildren(dailyCard(daily, claim));
  }

  async function load(): Promise<void> {
    countLabel.textContent = 'Memuat hadiah…';
    gridSlot.replaceChildren(skeletonGrid());
    pagerSlot.replaceChildren();
    try {
      const result = await api.rewards({ page, category: category ?? undefined, pageSize: 12 });
      renderPage(result);
    } catch (err) {
      countLabel.textContent = '';
      tabsSlot.replaceChildren();
      gridSlot.replaceChildren(errorState('Hadiah gagal dimuat', errorMessage(err), () => void load()));
      if (!heroSlot.querySelector('.poin-hero:not(.poin-hero--skeleton)')) {
        heroSlot.replaceChildren(errorState('Poin belum bisa dimuat', errorMessage(err), () => void load()));
      }
    }
  }

  function go(patch: { page?: number; category?: number | null }): void {
    const nextCategory = patch.category === undefined ? category : patch.category;
    const nextPage = patch.page ?? 1;
    const params = new URLSearchParams();
    if (nextCategory) params.set('category', String(nextCategory));
    if (nextPage > 1) params.set('page', String(nextPage));
    const queryString = params.toString();
    navigate(`/poin${queryString ? `?${queryString}` : ''}`);
  }

  append(
    root,
    pageHead('Tukar Poin', 'Tukarkan SmartPoin dengan paket, voucher, dan hadiah pilihan.'),
    getState().config.demo ? demoNotice() : null,
    heroSlot,
    dailySlot,
    el(
      'section',
      { class: 'section', attrs: { 'aria-labelledby': 'reward-list-title' } },
      el(
        'div',
        { class: 'section-head sku-section-head' },
        el('h2', { class: 'section-title', text: 'Katalog hadiah', attrs: { id: 'reward-list-title' } }),
        countLabel,
      ),
      tabsSlot,
      gridSlot,
      pagerSlot,
    ),
  );

  void load();
  void loadDaily();
  return root;
}
