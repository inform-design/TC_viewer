/**
 * sensor-map.js — draws the sensor-point maps (Intensity, Frequency) on <canvas> and
 * builds their colour legends.
 *
 *   import { initSensorMaps } from './components/sensor-map/sensor-map.js';
 *   initSensorMaps(data);   // data = response of /api/sensor-map
 *
 * Markup (index.html): <canvas class="sensor-map" data-metric="max|pct"> and
 * <div class="map-legend" data-scale="max|pct">; a <canvas> with data-metric gets
 * one rectangle per sensor, coloured by the scale of that metric.
 *
 * Scales: `edges` are the upper limits of the colour steps (the last step is open ended).
 */

import { drawFloorPlan, drawWall, wallPx } from './floor-plan.js';
import { drawZoneLines } from './shading-glyph.js';
import { outlineWithin } from './within-outline.js';

export const SCALES = {
  // Intensity — maximum operative temperature (°C)
  max: {
    // below 20 °C = the panel colour #fcfbf8 (not highlighted), then one colour per degree from 26 up
    colors: ['#fcfbf8', '#9aaa3c', '#e59a3f', '#f26a44', '#d44a36', '#a3312a', '#8a2f58', '#6d4086', '#3d1a52'],
    // value <= edge → that step. <20 | 20–26 | 26–27 | 27–28 | 28–29 | 29–30 | 30–31 | 31–32 | >32
    edges: [20, 26, 27, 28, 29, 30, 31, 32],
    ticks: [[1, '20'], [2, '26'], [3, '27'], [4, '28'], [5, '29'], [6, '30'], [7, '31'], [8, '32']],   // [position in steps, label]
    unit: '°C',
  },
  // Frequency — % of occupied hours above the threshold
  pct: {
    colors: ['#7fb06a', '#d9fbbd', '#e8d5b5', '#d0b79c', '#a8927f', '#7d7167', '#2d2d2d'],
    // 0% | up to 3% | 3–8% | 8–12% | 12–16% | 16–20% | >20%   (first two steps are green)
    edges: [0, 3, 8, 12, 16, 20],
    ticks: [[1, '0%'], [2, '3%'], [3, '8%'], [4, '12%'], [5, '16%'], [6, '20%']],
    unit: '%',
    band: 2,                                   // the first 2 steps sit under a green band, the rest under a salmon one
  },
};

const PCT_STD = { ...SCALES.pct };                              // the usual Frequency scale (SCALES.pct is changed in place by setLimit)

/** Limits the person can choose: temperature limit (°C) and the share of occupied hours allowed above it (%).
 *  pctEdges = upper limits of the Frequency colour steps; the 2nd edge is the allowed share (end of the green steps). */
export const LIMITS = [
  { temp: 24, pct: 3, label: '24°C, 3%', pctEdges: [0, 3, 8, 12, 16, 20] },
  { temp: 26, pct: 3, label: '26°C, 3%', pctEdges: [0, 3, 8, 12, 16, 20] },
  { temp: 28, pct: 1, label: '28°C, 1%', pctEdges: [0, 1, 5, 10, 15, 20] },
];
export const LIMIT = { temp: 26, pct: 3 };       // the limit in use (read by the KPI colours, the heatmap and the legends)

/** The limit preset of a temperature (24, 26 or 28); anything else → 26 °C, 3 % (the default). */
export const limitOf = (temp) => LIMITS.find((l) => l.temp === Number(temp)) || LIMITS.find((l) => l.temp === 26);

/** The two colour scales for one limit: the Intensity scale starts its one-colour-per-degree steps at the temperature
 *  limit, the Frequency scale ends its green steps at the allowed share. A new object each time, so two maps with
 *  different limits (Comparison tab) can each be drawn with their own. */
export function scalesFor(preset) {
  const t = preset.temp;
  const max = { ...SCALES.max, edges: [20, t, t + 1, t + 2, t + 3, t + 4, t + 5, t + 6] };
  max.ticks = max.edges.map((e, i) => [i + 1, String(e)]);
  const pct = { ...PCT_STD, edges: [...preset.pctEdges] };
  pct.ticks = pct.edges.map((e, i) => [i + 1, `${e}%`]);
  return { max, pct };
}

