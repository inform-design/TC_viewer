/**
 * sun-marker.js — the sun at the hourly intensity maps: a small sun on the ring around the map (outside its glass wall), in the
 * direction the sun has at that day and hour (plan: north up, east right), and a short arrow
 * towards the floor. Positions come from the weather file (assets/sun-london.json, made by backend/tools/build_sun.py).
 *
 *   import { loadSun, sunAt, drawSun } from './sun-marker.js';
 *   loadSun().then(redraw);
 *   drawSun(ctx, cssWidth, cssHeight, dpr, mapRect, sunAt(day, hour));
 */
let table = null, loading = null;

export function loadSun() {
  if (!loading) loading = fetch('./tool/assets/sun-london.json').then((r) => r.json()).then((t) => { table = t; return t; }).catch(() => null);
  return loading;
}

/** The weather file gives the sun at its time stamps (row 0 = 01:00 on 1 January), so the sun at hh:00 is the row of that stamp. */
const STAMP_SHIFT = -1;

/** { alt, az } (degrees; azimuth clockwise from north) for a day of the year (0 = 1 January) and an hour 0..23, or null. */
export function sunAt(day, hour) {
  if (!table) return null;
  const r = Math.max(0, Math.min(table.alt.length - 1, day * 24 + hour + STAMP_SHIFT));
  return { alt: table.alt[r], az: table.az[r] };
}

const INK = '#223043';

/** Size of the sun for a free area whose shorter side is `s` CSS px (1 = full size). */
export const sunK = (s) => Math.max(.7, Math.min(1, s / 260));
/** How far the sun (with its rays) reaches beyond the circle, and the gap between the map and the circle. */
export const sunReach = (k) => 8.5 * k * 1.75 + 2;
export const RING_GAP = 3;
/** The sun's canvas reaches this far (CSS px) past the box of the map on every side. */
export const SUN_EXT = 11, SUN_EXT_X = 3;

function sunGlyph(ctx, x, y, r, up) {
  ctx.save();
  ctx.translate(x, y);
  ctx.lineCap = 'round';
  ctx.strokeStyle = up ? '#c98a00' : '#8a94a0';
  ctx.lineWidth = Math.max(1.2, r * .22);
  for (let i = 0; i < 8; i++) {                               // the rays
    const a = (i * Math.PI) / 4;
    ctx.beginPath(); ctx.moveTo(Math.cos(a) * r * 1.3, Math.sin(a) * r * 1.3); ctx.lineTo(Math.cos(a) * r * 1.75, Math.sin(a) * r * 1.75); ctx.stroke();
  }
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = up ? '#ffd23f' : '#e3e7ec'; ctx.fill();
  ctx.lineWidth = Math.max(1, r * .16); ctx.strokeStyle = INK; ctx.stroke();
  ctx.restore();
}

/**
 * Draw a circle around a map, with the sun on it. `ctx` belongs to a canvas of `w` x `h` CSS pixels laid over the map's box;
 * `rect` = {x, y, w, h} is the map with its glass wall. The circle is centred on the map and passes outside its corners; the
 * sun sits on the circle in the direction it has (north up, east right) and a short arrow shows where the light goes.
 */
export function drawSun(ctx, w, h, dpr, rect, sun, k = 1) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  if (!sun || !rect) return;
  const r = 8.5 * k, font = Math.max(7.5, 10 * k);
  const cx = rect.x + rect.w / 2, cy = rect.y + rect.h / 2;
  const R = Math.hypot(rect.w, rect.h) / 2 + RING_GAP * k;
  const up = sun.alt > 0;
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2);                                  // the circle
  ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(34,48,67,.5)';                              // always a thin dashed line
  ctx.setLineDash([4, 4]); ctx.stroke(); ctx.setLineDash([]);
  ctx.textBaseline = 'middle'; ctx.textAlign = 'center';                                 // north is up
  ctx.font = `700 ${font + 1}px "Century Gothic", sans-serif`;
  const nw = ctx.measureText('N').width + 6;
  ctx.fillStyle = '#fff'; ctx.fillRect(cx - nw / 2, cy - R - font * .7, nw, font * 1.4);
  ctx.fillStyle = 'rgba(34,48,67,.8)'; ctx.fillText('N', cx, cy - R + 1);
  if (!up) {                                                   // the sun is below the horizon
    ctx.font = `600 ${font + 1.5}px "Century Gothic", sans-serif`;
    ctx.fillStyle = '#6b7a8d';
    ctx.fillText('Sun below the horizon', cx, cy + R - 12 * k);
    return;
  }
  const az = (sun.az * Math.PI) / 180, dx = Math.sin(az), dy = -Math.cos(az);          // screen direction (north = up)
  const sx = cx + dx * R, sy = cy + dy * R;
  const hx = rect.w / 2, hy = rect.h / 2;                                               // how far the light can go before the map
  const tx = Math.abs(dx) > 1e-6 ? (Math.abs(sx - cx) - hx) / Math.abs(dx) : -Infinity;
  const ty = Math.abs(dy) > 1e-6 ? (Math.abs(sy - cy) - hy) / Math.abs(dy) : -Infinity;
  const free = Math.max(tx, ty);                                                        // distance from the sun to the map's edge
  const from = r * 1.9, len = Math.max(6, Math.min(28 * k, free - from - 3));
  const bx = sx - dx * from, by = sy - dy * from, ex = sx - dx * (from + len), ey = sy - dy * (from + len);
  ctx.strokeStyle = 'rgba(201,138,0,.95)'; ctx.lineWidth = 1.8; ctx.setLineDash([4, 3]);   // the arrow towards the plan
  ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(ex, ey); ctx.stroke(); ctx.setLineDash([]);
  const ang = Math.atan2(ey - by, ex - bx);
  ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(ex - Math.cos(ang - .5) * 7, ey - Math.sin(ang - .5) * 7); ctx.lineTo(ex - Math.cos(ang + .5) * 7, ey - Math.sin(ang + .5) * 7); ctx.closePath();
  ctx.fillStyle = 'rgba(201,138,0,.95)'; ctx.fill();
  sunGlyph(ctx, sx, sy, r, true);
}
