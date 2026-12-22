// TinyCrafter — first-person 3D walkthrough (plain WebGL, no libraries).
// Minecraft-style controls:
//   Click to capture the mouse · mouse = look · W A S D = move · Space = jump
//   Ctrl = sprint · Shift = sneak · F = toggle fly (Space up / Shift down)
//   Ladders: walk into the ladder and hold W or Space to climb · Esc = release mouse
// World axes: x = along the length (rear → front), y = up (ground = 0), z = across the width.
import { CONST } from './engine.js';
import { ASSET_DATA } from './assets.js';

// ---------------------------------------------------------------------------
// Detailed parts modelled in Blender (tools/blender/build_assets.py), decoded once.
const bytes = s => Uint8Array.from(atob(s), ch => ch.charCodeAt(0));
function decodeMesh(m) {
  const p = new Uint16Array(bytes(m.p).buffer), n = new Int8Array(bytes(m.n).buffer), c = bytes(m.c);
  const ib = bytes(m.i).buffer, idx = m.i32 ? new Uint32Array(ib) : new Uint16Array(ib);
  const count = p.length / 3, pos = new Float32Array(count * 3), nrm = new Float32Array(count * 3), col = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) for (let k = 0; k < 3; k++) {
    pos[i * 3 + k] = m.lo[k] + p[i * 3 + k] / 65535 * (m.hi[k] - m.lo[k]);
    nrm[i * 3 + k] = n[i * 3 + k] / 127;
    col[i * 3 + k] = c[i * 3 + k] / 255;
  }
  return { pos, nrm, col, idx };
}
const decoded = {};
export function getAsset(name) {
  if (!(name in decoded)) {
    const a = ASSET_DATA[name];
    decoded[name] = a ? { ref: a.ref, slice: a.slice || {}, mesh: decodeMesh(a.mesh), glass: a.glass ? decodeMesh(a.glass) : null } : null;
  }
  return decoded[name];
}
// Map one local axis from the part's reference range to a target range. With a slice band the
// ends move and the middle band follows the centre (frames keep their thickness); otherwise it scales.
function axisMap(ref, target, band) {
  if (!target || (Math.abs(target[0] - ref[0]) < 1e-6 && Math.abs(target[1] - ref[1]) < 1e-6)) return { f: v => v, s: 1 };
  const [lo, hi] = ref, [lo2, hi2] = target, c = (lo + hi) / 2, c2 = (lo2 + hi2) / 2;
  if (band) return { f: v => v > c + band ? v + hi2 - hi : v < c - band ? v + lo2 - lo : v + c2 - c, s: 1 };
  const s = (hi2 - lo2) / (hi - lo);
  return { f: v => lo2 + (v - lo) * s, s };
}

