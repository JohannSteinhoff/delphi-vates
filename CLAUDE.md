# Delphi Vates — Prediction Market Aggregator

> Project brief + live status. API facts were verified by live testing on
> **2026-07-16** — re-verify shapes before relying on them.

## Status (updated 2026-07-16)

**Name: Delphi Vates** (Johann's pick). Repo:
https://github.com/JohannSteinhoff/delphi-vates (public, push works via
Windows Git Credential Manager; `git credential fill` supplies the token
for API calls — verified).

Day-one milestone DONE: Vite scaffold, pure normalizers for all three
platforms (Vitest, 14 tests on captured fixtures in `tests/fixtures/`),
5 curated questions in `src/data/questions.json`, live dashboard with
spread badges / category filters / sorting, README with screenshot.
Verified rendering real numbers in headless Edge.

Firebase milestone DONE (2026-07-16): **deployed at
https://delphi-vates.web.app**, reading Firestore. Firestore rules deployed
(public read on questions, admin-only writes, users/{uid} owner-only);
data seeded once via REST during a brief open-rules window (bootstrap
script deleted after use). Poller `scripts/poll.mjs` (shares fetchers with
the browser; `--dry-run` works) + `.github/workflows/poll.yml` cron every
15 min. Windows Firebase CLI is logged in — run it as
`cmd.exe /c "firebase ..."` (the .cmd shim breaks under bash).

`FIREBASE_SERVICE_ACCOUNT` repo secret added by Johann 2026-07-16 —
poller cron is green and writing every 15 min (verified via manual
dispatch + Firestore timestamps).

History milestone DONE (2026-07-16): backfill + charts, deployed.
- `src/lib/history.js`: normalizers/fetchers for Kalshi daily candlesticks
  + Polymarket prices-history (fixtures in `tests/fixtures/`, 9 tests).
  Kalshi no-trade candles have no `price.close_dollars` — only
  `price.previous_dollars`; the normalizer falls back to it.
- `scripts/backfill.mjs` (+ `--dry-run`) writes daily points as
  `snapshots/bf-YYYY-MM-DD` (idempotent set(), `backfill: true` flag) via
  `.github/workflows/backfill.yml` (workflow_dispatch, shares the poller's
  concurrency group). Ran successfully 2026-07-16: ~1,600 days across the
  5 questions (Spain now has 382 snapshot docs). Backfill also gives the
  poller's move24h lookback data immediately.
- Chart: dependency-free SVG (`src/lib/chart.js`) in a card-click overlay
  (`src/lib/detail.js`) — crosshair + all-series tooltip, arrow-key
  stepping, 1M/3M/All ranges, `#q=<id>` deep links. Palette validated with
  the dataviz skill's checker (light-mode manifold pink is <3:1 contrast —
  relief = legend value labels; don't drop them).
- Manifold has no cheap history endpoint — its line accumulates from
  poller snapshots only (starts 2026-07-16).
- Headless-Edge note: Firestore's WebChannel needs a huge
  `--virtual-time-budget` (300000 worked; 25–60k screenshots mid-load).

Data model note: snapshots are one doc per question per poll run —
`questions/{qid}/snapshots/{auto}: {at, platforms: {kalshi: {p, vol24h},…}}`
(diverges from the brief's per-platform sketch; avoids composite indexes
for the move24h lookback query and cuts writes 3×).

Market-search milestone DONE (2026-07-16): 🔍 "Find markets" overlay
(`src/lib/curate.js` + `src/lib/search.js`, `#find=<query>` deep link)
searches all 3 platforms and emits a copy-paste questions.json entry from
per-platform picks. API facts verified live: Manifold
`/v0/search-markets?term=` works; Polymarket gamma `/public-search?q=`
works (events with nested markets); **Kalshi has no text search** (its
`title` param on /events is silently ignored) — search matches a static
index of its ~12k series titles (`scripts/build-kalshi-index.mjs` →
`public/kalshi-series.json`, ~700 KB, lazy-loaded; re-run the script
occasionally) then fetches `markets?series_ticker=&status=open` (works;
far-future markets come first, so sort by vol24h client-side). In prod
browsers the Kalshi market fetch 403s → column shows a "run the dev
server" note; Polymarket/Manifold search fully works in prod.

Next up (build order): watchlists/alerts (Google sign-in is enabled
in Firebase console), admin curation page (could grow out of the search
overlay — write entries to Firestore instead of copy-paste).

### Verified environment quirks (this machine)

- WSL2 (NAT mode) + project on `/mnt/c`. Node is **Windows Node via interop**:
  use `node.exe` (bare `node` not found); `npm`/`npx` resolve to Windows npm.
  Windows node.exe cannot read WSL-only paths like `/tmp` — pipe via stdin.
- The Vite dev server binds on the Windows side; WSL `curl localhost` can NOT
  reach it — probe with `powershell.exe -Command "Invoke-WebRequest ..."`.
