# PROJECT KNOWLEDGE BASE

**Generated:** 2026-11-29
**Branch:** main

## OVERVIEW
Indonesian prepaid SmartFren web app: framework-free Vite/TypeScript SPA plus Cloudflare Pages Functions. Real SmartFren/Paggr calls by default; `DEMO_MODE=1` swaps fixtures and never moves money. An admin-managed 196-row SKU catalogue persists in D1 (`DB` binding) or per-isolate memory.

## STRUCTURE
```
smatpren-web/
├── functions/
│   ├── _middleware.ts      # CSP + security headers on every response
│   ├── api/[[path]].ts     # /api/* catch-all -> lib/api.ts
│   └── lib/                # backend: router, upstream adapters, cookies, SKU store
├── src/
│   ├── main.ts             # bootstrap, route table, auth redirects
│   ├── components.ts       # shell, topbar, cards, dialogs, toasts
│   ├── lib/                # api client, DOM builder, router, store, format, icons
│   ├── views/              # one renderX() per page
│   └── styles/             # tokens + base + components + views + sku + responsive
├── shared/types.ts         # frontend/backend view contracts
├── test/                   # bun:test: api, demo, session, sku, upstream
├── scripts/import-skus.mjs # CSV -> functions/lib/sku-seed.ts
├── public/                 # theme-boot.js, fonts, demo-qris.png, _headers/_redirects
└── wrangler.toml           # Pages + D1 binding DB
```

## WHERE TO LOOK
| Task | Location | Notes |
|------|----------|-------|
| API route table | `functions/lib/api.ts` | single `handleApi` if-chain |
| Session cookie | `functions/lib/session.ts` | AES-GCM, HttpOnly, refresh rotation |
| Admin gate | `functions/lib/admin.ts` | separate cookie, 12h, `SameSite=Strict` |
| SmartFren adapters | `functions/lib/auth.ts`, `catalog.ts`, `payments.ts`, `http.ts` | auth, JSON-RPC, Paggr QRIS/pulsa |
| Reward catalogue | `functions/lib/rewards.ts` | SmartPoin status → sp-web JWT → hadiah + tukar poin |
| Daily check-in | `functions/lib/daily.ts` | treasurehunt check-in + hadiah poin harian |
| Active plan | `functions/lib/catalog.ts` | `getActivePlan` uses InfoService A13 params |
| Env + upstream hosts | `functions/lib/config.ts` | `Env`, `HOSTS`, `DEVICE`, `deviceHeaders` |
| SKU persistence | `functions/lib/sku-store.ts` | D1 when `env.DB`, else memory |
| Generated SKU data | `functions/lib/sku-seed.ts` | 196 rows; regenerate, never edit |
| Demo fixtures | `functions/lib/demo.ts` | OTP `123456`, saldo 50k, fake QRIS |
| Client bootstrap | `src/main.ts` | `bootstrap()` then router |
| Client primitives | `src/lib/` | api, dom, router, store, format, icons |
| Shared UI | `src/components.ts` | shell/nav/cards/dialog/toast/notice |
| Page views | `src/views/*.ts` | each exports `renderX(): HTMLElement` |
| SKU purchase flow | `src/views/skus.ts`, `src/components.ts` | hot cards + custom-code detail → checkout |
| Points flow | `src/views/rewards.ts`, `src/styles/rewards.css` | catalogue, redeem dialog, daily claim |
| Design tokens | `src/styles/tokens.css` | light/dark variables; DESIGN.md |
| Tests | `test/*.test.ts` | `bun:test`, fake `globalThis.fetch` |
| Security headers | `functions/_middleware.ts` | CSP, HSTS, Permissions-Policy |

## CODE MAP
| Symbol | Type | Location | Refs | Role |
|--------|------|----------|------|------|
| `Env` | interface | `functions/lib/config.ts` | 13 | backend env/binding contract |
| `el` | function | `src/lib/dom.ts` | 10 | single DOM builder |
| `api` | const object | `src/lib/api.ts` | 9 | all client HTTP calls |
| `appError` | function | `functions/lib/errors.ts` | 8 | typed API failure |
| `getState` | function | `src/lib/store.ts` | 8 | app config + session |
| `pageHead` | function | `src/components.ts` | 8 | every page header |
| `ApiError` | class | `src/lib/api.ts` | 8 | client error surface |
| `PackageView` | interface | `shared/types.ts` | 7 | package contract |
| `linkButton` | function | `src/lib/dom.ts` | 7 | anchor styled as button |
| `append` | function | `src/lib/dom.ts` | 7 | child mounting |
| `button` | function | `src/lib/dom.ts` | 7 | `.btn__label` contract |
| `icon` | function | `src/lib/icons.ts` | 7 | inline Lucide SVG |
| `errorState` | function | `src/components.ts` | 7 | retry UI |
| `normalizePackage` | function | `functions/lib/catalog.ts` | 2 | upstream → `PackageView` |
| `getSkuStore` | function | `functions/lib/sku-store.ts` | 1 | D1/memory selection |