// ── Zoomed view of the two maps (enlarged map, see map-zoom.js) ──────────────────────────────────────────
// The maps are drawn through the zoom transform, so they stay sharp. The colour scales and legends never change with the zoom.
let mapView = null;                  // { s, fx, fy }: zoom, and shift as a share of the canvas size (both <= 0); null = whole map

/** Legends of the Thermal Comfort tab (the Comparison legends have their own limit, the heatmap's legend is not touched). */
function rebuildThermalLegends() {
  [...document.querySelectorAll('.map-legend')].filter((e) => !e.closest('.cmp-option, .hourly-legend'))
    .forEach((e) => buildLegend(e, SCALES));
}

/** The maps are zoomed / moved: `view` = { s, fx, fy } (zoom, shift as a share of the canvas size), or null for the whole map. */
export function setMapView(view) {
  mapView = view;
  mapDrawers.forEach((fn) => fn());
}

/** The data of the case on screen ({nx, ny, sensors, ...}). */
export function currentData() { return cur; }

/** A small copy of a whole map (the overview in the enlarged map): drawn on `canvas`, redrawn with every new case. */
export function addOverview(canvas, metric) {
  const redraw = () => cur && drawMap(canvas, cur, metric);
  drawers.push(redraw);
  redraw();
  return redraw;
}

/** Use another limit in the Thermal Comfort tab: the shared SCALES are changed in place (the heatmap holds on to them);
 *  the legends are built again. Draw the maps again afterwards. */
export function setLimit(preset) {
  LIMIT.temp = preset.temp; LIMIT.pct = preset.pct;
  const made = scalesFor(preset);
  Object.assign(SCALES.max, made.max);
  Object.assign(SCALES.pct, made.pct);
  rebuildThermalLegends();                                       // (the Comparison legends have their own limit)
}

export function stepOf(scale, v) {
  const i = scale.edges.findIndex((e) => v <= e);
  return i === -1 ? scale.colors.length - 1 : i;
}

export function buildLegend(el, scales = SCALES) {
  const s = scales[el.dataset.scale];
  // data-skip-first: leave out the first step (the white "below 20 °C") and shift the labels to match
  const skip = el.dataset.skipFirst ? 1 : 0;
  // data-unit: written after every main label (e.g. "26°C"; not after the small in-between ones)
  const unit = el.dataset.unit || '';
  const colors = s.colors.slice(skip), n = colors.length;
  const labels = s.ticks.map(([pos, text, kind]) =>
    `<span${kind ? ` class="${kind}"` : ''} style="left:${((pos - skip) / n) * 100}%">${text}${kind === 'minor' ? '' : unit}</span>`).join('');
  el.innerHTML =
    `<div class="legend-ticks">${labels}</div>` +
    `<div class="legend-steps">${colors.map((c) => `<i style="background:${c}"></i>`).join('')}</div>`;
}

