/**
 * The furniture plan of the office, drawn over the sensor maps.
 *
 * The building is 40 m x 40 m (BEANS model: room_export.csv), all four facades are fully glazed
 * (win_loc.csv: continuous 39 m strips); the glass wall is not drawn on the map but as a frame around the canvas
 * (drawWall: a second canvas behind the map), so that it stays outside the 40 m x 40 m of sensors. The layout is an illustration (the model has no furniture):
 *  - open-plan desks along the four facades, the first row touching the glass; the people sit sideways to the glass
 *    (looking along it, not at it and not away from it), at back-to-back pairs of desks, two rows deep;
 *  - a 2 m wide corridor all around, between the desks and the core;
 *  - in the core: four meeting rooms (glass partitions), lifts and stairs in the middle, a breakout area,
 *    a kitchenette, women's and men's toilets and a print room.
 *
 * The sensor maps cover exactly the 40 m x 40 m footprint, so the plan is drawn over the whole canvas.
 * All the geometry is in metres, x to the east and y to the north, and is built once.
 */

import { drawShadingBadges } from './shading-glyph.js';
import { openShadingProfile } from './shading-profile.js';

const SIZE = 40;                       // m, the footprint is square

const DESK_W = 2.0, DESK_D = 0.8;      // m
const CHAIR_R = 0.22;                  // m

let plan = null;                       // the Path2D objects, built on the first use

