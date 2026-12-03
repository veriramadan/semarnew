import type { ApiConfig, SessionView } from '../../shared/types';
import { api } from './api';

export interface AppState {
  config: ApiConfig;
  session: SessionView;
}

let state: AppState | null = null;

export async function bootstrap(): Promise<AppState> {
  const [config, session] = await Promise.all([api.config(), api.session()]);
  state = { config, session };
  return state;
}

export function getState(): AppState {
  if (!state) throw new Error('App state is not ready');
  return state;
}

export function isLoggedIn(): boolean {
  return state?.session.loggedIn === true;
}

export function setSession(session: SessionView): void {
  if (!state) return;
  state.session = session;
}

export async function logout(): Promise<void> {
  await api.logout();
  if (state) state.session = { loggedIn: false, mdn: null, email: null, sessionExp: null, demo: state.config.demo };
}

export type Theme = 'light' | 'dark';
const THEME_KEY = 'smatpren-theme';

export function currentTheme(): Theme {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

export function applyTheme(theme: Theme, persist = true): void {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#0d0f11' : '#f3f1ec');
  if (persist) {
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      return;
    }
  }
}

export function toggleTheme(): Theme {
  const next: Theme = currentTheme() === 'dark' ? 'light' : 'dark';
  applyTheme(next);
  return next;
}

export function hasSavedTheme(): boolean {
  try {
    return localStorage.getItem(THEME_KEY) !== null;
  } catch {
    return false;
  }
}
