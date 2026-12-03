# src/lib — CLIENT INFRASTRUCTURE

**Why this file:** score 9 (49 cross-directory imports, 35 top-level symbols). Every view depends on these contracts.

## OVERVIEW
Browser-only primitives: typed API client, DOM builder, history router, app state/theme, formatting, inline icons.

## WHERE TO LOOK
| Task | File | Notes |
|------|------|-------|
| API calls | `api.ts` | `api.*` methods, `ApiError`, 15s timeout, same-origin credentials |
| DOM building | `dom.ts` | `el`, `append`, `mount`, `button`, `linkButton`, `setBusy`, `clear` |
| Routing | `router.ts` | `startRouter`, `navigate`, `currentRoute`; intercepts same-origin anchors |
| App state and theme | `store.ts` | `bootstrap`, `getState`, `isLoggedIn`, `setSession`, `logout`, theme helpers |
| Formatting | `format.ts` | `formatRp`, `formatDateTime`, `formatMdn`, `initials`, `normalizeMdn` |
| Icons | `icons.ts` | Lucide paths, `IconName`, `icon(name, size)` |
| Shared UI | `../components.ts` | shell, cards, dialog, toast; built on these primitives |

## CONVENTIONS
- `request()` turns every non-2xx into `ApiError(status, code, message)`. A 401 on non-admin paths dispatches `smatpren:unauthorized`; `main.ts` logs out and redirects. Admin calls handle 401 locally.
- Only JSON bodies get `Content-Type`; every request sends `credentials: 'same-origin'` and a 15s `AbortSignal.timeout`.
- `el()` props are `class`, `text`, `attrs`, `dataset`, `on`, `style`. Children accept nodes, strings, numbers, arrays, and skip `null`/`undefined`/`false`.
- `button()` always wraps its label in `.btn__label`; relabel code must target that span. `setBusy()` toggles `aria-busy` and appends `.btn__spinner`.
- `navigate(to, replace?)` re-renders when the URL is unchanged. `startRouter` handles `popstate` plus delegated same-origin link clicks, so views use plain `<a href>`.
- `getState()` throws before `bootstrap()`. Session state is memory-only. Theme persists under `smatpren-theme` and is mirrored by `public/theme-boot.js` before paint.
- `format.normalizeMdn` must stay aligned with `functions/lib/auth.ts` (same `088`/`6288` → `6288` rules).
- `icon()` writes a static path string with `innerHTML`; add glyphs to `paths` so `IconName` stays exhaustive.

## ANTI-PATTERNS
- Views must not call `fetch` directly; add a method to `api`.
- Never store session or auth data in Web Storage; only the theme key is allowed.
- Never import `functions/*` or `node:*` into `src/*`; the tsconfigs and runtime are separate.
- Don't mutate `AppState` directly; use `setSession`/`logout` so redirects and UI stay consistent.
- Don't build user or server text as HTML strings; keep it in `textContent` through `el({ text })`.