function build() {
  const desks = new Path2D(), chairs = new Path2D(), walls = new Path2D(), furn = new Path2D(), marks = new Path2D();
  const rect = (p, x, y, w, h) => p.rect(x, y, w, h);
  const chair = (x, y, r = CHAIR_R) => { chairs.moveTo(x + r, y); chairs.arc(x, y, r, 0, Math.PI * 2); };
  const line = (p, x1, y1, x2, y2) => { p.moveTo(x1, y1); p.lineTo(x2, y2); };

  // ---- desks along the four facades -------------------------------------------------------------------
  // local frame of a facade: u runs along the glass, v runs from the glass into the room
  const sides = {
    south: (u, v) => [u, v],
    north: (u, v) => [u, SIZE - v],
    west: (u, v) => [v, u],
    east: (u, v) => [SIZE - v, u],
  };
  const deskAt = (side, u, v, du, dv) => {                      // a rectangle given in the local frame
    const [x1, y1] = sides[side](u, v), [x2, y2] = sides[side](u + du, v + dv);
    rect(desks, Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
  };
  const chairAt = (side, u, v) => { const [x, y] = sides[side](u, v); chair(x, y); };
  const rows = (sideName, from, to) => {
    // A desk is 0.8 m wide (along the glass) and 2.0 m deep (into the room): its short end touches the glass (first row),
    // and the person sits at its long side, so he or she looks along the glass. Two desks back to back = one pair,
    // with a chair on each outer side.
    const pairW = 2 * DESK_D, pitch = pairW + 2 * 1.0, side = 1.0;      // a roomy pitch: 1 m of space on each side of a pair
    const n = Math.floor((to - from) / pitch);
    const start = from + (to - from - n * pitch) / 2;
    for (let k = 0; k < n; k++) {
      const u = start + k * pitch + side;
      for (const v0 of [0, 4.6]) {                         // two rows, the first one against the glass
        deskAt(sideName, u, v0, DESK_D, DESK_W);
        deskAt(sideName, u + DESK_D, v0, DESK_D, DESK_W);
        chairAt(sideName, u - 0.4, v0 + DESK_W / 2);
        chairAt(sideName, u + pairW + 0.4, v0 + DESK_W / 2);
      }
    }
  };
  rows('south', 1.4, 38.6); rows('north', 1.4, 38.6);
  rows('west', 9.0, 31.0); rows('east', 9.0, 31.0);

  // ---- the core (x and y from 10 to 30 m) ---------------------------------------------------------------
  // a room: walls with an opening (door) on one side
  const room = (x0, y0, x1, y1, side, at) => {
    const d = 0.6;                                              // half of the door width
    const seg = (ax, ay, bx, by, doorHere, c) => {
      if (!doorHere) { line(walls, ax, ay, bx, by); return; }
      if (ax === bx) { line(walls, ax, ay, ax, c - d); line(walls, ax, c + d, bx, by); }
      else { line(walls, ax, ay, c - d, ay); line(walls, c + d, ay, bx, by); }
    };
    seg(x0, y0, x1, y0, side === 's', at);
    seg(x1, y0, x1, y1, side === 'e', at);
    seg(x0, y1, x1, y1, side === 'n', at);
    seg(x0, y0, x0, y1, side === 'w', at);
  };
  room(10, 10, 17.5, 17.5, 'e', 13.75);                         // meeting rooms in the four corners of the core
  room(22.5, 10, 30, 17.5, 'w', 13.75);
  room(10, 22.5, 17.5, 30, 'e', 26.25);
  room(22.5, 22.5, 30, 30, 'w', 26.25);

  // boardroom (south-west): long table, ten chairs
  rect(furn, 11.75, 13.05, 4, 1.4);
  for (let i = 0; i < 4; i++) { chair(12.25 + i, 12.65); chair(12.25 + i, 14.85); }
  chair(11.35, 13.75); chair(16.15, 13.75);
  // meeting room (south-east): round table, six chairs
  furn.moveTo(27.35, 13.75); furn.arc(26.25, 13.75, 1.1, 0, Math.PI * 2);
  for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; chair(26.25 + 1.75 * Math.cos(a), 13.75 + 1.75 * Math.sin(a)); }
  // meeting room (north-west): table for six
  rect(furn, 12.25, 25.65, 3, 1.2);
  for (let i = 0; i < 3; i++) { chair(12.75 + i, 25.25); chair(12.75 + i, 27.25); }
  // meeting room (north-east): small table for four
  rect(furn, 25, 25.65, 2.4, 1.2);
  for (let i = 0; i < 2; i++) { chair(25.6 + i * 1.2, 25.25); chair(25.6 + i * 1.2, 27.25); }

  // lifts (three) and stairs (two flights) in the middle
  for (let i = 0; i < 3; i++) {
    const x = 17.8 + i * 1.5;
    rect(furn, x, 20.9, 1.4, 1.4);
    line(marks, x, 20.9, x + 1.4, 22.3); line(marks, x, 22.3, x + 1.4, 20.9);
  }
  rect(furn, 17.8, 17.8, 2.0, 2.8); rect(furn, 20.2, 17.8, 2.0, 2.8);
  for (let y = 18.1; y < 20.6; y += 0.3) { line(marks, 17.8, y, 19.8, y); line(marks, 20.2, y, 22.2, y); }
  line(marks, 18.8, 18.0, 18.8, 20.4); line(marks, 18.5, 20.1, 18.8, 20.4); line(marks, 19.1, 20.1, 18.8, 20.4);   // up
  line(marks, 21.2, 20.4, 21.2, 18.0); line(marks, 20.9, 18.3, 21.2, 18.0); line(marks, 21.5, 18.3, 21.2, 18.0);   // down

  // toilets (west arm): women's and men's, each with cubicles along one wall and washbasins along the other
  room(10, 20, 17.5, 22.5, 'w', 21.25);
  room(10, 17.5, 17.5, 20, 'w', 18.75);
  const wc = (x, y, yWall) => {                                // a cubicle with its toilet
    rect(furn, x, yWall > y ? y : y, 0.9, 1.5);
    furn.moveTo(x + 0.65, yWall > y ? y + 1.1 : y + 0.4); furn.ellipse(x + 0.45, yWall > y ? y + 1.1 : y + 0.4, 0.2, 0.15, 0, 0, Math.PI * 2);
  };
  for (let i = 0; i < 5; i++) {
    wc(11.4 + i * 0.95, 21.0, 22.5);                           // women's: cubicles on the north wall
    wc(11.4 + i * 0.95, 17.5, 17.5);                           // men's: cubicles on the south wall
  }
  for (let i = 0; i < 3; i++) {                                 // washbasins
    for (const y of [20.25, 19.75]) { furn.moveTo(16.3 + i * 0.4 + 0.15, y); furn.arc(16.3 + i * 0.4, y, 0.15, 0, Math.PI * 2); }
  }

  // print room (east arm): cabinets, two printers and a table
  room(22.5, 17.5, 30, 22.5, 'e', 20);
  rect(furn, 22.8, 17.8, 0.6, 4.4); rect(furn, 25.2, 18.2, 1.0, 1.0); rect(furn, 25.2, 20.8, 1.0, 1.0); rect(furn, 27.2, 19.2, 2.0, 1.0);

  // breakout area (south arm): round tables and stools
  for (const [cx, cy] of [[19.2, 12.4], [21.1, 14.8], [19.2, 16.0]]) {
    furn.moveTo(cx + 0.55, cy); furn.arc(cx, cy, 0.55, 0, Math.PI * 2);
    for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.5; chair(cx + 0.95 * Math.cos(a), cy + 0.95 * Math.sin(a), 0.2); }
  }
  // kitchenette (north arm): counter along the wall and an island with stools
  rect(furn, 18, 29.2, 4, 0.7); rect(furn, 18.9, 26.4, 2.2, 1.0);
  for (let i = 0; i < 3; i++) chair(19.2 + i * 0.8, 25.9, 0.18);

  return { desks, chairs, walls, furn, marks };
}

