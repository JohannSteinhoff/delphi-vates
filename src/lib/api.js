// Fetch layer: one live snapshot per (question, platform) source.
// All requests go through the Vite dev proxy (see vite.config.js) — Kalshi
// returns 403 to any request carrying a browser Origin header, so it can
// never be fetched from the client directly. In production this module is
// replaced by Firestore reads populated by the poller.

import { normalizeKalshi } from './normalize/kalshi.js';
import { normalizePolymarket } from './normalize/polymarket.js';
import { normalizeManifold } from './normalize/manifold.js';
import { applySource } from './aggregate.js';

async function getJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`);
  return res.json();
}

const platforms = {
  kalshi: {
    async fetch(source) {
      const data = await getJson(`/api/kalshi/markets/${source.marketTicker}`);
      return normalizeKalshi(data.market);
    },
    // Best-effort deep link; kalshi.com blocks HEAD checks so this format is
    // unverified — points at the series page which always exists.
    url: (source) => `https://kalshi.com/markets/${source.seriesTicker.toLowerCase()}`,
  },
  polymarket: {
    async fetch(source) {
      const data = await getJson(`/api/gamma/markets?id=${source.marketId}`);
      if (!Array.isArray(data) || data.length === 0) {
        throw new Error(`polymarket market ${source.marketId} not found`);
      }
      return normalizePolymarket(data[0]);
    },
    url: (source) => `https://polymarket.com/event/${source.eventSlug}`,
  },
  manifold: {
    async fetch(source) {
      const market = await getJson(`/api/manifold/v0/market/${source.contractId}`);
      return normalizeManifold(market);
    },
    url: (source, snapshot) => snapshot?.url ?? 'https://manifold.markets',
  },
};

export const PLATFORM_ORDER = ['kalshi', 'polymarket', 'manifold'];

export const PLATFORM_LABELS = {
  kalshi: 'Kalshi',
  polymarket: 'Polymarket',
  manifold: 'Manifold',
};

// Resolves to {platform, probability, volume, ..., url, fetchedAt};
// on failure resolves to {platform, error} so one dead platform
// never blanks the card.
export async function fetchSnapshot(platform, source) {
  const impl = platforms[platform];
  if (!impl) return { platform, error: `unknown platform ${platform}` };
  try {
    const snapshot = applySource(await impl.fetch(source), source);
    return {
      ...snapshot,
      url: impl.url(source, snapshot),
      fetchedAt: new Date().toISOString(),
    };
  } catch (err) {
    return { platform, error: String(err?.message ?? err) };
  }
}

export async function fetchQuestionSnapshots(question) {
  const entries = Object.entries(question.sources);
  const snapshots = await Promise.all(
    entries.map(([platform, source]) => fetchSnapshot(platform, source)),
  );
  return snapshots.sort(
    (a, b) => PLATFORM_ORDER.indexOf(a.platform) - PLATFORM_ORDER.indexOf(b.platform),
  );
}