const hex = h => { const n = parseInt(h.slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
const COL = {
  ground: hex('#7fa35b'), floor: hex('#b48c5c'), pine: hex('#e7d3a8'), ceiling: hex('#dcc39a'), roof: hex('#4a5560'),
  trailer: hex('#2d3339'), tire: hex('#1b1b1b'), pier: hex('#a8a196'), counter: hex('#c79a5d'), cabinet: hex('#f1ede4'),
  fridge: hex('#d9dfe3'), bed: hex('#9fb4c8'), pillow: hex('#f4f4f4'), sofa: hex('#7d8b6a'), sofaSeat: hex('#91a184'),
  white: hex('#fbfbfb'), woodDark: hex('#77583a'), hardware: hex('#6e777c'),
  shower: hex('#e9eef1'), glass: [0.62, 0.82, 0.93], deck: hex('#9b7a52'), loft: hex('#c9a46c'), rail: hex('#6b4f33'),
  door: hex('#6d4c33'), stair: hex('#b8925e'), table: hex('#8d6a44'), propane: hex('#e9e9e9'), panel: hex('#3c4a54'),
  solar: hex('#1f2f4a'), steel: hex('#8f9aa3'), rug: hex('#c9b79c'),
};
const SIDING = { lap: hex('#ece7dd'), batten: hex('#f3f0ea'), metal: hex('#aeb7bf') };
const TRIM = hex('#f8f4eb');

// ---------------------------------------------------------------------------
// Mesh builder
class Mesh {
  constructor() { this.v = []; this.glass = []; this.colliders = []; this.ladders = []; this.solarPanels = []; this.dormerRanges = []; this.interiorBounds = []; this.wheels = []; }
  tri(a, b, c, col, target = this.v) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    for (const p of [a, b, c]) target.push(p[0], p[1], p[2], nx, ny, nz, col[0], col[1], col[2]);
  }
  quad(a, b, c, d, col, target) { this.tri(a, b, c, col, target); this.tri(a, c, d, col, target); }
  box(x0, y0, z0, x1, y1, z1, col, solid = true) {
    if (x1 < x0) [x0, x1] = [x1, x0]; if (y1 < y0) [y0, y1] = [y1, y0]; if (z1 < z0) [z0, z1] = [z1, z0];
    if (x1 - x0 < 1e-3 || y1 - y0 < 1e-3 || z1 - z0 < 1e-3) return;
    const p = (x, y, z) => [x, y, z];
    const shade = (k) => col.map(c => c * k);
    this.quad(p(x0, y1, z0), p(x0, y1, z1), p(x1, y1, z1), p(x1, y1, z0), col);           // top
    this.quad(p(x0, y0, z0), p(x1, y0, z0), p(x1, y0, z1), p(x0, y0, z1), shade(0.8));    // bottom
    this.quad(p(x0, y0, z0), p(x0, y1, z0), p(x1, y1, z0), p(x1, y0, z0), col);           // -z
    this.quad(p(x0, y0, z1), p(x1, y0, z1), p(x1, y1, z1), p(x0, y1, z1), col);           // +z
    this.quad(p(x0, y0, z0), p(x0, y0, z1), p(x0, y1, z1), p(x0, y1, z0), col);           // -x
    this.quad(p(x1, y0, z0), p(x1, y1, z0), p(x1, y1, z1), p(x1, y0, z1), col);           // +x
    if (solid) this.colliders.push([x0, y0, z0, x1, y1, z1]);
  }
  pane(a, b, c, d) { this.quad(a, b, c, d, COL.glass, this.glass); }
  // Place a Blender part: local origin at `at`, turned by `yaw` about y (local +z faces
  // (sin yaw, 0, cos yaw)), each local axis optionally fitted to a target range. Returns the world AABB.
  asset(name, at, yaw = 0, size = {}) {
    const a = getAsset(name);
    if (!a) return null;
    const cs = Math.cos(yaw), sn = Math.sin(yaw);
    const mx = axisMap(a.ref.x, size.x, a.slice.x), my = axisMap(a.ref.y, size.y, a.slice.y), mz = axisMap(a.ref.z, size.z, a.slice.z);
    const bb = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    const emit = (m, target) => {
      const { pos, nrm, col, idx } = m;
      for (let t = 0; t < idx.length; t++) {
        const i = idx[t] * 3;
        const x = mx.f(pos[i]), y = my.f(pos[i + 1]), z = mz.f(pos[i + 2]);
        let nx = nrm[i] / mx.s, ny = nrm[i + 1] / my.s, nz = nrm[i + 2] / mz.s;
        const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
        const wx = at[0] + x * cs + z * sn, wy = at[1] + y, wz = at[2] - x * sn + z * cs;
        if (wx < bb[0]) bb[0] = wx; if (wy < bb[1]) bb[1] = wy; if (wz < bb[2]) bb[2] = wz;
        if (wx > bb[3]) bb[3] = wx; if (wy > bb[4]) bb[4] = wy; if (wz > bb[5]) bb[5] = wz;
        target.push(wx, wy, wz, nx * cs + nz * sn, ny, -nx * sn + nz * cs, col[i], col[i + 1], col[i + 2]);
      }
    };
    emit(a.mesh, this.v);
    if (a.glass) emit(a.glass, this.glass);
    return bb;
  }
  cylinderZ(cx, cy, z0, z1, radius, col, segments = 24, solid = false) {
    const center0 = [cx, cy, z0], center1 = [cx, cy, z1];
    for (let i = 0; i < segments; i++) {
      const a0 = i * 2 * Math.PI / segments, a1 = (i + 1) * 2 * Math.PI / segments;
      const p0 = [cx + Math.cos(a0) * radius, cy + Math.sin(a0) * radius];
      const p1 = [cx + Math.cos(a1) * radius, cy + Math.sin(a1) * radius];
      const near0 = [p0[0], p0[1], z0], near1 = [p1[0], p1[1], z0];
      const far0 = [p0[0], p0[1], z1], far1 = [p1[0], p1[1], z1];
      this.quad(near0, near1, far1, far0, col);
      this.tri(center0, near1, near0, col);
      this.tri(center1, far0, far1, col);
    }
    if (solid) this.colliders.push([cx - radius, cy - radius, z0, cx + radius, cy + radius, z1]);
  }
  wheel(cx, cy, z0, z1, radius, outward) {
    if (getAsset('wheel')) {
      const r = radius, hw = (z1 - z0) / 2;
      this.asset('wheel', [cx, cy, (z0 + z1) / 2], outward < 0 ? Math.PI : 0, { x: [-r, r], y: [-r, r], z: [-hw, hw] });
      this.colliders.push([cx - r, cy - r, z0, cx + r, cy + r, z1]);
      this.wheels.push({ cx, cy, radius, lugCount: 5 });
      return;
    }
    this.cylinderZ(cx, cy, z0, z1, radius, COL.tire, 32, true);
    const faceZ = outward < 0 ? z0 : z1;
    const rimZ0 = outward < 0 ? faceZ - 0.1 : faceZ + 0.025;
    const rimZ1 = outward < 0 ? faceZ - 0.025 : faceZ + 0.1;
    this.cylinderZ(cx, cy, rimZ0, rimZ1, radius * 0.66, COL.steel);
    const detailZ0 = outward < 0 ? rimZ0 - 0.04 : rimZ1;
    const detailZ1 = outward < 0 ? rimZ0 : rimZ1 + 0.04;
    this.cylinderZ(cx, cy, detailZ0, detailZ1, radius * 0.19, COL.hardware, 16);
    for (let lug = 0; lug < 5; lug++) {
      const angle = -Math.PI / 2 + lug * 2 * Math.PI / 5;
      this.cylinderZ(
        cx + Math.cos(angle) * radius * 0.43,
        cy + Math.sin(angle) * radius * 0.43,
        detailZ0,
        detailZ1,
        radius * 0.065,
        COL.white,
        8,
      );
    }
    this.wheels.push({ cx, cy, radius, lugCount: 5 });
  }
}

// ---------------------------------------------------------------------------
// Build the house from a compute() result.
export function buildHouse(r) {
  const g = r.g, o = r.design.options;
  const M = new Mesh();
  const F = g.floorZ;                 // subfloor height above grade
  const T = 0.42, skin = 0.1;         // wall thickness, siding skin
  const siding = SIDING[o.siding] || SIDING.lap;
  const Li = g.Li, W = g.W, L = g.L;
  const plateL = F + g.H, plateR = g.roof === 'shed' ? F + g.H + g.rise : F + g.H;
  const peakY = F + g.H + g.rise;
  const roofY = z => {                 // underside of roof at width position z (interior plane)
    if (g.roof === 'shed') return plateL + (z / W) * g.rise;
    return plateL + (1 - Math.abs(z - W / 2) / (W / 2)) * g.rise;
  };
  const roofLimit = (z0, z1) => Math.min(roofY(z0), roofY(z1)) - 0.12;
  const roofRangeAtHeight = height => {
    const fraction = (height - plateL) / g.rise;
    if (g.roof === 'shed') return [Math.max(0, Math.min(W, fraction * W)), W];
    if (fraction <= 0) return [0, W];
    if (fraction >= 1) return [W / 2, W / 2];
    const edge = fraction * W / 2;
    return [edge, W - edge];
  };
  const interiorBox = (x0, y0, z0, x1, y1, z1, col, solid = true) => {
    const lowZ = Math.min(z0, z1), highZ = Math.max(z0, z1);
    const top = Math.min(y1, roofLimit(lowZ, highZ));
    if (top <= y0 + 0.01) return;
    M.box(x0, y0, z0, x1, top, z1, col, solid);
    M.interiorBounds.push([x0, y0, lowZ, x1, top, highZ]);
  };
  // Fit a Blender part into a world footprint (its local x/z centred there), standing at y0.
  // Indoors it is squashed to stay under the roof; returns false if there is no room.
  const place = (name, x0, y0, z0, x1, z1, yaw, { solid = false, interior = true, collideH = Infinity } = {}) => {
    const a = getAsset(name);
    if (!a) return false;
    const lowZ = Math.min(z0, z1), highZ = Math.max(z0, z1);
    const quarter = Math.abs(Math.sin(yaw)) > 0.5;
    const wx = quarter ? highZ - lowZ : x1 - x0, wz = quarter ? x1 - x0 : highZ - lowZ;
    let [ylo, yhi] = a.ref.y;
    if (interior) {
      const room = roofLimit(lowZ, highZ) - y0;
      if (room < 0.3) return false;
      if (yhi > room) { ylo *= room / yhi; yhi = room; }
    }
    const bb = M.asset(name, [(x0 + x1) / 2, y0, (lowZ + highZ) / 2], yaw, { x: [-wx / 2, wx / 2], y: [ylo, yhi], z: [-wz / 2, wz / 2] });
    if (interior) M.interiorBounds.push([x0, y0, lowZ, x1, y0 + yhi, highZ]);
    if (solid) M.colliders.push([x0, y0, lowZ, x1, y0 + Math.min(yhi, collideH), highZ]);
    return bb;
  };
  // Exterior wall lantern beside a side door, on whichever side is clear of window trim.
  const porchLight = (side, a, b, y, zFace, openings) => {
    const clear = lx => lx > 0.7 && lx < Li - 0.7 && !openings.some(o => o.a !== a &&
      lx + 0.3 > o.a - 0.45 && lx - 0.3 < o.b + 0.45 && y + 0.6 > o.s - 0.55 && y - 0.6 < o.t + 0.6);
    const lx = [b + 0.6, a - 0.6].find(clear);
    if (lx !== undefined) M.asset('wall_light', [lx, y, zFace], side === 'L' ? Math.PI : 0);
  };
  // Full window casing needs ~0.55 ft around the opening. Near a roof line, a corner board or
  // the next window, use the slim-trim window instead.
  const windowFor = (p, list, lo, hi, headroom) => {
    const crowded = list.some(q => q !== p && q.a < p.b + 1.1 && q.b > p.a - 1.1);
    return !crowded && p.a - 0.55 > lo && p.b + 0.55 < hi && p.t + 0.6 <= headroom ? 'window' : 'window_slim';
  };

  // ground
  M.box(-60, -0.2, -60, L + 60, 0, W + 60, COL.ground, false);
  // trailer or foundation
  if (g.trailer) {
    M.box(0, g.base - 0.5, -0.1, L, g.base, W + 0.1, COL.trailer, false);
    const ax = r.weight.axles, mid = g.gooseneck ? (L - g.model.gooseneck) * 0.55 : L * 0.55;
    for (let i = 0; i < ax; i++) {
      const cx = mid + (i - (ax - 1) / 2) * 3;
      M.wheel(cx, 1.05, -0.35, 0.55, 1.05, -1);
      M.wheel(cx, 1.05, W - 0.55, W + 0.35, 1.05, 1);
    }
    if (!g.gooseneck && getAsset('tongue')) {
      const k = (W / 2 - 0.6) / 3.3; // A-frame rails meet the trailer frame rails
      M.asset('tongue', [L, g.base - 0.1, W / 2], Math.PI / 2, { x: [-3.6 * k, 3.6 * k] });
      M.colliders.push([L, g.base - 0.4, W / 2 - 0.25, L + 4.5, g.base - 0.1, W / 2 + 0.25]);
      M.asset('jack', [L + 3, 0, W / 2], 0, { y: [0, g.base - 0.4] });
      M.colliders.push([L + 2.85, 0, W / 2 - 0.15, L + 3.15, g.base - 0.4, W / 2 + 0.15]);
    } else if (!g.gooseneck) { M.box(L, g.base - 0.4, W / 2 - 0.2, L + 4.5, g.base - 0.1, W / 2 + 0.2, COL.trailer); M.box(L + 2.8, 0, W / 2 - 0.15, L + 3.1, g.base - 0.3, W / 2 + 0.15, COL.steel); }
    else M.box(L - 2.2, 0, W / 2 - 0.3, L - 1.6, g.base, W / 2 + 0.3, COL.trailer);
  } else {
    const n = Math.ceil(L / 6) + 1;
    for (let i = 0; i < n; i++) { const x = Math.min(L - 0.4, i * L / (n - 1)); [0.1, W / 2, W - 0.5].forEach(z => M.box(x, 0, z, x + 0.4, g.base, z + 0.4, COL.pier)); }
    M.box(0, g.base, 0, L, F - 0.05, W, hex('#8d7a5e'));
  }
  // floor slab (walkable)
  M.box(0, F - 0.4, 0, Li, F, W, COL.floor);
  if (g.porch) {
    M.box(Li, F - 0.4, 0, L, F - 0.05, W, COL.deck);
    if (g.roof !== 'aframe') [0.3, W - 0.6].forEach(z => M.box(L - 0.45, F, z, L - 0.15, plateL, z + 0.3, COL.deck));
    if (g.frontSlider) {
      const stairZ0 = 0.75, stairWidth = Math.min(3.25, W - 1.5), stairZ1 = stairZ0 + stairWidth;
      const railPost = (x, z) => M.box(x - 0.08, F, z - 0.08, x + 0.08, F + 3, z + 0.08, COL.woodDark);
      const sideRail = z => {
        M.box(Li, F + 1.4, z - 0.06, L, F + 1.54, z + 0.06, COL.rail);
        M.box(Li, F + 2.88, z - 0.08, L, F + 3.04, z + 0.08, COL.rail);
        railPost(Li, z); railPost(L, z);
        for (let x = Li + 0.65; x < L - 0.2; x += 1.2) M.box(x, F, z - 0.045, x + 0.08, F + 2.9, z + 0.045, COL.woodDark);
      };
      const frontRail = (z0, z1) => {
        if (z1 - z0 < 0.2) return;
        M.box(L - 0.06, F + 1.4, z0, L + 0.06, F + 1.54, z1, COL.rail);
        M.box(L - 0.08, F + 2.88, z0, L + 0.08, F + 3.04, z1, COL.rail);
        railPost(L, z0); railPost(L, z1);
        for (let z = z0 + 0.65; z < z1 - 0.1; z += 1.2) M.box(L - 0.045, F, z, L + 0.045, F + 2.9, z + 0.08, COL.woodDark);
      };
      sideRail(0.18); sideRail(W - 0.18);
      frontRail(0.18, stairZ0 - 0.12);
      frontRail(stairZ1 + 0.12, W - 0.18);

      const stairTop = F - 0.05, steps = Math.ceil(stairTop / 0.62), rise = stairTop / steps, tread = 0.85;
      for (let i = 0; i < steps; i++) {
        const top = stairTop - (i + 1) * rise;
        if (top > 0.01) M.box(L + i * tread, 0, stairZ0, L + (i + 1) * tread, top, stairZ1, COL.deck);
      }
      const slopedRail = z => {
        const x0 = L, y0 = F + 3, x1 = L + steps * tread, y1 = 3;
        const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy), px = -dy / len * 0.06, py = dx / len * 0.06;
        const a = [x0 + px, y0 + py, z - 0.06], b = [x1 + px, y1 + py, z - 0.06];
        const c = [x1 + px, y1 + py, z + 0.06], d = [x0 + px, y0 + py, z + 0.06];
        const e = [x0 - px, y0 - py, z - 0.06], f = [x1 - px, y1 - py, z - 0.06];
        const h = [x1 - px, y1 - py, z + 0.06], i = [x0 - px, y0 - py, z + 0.06];
        M.quad(a, b, c, d, COL.rail); M.quad(e, i, h, f, COL.rail);
        M.quad(a, e, f, b, COL.rail); M.quad(d, c, h, i, COL.rail);
        M.quad(a, d, i, e, COL.rail); M.quad(b, f, h, c, COL.rail);
        for (let n = 0; n <= steps; n++) {
          const x = L + n * tread, base = Math.max(0, stairTop - n * rise);
          M.box(x - 0.05, base, z - 0.055, x + 0.05, base + 3, z + 0.055, COL.woodDark);
        }
      };
      slopedRail(stairZ0 - 0.12); slopedRail(stairZ1 + 0.12);
    }
  }
  if (g.gooseneck) { const gn = g.gooseneck; M.box(gn.x0, F, 0, gn.x1, F + gn.raise, W, COL.floor); M.box(gn.x0 - 1, F, W * 0.55, gn.x0, F + gn.raise / 2, W - 0.2, COL.stair); }

  // --- walls with openings
  const ops = g.openings;
  // side walls: along x, at z = 0 (L) and z = W (R)
  const sideWall = (side) => {
    const zIn = side === 'L' ? 0 : W, dir = side === 'L' ? -1 : 1;
    const top = side === 'L' ? plateL : plateR;
    const wo = ops.filter(p => p.wall === side && !p.dormer).map(p => ({ a: p.x - p.w / 2, b: p.x + p.w / 2, s: F + p.sill, t: F + p.sill + p.h, door: p.kind === 'door' })).sort((p, q) => p.a - q.a);
    const pieces = []; let x = -T;
    wo.forEach(p => { if (p.a > x) pieces.push([x, p.a, F, top]); pieces.push([p.a, p.b, F, p.s]); pieces.push([p.a, p.b, p.t, top]); x = p.b; });
    pieces.push([x, Li + T, F, top]);
    pieces.forEach(([a, b, y0, y1]) => {
      if (y1 - y0 < 0.02) return;
      const zo = zIn + dir * T, zs = zIn + dir * (T - skin);
      M.box(a, y0, Math.min(zIn, zs), b, y1, Math.max(zIn, zs), COL.pine, false);
      M.box(a, y0, Math.min(zs, zo), b, y1, Math.max(zs, zo), siding, false);
      M.colliders.push([a, y0, Math.min(zIn, zo), b, y1, Math.max(zIn, zo)]);
    });
    if (o.siding === 'lap') {
      for (let y = F + 0.65; y < top - 0.2; y += 0.7) {
        let x = -T;
        wo.forEach(p => {
          if (y < p.s || y > p.t) return;
          if (p.a > x) M.box(x, y, Math.min(zIn + dir * (T + 0.06), zIn + dir * T), p.a, y + 0.08, Math.max(zIn + dir * (T + 0.06), zIn + dir * T), hex('#d4cfc5'), false);
          x = p.b;
        });
        if (x < Li + T) M.box(x, y, Math.min(zIn + dir * (T + 0.06), zIn + dir * T), Li + T, y + 0.08, Math.max(zIn + dir * (T + 0.06), zIn + dir * T), hex('#d4cfc5'), false);
      }
    }
    wo.forEach(p => {
      const zf = zIn + dir * (T + 0.09);
      if (p.door) { // open door leaf swung inward
        const zz = zIn - dir * 0.05;
        if (getAsset('door_leaf')) {
          // hinge on the a side; the leaf swings in against the wall at right angles
          const lz0 = Math.min(zz, zz - dir * (p.b - p.a)), lz1 = Math.max(zz, zz - dir * (p.b - p.a));
          const leafTop = Math.min(F + 6.67, roofLimit(lz0, lz1));
          M.asset('door_leaf', [p.a + 0.075, F, zz], side === 'L' ? -Math.PI / 2 : Math.PI / 2, { x: [0, p.b - p.a], y: [0, leafTop - F] });
          M.interiorBounds.push([p.a, F, lz0, p.a + 0.15, leafTop, lz1]);
        } else interiorBox(p.a, F, Math.min(zz, zz - dir * p.b + dir * p.a), p.a + 0.15, F + 6.67, Math.max(zz, zz - dir * (p.b - p.a)), COL.door, false);
        M.box(p.a - 0.12, F, Math.min(zf, zf + dir * 0.12), p.a + 0.12, F + 6.67, Math.max(zf, zf + dir * 0.12), TRIM, false);
        M.box(p.b - 0.12, F, Math.min(zf, zf + dir * 0.12), p.b + 0.12, F + 6.67, Math.max(zf, zf + dir * 0.12), TRIM, false);
        M.box(p.a - 0.12, F + 6.55, Math.min(zf, zf + dir * 0.12), p.b + 0.12, F + 6.79, Math.max(zf, zf + dir * 0.12), TRIM, false);
        porchLight(side, p.a, p.b, Math.min(F + 6.1, top - 0.8), zIn + dir * (T + 0.06), wo);
        if (F > 0.6) { const n = Math.ceil(F / 0.65); for (let i = 0; i < n; i++) { const zz2 = zIn + dir * (T + i); M.box(p.a - 0.5, 0, Math.min(zz2, zz2 + dir), p.b + 0.5, F - (i + 1) * F / (n + 0.4), Math.max(zz2, zz2 + dir), COL.deck); } }
      } else if (getAsset('window')) {
        M.asset(windowFor(p, wo, 0.2, Li - 0.2, top - 0.05), [(p.a + p.b) / 2, p.s, zIn + dir * T], side === 'L' ? Math.PI : 0, { x: [-(p.b - p.a) / 2, (p.b - p.a) / 2], y: [0, p.t - p.s] });
      } else {
        const zc = zIn + dir * T * 0.5;
        M.pane([p.a, p.s, zc], [p.b, p.s, zc], [p.b, p.t, zc], [p.a, p.t, zc]);
        const frame = (a, y0, b, y1) => M.box(a, y0, Math.min(zf, zf + dir * 0.12), b, y1, Math.max(zf, zf + dir * 0.12), TRIM, false);
        frame(p.a - 0.1, p.s - 0.1, p.a + 0.1, p.t + 0.1);
        frame(p.b - 0.1, p.s - 0.1, p.b + 0.1, p.t + 0.1);
        frame(p.a - 0.1, p.s - 0.1, p.b + 0.1, p.s + 0.05);
        frame(p.a - 0.1, p.t - 0.05, p.b + 0.1, p.t + 0.1);
        M.box((p.a + p.b) / 2 - 0.045, p.s, Math.min(zf, zf + dir * 0.12), (p.a + p.b) / 2 + 0.045, p.t, Math.max(zf, zf + dir * 0.12), TRIM, false);
        M.box(p.a, (p.s + p.t) / 2 - 0.045, Math.min(zf, zf + dir * 0.12), p.b, (p.s + p.t) / 2 + 0.045, Math.max(zf, zf + dir * 0.12), TRIM, false);
      }
    });
    for (const x of [0, Li - 0.16]) M.box(x, F, Math.min(zIn, zIn + dir * (T + 0.08)), x + 0.16, top, Math.max(zIn, zIn + dir * (T + 0.08)), TRIM, false);
  };
  if (g.roof !== 'aframe' || g.H > 0.5) { sideWall('L'); sideWall('R'); }

  // end walls: plane x = 0 (rear) and x = Li (front). Strips across width z.
  const topAt = z => g.roof === 'shed' ? plateL + (z / W) * g.rise : plateL + (1 - Math.abs(z - W / 2) / (W / 2)) * g.rise;
  const endWall = (end) => {
    const xIn = end === 'rear' ? 0 : Li, dir = end === 'rear' ? -1 : 1;
    const wo = ops.filter(p => p.wall === end).map(p => { const zc = p.x; return { a: zc - p.w / 2, b: zc + p.w / 2, s: F + p.sill, t: F + p.sill + p.h, door: p.kind === 'door', sliding: p.style === 'sliding' }; });
    const cuts = new Set([0, W]); if (g.roof !== 'shed') cuts.add(W / 2);
    wo.forEach(p => { cuts.add(Math.max(0, p.a)); cuts.add(Math.min(W, p.b)); });
    const zs = [...cuts].sort((a, b) => a - b);
    const xo = xIn + dir * T;
    for (let i = 0; i < zs.length - 1; i++) {
      const a = zs[i], b = zs[i + 1]; if (b - a < 0.01) continue;
      const mid = (a + b) / 2, open = wo.find(p => mid > p.a && mid < p.b);
      const ta = topAt(a), tb = topAt(b);
      const strip = (y0, ya, yb) => { // trapezoid strip from y0 up to sloped top (ya at a, yb at b)
        for (const [x1, x2, col] of [[xIn, xIn + dir * (T - skin), COL.pine], [xIn + dir * (T - skin), xo, siding]]) {
          const P = (x, z, y) => [x, y, z];
          this_prism(M, P, x1, x2, a, b, y0, ya, yb, col);
        }
      };
      if (!open) strip(F, ta, tb);
      else {
        if (open.s > F + 0.02) strip(F, open.s, open.s);
        strip(open.t, ta, tb);
        if (open.sliding || (!open.door && !getAsset('window'))) M.pane([xIn + dir * T / 2, open.s, a], [xIn + dir * T / 2, open.s, b], [xIn + dir * T / 2, open.t, b], [xIn + dir * T / 2, open.t, a]);
      }
      if (!open || !open.door) M.colliders.push([Math.min(xIn, xo), F, a, Math.max(xIn, xo), Math.max(ta, tb), b]);
      else if (open.s > F) M.colliders.push([Math.min(xIn, xo), F, a, Math.max(xIn, xo), open.s, b]);
    }
    wo.filter(p => !p.door).forEach(p => {
      if (getAsset('window')) {
        M.asset(windowFor(p, wo, 0.2, W - 0.2, Math.min(topAt(Math.max(0, p.a - 0.55)), topAt(Math.min(W, p.b + 0.55))) - 0.05), [xo, p.s, (p.a + p.b) / 2], end === 'rear' ? -Math.PI / 2 : Math.PI / 2, { x: [-(p.b - p.a) / 2, (p.b - p.a) / 2], y: [0, p.t - p.s] });
        return;
      }
      const xf = xIn + dir * (T + 0.09);
      const frame = (ya, za, yb, zb) => M.box(Math.min(xf, xf + dir * 0.12), ya, za, Math.max(xf, xf + dir * 0.12), yb, zb, TRIM, false);
      frame(p.s - 0.1, p.a - 0.1, p.t + 0.1, p.a + 0.1);
      frame(p.s - 0.1, p.b - 0.1, p.t + 0.1, p.b + 0.1);
      frame(p.s - 0.1, p.a - 0.1, p.s + 0.05, p.b + 0.1);
      frame(p.t - 0.05, p.a - 0.1, p.t + 0.1, p.b + 0.1);
      frame(p.s, (p.a + p.b) / 2 - 0.04, p.t, (p.a + p.b) / 2 + 0.04);
      frame((p.s + p.t) / 2 - 0.04, p.a, (p.s + p.t) / 2 + 0.04, p.b);
    });
    const dr = wo.find(p => p.door);
    for (const z of [0, W - 0.16]) M.box(Math.min(xIn, xo) - 0.08, F, z, Math.max(xIn, xo) + 0.08, topAt(z), z + 0.16, TRIM, false);
    if (dr) {
      const xf = xIn + dir * (T + 0.09);
      M.box(Math.min(xf, xf + dir * 0.12), dr.s, dr.a - 0.1, Math.max(xf, xf + dir * 0.12), dr.t + 0.1, dr.a + 0.1, TRIM, false);
      M.box(Math.min(xf, xf + dir * 0.12), dr.s, dr.b - 0.1, Math.max(xf, xf + dir * 0.12), dr.t + 0.1, dr.b + 0.1, TRIM, false);
      M.box(Math.min(xf, xf + dir * 0.12), dr.t - 0.1, dr.a - 0.1, Math.max(xf, xf + dir * 0.12), dr.t + 0.1, dr.b + 0.1, TRIM, false);
      if (dr.sliding) {
        const frameX0 = Math.min(xf, xf + dir * 0.12), frameX1 = Math.max(xf, xf + dir * 0.12), mid = (dr.a + dr.b) / 2;
        M.box(frameX0, dr.s, dr.a - 0.08, frameX1, dr.s + 0.1, dr.b + 0.08, COL.steel, false);
        M.box(frameX0, dr.t - 0.1, dr.a - 0.08, frameX1, dr.t, dr.b + 0.08, COL.steel, false);
        M.box(frameX0, dr.s, mid - 0.05, frameX1, dr.t, mid + 0.05, COL.steel, false);
      }
    }
    if (dr && end === 'front' && !g.porch && F > 0.6) { const n = Math.ceil(F / 0.65); for (let i = 0; i < n; i++) { const x = Li + T + i; M.box(x, 0, dr.a - 0.5, x + 1, F - (i + 1) * F / (n + 0.4), dr.b + 0.5, COL.deck); } }
  };
  endWall('rear'); endWall('front');

  // roof: underside (ceiling) and top surface
  const e = g.eave, t = CONST.roofAssembly, x0 = g.roofStart, x1 = g.roofEnd;
  const k = g.pitch / 12;
  const slabX = (xa, xb, za, ya, zb, yb) => {
    M.quad([xa, ya, za], [xb, ya, za], [xb, yb, zb], [xa, yb, zb], COL.ceiling);
    M.quad([xa, ya + t, za], [xa, yb + t, zb], [xb, yb + t, zb], [xb, ya + t, za], COL.roof);
    M.quad([xa, ya, za], [xa, ya + t, za], [xb, ya + t, za], [xb, ya, za], COL.roof);
    M.quad([xa, ya, za], [xa, yb, zb], [xa, yb + t, zb], [xa, ya + t, za], COL.roof);
    M.quad([xb, ya, za], [xb, ya + t, za], [xb, yb + t, zb], [xb, yb, zb], COL.roof);
  };
  const slab = (za, ya, zb, yb) => slabX(x0, x1, za, ya, zb, yb);
  const dormer = g.dormers && g.lofts[0] && g.roof === 'gable'
    ? { loft: g.lofts[0], x0: g.lofts[0].x0 + 1.5, x1: g.lofts[0].x1 - 1.5 }
    : null;
  const hole = dormer ? { x0: dormer.loft.x0 + 1.2, x1: dormer.loft.x1 - 1.2, zIn: 3.2 / k } : null;
  const slabCut = (za, ya, zb, yb) => {
    if (!hole) return slab(za, ya, zb, yb);
    const lerpY = z => ya + (yb - ya) * (z - za) / (zb - za);
    const zc = za < zb ? hole.zIn : W - hole.zIn; // dormer roof meets the main roof here
    slabX(x0, hole.x0, za, ya, zb, yb); slabX(hole.x1, x1, za, ya, zb, yb);
    slabX(hole.x0, hole.x1, zc, lerpY(zc), zb, yb);
  };
  if (g.roof === 'shed') slab(-e, plateL - e * k, W + e, plateR + e * k);
  else { slabCut(-e, plateL - e * k, W / 2, peakY); slabCut(W + e, plateL - e * k, W / 2, peakY); }
  // solar panels on the roof
  if (o.power !== 'shore') {
    const n = Math.min(r.solar.panels, r.solar.fitOnRoof);
    const pw = 3.6, pl = 5.6; let placed = 0;
    const zA = g.roof === 'shed' ? 0.5 : W / 2 + 0.6, zB = g.roof === 'shed' ? W - 0.5 : W + e - 0.4;
    for (let x = 0.5; x + pw < g.roofEnd && placed < n; x += pw + 0.2) {
      if (dormer && x < dormer.x1 + 0.5 && x + pw > dormer.x0 - 0.5) continue;
      const za = zA, zb = Math.min(zB, za + pl * (g.roof === 'shed' ? 1 : 1) / Math.sqrt(1 + k * k));
      const ya = roofY(za) + t + 0.15, yb = (g.roof === 'shed' ? roofY(zb) : roofY(zb)) + t + 0.15;
      M.quad([x, ya, za], [x, yb, zb], [x + pw, yb, zb], [x + pw, ya, za], COL.solar);
      M.solarPanels.push({ x0: x, x1: x + pw, z0: Math.min(za, zb), z1: Math.max(za, zb) });
      placed++;
    }
  }
  // dormers: framed face with a real window opening, cheeks and a low roof
  if (dormer) {
    const l = dormer.loft, dx0 = dormer.x0, dx1 = dormer.x1, dh = 3.2;
    const dzIn = dh / k; // where the dormer roof meets the main roof
    M.dormerRanges.push([dx0 - 0.5, dx1 + 0.5]);
    const win = ops.find(p => p.dormer);
    const wa = win ? win.x - win.w / 2 : dx0 + 1, wb = win ? win.x + win.w / 2 : dx1 - 1;
    [['L', -1], ['R', 1]].forEach(([side, dir]) => {
      const zw = side === 'L' ? 0 : W, zo = zw + dir * T;
      const zz = (a, b) => [Math.min(a, b), Math.max(a, b)];
      const [fz0, fz1] = zz(zw, zo);
      M.box(dx0, plateL, fz0, wa, plateL + dh, fz1, siding);               // face left of window
      M.box(wb, plateL, fz0, dx1, plateL + dh, fz1, siding);               // face right of window
      M.box(wa, plateL, fz0, wb, plateL + 0.6, fz1, siding);               // below window
      M.box(wa, plateL + 2.6, fz0, wb, plateL + dh, fz1, siding);          // above window
      if (getAsset('window')) M.asset(wa - 0.55 > dx0 && wb + 0.55 < dx1 ? 'window' : 'window_slim', [(wa + wb) / 2, plateL + 0.6, zo], side === 'L' ? Math.PI : 0, { x: [-(wb - wa) / 2, (wb - wa) / 2], y: [0, 2] });
      else M.pane([wa, plateL + 0.6, zw + dir * T / 2], [wb, plateL + 0.6, zw + dir * T / 2], [wb, plateL + 2.6, zw + dir * T / 2], [wa, plateL + 2.6, zw + dir * T / 2]);
      const [cz0, cz1] = zz(zo, zw - dir * dzIn);
      [dx0 - 0.3, dx1].forEach(x => M.box(x, plateL, cz0, x + 0.3, plateL + dh, cz1, COL.pine)); // cheeks
      const [rz0, rz1] = zz(zo - dir * -0.4 * -1 + dir * 0.4, zw - dir * dzIn);
      M.box(dx0 - 0.5, plateL + dh, Math.min(rz0, rz1), dx1 + 0.5, plateL + dh + 0.35, Math.max(rz0, rz1), COL.roof, false);
      M.box(dx0 - 0.3, plateL + dh - 0.05, Math.min(rz0, rz1), dx1 + 0.3, plateL + dh, Math.max(rz0, rz1), COL.ceiling, false);
    });
    M.dormerHole = { x0: dx0 - 0.3, x1: dx1 + 0.3, zIn: dzIn };
  }

  // --- interior partitions
  g.segments.forEach((seg, i) => {
    if (i === 0) return;
    const prev = g.segments[i - 1];
    const walled = ['bath', 'bedroom', 'gooseneck'].some(tp => seg.rooms.some(rm => rm.type === tp) || prev.rooms.some(rm => rm.type === tp));
    if (!walled || (seg.type === 'gooseneck' && prev.type !== 'bath')) return;
    const x = seg.x0, top = Math.min(F + 7.5, F + CONST.loftDeck - 0.45);
    const fullTop = g.lofts.some(l => x >= l.x0 - 0.1 && x <= l.x1 + 0.1) ? F + CONST.loftDeck - 0.45 : top;
    interiorBox(x - 0.2, F, 0.5 + 2.4, x + 0.2, fullTop, W, COL.pine);
    interiorBox(x - 0.2, F + 6.67, 0.5, x + 0.2, fullTop, 0.5 + 2.4, COL.pine);
    interiorBox(x - 0.2, F, 0, x + 0.2, fullTop, 0.5, COL.pine);
  });
  g.segments.forEach(seg => {
    if (seg.rooms.length < 2) return;
    const underLoft = g.lofts.some(l => seg.x1 > l.x0 + 0.1 && seg.x0 < l.x1 - 0.1);
    const top = underLoft ? F + CONST.loftDeck - 0.45 : F + 7.5; // never poke through a loft deck
    seg.rooms.slice(1).forEach(rm => interiorBox(seg.x0, F, rm.y0 - 0.2, seg.x1 - 2.6, top, rm.y0 + 0.2, COL.pine));
  });

  // --- lofts, stairs, ladders
  const LD = F + CONST.loftDeck;
  g.lofts.forEach((l, idx) => {
    const roofMin = g.roof === 'aframe' ? (zz) => roofY(zz) : null;
    let [za, zb] = roofRangeAtHeight(LD + (roofMin ? 0.5 : 0));
    if (roofMin) { // A-frame: deck only where there's headroom > 0.5
      za = Math.max(za, 0);
    }
    if (zb - za > 0.5) interiorBox(l.x0, LD - 0.45, za, l.x1, LD, zb, COL.loft);
    { // mattresses, pillows toward the end wall
      const loftBed = (x0, z0, x1, z1) => place('loft_bed', x0, LD, z0, x1, z1, l.end === 'rear' ? Math.PI / 2 : -Math.PI / 2) ||
        interiorBox(x0, LD, z0, x1, LD + 0.45, z1, COL.bed);
      const bx = l.end === 'rear' ? l.x0 + 0.9 : l.x1 - 7.5; // keep clear of the end-wall egress window
      if (l.bunks) [0, 7].forEach(off => { const xx = l.end === 'rear' ? bx + off : bx - off; if (Math.abs(xx - (l.end === 'rear' ? l.x0 : l.x1)) + 6.6 < l.len) [[0.3, 3.5], [W - 3.5, W - 0.3]].forEach(([a, b]) => loftBed(xx, a, xx + 6.5, b)); });
      else { const bw = Math.min(5, zb - za - 1); loftBed(bx, W / 2 - bw / 2, bx + 6.6, W / 2 + bw / 2); }
    }
    const edge = l.end === 'rear' ? l.x1 : l.x0;
    const rx = l.end === 'rear' ? edge - 0.15 : edge + 0.15;
    const stair = !!g.stairs && idx === 0;
    // rail with opening for stairs/ladder
    const gap0 = stair ? 0 : W * 0.35, gap1 = stair ? 2.3 : W * 0.65;
    interiorBox(rx - 0.08, LD, Math.max(za, gap1), rx + 0.08, LD + 3, zb, COL.rail);
    if (gap0 > za) interiorBox(rx - 0.08, LD, za, rx + 0.08, LD + 3, gap0, COL.rail);
    if (stair) {
      const dir = l.end === 'rear' ? 1 : -1, n = 8, rise = CONST.loftDeck / n, tread = 0.85;
      for (let s = 0; s < n - 1; s++) {
        const xa = edge + dir * (n - 1 - s) * tread, xb = xa + dir * tread;
        interiorBox(xa, F, 0.15, xb, F + rise * (s + 1), 2.3, COL.stair);
      }
    } else {
      const lx = edge + (l.end === 'rear' ? 1.6 : -1.6);
      [W * 0.38, W * 0.62].forEach(zz => M.box(lx - 0.1, F, zz - 0.08, lx + 0.1, LD + 3, zz + 0.08, COL.rail, false));
      for (let y = F + 1; y < LD + 2.5; y += 1) M.box(lx - 0.08, y, W * 0.38, lx + 0.08, y + 0.12, W * 0.62, COL.rail, false);
      M.ladders.push([Math.min(lx, edge) - 0.9, F, W * 0.33, Math.max(lx, edge) + 0.9, LD + 0.3, W * 0.67]);
    }
  });

  // --- furniture / fixtures
  g.segments.forEach(seg => seg.rooms.forEach(room => fixtures(M, g, seg, room, F, interiorBox, roofLimit, place, o)));
  // propane cylinders on the tongue / beside house
  if (o.heater === 'propane' || o.cooktop === 'propane' || o.waterHeater === 'propane-tankless') {
    const px = g.trailer && !g.gooseneck ? L + 1.2 : L + 1, py = g.trailer && !g.gooseneck ? g.base : 0;
    [W / 2 - 0.8, W / 2 + 0.2].forEach(z => place('propane', px, py, z, px + 0.9, z + 0.9, 0, { solid: true, interior: false }) ||
      M.box(px, py, z, px + 0.9, py + 2.0, z + 0.9, COL.propane));
  }
  // electrical panel
  interiorBox(1, F + 3.5, 0.02, 2, F + 5.5, 0.32, COL.panel, false);

  // spawn just inside the door, facing into the house
  const door = ops.find(p => p.kind === 'door');
  let spawn;
  if (door.wall === 'L') spawn = { x: door.x, z: 2.4, yaw: Math.PI / 2 };
  else spawn = { x: Li - 2.6, z: W / 2, yaw: Math.PI };
  spawn.y = F;
  // nudge the spawn to the nearest open floor spot (furniture can sit where the door leads)
  const free = (x, z) => x > 0.8 && x < Li - 0.8 && z > 0.8 && z < W - 0.8 &&
    !M.colliders.some(b => x + 0.8 > b[0] && x - 0.8 < b[3] && z + 0.8 > b[2] && z - 0.8 < b[5] && F + 0.02 + 5.8 > b[1] && F + 0.02 < b[4]);
  if (!free(spawn.x, spawn.z)) {
    search: for (let rr = 0.5; rr < 12; rr += 0.5) for (let a = 0; a < 16; a++) {
      const x = spawn.x + Math.cos(a * Math.PI / 8) * rr, z = spawn.z + Math.sin(a * Math.PI / 8) * rr;
      if (free(x, z)) { spawn.x = x; spawn.z = z; break search; }
    }
  }
  return { mesh: M, spawn, floorY: F, bounds: [L, W, peakY] };
}

