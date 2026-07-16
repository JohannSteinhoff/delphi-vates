// Multi-series probability/time line chart (SVG, no dependencies).
// One line per platform in the fixed series colors; y-axis on the right in
// percent, recessive hairline grid, crosshair + all-series tooltip on hover
// and arrow keys. Series identity always has the legend + tooltip beside
// color (the light-mode manifold pink alone is below 3:1 on the surface).

import { formatPercent } from './aggregate.js';

const HEIGHT = 280;
const MARGIN = { top: 12, right: 52, bottom: 28, left: 8 };
const TOOLTIP_TOLERANCE_MS = 3 * 24 * 3600 * 1000; // hide series w/o nearby data

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function svgEl(tag, attrs = {}) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  return node;
}

function seriesColor(platform) {
  return getComputedStyle(document.documentElement)
    .getPropertyValue(`--series-${platform}`)
    .trim();
}

// Nearest index in a sorted [{t}] array via binary search.
function nearestIndex(points, t) {
  let lo = 0;
  let hi = points.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (points[mid].t < t) lo = mid;
    else hi = mid;
  }
  return Math.abs(points[lo].t - t) <= Math.abs(points[hi].t - t) ? lo : hi;
}

function niceMaxPercent(series) {
  const max = Math.max(
    ...series.flatMap(({ points }) => points.map((point) => point.p)),
  );
  return Math.min(100, Math.max(10, Math.ceil((max * 100 + 2) / 10) * 10));
}

const dateFmt = new Intl.DateTimeFormat(undefined, { month: 'short', year: 'numeric' });
const dayFmt = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});

