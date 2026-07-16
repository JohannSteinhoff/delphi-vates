import './style.css';
import questions from './data/questions.json';
import { fetchQuestionSnapshots, PLATFORM_LABELS } from './lib/api.js';
import { spreadPoints, formatPercent } from './lib/aggregate.js';

const SPREAD_BADGE_THRESHOLD = 2; // points of cross-platform disagreement

const state = {
  cards: [], // {question, snapshots, spread, volume24h}
  category: 'all',
  sort: 'spread',
};

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function formatVolume(volume) {
  if (volume == null) return null;
  if (volume >= 1e6) return `${(volume / 1e6).toFixed(1)}M`;
  if (volume >= 1e3) return `${(volume / 1e3).toFixed(0)}k`;
  return volume.toFixed(0);
}

function renderRow(snapshot) {
  const missing = snapshot.probability == null;
  const row = el('div', `row${missing ? ' missing' : ''}`);

  const name = el('a', 'name');
  name.href = snapshot.url ?? '#';
  name.target = '_blank';
  name.rel = 'noopener noreferrer';
  const dot = el('span', 'dot');
  dot.style.background = `var(--series-${snapshot.platform})`;
  name.append(dot, PLATFORM_LABELS[snapshot.platform] ?? snapshot.platform);

  const bar = el('div', 'bar');
  if (!missing) {
    const fill = el('div', 'fill');
    fill.style.width = `${(snapshot.probability * 100).toFixed(1)}%`;
    fill.style.background = `var(--series-${snapshot.platform})`;
    bar.append(fill);
    const vol = formatVolume(snapshot.volume24h ?? snapshot.volume);
    bar.title = `${PLATFORM_LABELS[snapshot.platform]}: ${formatPercent(snapshot.probability)}${vol ? ` · volume ${vol}` : ''}`;
  }

  const value = el(
    'span',
    'value',
    missing ? (snapshot.error ? 'error' : '—') : formatPercent(snapshot.probability),
  );
  if (snapshot.error) value.title = snapshot.error;

  row.append(name, bar, value);
  return row;
}

function renderCard({ question, snapshots, spread }) {
  const card = el('article', 'card');

  const head = el('div', 'card-head');
  head.append(el('h2', null, question.title));
  const badges = el('div', 'badges');
  if (spread != null && spread > SPREAD_BADGE_THRESHOLD) {
    badges.append(el('span', 'tag spread', `${spread.toFixed(1)} pt spread`));
  }
  badges.append(el('span', 'tag', question.category));
  head.append(badges);

  const rows = el('div', 'rows');
  for (const snapshot of snapshots) rows.append(renderRow(snapshot));

  card.append(head, rows);
  return card;
}

function visibleCards() {
  const cards = state.cards.filter(
    (c) => state.category === 'all' || c.question.category === state.category,
  );
  const by = {
    spread: (a, b) => (b.spread ?? -1) - (a.spread ?? -1),
    volume: (a, b) => (b.volume24h ?? -1) - (a.volume24h ?? -1),
    title: (a, b) => a.question.title.localeCompare(b.question.title),
  };
  return cards.sort(by[state.sort] ?? by.spread);
}

function renderGrid(grid) {
  grid.replaceChildren();
  const cards = visibleCards();
  if (cards.length === 0) {
    grid.append(el('p', 'status-line', 'No questions in this category yet.'));
    return;
  }
  for (const card of cards) grid.append(renderCard(card));
}

function renderControls(container, grid) {
  const categories = ['all', ...new Set(questions.map((q) => q.category))];
  for (const category of categories) {
    const chip = el('button', 'chip', category === 'all' ? 'All' : category);
    chip.setAttribute('aria-pressed', String(state.category === category));
    chip.addEventListener('click', () => {
      state.category = category;
      container
        .querySelectorAll('.chip')
        .forEach((c) => c.setAttribute('aria-pressed', 'false'));
      chip.setAttribute('aria-pressed', 'true');
      renderGrid(grid);
    });
    container.append(chip);
  }

  const sortWrap = el('label', 'sort', 'Sort by');
  const select = el('select');
  for (const [value, label] of [
    ['spread', 'Spread'],
    ['volume', '24h volume'],
    ['title', 'Title'],
  ]) {
    const option = el('option', null, label);
    option.value = value;
    select.append(option);
  }
  select.value = state.sort;
  select.addEventListener('change', () => {
    state.sort = select.value;
    renderGrid(grid);
  });
  sortWrap.append(select);
  container.append(sortWrap);
}

async function main() {
  const app = document.querySelector('#app');
  const wrap = el('div', 'wrap');

  const masthead = el('header', 'masthead');
  masthead.append(el('h1', null, 'Delphi Vates'));
  const updated = el('span', 'updated', 'fetching live prices…');
  masthead.append(updated);

  const tagline = el(
    'p',
    'tagline',
    'One dashboard for what the prediction markets believe — Kalshi, Polymarket, and Manifold side by side.',
  );

  const controls = el('div', 'controls');
  const grid = el('div', 'grid');
  grid.append(el('p', 'status-line', 'Loading live market data…'));

  const footer = el('footer');
  footer.append(
    el(
      'p',
      null,
      'Informational only — not financial advice. Delphi Vates is not affiliated with Kalshi, Polymarket, or Manifold; every probability links back to its source market.',
    ),
  );

  wrap.append(masthead, tagline, controls, grid, footer);
  app.append(wrap);

  renderControls(controls, grid);

  const cards = await Promise.all(
    questions.map(async (question) => {
      const snapshots = await fetchQuestionSnapshots(question);
      return {
        question,
        snapshots,
        spread: spreadPoints(snapshots),
        volume24h: snapshots.reduce((sum, s) => sum + (s.volume24h ?? 0), 0),
      };
    }),
  );

  state.cards = cards;
  updated.textContent = `updated ${new Date().toLocaleTimeString()}`;
  renderGrid(grid);
}

main();