/** Width in CSS px of the glass wall around a map whose free space is `avail` px wide (small maps get a thinner wall). */
export const wallPx = (avail) => 0;

/**
 * The glass wall: a frame just outside the map, on a second canvas that is put after the map in the same wrapper.
 * It shows the glass between an outer and an inner frame line, a thin line through the glass, a mullion every 2 m
 * and a post in every corner. `framed` = false hides it (while the map is zoomed the edge of the building is out of view).
 * With `badgeData` (Blinds = Yes, Frequency map) the same canvas also carries the frequency of shading deployment of
 * each facade OUTSIDE the wall, in the free margin bm = { x, y } (CSS px) the map reserved around itself.
 */
/** The shading badges can be hovered (they light up) and clicked (the explanation card opens). */
function wireBadges(canvas, wrap) {
  canvas._badgeWired = true;
  const hit = (e) => {
    const wc = canvas._wall, rects = wc && !wc.hidden && wc._badgeRects;
    if (!rects || !rects.length) return null;
    const r = wc.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    return rects.find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) || null;
  };
  const setHover = (side) => {
    if ((canvas._badgeHover || null) === side) return;
    canvas._badgeHover = side;
    wrap.style.cursor = side ? 'pointer' : '';
    wrap.title = side ? 'Click to see at which hours the blinds are down' : '';
    const a = canvas._wallArgs;
    if (a) drawWall(canvas, a.wall, a.framed, a.badgeData, a.bm);
  };
  wrap.addEventListener('mousemove', (e) => { const b = hit(e); setHover(b ? b.side : null); }, true);
  wrap.addEventListener('mouseleave', () => setHover(null));
  wrap.addEventListener('click', (e) => {
    const b = hit(e);
    if (!b) return;
    e.stopPropagation();                                      // not a click on the map
    const a = canvas._wallArgs;
    if (a && a.badgeData) openShadingProfile(b.side, a.badgeData);
  }, true);
}