const SMALL_PANEL_SCALE = 1;
function draw(canvas, data, metric = canvas.dataset.metric, chosen = selected, glow = hovered, scales = SCALES, view = mapView) {
  const scale = scales[metric];
  const wrap = canvas.parentElement;
  const aspect = data.nx / data.ny;                         // keep the cells' proportions
  const small = false;   // the small panels: the zoom buttons sit in a row under the map
  const wall = wallPx(Math.min(wrap.clientWidth, wrap.clientHeight));   // the glass wall around the map takes some of the space
  const isCmp = canvas.classList.contains('cmp-map');                                         // the Comparison tab's maps (smaller: smaller badges)
  const lift = wall >= 4 && (!data.blinds || isCmp) && !small ? 4 : 0;                                  // a little more room above the map, so the wall is not cut off
  // Blinds = Yes: the frequency of shading deployment of each facade is shown outside the map, so the maps leave room for it
  const minSide = Math.min(wrap.clientWidth, wrap.clientHeight);
  const bm = (data.blinds || small) && !isCmp && canvas.classList.contains('sensor-map') && minSide >= 200 ? { x: 52, y: 32 }
           : isCmp && data.blinds && minSide >= 150 ? { x: 36, y: 0 }                                          // Comparison: always some room at the sides (with and without blinds, so nothing moves) for the badges
           : { x: 0, y: 0 };
  let badgeBm = data.blinds && isCmp && minSide >= 150 ? { x: 60, y: 32 } : bm;           // the room the badges take around the map
  const availW = wrap.clientWidth - 2 * wall - 2 * bm.x, availH = wrap.clientHeight - 2 * wall - lift - 2 * bm.y;   // (Blinds = Yes: no zoom buttons under the map)
  if (!availW || availH <= 0) return;
  let w = availW, h = w / aspect;
  if (h > availH) { h = availH; w = h * aspect; }
  if (badgeBm !== bm && isCmp) badgeBm = { x: Math.max(30, Math.min(60, Math.floor(((canvas.closest('section.panel') || wrap).clientWidth - w - 2 * wall) / 2) - 2)), y: badgeBm.y };   // the badges use the free room beside the map (not more: the panel clips them)
  if (small) { w *= SMALL_PANEL_SCALE; h *= SMALL_PANEL_SCALE; }   // the maps in the small panels are a little smaller than the free space
  const dpr = window.devicePixelRatio || 1;
  canvas.style.width = `${w}px`;
  canvas.style.margin = `${wall + lift + bm.y}px ${wall + bm.x}px ${wall + bm.y}px`;
  canvas.style.height = `${h}px`;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  if (small) {                                                  // tell the panel where the map ends, so the zoom buttons sit right under it
    const panel = canvas.closest('section.panel'), pr = panel.getBoundingClientRect(), cr = canvas.getBoundingClientRect();
    panel.style.setProperty('--map-bottom', `${cr.bottom - pr.top + bm.y}px`);
    panel.style.setProperty('--map-cx', `${cr.left + cr.width / 2 - pr.left}px`);
    panel.style.setProperty('--side-cx', `${(cr.right + wall + pr.right) / 2 - pr.left}px`);   // the zoom buttons: midway between the edge of the map (glass wall) and the panel edge
  } else if (canvas.classList.contains('sensor-map') && canvas.closest('.is-enlarged')) {   // enlarged map: the zoom buttons and the overview sit midway between the map and the panel edge
    const panel = canvas.closest('section.panel'), pr = panel.getBoundingClientRect(), cr = canvas.getBoundingClientRect();
    panel.style.setProperty('--side-cx', `${(cr.right + bm.x + pr.right) / 2 - pr.left}px`);
  }

  const ctx = canvas.getContext('2d');
  const cw = canvas.width / data.nx, ch = canvas.height / data.ny;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const z = view ? view.s : 1;                                 // zoomed: everything is drawn through this transform, so it stays sharp
  if (view) ctx.setTransform(z, 0, 0, z, view.fx * canvas.width, view.fy * canvas.height);
  for (const p of data.sensors) {
    const x = p.ix * cw, y = (data.ny - 1 - p.iy) * ch;        // y up = north at the top
    ctx.fillStyle = scale.colors[stepOf(scale, p[metric])];
    ctx.fillRect(Math.floor(x), Math.floor(y), Math.ceil(cw) + 0.5, Math.ceil(ch) + 0.5);
  }

  drawFloorPlan(ctx, canvas.width, canvas.height, dpr / z);     // the furniture plan over the cells
  if (metric === 'pct') outlineWithin(ctx, data, 'pct', scale.edges[1], cw, ch, { width: 2.4 * dpr / z, dash: [9 * dpr / z, 5 * dpr / z], halo: 4.4 * dpr / z });   // a dashed line round the spots within the allowed share
  drawWall(canvas, wall, z < 1.001, data.blinds && metric === 'pct' && badgeBm.x ? data : null, badgeBm);   // the glass wall around the map (+ the frequency of shading deployment of each facade outside it: plain numbers, a click opens the hour-of-day graph)
  if (data.blinds && metric === 'pct') drawZoneLines(ctx, canvas.width, canvas.height, dpr / z, data);   // Blinds = Yes: the perimeter zones of the Frequency map

  // (a chosen grid point no longer fades the rest of the map: it is marked only by the yellow box below)

  // the yellow box: on the grid point under the mouse (hover) AND on the clicked grid point, where it stays until another one is clicked
  for (const mark of [chosen, glow]) {
    if (!mark) continue;
    const g = data.sensors.find((p) => p.ix === mark.ix && p.iy === mark.iy);
    if (g) {
      const x = Math.floor(g.ix * cw), y = Math.floor((data.ny - 1 - g.iy) * ch);
      const w = Math.ceil(cw) + 0.5, h = Math.ceil(ch) + 0.5;
      ctx.save();
      ctx.shadowColor = '#ffd400';
      ctx.shadowBlur = Math.max(8, dpr * 10);
      ctx.lineWidth = Math.max(1.5, dpr * 1.5) / z;
      ctx.strokeStyle = '#ffd400';
      ctx.strokeRect(x - 1, y - 1, w + 2, h + 2);
      ctx.strokeRect(x - 1, y - 1, w + 2, h + 2);              // twice = stronger glow
      ctx.restore();
    }
  }
}

