/**
 * shading-profile.js — the card that opens when a frequency-of-shading-deployment number (Frequency map, Blinds = Yes)
 * is clicked: for every hour of the day from 6:00 to 21:00, the share of the 365 days on which the blinds of that
 * facade are down at that hour.
 *
 *   import { openShadingProfile } from './shading-profile.js';
 *   openShadingProfile('N', data);      // 'N' | 'E' | 'S' | 'W', data = /api/sensor-map response of a Blinds = Yes case
 *
 * The facade's number is the sensor of the perimeter zone behind it with the most blinds-down hours (facadeDetails),
 * so the graph uses that same sensor. The blinds are down in an hour when the temperature WITHOUT blinds (the original
 * case, without "_B") is above the limit: the same rule as backend/tools/build_blinds.py. The hour of a value is the
 * hour it ends (value r of the year = hour (r + 1) % 24), as everywhere in the tool.
 */
import { facadeDetails, shadingColor } from './shading-glyph.js';
import { fetchSensorSeries } from '../api/api.js';

const NAMES = { N: 'North', E: 'East', S: 'South', W: 'West' };
const FIRST = 6, LAST = 21;                                     // the hours on the x axis
const cache = new Map();                                        // case|ix|iy -> temps of the year
let overlay = null;

function ensure() {
  if (overlay) return overlay;
  overlay = document.createElement('div');
  overlay.className = 'sd-overlay';
  overlay.hidden = true;
  overlay.addEventListener('click', (e) => { if (e.target === overlay || e.target.closest('.sd-close')) overlay.hidden = true; });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && overlay && !overlay.hidden) overlay.hidden = true; });
  document.body.appendChild(overlay);
  return overlay;
}

async function yearOf(baseCase, ix, iy) {
  const key = `${baseCase}|${ix}|${iy}`;
  if (!cache.has(key)) {
    const res = await (globalThis.TC && globalThis.TC.series ? globalThis.TC.series(baseCase, ix, iy) : fetchSensorSeries({ case: baseCase, ix, iy }));
    if (!res || res.status !== 'ok') return null;
    cache.set(key, res.temps);
  }
  return cache.get(key);
}

/** For every hour of the day from FIRST:00 to LAST:00 (bar h = h:00 to h+1:00, value h of the day, as in the daily
 *  chart of the heatmap): { hour, days, pct } = days of the year with the blinds down in that hour. */
function profile(temps, limit) {
  const days = Math.floor(temps.length / 24);
  const out = [];
  for (let h = FIRST; h < LAST; h++) {
    let n = 0;
    for (let d = 0; d < days; d++) if (temps[d * 24 + h] > limit) n += 1;
    out.push({ hour: h, days: n, pct: (100 * n) / days });
  }
  return { days, rows: out };
}

const DOWN = '#c8372d', FREE = '#7fb06a';                       // blinds down / blinds up