// series: [{platform, label, points: [{t, p}]}], points sorted by t asc.
// Renders legend + chart into container (cleared) and re-renders on resize.
export function renderProbabilityChart(container, series, { labels = {} } = {}) {
  container.replaceChildren();
  const drawn = series.filter(({ points }) => points.length > 0);
  if (drawn.length === 0) {
    container.append(el('p', 'status-line', 'No history yet for this question.'));
    return;
  }

  const legend = el('div', 'chart-legend');
  for (const { platform, label, points } of drawn) {
    const item = el('span', 'legend-item');
    const key = el('span', 'legend-key');
    key.style.background = seriesColor(platform);
    item.append(key, el('span', 'legend-label', label ?? labels[platform] ?? platform));
    item.append(el('strong', 'legend-value', formatPercent(points.at(-1).p)));
    legend.append(item);
  }

  const stage = el('div', 'chart-stage');
  const tooltip = el('div', 'chart-tooltip');
  tooltip.hidden = true;
  stage.append(tooltip);
  container.append(legend, stage);

  // All distinct timestamps, sorted — the crosshair snaps to these.
  const timeline = [...new Set(drawn.flatMap(({ points }) => points.map((p) => p.t)))]
    .sort((a, b) => a - b)
    .map((t) => ({ t }));

  function draw() {
    stage.querySelector('svg')?.remove();
    const width = Math.max(stage.clientWidth, 280);
    const plot = {
      x0: MARGIN.left,
      x1: width - MARGIN.right,
      y0: MARGIN.top,
      y1: HEIGHT - MARGIN.bottom,
    };
    const t0 = timeline[0].t;
    const t1 = timeline.at(-1).t;
    const yMax = niceMaxPercent(drawn);
    const x = (t) =>
      t1 === t0 ? (plot.x0 + plot.x1) / 2 : plot.x0 + ((t - t0) / (t1 - t0)) * (plot.x1 - plot.x0);
    const y = (p) => plot.y1 - ((p * 100) / yMax) * (plot.y1 - plot.y0);

    const svg = svgEl('svg', {
      width,
      height: HEIGHT,
      viewBox: `0 0 ${width} ${HEIGHT}`,
      role: 'img',
      'aria-label': 'Probability over time by platform',
    });

    // Recessive grid: hairline rows at clean percent steps, labels at right.
    const yStep = yMax > 50 ? 20 : 10;
    for (let pct = 0; pct <= yMax; pct += yStep) {
      svg.append(
        svgEl('line', {
          x1: plot.x0,
          x2: plot.x1,
          y1: y(pct / 100),
          y2: y(pct / 100),
          class: 'grid-line',
        }),
      );
      const label = svgEl('text', {
        x: plot.x1 + 8,
        y: y(pct / 100) + 4,
        class: 'axis-label',
      });
      label.textContent = `${pct}%`;
      svg.append(label);
    }

    // X labels: ~4 evenly spaced dates.
    const xTicks = Math.min(4, timeline.length);
    for (let i = 0; i < xTicks; i++) {
      const t = t0 + ((t1 - t0) * i) / Math.max(1, xTicks - 1);
      const label = svgEl('text', {
        x: Math.min(Math.max(x(t), plot.x0 + 24), plot.x1 - 24),
        y: HEIGHT - 8,
        class: 'axis-label',
        'text-anchor': 'middle',
      });
      label.textContent = dateFmt.format(t);
      svg.append(label);
    }

    for (const { platform, points } of drawn) {
      const color = seriesColor(platform);
      const d = points
        .map((point, i) => `${i ? 'L' : 'M'}${x(point.t).toFixed(1)},${y(point.p).toFixed(1)}`)
        .join('');
      svg.append(svgEl('path', { d, class: 'series-line', stroke: color }));
      const last = points.at(-1);
      svg.append(
        svgEl('circle', {
          cx: x(last.t),
          cy: y(last.p),
          r: 4,
          class: 'series-dot',
          fill: color,
        }),
      );
    }

    const crosshair = svgEl('line', {
      y1: plot.y0,
      y2: plot.y1,
      class: 'crosshair',
      visibility: 'hidden',
    });
    svg.append(crosshair);

    function showAt(index) {
      const t = timeline[index].t;
      crosshair.setAttribute('x1', x(t));
      crosshair.setAttribute('x2', x(t));
      crosshair.setAttribute('visibility', 'visible');

      tooltip.replaceChildren(el('div', 'tooltip-date', dayFmt.format(t)));
      for (const { platform, label, points } of drawn) {
        const near = points[nearestIndex(points, t)];
        if (Math.abs(near.t - t) > TOOLTIP_TOLERANCE_MS) continue;
        const row = el('div', 'tooltip-row');
        const key = el('span', 'legend-key');
        key.style.background = seriesColor(platform);
        row.append(
          key,
          el('strong', 'tooltip-value', formatPercent(near.p)),
          el('span', 'tooltip-label', label ?? labels[platform] ?? platform),
        );
        tooltip.append(row);
      }
      tooltip.hidden = false;
      const stageWidth = stage.clientWidth;
      const flip = x(t) > stageWidth * 0.6;
      tooltip.style.left = flip ? '' : `${x(t) + 12}px`;
      tooltip.style.right = flip ? `${stageWidth - x(t) + 12}px` : '';
    }

    function hide() {
      crosshair.setAttribute('visibility', 'hidden');
      tooltip.hidden = true;
      focusIndex = null;
    }

    let focusIndex = null;
    svg.addEventListener('pointermove', (event) => {
      const rect = svg.getBoundingClientRect();
      const t = t0 + ((event.clientX - rect.left - plot.x0) / (plot.x1 - plot.x0)) * (t1 - t0);
      focusIndex = nearestIndex(timeline, t);
      showAt(focusIndex);
    });
    svg.addEventListener('pointerleave', hide);
    stage.tabIndex = 0;
    stage.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      const delta = event.key === 'ArrowLeft' ? -1 : 1;
      focusIndex = Math.min(
        timeline.length - 1,
        Math.max(0, (focusIndex ?? timeline.length - 1) + delta),
      );
      showAt(focusIndex);
    });
    stage.addEventListener('blur', hide);

    stage.append(svg);
  }

  draw();
  const observer = new ResizeObserver(() => {
    if (stage.isConnected) draw();
    else observer.disconnect();
  });
  observer.observe(stage);
}
