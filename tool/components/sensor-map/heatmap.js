/**
 * heatmap.js — Operative temperature heatmap of one sensor point.
 *
 *   import { initHeatmap } from './components/sensor-map/heatmap.js';
 *   initHeatmap(series);   // series = response of /api/sensor-series
 *
 * x = day of the year (months 1-12 along the bottom, season colours),
 * y = hour of the day (0 at the top, 24 at the bottom),
 * colour = operative temperature, on the Intensity colour scale. The two dashed lines mark the working hours
 * (WORK_START to WORK_END) as dashed lines.
 *
 * Click on a day: a small window shows that day's operative temperature hour by hour, and the heatmap
 * turns whiter except for that day (like the sensor maps do for a chosen sensor).
 */

import { SCALES, LIMIT, stepOf, buildLegend as buildScaleLegend } from './sensor-map.js';

const SCALE = SCALES.max;                                     // same colour scale as the Intensity map
const WORK_START = 8, WORK_END = 20;                          // working hours 08:00 to 20:00 (dashed lines)
const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// season colour per month 1..12 (winter, spring, summer, autumn)
const SEASON = ['#dde3f4', '#dde3f4', '#e2efda', '#e2efda', '#e2efda', '#fbe3d6',
                '#fbe3d6', '#fbe3d6', '#fff2cc', '#fff2cc', '#fff2cc', '#dde3f4'];

function colorOf(t) {
  return SCALE.colors[stepOf(SCALE, t)];
}

/** Where the plot sits inside the canvas (CSS pixels): used for drawing and for finding the clicked day. */
function geometry(canvas, series) {
  const wrap = canvas.parentElement;
  const W = wrap.clientWidth, H = wrap.clientHeight;
  const fs = Math.max(9, Math.min(13, W / 60));
  const ml = fs * 4.1, mr = 6, mt = 6, band = fs * 1.9;
  const pw = W - ml - mr, ph = H - mt - band;
  const days = Math.floor(series.temps.length / 24);
  return { W, H, fs, ml, mr, mt, band, pw, ph, days, cw: pw / days, ch: ph / 24 };
}

let dayTip = null, tipDay = null;                              // hover info box and the day it currently describes
let hoverDay = null;                                           // index of the day under the mouse (yellow outline), null = none
let pickedDay = null;                                          // index of the clicked day (0 = 1 January), null = none

function draw(canvas, series) {
  const { W, H, fs, ml, mt, band, pw, ph, days, cw, ch } = geometry(canvas, series);
  if (!W || !H) return;
  const dpr = window.devicePixelRatio || 1;
  canvas.style.width = `${W}px`;
  canvas.style.height = `${H}px`;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  const font = getComputedStyle(document.body).fontFamily;

  ctx.clearRect(0, 0, W, H);
  for (let i = 0; i < days * 24; i++) {                       // one rectangle per hour
    const day = Math.floor(i / 24), hod = i % 24;
    ctx.fillStyle = colorOf(series.temps[i]);
    ctx.fillRect(ml + day * cw, mt + hod * ch, cw + 0.6, ch + 0.6);
  }

  ctx.strokeStyle = '#dfe6ee';                                 // light frame so the plot shows even where it is empty
  ctx.lineWidth = 1;
  ctx.strokeRect(ml + 0.5, mt + 0.5, pw - 1, ph - 1);

  // month names under the plot (Jan … Dec), with a small tick between the months
  let d0 = 0;
  ctx.textAlign = 'center';
  ctx.font = `${fs * .85}px ${font}`;
  ctx.strokeStyle = '#8a97a6';
  ctx.lineWidth = 1;
  MONTH_DAYS.forEach((len, m) => {
    ctx.fillStyle = '#223043';
    ctx.fillText(MONTHS_SHORT[m], ml + (d0 + len / 2) * cw, mt + ph + band * 0.68);
    if (m > 0) { const x = Math.round(ml + d0 * cw) + 0.5; ctx.beginPath(); ctx.moveTo(x, mt + ph); ctx.lineTo(x, mt + ph + band * 0.35); ctx.stroke(); }
    d0 += len;
  });

  // two dashed lines for the working hours
  ctx.strokeStyle = '#223043';
  ctx.lineWidth = 2.4;
  ctx.setLineDash([7, 5]);
  [WORK_START, WORK_END].forEach((h) => {
    const y = mt + h * ch;
    ctx.beginPath(); ctx.moveTo(ml, y); ctx.lineTo(ml + pw, y); ctx.stroke();
  });
  ctx.setLineDash([]);

  // hour labels on the left
  ctx.fillStyle = '#4a5a6e';
  ctx.textAlign = 'right';
  ctx.font = `bold ${fs * .9}px ${font}`;
  [0, 6, 8, 12, 18, 20, 24].forEach((h) => {                   // 8:00 and 20:00 = the two working-hour lines
    ctx.fillStyle = (h === WORK_START || h === WORK_END) ? '#223043' : '#4a5a6e';
    ctx.fillText(`${h}:00`, ml - 5, mt + h * ch + fs * .3);
  });

  if (pickedDay !== null && pickedDay < days) {                // a day is open in the popup: everything else turns whiter
    ctx.fillStyle = 'rgba(252,251,248,.78)';
    ctx.fillRect(ml, mt, pw, ph + band);
    const x = ml + pickedDay * cw, w = Math.max(cw, 2);
    for (let hod = 0; hod < 24; hod++) {                        // the chosen day keeps its colours
      ctx.fillStyle = colorOf(series.temps[pickedDay * 24 + hod]);
      ctx.fillRect(x, mt + hod * ch, w, ch + 0.6);
    }
    ctx.strokeStyle = '#223043';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x - 1, mt - 1, w + 2, ph + 2);
  }

  if (hoverDay !== null && hoverDay < days) {                  // hover: the day column under the mouse glows yellow (outline only)
    const x = ml + hoverDay * cw, w = Math.max(cw, 2);
    ctx.save();
    ctx.shadowColor = '#ffd400';
    ctx.shadowBlur = 10;
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#ffd400';
    ctx.strokeRect(x - 1, mt - 1, w + 2, ph + 2);
    ctx.strokeRect(x - 1, mt - 1, w + 2, ph + 2);              // twice = stronger glow
    ctx.restore();
  }
}