// trapezoid prism between x1..x2 over z a..b, bottom y0, top ya (at a) → yb (at b)
function this_prism(M, P, x1, x2, a, b, y0, ya, yb, col) {
  if (ya - y0 < 0.01 && yb - y0 < 0.01) return;
  const A1 = P(x1, a, y0), B1 = P(x1, b, y0), C1 = P(x1, b, yb), D1 = P(x1, a, ya);
  const A2 = P(x2, a, y0), B2 = P(x2, b, y0), C2 = P(x2, b, yb), D2 = P(x2, a, ya);
  M.quad(A1, B1, C1, D1, col); M.quad(A2, D2, C2, B2, col);
  M.quad(D1, C1, C2, D2, col); M.quad(A1, A2, B2, B1, col);
  M.quad(A1, D1, D2, A2, col); M.quad(B1, B2, C2, C1, col);
}

function fixtures(M, g, seg, room, F, box, roofLimit, place, opts) {
  const roomAbove = (y0, za, zb) => roofLimit(Math.min(za, zb), Math.max(za, zb)) - y0;
  const x0 = seg.x0, x1 = seg.x1, z0 = room.y0, z1 = room.y1, rw = x1 - x0;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const base = room.type === 'gooseneck' ? F + g.gooseneck.raise : F;
  const kitchenZ1 = g.roof === 'aframe' ? cz + Math.min(1, (z1 - z0) / 2) : z1;
  const upperZ1 = g.roof === 'aframe' ? cz + Math.min(0.55, (z1 - z0) / 2) : z1;
  switch (room.type) {
    case 'kitchen': {
      const run = rw - 2.3;
      const sinkX = x0 + 1.4, sinkZ = kitchenZ1 - 1.05;
      const sinkPlaced = run > 2.4 && place('sink', sinkX - 0.8, base + 3.05, sinkZ - 0.65, sinkX + 0.8, sinkZ + 0.65, Math.PI, { interior: false });
      if (sinkPlaced) {
        // cabinet and counter with a cut-out for the basin (faucet side toward the wall)
        const hx0 = sinkX - 0.74, hx1 = sinkX + 0.74, hz0 = sinkZ - 0.6, hz1 = sinkZ + 0.5;
        const holed = (y0, y1, za, zb, xa, col, under) => {
          box(xa, y0, za, hx0, y1, zb, col, false); box(hx1, y0, za, x0 + run, y1, zb, col, false);
          box(hx0, y0, za, hx1, y1, hz0, col, false); box(hx0, y0, hz1, hx1, y1, zb, col, false);
          if (under > y0) box(hx0, y0, hz0, hx1, under, hz1, col, false);
        };
        holed(base, base + 2.9, kitchenZ1 - 2, kitchenZ1 - 0.05, x0 + 0.05, COL.cabinet, base + 2.4);
        holed(base + 2.9, base + 3.05, kitchenZ1 - 2.1, kitchenZ1, x0, COL.counter, 0);
        M.colliders.push([x0, base, kitchenZ1 - 2.1, x0 + run, base + 3.05, kitchenZ1]);
      } else {
        box(x0 + 0.05, base, kitchenZ1 - 2, x0 + run, base + 2.9, kitchenZ1 - 0.05, COL.cabinet);
        box(x0, base + 2.9, kitchenZ1 - 2.1, x0 + run, base + 3.05, kitchenZ1, COL.counter);
        box(x0 + 0.6, base + 2.95, kitchenZ1 - 1.7, x0 + 2.2, base + 3.07, kitchenZ1 - 0.4, COL.steel, false);
      }
      const cookX = x0 + Math.min(run - 2.2, 3);
      if (!place(opts.cooktop === 'induction' ? 'cooktop_induction' : 'cooktop_gas', cookX, base + 3.05, kitchenZ1 - 1.8, cookX + 2, kitchenZ1 - 0.3, Math.PI))
        box(cookX, base + 3.05, kitchenZ1 - 1.8, cookX + 2, base + 3.1, kitchenZ1 - 0.3, hex('#222222'), false);
      for (let x = x0 + 0.25; x < x0 + run - 0.1; x += 1.25) {
        box(x, base + 0.12, kitchenZ1 - 2.08, Math.min(x + 1.1, x0 + run - 0.05), base + 2.78, kitchenZ1 - 2.02, TRIM, false);
        box(x + 0.4, base + 2.15, kitchenZ1 - 2.16, x + 0.78, base + 2.21, kitchenZ1 - 2.02, COL.hardware, false);
      }
      box(x0 + 0.25, base + 3.25, kitchenZ1 - 0.09, x0 + run, base + 3.42, kitchenZ1 - 0.03, COL.counter, false);
      { // upper cabinets, skipping any window over the counter
        const wins = g.openings.filter(o => o.wall === 'R' && o.kind === 'window' && o.x + o.w / 2 > x0 && o.x - o.w / 2 < x0 + run).map(o => [o.x - o.w / 2 - 0.15, o.x + o.w / 2 + 0.15]).sort((a, b) => a[0] - b[0]);
        let ux = x0 + 0.05;
        for (const [a, b] of wins) { if (a - ux > 0.8) box(ux, base + 4.6, upperZ1 - 1.1, a, base + 6.6, upperZ1 - 0.05, COL.cabinet); ux = Math.max(ux, b); }
        if (x0 + run - ux > 0.8) box(ux, base + 4.6, upperZ1 - 1.1, x0 + run, base + 6.6, upperZ1 - 0.05, COL.cabinet);
      }
      if (!place('fridge', x1 - 2.2, base, kitchenZ1 - 2.2, x1 - 0.05, kitchenZ1 - 0.05, Math.PI, { solid: true })) {
        box(x1 - 2.2, base, kitchenZ1 - 2.2, x1 - 0.05, base + 5.4, kitchenZ1 - 0.05, COL.fridge);
        box(x1 - 2.05, base + 0.35, kitchenZ1 - 2.23, x1 - 0.2, base + 5.2, kitchenZ1 - 2.17, TRIM, false);
        box(x1 - 0.55, base + 2.9, kitchenZ1 - 2.3, x1 - 0.45, base + 4.5, kitchenZ1 - 2.17, COL.hardware, false);
      }
      if (z1 - z0 >= 9 && !(g.stairs && g.stairs.x1 > x0 && g.stairs.x0 < x1)) { box(x0, base, z0 + 2, x0 + Math.min(4, rw - 1), base + 2.9, z0 + 4, COL.cabinet); box(x0, base + 2.9, z0 + 1.9, x0 + Math.min(4, rw - 1), base + 3.05, z0 + 4.1, COL.counter); }
      break;
    }
    case 'bath': {
      const sh = Math.min(2.67, rw - 0.3, (z1 - z0) / 2);
      const showerZ1 = g.roof === 'aframe' ? cz + sh / 2 : z1 - 0.1, showerZ0 = showerZ1 - sh;
      const showerTop = Math.min(base + 6.5, roofLimit(showerZ0, showerZ1));
      box(x0 + 0.1, base, showerZ0, x0 + sh + 0.1, base + 0.3, showerZ1, COL.shower);
      box(x0 + 0.1, base, showerZ1 - 0.05, x0 + sh + 0.1, showerTop, showerZ1, COL.shower);
      const glassTop = Math.min(base + 6.3, roofLimit(showerZ0, showerZ1));
      if (glassTop > base + 0.3) M.pane([x0 + sh + 0.1, base + 0.3, showerZ0], [x0 + sh + 0.1, base + 0.3, showerZ1], [x0 + sh + 0.1, glassTop, showerZ1], [x0 + sh + 0.1, glassTop, showerZ0]);
      const toiletZ1 = g.roof === 'aframe' ? cz + 1.1 : z1 - 0.1;
      const tx = Math.min(x1 - 1.2, x0 + sh + 1.3);
      if (!place('toilet', tx - 0.7, base, toiletZ1 - 2.2, tx + 0.7, toiletZ1, Math.PI, { solid: true, collideH: 1.4 }))
        box(tx - 0.7, base, toiletZ1 - 2.2, tx + 0.7, base + 1.4, toiletZ1, COL.white);
      if (z1 - z0 > 5 && !place('vanity', x0 + 0.15, base, z0 + 2.2, x0 + 1.85, z0 + 3.7, Math.PI / 2, { solid: true, collideH: 2.9 })) {
        box(x0 + 0.15, base, z0 + 2.2, x0 + 1.85, base + 2.8, z0 + 3.7, COL.cabinet); box(x0 + 0.15, base + 2.8, z0 + 2.2, x0 + 1.85, base + 2.9, z0 + 3.7, COL.white);
      }
      { // shower valve and head on the back wall of the stall
        const sx = x0 + 0.1 + sh / 2, room = roofLimit(showerZ1 - 1.05, showerZ1) - base;
        if (room > 4.5) {
          const top = Math.min(6.5, room);
          M.asset('shower_set', [sx, base, showerZ1 - 0.05], Math.PI, { x: [-Math.min(0.4, sh / 2 - 0.1), Math.min(0.4, sh / 2 - 0.1)], y: [0, top] });
          M.interiorBounds.push([sx - 0.4, base, showerZ1 - 1.05, sx + 0.4, base + top, showerZ1 - 0.05]);
        }
      }
      break;
    }
    case 'living': {
      const frontDoor = seg.index === g.segments.length - 1 && g.openings.some(o => o.wall === 'front' && o.sill < 4);
      const sw = Math.min(6, rw - (frontDoor ? 2 : 1));
      const cx = frontDoor ? x0 + 0.5 + sw / 2 : (x0 + x1) / 2;
      if (sw > 3) {
        // sofa floats ~1 ft off the wall so it never sits in front of the glass
        const sx0 = cx - sw / 2, sx1 = cx + sw / 2, sz0 = z1 - 3.6, sz1 = z1 - 1.0;
        if (place('sofa', sx0, base, sz0, sx1, sz1, Math.PI)) {
          place('coffee_table', cx - 1.2, base, z1 - 5.4, cx + 1.2, z1 - 4.2, 0);
          box(cx - 2.5, base, z1 - 6.6, cx + 2.5, base + 0.03, z1 - 3.0, COL.rug, false);
          break;
        }
        box(sx0 + 0.2, base + 0.25, sz0 + 0.2, sx1 - 0.2, base + 0.8, sz1 - 0.35, COL.sofa, false);
        box(sx0 + 0.2, base + 0.8, sz1 - 0.7, sx1 - 0.2, base + 2.25, sz1 - 0.35, COL.sofa, false);
        box(sx0, base + 0.55, sz0 + 0.15, sx1, base + 1.35, sz0 + 0.55, COL.sofaSeat, false);
        const cushionW = Math.min(2.1, (sw - 0.4) / 2);
        for (let i = 0; i < 2; i++) {
          const x = sx0 + 0.2 + i * (cushionW + 0.1);
          box(x, base + 0.8, sz0 + 0.2, x + cushionW, base + 1.05, sz0 + 1.85, COL.sofaSeat, false);
          box(x, base + 1.0, sz1 - 0.8, x + cushionW, base + 2.0, sz1 - 0.6, COL.sofaSeat, false);
        }
        for (const x of [sx0 + 0.3, sx1 - 0.55]) for (const z of [sz0 + 0.3, sz1 - 0.55])
          box(x, base, z, x + 0.25, base + 0.45, z + 0.25, COL.woodDark, false);
        box(cx - 1.2, base + 1.1, z1 - 5.4, cx + 1.2, base + 1.25, z1 - 4.2, COL.table, false);
        for (const x of [cx - 1, cx + 0.8]) for (const z of [z1 - 5.2, z1 - 4.5])
          box(x, base, z, x + 0.2, base + 1.1, z + 0.2, COL.woodDark, false);
        box(cx - 2.5, base, z1 - 6.6, cx + 2.5, base + 0.03, z1 - 3.0, COL.rug, false);
      }
      break;
    }
    case 'bedroom': case 'gooseneck': {
      const bw = room.bed === 'king' && z1 - z0 >= 8 ? 6.33 : z1 - z0 >= 7.5 ? 5 : 4.5, bl = Math.min(6.67, rw - 0.4);
      const bx0 = x1 - bl - 0.2, bx1 = x1 - 0.2, bz0 = cz - bw / 2, bz1 = cz + bw / 2;
      { // headboard against the end wall; a low platform bed where the roof is too low for one
        const hx1 = x1 - 0.3, hx0 = Math.max(x0 + 0.1, hx1 - bl);
        const name = roomAbove(base, bz0, bz1) >= 3.9 ? 'bed' : 'loft_bed';
        if (place(name, hx0, base, bz0, hx1, bz1, -Math.PI / 2)) break;
      }
      box(bx0 + 0.2, base, bz0 + 0.15, bx1 - 0.2, base + 0.65, bz1 - 0.15, COL.woodDark, false);
      box(bx0, base + 0.6, bz0, bx1, base + 1.0, bz1, COL.bed, false);
      box(bx0 + 0.12, base + 1.0, bz0 + 0.12, bx1 - 0.12, base + 1.2, bz1 - 0.12, COL.pillow, false);
      box(bx0 + 0.12, base + 1.2, bz0 + 0.12, bx1 - 0.12, base + 1.35, cz, hex('#829db2'), false);
      box(bx0 + 0.12, base + 1.2, cz, bx1 - 0.12, base + 1.35, bz1 - 0.12, hex('#829db2'), false);
      box(x1 - 1.6, base + 1.35, bz0 + 0.3, x1 - 0.4, base + 1.65, bz1 - 0.3, COL.pillow, false);
      break;
    }
    case 'laundry':
      if (!place('washer', x0 + 0.3, base, z1 - 2.5, x0 + 2.5, z1 - 0.3, Math.PI, { solid: true }))
        box(x0 + 0.3, base, z1 - 2.5, x0 + 2.5, base + 2.8, z1 - 0.3, COL.white);
      break;
    case 'pantry': [1.5, 3, 4.5, 6].forEach(h => box(x0 + 0.3, base + h, z1 - 1.3, x1 - 0.3, base + h + 0.08, z1 - 0.1, COL.counter, false)); break;
    case 'closet': box(x0 + 0.3, base + 5.5, z1 - 1.1, x1 - 0.3, base + 5.6, z1 - 0.9, COL.steel, false); break;
  }
}

