/**
 * hourly-maps.js — hourly intensity maps of one day each (default: Spring/Autumn, Summer, Winter).
 *
 *   import { initHourlyMaps } from './components/sensor-map/hourly-maps.js';
 *   const hourly = initHourlyMaps({ fetchDay, getCase });
 *   hourly.refresh();        // the case or the limit has changed: draw again (fetches the days of the new case)
 *
 * Markup (index.html, inside #heatmap): the title row `.heat-title` holds the two tabs ("Hourly Intensity Maps" |
 * "Operative Temperature Heatmap"; click the open tab again to collapse the panel to its title row) and `.hourly-view`.
 * The second tab shows three maps side by side, one sensor map each, coloured like the Intensity map (colour of a
 * sensor = its operative temperature in that hour), with light blue for temperatures below 20 °C.
 *  - every map has its own hour slider (dashed lines at 8 and 20 mark the occupied hours);
 *  - while the mouse is over a map, it plays through the hours (the slider follows); it stays on the last hour when the mouse leaves;
 *  - the day of a map is the one from the weather file (spring / autumn 19 May, summer 17 July, winter 18 January);
 *    click the title of a map to choose another date.
 * Data: /api/sensor-day (one day, 24 hours, one value per sensor in the order of /api/sensor-map).
 */

import { SCALES, LIMIT, stepOf, currentData, buildLegend } from './sensor-map.js';
import { drawFloorPlan, drawWall, wallPx } from './floor-plan.js';
import { loadSun, sunAt, drawSun, sunK, sunReach, RING_GAP, SUN_EXT, SUN_EXT_X } from './sun-marker.js';
import { initAnnualMaps } from './hourly-annual.js';

export const SEASONS = [
  { key: 'spring', label: 'Spring / Autumn', day: 138 },      // default day of the year, 0 = 1 January (19 May)
  { key: 'summer', label: 'Summer', day: 197 },               // 17 July
  { key: 'winter', label: 'Winter', day: 17 },                // 18 January
];
const START_HOUR = 12;
const BELOW_COLOR = '#b9d8ee';                                // light blue: below 20 °C (the Intensity scale shows that as "no colour")
const YEAR = 2001;                                            // any year without 29 February (the weather file has 365 days)

/** Day of the year (0 = 1 January) -> 'YYYY-MM-DD' for the date input, and the text '17 July'. */
const dayToIso = (day) => new Date(Date.UTC(YEAR, 0, 1 + day)).toISOString().slice(0, 10);
const dayToText = (day) => new Date(Date.UTC(YEAR, 0, 1 + day)).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });
function isoToDay(iso) {                                      // month and day count, the year of the input is ignored
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  return m ? Math.round((Date.UTC(YEAR, Number(m[2]) - 1, Number(m[3])) - Date.UTC(YEAR, 0, 1)) / 86400000) : null;
}

/** The Intensity scale with light blue as the first colour (below 20 °C). */
export const hourlyScale = () => ({ ...SCALES.max, colors: [BELOW_COLOR, ...SCALES.max.colors.slice(1)] });

let pictureFn = null;
/** The real map of one day and hour (the case on screen) as a picture, for the help card: { url, aspect } or null. */
export const hourlyPicture = (day, hour) => (pictureFn ? pictureFn(day, hour) : Promise.resolve(null));

