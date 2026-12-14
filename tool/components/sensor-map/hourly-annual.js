/**
 * hourly-annual.js — the "Hourly annual maps" tab of the heatmap panel: one floor map for one hour of the day over the
 * whole year. Colour of a grid point = the share of the 365 days on which its Corrected Operative Temperature at that
 * hour is above the temperature limit (26 or 28 °C), in its own scale (ANNUAL_SCALE). With Blinds = Yes it is the
 * share of days the blinds are down at that hour (the same count, on the data without blinds).
 *
 *   const annual = initAnnualMaps({ fetchHourYear, getCase });   // made by hourly-maps.js, which owns the tabs
 *   annual.refresh();                                            // the case or the limit has changed (only draws while open)
 *
 * A pill above the hour slider switches Annual (the whole year, one map) / Seasonal (three maps: summer June-August,
 * winter December-February, spring / autumn March-May and September-November; share of that season's days).
 * Data: fetchHourYear({ case, hour, limit }) -> { status, days, over: [days above the limit, one per sensor in the order
 * of /api/sensor-map], seasons: { summer|winter|shoulder: { days, over } } } (Flask: /api/sensor-hour-year; the CSV viewer counts it from the loaded file).
 */

import { LIMIT, stepOf, currentData, buildLegend } from './sensor-map.js';
import { drawFloorPlan, drawWall, wallPx } from './floor-plan.js';

const START_HOUR = 14;

/** Colour scale of this map: share of the 365 days above the limit at that hour. 0 % (never above the limit at that
 *  hour) is a pale lime; above 0 % 7 of the 9 colours of Adarsh's "Apricot Edit" palette, light to dark: vanilla peach,
 *  apricot cream, peach sorbet, peachy coral, burnt peach, cinnamon, burnt orange (soft apricot and terracotta left out:
 *  they are too close to their neighbours; this choice keeps the neighbouring steps the most apart, checked in OKLab).
 *  (earlier tries: terracotta ramp around #C16F49; dusty rose around #CFA79F)
 *  Steps chosen by Adarsh: 0, 5, 10, 15, 20, 25, 30 % (the cases at working hours: half are below 8 %, 99 % below 35 %).
 *  value <= edge -> that step: 0 % | up to 5 | 5-10 | 10-15 | 15-20 | 20-25 | 25-30 | above 30 % */
export const ANNUAL_SCALE = {
  colors: ['#ccd5a6', '#fff0d5', '#fad9b2', '#f5c39d', '#e99a6f', '#c56d50', '#a95e42', '#8b4935'],
  edges: [0, 5, 10, 15, 20, 25, 30],
  ticks: [[1, '0%'], [2, '5%'], [3, '10%'], [4, '15%'], [5, '20%'], [6, '25%'], [7, '30%']],
  unit: '%',
};

const SEASON_NAMES = { summer: 'summer', winter: 'winter', shoulder: 'spring / autumn' };

