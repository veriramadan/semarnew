# functions/lib — BACKEND DOMAIN

**Why this file:** score 9 (52 cross-directory imports, 162 top-level symbols). Owns upstream, auth, and persistence rules.

## OVERVIEW
Domain layer behind `functions/api/[[path]].ts`. Every module receives `Env` explicitly; no module reads `process.env`.

## WHERE TO LOOK
| Task | File | Notes |
|------|------|-------|
| API routing | `api.ts` | `handleApi` if-chain returns `Response` |
| Env, hosts, device headers | `config.ts` | `HOSTS`, `DEVICE`, `isDemo`, `sessionSecret`, `deviceHeaders` |
| Errors and responses | `errors.ts` | `AppError`, `appError`, `jsonResponse`, `readJson`, `assertSameOrigin` |
| Upstream fetch | `http.ts` | 20s default timeout, JSON parse, `pick*` accessors |
| User session | `session.ts` | AES-GCM, AAD `smatpren-session-v1`, cookie `smatpren_session`, 7d |
| Admin session | `admin.ts` | AAD `smatpren-admin-v1`, `smatpren_admin`, 12h, `SameSite=Strict` |
| OTP/email/refresh | `auth.ts` | MDN normalize/validate, JWT exp decode, refresh rotation |
| Account/catalog/history | `catalog.ts` | JSON-RPC adapter, catalogue cache, package normalization |
| QRIS/pulsa | `payments.ts` | Paggr `/v3/options`, `/order`, `/v2/status`; `buyPackageByBalance` |
| Reward catalogue | `rewards.ts` | SmartPoin token exchange with sp-web, reward list/detail/redeem |
| Daily check-in | `daily.ts` | treasurehunt check-in status + claim, demo fixtures |
| Demo fixtures | `demo.ts` | OTP `123456`, saldo 50k, simulated QRIS aging |
| SKU persistence | `sku-store.ts` | `SkuStore`, D1/memory, schema, seed bootstrap |
| Generated seed | `sku-seed.ts` | 196 rows from CSV; do not edit |
| Rate limit | `rate-limit.ts` | in-memory buckets keyed by `CF-Connecting-IP` |
| D1 types | `d1.ts` | minimal structural types |

## CONVENTIONS
- Guard order on writes: `assertSameOrigin` → `requireAdmin`/`loadUser` → `readJson` → field validation. Demo branches come after origin and body checks.
- `Env` fields: `SESSION_SECRET`, `DEMO_MODE`, `SF2_LANG`, `SF2_LOCATION`, `ADMIN_PASSWORD`, `DB`. New bindings belong here and in `wrangler.toml`.
- All upstream calls go through `fetchJson` (device headers + `AbortSignal.timeout`). Paggr sends `Authorization: Session <id>`; login refresh sends `Bearer <refreshToken>`.
- RPC bodies are JSON-RPC `{ id, jsonrpc: '2.0', method, params: rpcParams(session, env) }`. Status `0/1/00/200` is accepted; anything else becomes `AppError`.
- `normalizePackage` returns `null` for a missing code or `price <= 0`; the catalogue dedupes by code and sorts by price then name.
- `loadUser` refreshes when `sessionExp <= now + 120`; a failed refresh clears the cookie and throws 401 `SESSION_EXPIRED`.
- SKU codes use `^[A-Za-z0-9_-]{1,64}$`; payment references allow 3–80 of the same characters. `SkuInput.price` is an integer 0–100.000.000.
- `getSkuStore(env)` returns D1 when `env.DB` exists, else one shared `MemorySkuStore`. `ensureD1` runs schema once per DB (WeakMap) and seeds 196 rows in batches of 50.
- Rewards: `getRewardSummary` reads SmartPoin status directly. `getRewards`/`getRewardDetail`/`redeemReward` mint an sp-web JWT from the SmartPoin token and send `Authorization: Bearer <jwt>`. Never expose either token.
- Reward redemption uses `POST /api/v3/rewards/:id/redemptions?quantity=1` with `{ externalId, externalDate }`; it is final. Daily check-in uses `GET/POST /engine/v3/treasurehunt/check-in` with both `Authorization` and `sessionId`. Both writes require `{ confirm: true }` at the app API.

## ANTI-PATTERNS
- No bare `fetch`: use `fetchJson` so device headers and timeouts are never skipped.
- No tokens, cookies, or OTPs in logs; unknown errors log only `err.message`. The SmartPoin token and minted sp-web JWT are secrets too.
- Don't call reward redemption or daily claim speculatively; they mutate points. Use demo mode for UI work and only the approved test line for live smoke tests.
- No upstream URL literals outside `HOSTS`; a new browser-facing host also needs the CSP reviewed.
- Don't treat rate-limit buckets or the catalogue cache as durable; both are per-isolate `Map`s.
- Don't change `SCHEMA` or `INSERT_COLUMNS` alone: column order and the 14 bound seed values must match.
- Don't branch on `process.env`; demo behavior is `isDemo(env)` only.

## HOTSPOTS
- `api.ts` (536 lines): every endpoint. Add routes to the existing if-chain and mirror them in `test/api.test.ts`.
- `sku-store.ts` (407): dual store. Memory and D1 behavior must stay identical.
- `demo.ts` (354): fixture honesty; UI relies on the `demo` flags returned here. Reward/daily demo fixtures live in `rewards.ts`/`daily.ts`.
