# smatpren-web Design System

## 0. Research Log

- **Design read:** a consumer prepaid-telco account and checkout app for Indonesian subscribers, with an operational fintech language, leaning toward flat tonal surfaces, pill actions, and one rose accent. The screen exists to answer three questions fast: who am I signed in as, how much pulsa do I have, and what am I buying.
- **Embedded references:** shortlisted `revolut`, `wise`, `vodafone` → picked `taste-skill.md` (execution discipline) + `revolut.md` (flat surfaces, universal pill buttons, near-black/white hierarchy, zero shadows) because this is a money-and-balance utility, not a marketing page or a telecom monument.
- **Lazyweb:** 2 queries (`telco prepaid app dashboard balance packages`, `fintech payment checkout methods QRIS`), 3 screens viewed: Mint Mobile “Add more data” (large price-led add-on rows, balance line above), Xfinity account overview (welcome header, quick actions, persistent bottom tabs), Stripe Dashboard “Share payment link” (centered QR, amount and product above it, one primary action). Layout grammar taken: balance first, one dominant purchase action, QR as the object of the payment screen, bottom tabs on mobile.
- **StyleGallery:** fetched `CATALOG.md`; applied `scroll-body-shell` (fixed shell, one scrolling body), `page-grid` (centered content track), `ram-grid` (package cards repeat by available width), `split-screen` (login and checkout two-pane at wide widths), `tab-strip` (catalog filters), `panel-layout` (checkout summary + payment panel).
- **Imagen drafts:** skipped — an authenticated utility app has no bitmap hero or editorial imagery; the product UI itself is the visual contract. No stock photography is used.
- **Skipped lanes:** none of the reachable research lanes; no generated imagery by choice above.

## 1. Atmosphere & Identity

A calm prepaid command centre: warm paper in light mode, charcoal in dark mode, black balance panel, one rose action. It should feel like a banking app that happens to sell data packages — precise, quiet, and honest about money. The signature is the contrast between the near-black balance panel and the off-white page, with pill controls and hairline separations instead of shadows.

The app never pretends a transaction succeeded. Demo mode is labelled everywhere it can affect a decision.

## 2. Colour

### Palette

| Role | Token | Light | Dark | Usage |
|---|---|---|---|---|
| Surface/primary | `--canvas` | `#f3f1ec` | `#0d0f11` | Page background |
| Surface/card | `--surface` | `#fbfaf7` | `#16191c` | Cards, panels, fields |
| Surface/secondary | `--surface-2` | `#ece8e0` | `#1e2226` | Quiet controls, selected rows |
| Surface/elevated | `--surface-3` | `#ffffff` | `#252a2f` | Dialogs, menus |
| Text/primary | `--ink` | `#14161a` | `#f4f1ec` | Headings, body |
| Text/secondary | `--ink-2` | `#565c64` | `#b9b4ad` | Supporting copy |
| Text/tertiary | `--ink-3` | `#5f656c` | `#8c8882` | Placeholder, metadata |
| Border/default | `--line` | `#ded9d1` | `#2c3136` | Hairlines, card edges |
| Border/strong | `--line-strong` | `#c6c0b6` | `#41474d` | Inputs, selected outlines |
| Accent/primary | `--accent` | `#b3123c` | `#fb7185` | Links, active markers, focus-visible ring |
| Accent/fill | `--accent-fill` | `#b3123c` | `#f4f1ec` | Primary button background |
| Accent/fill-hover | `--accent-fill-hover` | `#8f0e30` | `#ffffff` | Primary button hover |
| Accent/on-fill | `--on-accent` | `#ffffff` | `#14161a` | Primary button label |
| Accent/soft | `--accent-soft` | `#f9e3e9` | `#3a1520` | Selected wash, demo badge |
| Status/success | `--success` | `#0f6b5c` | `#5eead4` | Paid, active |
| Status/success-soft | `--success-soft` | `#d9f3ec` | `#10302b` | Success wash |
| Status/warning | `--warning` | `#8a4b00` | `#fbbf24` | Pending, attention |
| Status/danger | `--danger` | `#a4161a` | `#fca5a5` | Failure, destructive |
| Focus ring | `--focus` | `#b3123c` | `#fb7185` | `:focus-visible` only |

