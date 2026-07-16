// Price-history layer, shared by the backfill script and the dev dashboard.
// Kalshi: daily candlesticks per market (dollar-string OHLC, same *_dollars
// convention as live markets). Polymarket: clob prices-history (plain floats).
// Manifold has no cheap history endpoint — its line accumulates from poller
// snapshots instead.

import { applySource } from './aggregate.js';

function num(value) {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

// Kalshi candlesticks → [{t: unixMs, p}]. Candles for days with no trades
// carry no close_dollars — only price.previous_dollars (last trade carried
// forward), so fall back to that before dropping the day.
export function normalizeKalshiCandles(candlesticks = []) {
  const points = [];
  for (const candle of candlesticks) {
    const p = num(candle.price?.close_dollars) ?? num(candle.price?.previous_dollars);
    const t = candle.end_period_ts;
    if (p != null && t != null) points.push({ t: t * 1000, p });
  }
  return points;
}

// Polymarket prices-history → [{t: unixMs, p}].
export function normalizePolymarketHistory(history = []) {
  const points = [];
  for (const { t, p } of history ?? []) {
    const prob = num(p);
    if (prob != null && t != null) points.push({ t: t * 1000, p: prob });
  }
  return points;
}

// `invert: true` sources flip history the same way they flip live snapshots.
export function applySourceToPoints(points, source = {}) {
  if (!source.invert) return points;
  return points.map((point) => ({
    ...point,
    p: applySource({ probability: point.p }, source).probability,
  }));
}

// Merge per-platform daily series into poller-shaped snapshot docs, one per
// UTC day: {at, platforms: {kalshi: {p}, ...}}. Multiple points on the same
// day collapse to the latest one.
export function bucketDaily(seriesByPlatform) {
  const days = new Map(); // 'YYYY-MM-DD' → {platform: {t, p}}
  for (const [platform, points] of Object.entries(seriesByPlatform)) {
    for (const point of points ?? []) {
      const day = new Date(point.t).toISOString().slice(0, 10);
      const bucket = days.get(day) ?? {};
      if (!bucket[platform] || point.t > bucket[platform].t) bucket[platform] = point;
      days.set(day, bucket);
    }
  }
  return [...days.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, bucket]) => ({
      day,
      at: `${day}T23:59:59.000Z`,
      platforms: Object.fromEntries(
        Object.entries(bucket).map(([platform, { p }]) => [platform, { p }]),
      ),
    }));
}

export function createHistoryClient(bases) {
  async function getJson(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`);
    return res.json();
  }

  const platforms = {
    async kalshi(source, { startTs, endTs }) {
      const url =
        `${bases.kalshi}/series/${source.seriesTicker}/markets/${source.marketTicker}` +
        `/candlesticks?start_ts=${startTs}&end_ts=${endTs}&period_interval=1440`;
      const data = await getJson(url);
      return normalizeKalshiCandles(data.candlesticks);
    },
    async polymarket(source) {
      const url =
        `${bases.clob}/prices-history?market=${source.clobTokenIdYes}` +
        `&interval=max&fidelity=1440`;
      const data = await getJson(url);
      return normalizePolymarketHistory(data.history);
    },
  };

  // Resolves to {platform → [{t, p}]} for the platforms that have a history
  // endpoint; a failed platform is logged and omitted, never fatal.
  async function fetchQuestionHistory(question, { days = 365 } = {}) {
    const endTs = Math.floor(Date.now() / 1000);
    const startTs = endTs - days * 24 * 3600;
    const series = {};
    for (const [platform, source] of Object.entries(question.sources)) {
      const impl = platforms[platform];
      if (!impl) continue;
      try {
        series[platform] = applySourceToPoints(
          await impl(source, { startTs, endTs }),
          source,
        );
      } catch (err) {
        console.warn(`[${question.id}] ${platform} history: ${err?.message ?? err}`);
      }
    }
    return series;
  }

  return { fetchQuestionHistory };
}