/** A map without any selection, for other tabs (the Comparison tab): metric 'max' or 'pct'. */
export function drawMap(canvas, data, metric, scales = SCALES) { draw(canvas, data, metric, null, null, scales, null); }

let selected = null;                  // {ix, iy} of the chosen sensor, null = nothing chosen
let hovered = null;                   // {ix, iy} of the sensor under the mouse (temporary highlight)
const drawers = [];                   // redraw functions of the sensor maps and the Affected area chart
const mapDrawers = [];                // … of the two maps only
let cur = null;                       // data of the case being shown ({nx, ny, sensors, ...})
let gridCur = [];                     // sensors by grid position of that case

/** Highlight the sensor under the mouse on both maps (the rest greys out); redraws only when it changes. */
function setHover(p) {
  const same = p ? hovered && hovered.ix === p.ix && hovered.iy === p.iy : !hovered;
  if (same) return;
  hovered = p ? { ix: p.ix, iy: p.iy } : null;
  drawers.forEach((fn) => fn());
}

/** The sensor under the mouse (undefined when none); takes the zoom / shift of the maps into account. */
function sensorAt(canvas, e) {
  const data = cur, r = canvas.getBoundingClientRect();
  if (!data) return undefined;
  let u = (e.clientX - r.left) / r.width, v = (e.clientY - r.top) / r.height;
  if (mapView) { u = (u - mapView.fx) / mapView.s; v = (v - mapView.fy) / mapView.s; }
  const ix = Math.floor(u * data.nx), iy = data.ny - 1 - Math.floor(v * data.ny);
  if (ix < 0 || ix >= data.nx || iy < 0 || iy >= data.ny) return undefined;
  return gridCur[iy * data.nx + ix];
}

function setupTooltip(canvas, tip) {
  const unit = SCALES[canvas.dataset.metric].unit;
  const metric = canvas.dataset.metric;
  canvas.addEventListener('mousemove', (e) => {
    const data = cur;
    if (!data) return;
    const p = sensorAt(canvas, e);
    setHover(p);
    if (!p) { tip.hidden = true; return; }
    const v = metric === 'max' ? p.max.toFixed(1) : p.pct.toFixed(1);
    tip.textContent = `x ${p.x.toFixed(1)} m, y ${p.y.toFixed(1)} m: ${v} ${unit}`;
    tip.style.left = `${e.clientX + 12}px`;
    tip.style.top = `${e.clientY + 14}px`;
    tip.hidden = false;
  });
  canvas.addEventListener('mouseleave', () => { tip.hidden = true; setHover(null); });
  // Safety net: the yellow hover box must never stay behind (mouseleave can be missed, e.g. during a redraw after a click,
  // with pointer capture while panning, or when the window loses focus): any pointer move off this map clears it.
  document.addEventListener('pointermove', (e) => { if (e.target !== canvas && hovered && !e.target.closest?.('canvas[data-metric]')) { tip.hidden = true; setHover(null); } }, { passive: true });
  window.addEventListener('blur', () => { tip.hidden = true; setHover(null); });
}