### Rules

- One accent: rose. It marks the primary action, the selected state wash, links, and focus. Nothing decorative carries it.
- Status colours are semantic only and never used as decoration.
- No gradients as page or card backgrounds. The balance panel is a solid ink surface.
- No pure `#000000` or `#ffffff` as a page surface.
- The warm paper canvas is intentional. `detect.json` turns off the generic `cream-palette` slop rule for this project so the design-system choice is not reported as an accident.

## 3. Typography

### Scale

| Level | Size | Weight | Line height | Tracking | Usage |
|---|---|---|---|---|---|
| Display | `2.75rem` / 44px | 600 | 1.05 | -0.03em | Login statement, page hero |
| H1 | `2.125rem` / 34px | 600 | 1.1 | -0.025em | Page title |
| H2 | `1.625rem` / 26px | 600 | 1.2 | -0.02em | Section heading |
| H3 | `1.25rem` / 20px | 600 | 1.3 | -0.01em | Card title |
| Body | `1rem` / 16px | 400 | 1.55 | 0 | Default |
| Body/sm | `0.875rem` / 14px | 400 | 1.5 | 0 | Supporting copy |
| Label | `0.75rem` / 12px | 600 | 1.4 | 0.02em | Field and metadata labels |
| Overline | `0.6875rem` / 11px | 600 | 1.3 | 0.08em | Uppercase field labels only |

### Font Stack

- Primary: `"Manrope", "Avenir Next", "Segoe UI", system-ui, sans-serif` (self-hosted variable Manrope, OFL)
- Mono: `"SFMono-Regular", "Cascadia Mono", "Roboto Mono", ui-monospace, monospace` for references and amounts in dense rows only.
- No serif. No third family.

### Rules

- Numbers that change or align use `font-variant-numeric: tabular-nums`.
- Body copy stays at 65–75 characters per line on desktop.
- Headings wrap by design, never to four lines.

## 4. Spacing & Layout

### Base Unit

4px. Tokens: `--space-1` 4, `--space-2` 8, `--space-3` 12, `--space-4` 16, `--space-5` 20, `--space-6` 24, `--space-8` 32, `--space-10` 40, `--space-12` 48, `--space-16` 64, `--space-20` 80.

### Grid