// ---------------------------------------------------------------------------
// Renderer + controller
const VS = `attribute vec3 p; attribute vec3 n; attribute vec3 c; uniform mat4 mvp; uniform vec3 eye;
varying vec3 vc; varying vec3 vn; varying float vd;
void main(){ gl_Position = mvp*vec4(p,1.0); vc=c; vn=n; vd=length(p-eye); }`;
const FS = `precision mediump float; varying vec3 vc; varying vec3 vn; varying float vd; uniform float alpha; uniform vec3 sky;
void main(){ vec3 L=normalize(vec3(0.45,0.85,0.3)); float d=abs(dot(normalize(vn),L));
 float hemi=0.55+0.25*vn.y; vec3 col=vc*(hemi+0.45*d); float f=clamp((vd-60.0)/140.0,0.0,1.0);
 gl_FragColor=vec4(mix(col,sky,f),alpha); }`;

function mat4Perspective(fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
  return [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0];
}
function mat4LookDir(eye, yaw, pitch) {
  const fx = Math.cos(pitch) * Math.cos(yaw), fy = Math.sin(pitch), fz = Math.cos(pitch) * Math.sin(yaw);
  // right = f × up
  let rx = -fz, ry = 0, rz = fx; const rl = Math.hypot(rx, rz) || 1; rx /= rl; rz /= rl;
  const ux = ry * fz - rz * fy, uy = rz * fx - rx * fz, uz = rx * fy - ry * fx;
  return [rx, ux, -fx, 0, ry, uy, -fy, 0, rz, uz, -fz, 0,
    -(rx * eye[0] + ry * eye[1] + rz * eye[2]), -(ux * eye[0] + uy * eye[1] + uz * eye[2]), (fx * eye[0] + fy * eye[1] + fz * eye[2]), 1];
}
function mul(a, b) { const o = new Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s; } return o; }