export function initAnnualMaps({ fetchHourYear, getCase }) {
  const panel = document.getElementById('heatmap');
  const view = panel.querySelector('.annual-view');
  if (!view || !fetchHourYear) return null;
  const col = view.querySelector('.hourly-col');
  // the maps: 'all' = the whole year (Annual), or the three seasons side by side (Seasonal)
  const maps = [...view.querySelectorAll('.annual-map')].map((el) => ({
    el, key: el.dataset.season, canvas: el.querySelector('canvas'), wrap: el.querySelector('.hourly-canvas'),
  }));
  const mapsBox = view.querySelector('.annual-maps');
  const pill = view.querySelector('.annual-pill');
  const slider = col.querySelector('.hourly-slider'), hourText = col.querySelector('.hourly-hour');
  const headText = col.querySelector('.annual-hour-text'), titleText = col.querySelector('.annual-title-text');
  const legend = view.querySelector('.map-legend'), caption = view.querySelector('.annual-caption');
  const cache = new Map();                      // `${case}|${limit}|${hour}` -> answer
  let open = false, hour = START_HOUR, res = null, tip = null, seq = 0, mode = 'annual';

  const isBlinds = () => (getCase() || '').endsWith('_B');
  const lab = (h) => `${String(h).padStart(2, '0')}:00`;
  const shown = () => maps.filter((m) => (mode === 'annual') === (m.key === 'all'));
  /** { days, over } of one map: the whole year, or one season */
  const part = (m) => (!res ? null : m.key === 'all' ? res : res.seasons && res.seasons[m.key]);

  function showHour(h) {                        // the knob, its hour text and the scale numbers next to it (as hourly-maps.js)
    hourText.textContent = String(h).padStart(2, '0');
    const slide = hourText.parentElement;
    slide.style.setProperty('--p', h / 23);
    if (!slide._ends) {
      const track = slide.querySelector('.hourly-track');
      slide._ends = [0, 23].map((v) => {
        const m = document.createElement('span'); m.className = 'hourly-mark hourly-end'; m.style.setProperty('--h', v);
        m.innerHTML = `<i>${v}</i>`; m.dataset.h = v; track.appendChild(m); return m;
      });
    }
    slide.querySelectorAll('.hourly-mark').forEach((m) => {
      const mh = m.dataset.h !== undefined ? +m.dataset.h : +getComputedStyle(m).getPropertyValue('--h');
      m.classList.toggle('near-knob', Math.abs(mh - h) <= 2);
    });
    if (headText) headText.textContent = lab(h);
  }

  function texts() {
    const t = `${LIMIT.temp}°C`, seasonal = mode === 'seasonal';
    if (titleText) titleText.textContent = seasonal ? 'Every day of each season at' : 'Every day of the year at';
    const days = seasonal ? 'the days of each season' : 'the 365 days';
    caption.textContent = isBlinds() ? `% of ${days} with blinds down` : `% of ${days} above ${t}`;
    buildLegend(legend, { pct: ANNUAL_SCALE });
  }

  function setMode(m) {
    mode = m;
    pill.querySelectorAll('button').forEach((b) => {
      const on = b.dataset.mode === mode;
      b.classList.toggle('active', on); b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    maps.forEach((x) => { x.el.hidden = !shown().includes(x); });
    mapsBox.classList.toggle('seasonal', mode === 'seasonal');
    texts();
    draw();
  }

  async function load() {
    const c = getCase();
    if (!c) return null;
    const key = `${c.replace(/_B$/, '')}|${LIMIT.temp}|${hour}`;
    if (!cache.has(key)) {
      const r = await fetchHourYear({ case: c, hour, limit: LIMIT.temp });
      if (!r || r.status !== 'ok') return null;
      cache.set(key, r);
    }
    return cache.get(key);
  }

  function drawMap(m, data) {
    const { canvas, wrap } = m, d = part(m);
    if (!d || d.over.length !== data.sensors.length) return;
    const wall = wallPx(Math.min(wrap.clientWidth, wrap.clientHeight));
    const aspect = data.nx / data.ny;
    const availW = wrap.clientWidth - 2 * wall - 4, availH = wrap.clientHeight - 2 * wall - 4;   // as large as the panel allows
    if (availW <= 0 || availH <= 0) return;
    let w = availW, hh = w / aspect;
    if (hh > availH) { hh = availH; w = hh * aspect; }
    const dpr = window.devicePixelRatio || 1;
    canvas.style.width = `${w}px`; canvas.style.height = `${hh}px`;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(hh * dpr);
    const ctx = canvas.getContext('2d');
    const cw = canvas.width / data.nx, ch = canvas.height / data.ny;
    ctx.fillStyle = '#f1f3f6';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const scale = ANNUAL_SCALE;
    data.sensors.forEach((p, i) => {
      ctx.fillStyle = scale.colors[stepOf(scale, d.days ? (100 * d.over[i]) / d.days : 0)];
      ctx.fillRect(Math.floor(p.ix * cw), Math.floor((data.ny - 1 - p.iy) * ch), Math.ceil(cw) + 0.5, Math.ceil(ch) + 0.5);
    });
    drawFloorPlan(ctx, canvas.width, canvas.height, dpr, 0.3);
    drawWall(canvas, wall);
  }

  function draw() {
    const data = currentData();
    if (!data || !res) return;
    shown().forEach((m) => drawMap(m, data));
  }

  async function refresh() {
    if (!open) return;
    const my = ++seq;
    showHour(hour); texts();
    let r = null;
    try { r = await load(); } catch (e) { console.warn('Hourly annual map not loaded:', e); }
    if (my !== seq) return;                     // (another hour or case was asked for meanwhile)
    res = r;
    if (!r) maps.forEach((m) => { const ctx = m.canvas.getContext('2d'); ctx.clearRect(0, 0, m.canvas.width, m.canvas.height); });
    view.classList.toggle('annual-nodata', !r);   // no data (e.g. a server started before this tab existed): say so
    draw();
  }

  function setOpen(on) { open = on; view.hidden = !on; if (on) refresh(); }

  // hover: the hour, and the share of days of the grid point under the mouse
  function hover(m, e) {
    const data = currentData(), d = part(m);
    tip = tip || document.querySelector('.map-tip');
    if (!tip || !data || !d) return;
    const b = m.canvas.getBoundingClientRect();
    const ix = Math.floor(((e.clientX - b.left) / b.width) * data.nx), iy = data.ny - 1 - Math.floor(((e.clientY - b.top) / b.height) * data.ny);
    const i = data.sensors.findIndex((p) => p.ix === ix && p.iy === iy);
    const when = m.key === 'all' ? '' : ` in ${SEASON_NAMES[m.key]}`;
    if (i < 0) { tip.textContent = lab(hour); } else {
      const n = d.over[i];
      tip.textContent = `${lab(hour)}${when}: ${Math.round((100 * n) / d.days)}% of days (${n} of ${d.days})${isBlinds() ? ', blinds down' : ''}`;
    }
    tip.style.left = `${e.clientX + 12}px`; tip.style.top = `${e.clientY + 14}px`;
    tip.hidden = false;
  }
  maps.forEach((m) => {
    m.canvas.addEventListener('mousemove', (e) => hover(m, e));
    m.canvas.addEventListener('mouseleave', () => { if (tip) tip.hidden = true; });
  });

  pill.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-mode]');
    if (b && b.dataset.mode !== mode) setMode(b.dataset.mode);
  });
  slider.value = hour;
  slider.addEventListener('input', () => { hour = Number(slider.value); refresh(); });
  new ResizeObserver(() => { if (open) draw(); }).observe(view);
  showHour(hour);
  return { refresh, setOpen };
}