export function initHourlyMaps({ fetchDay, getCase, fetchHourYear }) {
  const panel = document.getElementById('heatmap');
  const tabs = panel.querySelector('.heat-title');
  const view = panel.querySelector('.hourly-view:not(.annual-view)');
  const annual = initAnnualMaps({ fetchHourYear, getCase });   // the third tab, "Hourly annual maps" (hourly-annual.js); null without its markup
  const hint = panel.querySelector('.panel-title .title-hint');
  const heatHint = hint ? hint.textContent : '';
  const cache = new Map();                      // `${case}|${day}` → { temps }
  let open = false;                             // the hourly maps tab is open
  let mode = 'heatmap';                         // the open tab: 'heatmap' | 'hourly' | 'annual'
  let collapsed = false;                        // the whole panel is closed (only the title row with the tabs is left)
  let tip = null;
  const PLAY_MS = 400;                          // time per hour while the mouse is over a map

  const lab = (h) => `${String(h).padStart(2, '0')}:00`;
  /** The hour text sits beside the knob (it follows it); the scale numbers (0, 8, 20, 23) next to the knob step aside. */
  function showHour(col, h) {
    col.hourText.textContent = String(h).padStart(2, '0');     // hh only (the tooltip on the map has hh:00)
    const slide = col.hourText.parentElement;
    slide.style.setProperty('--p', h / 23);
    if (!slide._ends) {                                       // the numbers at both ends of the scale
      const track = slide.querySelector('.hourly-track');
      slide._ends = [[0, '0'], [24, '23']].map(([v, t]) => {
        const m = document.createElement('span'); m.className = 'hourly-mark hourly-end'; m.style.setProperty('--h', v === 24 ? 23 : 0);
        m.innerHTML = `<i>${t}</i>`; m.dataset.h = v === 24 ? 23 : 0; track.appendChild(m); return m;
      });
    }
    slide.querySelectorAll('.hourly-mark').forEach((m) => {
      const mh = m.dataset.h !== undefined ? +m.dataset.h : +getComputedStyle(m).getPropertyValue('--h');
      m.classList.toggle('near-knob', Math.abs(mh - h) <= 2);
    });
  }
  const cols = SEASONS.map((s) => {
    const el = view.querySelector(`.hourly-col[data-season="${s.key}"]`);
    return {
      el, day: s.day, hour: START_HOUR, data: null,           // data = the day's hourly values
      canvas: el.querySelector('canvas'), wrap: el.querySelector('.hourly-canvas'),
      slider: el.querySelector('.hourly-slider'), hourText: el.querySelector('.hourly-hour'),
      head: el.querySelector('.hourly-head'), dateText: el.querySelector('.hh-date'), picker: el.querySelector('.hourly-date'),
    };
  });

  function setTab(tab) {                         // tab: 'heatmap' | 'hourly' | 'annual' (true / false = hourly / heatmap)
    mode = tab === true ? 'hourly' : tab === false ? 'heatmap' : (annual || tab !== 'annual' ? tab : 'heatmap');
    open = mode === 'hourly'; collapsed = false;
    panel.classList.remove('heat-collapsed');
    panel.classList.toggle('hourly-mode', open);
    panel.classList.toggle('annual-mode', mode === 'annual');
    tabs.querySelectorAll('.heat-tab').forEach((b) => {
      const active = b.dataset.tab === mode;
      b.classList.toggle('active', active);
      b.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    view.hidden = !open;
    if (annual) annual.setOpen(mode === 'annual');
    if (hint) hint.textContent = mode === 'heatmap' ? heatHint : '';
    if (open) refresh();                        // (the heatmap redraws itself when it is shown again)
  }

  async function dayData(c, day) {
    const key = `${c}|${day}${c.endsWith('_B') ? `|${LIMIT.temp}` : ''}`;      // (the blinds data depend on the limit)
    if (!cache.has(key)) {
      const res = await fetchDay({ case: c, day });
      if (res.status !== 'ok') return null;
      cache.set(key, res);
    }
    return cache.get(key);
  }

  pictureFn = async (day, hour, W = 520) => {
    const c = getCase(), data = currentData();
    if (!c || !data) return null;
    const d = await dayData(c, day).catch(() => null);
    if (!d || d.count !== data.sensors.length || !d.temps[hour]) return null;
    const H = Math.round((W * data.ny) / data.nx), cw = W / data.nx, ch = H / data.ny, scale = hourlyScale();
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#f1f3f6'; ctx.fillRect(0, 0, W, H);
    data.sensors.forEach((p, k) => {
      ctx.fillStyle = scale.colors[stepOf(scale, d.temps[hour][k])];
      ctx.fillRect(Math.floor(p.ix * cw), Math.floor((data.ny - 1 - p.iy) * ch), Math.ceil(cw) + 0.5, Math.ceil(ch) + 0.5);
    });
    drawFloorPlan(ctx, W, H, 2, 0.3);
    return { url: cv.toDataURL('image/png'), aspect: data.nx / data.ny, az: sunAt(day, hour)?.az ?? null };
  };

  /** The sun outside the map: on a canvas over the whole box of the map (the map is centred in it). */
  function drawSkySun(col, wall) {
    const { canvas, wrap } = col;
    let sc = col.sunCanvas;
    if (!sc) { sc = col.sunCanvas = document.createElement('canvas'); sc.className = 'hourly-sun'; wrap.appendChild(sc); }
    const EX = SUN_EXT_X, EY = SUN_EXT, W = wrap.clientWidth + 2 * EX, H = wrap.clientHeight + 2 * EY, dpr = window.devicePixelRatio || 1;   // the sun's canvas reaches a little past the box
    sc.style.cssText = `position:absolute;left:${-EX}px;top:${-EY}px;width:${W}px;height:${H}px;pointer-events:none;z-index:4`;
    sc.width = Math.round(W * dpr); sc.height = Math.round(H * dpr);
    const rect = { x: canvas.offsetLeft - wall + EX, y: canvas.offsetTop - wall + EY, w: canvas.offsetWidth + 2 * wall, h: canvas.offsetHeight + 2 * wall };
    drawSun(sc.getContext('2d'), W, H, dpr, rect, sunAt(col.day, col.hour), sunK(Math.min(W, H)));
  }

  function drawCol(col, data) {
    const { canvas, wrap } = col, day = col.data;
    const wall = wallPx(Math.min(wrap.clientWidth, wrap.clientHeight));   // the glass wall around the map
    const S = Math.min(wrap.clientWidth + 2 * SUN_EXT_X, wrap.clientHeight + 2 * SUN_EXT), k = sunK(S);
    if (!S || !day) return;
    const aspect = data.nx / data.ny;
    // the map sits inside a circle (the sun is on it): the circle's diameter is the map's diagonal, and the sun fits in the box
    const diag = 0.94 * 2 * (S / 2 - sunReach(k) - RING_GAP * k);
    const h0 = diag / Math.sqrt(1 + aspect * aspect);
    const hh = Math.max(20, h0 - 2 * wall), w = hh * aspect;
    const dpr = window.devicePixelRatio || 1;
    canvas.style.width = `${w}px`; canvas.style.height = `${hh}px`;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(hh * dpr);
    const ctx = canvas.getContext('2d');
    const cw = canvas.width / data.nx, ch = canvas.height / data.ny;
    ctx.fillStyle = '#f1f3f6';                                // under the cells without a sensor
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const t = day.temps[col.hour], scale = hourlyScale();
    data.sensors.forEach((p, k) => {
      ctx.fillStyle = scale.colors[stepOf(scale, t[k])];
      ctx.fillRect(Math.floor(p.ix * cw), Math.floor((data.ny - 1 - p.iy) * ch), Math.ceil(cw) + 0.5, Math.ceil(ch) + 0.5);
    });
    drawFloorPlan(ctx, canvas.width, canvas.height, dpr, 0.3);
    drawWall(canvas, wall);
    drawSkySun(col, wall);
  }

  function paint() {                                          // the three maps, each for its own day and hour
    const data = currentData();
    const legend = view.querySelector('.map-legend');
    if (legend) buildLegend(legend, { max: hourlyScale() });  // (light blue first; follows the limit)
    cols.forEach((col) => {
      showHour(col, col.hour);
      col.dateText.textContent = dayToText(col.day);
      col.picker.value = dayToIso(col.day);
      if (data && col.data && col.data.count === data.sensors.length) drawCol(col, data);
    });
  }

  async function load(col) {                                  // the day of one map
    const c = getCase();
    if (!c) return;
    try { col.data = await dayData(c, col.day); } catch (e) { console.warn('Hourly map not loaded:', e); col.data = null; }
  }

  // Blinds = Yes: the temperatures are held at the limit, so the hourly maps say nothing; they are greyed out (like the idle heatmap)
  const setOff = (on) => panel.classList.toggle('hourly-off', on);

  async function refresh() {
    setOff((getCase() || '').endsWith('_B'));
    if (annual) annual.refresh();               // (draws only while its tab is open)
    if (!open) { cols.forEach((col) => { col.data = null; }); return; }
    const c = getCase();
    await Promise.all([...cols.map(load), loadSun()]);
    if (c !== getCase()) return;                              // (another case arrived meanwhile)
    paint();
  }

  function hover(col, e) {
    if (!col.data) return;
    tip = tip || document.querySelector('.map-tip');
    if (!tip) return;
    tip.textContent = lab(col.hour);                         // just the time
    tip.style.left = `${e.clientX + 12}px`; tip.style.top = `${e.clientY + 14}px`;
    tip.hidden = false;
  }

  cols.forEach((col) => {
    const setHour = (h) => {                                 // only this map changes its hour
      col.hour = h;
      col.slider.value = h;
      showHour(col, h);
      const data = currentData();
      if (data) drawCol(col, data);
    };
    let timer = null, last = null;                           // play through the hours while the mouse is over the map
    const stop = () => { clearInterval(timer); timer = null; };
    col.canvas.addEventListener('mouseenter', () => {
      stop();
      timer = setInterval(() => { setHour((col.hour + 1) % 24); if (last) hover(col, last); }, PLAY_MS);
    });
    col.canvas.addEventListener('mousemove', (e) => { last = e; hover(col, e); });
    col.canvas.addEventListener('mouseleave', () => { stop(); last = null; if (tip) tip.hidden = true; });
    col.slider.value = col.hour;
    col.slider.addEventListener('input', () => setHour(Number(col.slider.value)));
    col.head.addEventListener('click', () => {               // the title opens the date picker
      col.picker.value = dayToIso(col.day);
      if (col.picker.showPicker) { try { col.picker.showPicker(); return; } catch (e) { /* fall through */ } }
      col.picker.focus(); col.picker.click();
    });
    col.picker.addEventListener('change', async () => {
      const day = isoToDay(col.picker.value);
      if (day === null || day === col.day) return;
      col.day = day;
      await load(col);
      paint();
    });
  });

  tabs.addEventListener('click', (e) => {
    const b = e.target.closest('.heat-tab');
    if (!b) return;
    const want = b.dataset.tab;
    if (want === mode && !collapsed) {                        // the open tab again: close the panel
      collapsed = true;
      panel.classList.add('heat-collapsed');
      tabs.querySelectorAll('.heat-tab').forEach((x) => { x.classList.remove('active'); x.setAttribute('aria-selected', 'false'); });
      return;
    }
    setTab(want);
  });
  new ResizeObserver(() => { if (open) paint(); }).observe(view);
  paint();
  return { refresh, open: () => setTab('hourly'), openAnnual: () => setTab('annual'), showHeatmap: () => setTab('heatmap') };
}
