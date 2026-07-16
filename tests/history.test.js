import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  normalizeKalshiCandles,
  normalizePolymarketHistory,
  applySourceToPoints,
  bucketDaily,
} from '../src/lib/history.js';

// Fixtures are raw API responses captured live on 2026-07-16 (trimmed; the
// kalshi one keeps a real no-trade candle at index 3).
const fixture = (name) =>
  JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'));

describe('normalizeKalshiCandles', () => {
  const { candlesticks } = fixture('kalshi-candlesticks.json');

  it('parses dollar-string closes into float points with ms timestamps', () => {
    const points = normalizeKalshiCandles(candlesticks);
    expect(points.length).toBe(candlesticks.length);
    expect(points[0].t).toBe(candlesticks[0].end_period_ts * 1000);
    expect(points[0].p).toBeCloseTo(Number(candlesticks[0].price.close_dollars), 6);
    for (const { p } of points) {
      expect(p).toBeGreaterThan(0);
      expect(p).toBeLessThan(1);
    }
  });

  it('falls back to previous_dollars on no-trade candles', () => {
    const noTrade = candlesticks[3];
    expect(noTrade.price.close_dollars).toBeUndefined(); // the gotcha itself
    const [point] = normalizeKalshiCandles([noTrade]);
    expect(point.p).toBeCloseTo(Number(noTrade.price.previous_dollars), 6);
  });

  it('drops candles with no usable price at all', () => {
    expect(normalizeKalshiCandles([{ end_period_ts: 1, price: {} }])).toEqual([]);
    expect(normalizeKalshiCandles()).toEqual([]);
  });
});

describe('normalizePolymarketHistory', () => {
  const { history } = fixture('polymarket-history.json');

  it('passes through plain floats with ms timestamps', () => {
    const points = normalizePolymarketHistory(history);
    expect(points.length).toBe(history.length);
    expect(points[0]).toEqual({ t: history[0].t * 1000, p: history[0].p });
  });

  it('drops malformed entries', () => {
    expect(normalizePolymarketHistory([{ t: 1, p: 'nope' }, { p: 0.5 }])).toEqual([]);
    expect(normalizePolymarketHistory()).toEqual([]);
  });
});

describe('applySourceToPoints', () => {
  it('inverts every point for invert sources and is a no-op otherwise', () => {
    const points = [{ t: 1, p: 0.3 }];
    expect(applySourceToPoints(points, { invert: true })[0].p).toBeCloseTo(0.7, 6);
    expect(applySourceToPoints(points, {})).toBe(points);
  });
});

describe('bucketDaily', () => {
  const day = (iso) => new Date(iso).getTime();

  it('merges platforms landing on the same UTC day into one snapshot doc', () => {
    const docs = bucketDaily({
      kalshi: [{ t: day('2026-07-14T04:00:00Z'), p: 0.21 }],
      polymarket: [{ t: day('2026-07-14T00:00:09Z'), p: 0.215 }],
    });
    expect(docs).toEqual([
      {
        day: '2026-07-14',
        at: '2026-07-14T23:59:59.000Z',
        platforms: { kalshi: { p: 0.21 }, polymarket: { p: 0.215 } },
      },
    ]);
  });

  it('keeps the latest point when a platform has several the same day', () => {
    const docs = bucketDaily({
      kalshi: [
        { t: day('2026-07-14T04:00:00Z'), p: 0.21 },
        { t: day('2026-07-14T20:00:00Z'), p: 0.58 },
      ],
    });
    expect(docs[0].platforms.kalshi.p).toBe(0.58);
  });

  it('sorts days ascending across platforms', () => {
    const docs = bucketDaily({
      kalshi: [{ t: day('2026-07-15T04:00:00Z'), p: 0.5 }],
      polymarket: [{ t: day('2026-07-13T04:00:00Z'), p: 0.4 }],
    });
    expect(docs.map((d) => d.day)).toEqual(['2026-07-13', '2026-07-15']);
  });
});