function setupClick(canvas, onSelect) {
  canvas.style.cursor = 'pointer';
  canvas.addEventListener('click', (e) => {
    const data = cur;
    if (!data) return;
    const p = sensorAt(canvas, e);
    if (!p) return;
    selectSensor(p.ix, p.iy);
    if (onSelect) onSelect(p);
  });
}

let sensorList = [];
let worst = null;                     // the sensor with the highest values (shown while no sensor is chosen)

/** Sensor with the highest Intensity AND Frequency together: both values are scaled 0..1 over the
 *  whole plan and added; the biggest sum wins. */
export function worstSensor(sensors) {
  const range = (key) => {
    const v = sensors.map((p) => p[key]);
    const lo = Math.min(...v), hi = Math.max(...v);
    return [lo, hi - lo || 1];
  };
  const [maxLo, maxSpan] = range('max'), [pctLo, pctSpan] = range('pct');
  let best = null, bestScore = -Infinity;
  for (const p of sensors) {
    const score = (p.max - maxLo) / maxSpan + (p.pct - pctLo) / pctSpan;
    if (score > bestScore) { best = p; bestScore = score; }
  }
  return best;
}

/** Intensity / Frequency numbers of the chosen sensor (panel at the bottom left of the results). */
function showKpi() {
  // nothing chosen → no numbers (they appear when a location is clicked)
  const p = selected && sensorList.find((q) => q.ix === selected.ix && q.iy === selected.iy);
  // green: below the limit   amber: up to 0.5 °C / 1 % above it   red: above that   (26 °C / 3 % or 28 °C / 1 %)
  const level = (v, ok, warn) => (v < ok ? 'kpi-ok' : v <= warn ? 'kpi-warn' : 'kpi-bad');
  const levelT = (v, lim) => (v <= lim ? 'kpi-ok' : v <= lim + 0.5 ? 'kpi-warn' : 'kpi-bad');   // a temperature AT the limit is fine (green, like the map)
  const set = (id, text, cls) => {
    const e = document.getElementById(id);
    if (!e) return;
    e.className = 'kpi-value' + (cls ? ' ' + cls : '');
    e.textContent = text;
  };
  set('kpiIntensity', p ? `${p.max.toFixed(1)}°C` : '', p && levelT(p.max, LIMIT.temp));
  set('kpiFrequency', p ? `${p.pct.toFixed(1)}%` : '', p && level(p.pct, LIMIT.pct, LIMIT.pct + 1));
}

/** Back to the whole map: nothing marked, no numbers. */
export function clearSelection() {
  selected = null;
  drawers.forEach((fn) => fn());
  showKpi();
}

/** Mark one sensor on both maps (the rest turns whiter) and show its numbers. */
export function selectSensor(ix, iy) {
  selected = { ix, iy };
  drawers.forEach((fn) => fn());
  showKpi();
}


// ── Affected area: share of the floor (sensors) in each Frequency step ───────
const NS = 'http://www.w3.org/2000/svg';
function el(tag, attrs = {}, text) {
  const e = document.createElementNS(NS, tag);
  Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v));
  if (text !== undefined) e.textContent = text;
  return e;
}

