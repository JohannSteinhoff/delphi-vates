# Delphi Vates — Paper Trading Simulator

> Project brief + live status. Pivoted 2026-07-22 from a prediction-market
> probability dashboard (Kalshi/Polymarket/Manifold) into a paper day-trading
> simulator. The old product's history is in git log, not here.

## What we're building

A platform to practice **day trading against real market prices with fake
money**, on **any US stock, ETF, or crypto symbol the user picks** — not a
hardcoded curated list. Each signed-in user gets their own independent
portfolio (starting cash, positions, order history), places market and limit
orders, and sees them fill against real quotes.

## Who it's for / why it exists

The developer (Johann Steinhoff, github.com/JohannSteinhoff) is a recent CS
grad building a portfolio-grade project. Goals, in priority order:

1. **Engineering signal for interviews**: real-time order execution, a
   trustworthy server-side ledger, normalizing a live market-data API,
   scheduled background jobs. Complements his other projects (Tender, a
   recipe app — vanilla JS + Vite + Firebase + Vitest).
2. Deployed at a real URL (https://delphi-vates.web.app) with a strong
   README.
3. Real users are a bonus, not the primary goal.

Tech preferences (unchanged from before the pivot): **vanilla JS ES modules +
Vite**, **Firebase** (Firestore, Hosting, Auth with Google sign-in, Cloud
Functions), **Vitest** for tests.

## Architecture

Alpaca Paper Trading is used **only as a market-data + realistic-quote
source**, not as the brokerage of record — a personal Alpaca account is a
single paper account/balance and can't host independent portfolios per app
user. So Delphi Vates keeps its own per-user ledger in Firestore, and Alpaca
just answers "what's this symbol trading at" and "what symbols exist."

```
Browser (vanilla JS + Vite)
 ├─ Firebase Auth (Google sign-in)
 ├─ Firestore reads: users/{uid}, positions, orders, trades  (read-only to owner)
 └─ Cloud Functions callables: placeOrder, cancelOrder, marketData, searchSymbols

Cloud Functions (Node, requires Blaze plan)
 ├─ onCreate(auth user) → seed users/{uid} with starting cash
 ├─ placeOrder(callable) → fetch Alpaca quote, run src/lib/trading/fill.js,
 │                          write order+trade+position+cash in one transaction
 ├─ cancelOrder(callable) → mark an open order cancelled
 ├─ marketData / searchSymbols(callable) → proxy Alpaca Data API (keeps the
 │                                          API secret server-side)
 └─ onSchedule (every ~1-5 min) → scan open limit orders across all users
                                    (collectionGroup query), fill any that
                                    cross the live quote

Firestore
 users/{uid}:                      cash, createdAt
 users/{uid}/positions/{symbol}:   qty, avgCost, assetClass
 users/{uid}/orders/{orderId}:     symbol, side, type, qty|notional,
                                     limitPrice, status, createdAt, filledAt,
                                     filledAvgPrice
 users/{uid}/trades/{tradeId}:     append-only fill log
```

Rules: client can only *read* its own uid's docs; every write goes through a
Cloud Function using the Admin SDK (bypasses rules), so cash/position math can
never be forged client-side. See `firestore.rules`.

This replaced the old GitHub Actions cron pattern (fine for one-directional
platform→Firestore polling, useless for a synchronous "click buy, get a
fill") with Cloud Functions for anything interactive, and a Cloud
Functions `onSchedule` (not GH Actions) for the one remaining background job
(limit-order fills) — keeps all trading backend logic in one deployable unit.

## Verified Alpaca API facts (checked live 2026-07-22, via docs, not yet against a real key)

- Trading API base: `https://paper-api.alpaca.markets` (paper) vs
  `https://api.alpaca.markets` (live — unused here). Auth headers:
  `APCA-API-KEY-ID` / `APCA-API-SECRET-KEY`.
- `POST /v2/orders`: `symbol, qty|notional, side, type, time_in_force,
  limit_price`. Response: `id, status, filled_qty, filled_avg_price,
  filled_at, canceled_at`. We don't actually place orders on Alpaca's book —
  we only read quotes from it and run our own fill logic — but the shape is
  worth knowing since `src/lib/trading/fill.js`'s order object should stay
  close to it.
- Market Data API base: `https://data.alpaca.markets/v2/...`. **Free Basic
  plan (what a new paper account gets) = real-time IEX-only quotes**, not
  delayed. Full SIP consolidated tape is a paid tier we don't need.
- `GET /v2/assets?asset_class=us_equity&status=active` → every tradable
  symbol (`symbol, name, class, tradable, exchange, ...`) — the "no
  hardcoding" symbol universe, same role as the old `kalshi-series.json`
  static index.
- **Not yet verified live**: exact crypto data endpoint path
  (`data.alpaca.markets/v1beta3/crypto/us/...` per docs, unconfirmed),
  `/v2/clock` shape for market-hours checks, actual quote JSON field names
  (`bp`/`ap` vs `bid_price`/`ask_price` — confirm before writing
  `src/lib/normalize/alpaca.js`).

## Build order / status

**Phase 0 — Cleanup: DONE (2026-07-22).** Removed all prediction-market code
(`fetchers.js`, `normalize/{kalshi,polymarket,manifold}.js`, `curate.js`,
`search.js`, `history.js`, `aggregate.js`, `chart.js`, `detail.js`,
`store.js`, `questions.json`, `scripts/{poll,backfill,build-kalshi-index}.mjs`,
`.github/workflows/{poll,backfill}.yml`, their tests/fixtures). Note: the old
`chart.js` turned out to be more probability-specific than assumed (hardcoded
0–100% axis, platform-keyed `--series-*` CSS vars) — Phase 5 writes a fresh
generic SVG line chart (reusing the *technique* — dependency-free SVG,
crosshair, tooltip — not the file).

**Phase 1 — Auth + account bootstrap: partially done.** Client-side wired:
`src/lib/auth.js` (Google sign-in), `src/lib/account.js` (live `users/{uid}`
read), minimal UI in `src/main.js` (sign-in button, cash readout).
`firestore.rules` rewritten for the new collections. **Blocked**: the
`onCreate` Cloud Function that actually seeds `users/{uid}` with starting
cash doesn't exist yet — needs `functions/` scaffolding + Blaze plan (see
Setup below), so signing in currently shows "no portfolio yet."

**Phase 2 — Market data: not started.** `functions/` project, `marketData`/
`searchSymbols` callables, `scripts/build-alpaca-index.mjs` →
`public/alpaca-assets.json`, `src/lib/normalize/alpaca.js` (+ fixtures).

**Phase 3 — Order placement (market only): not started.**
`src/lib/trading/fill.js` (pure `computeFill(order, quote)`, tested),
`placeOrder` callable, buy/sell ticket UI, positions/cash display.

**Phase 4 — Limit orders: not started.** `type: 'limit'` support,
`onSchedule` watcher, `cancelOrder` callable + UI.

**Phase 5 — History/charts: not started.** New generic SVG price chart
(see Phase 0 note), backed by Alpaca bars via the `marketData` callable.

**Phase 6 — Polish: not started.** New README, disclaimer footer, deploy,
smoke test.

## Setup steps only Johann can do (blocking Phase 2+)

1. Sign up for an Alpaca account, generate **paper trading** API key/secret
   (free, no funding required).
2. Upgrade the `delphi-vates` Firebase project to the **Blaze plan** (needed
   for Cloud Functions; free tier covers this app's scale, but needs a
   billing card on file).
3. Once `functions/` exists: add `ALPACA_KEY_ID` / `ALPACA_SECRET_KEY` as
   Firebase Functions secrets (`firebase functions:secrets:set`).
4. Confirm starting fake cash amount — defaulting to **$100,000** unless told
   otherwise.

As of 2026-07-22 none of these were confirmed done.

### Verified environment quirks (this machine)

- WSL2 (NAT mode) + project on `/mnt/c`. Node is **Windows Node via interop**:
  use `node.exe` (bare `node` not found); `npm`/`npx` resolve to Windows npm.
  Windows node.exe cannot read WSL-only paths like `/tmp` — pipe via stdin.
- The Vite dev server binds on the Windows side; WSL `curl localhost` can NOT
  reach it — probe with `powershell.exe -Command "Invoke-WebRequest ..."` or
  a headless Edge screenshot/dump-dom.
- Headless screenshots: `"/mnt/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
  --headless --screenshot='C:\...' --virtual-time-budget=20000 <url>` works
  for static content.
- **New quirk found 2026-07-22: `indexedDB.open()` hangs forever in this
  machine's headless Edge** (both `--headless` and `--headless=new`, any
  `--virtual-time-budget`) — `onsuccess`/`onerror` never fire. Firebase Auth's
  persistence layer depends on IndexedDB, so `onAuthStateChanged` never calls
  back headlessly, and any UI gated on auth state (sign-in button, account
  data) won't render in a headless screenshot even though the code is
  correct. Confirmed via a manual `indexedDB.open('__probe__')` probe with no
  callback firing. **Verify auth/Firestore-gated UI in a real browser tab**,
  not headless Edge; headless screenshots are still fine for non-auth-gated
  static content (this is how the sign-in *button* not appearing in the
  Phase 1 screenshot was diagnosed as an environment issue, not a code bug).

## Working style notes for the agent

- Verify API responses yourself before building parsers — the Alpaca facts
  above are docs-only, not yet checked against a real key/account.
- Normalizers and order-fill logic should be pure functions with Vitest
  tests using captured/synthetic fixtures — same pattern as the old
  `tests/normalize.test.js`, just for `alpaca.js`/`fill.js` now.
- Keep the frontend framework-free unless Johann asks otherwise.
- All ledger-mutating writes (starting cash, fills, cash/position updates)
  must go through Cloud Functions with the Admin SDK — never let the client
  write `users/{uid}` or its subcollections directly; that's the whole point
  of the rules being read-only to the client (see `firestore.rules`).
- Kept the "Delphi Vates" name and Firebase project id across the pivot to
  avoid re-provisioning hosting — only the product/tagline changed.