export class Walkthrough {
  constructor(canvas, hud) {
    this.canvas = canvas; this.hud = hud;
    const gl = canvas.getContext('webgl', { antialias: true });
    if (!gl) throw new Error('WebGL is not available in this browser.');
    this.gl = gl;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
    this.prog = prog;
    this.loc = { p: gl.getAttribLocation(prog, 'p'), n: gl.getAttribLocation(prog, 'n'), c: gl.getAttribLocation(prog, 'c'), mvp: gl.getUniformLocation(prog, 'mvp'), eye: gl.getUniformLocation(prog, 'eye'), alpha: gl.getUniformLocation(prog, 'alpha'), sky: gl.getUniformLocation(prog, 'sky') };
    this.keys = {}; this.running = false; this.fly = false;
    this.player = { x: 0, y: 0, z: 0, vy: 0, yaw: 0, pitch: 0, onGround: false };
    this._bind();
  }
  load(r) {
    const { mesh, spawn, floorY } = buildHouse(r);
    const gl = this.gl;
    const up = (arr) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW); return { b, n: arr.length / 9 }; };
    if (this.buf) { gl.deleteBuffer(this.buf.b); gl.deleteBuffer(this.gbuf.b); }
    this.buf = up(mesh.v); this.gbuf = up(mesh.glass);
    this.colliders = mesh.colliders; this.ladders = mesh.ladders; this.floorY = floorY;
    this.spawn = spawn; this.respawn();
    this.r = r;
  }
  respawn() { const s = this.spawn; Object.assign(this.player, { x: s.x, y: s.y + 0.01, z: s.z, vy: 0, yaw: s.yaw, pitch: -0.05 }); this.fly = false; }
  setView(name) {
    const g = this.r.g, p = this.player;
    if (name === 'outside') { this.fly = true; Object.assign(p, { x: g.L * 0.5, y: g.floorZ + 4, z: -g.L * 0.9 - 8, yaw: Math.PI / 2, pitch: -0.12, vy: 0 }); }
    if (name === 'aerial') { this.fly = true; Object.assign(p, { x: -g.L * 0.4, y: g.totalHeight + 14, z: -g.W * 2.2, yaw: Math.atan2(g.W * 2.7, g.L * 0.9), pitch: -0.45, vy: 0 }); }
    if (name === 'inside') this.respawn();
  }
  _bind() {
    const c = this.canvas;
    this._kd = e => { if (!this.running) return; this.keys[e.code] = true; if (e.code === 'KeyF') this.fly = !this.fly; if (e.code === 'KeyR') this.respawn(); if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault(); };
    this._ku = e => { this.keys[e.code] = false; };
    this._mm = e => {
      const locked = document.pointerLockElement === c;
      if (!locked && !this.dragging) return;
      const p = this.player;
      p.yaw += e.movementX * 0.0025; p.pitch = Math.max(-1.5, Math.min(1.5, p.pitch - e.movementY * 0.0025));
    };
    c.addEventListener('click', () => { if (c.requestPointerLock) c.requestPointerLock(); });
    c.addEventListener('mousedown', () => { this.dragging = true; });
    window.addEventListener('mouseup', () => { this.dragging = false; });
    window.addEventListener('keydown', this._kd); window.addEventListener('keyup', this._ku);
    document.addEventListener('mousemove', this._mm);
  }
  start() { if (this.running) return; this.running = true; this.last = performance.now(); const loop = t => { if (!this.running) return; this._step(Math.min(0.05, (t - this.last) / 1000)); this.last = t; this._draw(); this.raf = requestAnimationFrame(loop); }; this.raf = requestAnimationFrame(loop); }
  stop() { this.running = false; cancelAnimationFrame(this.raf); this.keys = {}; if (document.pointerLockElement === this.canvas) document.exitPointerLock(); }

  _hits(x, y, z, rad, h) {
    for (const b of this.colliders) {
      if (x + rad > b[0] && x - rad < b[3] && z + rad > b[2] && z - rad < b[5] && y + h > b[1] && y < b[4]) return b;
    }
    return null;
  }
  _support(x, y, z, rad) { // highest surface under the player within step range
    let best = 0;
    for (const b of this.colliders) if (x + rad > b[0] && x - rad < b[3] && z + rad > b[2] && z - rad < b[5] && b[4] <= y + 0.05 && b[4] > best) best = b[4];
    return best;
  }
  _step(dt) {
    const p = this.player, k = this.keys, rad = 0.75;
    const sneak = k.ShiftLeft || k.ShiftRight;
    const height = sneak && !this.fly ? 5.0 : 5.8, eye = height - 0.4;
    let speed = this.fly ? 18 : (k.ControlLeft || k.ControlRight ? 13 : sneak ? 3.5 : 8.5);
    let fwd = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0);
    let str = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0);
    const cy = Math.cos(p.yaw), sy = Math.sin(p.yaw);
    let dx = (cy * fwd - sy * str), dz = (sy * fwd + cy * str); const dl = Math.hypot(dx, dz);
    if (dl > 0) { dx = dx / dl * speed * dt; dz = dz / dl * speed * dt; }
    const step = 1.15;
    const tryMove = (nx, nz) => {
      const b = this._hits(nx, p.y, nz, rad, height);
      if (!b) return true;
      // auto step-up (stairs)
      if (!this.fly && b[4] - p.y <= step && !this._hits(nx, b[4] + 0.01, nz, rad, height)) { p.y = b[4] + 0.01; return true; }
      return false;
    };
    if (tryMove(p.x + dx, p.z)) p.x += dx;
    if (tryMove(p.x, p.z + dz)) p.z += dz;
    const onLadder = this.ladders.some(b => p.x > b[0] && p.x < b[3] && p.z > b[2] && p.z < b[5] && p.y >= b[1] - 0.1 && p.y < b[4]);
    if (this.fly) {
      const v = ((k.Space ? 1 : 0) - (sneak ? 1 : 0)) * speed * dt;
      if (!this._hits(p.x, p.y + v, p.z, rad, height)) p.y += v;
      p.y = Math.max(0, p.y); p.vy = 0;
    } else if (onLadder && (k.KeyW || k.Space)) {
      p.vy = 0; const ny = p.y + 4.5 * dt; if (!this._hits(p.x, ny, p.z, rad * 0.5, height)) p.y = ny;
    } else {
      p.vy -= 32 * dt; // ft/s²
      if (k.Space && p.onGround) { p.vy = 9.2; p.onGround = false; } // ~1.3 ft jump, like a block
      const ny = p.y + p.vy * dt;
      const sup = this._support(p.x, p.y, p.z, rad * 0.9);
      if (ny <= sup) { p.y = sup; p.vy = 0; p.onGround = true; }
      else { const hb = this._hits(p.x, ny, p.z, rad * 0.9, height); if (hb && p.vy > 0) { p.vy = 0; } else p.y = ny; p.onGround = false; }
      if (onLadder && sneak) p.vy = Math.max(p.vy, 0);
    }
    this.eye = [p.x, p.y + eye, p.z];
    if (this.hud) this._hud(onLadder);
  }
  _hud(onLadder) {
    const p = this.player, g = this.r && this.r.g;
    if (!g) return;
    const fx = p.x, fz = p.z;
    let where = 'Outside';
    if (fx >= 0 && fx <= g.Li && fz >= 0 && fz <= g.W) {
      const loft = g.lofts.find(l => fx >= l.x0 && fx <= l.x1 && p.y > g.floorZ + CONST.loftDeck - 0.6);
      if (loft) where = loft.name;
      else { const seg = g.segments.find(s => fx >= s.x0 && fx <= s.x1); const rm = seg && (seg.rooms.find(r => fz >= r.y0 && fz <= r.y1) || seg.rooms[0]); where = rm ? ({ living: 'Living room', kitchen: 'Kitchen', bath: 'Bathroom', bedroom: 'Bedroom', gooseneck: 'Gooseneck bedroom', laundry: 'Laundry', closet: 'Closet' }[rm.type] || rm.type) : 'Inside'; }
    } else if (g.porch && fx > g.Li && fx <= g.L && fz >= 0 && fz <= g.W) where = 'Porch';
    const t = `${where}${this.fly ? ' · FLY' : ''}${onLadder ? ' · ladder (hold W)' : ''} · eye ${(this.eye[1] - g.floorZ).toFixed(1)} ft above floor`;
    if (t !== this._lastHud) { this.hud.textContent = t; this._lastHud = t; }
  }
  _draw() {
    const gl = this.gl, c = this.canvas;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.floor(c.clientWidth * dpr), h = Math.floor(c.clientHeight * dpr);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    gl.viewport(0, 0, w, h);
    const sky = [0.72, 0.84, 0.94];
    gl.clearColor(sky[0], sky[1], sky[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    gl.useProgram(this.prog);
    const proj = mat4Perspective(1.22, w / h, 0.1, 400);
    const view = mat4LookDir(this.eye || [0, 5, 0], this.player.yaw, this.player.pitch);
    gl.uniformMatrix4fv(this.loc.mvp, false, new Float32Array(mul(proj, view)));
    gl.uniform3fv(this.loc.eye, this.eye || [0, 5, 0]);
    gl.uniform3fv(this.loc.sky, sky);
    const drawBuf = (buf, alpha) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, buf.b);
      const st = 36;
      gl.enableVertexAttribArray(this.loc.p); gl.vertexAttribPointer(this.loc.p, 3, gl.FLOAT, false, st, 0);
      gl.enableVertexAttribArray(this.loc.n); gl.vertexAttribPointer(this.loc.n, 3, gl.FLOAT, false, st, 12);
      gl.enableVertexAttribArray(this.loc.c); gl.vertexAttribPointer(this.loc.c, 3, gl.FLOAT, false, st, 24);
      gl.uniform1f(this.loc.alpha, alpha);
      gl.drawArrays(gl.TRIANGLES, 0, buf.n);
    };
    drawBuf(this.buf, 1);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    drawBuf(this.gbuf, 0.35);
    gl.depthMask(true); gl.disable(gl.BLEND);
  }
}