function face(svg, cx, cy, r, color, happy) {
  svg.appendChild(el('circle', { cx, cy, r, fill: '#fff', stroke: color, 'stroke-width': 1.6 }));
  svg.appendChild(el('circle', { cx: cx - r * .35, cy: cy - r * .25, r: r * .1, fill: color }));
  svg.appendChild(el('circle', { cx: cx + r * .35, cy: cy - r * .25, r: r * .1, fill: color }));
  const m = happy
    ? `M ${cx - r * .5} ${cy + r * .2} Q ${cx} ${cy + r * .75} ${cx + r * .5} ${cy + r * .2}`
    : `M ${cx - r * .5} ${cy + r * .6} Q ${cx} ${cy + r * .1} ${cx + r * .5} ${cy + r * .6}`;
  svg.appendChild(el('path', { d: m, fill: 'none', stroke: color, 'stroke-width': 1.6, 'stroke-linecap': 'round' }));
}

const AFF_FONT = 1.4;                                            // the Affected area chart of the Thermal Comfort tab: larger text
function drawAffected(wrap, data, fontScale = 1, chosen = null, scales = SCALES, drawW = 380, tall = 370 / 380) {
  const scale = scales.pct, n = scale.colors.length;
  // a chosen sensor: the whole chart greys out (the chart describes the whole floor, not one sensor)
  const greyOut = !!(chosen && data.sensors.some((p) => p.ix === chosen.ix && p.iy === chosen.iy));
  if (!wrap.clientWidth || !wrap.clientHeight) return;
  const W = drawW, H = Math.round(drawW * tall);                                       // fixed drawing size: the chart has the same proportions in every panel, the svg scales to fit
  const counts = new Array(n).fill(0);
  data.sensors.forEach((p) => { counts[stepOf(scale, p.pct)] += 1; });
  const total = data.sensors.length;
  const share = counts.map((c) => (100 * c) / total);
  const green = Math.round(share.slice(0, scale.band).reduce((a, b) => a + b, 0));

  const fs = Math.max(9.5, Math.min(15, W / 22)) * fontScale;      // text size in drawing units; fontScale > 1 for panels where the drawing is scaled down
  const ml = fs * (drawW < 380 ? 3.9 : 4.4), mr = 8, mt = fs * 1.8, mb = fs * 1.9;
  const pw = W - ml - mr, ph = H - mt - mb;
  const top = 100;                                                // y axis fixed: 0 .. 100 %, ticks every 20 (same scale for every design)
  const yOf = (v) => mt + ph - (v / top) * ph;
  const bw = pw / n;

  const svg = el('svg', { width: '100%', height: '100%', viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'xMidYMid meet', role: 'img' });
  svg.style.fontFamily = 'inherit';
  const grey = '#8a94a0';

  for (let v = 0; v <= top; v += 20) {                          // grid + y labels
    svg.appendChild(el('line', { x1: ml, x2: ml + pw, y1: yOf(v), y2: yOf(v), stroke: '#e3e7ec' }));
    svg.appendChild(el('text', { x: ml - 6, y: yOf(v) + fs * .35, 'text-anchor': 'end', 'font-size': fs * .9, fill: grey }, `${v}%`));
  }
  const yt = el('text', { transform: `translate(${fs * .9} ${mt + ph / 2}) rotate(-90)`, 'text-anchor': 'middle', 'font-size': fs * .9, fill: grey }, '% of Floor area');
  svg.appendChild(yt);

  const bands = [[0, scale.band, '#7fb06a', green, true], [scale.band, n, '#c0392b', 100 - green, false]];
  bands.forEach(([a, b, color, pct, happy]) => {                // green / red frames, share label and face
    const x = ml + a * bw, w = (b - a) * bw;
    svg.appendChild(el('rect', { x, y: mt, width: w, height: ph, fill: 'none', stroke: color, 'stroke-width': 1.5 }));
    svg.appendChild(el('text', { x: x + w / 2, y: mt - fs * .4, 'text-anchor': 'middle', 'font-size': fs, 'font-weight': 700, fill: color }, `${pct}%`));
    // (the smiley / sad faces are no longer drawn; `face()` above is kept in case they come back)
  });

  share.forEach((v, k) => {                                     // bars
    const r = el('rect', { x: ml + k * bw + 2, y: yOf(v), width: Math.max(1, bw - 4), height: ph - (yOf(v) - mt), fill: scale.colors[k], stroke: '#555', 'stroke-width': .8 });
    r.appendChild(el('title', {}, `${v.toFixed(1)}% of the floor area (${counts[k]} grid points)`));
    svg.appendChild(r);
  });

  scale.ticks.forEach(([pos, text]) => {                        // x labels at the step edges, like the legend
    svg.appendChild(el('text', { x: ml + pos * bw, y: mt + ph + fs * 1.2, 'text-anchor': 'middle', 'font-size': fs * (drawW < 380 ? .85 : .85), fill: '#4a5a6e' }, drawW < 380 ? text.replace('%', '') : text));   // (small drawing: the six labels need the room)
  });
  if (greyOut) svg.appendChild(el('rect', { x: 0, y: 0, width: W, height: H, fill: 'rgba(252,251,248,.78)' }));   // same white veil as the maps
  wrap.replaceChildren(svg);
}