## CONVENTIONS
- Explicit `.ts` in imports under `functions/`, `shared/`, `test/`; browser source imports extensionless. Both tsconfigs enable `allowImportingTsExtensions`.
- Two typecheck configs: client `tsconfig.json` (DOM + `bun-types`), functions `tsconfig.functions.json` (WebWorker + workers-types). Only `shared/types.ts` crosses the boundary.
- API errors use `{ error: { code, message, details? } }`; `handleApi` maps thrown `AppError` through `errorResponse`. All JSON responses are `Cache-Control: no-store`.
- Write endpoints order: `assertSameOrigin` (no Origin allowed) → auth guard → `readJson` (`application/json`, object body) → field validation.
- Money and dates use `id-ID`; prices are integer IDR and labels come from `formatRp`. UI copy is Indonesian; identifiers and comments are English.
- Routes are pathnames: `/`, `/paket`, `/sku`, `/poin`, `/riwayat`, `/akun`, `/checkout`, `/login`, `/admin`. `/checkout` reads `?code=`; `/sku` keeps `q`, `category`, `page` in the URL; `/poin` keeps `category`, `page`.
- Points use the SmartPoin status token to mint a short-lived sp-web JWT server-side. The token and JWT never reach the browser; `/api/rewards*` returns only normalized views.
- Reward redemption (`POST /api/rewards/:id/redeem`) and daily check-in (`POST /api/rewards/daily/claim`) are writes and require `{ confirm: true }`. Redemption spends points irreversibly; daily check-in is once per day.
- Daily check-in reads `GET /v3/treasurehunt/check-in` with `Authorization: Bearer <session>`, `sessionId: <session>`, and the app headers; the claim is the matching `POST`.
- Every public SKU surface links to `/checkout?code=`: Hot SKU cards, SKU table rows, and custom-code detail. Admin rows keep edit/delete only.
- Admin rename sends a new `code` in `PUT /api/admin/skus/:code`; the old row is replaced and a duplicate returns 409.
- Custom SKU detail uses `getPackageDetail` from the `sf2` CLI reference. Demo mode falls back to the SKU store via `packageFromSku`; real mode falls back to the live catalogue.
- Active plan uses InfoService `getActivePlanInfo` with the A13 param layout (session duplicated at index 1). A non-success status returns an empty section; `benefits.resultPackages` and `resultMainBenefit`/`resultOtherBenefit` drive the dashboard.
- `purchaseModes` has no admin input. Existing values survive edits; new SKUs are created with an empty value.
- History status comes only from explicit upstream fields. Missing status is `unknown` and renders neutral; live `getTransactionHistoryRev` can return offer cards without status/date.
- Pulsa checkout is not gated by local balance: the quote keeps it enabled and the server validates the debit. Never render a negative remainder.
- Checkout results expose optional `raw` upstream bodies (QRIS order/status, pulsa, payment errors). Render them as textContent JSON and never log or persist them.
- Views own local state and repaint separate slots as skeleton → data or error. `main.ts` mounts them inside `shell()`; there is no global render loop.
- No runtime dependency: `package.json` has devDependencies only. Tests need Bun 1.4+.
- `src/styles.css` import order is the cascade contract. Tokens live only in `tokens.css`; breakpoints are 1024/860/640/400.
- Demo money surfaces must show `demoNotice`; keep `demo` flags in API payloads.

## ANTI-PATTERNS (THIS PROJECT)
- Never log, persist, or expose SmartFren tokens; they live only in the encrypted HttpOnly cookie. The SmartPoin token and sp-web JWT stay server-side.
- Never put session or auth data in Web Storage; only the theme key `smatpren-theme` is allowed.
- Never assign user/server text with `innerHTML`; `el()` + `textContent` only. `src/lib/icons.ts` is the single sanctioned `innerHTML`.
- Never bypass `requireSession`/`requireAdmin`, `assertSameOrigin`, or purchase confirmations (`confirm: true` QRIS, `confirm: 'DEBIT'` pulsa).
- Never hand-edit `functions/lib/sku-seed.ts`; regenerate with `bun scripts/import-skus.mjs`.
- Never assume D1 persistence: without `env.DB`, SKU edits live per isolate and vanish.
- No shadows, glass, gradients, second accent, or new font families (DESIGN.md).
- Never present a demo result as real money movement.
- Never default a missing history status to success; unknown statuses stay neutral ("Tanpa status").
- Never block pulsa checkout on `account.balance < price` or disable the method client-side; surface the upstream result instead.
- Never log or persist raw payment bodies, and never show them outside the authenticated checkout result.
- The user-facing product is finished: no unnecessary technical copy (cookies, tokens, storage, sessions, API/server internals) unless explicitly requested. Keep such details in docs only.

## UNIQUE STYLES
- One if-chain API router in `handleApi`; no server framework.
- `SkuStore` interface with memory and D1 implementations sharing one seed.
- Views are stateful closures that replace their own slots, not a reactive framework.
- Upstream JSON is treated as unknown and normalized through `asRecord`/`pick*`.
- Rate limits and the catalogue cache are in-memory per isolate, an accepted debt.

## COMMANDS
```bash
npm install
npm run dev                 # Vite :5173, proxies /api -> 127.0.0.1:8788
npm run build               # dist/
npm run pages:dev           # wrangler pages dev dist --port 8788 (build first)
npm run typecheck           # both tsconfigs
npm test                    # bun test ./test --timeout 30000
npm run check               # typecheck + test
npx wrangler pages deploy dist
npx wrangler pages functions build --outdir .wrangler/functions-build
bun scripts/import-skus.mjs ../cli/data/skus.csv
```

## NOTES
- `wrangler.toml` ships a placeholder `database_id`; create D1 `smatpren-skus` and replace it before deploy.
- Schema and seed run lazily on first SKU request (`CREATE TABLE IF NOT EXISTS`, `INSERT OR IGNORE`), so reseeding never overwrites admin edits.
- Demo defaults: OTP `123456`, email `demo@smatpren.id` / `demo1234`, admin fallback `admin12345`, saldo Rp 50.000. Real mode needs `SESSION_SECRET` ≥16 chars; admin needs `ADMIN_PASSWORD` ≥8.
- `getCatalog` caches per MDN for 120s per isolate; `getPackageDetail` tries legacy RPC before the catalogue.
- CSP allows same-origin scripts/styles and `https:` images (QR codes).
- Tests call `handleApi` directly and fake `globalThis.fetch`; there is no browser test harness.
