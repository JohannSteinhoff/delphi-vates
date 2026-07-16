// Per-question detail overlay: title + range filter + probability/time chart.
// Opened by clicking a dashboard card; closed by ×, backdrop, or Escape.

import { PLATFORM_LABELS, PLATFORM_ORDER } from './fetchers.js';
import { loadQuestionHistory } from './store.js';
import { renderProbabilityChart } from './chart.js';

const RANGES = [
  ['1M', 30],
  ['3M', 90],
  ['All', null],
];

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function toSeries(history, rangeDays) {
  const cutoff = rangeDays == null ? -Infinity : Date.now() - rangeDays * 24 * 3600 * 1000;
  return PLATFORM_ORDER.filter((platform) => history[platform]?.length).map((platform) => ({
    platform,
    label: PLATFORM_LABELS[platform] ?? platform,
    points: history[platform].filter((point) => point.t >= cutoff),
  }));
}

export function openQuestionDetail(question) {
  const overlay = el('div', 'overlay');
  const dialog = el('div', 'dialog');
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-label', question.title);

  const head = el('div', 'dialog-head');
  head.append(el('h2', null, question.title));
  const close = el('button', 'dialog-close', '×');
  close.setAttribute('aria-label', 'Close');
  head.append(close);

  const ranges = el('div', 'dialog-ranges');
  const chartWrap = el('div', 'chart');
  chartWrap.append(el('p', 'status-line', 'Loading history…'));

  const note = el(
    'p',
    'dialog-note',
    'Daily history from each platform’s own API; recent points every 15 minutes from Delphi Vates polling. Manifold has no history endpoint, so its line starts when polling began.',
  );

  dialog.append(head, ranges, chartWrap, note);
  overlay.append(dialog);
  document.body.append(overlay);
  document.body.style.overflow = 'hidden';

  // Shareable deep link: #q=<id> reopens this question (read in main.js).
  window.history.replaceState(null, '', `#q=${encodeURIComponent(question.id)}`);

  function teardown() {
    overlay.remove();
    document.body.style.overflow = '';
    document.removeEventListener('keydown', onKeydown);
    window.history.replaceState(null, '', window.location.pathname);
  }
  function onKeydown(event) {
    if (event.key === 'Escape') teardown();
  }
  close.addEventListener('click', teardown);
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) teardown();
  });
  document.addEventListener('keydown', onKeydown);
  close.focus();

  let loadedHistory = null;
  let range = null; // days, null = all

  function renderRanges() {
    ranges.replaceChildren();
    for (const [label, days] of RANGES) {
      const chip = el('button', 'chip', label);
      chip.setAttribute('aria-pressed', String(range === days));
      chip.addEventListener('click', () => {
        range = days;
        renderRanges();
        renderProbabilityChart(chartWrap, toSeries(loadedHistory, range));
      });
      ranges.append(chip);
    }
  }
  renderRanges();

  loadQuestionHistory(question).then(
    (result) => {
      if (!overlay.isConnected) return;
      loadedHistory = result;
      renderProbabilityChart(chartWrap, toSeries(loadedHistory, range));
    },
    (err) => {
      console.warn('history load failed', err);
      chartWrap.replaceChildren(el('p', 'status-line', 'Could not load history.'));
    },
  );
}