/** Affected area chart for any wrapper element (the Comparison tab). */
export function drawAffectedChart(wrap, data, fontScale = 1, scales = SCALES, drawW = 380, tall = 370 / 380) { drawAffected(wrap, data, fontScale, null, scales, drawW, tall); }

/** Show another case: new data for both maps, the Affected area chart, the numbers and the legends' text.
 *  The chosen sensor stays chosen when it exists in the new case. */
export function setSensorData(data) {
  cur = data;
  sensorList = data.sensors;
  worst = worstSensor(data.sensors);
  gridCur = new Array(data.nx * data.ny);
  document.getElementById('result')?.classList.toggle('no-zoom', !!data.blinds);   // Blinds = Yes: no zooming (map-zoom.js, style.css)
  if (data.blinds) document.dispatchEvent(new CustomEvent('tc-zoom-reset'));
  data.sensors.forEach((p) => { gridCur[p.iy * data.nx + p.ix] = p; });
  if (selected && !gridCur[selected.iy * data.nx + selected.ix]) selected = null;
  document.querySelectorAll('[data-map-threshold]').forEach((e) => { e.textContent = data.threshold; });
  drawers.forEach((fn) => fn());
  showKpi();
}

/** The sensor shown while nothing is chosen (highest Intensity and Frequency together). */
export function currentWorst() { return worst; }
export function currentSelection() { return selected; }

/** options: { selected: {ix, iy} | null, onSelect: (sensor) => void, onClear: (worstSensor) => void }
 *  A click outside the maps (not on a button or input) calls onClear.
 *  Call once; use setSensorData() for the next cases. */
export function initSensorMaps(data, { selected: first = null, onSelect = null, onClear = null } = {}) {
  selected = first;
  document.addEventListener('click', (e) => {
    if (e.target.closest('canvas.sensor-map, #heatmapCanvas, .hourly-view, .heat-tabs, button, a, input, select, textarea, .frit-popup-overlay, .heat-popup-overlay')) return;
    if (!selected) return;
    clearSelection();
    if (onClear) onClear(worst);
  });
  document.querySelectorAll('.map-legend').forEach((e) => buildLegend(e));
  const tip = document.createElement('div');
  tip.className = 'map-tip';
  tip.hidden = true;
  document.body.appendChild(tip);

  const aff = document.getElementById('affectedChart');
  if (aff) {
    drawers.push(() => cur && drawAffected(aff, cur, AFF_FONT, selected));
    new ResizeObserver(() => cur && drawAffected(aff, cur, AFF_FONT, selected)).observe(aff);
  }
  document.querySelectorAll('canvas.sensor-map').forEach((c) => {
    setupTooltip(c, tip);
    setupClick(c, onSelect);
    const redrawMap = () => cur && draw(c, cur);
    drawers.push(redrawMap);
    mapDrawers.push(redrawMap);
    new ResizeObserver(() => cur && draw(c, cur)).observe(c.parentElement);
  });
  setSensorData(data);
}