- Max content width: 1160px.
- Page gutters: 20px mobile, 32px tablet, 48px desktop.
- Breakpoints: 640, 768, 1024, 1280.
- App shell: fixed top bar 64px, content scrolls, mobile bottom nav 64px. One scroll owner: the document (or the checkout panel's own body at wide widths), never two.

### Layout lines

- **Dashboard** — balance and next action first, then packages and activity → `page-grid` + `ram-grid` (https://github.com/changeroa/StyleGallery); scroll owner: document; anti-patterns: stat-tile wall, card inside card, centered marketing hero.
- **Login** — a single task with a trust panel → `split-screen`; scroll owner: document; anti-patterns: decorative glass, three feature cards, full-viewport form floating in the middle.
- **Checkout** — summary and payment decision side by side, QR as the object → `panel-layout` + `split-screen`; scroll owner: document on mobile, payment panel at wide widths; anti-patterns: two competing primary buttons, hidden total, QR below the fold.
- **Catalog** — repeated purchasable cards → `ram-grid`; scroll owner: document; anti-patterns: table for consumer packages, pagination when “load more” is enough.
- **All SKU** — a curated strip above a paginated comparison list → `page-grid` + `ram-grid` (a horizontal `reel` on phones) + `tab-strip` + row list; scroll owner: document; the hot strip is its own horizontal scroller; anti-patterns: nested vertical scrollbars, a table forcing horizontal page scroll, card inside card.
- **Admin** — two editable datasets behind a tab switch, edited in a native dialog → `page-grid` + `tab-strip` + row list + `dialog`; scroll owner: document, the dialog owns its own scroll; anti-patterns: stat-tile wall, nested cards, a dense table on a phone.
- **Shell** — persistent header, mobile tab bar → `scroll-body-shell`; scroll owner: main content; anti-patterns: nested scrollbars, fixed header without body offset.

## 5. Components & States

### Button

- Structure: `<button class="btn btn--primary|secondary|ghost|danger">` with a `.btn__label` slot and optional leading SVG.
- Variants: primary (accent fill), secondary (surface-2), ghost (transparent), danger (danger ink on danger-soft).
- Sizes: default 44px min height; compact 36px for row actions.
- States: default, hover (one-step tonal change), active (`translateY(1px)`), focus-visible (2px accent ring, 2px offset), disabled (`opacity .5`, no pointer), loading (spinner overlays hidden label, width fixed).
- Accessibility: native button, 44px touch target, accessible name; destructive action is never the Enter default in a dialog.

### Input / OTP

- Structure: label above input, helper below, error below helper; `inputmode`, `autocomplete="one-time-code"` for OTP.
- States: default, focus, invalid, disabled, loading. Error text is `--danger` and never colour-only.
- OTP entry: one 6-character field with `letter-spacing: .35em`, `inputmode="numeric"`, accepts pasted codes.

### Card

- Structure: tonal surface, 1px `--line`, 20px radius, 20–24px padding. No shadow.
- Variants: plain, interactive (whole card link), balance (ink surface, inverse text), summary.
- Interactive state: background steps to `--surface-2`; no transform; focus ring follows the link.

### Package card

- Structure: name + validity, quota/benefit, price, one action.
- State: default, hover, selected/current, unavailable. Selected uses a check glyph and tonal wash, never an accent border.
- Price is tabular; CTA label stays “Pilih” in every state.

### SKU card / row

- Hot card: name and category, subcategory and terms, price and code; the whole card links to the same SKU filtered in All SKU. No buy CTA, checkout stays in Paket.
- All SKU row: name and code, category and subcategory, validity and quota, price. One row per SKU, hairline separation, no nested card.
- Mobile: hot cards become a scroll-snap reel at 82% width with the next card peeking; rows stack to two columns with price top-right and actions beneath.
- States: skeleton, empty with clear-filter, error with Retry, loaded; pagination is URL state.

### Admin gate & editor

- Gate: one password field, demo hint when the fallback password is active, one primary action. An unconfigured real deployment disables the form with the env name to set.
- Dashboard: tabs All SKU / Hot SKU, search plus category select, row edit and delete, and a Hot SKU ordered list with up/down/remove plus a candidate search.
- Editor dialog: native `<dialog>`, two-column form on desktop and one column on phones, sticky actions, visible close, Escape closes, typed values stay after a failed save.

### Payment method row

- Structure: radio semantics (`role="radio"` or native input), method name, description, trailing balance/price, check glyph when selected.
- States: default, selected, disabled with reason, unavailable (min/max or eligibility), pending.
- 56px min height; whole row is the target.

### Balance panel

- Structure: ink surface, “Pulsa” label, amount, status chip, expiry line, one primary action.
- Amount is the largest number on the dashboard; it is a decision, not decoration.
- No gradient, no glow, no icon tile.

### Dialog

- Native `<dialog>`; title, body, cancel and one destructive/primary action. Backdrop is ink at 50%; surface is `--surface-3` with 20px radius and a 1px line. Escape closes; focus returns to the trigger.

### Toast / inline notice

- Inline notice lives next to the object it concerns; toast only for transient outcomes not visible in place.
- Variants: info, success, warning, danger; icon + text, no colour-only signal.

### Skeleton & empty/error

- Skeleton mirrors the final layout shape, one pulse at 1.6s gated by reduced motion.
- Empty state names what belongs here and offers the next action.
- Error state names the cause and offers Retry; an unknown read is never drawn as empty.

### State table

| Screen / state | Decided by | User sees | Next action | Requests | Must not show |
|---|---|---|---|---|---|
| Login / idle | no session | phone/email tabs, MDN field | Send OTP | none | account data |
| Login / OTP sent | request success | 6-digit field, masked MDN, resend timer | Verify / change number | none | old error |
| Login / verifying | verify pending | locked form, spinner in button | none | one verify | second submit |
| Login / error | request/verify failure | cause beside the field | Retry / edit | retry only | “code sent” as success |
| Dashboard / loading | first read pending | balance and card skeletons | none | session + account + packages + history | Rp 0, empty states |
| Dashboard / error | read failed | cause banner + retry; other regions retry independently | Retry | failed read only | stale data as current |
| Dashboard / loaded | reads settled | balance, status, packages, activity | buy | none | spinners |
| Catalog / loading | packages pending | card skeletons | none | packages | “no packages” |
| Catalog / filter empty | filter returns zero | filter-specific empty message | clear filter | none | server error |
| All SKU / loading | page or hot read pending | skeletons in that region only | none | `/api/skus`, `/api/skus/hot` | zero count, empty state |
| All SKU / read failed | read failed | cause + Retry beside that region | Retry | failed read only | empty state as a fact |
| All SKU / filter empty | zero results | filter-specific empty message | Hapus filter | none | server error |
| All SKU / page N | URL `page=N` | page N rows, pager says page N of total | prev / next | one page read | page 1 presented as current |
| Admin / session unknown | admin session pending | header + skeleton | none | `/api/admin/session` | login form or SKU data |
| Admin / signed out | no admin cookie | password form, demo hint | Masuk | none | SKU data |
| Admin / not configured | no `ADMIN_PASSWORD` in real mode | warning naming the env var, form disabled | set env | none | a login attempt |
| Admin / login failed | wrong password / rate limit | cause beside the form | retry later | one login | “signed in” |
| Admin / saving | write pending | dialog locked, spinner in the save button | none | one write | second write |
| Admin / save failed | validation or conflict | typed values kept, cause in the dialog | edit / retry | none until retry | saved toast, cleared form |
| Admin / hot saving | hot order write pending | hot list dimmed, controls inert | none | one hot write | second hot write |
| Checkout / loading | quote pending | summary skeleton, method skeleton | none | quote | price 0 |
| Checkout / ready | quote + options | total, PULSA with balance, QRIS | choose method | none | unavailable methods as enabled |
| Checkout / method unavailable | option ineligible or out of range | disabled row + reason | choose other | none | generic failure |
| Checkout / pulsa confirm | user pressed pay | dialog with exact amount and irreversibility | cancel / debit | none yet | success |
| Checkout / submitting | write pending | locked dialog, spinner | none | one write | second write |
| Checkout / pulsa success | server success | success state + new package/balance note | back to dashboard | refresh account | old pending state |
| Checkout / pulsa failed | server business error | exact message in dialog | retry or cancel | retry only | “paid” |
| Checkout / QRIS creating | order pending | QR panel skeleton | none | one order | stale QR |
| Checkout / QRIS pending | order + reference | QR image/redirect, reference, countdown, status | check status / open link | status poll | “paid” |
| Checkout / QRIS paid | status success | paid state and receipt reference | back | status until settled | QR as payable |
| Checkout / QRIS expired/failed | status/timeout | cause + retry | create new order | new order after confirm | old reference as current |
| History / loading | read pending | row skeletons | none | history | “no transactions” |
| History / empty | zero rows | empty message | buy a package | none | error |
| Session expired | 401 after refresh failure | session-ended notice on login | sign in again | none | stale account |
| Demo mode | env flag | persistent demo badge on every money surface | none | demo fixtures | real-looking success without label |

## 6. Motion & Interaction

| Type | Duration | Easing | Usage |
|---|---|---|---|
| Micro | 120ms | ease-out | Press, hover, toggle |
| Standard | 220ms | ease-in-out | Panel, dialog, tab |
| Emphasis | 420ms | `cubic-bezier(.16,1,.3,1)` | First view content arrival |

- Only `transform`, `opacity`, `filter`.
- Press feedback is `translateY(1px)`; no scale bouncing.
- Hover changes surface tone, not size or position.
- `prefers-reduced-motion: reduce`: positional motion becomes a cross-fade; spinners become a static “Memproses…” label.
- Status polling uses an `aria-live="polite"` line, not a flashing badge.

## 7. Depth & Surface

- Strategy: **tonal-shift + 1px borders**, no drop shadows except dialog backdrop (which is a scrim, not elevation).
- Radius: `--radius-sm` 10px (inputs), `--radius-md` 14px (small panels), `--radius-lg` 20px (cards, dialogs), `--radius-full` 999px (buttons, chips).
- Nested corners are concentric.
- No backdrop-filter, no glass, no mesh gradients, no glow.

## 8. Accessibility Constraints & Accepted Debt

### Constraints

- WCAG 2.2 AA: text 4.5:1, large text 3:1, icons/control edges 3:1, both themes.
- Visible `:focus-visible` ring on every control, never covered by the sticky header or bottom nav.
- Pointer targets at least 24×24 CSS px (touch targets 44×44 where the action is primary).
- Full keyboard reachability; dialog traps focus and returns it.
- Reflow at 320px with no horizontal scroll of primary content; text-spacing overrides do not clip.
- `prefers-reduced-motion` respected.
- Auth: paste and password managers work; OTP is not a cognitive test.

### Accepted Debt

| Item | Location | Why accepted | Owner / Exit |
|---|---|---|---|
| Rate limiting is per-isolate, not durable | `functions/lib/rate-limit.ts` | Counters live in isolate memory; cold isolates reset them | Add a Durable Object or KV counter when traffic justifies it |
| Demo account state does not persist across isolates | `functions/lib/demo.ts` | Stateless demo mode has no database; the badge says demo | Persist in KV if demo sessions need history |

## 9. Ideal State & Gap Ledger

- **Sources read in full:** `taste-skill.md`, `revolut.md`, `layout-skill.md`, `state-and-flow.md`, `craft-floor.md`, `design-system-architecture.md`; Lazyweb screenshots viewed (Mint Mobile, Xfinity, Stripe Dashboard).
- **Persona:** Indonesian prepaid SmartFren subscriber on a phone, often on mobile data, checking balance and buying a package quickly; secondary desktop use for the same account.
- **Journey steps:** open app → sign in with OTP → see balance and status → choose package → choose QRIS or pulsa → complete or resume payment → confirm result.
- **Ideal state:** after sign-in the balance and the one buy action are the first things on screen; every price is the server’s price; every write has a visible pending state and an exact outcome; no screen shows Rp 0 before the read settles; payment methods that cannot work are disabled with a reason.

| ID | Screen / state | Gap | Principle or rule broken | Evidence | Fix | Proof | Status |
|---|---|---|---|---|---|---|---|
| G1 | Dashboard 390 | Balance amount broke into `Rp` / `50.000` because the top row competed with status chips. | One dominant number per screen; reflow at 320. | First 390 capture | Stack `.balance__top` below 640px; keep the amount on one line. | `final-dashboard-390-light.png`, 320 capture with `scrollWidth == innerWidth` | fixed |
| G2 | Dashboard real catalog | First four “recommended” packages were game vouchers and a duplicate name. | Recommendations must be meaningful, not price-sorted noise. | Real 1440 capture | Exclude game/voucher names and product types; dedupe by normalized name. | Real 1440 re-check showed four data packages | fixed |
| G3 | Dashboard dark | “Aktif” chip used white-on-light on the inverted balance panel and nearly vanished. | Status must remain legible in both themes. | First dark 1440 capture | Derive border/background from `--balance-ink` with `color-mix`. | `final-dashboard-390-dark.png` | fixed |
| G4 | QRIS paid result | The result screen did not repeat that the transaction was a demo. | Never present simulated money as real. | First paid capture | Add a demo notice inside every result panel when `config.demo`. | `final-qris-paid-1440.png` includes “Mode demo: hasil ini simulasi” | fixed |
| G5 | Login 390 | The brand panel consumed roughly half the first screen, pushing the form down. | First action should be visible without a scroll on a phone. | First 390 login capture | Compact brand statement and panel padding below 860px. | `final-login-320.png` | fixed |
| G6 | History real | Rows showed a bare `—` for the missing date and no useful subtitle. | An unknown must not look like a broken fact; show what is known. | Real history capture | Use `filterValidity · totalBenefit` as subtitle and omit the date when null. | Unit test for `getHistory` + final history render | fixed |
