# Delphi Vates

**One dashboard for what the prediction markets believe.** Delphi Vates
aggregates public prediction-market data from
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
- **History with context** *(planned)* — normalized time-series charts for
  people who want to *read* probabilities, not trade. A weather app for
  world events.

## How it works

```
Kalshi ─┐
Polymarket ─┼─→ normalizers (pure functions) ─→ one snapshot shape ─→ dashboard
Manifold ─┘      {platform, probability, volume, fetchedAt}
```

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
- **Normalizers as pure functions.** Each platform's quirks are contained in
  one small module (`src/lib/normalize/`), unit-tested with Vitest against
  real captured API responses. Kalshi prices are dollar *strings*;
  Polymarket nests JSON-encoded strings inside JSON; Manifold is a plain
  float but play-money.
- **Dev proxy.** Kalshi rejects any request carrying a browser `Origin`
  header, so the dev server proxies all platform APIs (`vite.config.js`).
  In production, a scheduled poller will write snapshots to Firestore and
  the frontend will read those instead *(next up)*.

## Stack

Vanilla JS (ES modules) + Vite, Vitest for tests. Firebase (Firestore,
Hosting, Auth) and a scheduled poller are next on the roadmap.

## Run it

```sh
npm install
npm run dev   # dashboard with live prices at http://localhost:5173
npm test      # normalizer unit tests
```

## Roadmap

- [x] Live dashboard with curated cross-platform questions
- [ ] Scheduled poller → Firestore snapshots (GitHub Actions cron)
- [ ] Per-question history charts (backfilled from platform history APIs)
- [ ] Watchlists + movement alerts (Google sign-in)
- [ ] Admin page for question curation

## Etiquette & disclaimer

Read-only public APIs, polled politely, cached aggressively, no scraping.
Every data point deep-links back to its source platform. Informational only
— not financial advice. Delphi Vates is not affiliated with Kalshi,
Polymarket, or Manifold.