- Headless screenshots: `"/mnt/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
  --headless --screenshot='C:\...' --virtual-time-budget=20000 <url>` works.

### API drift found on 2026-07-16 (vs. original brief)

- Kalshi market `status` in responses is now `"active"` (not `"open"`),
  though `?status=open` still works as a query param.
- **Kalshi returns 403 to any request with an `Origin` header** — the
  browser can never call it directly; dev proxy (vite.config.js) strips
  Origin. Production must fetch server-side (poller).
- Kalshi rate-limits aggressive pagination (429 after ~10 rapid pages).
- Kalshi web deep-link format unverified (site 429s curl); currently
  linking to `kalshi.com/markets/{seriesTicker-lowercase}` — check manually.
- `KXGPT6` series exists but has no markets; GPT-6 question is
  Polymarket+Manifold only (partial coverage is supported).

## What we're building

A web app that aggregates **public prediction-market data** (Kalshi,
Polymarket, Manifold, optionally Metaculus) into a single "probability
dashboard" for real-world events.

A prettier mirror of Kalshi would be worthless — Kalshi already shows its own
probabilities. The value is exactly the things no single platform will build:

1. **Cross-platform comparison** — the same question is priced differently on
   different platforms. Show one card per question with each platform's
   probability and highlight the spread. (Verified real example: on
   2026-07-16 "Spain wins the 2026 World Cup" was **58.2% on Kalshi vs
   57.95% on Polymarket**, Argentina 42.7% vs 41.6%.)
2. **Movement alerts** — "notify me when this question moves >X points in
   24h". Big probability swings precede news coverage. (Verified example:
   Polymarket had Spain at 21% on Jul 14 → 58% on Jul 15 after their
   semifinal win — exactly the event an alert would catch.)
3. **History with context** — normalized time-series charts comparing
   platforms over time, framed for people who want to *read* probabilities,
   not trade ("a weather app for world events").

## Who it's for / why it exists

The developer (Johann Steinhoff, github.com/JohannSteinhoff) is a recent CS
grad building a portfolio-grade project. Goals, in priority order:

1. **Engineering signal for interviews**: scheduled data ingestion,
   normalizing messy heterogeneous APIs, time-series storage, charts,
   alerting. This complements his existing product-focused project (Tender,
   a recipe app — vanilla JS + Vite + Firebase + Vitest, ~100 commits).
2. Deployed at a real URL with a strong README (screenshots, live link).
3. Real users are a bonus, not the primary goal.

Tech preferences (match his experience, don't introduce a big framework
without asking): **vanilla JS ES modules + Vite**, **Firebase** (Firestore,
Hosting, Auth with Google sign-in, Cloud Functions or GitHub Actions cron
for the poller), **Vitest** for tests. He is comfortable with Firestore
security rules and admin panels.

## Verified API research (tested live 2026-07-16, no auth needed for any)

### Kalshi — `https://api.elections.kalshi.com/trade-api/v2`

- `GET /events?limit=&status=open&with_nested_markets=true` — events with
  nested markets. `GET /markets?event_ticker=KXMENWORLDCUP-26&status=open`
  — markets for one event.
- **Gotcha:** prices are dollar *strings* in `*_dollars` fields
  (`"last_price_dollars": "0.5820"`, `yes_bid_dollars`, `yes_ask_dollars`).
  Older docs/tutorials show integer cents — do not trust old example code.
  Volumes are strings in `volume_fp` / `volume_24h_fp`.
- History: `GET /series/{SERIES}/markets/{TICKER}/candlesticks?start_ts=&end_ts=&period_interval=1440`
  (interval in minutes; 1440 = daily). Series ticker is the market ticker's
  prefix (market `KXMENWORLDCUP-26-ES` → series `KXMENWORLDCUP`). Returns
  OHLC (`price.close_dollars` etc.), plus `yes_bid`/`yes_ask` OHLC and
  volume. Candles for markets with no trades have `null` prices.
- Market `status` values seen: `open`, `finalized`. Multivariate/parlay
  markets exist (`mve_*` fields) — **filter them out**, they're noise.

### Polymarket — two public APIs

- Gamma: `https://gamma-api.polymarket.com/events?limit=&active=true&closed=false&order=volume24hr&ascending=false`
  — events with nested `markets`. Also `/markets`.
- **Gotcha:** some fields are JSON-encoded strings *inside* the JSON:
  `"outcomePrices": "[\"0.5795\", \"0.4205\"]"`, same for `outcomes` and
  `clobTokenIds`. Parse them with a second JSON parse.
- Multi-outcome events (e.g. "World Cup Winner") are one market per outcome;
  the outcome label lives in `groupItemTitle`, the yes-price is
  `outcomePrices[0]`.