export class HousePreview {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl', { antialias: true, alpha: false });
    if (!gl) throw new Error('WebGL is not available in this browser.');
    this.gl = gl;
    const shader = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, shader(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    this.prog = prog;
    this.loc = {
      p: gl.getAttribLocation(prog, 'p'), n: gl.getAttribLocation(prog, 'n'), c: gl.getAttribLocation(prog, 'c'),
      mvp: gl.getUniformLocation(prog, 'mvp'), eye: gl.getUniformLocation(prog, 'eye'),
      alpha: gl.getUniformLocation(prog, 'alpha'), sky: gl.getUniformLocation(prog, 'sky'),
    };
    this.azimuth = -0.42;
    this.elevation = 0.15;
    this._bind();
  }
  _bind() {
    const c = this.canvas;
    this._down = e => { this.dragging = true; this.lastX = e.clientX; this.lastY = e.clientY; c.setPointerCapture(e.pointerId); c.classList.add('dragging'); };
    this._move = e => {
      if (!this.dragging) return;
      this.azimuth -= (e.clientX - this.lastX) * 0.008;
      this.elevation = Math.max(0.06, Math.min(0.8, this.elevation + (e.clientY - this.lastY) * 0.004));
      this.lastX = e.clientX; this.lastY = e.clientY;
      this.draw();
    };
    this._up = () => { this.dragging = false; c.classList.remove('dragging'); };
    this._wheel = e => {
      e.preventDefault();
      const maxSize = Math.max(this.r.g.L, this.r.g.totalHeight);
      this.distance = Math.max(maxSize * 0.72, Math.min(maxSize * 2.8, this.distance * Math.exp(e.deltaY * 0.001)));
      this.zoomed = true;
      this.draw();
    };
    c.addEventListener('pointerdown', this._down);
    c.addEventListener('pointermove', this._move);
    c.addEventListener('pointerup', this._up);
    c.addEventListener('pointercancel', this._up);
    c.addEventListener('wheel', this._wheel, { passive: false });
    this.resizeObserver = new ResizeObserver(() => this.draw());
    this.resizeObserver.observe(c);
  }
  load(r) {
    this.r = r;
    const { mesh } = buildHouse(r), gl = this.gl;
    if (this.buf) { gl.deleteBuffer(this.buf.b); gl.deleteBuffer(this.gbuf.b); }
    const upload = arr => {
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW);
      return { b, n: arr.length / 9 };
    };
    this.buf = upload(mesh.v);
    this.gbuf = upload(mesh.glass);
    const g = r.g;
    const modelChanged = this.modelId !== r.design.modelId;
    if (modelChanged) { this.zoomed = false; this.azimuth = -0.42; this.elevation = 0.15; }
    this.modelId = r.design.modelId;
    this.target = [g.Li * 0.52, g.floorZ + (g.totalHeight - g.floorZ) * 0.48, g.W / 2];
    const maxSize = Math.max(g.L, g.totalHeight);
    if (!this.zoomed) this.distance = maxSize * 1.4 + 5;
    this.distance = Math.max(maxSize * 0.72, Math.min(maxSize * 2.8, this.distance));
    this.draw();
  }
  draw() {
    if (!this.r || !this.buf) return;
    const gl = this.gl, c = this.canvas, dpr = Math.min(1.75, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.floor(c.clientWidth * dpr)), h = Math.max(1, Math.floor(c.clientHeight * dpr));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    gl.viewport(0, 0, w, h);
    const sky = [0.78, 0.86, 0.91];
    gl.clearColor(sky[0], sky[1], sky[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.useProgram(this.prog);
    const horizontal = this.distance * Math.cos(this.elevation);
    const eye = [
      this.target[0] + Math.cos(this.azimuth) * horizontal,
      this.target[1] + Math.sin(this.elevation) * this.distance,
      this.target[2] + Math.sin(this.azimuth) * horizontal,
    ];
    const dx = this.target[0] - eye[0], dy = this.target[1] - eye[1], dz = this.target[2] - eye[2];
    const view = mat4LookDir(eye, Math.atan2(dz, dx), Math.atan2(dy, Math.hypot(dx, dz)));
    const proj = mat4Perspective(0.82, w / h, 0.1, 400);
    gl.uniformMatrix4fv(this.loc.mvp, false, new Float32Array(mul(proj, view)));
    gl.uniform3fv(this.loc.eye, eye);
    gl.uniform3fv(this.loc.sky, sky);
    const drawBuf = (buf, alpha) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, buf.b);
      gl.enableVertexAttribArray(this.loc.p); gl.vertexAttribPointer(this.loc.p, 3, gl.FLOAT, false, 36, 0);
      gl.enableVertexAttribArray(this.loc.n); gl.vertexAttribPointer(this.loc.n, 3, gl.FLOAT, false, 36, 12);
      gl.enableVertexAttribArray(this.loc.c); gl.vertexAttribPointer(this.loc.c, 3, gl.FLOAT, false, 36, 24);
      gl.uniform1f(this.loc.alpha, alpha);
      gl.drawArrays(gl.TRIANGLES, 0, buf.n);
    };
    drawBuf(this.buf, 1);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    drawBuf(this.gbuf, 0.38);
    gl.depthMask(true); gl.disable(gl.BLEND);
  }
  dispose() {
    const gl = this.gl, c = this.canvas;
    c.removeEventListener('pointerdown', this._down);
    c.removeEventListener('pointermove', this._move);
    c.removeEventListener('pointerup', this._up);
    c.removeEventListener('pointercancel', this._up);
    c.removeEventListener('wheel', this._wheel);
    this.resizeObserver.disconnect();
    if (this.buf) { gl.deleteBuffer(this.buf.b); gl.deleteBuffer(this.gbuf.b); }
    gl.deleteProgram(this.prog);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
