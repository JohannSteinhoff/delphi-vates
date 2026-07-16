# Delphi Vates

**One dashboard for what the prediction markets believe.**
**Live at [delphi-vates.web.app](https://delphi-vates.web.app).**

Delphi Vates aggregates public prediction-market data from
[Kalshi](https://kalshi.com), [Polymarket](https://polymarket.com), and
[Manifold](https://manifold.markets) into a single probability dashboard —
the same real-world question, priced side by side, with the cross-platform
spread highlighted.

![Delphi Vates dashboard](docs/screenshot.png)

## Why

No single platform will build this. Each market shows its own probability,
but the interesting signal lives *between* platforms:

- **Cross-platform comparison** — the same question is priced differently on
  different platforms (on launch day, Gavin Newsom's 2028 nomination odds
  spanned 19.0% → 23.9% across three platforms).
- **Movement alerts** *(planned)* — big probability swings precede news
  coverage. Polymarket had Spain to win the World Cup at 21% on July 14 and
  58% on July 15, after their semifinal win.
- **History with context** — normalized time-series charts for people who
  want to *read* probabilities, not trade. A weather app for world events.
  Click any card for a year of cross-platform history — Spain's semifinal
  jump is right there at the edge of the chart:

![Per-question history chart](docs/chart.png)

## How it works

```
                 GitHub Actions cron (every 15 min)
Kalshi ─┐                      │
Polymarket ─┼─→ normalizers (pure functions) ─→ Firestore ─→ dashboard
Manifold ─┘    {platform, probability, volume,   questions/{qid}: latest, spread, move24h
                fetchedAt}                       questions/{qid}/snapshots: history
```

The poller (`scripts/poll.mjs`) and the browser share the exact same
fetch + normalize modules — only the API base URLs differ. In dev the
dashboard fetches live through the Vite proxy; in production it reads the
poller's Firestore snapshots (public-read, admin-only writes — see
`firestore.rules`).

- **Curated question mapping.** There are no shared IDs across platforms —
  "Will Spain win the 2026 World Cup?" is a Kalshi market ticker, one
  outcome of a Polymarket multi-market event, and a Manifold contract. Each
  question in [`src/data/questions.json`](src/data/questions.json) pins the
  exact ID on every platform by hand; a source can even be marked
  `invert: true` when a platform prices the inverse question ("Does the Fed
  rate *change*?" vs. "Will the Fed *hold*?"). Automatic matching is entity
  resolution and will misfire — hand curation beats thousands of noisy
  auto-matches. Fuzzy/embedding-based matching with human confirmation is
  future work.
- **Market search for curation.** The 🔍 *Find markets* overlay (or
  `#find=<query>`) searches all three platforms at once and turns your
  per-platform picks into a ready-to-paste `questions.json` entry with
  every ID pinned. Manifold and Polymarket have real search APIs; Kalshi
  has none (and blocks browser requests entirely), so search matches
  against a compact static index of its ~12k series titles
  (`scripts/build-kalshi-index.mjs` → `public/kalshi-series.json`) and
  fetches the matching series' markets through the dev proxy.
- **Normalizers as pure functions.** Each platform's quirks are contained in
  one small module (`src/lib/normalize/`), unit-tested with Vitest against
  real captured API responses. Kalshi prices are dollar *strings*;
  Polymarket nests JSON-encoded strings inside JSON; Manifold is a plain
  float but play-money.
- **Dev proxy.** Kalshi rejects any request carrying a browser `Origin`
  header, so the dev server proxies all platform APIs (`vite.config.js`)
  and production data always flows through the server-side poller.
- **History backfill.** Waiting for our own snapshots to accumulate would
  mean months of empty charts, so `scripts/backfill.mjs` (run manually via
  a `workflow_dispatch` action) pulls each platform's own history — Kalshi
  daily candlesticks, Polymarket `prices-history` — and writes daily points
  into the same snapshots collection under deterministic `bf-YYYY-MM-DD`
  doc IDs, so re-runs are idempotent. Manifold has no cheap history
  endpoint; its line simply starts when polling began. The chart itself is
  dependency-free SVG: crosshair + all-series tooltip, keyboard stepping,
  and `#q=<id>` deep links.

## Stack

Vanilla JS (ES modules) + Vite, Vitest for tests, Firebase (Firestore +
Hosting), GitHub Actions for the scheduled poller.

## Run it

```sh
npm install
npm run dev                     # dashboard with live prices at http://localhost:5173
npm test                        # normalizer unit tests
node scripts/poll.mjs --dry-run # poller: fetch + normalize, print, no writes
node scripts/backfill.mjs --dry-run # history backfill: fetch + bucket, print, no writes
```

The scheduled poller needs a `FIREBASE_SERVICE_ACCOUNT` repo secret
(Firebase console → Project settings → Service accounts → *Generate new
private key* → paste the JSON into GitHub → Settings → Secrets → Actions).

## Roadmap

- [x] Live dashboard with curated cross-platform questions
- [x] Poller → Firestore snapshots (GitHub Actions cron every 15 min)
- [x] Per-question history charts (backfilled from platform history APIs)
- [x] Cross-platform market search → curated question entries
- [ ] Watchlists + movement alerts (Google sign-in)
- [ ] Admin page for question curation (write entries to Firestore directly)

## Etiquette & disclaimer

Read-only public APIs, polled politely, cached aggressively, no scraping.
Every data point deep-links back to its source platform. Informational only
— not financial advice. Delphi Vates is not affiliated with Kalshi,
Polymarket, or Manifold.
