export interface Route {
  path: string;
  query: URLSearchParams;
}

type RouteHandler = (route: Route) => void;

let handler: RouteHandler | null = null;

export function currentRoute(): Route {
  return { path: window.location.pathname, query: new URLSearchParams(window.location.search) };
}

export function navigate(to: string, replace = false): void {
  const url = new URL(to, window.location.origin);
  const next = `${url.pathname}${url.search}${url.hash}`;
  const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (next === current) {
    handler?.(currentRoute());
    return;
  }
  if (replace) window.history.replaceState({}, '', next);
  else window.history.pushState({}, '', next);
  window.scrollTo({ top: 0, behavior: 'auto' });
  handler?.(currentRoute());
}

export function startRouter(onRoute: RouteHandler): void {
  handler = onRoute;
  window.addEventListener('popstate', () => {
    window.scrollTo({ top: 0, behavior: 'auto' });
    onRoute(currentRoute());
  });
  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = (event.target as Element | null)?.closest('a');
    if (!(anchor instanceof HTMLAnchorElement)) return;
    if (anchor.target === '_blank' || anchor.hasAttribute('download')) return;
    const url = new URL(anchor.href, window.location.origin);
    if (url.origin !== window.location.origin) return;
    if (url.hash && url.pathname === window.location.pathname && url.search === window.location.search) return;
    event.preventDefault();
    navigate(`${url.pathname}${url.search}${url.hash}`);
  });
  onRoute(currentRoute());
}