function chart(rows, totalDays, work) {
  const W = 640, H = 300, ml = 48, mr = 12, mt = 22, mb = 44;
  const pw = W - ml - mr, ph = H - mt - mb, bw = pw / rows.length;
  const y = (v) => mt + ph - (v / 100) * ph;
  const xAt = (h) => ml + (h - FIRST) * bw;                     // the x of the boundary h:00
  const grid = [0, 25, 50, 75, 100].map((v) =>
    `<line x1="${ml}" x2="${W - mr}" y1="${y(v)}" y2="${y(v)}" stroke="#dde3ea" stroke-width="1"/>` +
    `<text x="${ml - 8}" y="${y(v) + 4}" text-anchor="end" font-size="12" fill="#6b7a8d">${v}%</text>`).join('');
  const band = `<rect x="${xAt(work[0])}" y="${mt}" width="${xAt(work[1]) - xAt(work[0])}" height="${ph}" fill="#f6f1e6"/>` +
    `<text x="${(xAt(work[0]) + xAt(work[1])) / 2}" y="${mt - 7}" text-anchor="middle" font-size="12" fill="#223043" font-weight="700">Occupied hours (${work[0]}:00 to ${work[1]}:00)</text>` +
    work.map((h) => `<line x1="${xAt(h)}" x2="${xAt(h)}" y1="${mt}" y2="${mt + ph}" stroke="#223043" stroke-width="1.2" stroke-dasharray="6 4"/>`).join('');
  const bars = rows.map((r, i) => {
    const hd = (r.pct / 100) * ph, x = ml + i * bw + bw * 0.15, w = bw * 0.7;
    const t = `${r.hour}:00 to ${r.hour + 1}:00: blinds down on ${r.days} of ${totalDays} days (${r.pct.toFixed(1)} %), blinds up on ${totalDays - r.days} days`;
    return `<g><title>${t}</title>` +
      `<rect x="${x}" y="${mt}" width="${w}" height="${ph - hd}" fill="${FREE}"/>` +
      `<rect x="${x}" y="${mt + ph - hd}" width="${w}" height="${hd}" fill="${DOWN}"/>` +
      (r.days > 0                                                 // the share of the red column, on its top
        ? `<text x="${x + w / 2}" y="${mt + ph - hd - 4}" text-anchor="middle" font-size="11" font-weight="700" fill="#223043">${Math.round(r.pct) || '&lt;1'}%</text>`
        : '') + '</g>';
  }).join('');
  const ticks = [];
  for (let h = FIRST; h <= LAST; h++) {
    const occ = h === work[0] || h === work[1];
    ticks.push(`<text x="${xAt(h)}" y="${H - mb + 18}" text-anchor="middle" font-size="12" fill="${occ ? '#223043' : '#4a5a6e'}" font-weight="${occ ? 700 : 400}">${h}</text>`);
  }
  return `<svg class="sd-profile" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Share of the days with the blinds down, per hour of the day">
    ${band}${grid}${bars}${ticks.join('')}
    <line x1="${ml}" x2="${W - mr}" y1="${mt + ph}" y2="${mt + ph}" stroke="#8a97a6" stroke-width="1"/>
    <text x="${ml + pw / 2}" y="${H - 6}" text-anchor="middle" font-size="12" fill="#4a5a6e">Hour of the day</text>
    <text transform="translate(12 ${mt + ph / 2}) rotate(-90)" text-anchor="middle" font-size="12" fill="#4a5a6e">Share of the ${totalDays} days</text>
  </svg>
  <div class="sd-legend"><span><i class="sd-dot" style="background:${DOWN}"></i>Blinds down</span><span><i class="sd-dot" style="background:${FREE}"></i>Blinds up</span></div>`;
}

export async function openShadingProfile(side, data) {
  const det = facadeDetails(data)?.[side];
  if (!det || det.ix === undefined) return;
  const limit = data.blinds_limit ?? data.threshold ?? 26;
  const baseCase = String(data.case || '').replace(/_B$/, '');
  const occ = data.occupied || { start: 9, end: 20 };
  const work = [occ.start - 1, occ.end];                         // the occupied stamps 9..20 are the hours 8:00 to 20:00
  const col = shadingColor(det.pct);
  const o = ensure();
  const head = `<button type="button" class="sd-close" aria-label="Close">×</button>
    <div class="sd-kicker">${NAMES[side]} façade</div>
    <h3 class="sd-title">Frequency of shading deployment: <span style="color:${col}">${det.pct.toFixed(1)}%</span></h3>
    <hr class="sd-rule">`;
  o.innerHTML = `<div class="sd-card sd-profile-card" role="dialog" aria-modal="true" aria-label="Frequency of shading deployment, ${NAMES[side]} façade">${head}<p class="sd-note">Loading…</p></div>`;
  o.hidden = false;
  const temps = baseCase ? await yearOf(baseCase, det.ix, det.iy) : null;
  if (o.hidden) return;                                          // closed while loading
  if (!temps) {
    o.querySelector('.sd-card').innerHTML = `${head}<p class="sd-note">The hourly data of this façade are not available.</p>`;
    return;
  }
  const { days, rows } = profile(temps, limit);
  o.querySelector('.sd-card').innerHTML = `${head}${chart(rows, days, work)}`;
}
