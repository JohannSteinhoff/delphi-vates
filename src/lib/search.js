// Cross-platform market search, for curating new dashboard questions.
// Manifold and Polymarket have real search endpoints; Kalshi has none (its
// `title` query param is silently ignored), so we match against a compact
// static index of its ~12k series titles (public/kalshi-series.json, built
// by scripts/build-kalshi-index.mjs) and then fetch that series' open
// markets — which only works where Kalshi is reachable (dev proxy / Node),
// never from a production browser (Kalshi 403s any Origin header).
//
// Every candidate row carries exactly the IDs a questions.json source
// needs, so a selection can be turned straight into a curated entry.

import { normalizeKalshi } from './normalize/kalshi.js';
import { normalizePolymarket } from './normalize/polymarket.js';
import { normalizeManifold } from './normalize/manifold.js';

const MAX_PER_PLATFORM = 8;
const MAX_KALSHI_SERIES = 3;

// ── pure candidate builders (unit-tested on captured fixtures) ──────────────

// Gamma /public-search response → candidate rows, one per open market.
export function polymarketCandidates(response) {
  const rows = [];
  for (const event of response?.events ?? []) {
    if (event.closed) continue;
    for (const market of event.markets ?? []) {
      if (market.closed || market.active === false) continue;
      const snap = normalizePolymarket(market);
      let clobTokenIdYes = null;
      try {
        clobTokenIdYes = JSON.parse(market.clobTokenIds)?.[0] ?? null;
      } catch {
        /* no order book (e.g. pre-launch market) — unusable for history */
      }
      if (snap.probability == null || clobTokenIdYes == null) continue;
      rows.push({
        platform: 'polymarket',
        title: event.title ?? market.question,
        outcome: snap.outcome,
        probability: snap.probability,
        volume24h: snap.volume24h,
        url: `https://polymarket.com/event/${event.slug}`,
        source: { eventSlug: event.slug, marketId: market.id, clobTokenIdYes },
      });
    }
  }
  return rows
    .sort((a, b) => (b.volume24h ?? 0) - (a.volume24h ?? 0))
    .slice(0, MAX_PER_PLATFORM);
}

// /v0/search-markets response → candidate rows (BINARY only).
export function manifoldCandidates(markets) {
  const rows = [];
  for (const market of markets ?? []) {
    const snap = normalizeManifold(market);
    if (snap.probability == null) continue;
    rows.push({
      platform: 'manifold',
      title: market.question,
      outcome: null,
      probability: snap.probability,
      volume24h: snap.volume24h ?? snap.volume,
      url: market.url,
      source: { contractId: market.id },
    });
  }
  return rows.slice(0, MAX_PER_PLATFORM);
}

// Rank Kalshi index rows [ticker, title, category] against the query:
// every query token must appear in the title (case-insensitive). Trailing
// plurals are stripped so "rates" still finds "Fed rate decision".
export function kalshiSeriesMatches(index, query, limit = MAX_KALSHI_SERIES) {
  const tokens = query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((token) => (token.length > 3 ? token.replace(/s$/, '') : token));
  if (tokens.length === 0) return [];
  const matches = [];
  for (const [ticker, title, category] of index ?? []) {
    const haystack = `${title} ${ticker}`.toLowerCase();
    if (tokens.every((token) => haystack.includes(token))) {
      matches.push({ ticker, title, category });
    }
  }
  // Shorter titles first — they match the query more specifically.
  return matches.sort((a, b) => a.title.length - b.title.length).slice(0, limit);
}

// /markets?series_ticker= response → candidate rows for one series.
export function kalshiCandidates(series, response) {
  const rows = [];
  for (const market of response?.markets ?? []) {
    if (market.mve_collection_ticker) continue; // parlay/multivariate noise
    const snap = normalizeKalshi(market);
    if (snap.probability == null) continue;
    rows.push({
      platform: 'kalshi',
      title: series.title,
      outcome: snap.outcome,
      probability: snap.probability,
      volume24h: snap.volume24h,
      url: `https://kalshi.com/markets/${series.ticker.toLowerCase()}`,
      source: { seriesTicker: series.ticker, marketTicker: market.ticker },
    });
  }
  return rows
    .sort((a, b) => (b.volume24h ?? 0) - (a.volume24h ?? 0))
    .slice(0, MAX_PER_PLATFORM);
}

export function slugify(title) {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

// Selections {platform: candidate} → a ready-to-paste questions.json entry.
export function buildQuestionEntry({ id, title, category, selections }) {
  const sources = {};
  for (const platform of ['kalshi', 'polymarket', 'manifold']) {
    if (selections[platform]) sources[platform] = selections[platform].source;
  }
  return { id: id || slugify(title), title, category, sources };
}

// ── fetch layer ──────────────────────────────────────────────────────────────

export function createSearchClient(bases, { indexUrl = '/kalshi-series.json' } = {}) {
  async function getJson(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`);
    return res.json();
  }

  let kalshiIndex = null; // [[ticker, title, category], …], lazy, ~12k rows

  async function searchKalshi(query) {
    kalshiIndex ??= await getJson(indexUrl);
    const matched = kalshiSeriesMatches(kalshiIndex, query);
    const perSeries = await Promise.all(
      matched.map(async (series) => {
        const data = await getJson(
          `${bases.kalshi}/markets?series_ticker=${series.ticker}&status=open&limit=100`,
        );
        return kalshiCandidates(series, data);
      }),
    );
    return perSeries.flat().slice(0, MAX_PER_PLATFORM);
  }

  // Resolves to {platform: {rows} | {error}} — a blocked platform (Kalshi in
  // a production browser) reports its error instead of sinking the search.
  async function search(query) {
    const q = encodeURIComponent(query);
    const jobs = {
      kalshi: () => searchKalshi(query),
      polymarket: async () =>
        polymarketCandidates(await getJson(`${bases.gamma}/public-search?q=${q}&limit_per_type=6`)),
      manifold: async () =>
        manifoldCandidates(
          await getJson(
            `${bases.manifold}/v0/search-markets?term=${q}&contractType=BINARY&filter=open&limit=${MAX_PER_PLATFORM}`,
          ),
        ),
    };
    const results = {};
    await Promise.all(
      Object.entries(jobs).map(async ([platform, job]) => {
        try {
          results[platform] = { rows: await job() };
        } catch (err) {
          results[platform] = { error: String(err?.message ?? err) };
        }
      }),
    );
    return results;
  }

  return { search };
}
