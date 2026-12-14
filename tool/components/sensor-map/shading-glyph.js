/**
 * shading-glyph.js — what the Frequency map adds when Blinds = Yes.
 *
 *  - drawZoneLines: straight lines between the four perimeter zones of the 40 m x 40 m plan, each from a corner of the
 *    outer square to the matching corner of the inner (middle) zone, and the outline of the middle zone;
 *  - facadeShading: the frequency of shading deployment of each facade = the highest value of the sensors in the
 *    perimeter zone behind it (hours the blinds are down, `shade` of /api/sensor-map) / occupied hours (4380) x 100;
 *  - drawShadingBadges: that number on each facade, with a small hand-drawn circle: a wedge from 12 o'clock clockwise
 *    for the percentage, a radius line to it and an open arrow head on the circle (same drawing as the Shading Use
 *    Frequency dial of the Puddle Dock dashboard, ported from SVG to canvas).
 *
 * All drawing is in canvas pixels of the map before zoom; `px` = the size of one screen pixel in them (dpr / zoom).
 */

const SIZE = 40;                                              // m, the plan is square
const INK = '#223043';
// colour of a value (same greens / ambers / reds as the KPI numbers): green below 10 %, amber 10 - 11 %, red above 11 %
const GREEN = '#3f9a52', AMBER = '#e08f1f', RED = '#c8372d';
export const shadingColor = (pct) => { const v = Math.round(pct * 10) / 10; return v < 10 ? GREEN : v <= 11 ? AMBER : RED; };   // the rounded value, as shown
const hexA = (hex, a) => `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${a})`;

// The perimeter zones are 10 m deep around the 20 m x 20 m middle zone; the lines between them run from every corner of the
// outer square to the corner of the middle zone [x1, y1, x2, y2] (m), and the middle zone has its outline.
const ZONES = [
  [0, 0, 10, 10], [40, 0, 30, 10], [0, 40, 10, 30], [40, 40, 30, 30],            // outer corner -> inner corner
  [10, 10, 30, 10], [30, 10, 30, 30], [30, 30, 10, 30], [10, 30, 10, 10],        // the middle zone
];

/** Per facade { S, E, N, W }: { pct, hours, x, y } = frequency of shading deployment (% of occupied hours), the hours of the
 *  highest sensor of the perimeter zone behind it and where that sensor is; null when the data have none. */
export function facadeDetails(data) {
  const occ = data.occupied?.hours;
  if (!occ || !data.sensors.length || data.sensors[0].shade === undefined) return null;
  const zone = (p) => { if (p.fac !== undefined) return p.fac;                                       // which perimeter zone: the diagonals from the corners divide them
    const dx = p.x - 20, dy = p.y - 20;
    if (Math.abs(dx) <= 10 && Math.abs(dy) <= 10) return null;   // the middle zone has no facade
    return Math.abs(dy) > Math.abs(dx) ? (dy < 0 ? 'S' : 'N') : (dx < 0 ? 'W' : 'E');
  };
  const top = { S: null, E: null, N: null, W: null };
  for (const p of data.sensors) { const z = zone(p); if (z && (!top[z] || p.shade > top[z].shade)) top[z] = p; }   // the highest sensor of the zone
  const out = {};
  for (const k of Object.keys(top)) { const p = top[k]; out[k] = p ? { pct: (p.shade / occ) * 100, hours: Math.round(p.shade), x: p.x, y: p.y, ix: p.ix, iy: p.iy } : { pct: 0, hours: 0, x: 0, y: 0 }; }
  return out;
}

/** Frequency of shading deployment (% of occupied hours) per facade: { S, E, N, W }, or null when the data have none. */
export function facadeShading(data) {
  const d = facadeDetails(data);
  return d && Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v.pct]));
}

/** Straight lines that separate the perimeter zones from each other and from the middle zone. */
export function drawZoneLines(ctx, w, h, px = 1, data = null) { const ZONES_ = (data && data.zones) || ZONES;
  ctx.save();
  ctx.beginPath();
  for (const [x1, y1, x2, y2] of ZONES_) { ctx.moveTo((x1 / SIZE) * w, h - (y1 / SIZE) * h); ctx.lineTo((x2 / SIZE) * w, h - (y2 / SIZE) * h); }
  ctx.lineWidth = 3 * px; ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.stroke();      // a light halo, so the line shows on dark colours
  ctx.lineWidth = 1.4 * px; ctx.strokeStyle = INK; ctx.stroke();
  ctx.restore();
}

