// TinyCrafter — 2D drawings (SVG strings) generated from a compute() result.
import { ftIn, CONST } from './engine.js';

const C = {
  ink: '#1f2a33', wall: '#1f2a33', dim: '#6b7a86', fill: '#f7f4ee', room: '#fffdf8',
  fixture: '#8a96a0', wood: '#c9a36a', roof: '#4a5560', glass: '#9fd0e8', accent: '#d9732b',
  green: '#2f8f5b', blue: '#2b6cb0', red: '#c0392b', porch: '#efe6d6', ground: '#9a8f7a',
};
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

class Svg {
  constructor(w, h) { this.w = w; this.h = h; this.parts = []; }
  add(s) { this.parts.push(s); return this; }
  rect(x, y, w, h, a = {}) { return this.add(`<rect x="${x}" y="${y}" width="${Math.max(0, w)}" height="${Math.max(0, h)}" ${attrs(a)}/>`); }
  line(x1, y1, x2, y2, a = {}) { return this.add(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" ${attrs(a)}/>`); }
  poly(pts, a = {}) { return this.add(`<polygon points="${pts.map(p => p.join(',')).join(' ')}" ${attrs(a)}/>`); }
  path(d, a = {}) { return this.add(`<path d="${d}" ${attrs(a)}/>`); }
  circle(cx, cy, r, a = {}) { return this.add(`<circle cx="${cx}" cy="${cy}" r="${r}" ${attrs(a)}/>`); }
  text(x, y, t, a = {}) { return this.add(`<text x="${x}" y="${y}" ${attrs({ 'font-size': 11, fill: C.ink, 'font-family': 'Inter, system-ui, sans-serif', ...a })}>${esc(t)}</text>`); }
  toString() { return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${this.w} ${this.h}" width="100%" style="max-width:${this.w}px">${this.parts.join('')}</svg>`; }
}
function attrs(a) { return Object.entries(a).map(([k, v]) => `${k}="${v}"`).join(' '); }

function dimH(s, x1, x2, y, label, up = false) {
  s.line(x1, y, x2, y, { stroke: C.dim, 'stroke-width': 0.8 });
  s.line(x1, y - 4, x1, y + 4, { stroke: C.dim }); s.line(x2, y - 4, x2, y + 4, { stroke: C.dim });
  s.text((x1 + x2) / 2, y + (up ? -4 : 12), label, { 'text-anchor': 'middle', fill: C.dim, 'font-size': 10 });
}
function dimV(s, x, y1, y2, label) {
  s.line(x, y1, x, y2, { stroke: C.dim, 'stroke-width': 0.8 });
  s.line(x - 4, y1, x + 4, y1, { stroke: C.dim }); s.line(x - 4, y2, x + 4, y2, { stroke: C.dim });
  s.text(x + 6, (y1 + y2) / 2 + 3, label, { fill: C.dim, 'font-size': 10 });
}

const ROOM_LABEL = { living: 'Living', kitchen: 'Kitchen', bath: 'Bath', bedroom: 'Bedroom', gooseneck: 'Bedroom (gooseneck)', laundry: 'Laundry', closet: 'Closet', pantry: 'Pantry' };

// ---------------------------------------------------------------------------
// Floor plan. x along length (rear on the left), L wall at bottom, R wall at top.
export function floorPlan(r, { electrical = false, maxW = 980 } = {}) {
  const g = r.g;
  const porchStairs = g.porch > 0 && g.frontSlider;
  const stairZ0 = 0.75, stairWidth = Math.min(3.25, g.W - 1.5), stairZ1 = stairZ0 + stairWidth;
  const stairTread = 0.85, stairCount = porchStairs ? Math.ceil((g.floorZ - 0.05) / 0.62) : 0;
  const planLength = g.L + stairCount * stairTread;
  const s0 = Math.min(28, (maxW - 120) / planLength);
  const pad = 60, padTop = electrical ? 96 : 78, sc = s0;
  const w = pad * 2 + planLength * sc, h = padTop + pad + g.W * sc + 10;
  const s = new Svg(w, h);
  const X = x => pad + x * sc, Y = y => padTop + (g.W - y) * sc;
  s.rect(0, 0, w, h, { fill: '#fff' });
  if (g.porch) {
    s.rect(X(g.Li), Y(g.W), g.porch * sc, g.W * sc, { fill: C.porch, stroke: C.dim, 'stroke-dasharray': '5 4' });
    s.text(X(g.Li + g.porch / 2), Y(g.W / 2), 'Porch', { 'text-anchor': 'middle', fill: C.dim });
    if (porchStairs) {
      for (const z of [0.18, g.W - 0.18]) s.line(X(g.Li), Y(z), X(g.L), Y(z), { stroke: C.wood, 'stroke-width': 2 });
      s.line(X(g.L), Y(0.18), X(g.L), Y(stairZ0 - 0.12), { stroke: C.wood, 'stroke-width': 2 });
      s.line(X(g.L), Y(stairZ1 + 0.12), X(g.L), Y(g.W - 0.18), { stroke: C.wood, 'stroke-width': 2 });
      for (let i = 0; i <= stairCount; i++) {
        const x = g.L + i * stairTread;
        s.line(X(x), Y(stairZ0), X(x), Y(stairZ1), { stroke: C.wood, 'stroke-width': 1 });
      }
      s.text(X(g.L + stairCount * stairTread / 2), Y((stairZ0 + stairZ1) / 2), 'Steps', { 'text-anchor': 'middle', fill: C.wood, 'font-size': 9 });
    }
  }
  s.rect(X(0), Y(g.W), g.Li * sc, g.W * sc, { fill: C.room });
  // rooms + fixtures
  g.segments.forEach(seg => seg.rooms.forEach(room => drawRoom(s, g, seg, room, X, Y, sc)));
  // partitions
  g.segments.forEach((seg, i) => {
    if (i === 0) return;
    const prev = g.segments[i - 1];
    const walled = ['bath', 'bedroom', 'gooseneck'].some(t => seg.rooms.some(rm => rm.type === t) || prev.rooms.some(rm => rm.type === t));
    if (walled && !(seg.type === 'gooseneck' && prev.type !== 'bath')) {
      s.line(X(seg.x0), Y(0), X(seg.x0), Y(g.W), { stroke: C.wall, 'stroke-width': 4 });
      // pocket door gap near L wall
      s.rect(X(seg.x0) - 3, Y(2.9), 6, 2.4 * sc, { fill: C.room });
      s.line(X(seg.x0), Y(0.5), X(seg.x0), Y(2.9), { stroke: C.accent, 'stroke-width': 1.5, 'stroke-dasharray': '3 2' });
    }
  });
  g.segments.forEach(seg => { if (seg.rooms.length > 1) seg.rooms.slice(1).forEach(rm => s.line(X(seg.x0), Y(rm.y0), X(seg.x1 - 2.6), Y(rm.y0), { stroke: C.wall, 'stroke-width': 3 })); });
  // lofts
  g.lofts.forEach(l => {
    s.rect(X(l.x0), Y(g.W), l.len * sc, g.W * sc, { fill: 'none', stroke: C.blue, 'stroke-dasharray': '8 5', 'stroke-width': 1.2 });
    s.text(X(l.x0 + l.len / 2), Y(0) - 6, `${l.name} above`, { 'text-anchor': 'middle', fill: C.blue, 'font-size': 10 });
    const edge = l.end === 'rear' ? l.x1 : l.x0;
    if (g.stairs && l === g.lofts[0]) { // storage stairs
      const dir = l.end === 'rear' ? 1 : -1, n = 7, tread = 0.83;
      for (let i = 1; i <= n; i++) s.rect(X(edge + dir * i * tread) - (dir < 0 ? tread * sc : 0), Y(2.2), tread * sc, 2.2 * sc, { fill: '#efe2c9', stroke: C.wood });
      s.text(X(edge + dir * (n + 1) * tread / 2), Y(1.1) + 3, 'stairs ↑', { 'text-anchor': 'middle', 'font-size': 9, fill: C.wood });
    } else {
      s.line(X(edge) + 4 * (l.end === 'rear' ? 1 : -1), Y(g.W * 0.35), X(edge) + 4 * (l.end === 'rear' ? 1 : -1), Y(g.W * 0.65), { stroke: C.wood, 'stroke-width': 4 });
      s.text(X(edge) + 10 * (l.end === 'rear' ? 1 : -1), Y(g.W / 2), 'ladder', { 'font-size': 9, fill: C.wood, 'text-anchor': l.end === 'rear' ? 'start' : 'end' });
    }
  });
  // exterior walls
  s.rect(X(0), Y(g.W), g.Li * sc, g.W * sc, { fill: 'none', stroke: C.wall, 'stroke-width': 6 });
  // openings
  g.openings.forEach(o => drawOpeningPlan(s, g, o, X, Y, sc));
  if (electrical) drawElectricalPlan(s, r, X, Y, sc);
  // dims
  dimH(s, X(0), X(g.L), Y(0) + 32, `${ftIn(g.L)} overall${g.porch ? ` (${ftIn(g.Li)} interior + ${ftIn(g.porch)} porch)` : ''}`);
  g.segments.forEach(seg => dimH(s, X(seg.x0), X(seg.x1), Y(g.W) - 22, ftIn(seg.len), true));
  dimV(s, X(g.L) + 16, Y(g.W), Y(0), ftIn(g.W));
  s.text(X(0), h - 8, 'REAR', { fill: C.dim, 'font-size': 9 });
  s.text(X(g.L), h - 8, g.trailer ? 'FRONT / HITCH' : 'FRONT', { fill: C.dim, 'font-size': 9, 'text-anchor': 'end' });
  s.text(pad, 18, electrical ? 'ELECTRICAL PLAN' : 'FLOOR PLAN', { 'font-weight': 700, 'font-size': 13 });
  s.text(pad, 34, `${Math.round(g.floorArea)} sf main floor${g.loftArea ? ` + ${Math.round(g.loftArea)} sf loft` : ''} · scale ≈ 1/${Math.round(96 / sc * 4) / 4}" = 1'`, { fill: C.dim, 'font-size': 10 });
  return s.toString();
}

function drawRoom(s, g, seg, room, X, Y, sc) {
  const x0 = seg.x0, x1 = seg.x1, y0 = room.y0, y1 = room.y1, rw = x1 - x0, rh = y1 - y0;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const fx = { fill: '#fff', stroke: C.fixture, 'stroke-width': 1 };
  if (room.type === 'gooseneck') s.rect(X(x0), Y(y1), rw * sc, rh * sc, { fill: '#f1ece2' });
  switch (room.type) {
    case 'bath': {
      const sh = Math.min(2.67, rw - 0.3, rh / 2);
      s.rect(X(x0 + 0.15), Y(y1 - 0.15), sh * sc, sh * sc, fx);
      s.line(X(x0 + 0.15), Y(y1 - 0.15), X(x0 + 0.15 + sh), Y(y1 - 0.15 - sh), { stroke: C.fixture });
      s.line(X(x0 + 0.15 + sh), Y(y1 - 0.15), X(x0 + 0.15), Y(y1 - 0.15 - sh), { stroke: C.fixture });
      const tx = Math.min(x1 - 1.2, x0 + sh + 1.3);
      s.add(`<ellipse cx="${X(tx)}" cy="${Y(y1 - 1.1)}" rx="${0.7 * sc}" ry="${0.9 * sc}" fill="#fff" stroke="${C.fixture}"/>`);
      s.rect(X(tx - 0.8), Y(y1 - 0.1), 1.6 * sc, 0.6 * sc, fx);
      if (rh > 5) s.rect(X(x0 + 0.15), Y(y0 + 2.2), 1.7 * sc, 1.5 * sc, fx);
      break;
    }
    case 'kitchen': {
      const d = 2;
      s.rect(X(x0), Y(y1), (rw - 2.3) * sc, d * sc, { fill: '#ead8b8', stroke: C.fixture });
      s.rect(X(x0 + 0.6), Y(y1 - 0.3), 1.6 * sc, 1.3 * sc, fx); // sink
      [0, 1].forEach(i => s.circle(X(x0 + Math.min(rw - 3.4, 3.4) + i * 0.9), Y(y1 - 1), 0.32 * sc, { fill: 'none', stroke: C.ink }));
      s.rect(X(x1 - 2.2), Y(y1), 2.1 * sc, 2.2 * sc, { fill: '#e6eef3', stroke: C.fixture });
      s.text(X(x1 - 1.15), Y(y1 - 1.25), 'REF', { 'text-anchor': 'middle', 'font-size': 8, fill: C.dim });
      const stairsHere = g.stairs && g.stairs.x1 > x0 && g.stairs.x0 < x1;
      if (rh >= 9 && !stairsHere) s.rect(X(x0), Y(y0 + 2), Math.min(4, rw - 1) * sc, 2 * sc, { fill: '#ead8b8', stroke: C.fixture });
      break;
    }
    case 'living': {
      const frontDoor = seg.index === g.segments.length - 1 && g.openings.some(o => o.wall === 'front' && o.sill < 4);
      const sw = Math.min(6, rw - (frontDoor ? 2 : 1));
      const cx = frontDoor ? x0 + 0.5 + sw / 2 : (x0 + x1) / 2;
      if (sw > 3) {
        s.rect(X(cx - sw / 2), Y(y1 - 1.0), sw * sc, 2.6 * sc, { fill: '#e9e2d6', stroke: C.fixture, rx: 4 });
        s.rect(X(cx - 1.2), Y(y1 - 4.2), 2.4 * sc, 1.2 * sc, fx);
      }
      break;
    }
    case 'bedroom': case 'gooseneck': {
      const bw = room.bed === 'king' && rh >= 8 ? 6.33 : rh >= 7.5 ? 5 : 4.5, bl = Math.min(6.67, rw - 0.4);
      s.rect(X(x1 - bl - 0.2), Y(cy + bw / 2), bl * sc, bw * sc, { fill: '#eef2f6', stroke: C.fixture, rx: 3 });
      s.rect(X(x1 - 1.6), Y(cy + bw / 2 - 0.3), 1.2 * sc, (bw - 0.6) * sc, fx);
      if (room.type === 'gooseneck') s.text(X(cx), Y(y0 + 0.6), `raised +${ftIn(g.gooseneck.raise)}`, { 'text-anchor': 'middle', 'font-size': 9, fill: C.dim });
      break;
    }
    case 'laundry': s.rect(X(x0 + 0.3), Y(y1 - 0.3), 2.2 * sc, 2.2 * sc, fx); s.text(X(x0 + 1.4), Y(y1 - 1.4) + 3, 'W/D', { 'text-anchor': 'middle', 'font-size': 8, fill: C.dim }); break;
    case 'pantry': [0.4, 1.4].forEach(o => s.line(X(x0 + 0.3), Y(y1 - o), X(x1 - 0.3), Y(y1 - o), { stroke: C.fixture, 'stroke-width': 3 })); break;
    case 'closet': s.line(X(x0 + 0.3), Y(y1 - 1), X(x1 - 0.3), Y(y1 - 1), { stroke: C.fixture, 'stroke-dasharray': '2 3', 'stroke-width': 2 }); break;
  }
  const lbl = room.label || ROOM_LABEL[room.type] || room.type;
  const ly = Y(cy - Math.min(1.6, rh * 0.18));
  s.text(X(cx), ly + 2, lbl, { 'text-anchor': 'middle', 'font-weight': 600, 'font-size': 11 });
  s.text(X(cx), ly + 15, `${ftIn(rw)} × ${ftIn(rh)}`, { 'text-anchor': 'middle', fill: C.dim, 'font-size': 9 });
}

function drawOpeningPlan(s, g, o, X, Y, sc) {
  const isDoor = o.kind === 'door';
  const col = o.loft || o.dormer ? C.blue : C.ink;
  if (o.wall === 'L' || o.wall === 'R') {
    const y = o.wall === 'L' ? 0 : g.W;
    const xa = X(o.x - o.w / 2), xb = X(o.x + o.w / 2);
    if (o.loft || o.dormer) { s.line(xa, Y(y), xb, Y(y), { stroke: C.blue, 'stroke-width': 3, 'stroke-dasharray': '3 2' }); return; }
    s.line(xa, Y(y), xb, Y(y), { stroke: '#fff', 'stroke-width': 7 });
    if (isDoor) {
      const dir = o.wall === 'L' ? -1 : 1;
      s.line(xa, Y(y), xa, Y(y) + dir * o.w * sc, { stroke: C.ink, 'stroke-width': 1.5 });
      s.path(`M ${xa} ${Y(y) + dir * o.w * sc} A ${o.w * sc} ${o.w * sc} 0 0 ${dir < 0 ? 1 : 0} ${xb} ${Y(y)}`, { fill: 'none', stroke: C.dim, 'stroke-dasharray': '3 2' });
    } else {
      s.line(xa, Y(y) - 2, xb, Y(y) - 2, { stroke: col }); s.line(xa, Y(y) + 2, xb, Y(y) + 2, { stroke: col });
    }
  } else {
    const x = o.wall === 'rear' ? 0 : g.Li;
    const ya = Y(o.x - o.w / 2), yb = Y(o.x + o.w / 2);
    if (o.loft) { s.line(X(x), ya, X(x), yb, { stroke: C.blue, 'stroke-width': 3, 'stroke-dasharray': '3 2' }); return; }
    s.line(X(x), ya, X(x), yb, { stroke: '#fff', 'stroke-width': 7 });
    if (isDoor) {
      if (o.style === 'sliding') {
        s.line(X(x) - 2, ya, X(x) - 2, yb, { stroke: C.glass, 'stroke-width': 2 });
        s.line(X(x) + 2, ya, X(x) + 2, yb, { stroke: C.glass, 'stroke-width': 2 });
        s.line(X(x) - 2, Y(o.x), X(x) + 2, Y(o.x), { stroke: C.ink, 'stroke-width': 1 });
        return;
      }
      const dir = o.wall === 'rear' ? 1 : -1;
      s.line(X(x), ya, X(x) + dir * o.w * sc, ya, { stroke: C.ink, 'stroke-width': 1.5 });
      s.path(`M ${X(x) + dir * o.w * sc} ${ya} A ${o.w * sc} ${o.w * sc} 0 0 ${dir > 0 ? 1 : 0} ${X(x)} ${yb}`, { fill: 'none', stroke: C.dim, 'stroke-dasharray': '3 2' });
    } else { s.line(X(x) - 2, ya, X(x) - 2, yb, { stroke: col }); s.line(X(x) + 2, ya, X(x) + 2, yb, { stroke: col }); }
  }
}

function drawElectricalPlan(s, r, X, Y, sc) {
  const g = r.g;
  const rec = (x, y, side, gf) => {
    const py = side === 'L' ? Y(0) - 9 : Y(g.W) + 9;
    s.circle(X(x), py, 5, { fill: '#fff', stroke: gf ? C.red : C.blue, 'stroke-width': 1.5 });
    s.line(X(x) - 2, py - 2, X(x) - 2, py + 2, { stroke: gf ? C.red : C.blue }); s.line(X(x) + 2, py - 2, X(x) + 2, py + 2, { stroke: gf ? C.red : C.blue });
    if (gf) s.text(X(x) + 7, py + 3, 'GFCI', { 'font-size': 7, fill: C.red });
  };
  g.segments.forEach(seg => {
    const wet = seg.rooms.some(rm => ['kitchen', 'bath', 'laundry'].includes(rm.type));
    const n = Math.max(1, Math.round(seg.len / 7));
    for (let i = 0; i < n; i++) { const x = seg.x0 + (i + 0.5) * seg.len / n; rec(x, 0, 'R', wet); if (!seg.rooms.some(rm => rm.type === 'kitchen')) rec(x + 0.4, 0, 'L', wet && seg.type === 'bath'); }
    // light
    const cx = (seg.x0 + seg.x1) / 2, cy = g.W * 0.62;
    s.circle(X(cx), Y(cy), 7, { fill: '#fff8d6', stroke: C.accent, 'stroke-width': 1.5 });
    s.line(X(cx) - 5, Y(cy) - 5, X(cx) + 5, Y(cy) + 5, { stroke: C.accent }); s.line(X(cx) + 5, Y(cy) - 5, X(cx) - 5, Y(cy) + 5, { stroke: C.accent });
    s.text(X(seg.x0) + 8, Y(0.9), 'S', { fill: C.green, 'font-weight': 700, 'font-size': 10 });
  });
  // smoke/CO
  s.text(X(g.Li * 0.5), Y(g.W * 0.85), 'SD/CO', { fill: C.red, 'font-size': 9, 'font-weight': 700, 'text-anchor': 'middle' });
  // panel
  const px = r.design.options.power === 'shore' ? g.Li - 1.5 : 1.2;
  s.rect(X(px) - 10, Y(0) - 26, 20, 12, { fill: C.ink });
  s.text(X(px), Y(0) - 31, 'PANEL', { 'font-size': 8, 'text-anchor': 'middle', 'font-weight': 700 });
  if (r.design.options.power !== 'shore') { s.rect(X(px) + 14, Y(0) - 26, 26, 12, { fill: C.green }); s.text(X(px) + 27, Y(0) - 31, 'INV/BATT', { 'font-size': 8, 'text-anchor': 'middle', fill: C.green }); }
  if (r.design.options.power !== 'solar') s.text(X(g.Li) + 6, Y(1.5), '⚡ shore inlet', { 'font-size': 9, fill: C.accent });
  // legend
  const legY = Y(g.W) - 46;
  s.text(X(0), legY, '○ receptacle   ○ GFCI (red)   ⊗ light   S switch   SD/CO smoke/CO alarm', { 'font-size': 9, fill: C.dim });
}

// ---------------------------------------------------------------------------
export function loftPlan(r) {
  const g = r.g;
  if (!g.lofts.length) return '';
  const sc = Math.min(28, 860 / g.L), pad = 50;
  const s = new Svg(pad * 2 + g.L * sc, pad * 2 + g.W * sc);
  const X = x => pad + x * sc, Y = y => pad + (g.W - y) * sc;
  s.rect(X(0), Y(g.W), g.Li * sc, g.W * sc, { fill: '#fbfbfb', stroke: C.dim, 'stroke-dasharray': '4 4' });
  g.lofts.forEach(l => {
    s.rect(X(l.x0), Y(g.W), l.len * sc, g.W * sc, { fill: C.room, stroke: C.wall, 'stroke-width': 3 });
    const edge = l.end === 'rear' ? l.x1 : l.x0;
    s.line(X(edge), Y(0), X(edge), Y(g.W), { stroke: C.wood, 'stroke-width': 4, 'stroke-dasharray': '10 3' });
    const bl = Math.min(6.67, l.len - 0.5), bw = g.W >= 9 ? 5 : 4.5;
    const bx = X(l.end === 'rear' ? l.x0 + 0.3 : l.x1 - 0.3 - bl);
    if (l.bunks) [0.4, 2.4].forEach(k => s.rect(bx, Y(g.W - k), 6.5 * sc, 3.2 * sc, { fill: '#eef2f6', stroke: C.fixture, rx: 3 })), [0.4, 2.4].forEach(k => s.rect(X(l.end === 'rear' ? l.x0 + 7.3 : l.x1 - 7.3 - 6.5), Y(g.W - k), 6.5 * sc, 3.2 * sc, { fill: '#eef2f6', stroke: C.fixture, rx: 3 }));
    else s.rect(bx, Y(g.W / 2 + bw / 2), bl * sc, bw * sc, { fill: '#eef2f6', stroke: C.fixture, rx: 3 });
    s.text(X(l.x0 + l.len / 2), Y(g.W / 2) + 4, `${l.name} — ${ftIn(l.len)} × ${ftIn(g.W)}`, { 'text-anchor': 'middle', 'font-weight': 600 });
    s.text(X(l.x0 + l.len / 2), Y(g.W / 2) + 18, `${ftIn(g.loftHeadroom)} headroom at peak`, { 'text-anchor': 'middle', fill: C.dim, 'font-size': 10 });
  });
  s.text(pad, 20, 'LOFT PLAN', { 'font-weight': 700, 'font-size': 13 });
  s.text(pad, 36, 'Dashed brown line = guard rail (36" min, openings < 4")', { fill: C.dim, 'font-size': 10 });
  return s.toString();
}

// ---------------------------------------------------------------------------
// Elevations
function heightsFor(g) {
  const z0 = g.floorZ;
  const plateL = z0 + g.H;
  const plateR = g.roof === 'shed' ? z0 + g.H + g.rise : z0 + g.H;
  const ridge = z0 + g.H + g.rise + CONST.roofAssembly;
  return { z0, plateL, plateR, ridge };
}

function drawBase(s, g, X, Z, xmin, xmax, axleCount) {
  s.line(X(xmin - 3), Z(0), X(xmax + 6), Z(0), { stroke: C.ground, 'stroke-width': 2 });
  if (g.trailer) {
    const deckTop = g.base, frame = 0.5;
    s.rect(X(0), Z(deckTop), g.L * (X(1) - X(0)), frame * (Z(0) - Z(1)), { fill: '#3b4249' });
    const mid = g.gooseneck ? (g.L - g.model.gooseneck) * 0.55 : g.L * 0.55;
    for (let i = 0; i < axleCount; i++) {
      const cx = mid + (i - (axleCount - 1) / 2) * 3;
      drawTrailerWheel(s, X(cx), Z(1.1), 1.1 * (X(1) - X(0)));
    }
    if (g.gooseneck) {
      const gx = g.L - g.model.gooseneck;
      s.rect(X(gx), Z(deckTop + g.gooseneck.raise), g.model.gooseneck * (X(1) - X(0)), g.gooseneck.raise * (Z(0) - Z(1)), { fill: '#3b4249', opacity: 0.8 });
      s.line(X(g.L - 2), Z(deckTop), X(g.L - 2), Z(2.5), { stroke: '#3b4249', 'stroke-width': 4 });
    } else {
      s.poly([[X(g.L), Z(deckTop)], [X(g.L + 4.5), Z(deckTop - 0.3)], [X(g.L), Z(deckTop - frame)]], { fill: '#3b4249' });
      s.line(X(g.L + 3), Z(deckTop - 0.3), X(g.L + 3), Z(0.3), { stroke: '#555', 'stroke-width': 2 });
    }
  } else {
    const n = Math.ceil(g.L / 6) + 1;
    for (let i = 0; i < n; i++) { const x = Math.min(g.L - 0.3, i * g.L / (n - 1)); s.rect(X(x) - 5, Z(g.base), 10, g.base * (Z(0) - Z(1)), { fill: '#b9b2a4' }); }
    s.rect(X(0), Z(g.base + 0.85), g.L * (X(1) - X(0)), 0.85 * (Z(0) - Z(1)), { fill: '#8d7a5e' });
  }
}
function drawTrailerWheel(s, cx, cy, radius) {
  s.circle(cx, cy, radius, { fill: '#1b1b1b', stroke: '#111', 'stroke-width': 1 });
  s.circle(cx, cy, radius * 0.66, { fill: '#8f9aa3', stroke: '#454d53', 'stroke-width': 0.8 });
  s.circle(cx, cy, radius * 0.19, { fill: '#6e777c', stroke: '#333', 'stroke-width': 0.6 });
  for (let lug = 0; lug < 5; lug++) {
    const angle = -Math.PI / 2 + lug * 2 * Math.PI / 5;
    s.circle(cx + Math.cos(angle) * radius * 0.43, cy + Math.sin(angle) * radius * 0.43,
      Math.max(0.55, radius * 0.065), { fill: '#fbfbfb', stroke: '#454d53', 'stroke-width': 0.5 });
  }
}
export function sideElevation(r, wall = 'L') {
  const g = r.g, hz = heightsFor(g);
  const total = g.totalHeight;
  const sc = Math.min(30, 900 / (g.L + 8), 360 / total);
  const pad = 50, w = pad * 2 + (g.L + 8) * sc, h = pad * 2 + (total + 1) * sc;
  const s = new Svg(w, h);
  const X = x => pad + (x + 1.5) * sc, Z = z => h - pad - z * sc;
  s.rect(0, 0, w, h, { fill: '#fff' });
  drawBase(s, g, X, Z, -1.5, g.L, r.weight.axles);
  const plate = wall === 'L' ? hz.plateL : hz.plateR;
  // wall
  if (g.roof !== 'aframe') s.rect(X(0), Z(plate), g.Li * sc, (plate - hz.z0) * sc, { fill: sidingFill(r), stroke: C.ink, 'stroke-width': 1.5 });
  else s.rect(X(0), Z(plate), g.Li * sc, (plate - hz.z0) * sc, { fill: '#d8cbb3', stroke: C.ink });
  // roof band
  const e = g.eave;
  const eaveZ = plate + CONST.roofAssembly * 0.5 - (g.roof === 'shed' && wall === 'R' ? 0 : e * g.pitch / 12);
  const topZ = g.roof === 'shed' ? (wall === 'L' ? hz.ridge : hz.plateR + CONST.roofAssembly) : hz.ridge;
  s.poly([[X(g.roofStart), Z(eaveZ)], [X(g.roofEnd), Z(eaveZ)], [X(g.roofEnd), Z(topZ)], [X(g.roofStart), Z(topZ)]], { fill: C.roof, stroke: C.ink });
  for (let x = g.roofStart + 1; x < g.roofEnd; x += 1.5) s.line(X(x), Z(eaveZ), X(x), Z(topZ), { stroke: '#5c6873', 'stroke-width': 0.7 });
  // porch posts
  if (g.porch) {
    if (g.roof !== 'aframe') s.rect(X(g.L - 0.3), Z(eaveZ), 0.35 * sc, (eaveZ - hz.z0) * sc, { fill: C.wood });
    s.line(X(g.Li), Z(hz.z0 + 3), X(g.L), Z(hz.z0 + 3), { stroke: C.wood, 'stroke-width': 2 });
    if (g.frontSlider) {
      s.line(X(g.Li), Z(hz.z0 + 1.4), X(g.L), Z(hz.z0 + 1.4), { stroke: C.wood, 'stroke-width': 1.5 });
      for (let x = g.Li + 0.65; x < g.L - 0.2; x += 1.2) s.line(X(x), Z(hz.z0), X(x), Z(hz.z0 + 3), { stroke: C.wood, 'stroke-width': 1 });
      const stairTop = hz.z0 - 0.05, steps = Math.ceil(stairTop / 0.62), rise = stairTop / steps, tread = 0.85;
      for (let i = 0; i < steps; i++) {
        const top = stairTop - i * rise;
        s.rect(X(g.L + i * tread), Z(top), tread * sc, rise * sc, { fill: C.porch, stroke: C.wood, 'stroke-width': 1 });
      }
      s.line(X(g.L), Z(hz.z0 + 3), X(g.L + steps * tread), Z(3), { stroke: C.wood, 'stroke-width': 2 });
    }
  }
  // dormer
  if (g.dormers && g.lofts[0]) {
    const l = g.lofts[0], dz0 = plate + 0.2, dz1 = plate + 3;
    s.rect(X(l.x0 + 1.5), Z(dz1), (l.len - 3) * sc, (dz1 - dz0) * sc, { fill: sidingFill(r), stroke: C.ink });
    s.rect(X(l.x0 + 1.2), Z(dz1 + 0.4), (l.len - 2.4) * sc, 0.4 * sc, { fill: C.roof });
  }
  // openings
  g.openings.filter(o => o.wall === wall).forEach(o => {
    const z = hz.z0 + o.sill;
    if (o.dormer) { s.rect(X(o.x - o.w / 2), Z(plate + 2.6), o.w * sc, 1.8 * sc, { fill: C.glass, stroke: C.ink }); return; }
    s.rect(X(o.x - o.w / 2), Z(z + o.h), o.w * sc, o.h * sc, { fill: o.kind === 'door' ? '#6d4c33' : C.glass, stroke: '#fff', 'stroke-width': 3 });
    s.rect(X(o.x - o.w / 2), Z(z + o.h), o.w * sc, o.h * sc, { fill: 'none', stroke: C.ink });
    if (o.kind === 'door') s.rect(X(o.x - o.w / 2 + 0.4), Z(z + o.h - 0.4), (o.w - 0.8) * sc, 2.2 * sc, { fill: C.glass });
  });
  // dims
  dimV(s, X(g.L + e) + 22, Z(topZ), Z(0), `${ftIn(g.totalHeight)} overall`);
  if (g.trailer) {
    s.line(X(-1.5), Z(13.5), X(g.L + 6), Z(13.5), { stroke: C.red, 'stroke-dasharray': '6 4' });
    s.text(X(-1.4), Z(13.5) - 4, `13'6" road limit`, { fill: C.red, 'font-size': 9 });
  }
  dimH(s, X(0), X(g.L), Z(0) + 18, ftIn(g.L));
  s.text(pad, 18, `${wall === 'L' ? 'LEFT (DOOR) SIDE' : 'RIGHT SIDE'} ELEVATION`, { 'font-weight': 700, 'font-size': 13 });
  return s.toString();
}

function sidingFill(r) { return { lap: '#e9e5dc', batten: '#f2efe8', metal: '#c5ccd2' }[r.design.options.siding] || '#e9e5dc'; }

export function endElevation(r, end = 'front') {
  const g = r.g, hz = heightsFor(g);
  const total = g.totalHeight;
  const sc = Math.min(30, 420 / (g.W + 6), 360 / total);
  const pad = 50, w = pad * 2 + (g.W + 6) * sc, h = pad * 2 + (total + 1) * sc;
  const s = new Svg(w, h);
  const X = y => pad + (y + 3) * sc, Z = z => h - pad - z * sc;
  s.rect(0, 0, w, h, { fill: '#fff' });
  s.line(X(-3), Z(0), X(g.W + 3), Z(0), { stroke: C.ground, 'stroke-width': 2 });
  if (g.trailer) {
    s.rect(X(-0.2), Z(g.base), (g.W + 0.4) * sc, 0.5 * sc, { fill: '#3b4249' });
    [0.3, g.W - 1.1].forEach(y => s.rect(X(y), Z(2.2), 0.8 * sc, 2.2 * sc, { fill: '#222' }));
  } else {
    [0.2, g.W / 2, g.W - 0.2].forEach(y => s.rect(X(y) - 5, Z(g.base), 10, g.base * sc, { fill: '#b9b2a4' }));
    s.rect(X(0), Z(g.base + 0.85), g.W * sc, 0.85 * sc, { fill: '#8d7a5e' });
  }
  const e = g.eave, z0 = hz.z0;
  // wall outline
  let pts;
  if (g.roof === 'shed') pts = [[0, z0], [g.W, z0], [g.W, hz.plateR], [0, hz.plateL]];
  else pts = [[0, z0], [g.W, z0], [g.W, hz.plateL], [g.W / 2, z0 + g.H + g.rise], [0, hz.plateL]];
  s.poly(pts.map(([y, z]) => [X(y), Z(z)]), { fill: sidingFill(r), stroke: C.ink, 'stroke-width': 1.5 });
  // roof line
  const t = CONST.roofAssembly;
  if (g.roof === 'shed') s.poly([[X(-e), Z(hz.plateL - e * g.pitch / 12)], [X(g.W + e), Z(hz.plateR + e * g.pitch / 12)], [X(g.W + e), Z(hz.plateR + e * g.pitch / 12 + t)], [X(-e), Z(hz.plateL - e * g.pitch / 12 + t)]], { fill: C.roof });
  else {
    const pk = z0 + g.H + g.rise;
    s.poly([[X(-e), Z(hz.plateL - e * g.pitch / 12)], [X(g.W / 2), Z(pk)], [X(g.W + e), Z(hz.plateL - e * g.pitch / 12)], [X(g.W + e), Z(hz.plateL - e * g.pitch / 12 + t)], [X(g.W / 2), Z(pk + t)], [X(-e), Z(hz.plateL - e * g.pitch / 12 + t)]], { fill: C.roof });
  }
  // loft deck (dashed)
  if (g.lofts.some(l => l.end === (end === 'front' ? 'front' : 'rear'))) s.line(X(0), Z(z0 + CONST.loftDeck), X(g.W), Z(z0 + CONST.loftDeck), { stroke: C.blue, 'stroke-dasharray': '6 4' });
  g.openings.filter(o => o.wall === end).forEach(o => {
    const yy = end === 'front' ? o.x : g.W - o.x;
    const z = z0 + o.sill;
    const doorX = X(yy - o.w / 2), doorY = Z(z + o.h);
    s.rect(doorX, doorY, o.w * sc, o.h * sc, { fill: o.style === 'sliding' ? C.glass : o.kind === 'door' ? '#6d4c33' : C.glass, stroke: C.ink });
    if (o.style === 'sliding') s.line(X(yy), doorY, X(yy), Z(z), { stroke: C.ink, 'stroke-width': 1.5 });
  });
  if (end === 'front' && g.porch && g.frontSlider) {
    const stairZ0 = 0.75, stairWidth = Math.min(3.25, g.W - 1.5), stairZ1 = stairZ0 + stairWidth, railY = z0 + 3;
    s.line(X(0.18), Z(railY), X(stairZ0 - 0.12), Z(railY), { stroke: C.wood, 'stroke-width': 2 });
    s.line(X(stairZ1 + 0.12), Z(railY), X(g.W - 0.18), Z(railY), { stroke: C.wood, 'stroke-width': 2 });
    for (const z of [0.18, stairZ0 - 0.12, stairZ1 + 0.12, g.W - 0.18]) s.line(X(z), Z(z0), X(z), Z(railY), { stroke: C.wood, 'stroke-width': 1 });
  }
  dimH(s, X(0), X(g.W), Z(0) + 18, ftIn(g.W));
  dimV(s, X(g.W + e) + 14, Z(z0 + g.H + g.rise + t), Z(0), ftIn(g.totalHeight));
  s.text(pad, 18, `${end === 'front' ? 'FRONT' : 'REAR'} ELEVATION`, { 'font-weight': 700, 'font-size': 13 });
  s.text(pad, 34, `${g.roof === 'shed' ? 'Shed' : g.roof === 'aframe' ? 'A-frame' : 'Gable'} roof ${g.pitch}/12`, { fill: C.dim, 'font-size': 10 });
  return s.toString();
}

// ---------------------------------------------------------------------------
export function framingElevation(r, wall = 'L') {
  const g = r.g, hz = heightsFor(g);
  const wallH = wall === 'L' ? g.H : g.roof === 'shed' ? g.H + g.rise : g.H;
  const sc = Math.min(30, 920 / (g.Li + 3), 300 / Math.max(wallH, 4));
  const pad = 46, w = pad * 2 + (g.Li + 2) * sc, h = pad * 2 + (wallH + 1.5) * sc;
  const s = new Svg(w, h);
  const X = x => pad + x * sc, Z = z => h - pad - z * sc;
  s.rect(0, 0, w, h, { fill: '#fff' });
  const pl = 1.5 / 12;
  s.rect(X(0), Z(pl), g.Li * sc, pl * sc, { fill: C.wood, stroke: C.ink, 'stroke-width': 0.6 });
  s.rect(X(0), Z(wallH), g.Li * sc, 2 * pl * sc, { fill: C.wood, stroke: C.ink, 'stroke-width': 0.6 });
  const ops = g.openings.filter(o => o.wall === wall && !o.dormer);
  const inOpen = x => ops.find(o => x > o.x - o.w / 2 - 0.05 && x < o.x + o.w / 2 + 0.05);
  let n = 0;
  for (let x = 0; x <= g.Li + 0.01; x += 16 / 12) {
    const xx = Math.min(x, g.Li - 0.125);
    const o = inOpen(xx);
    if (o) {
      const top = o.sill + o.h + 0.6, bot = o.sill;
      s.rect(X(xx), Z(wallH - 2 * pl), 1.5 / 12 * sc, (wallH - 2 * pl - top) * sc, { fill: '#e2c48f', stroke: C.ink, 'stroke-width': 0.4 });
      if (bot > 0.2) s.rect(X(xx), Z(bot - 0.12), 1.5 / 12 * sc, (bot - 0.12 - pl) * sc, { fill: '#e2c48f', stroke: C.ink, 'stroke-width': 0.4 });
      continue;
    }
    s.rect(X(xx), Z(wallH - 2 * pl), 1.5 / 12 * sc, (wallH - 3 * pl) * sc, { fill: C.wood, stroke: C.ink, 'stroke-width': 0.4 }); n++;
  }
  ops.forEach(o => {
    const a = o.x - o.w / 2, b = o.x + o.w / 2, top = o.sill + o.h;
    [a - 0.25, b + 0.125].forEach(x => s.rect(X(x), Z(wallH - 2 * pl), 1.5 / 12 * sc, (wallH - 3 * pl) * sc, { fill: '#b98a4a', stroke: C.ink, 'stroke-width': 0.4 }));
    [a - 0.125, b].forEach(x => s.rect(X(x), Z(top), 1.5 / 12 * sc, (top - pl) * sc, { fill: '#d6a85f', stroke: C.ink, 'stroke-width': 0.4 }));
    s.rect(X(a - 0.125), Z(top + 0.6), (o.w + 0.25) * sc, 0.6 * sc, { fill: '#a87a3c', stroke: C.ink, 'stroke-width': 0.6 });
    if (o.sill > 0.2) s.rect(X(a), Z(o.sill), o.w * sc, pl * sc, { fill: '#d6a85f', stroke: C.ink, 'stroke-width': 0.4 });
    s.text(X(o.x), Z(o.sill + o.h / 2), `${o.kind === 'door' ? 'DOOR' : 'WIN'} RO ${Math.round(o.w * 12 + 0.5)}"×${Math.round(o.h * 12 + 0.5)}"`, { 'text-anchor': 'middle', 'font-size': 9 });
    s.text(X(o.x), Z(o.sill + o.h / 2) + 11, `sill ${ftIn(o.sill)}`, { 'text-anchor': 'middle', 'font-size': 8, fill: C.dim });
  });
  dimH(s, X(0), X(g.Li), Z(0) + 18, ftIn(g.Li));
  dimV(s, X(g.Li) + 14, Z(wallH), Z(0), ftIn(wallH));
  s.text(pad, 18, `${wall === 'L' ? 'LEFT (DOOR)' : 'RIGHT'} WALL FRAMING — 2x4 @ 16" o.c.`, { 'font-weight': 700, 'font-size': 13 });
  s.text(pad, 33, 'Studs measured from the rear corner. Rough openings (RO) include 1/2" clearance. Doubled 2x8 headers with king + jack studs.', { fill: C.dim, 'font-size': 10 });
  return s.toString();
}

// ---------------------------------------------------------------------------
function box(s, x, y, w, h, title, sub, color) {
  s.rect(x, y, w, h, { fill: '#fff', stroke: color, 'stroke-width': 2, rx: 6 });
  s.text(x + w / 2, y + (sub ? h / 2 - 2 : h / 2 + 4), title, { 'text-anchor': 'middle', 'font-weight': 700, 'font-size': 11 });
  if (sub) s.text(x + w / 2, y + h / 2 + 12, sub, { 'text-anchor': 'middle', 'font-size': 9, fill: C.dim });
}
function wire(s, pts, color, label) {
  s.path('M ' + pts.map(p => p.join(' ')).join(' L '), { fill: 'none', stroke: color, 'stroke-width': 2.2 });
  if (label) { const [a, b] = [pts[0], pts[1]]; s.text((a[0] + b[0]) / 2 + 4, (a[1] + b[1]) / 2 - 4, label, { 'font-size': 9, fill: color }); }
}

export function oneLine(r) {
  const o = r.design.options, sol = r.solar, circ = r.circuits;
  const rows = circ.list.length;
  const s = new Svg(1080, Math.max(480, 120 + rows * 22));
  s.rect(0, 0, 1080, s.h, { fill: '#fff' });
  s.text(20, 22, 'ELECTRICAL ONE-LINE DIAGRAM', { 'font-weight': 700, 'font-size': 13 });
  const panelX = 560, panelY = 60, panelH = Math.max(300, rows * 22 + 30);
  box(s, panelX, panelY, 120, panelH, 'MAIN PANEL', `${circ.spaces} spaces`, C.ink);
  circ.list.forEach((c, i) => {
    const y = panelY + 25 + i * 22;
    s.line(panelX + 120, y, panelX + 150, y, { stroke: C.ink });
    s.text(panelX + 156, y + 4, `${c.amps}A ${c.poles === 2 ? '2P' : '1P'} — ${c.name} (${c.wire})`, { 'font-size': 10 });
  });
  const shoreLbl = { '30A': '30 A / 120 V RV inlet', '50A': '50 A / 120/240 V RV inlet', '100A': '100 A mobile-home pedestal feeder' }[o.shoreService];
  if (o.power === 'shore') {
    box(s, 40, 120, 170, 56, 'SHORE POWER', shoreLbl, C.accent);
    box(s, 280, 120, 150, 56, o.shoreService === '100A' ? 'DISCONNECT' : 'SURGE / EMS', '', C.accent);
    wire(s, [[210, 148], [280, 148]], C.accent);
    wire(s, [[430, 148], [panelX, 148]], C.accent, 'Main breaker');
    box(s, 280, 260, 150, 56, '12 V CONVERTER', '', C.blue);
    wire(s, [[panelX, 288], [430, 288]], C.blue);
    wire(s, [[355, 316], [355, s.h - 80]], C.blue);
  } else {
    box(s, 40, 70, 170, 56, 'PV ARRAY', `${sol.panels} × 410 W = ${sol.arrayKw} kW`, C.green);
    box(s, 280, 150, 170, 70, `INVERTER/CHARGER`, `${sol.inverter / 1000} kW ${sol.splitPhase ? '120/240 V' : '120 V'} + MPPT`, C.green);
    box(s, 40, 250, 170, 56, 'BATTERY BANK', `${sol.modules} × 5.12 kWh = ${sol.storedKwh} kWh 48 V`, C.green);
    wire(s, [[210, 98], [245, 98], [245, 170], [280, 170]], C.green);
    s.text(60, 142, 'PV disconnect + rapid shutdown', { 'font-size': 9, fill: C.green });
    wire(s, [[210, 278], [245, 278], [245, 205], [280, 205]], C.red, 'Class-T fuse + disc.');
    wire(s, [[450, 185], [panelX, 185]], C.ink, 'AC out → main');
    if (o.power === 'hybrid') { box(s, 280, 60, 170, 50, 'SHORE INLET', shoreLbl, C.accent); wire(s, [[365, 110], [365, 150]], C.accent, 'AC in'); }
    box(s, 280, 290, 170, 50, '48→12 V DC-DC', '', C.blue);
    wire(s, [[245, 278], [245, 315], [280, 315]], C.blue);
    wire(s, [[365, 340], [365, s.h - 80]], C.blue);
  }
  box(s, 280, s.h - 80, 170, 50, '12 V DC PANEL', 'fridge · pump · fans · furnace', C.blue);
  s.text(20, s.h - 14, 'Schematic only. Size conductors and overcurrent protection per NEC (551 for RVs, 690 for PV, 706 for batteries). Have it reviewed by a licensed electrician.', { 'font-size': 9, fill: C.dim });
  return s.toString();
}

export function plumbingSchematic(r) {
  const o = r.design.options, g = r.g;
  const s = new Svg(980, 470);
  s.rect(0, 0, 980, 470, { fill: '#fff' });
  s.text(20, 22, 'PLUMBING & GAS SCHEMATIC', { 'font-weight': 700, 'font-size': 13 });
  const blue = C.blue, red = C.red, grey = '#7a7a7a', gas = '#d4a017';
  let y = 60;
  if (o.water !== 'tank') { box(s, 30, y, 170, 46, 'CITY INLET', 'regulator ≤50 psi + filter', blue); wire(s, [[200, y + 23], [300, y + 23], [300, 150]], blue); y += 70; }
  if (o.water !== 'city') { box(s, 30, y, 170, 46, 'FRESH TANK 46 gal', '12 V pump + accumulator', blue); wire(s, [[200, y + 23], [300, y + 23], [300, 150]], blue); }
  box(s, 250, 150, 110, 46, 'MANIFOLD', 'PEX 1/2"', blue);
  const whLbl = { 'propane-tankless': 'Propane tankless', 'electric-tank': 'Electric 6 gal', 'electric-tankless': 'Electric tankless' }[o.waterHeater];
  box(s, 250, 250, 110, 46, 'WATER HEATER', whLbl, red);
  wire(s, [[305, 196], [305, 250]], blue, 'cold');
  const fixtures = ['Kitchen sink', 'Shower', 'Vanity', o.toilet === 'flush' ? 'Toilet' : null, g.segments.some(sg => sg.rooms.some(rm => rm.type === 'laundry')) ? 'Washer' : null].filter(Boolean);
  fixtures.forEach((f, i) => {
    const fy = 70 + i * 62;
    box(s, 520, fy, 130, 44, f.toUpperCase(), '', C.ink);
    wire(s, [[360, 173], [440, 173], [440, fy + 16], [520, fy + 16]], blue);
    if (f !== 'Toilet') wire(s, [[360, 273], [460, 273], [460, fy + 30], [520, fy + 30]], red);
    wire(s, [[650, fy + 22], [720, fy + 22], [720, 400]], grey);
  });
  const dest = o.toilet === 'flush' ? (g.trailer ? '3" RV sewer outlet' : 'Sewer / septic') : (g.trailer ? 'Grey tank 40 gal → outlet' : 'Grey water → sewer/approved system');
  box(s, 650, 400, 200, 46, 'DRAIN', dest, grey);
  if (o.toilet === 'composting') { box(s, 760, 70, 180, 44, 'COMPOSTING TOILET', '12 V vent fan → exterior', C.green); }
  const gasApps = [o.heater === 'propane' && 'Furnace', o.cooktop === 'propane' && 'Cooktop', o.waterHeater === 'propane-tankless' && 'Water heater'].filter(Boolean);
  if (gasApps.length) {
    box(s, 30, 330, 170, 50, 'PROPANE 2×30 lb', 'auto-changeover regulator', gas);
    gasApps.forEach((a, i) => { const ax = 230 + i * 100; box(s, ax, 400, 90, 40, a.toUpperCase(), '', gas); wire(s, [[115, 380], [115, 420 - 0], [ax, 420]], gas); });
  }
  s.text(20, 462, 'Blue = cold, red = hot, grey = drain, gold = propane. Pressure-test water at 100 psi and gas at 3 psi (or per code) before closing walls.', { 'font-size': 9, fill: C.dim });
  return s.toString();
}

// Small elevation thumbnail for the model gallery.
export function thumbnail(r) {
  const g = r.g, hz = heightsFor(g);
  const sc = Math.min(6.5, 200 / (g.L + 6), 90 / g.totalHeight);
  const w = 220, h = 100;
  const s = new Svg(w, h);
  const X = x => 10 + (x + 1) * sc, Z = z => h - 6 - z * sc;
  s.line(0, Z(0), w, Z(0), { stroke: C.ground });
  if (g.trailer) {
    s.rect(X(0), Z(g.base), g.L * sc, 0.5 * sc, { fill: '#3b4249' });
    const axles = r.weight.axles, mid = g.gooseneck ? (g.L - g.model.gooseneck) * 0.55 : g.L * 0.55;
    for (let i = 0; i < axles; i++) {
      drawTrailerWheel(s, X(mid + (i - (axles - 1) / 2) * 3), Z(1), sc);
    }
  }
  else s.rect(X(0), Z(hz.z0), g.L * sc, hz.z0 * sc, { fill: '#b9b2a4' });
  s.rect(X(0), Z(hz.plateL), g.Li * sc, (hz.plateL - hz.z0) * sc, { fill: sidingFill(r), stroke: C.ink, 'stroke-width': 0.8 });
  s.rect(X(g.roofStart), Z(hz.ridge), g.roofLen * sc, (hz.ridge - hz.plateL) * sc, { fill: C.roof });
  g.openings.filter(o => o.wall === 'L' && !o.dormer).forEach(o => s.rect(X(o.x - o.w / 2), Z(hz.z0 + o.sill + o.h), o.w * sc, o.h * sc, { fill: o.kind === 'door' ? '#6d4c33' : C.glass }));
  return s.toString();
}