function buildLegend(el, series) {
  const chip = (c) => `<i class="key-chip" style="background:${c}"></i>`;
  el.innerHTML = '<div class="map-legend" data-scale="max" data-unit="°C"></div>' +
    `<div class="heat-keys">` +
    `<span><i class="key-line-h"></i>Working hours ${WORK_START}:00–${WORK_END}:00</span></div>`;
  buildScaleLegend(el.querySelector('.map-legend'));
}

// ── Popup: the chosen day, hour by hour ─────────────────────────────────────────────────────────
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function dateOf(day) {                                         // day index → "12 July"
  let d = day, m = 0;
  while (d >= MONTH_DAYS[m]) { d -= MONTH_DAYS[m]; m += 1; }
  return `${d + 1} ${MONTHS[m]}`;
}

const SVGNS = 'http://www.w3.org/2000/svg';
function svgEl(tag, attrs = {}, text) {
  const e = document.createElementNS(SVGNS, tag);
  Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v));
  if (text !== undefined) e.textContent = text;
  return e;
}

/** Line chart of the 24 hourly values of one day, with the working hours and the temperature limit line. */
function dayChart(temps, all) {
  const W = 400, H = 230, ml = 40, mr = 14, mt = 14, mb = 30;
  const pw = W - ml - mr, ph = H - mt - mb;
  // y-axis from the lowest to the highest temperature of the whole data set (all hours of the sensor, plus the limit
  // so its line is always inside), rounded to the grid step: the same for every day, so days can be compared
  const rawLo = Math.min(...all, LIMIT.temp), rawHi = Math.max(...all, LIMIT.temp);
  const step = 2;                                              // a grid line every 2 °C
  const lo = Math.floor(rawLo / step) * step, hi = Math.ceil(rawHi / step) * step;
  const X0 = 6, X1 = 21;                                        // the x axis shows 6:00 to 21:00 only
  const xOf = (h) => ml + ((h - X0) / (X1 - X0)) * pw;          // h in hours, X0..X1
  const yOf = (t) => mt + ph - ((Math.min(hi, Math.max(lo, t)) - lo) / (hi - lo)) * ph;   // (every value is inside lo..hi)
  const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%', role: 'img' });
  svg.style.fontFamily = 'inherit';
  const grey = '#6b7a8d';

  svg.appendChild(svgEl('rect', { x: xOf(WORK_START), y: mt, width: xOf(WORK_END) - xOf(WORK_START), height: ph, fill: '#f6f1e6' }));
  for (let t = Math.ceil(lo / step) * step; t <= hi; t += step) {      // grid + °C labels
    svg.appendChild(svgEl('line', { x1: ml, x2: ml + pw, y1: yOf(t), y2: yOf(t), stroke: '#e3e7ec' }));
    svg.appendChild(svgEl('text', { x: ml - 6, y: yOf(t) + 3.5, 'text-anchor': 'end', 'font-size': 10.5, fill: grey }, String(t)));
  }
  svg.appendChild(svgEl('text', { transform: `translate(11 ${mt + ph / 2}) rotate(-90)`, 'text-anchor': 'middle', 'font-size': 10.5, fill: grey }, 'Corrected Operative Temperature (°C)'));
  [6, 8, 10, 12, 14, 16, 18, 20].forEach((h) => {                    // every 2 hours; the occupied hours (8:00, 20:00) stand out
    const occ = h === WORK_START || h === WORK_END;
    svg.appendChild(svgEl('text', { x: xOf(h), y: mt + ph + 16, 'text-anchor': 'middle', 'font-size': 10.5, fill: occ ? '#223043' : grey, 'font-weight': occ ? 700 : 400 }, `${h}:00`));
  });
  svg.appendChild(svgEl('text', { x: (xOf(WORK_START) + xOf(WORK_END)) / 2, y: mt + 11, 'text-anchor': 'middle', 'font-size': 10.5, fill: '#223043', 'font-weight': 700 }, 'Occupied hours (8:00 to 20:00)'));
  [WORK_START, WORK_END].forEach((h) => {                              // working hours, dashed like in the heatmap
    svg.appendChild(svgEl('line', { x1: xOf(h), x2: xOf(h), y1: mt, y2: mt + ph, stroke: '#223043', 'stroke-width': 1.2, 'stroke-dasharray': '6 4' }));
  });
  svg.appendChild(svgEl('line', { x1: ml, x2: ml + pw, y1: yOf(LIMIT.temp), y2: yOf(LIMIT.temp), stroke: '#c0392b', 'stroke-width': 1.2, 'stroke-dasharray': '4 3' }));
  svg.appendChild(svgEl('text', { x: ml + pw - 3, y: yOf(LIMIT.temp) - 4, 'text-anchor': 'end', 'font-size': 10.5, fill: '#c0392b' }, `${LIMIT.temp} °C`));
  svg.appendChild(svgEl('rect', { x: ml, y: mt, width: pw, height: ph, fill: 'none', stroke: '#dfe6ee' }));

  // value h of the day is the hour h:00 to h+1:00 and its time stamp in the data is the END of that hour (h + 1),
  // so the point sits on the hour line h + 1 (e.g. the value of 8:00 to 9:00 on 9:00)
  const shown = temps.map((t, h) => [t, h]).filter(([, h]) => h + 1 >= X0 && h + 1 <= X1);   // only the hours inside the x axis
  const pts = [];
  shown.forEach(([t, h]) => { pts[h] = [xOf(h + 1), yOf(t)]; });
  svg.appendChild(svgEl('polyline', { points: shown.map(([, h]) => pts[h].join(',')).join(' '), fill: 'none', stroke: '#223043', 'stroke-width': 1.6, 'stroke-linejoin': 'round' }));
  shown.forEach(([t, h]) => {
    const c = svgEl('circle', { cx: pts[h][0], cy: pts[h][1], r: 3.4, fill: colorOf(t), stroke: '#223043', 'stroke-width': .8 });
    c.appendChild(svgEl('title', {}, `${h}:00–${h + 1}:00  ${t.toFixed(1)} °C`));
    svg.appendChild(c);
  });
  return svg;
}

