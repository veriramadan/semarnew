import { applyTheme, bootstrap, currentTheme, getState, hasSavedTheme, isLoggedIn, logout, setSession } from './lib/store';
import { navigate, startRouter, type Route } from './lib/router';
import { el, linkButton, mount } from './lib/dom';
import { shell, toast, pageHead, emptyState } from './components';
import { renderLogin } from './views/login';
import { renderDashboard } from './views/dashboard';
import { renderPackages } from './views/packages';
import { renderCheckout } from './views/checkout';
import { renderHistory } from './views/history';
import { renderAccount } from './views/account';
import { renderSkus } from './views/skus';
import { renderRewards } from './views/rewards';
import { renderAdmin } from './views/admin';

const titles: Record<string, string> = {
  '/': 'Beranda',
  '/login': 'Masuk',
  '/paket': 'Paket',
  '/sku': 'All SKU',
  '/poin': 'Tukar Poin',
  '/admin': 'Admin',
  '/checkout': 'Pembayaran',
  '/riwayat': 'Riwayat',
  '/akun': 'Akun',
};

function activeNav(path: string): string {
  if (path === '/checkout') return '/paket';
  if (path === '/paket' || path === '/sku' || path === '/riwayat' || path === '/akun' || path === '/poin') return path;
  return '/';
}

function notFound(route: Route): HTMLElement {
  return el(
    'main',
    { class: 'page page--narrow' },
    pageHead('Halaman tidak ditemukan', `Tidak ada halaman di ${route.path}.`),
    emptyState('Cek tautannya', 'Kembali ke beranda untuk melihat saldo dan paket.', linkButton('/', 'Ke beranda', 'primary')),
  );
}

function renderRoute(route: Route): void {
  const app = document.getElementById('app');
  if (!app) return;
  const path = route.path.replace(/\/+$/, '') || '/';
  const normalized: Route = { ...route, path };
  const firstRender = !document.body.dataset.routeReady;
  document.body.dataset.routeReady = '1';

  if (!isLoggedIn() && path !== '/login' && path !== '/admin') {
    navigate('/login', true);
    return;
  }
  if (isLoggedIn() && path === '/login') {
    navigate('/', true);
    return;
  }

  document.title = `${titles[path] ?? 'Halaman'} · ©Gavinka Channel X Verys²²`;

  if (path === '/login') {
    mount(app, renderLogin());
    return;
  }
  if (path === '/admin') {
    mount(app, renderAdmin());
    return;
  }

  let view: HTMLElement;
  switch (path) {
    case '/':
      view = renderDashboard();
      break;
    case '/paket':
      view = renderPackages();
      break;
    case '/sku':
      view = renderSkus(normalized);
      break;
    case '/poin':
      view = renderRewards(normalized);
      break;
    case '/checkout':
      view = renderCheckout();
      break;
    case '/riwayat':
      view = renderHistory();
      break;
    case '/akun':
      view = renderAccount();
      break;
    default:
      view = notFound(normalized);
  }

  const state = getState();
  mount(
    app,
    shell(view, state, activeNav(path), () => {
      void logout()
        .then(() => {
          toast('Kamu sudah keluar.', 'success');
          navigate('/login');
        })
        .catch(() => toast('Tidak bisa keluar. Coba lagi.', 'danger'));
    }),
  );
  if (!firstRender) {
    const title = app.querySelector<HTMLElement>('.page-title');
    title?.setAttribute('tabindex', '-1');
    title?.focus({ preventScroll: true });
  }
}

function fatal(err: unknown): void {
  const app = document.getElementById('app');
  if (!app) return;
  const message = err instanceof Error ? err.message : 'Tidak bisa memuat aplikasi.';
  const retry = linkButton('/login', 'Muat ulang', 'primary');
  retry.addEventListener('click', (event) => {
    event.preventDefault();
    window.location.reload();
  });
  mount(
    app,
    el(
      'main',
      { class: 'page page--narrow' },
      pageHead('Aplikasi belum siap', 'Layanan belum bisa disiapkan. Coba lagi.'),
      el('div', { class: 'error-state', attrs: { role: 'alert' } }, el('p', { text: message }), retry),
    ),
  );
}

async function start(): Promise<void> {
  try {
    await bootstrap();
  } catch (err) {
    fatal(err);
    return;
  }

  if (!hasSavedTheme()) {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    media.addEventListener('change', (event) => {
      if (!hasSavedTheme()) applyTheme(event.matches ? 'dark' : 'light', false);
    });
  }
  applyTheme(currentTheme(), false);

  window.addEventListener('smatpren:unauthorized', () => {
    if (isLoggedIn()) {
      setSession({ loggedIn: false, mdn: null, email: null, sessionExp: null, demo: getState().config.demo });
      toast('Sesi berakhir. Masuk lagi dengan OTP.', 'danger');
      navigate('/login', true);
    }
  });

  startRouter(renderRoute);
}

void start();
