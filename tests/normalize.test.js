import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { normalizeKalshi } from '../src/lib/normalize/kalshi.js';
import { normalizePolymarket } from '../src/lib/normalize/polymarket.js';
import { normalizeManifold } from '../src/lib/normalize/manifold.js';
import { applySource, spreadPoints, formatPercent } from '../src/lib/aggregate.js';

// Fixtures are raw API responses captured live on 2026-07-16.
const fixture = (name) =>
  JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'));

describe('normalizeKalshi', () => {
  const markets = fixture('kalshi-markets.json').markets;
  const argentina = markets.find((m) => m.ticker === 'KXMENWORLDCUP-26-AR');

  it('parses dollar-string prices into float probabilities', () => {
    const snap = normalizeKalshi(argentina);
    expect(snap.platform).toBe('kalshi');
    expect(snap.probability).toBeGreaterThan(0);
    expect(snap.probability).toBeLessThan(1);
    expect(snap.probability).toBeCloseTo(Number(argentina.last_price_dollars), 6);
  });

  it('parses string volumes into numbers', () => {
    const snap = normalizeKalshi(argentina);
    expect(typeof snap.volume).toBe('number');
    expect(snap.volume).toBeGreaterThan(0);
  });

  it('falls back to the yes bid/ask midpoint when there is no last price', () => {
    const snap = normalizeKalshi({
      ...argentina,
      last_price_dollars: null,
      yes_bid_dollars: '0.4000',
      yes_ask_dollars: '0.4200',
    });
    expect(snap.probability).toBeCloseTo(0.41, 6);
  });

  it('returns null probability when no price data exists', () => {
    expect(normalizeKalshi({ ticker: 'X' }).probability).toBeNull();
  });
});

describe('normalizePolymarket', () => {
  const event = fixture('polymarket-event.json')[0];
  const noChange = event.markets.find((m) => m.groupItemTitle === 'No change');

  it('double-parses the JSON-encoded outcomePrices string', () => {
    expect(typeof noChange.outcomePrices).toBe('string'); // the gotcha itself
    const snap = normalizePolymarket(noChange);
    expect(snap.platform).toBe('polymarket');
    expect(snap.probability).toBeGreaterThan(0);
    expect(snap.probability).toBeLessThan(1);
  });

  it('uses groupItemTitle as the outcome label', () => {
    expect(normalizePolymarket(noChange).outcome).toBe('No change');
  });

  it('survives malformed outcomePrices', () => {
    const snap = normalizePolymarket({ ...noChange, outcomePrices: 'not json' });
    expect(snap.probability).toBeNull();
  });
});

describe('normalizeManifold', () => {
  const market = fixture('manifold-market.json');

  it('passes through the plain-float probability for BINARY markets', () => {
    const snap = normalizeManifold(market);
    expect(snap.platform).toBe('manifold');
    expect(snap.probability).toBe(market.probability);
    expect(snap.url).toBe(market.url);
  });

  it('returns null probability for non-BINARY markets', () => {
    const snap = normalizeManifold({ ...market, outcomeType: 'MULTIPLE_CHOICE' });
    expect(snap.probability).toBeNull();
  });
});

describe('applySource', () => {
  it('inverts probability when the source is the inverse question', () => {
    const snap = { platform: 'manifold', probability: 0.044 };
    expect(applySource(snap, { invert: true }).probability).toBeCloseTo(0.956, 6);
  });

  it('leaves probability alone by default and preserves null', () => {
    expect(applySource({ probability: 0.4 }, {}).probability).toBe(0.4);
    expect(applySource({ probability: null }, { invert: true }).probability).toBeNull();
  });
});

describe('spreadPoints', () => {
  it('returns the max-min spread in points', () => {
    const spread = spreadPoints([
      { probability: 0.582 },
      { probability: 0.5795 },
      { probability: 0.558 },
    ]);
    expect(spread).toBeCloseTo(2.4, 5);
  });

  it('ignores missing probabilities and needs at least two', () => {
    expect(spreadPoints([{ probability: 0.5 }, { probability: null }])).toBeNull();
    expect(spreadPoints([])).toBeNull();
  });
});

describe('formatPercent', () => {
  it('formats to one decimal and dashes out nulls', () => {
    expect(formatPercent(0.5795)).toBe('58.0%');
    expect(formatPercent(null)).toBe('—');
  });
});