// ---- the hand-drawn circle ------------------------------------------------------------------------------
function mulberry32(seed) {
  let s = seed >>> 0;
  return () => {
    s |= 0; s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// a wobbly line drawn in several overlapping strokes that overshoot their ends ("loose pen")
function sketchLine(ctx, x1, y1, x2, y2, seed, { stroke = INK, width = 1, amt = 1, passes = 2, overshoot = 1.2 } = {}) {
  const rng = mulberry32(seed);
  const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len, nx = -uy, ny = ux;
  ctx.strokeStyle = stroke; ctx.lineCap = 'round';
  for (let i = 0; i < passes; i++) {
    const sx = x1 - ux * overshoot * rng(), sy = y1 - uy * overshoot * rng();
    const ex = x2 + ux * overshoot * rng(), ey = y2 + uy * overshoot * rng();
    const mk = (t) => { const off = (rng() - 0.5) * amt * 2; return [sx + (ex - sx) * t + nx * off, sy + (ey - sy) * t + ny * off]; };
    const p1 = mk(0.32), p2 = mk(0.68);
    ctx.globalAlpha = 1 - i * 0.35; ctx.lineWidth = width * (1 - i * 0.15);
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.bezierCurveTo(p1[0], p1[1], p2[0], p2[1], ex, ey); ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function sketchOutline(ctx, pts, seedBase, opts) {
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    sketchLine(ctx, a[0], a[1], b[0], b[1], seedBase + i * 97, opts);
  }
}

const SEGMENTS = 48;                                          // points around the whole circle

/** The circle with the percentage drawn in it, centre (cx, cy), radius r (canvas pixels). */
function drawDial(ctx, cx, cy, r, pct, seed, color = INK) {
  const pt = (i) => { const a = (i / SEGMENTS) * 2 * Math.PI - Math.PI / 2; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; };   // i = 0 at 12 o'clock, clockwise
  const k = r / 16;                                           // the reference dial is 16 units of radius
  const pen = { amt: 1.3 * k, passes: 2, overshoot: 1.6 * k, width: Math.max(0.9, 1.1 * k) };
  const circle = Array.from({ length: SEGMENTS }, (_, i) => pt(i));
  ctx.beginPath(); circle.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath();
  ctx.fillStyle = '#ffffff'; ctx.fill();
  sketchOutline(ctx, circle, seed + 1, { ...pen, stroke: color });

  const v = Math.max(0, Math.min(100, pct));
  if (v <= 0) return;
  const steps = Math.max(1, Math.round((v / 100) * SEGMENTS));
  const wedge = [[cx, cy]]; for (let i = 0; i <= steps; i++) wedge.push(pt(i));
  ctx.beginPath(); wedge.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath();
  ctx.fillStyle = hexA(color, 0.85); ctx.fill();
  sketchOutline(ctx, wedge, seed + 3, { ...pen, stroke: color });

  const ang = (v / 100) * 2 * Math.PI - Math.PI / 2;          // the radius line to the value, and an open arrow head on the circle
  const mx = cx + r * Math.cos(ang), my = cy + r * Math.sin(ang);
  sketchLine(ctx, cx, cy, mx, my, seed + 2, { ...pen, width: Math.max(1, 1.2 * k), stroke: INK });
  const tx = -Math.sin(ang), ty = Math.cos(ang), nx = Math.cos(ang), ny = Math.sin(ang), hl = 4 * k, hw = 2.6 * k;
  const bx = mx - tx * hl, by = my - ty * hl;
  ctx.strokeStyle = INK; ctx.lineWidth = Math.max(1, 1.2 * k); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(bx + nx * hw, by + ny * hw); ctx.lineTo(mx + tx * hl, my + ty * hl); ctx.lineTo(bx - nx * hw, by - ny * hw); ctx.stroke();
}

/**
 * A badge on each facade, OUTSIDE the glass wall: the dial and the percentage. North and south: dial and number side by
 * side above / below the map; west and east: the number under the dial, left / right of the map.
 * Drawn in CSS px on the wall canvas (W x H), around the map rectangle g = { bx, by, wall, mw, mh }.
 */
export function drawShadingBadges(ctx, W, H, g, data) {
  const f = facadeShading(data);
  if (!f) return;
  const k = g.bx ? Math.min(g.bx / 50, g.by / 30) : 1;                              // the badges shrink with the margin they have (Comparison: 38 px)
  const pad = 3 * k, gap = 4 * k, font = 14 * k;
  const r = Math.max(9 * k, Math.min(12.5 * k, (g.by - 2) / 2 - pad, (g.bx - 2) / 2 - pad));   // the dial: as large as the room allows (the number sets the width)
  ctx.save();
  ctx.font = `700 ${font}px sans-serif`; ctx.textBaseline = 'middle';
  const cx = W / 2, cy = H / 2;
  let seed = 11;
  const rects = [];                                           // where the badges are (CSS px on this canvas): they can be hovered and clicked
  ctx.canvas._badgeRects = rects;
  // Plain numbers (no box, no dial): coloured by value, underlined when the pointer is over them; each one can be clicked.
  const label = (x, y, text, col, side) => {
    const tw = ctx.measureText(text).width, hot = g.hover === side;
    ctx.fillStyle = hot ? '#315775' : col; ctx.textAlign = 'center';
    ctx.fillText(text, x, y);
    if (hot) { ctx.fillRect(x - tw / 2, y + font * 0.55, tw, Math.max(1, 1.5 * k)); }
    rects.push({ side, x: x - tw / 2 - 4, y: y - font * 0.7, w: tw + 8, h: font * 1.4 });
  };
  for (const side of ['N', 'S', 'W', 'E']) {
    const text = `${f[side].toFixed(1)}%`;
    const col = shadingColor(f[side]);
    if (side === 'N') label(cx, g.by / 2, text, col, side);
    else if (side === 'S') label(cx, H - g.by / 2, text, col, side);
    else if (side === 'W') label(g.bx / 2, cy, text, col, side);
    else label(W - g.bx / 2, cy, text, col, side);
  }
  ctx.restore();
}
