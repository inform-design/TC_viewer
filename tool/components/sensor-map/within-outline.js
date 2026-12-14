/**
 * within-outline.js — a thick dashed line round the sensor spots whose value is within a limit (Frequency map: the spots
 * with up to the allowed share of hours above the temperature limit). Used by the Frequency maps and by the help pop-up.
 *
 *   import { outlineWithin } from './within-outline.js';
 *   outlineWithin(ctx, data, 'pct', 3, cw, ch, { width: 4, dash: [14, 8], halo: 7 });   // ctx units = cell units * cw, ch
 *
 * The line follows the edges of the sensor grid (joined into runs, so the dashes run on). Where the spots reach the border
 * of the map the line runs along the border too (a little inside it), so the whole area is enclosed.
 */
const COLOR = '#4d5663';

export function outlineWithin(ctx, data, key, within, cw, ch, { width = 4, dash = [14, 8], halo = width * 1.8, color = COLOR } = {}) {
  const ok = new Set(data.sensors.filter((p) => p[key] <= within).map((p) => p.iy * data.nx + p.ix));
  if (!ok.size) return;
  const has = (x, y) => x >= 0 && y >= 0 && x < data.nx && y < data.ny && ok.has(y * data.nx + x);
  const segs = [];                                               // [x1, y1, x2, y2]
  const W = data.nx * cw, H = data.ny * ch, inset = halo / 2;
  const fx = (x) => Math.min(W - inset, Math.max(inset, x)), fy = (y) => Math.min(H - inset, Math.max(inset, y));   // the border line is drawn just inside the map
  for (let iy = 0; iy < data.ny; iy++) {                         // horizontal edges (iy up = north at the top)
    for (const [dy, edgeY] of [[1, (data.ny - iy - 1) * ch], [-1, (data.ny - iy) * ch]]) {
      let run = null;
      for (let ix = 0; ix <= data.nx; ix++) {
        const on = ix < data.nx && has(ix, iy) && !has(ix, iy + dy);
        if (on && run === null) run = ix; else if (!on && run !== null) { segs.push([run * cw, fy(edgeY), ix * cw, fy(edgeY)]); run = null; }
      }
    }
  }
  for (let ix = 0; ix < data.nx; ix++) {                         // vertical edges
    for (const [dx, edgeX] of [[1, (ix + 1) * cw], [-1, ix * cw]]) {
      let run = null;
      for (let iy = 0; iy <= data.ny; iy++) {
        const on = iy < data.ny && has(ix, iy) && !has(ix + dx, iy);
        if (on && run === null) run = iy; else if (!on && run !== null) { segs.push([fx(edgeX), (data.ny - iy) * ch, fx(edgeX), (data.ny - run) * ch]); run = null; }
      }
    }
  }
  ctx.save();
  ctx.lineCap = 'butt';
  const stroke = (w, c, d) => { ctx.lineWidth = w; ctx.strokeStyle = c; ctx.setLineDash(d); ctx.beginPath(); segs.forEach(([a, b, x, y]) => { ctx.moveTo(a, b); ctx.lineTo(x, y); }); ctx.stroke(); };
  stroke(halo, 'rgba(255,255,255,.85)', []);
  stroke(width, color, dash);
  ctx.restore();
}