let popup = null;                                              // { overlay, box, title, sub, chart, stats }

function buildPopup() {
  const overlay = document.createElement('div');
  overlay.className = 'heat-popup-overlay';
  overlay.hidden = true;
  overlay.innerHTML = '<div class="heat-popup" role="dialog" aria-modal="true">' +
    '<button class="heat-popup-close" type="button" aria-label="Close">×</button>' +
    '<div class="heat-popup-title"></div><div class="heat-popup-sub"></div>' +
    '<div class="heat-popup-chart"></div><div class="heat-popup-stats"></div></div>';
  document.body.appendChild(overlay);
  const box = overlay.querySelector('.heat-popup');
  popup = {
    overlay, box,
    title: box.querySelector('.heat-popup-title'), sub: box.querySelector('.heat-popup-sub'),
    chart: box.querySelector('.heat-popup-chart'), stats: box.querySelector('.heat-popup-stats'),
  };
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !overlay.hidden) closePopup(); });
  overlay.addEventListener('click', (e) => {
    if (e.target.closest('.heat-popup-close')) { closePopup(); return; }
    if (e.target.closest('.heat-popup')) return;                // clicks inside the window do nothing
    closePopup();                                               // click outside: close, and if it was on another day of the heatmap, open that day
    const under = document.elementFromPoint(e.clientX, e.clientY);
    const canvas = document.getElementById('heatmapCanvas');
    if (under === canvas) onCanvasClick(e);
  });
}

function closePopup() {
  if (popup) popup.overlay.hidden = true;
  if (pickedDay !== null) {
    pickedDay = null;
    const canvas = document.getElementById('heatmapCanvas');
    if (canvas && current) draw(canvas, current);
  }
}