export function drawWall(canvas, wall, framed = true, badgeData = null, bm = { x: 0, y: 0 }) { if (!badgeData) { if (canvas._wall) canvas._wall.hidden = true; return; } framed = false;
  let wc = canvas._wall;
  if (!framed && !badgeData) { if (wc) wc.hidden = true; return; }
  const wrap = canvas.parentElement;
  if (!wc) { wc = canvas._wall = document.createElement('canvas'); wc.className = 'plan-wall'; }
  if (wc.parentElement !== wrap) wrap.appendChild(wc);
  wc.hidden = false;
  const dpr = window.devicePixelRatio || 1;
  // the size the map REALLY has on the page (the style may differ for a moment, e.g. while a tab becomes visible)
  const mw = canvas.offsetWidth || parseFloat(canvas.style.width), mh = canvas.offsetHeight || parseFloat(canvas.style.height);
  if (!mw || !mh) return;
  // when the map moves or changes size afterwards without a redraw (layout settling), the wall follows it
  canvas._wallArgs = { wall, framed, badgeData, bm };
  if (badgeData && !canvas._badgeWired) wireBadges(canvas, wrap);
  canvas._wallGeom = `${mw}|${mh}|${canvas.offsetLeft}|${canvas.offsetTop}`;
  if (!canvas._wallWatch) {
    canvas._wallWatch = new ResizeObserver(() => {
      const a = canvas._wallArgs;
      if (!a || canvas._wall.hidden) return;
      if (`${canvas.offsetWidth}|${canvas.offsetHeight}|${canvas.offsetLeft}|${canvas.offsetTop}` !== canvas._wallGeom) drawWall(canvas, a.wall, a.framed, a.badgeData, a.bm);
    });
    canvas._wallWatch.observe(canvas); canvas._wallWatch.observe(wrap);
  }
  const bx = badgeData ? bm.x : 0, by = badgeData ? bm.y : 0;
  const W = mw + 2 * wall + 2 * bx, H = mh + 2 * wall + 2 * by;
  wc.style.cssText = `position:absolute;pointer-events:none;left:${canvas.offsetLeft - wall - bx}px;top:${canvas.offsetTop - wall - by}px;width:${W}px;height:${H}px`;
  wc.width = Math.round(W * dpr); wc.height = Math.round(H * dpr);
  const ctx = wc.getContext('2d');
  if (framed) {
    ctx.save();
    ctx.translate(bx * dpr, by * dpr);
    const t = wall * dpr, pw = Math.round((mw + 2 * wall) * dpr), ph = Math.round((mh + 2 * wall) * dpr), ink = '#223043';
    ctx.fillStyle = 'rgb(214, 236, 250)';                                   // the glass
    ctx.fillRect(0, 0, pw, ph);
    ctx.clearRect(t, t, pw - 2 * t, ph - 2 * t);                            // the map shows through
    const line = Math.max(1, dpr);
    if (t >= 4 * dpr * 0.9) {                                               // mullions every 2 m (not on tiny maps)
      ctx.strokeStyle = 'rgba(34,48,67,.75)'; ctx.lineWidth = line * 0.8; ctx.beginPath();
      const px = (pw - 2 * t) / 40 * 2, py = (ph - 2 * t) / 40 * 2;
      for (let x = t + px; x < pw - t - 1; x += px) { ctx.moveTo(x, 0); ctx.lineTo(x, t); ctx.moveTo(x, ph - t); ctx.lineTo(x, ph); }
      for (let y = t + py; y < ph - t - 1; y += py) { ctx.moveTo(0, y); ctx.lineTo(t, y); ctx.moveTo(pw - t, y); ctx.lineTo(pw, y); }
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(34,48,67,.6)'; ctx.lineWidth = line * 0.8;       // the glass itself
    ctx.strokeRect(t / 2, t / 2, pw - t, ph - t);
    ctx.strokeStyle = ink; ctx.lineWidth = line * 1.2;                      // outer and inner frame lines
    ctx.strokeRect(line * 0.6, line * 0.6, pw - line * 1.2, ph - line * 1.2);
    ctx.strokeRect(t, t, pw - 2 * t, ph - 2 * t);
    ctx.fillStyle = ink;                                                    // corner posts
    for (const [x, y] of [[0, 0], [pw - t, 0], [0, ph - t], [pw - t, ph - t]]) ctx.fillRect(x, y, t, t);
    ctx.restore();
  }
  if (badgeData) {
    ctx.save();
    ctx.scale(dpr, dpr);
    drawShadingBadges(ctx, W, H, { bx, by, wall, mw, mh, hover: canvas._badgeHover }, badgeData);
    ctx.restore();
  }
}

/**
 * @param ctx     a 2D context (any transform already set up for the map)
 * @param w,h     the size of the map in canvas pixels, before any zoom
 * @param px      the size of one screen pixel in these units (dpr / zoom), to keep the lines thin
 * @param strength 1 = the furniture lines of the Intensity / Frequency maps; less (e.g. .3) = fainter (the hourly maps)
 */
export function drawFloorPlan(ctx, w, h, px = 1, strength = 1) { return;
  plan = plan || build();
  const u = (px * SIZE) / w;                                    // one screen pixel in metres
  ctx.save();
  ctx.transform(w / SIZE, 0, 0, -h / SIZE, 0, h);               // metres, y up (north at the top)

  // furniture: thin lines only (no fill). A pale line under a dark one, so they show on dark and on light cells alike
  const lines = [plan.desks, plan.furn, plan.chairs];
  ctx.lineJoin = 'round';
  ctx.lineWidth = 2 * u;
  ctx.strokeStyle = `rgba(255,255,255,${(.12 * strength).toFixed(3)})`;
  for (const p of lines) ctx.stroke(p);
  ctx.lineWidth = u;
  ctx.strokeStyle = `rgba(34,48,67,${(.3 * strength).toFixed(3)})`;
  for (const p of lines) ctx.stroke(p);
  ctx.lineWidth = 1.8 * u;
  ctx.strokeStyle = `rgba(255,255,255,${(.06 * strength).toFixed(3)})`;
  ctx.stroke(plan.marks);
  ctx.lineWidth = u;
  ctx.strokeStyle = `rgba(34,48,67,${(.18 * strength).toFixed(3)})`;
  ctx.stroke(plan.marks);

  // glass partitions of the meeting rooms and the toilets
  ctx.lineWidth = 1.6 * u;
  ctx.strokeStyle = `rgba(34,48,67,${(.18 * strength).toFixed(3)})`;
  ctx.stroke(plan.walls);

  ctx.restore();
}
