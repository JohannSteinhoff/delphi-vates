import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  polymarketCandidates,
  manifoldCandidates,
  kalshiSeriesMatches,
  kalshiCandidates,
  slugify,
  buildQuestionEntry,
} from '../src/lib/search.js';

// Fixtures are raw search API responses captured live on 2026-07-16.
const fixture = (name) =>
  JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'));

describe('polymarketCandidates', () => {
  const response = fixture('polymarket-search.json');

  it('yields one row per open market with every ID a source needs', () => {
    const rows = polymarketCandidates(response);
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row.platform).toBe('polymarket');
      expect(row.source.eventSlug).toBeTruthy();
      expect(row.source.marketId).toBeTruthy();
      expect(typeof row.source.clobTokenIdYes).toBe('string');
      expect(row.probability).toBeGreaterThan(0);
      expect(row.probability).toBeLessThan(1);
    }
  });

  it('sorts by 24h volume descending', () => {
    const rows = polymarketCandidates(response);
    const volumes = rows.map((r) => r.volume24h ?? 0);
    expect(volumes).toEqual([...volumes].sort((a, b) => b - a));
  });

  it('skips closed events and markets without an order book', () => {
    const closed = { events: [{ ...response.events[0], closed: true }] };
    expect(polymarketCandidates(closed)).toEqual([]);
    const noBook = {
      events: [
        {
          ...response.events[0],
          markets: [{ ...response.events[0].markets[0], clobTokenIds: undefined }],
        },
      ],
    };
    expect(polymarketCandidates(noBook)).toEqual([]);
  });
});

describe('manifoldCandidates', () => {
  const markets = fixture('manifold-search.json');

  it('yields rows with contractId sources and plain-float probabilities', () => {
    const rows = manifoldCandidates(markets);
    expect(rows.length).toBe(markets.length);
    expect(rows[0].source.contractId).toBe(markets[0].id);
    expect(rows[0].probability).toBe(markets[0].probability);
  });

  it('drops non-BINARY results', () => {
    expect(manifoldCandidates([{ ...markets[0], outcomeType: 'POLL' }])).toEqual([]);
  });
});

describe('kalshiSeriesMatches', () => {
  const index = fixture('kalshi-series.json').series.map((s) => [
    s.ticker,
    s.title,
    s.category,
  ]);

  it('requires every query token in the title (case-insensitive)', () => {
    const matches = kalshiSeriesMatches(index, 'world cup');
    expect(matches.map((m) => m.ticker)).toContain('KXMENWORLDCUP');
    expect(kalshiSeriesMatches(index, 'world zebra')).toEqual([]);
    expect(kalshiSeriesMatches(index, '')).toEqual([]);
  });

  it('also matches on the ticker itself', () => {
    expect(kalshiSeriesMatches(index, 'kxpresnomd')[0]?.ticker).toBe('KXPRESNOMD');
  });

  it('strips trailing plurals so "rates" finds "rate" titles', () => {
    const matches = kalshiSeriesMatches(index, 'fed rates');
    expect(matches.length).toBeGreaterThan(0);
  });
});

describe('kalshiCandidates', () => {
  const response = fixture('kalshi-markets.json');
  const series = { ticker: 'KXMENWORLDCUP', title: 'Men’s World Cup winner' };

  it('yields rows with series + market tickers and parsed probabilities', () => {
    const rows = kalshiCandidates(series, response);
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row.source.seriesTicker).toBe('KXMENWORLDCUP');
      expect(row.source.marketTicker).toMatch(/^KXMENWORLDCUP/);
      expect(row.probability).toBeGreaterThan(0);
    }
  });

  it('filters out multivariate/parlay markets', () => {
    const parlay = {
      markets: [{ ...response.markets[0], mve_collection_ticker: 'MVE-X' }],
    };
    expect(kalshiCandidates(series, parlay)).toEqual([]);
  });
});

describe('buildQuestionEntry', () => {
  it('assembles a questions.json entry from per-platform selections', () => {
    const entry = buildQuestionEntry({
      id: '',
      title: 'Will Spain win the 2026 World Cup?',
      category: 'sports',
      selections: {
        kalshi: { source: { seriesTicker: 'KXMENWORLDCUP', marketTicker: 'KXMENWORLDCUP-26-ES' } },
        manifold: { source: { contractId: 'QUc6ALgEuO' } },
      },
    });
    expect(entry.id).toBe('will-spain-win-the-2026-world-cup');
    expect(Object.keys(entry.sources)).toEqual(['kalshi', 'manifold']);
  });

  it('slugify strips punctuation and caps length', () => {
    expect(slugify('Fed: hold rates?! (July)')).toBe('fed-hold-rates-july');
    expect(slugify('x'.repeat(80)).length).toBe(60);
  });
});