function openPopup(day, e) {
  if (!popup) buildPopup();
  const t = current.temps.slice(day * 24, day * 24 + 24);
  const hi = Math.max(...t), hiAt = t.indexOf(hi);
  const work = t.slice(WORK_START, WORK_END);
  const over = work.filter((v) => v > LIMIT.temp).length;
  popup.title.textContent = `Corrected Operative Temperature, ${dateOf(day)}`;
  popup.sub.textContent = current.x !== undefined ? `Grid point x ${Number(current.x).toFixed(1)} m, y ${Number(current.y).toFixed(1)} m` : '';
  popup.chart.replaceChildren(dayChart(t, current.temps));
  popup.stats.innerHTML = `Highest <b>${hi.toFixed(1)} °C</b> at ${hiAt + 1}:00 · <b>${over}</b> of ${work.length} working hours above ${LIMIT.temp} °C`;

  pickedDay = day;                                              // the heatmap turns whiter behind the window
  const canvas = document.getElementById('heatmapCanvas');
  draw(canvas, current);

  popup.overlay.hidden = false;                                 // place the window next to the mouse, inside the screen
  const gap = 16, m = 8, w = popup.box.offsetWidth, h = popup.box.offsetHeight;
  popup.box.style.left = `${Math.max(m, Math.min(e.clientX + gap, window.innerWidth - w - m))}px`;
  popup.box.style.top = `${Math.max(m, Math.min(e.clientY - h / 2, window.innerHeight - h - m))}px`;
}

function onCanvasClick(e) {
  const canvas = document.getElementById('heatmapCanvas');
  if (!canvas || !current) return;
  const g = geometry(canvas, current);
  const r = canvas.getBoundingClientRect();
  const x = e.clientX - r.left - g.ml, y = e.clientY - r.top - g.mt;
  if (x < 0 || x >= g.pw || y < 0 || y > g.ph + g.band) return;   // outside the plot
  const day = Math.min(g.days - 1, Math.floor(x / g.cw));
  openPopup(day, e);
}

let current = null;
let watching = false;

/** Show (or change to) the heatmap of one sensor. */
export function initHeatmap(series) {
  const canvas = document.getElementById('heatmapCanvas');
  if (!canvas) return;
  if (series !== current && popup && !popup.overlay.hidden) { popup.overlay.hidden = true; pickedDay = null; }   // new sensor / case: the old day is stale
  current = series;
  tipDay = null;                                                // new data: rebuild the hover text
  const legend = document.getElementById('heatLegend');
  if (legend) buildLegend(legend, series);
  draw(canvas, series);
  if (!watching) {
    watching = true;
    canvas.style.cursor = 'pointer';
    dayTip = document.createElement('div');                      // small info box that follows the mouse
    dayTip.className = 'map-tip';
    dayTip.hidden = true;
    document.body.appendChild(dayTip);
    canvas.addEventListener('click', onCanvasClick);
    canvas.addEventListener('mousemove', (e) => {
      if (!current) return;
      const g = geometry(canvas, current);
      const r = canvas.getBoundingClientRect();
      const x = e.clientX - r.left - g.ml, y = e.clientY - r.top - g.mt;
      const day = (x < 0 || x >= g.pw || y < 0 || y > g.ph + g.band) ? null : Math.min(g.days - 1, Math.floor(x / g.cw));
      if (day !== hoverDay) { hoverDay = day; draw(canvas, current); }
      if (day === null) { dayTip.hidden = true; return; }
      if (day !== tipDay) {                                      // the text only changes with the day
        tipDay = day;
        const t = current.temps.slice(day * 24, day * 24 + 24);
        const hi = Math.max(...t), hiAt = t.indexOf(hi);
        const work = t.slice(WORK_START, WORK_END);
        const over = work.filter((v) => v > LIMIT.temp).length;
        dayTip.innerHTML = `<b>${dateOf(day)}</b><br>Highest ${hi.toFixed(1)} °C at ${hiAt}:00<br>` +
          `${over} of ${work.length} working hours above ${LIMIT.temp} °C`;
      }
      dayTip.style.left = `${Math.min(e.clientX + 14, window.innerWidth - dayTip.offsetWidth - 8)}px`;
      dayTip.style.top = `${Math.min(e.clientY + 16, window.innerHeight - dayTip.offsetHeight - 8)}px`;
      dayTip.hidden = false;
    });
    canvas.addEventListener('mouseleave', () => {
      dayTip.hidden = true;
      if (hoverDay !== null) { hoverDay = null; draw(canvas, current); }
    });
    canvas.addEventListener('click', () => { dayTip.hidden = true; });
    new ResizeObserver(() => draw(canvas, current)).observe(canvas.parentElement);
  }
}