- History: `https://clob.polymarket.com/prices-history?market={clobTokenId}&interval=1m&fidelity=1440`
  — `clobTokenId` is the first element of the market's parsed `clobTokenIds`.
  `fidelity` is in minutes. Returns `{history: [{t: unixSeconds, p: prob}]}`.
  Clean and generous.

### Manifold — `https://api.manifold.markets/v0`

- `GET /v0/markets?limit=` — simplest API of the three: `question`,
  `probability` (plain float), `outcomeType` (use `BINARY`; skip `POLL`
  etc.), `volume`, `url`. Play-money, so treat as a third opinion rather
  than real odds. Bet history via `/v0/bets?contractId=`.

### Metaculus

- Not yet tested. Known-public API, forecaster crowd (a different signal
  type than betting markets). Investigate `metaculus.com/api2/` — optional,
  fine to skip for MVP.

### Etiquette / legal (non-negotiable)

- Read-only public APIs only, no scraping. Poll politely (top ~100 markets
  every 5 min is fine; hourly for history backfill). Cache aggressively.
- Check each platform's current ToS before launch; attribute and deep-link
  every data point back to its source platform.
- Footer disclaimer: informational only, not financial advice, no
  affiliation with the platforms.

## The one hard problem — and how to scope it

**There are no shared IDs across platforms.** Kalshi says "Will the England
win the 2026 Men's World Cup?" (typo theirs); Polymarket has event "World
Cup Winner" with outcome "England". Automatic matching is entity resolution
and will misfire.

**MVP decision (already made, don't relitigate): do NOT auto-match.** Use a
hand-curated mapping table — a `questions` collection where each doc pins
the exact Kalshi ticker, Polymarket clobTokenId/slug, and Manifold id for
one real-world question, curated via a small admin page (Johann built one
for Tender) or a checked-in JSON file. ~30–50 well-chosen questions across
politics/sports/econ/tech beats thousands of noisy auto-matches.
Auto-matching (fuzzy title similarity or embeddings, human-confirmed) is a
v2 feature and a great README "future work" section.

## MVP scope, in build order

1. **Poller**: scheduled job (GitHub Actions cron is free and
   interview-visible; Cloud Function also fine) fetching all curated
   questions from the 3 platforms → normalize to
   `{questionId, platform, probability, volume, fetchedAt}` → write to
   Firestore: current snapshot on the question doc + append to a
   `snapshots` subcollection for history.
2. **Curation**: `questions` schema + seed data (World Cup, Fed rates,
   elections, notable tech/AI questions — whatever's live when building)
   + admin page behind Firebase Auth (allowlist Johann's UID).
3. **Dashboard**: cards per question — one probability per platform, spread
   badge when platforms disagree by >2pts, category filters, sort by
   volume/spread/movement. Deep links to each platform.
4. **Charts**: per-question history page. Backfill from the platforms'
   own history endpoints (Kalshi candlesticks, Polymarket prices-history)
   rather than waiting for own snapshots to accumulate.
5. **Alerts/watchlist**: Google sign-in, star questions, "alert me if it
   moves >X points in 24h". Simplest reliable channel first (email via a
   Firebase extension, or FCM push). Movement detection runs in the poller.
6. **Polish for portfolio**: README with screenshots + architecture
   diagram, live Firebase Hosting URL, Vitest tests on the normalizers
   (pure functions — easy wins), and honest notes on the matching problem.

Non-goals for MVP: trading/execution, accounts beyond watchlists, automatic
question matching, scraping, mobile apps.

## Data model sketch (Firestore)

```
questions/{qid}:
  title, category, tags[]
  sources: {
    kalshi:     { seriesTicker, marketTicker },
    polymarket: { eventSlug, marketId, clobTokenIdYes },
    manifold:   { contractId },
  }
  latest: { kalshi: {p, vol, at}, polymarket: {...}, manifold: {...} }
  spread, move24h            # denormalized for sorting/alerting

questions/{qid}/snapshots/{auto}:
  platform, p, vol, at       # append-only; TTL/aggregate old ones later

users/{uid}: watchlist[], alertThreshold
```

Security rules: public read on `questions`; writes only from the poller
(Admin SDK) ; `users/{uid}` read/write only by that uid — same pattern as
Tender.

## Working style notes for the agent

- Verify the API responses yourself before building parsers — shapes above
  were true on 2026-07-16 but these platforms iterate fast.
- Normalizers should be pure functions with Vitest tests using captured
  real JSON fixtures.
- Keep the frontend framework-free unless Johann asks otherwise.
- Set up the GitHub repo early and commit incrementally; Johann's GitHub
  credentials are cached via Windows Git Credential Manager (git push works;
  for API calls, `git credential fill` can supply the token).
- Ship something viewable fast: hardcode 5 World Cup/topical questions,
  get the dashboard rendering real live numbers on day one, then build
  the poller/history/alerts behind it.
