// TinyCrafter — design engine.
// Pure functions: design + prices -> geometry, loads, power sizing, circuits,
// materials, weight, code checks and build instructions.
// Runs in the browser and in Node (for tests).
import { getModel } from './models.js';
import { DEFAULT_PRICES } from './prices.js';

const ceil = Math.ceil, round = Math.round, max = Math.max, min = Math.min;
const r1 = v => Math.round(v * 10) / 10;
export const ftIn = ft => {
  const neg = ft < 0; ft = Math.abs(ft);
  let f = Math.floor(ft), i = Math.round((ft - f) * 12);
  if (i === 12) { f += 1; i = 0; }
  return `${neg ? '-' : ''}${f}'${i ? ` ${i}"` : ''}`;
};

export const CONST = {
  trailerDeck: 1.75,      // drop-axle deck height above road (ft)
  trailerFloor: 0.4,      // floor system on a trailer (ft)
  pierHeight: 2.0,        // foundation: grade to bottom of beams
  foundationFloor: 0.85,  // beams + joists + subfloor
  roofAssembly: 0.6,      // rafter heel + sheathing + roofing
  loftDeck: 6.75,         // top of loft deck above subfloor (gives ~6'3" below)
  maxRoadHeight: 13.5,
  maxRoadWidth: 8.5,
  studOC: 16, rafterOC: 24, joistOC: 16,
  panelWatts: 410, panelArea: 21,   // sf incl. spacing
  batteryModuleKwh: 5.12,
  axleRating: 7000,
};

// ---------------------------------------------------------------------------
// Geometry
export function resolveGeometry(design) {
  const m = getModel(design.modelId);
  const o = design.options;
  const f = o.foundation;
  const trailer = f === 'trailer';
  const L = +design.length, W = +design.width, H = +design.wallHeight, pitch = +design.pitch;
  const porch = Math.max(0, Math.min(+(o.porch ?? m.porch) || 0, 8, L - 10));
  const Li = L - porch;
  const eave = m.eave[f];
  const roof = m.roof;
  const slope = Math.sqrt(1 + (pitch / 12) ** 2);
  const rise = roof === 'shed' ? W * pitch / 12 : (W / 2) * pitch / 12;
  const base = trailer ? CONST.trailerDeck : CONST.pierHeight;
  const floorSys = trailer ? CONST.trailerFloor : CONST.foundationFloor;
  const floorZ = base + floorSys;                     // subfloor height above grade
  const totalHeight = floorZ + H + rise + CONST.roofAssembly;
  const overallWidth = W + 2 * eave;
  const roofStart = -eave;
  const roofEnd = roof === 'aframe' ? Li + eave : L + eave;
  const roofLen = roofEnd - roofStart;
  const run = roof === 'shed' ? W + 2 * eave : W / 2 + eave;
  const span = roof === 'shed' ? W : W / 2;           // structural horizontal span
  const rafterLen = run * slope;
  const roofArea = roof === 'shed' ? roofLen * run * slope : 2 * roofLen * run * slope;
  const ceilingArea = roof === 'shed' ? Li * W * slope : Li * W * slope;
  const peakInterior = H + rise - CONST.roofAssembly; // above subfloor

  // Layout
  const fixed = m.layout.reduce((s, sg) => s + (sg.len === 'flex' ? 0 : sg.len), 0);
  const flex = Li - fixed;
  let x = 0;
  const segments = m.layout.map((sg, i) => {
    const len = sg.len === 'flex' ? flex : sg.len;
    const seg = { ...sg, index: i, len, x0: x, x1: x + len };
    x += len;
    seg.rooms = (sg.split && W >= 11)
      ? (() => { let y = 0; return sg.split.map(s => { const r = { type: s.type, label: s.label, bed: s.bed || sg.bed, y0: y, y1: y + W * s.frac }; y = r.y1; return r; }); })()
      : [{ type: sg.type, label: sg.label, bed: sg.bed, y0: 0, y1: W }];
    return seg;
  });

  const gooseneck = m.gooseneck ? { x0: Li - m.gooseneck, x1: Li, raise: 3.25 } : null;

  const loftsAllowed = !m.loftsOn || m.loftsOn.includes(f);
  const lofts = (o.lofts === false || !loftsAllowed ? [] : m.lofts).map(l => {
    const len = Math.min(l.len, Li * 0.6);
    const x0 = l.from !== undefined ? l.from : Li - l.fromEnd - len;
    return { name: l.name, bunks: !!l.bunks, x0, x1: x0 + len, len, area: len * W, end: l.from !== undefined ? 'rear' : 'front' };
  });
  const loftArea = lofts.reduce((s, l) => s + l.area, 0);
  let loftHeadroom = peakInterior - CONST.loftDeck;
  if (roof === 'aframe') loftHeadroom = peakInterior - CONST.loftDeck; // at ridge, narrows quickly
  const dormerHeadroom = m.dormers ? Math.min(peakInterior - CONST.loftDeck, loftHeadroom + 1.5) + 0 : null;

  const geom = {
    model: m, trailer, foundation: f, L, W, H, pitch, porch, Li, eave, roof, slope, rise, span,
    frontSlider: trailer ? m.door.style === 'sliding' : (o.frontSlider ?? m.door.style === 'sliding'),
    base, floorSys, floorZ, totalHeight, overallWidth, roofStart, roofEnd, roofLen, run, rafterLen, roofArea, ceilingArea,
    peakInterior, segments, flex, gooseneck, lofts, loftArea, loftHeadroom,
    glazing: o.glazing || m.glazing || 'standard',
    dormers: !!m.dormers, dormerHeadroom: m.dormers ? Math.max(loftHeadroom, 4.75) : null,
    underLoftClear: CONST.loftDeck - 0.45,
    floorArea: Li * W,
  };
  // storage stairs along the L wall from the edge of the first loft (houses ≥ 22 ft)
  geom.stairs = null;
  if (lofts.length && Li >= 22) {
    const l = lofts[0], run = 8 * 0.85; // 7 treads + landing at 0.85 ft
    geom.stairs = l.end === 'rear' ? { x0: l.x1, x1: l.x1 + run, dir: 1 } : { x0: l.x0 - run, x1: l.x0, dir: -1 };
  }
  geom.openings = computeOpenings(geom, m);
  geom.frontSlider = geom.openings.some(p => p.wall === 'front' && p.style === 'sliding');
  geom.wall = wallAreas(geom);
  return geom;
}

function computeOpenings(g, m) {
  const ops = [];
  const isA = g.roof === 'aframe';
  const add = (o) => ops.push(o);
  const win = (wall, x, w, h, sill, label, extra = {}) => add({ kind: 'window', wall, x, w, h, sill, label, ...extra });
  const doorSeg = g.frontSlider ? -1 : m.door.segment;
  const hi = (g.glazing || m.glazing) === 'high';
  g.segments.forEach((s, i) => {
    const c = (s.x0 + s.x1) / 2;
    const fits = w => s.len >= w + 1;
    const hasDoor = doorSeg === i;
    let dx = c;
    if (hasDoor && g.stairs && dx + 1.34 > g.stairs.x0 - 0.3 && dx - 1.34 < g.stairs.x1 + 0.3) {
      dx = g.stairs.dir > 0 ? g.stairs.x1 + 1.9 : g.stairs.x0 - 1.9; // keep the door clear of the stairs
      dx = Math.min(Math.max(dx, s.x0 + 1.5), s.x1 - 1.5);
    }
    if (hasDoor) add({ kind: 'door', wall: 'L', x: dx, w: 2.67, h: 6.67, sill: 0, label: 'Entry door 32"' });
    if (isA) return; // A-frame has no real side walls
    const fz = s.type === 'gooseneck' ? g.gooseneck.raise : 0;
    switch (s.type) {
      case 'living':
        if (hi) { // oversized windows
          const n = Math.max(1, Math.floor(s.len / 3.8));
          for (let k = 0; k < n; k++) win('R', s.x0 + (k + 0.5) * s.len / n, 3, 5, 1.5, '36x60');
          if (!hasDoor) for (let k = 0; k < Math.max(1, n - 1); k++) win('L', s.x0 + (k + 0.5) * s.len / Math.max(1, n - 1), 3, 5, 1.5, '36x60');
          else win('L', s.x0 + s.len * 0.2, 2.5, 5, 1.5, '30x60');
          break;
        }
        if (s.len >= 9) { win('R', s.x0 + s.len / 3, 2.5, 4, 2.5, '30x48'); win('R', s.x0 + 2 * s.len / 3, 2.5, 4, 2.5, '30x48'); }
        else if (fits(2.5)) win('R', c, 2.5, 4, 2.5, '30x48');
        if (!hasDoor && fits(2.5)) win('L', c, 2.5, 4, 2.5, '30x48');
        else if (hasDoor && s.len >= 8) win('L', s.x0 + s.len * 0.2, 2, 3, 3, '24x36');
        break;
      case 'kitchen': {
        const run = s.len - 2.3, kw = Math.min(hi ? 4 : 3, run - 1);
        if (kw >= 2) win('R', s.x0 + run / 2, kw, 2.5, 3.75, `${Math.round(kw * 12)}x30`);
        break;
      }
      case 'bath':
        if (!hasDoor && fits(2)) win('L', s.x0 + Math.min(1.75, s.len / 2), 2, 2, 5, '24x24 obscure');
        break;
      case 'bedroom':
        if (hi && s.len >= 9) { [0.3, 0.7].forEach(f => { win('L', s.x0 + s.len * f, 3, 4, 2.5, '36x48', { egress: f === 0.3 }); win('R', s.x0 + s.len * f, 3, 4, 2.5, '36x48'); }); }
        else if (fits(3)) { win('L', c, 3, 3.5, 2.5, '36x42 egress', { egress: true }); win('R', c, 3, 3.5, 2.5, '36x42 egress', { egress: true }); }
        break;
      case 'gooseneck':
        if (fits(2)) { win('L', c, 2, 2.5, fz + 2.4, '24x30'); win('R', c, 2, 2.5, fz + 2.4, '24x30'); }
        break;
    }
  });
  // End walls. 'rear' measured from L side (y), 'front' at x = Li.
  const rearSeg = g.segments[0], frontSeg = g.segments[g.segments.length - 1];
  const loftRear = g.lofts.find(l => l.end === 'rear'), loftFront = g.lofts.find(l => l.end === 'front');
  const W = g.W;
  const endWin = (wall, seg) => {
    const t = seg.type;
    if (t === 'living' && hi && W >= 10) [0.22, 0.5, 0.78].forEach(f => win(wall, W * f, 2.5, 5, 1.5, '30x60'));
    else if (t === 'living') win(wall, W / 2, isA ? 5 : 3, isA ? 5 : 4, 2, isA ? '60x60' : '36x48');
    else if (t === 'bedroom') win(wall, W / 2, hi ? 4 : 3, 3.5, 2.5, hi ? '48x42 egress' : '36x42 egress', { egress: true });
    else if (t === 'gooseneck') win(wall, W / 2, 2.5, 2.5, g.gooseneck.raise + 2.5, '30x30');
    else if (t === 'bath') { // beside the toilet, clear of the shower (which sits in the far corner of the bath)
      const br = seg.rooms.find(r => r.type === 'bath') || seg.rooms[0];
      const yy = g.roof === 'aframe'
        ? br.y1 - 1.5
        : Math.min(br.y0 + 1.6, br.y1 - Math.min(2.67, (br.y1 - br.y0) / 2) - 1.4);
      if (yy > br.y0 + 1) win(wall, yy, 2, 2, 5, '24x24 obscure');
    }
  };
  endWin('rear', rearSeg);
  if (g.frontSlider || m.door.porch || m.door.end === 'front') {
    const sliding = g.frontSlider;
    const height = 6.67;
    const clearanceRun = sliding ? Math.max(0, (height + 0.25 - g.H) / (g.pitch / 12)) : 0;
    const width = sliding ? Math.min(6, Math.max(2, Math.floor((W - 2 * clearanceRun) * 4) / 4)) : 3;
    const roofTop = Math.min(endWallTop(g, W / 2 - width / 2), endWallTop(g, W / 2 + width / 2)) - 0.25;
    const sill = sliding && g.gooseneck ? g.gooseneck.raise : 0;
    const loftLimit = sliding && loftFront ? CONST.loftDeck - 0.5 : Infinity;
    const doorHeight = sliding ? Math.min(height, roofTop - sill, loftLimit - sill) : height;
    add({ kind: 'door', wall: 'front', x: W / 2, w: width, h: doorHeight, sill, label: sliding ? `${ftIn(width)} sliding glass door` : 'Entry door 36"', ...(sliding ? { style: 'sliding' } : {}) });
    if (W >= 10) { win('front', W * 0.18, 2, 4, 2.5, '24x48'); win('front', W * 0.82, 2, 4, 2.5, '24x48'); }
  } else endWin('front', frontSeg);
  const loftWinSill = CONST.loftDeck + 1;
  const lwx = g.roof === 'shed' ? W * 0.72 : W / 2;
  if (loftRear) win('rear', lwx, 2, 2, loftWinSill, '24x24 loft egress', { loft: true });
  if (loftFront) win('front', lwx, 2, 2, loftWinSill, '24x24 loft egress', { loft: true });
  if (g.dormers && loftRear) {
    win('L', loftRear.x0 + loftRear.len / 2, 3, 2, g.H + 0.3, 'Dormer 36x24', { dormer: true });
    win('R', loftRear.x0 + loftRear.len / 2, 3, 2, g.H + 0.3, 'Dormer 36x24', { dormer: true });
  }
  return fixOpenings(g, ops);
}

// Make every opening physically buildable: keep windows off partitions, stairs,
// loft decks, the roof line and each other.
export function endWallTop(g, y) { // inside height of an end wall at distance y from the L wall
  if (g.roof === 'shed') return g.H + (y / g.W) * g.rise;
  return g.H + (1 - Math.abs(y - g.W / 2) / (g.W / 2)) * g.rise;
}
function fixOpenings(g, ops) {
  const under = CONST.loftDeck - 0.45 - 0.2;            // max head height under a loft
  const bounds = g.segments.slice(1).map(s => s.x0);
  const out = [];
  for (const o0 of ops) {
    const o = { ...o0 };
    if (o.kind === 'door' && (o.wall === 'L' || o.wall === 'R')) o.x = Math.min(Math.max(o.x, 0.6 + o.w / 2), g.Li - 0.6 - o.w / 2);
    if (o.kind === 'window' && !o.dormer) {
      if (o.wall === 'L' || o.wall === 'R') {
        // keep clear of house corners and interior partitions
        const seg = g.segments.find(s => o.x >= s.x0 && o.x <= s.x1) || g.segments[0];
        const lo = Math.max(0.6, seg.x0 + 0.4), hi = Math.min(g.Li - 0.6, seg.x1 - 0.4);
        if (hi - lo < o.w) { o.w = Math.floor((hi - lo) * 4) / 4; if (o.w < 1.5) continue; }
        o.x = Math.min(Math.max(o.x, lo + o.w / 2), hi - o.w / 2);
        const wallRoom = o.wall === 'L' ? seg.rooms[0] : seg.rooms[seg.rooms.length - 1];
        if (['closet', 'pantry', 'laundry'].includes(wallRoom.type)) continue;
        if (o.wall === 'L' && g.stairs && o.x + o.w / 2 > g.stairs.x0 - 0.3 && o.x - o.w / 2 < g.stairs.x1 + 0.3) continue;
        const loftOver = g.lofts.some(l => o.x + o.w / 2 > l.x0 && o.x - o.w / 2 < l.x1);
        if (loftOver && o.sill + o.h > under) { o.h = Math.min(o.h, under - 1.5); o.sill = under - o.h; }
        if (o.sill + o.h > g.H - 0.5) { o.h = Math.min(o.h, g.H - 0.5 - 1.5); o.sill = Math.min(o.sill, g.H - 0.5 - o.h); }
      } else {
        // end walls: stay under the roof line and clear of the loft deck
        const top = Math.min(endWallTop(g, o.x - o.w / 2), endWallTop(g, o.x + o.w / 2)) - 0.5;
        o.x = Math.min(Math.max(o.x, 0.6 + o.w / 2), g.W - 0.6 - o.w / 2);
        const loftHere = g.lofts.some(l => l.end === o.wall);
        if (o.loft) {
          o.sill = CONST.loftDeck + 0.5;
          o.h = Math.min(o.h, top - o.sill);
          if (o.h < 1.25) continue;
        } else {
          const maxTop = Math.min(top, loftHere ? under : top);
          if (o.sill + o.h > maxTop) { o.h = Math.min(o.h, maxTop - 1.5); o.sill = maxTop - o.h; }
          if (o.h < 1.25) continue;
        }
      }
      o.label = o.label.replace(/^\d+x\d+/, `${Math.round(o.w * 12)}x${Math.round(o.h * 12)}`);
    }
    // no overlaps with doors or other windows on the same wall
    const clash = out.find(p => p.wall === o.wall && Math.abs(p.x - o.x) < (p.w + o.w) / 2 + 0.35 &&
      !(p.sill >= o.sill + o.h || o.sill >= p.sill + p.h));
    if (clash) { if (o.kind === 'door' && clash.kind === 'window') out.splice(out.indexOf(clash), 1, o); continue; }
    out.push(o);
  }
  return out;
}

function wallAreas(g) {
  const { Li, W, H, rise, roof } = g;
  let side, ends;
  if (roof === 'shed') { side = Li * H + Li * (H + rise); ends = 2 * W * (H + rise / 2); }
  else { side = 2 * Li * H; ends = 2 * (W * H + W * rise / 2); }
  const dormer = g.dormers ? 2 * 30 : 0;
  const gross = side + ends + dormer;
  const open = g.openings.reduce((s, o) => s + o.w * o.h, 0);
  const perimeterOpen = g.openings.reduce((s, o) => s + 2 * (o.w + o.h), 0);
  return { side, ends, dormer, gross, open, net: gross - open, perimeterOpen };
}

// ---------------------------------------------------------------------------
// Thermal and electrical loads
const CLIMATE = {
  mild:     { dT: 35, cop: 2.8, wallIn: 2.5, roofIn: 4,   floorIn: 3,   label: 'Mild' },
  moderate: { dT: 55, cop: 2.5, wallIn: 3,   roofIn: 5,   floorIn: 4,   label: 'Moderate' },
  cold:     { dT: 70, cop: 2.1, wallIn: 3.5, roofIn: 5.5, floorIn: 5,   label: 'Cold' },
  verycold: { dT: 85, cop: 1.8, wallIn: 3.5, roofIn: 5.5, floorIn: 5.5, label: 'Very cold' },
};

function rafterSize(g) {
  const s = g.roof === 'aframe' ? g.span + 2 : g.span;
  return s <= 10 ? '2x6' : s <= 13 ? '2x8' : '2x10';
}
const depthIn = { '2x6': 5.5, '2x8': 7.25, '2x10': 9.25 };

export function thermal(g, o) {
  const c = CLIMATE[o.climate] || CLIMATE.moderate;
  const rs = rafterSize(g);
  let Rw, Rr, Rf;
  if (o.insulation === 'sprayfoam') {
    Rw = 6.5 * c.wallIn * 0.75; Rr = 6.5 * Math.min(c.roofIn, depthIn[rs] - 0.5) * 0.85; Rf = 6.5 * c.floorIn * 0.85;
  } else {
    Rw = 15 * 0.75; Rr = (depthIn[rs] >= 7.25 ? 30 : 23) * 0.85; Rf = 23 * 0.85;
  }
  const winA = g.wall.open;
  const UA = g.wall.net / Rw + g.ceilingArea / Rr + g.floorArea / Rf + winA * 0.3;
  const volume = g.floorArea * (g.H + g.rise / 2);
  const infil = 0.018 * volume * 0.5;
  const peakBtu = (UA + infil) * c.dT;
  const dailyBtu = peakBtu * 24 * 0.55;
  return { climate: c, Rw: r1(Rw), Rr: r1(Rr), Rf: r1(Rf), UA: r1(UA), peakBtu: round(peakBtu), dailyBtu: round(dailyBtu), rafter: rs, volume: round(volume) };
}

function pickSize(v, sizes) { return sizes.find(s => s >= v) || sizes[sizes.length - 1]; }

export function loads(g, o, th) {
  const items = [];
  const add = (name, w, h, opts = {}) => items.push({ name, watts: w, hours: h, wh: round(w * h), ...opts });
  const hasLaundry = g.segments.some(s => s.rooms.some(r => r.type === 'laundry'));
  add('LED lighting', 60, 3);
  add('Electronics (laptop, TV, router, phones)', 150, 4);
  add('Ventilation (ERV + bath fan)', 22, 24);
  if (o.water !== 'city') add('12 V water pump', 60, 1);
  if (o.fridge === 'dc') add('12 V DC fridge', 45, 8, { dc: true }); else add('120 V apartment fridge', 110, 8);
  add('Countertop appliances (microwave, kettle)', 1200, 0.4, { peak: 1200 });
  add('Range hood', 60, 0.5);
  if (o.cooktop === 'induction') add('Induction cooktop', 1800, 0.8, { peak: 1800 });
  const wh = o.waterHeater;
  if (wh === 'propane-tankless') add('Tankless water heater ignition/fan', 40, 0.5);
  if (wh === 'electric-tank') add('Electric mini-tank water heater', 1440, 1.3, { peak: 1440 });
  if (wh === 'electric-tankless') add('Electric tankless water heater (13 kW)', 13000, 0.4, { peak: 13000, v240: true });
  let heater;
  const need = th.peakBtu * 1.15;
  if (o.heater === 'propane') {
    const btu = pickSize(need, [8000, 10000, 15000, 20000, 30000]);
    heater = { type: 'propane', btu, label: `${(btu / 1000)}k BTU propane direct-vent furnace` };
    add('Propane furnace blower', 35, 6);
  } else if (o.heater === 'minisplit') {
    const btu = pickSize(need, [9000, 12000, 18000, 24000]);
    const runW = btu * 0.085; // ~ watts at full output
    heater = { type: 'minisplit', btu, label: `${btu / 1000}k BTU mini-split heat pump`, v240: btu > 9000 };
    add(`Mini-split heating (design month, COP ${th.climate.cop})`, round(th.dailyBtu / 3.412 / th.climate.cop / 24), 24, { peak: round(runW), v240: btu > 9000 });
  } else {
    const watts = Math.max(1500, ceil(need / 3.412 / 500) * 500);
    heater = { type: 'electric', watts, count: watts > 4000 ? 2 : 1, label: `${(watts / 1000).toFixed(1)} kW electric wall heat`, v240: true };
    add('Electric resistance heat (design month)', round(th.dailyBtu / 3.412 / 24), 24, { peak: watts, v240: true });
  }
  if (hasLaundry) add('Washer/dryer combo', 1000, 0.6, { peak: 1000 });
  const dailyWh = items.reduce((s, i) => s + i.wh, 0);
  const peaks = items.filter(i => i.peak).map(i => i.peak).sort((a, b) => b - a);
  // diversity: base 900 W + largest load + 60% of the rest
  const peakW = round(900 + (peaks[0] || 0) + peaks.slice(1).reduce((s, p) => s + p * 0.6, 0));
  const needs240 = items.some(i => i.v240) || (heater.v240);
  return { items, dailyWh, peakW, needs240, heater };
}

export function solarSizing(g, o, ld) {
  const psh = Math.max(1, +o.sunHours || 4), days = Math.max(0.5, +o.autonomyDays || 2);
  const arrayW = ld.dailyWh / (psh * 0.75);
  const panels = Math.max(2, ceil(arrayW / CONST.panelWatts));
  const usableRoof = g.roof === 'shed' ? g.roofLen * g.run * g.slope * 0.8 : g.roofLen * g.run * g.slope * 0.8; // one slope
  const fitOnRoof = Math.floor(usableRoof / CONST.panelArea);
  const batteryKwh = ld.dailyWh * days / 1000 / 0.9;
  const modules = Math.max(o.power === 'solar' ? 2 : 1, ceil(batteryKwh / CONST.batteryModuleKwh));
  const invNeed = ld.peakW * 1.15;
  let inverter = invNeed <= 3000 && !ld.needs240 ? 3000 : invNeed <= 6000 ? 6000 : 12000;
  const inverterKey = { 3000: 'inv_3k', 6000: 'inv_6k', 12000: 'inv_12k' }[inverter];
  const overInverter = invNeed > 12000;
  return {
    psh, days, arrayW: round(arrayW), panels, arrayKw: r1(panels * CONST.panelWatts / 1000), fitOnRoof,
    groundMount: panels > fitOnRoof, batteryKwh: r1(batteryKwh), modules, storedKwh: r1(modules * CONST.batteryModuleKwh),
    inverter, inverterKey, overInverter, splitPhase: inverter >= 6000,
    dailyProductionKwh: r1(panels * CONST.panelWatts * psh * 0.75 / 1000),
  };
}

export function shoreSizing(o, ld) {
  const svc = o.shoreService;
  const cap = { '30A': 3600, '50A': 12000, '100A': 24000 }[svc];
  return { service: svc, capacityW: cap, usableW: cap * 0.8, ok: ld.peakW <= cap * 0.8, needs240Fail: svc === '30A' && ld.needs240 };
}

// ---------------------------------------------------------------------------
// Circuits
export function circuits(g, o, ld) {
  const run = Math.round(Math.min(g.Li, 32) * 0.8 + 15);
  const c = [];
  const add = (name, volts, amps, wire, extra = {}) => c.push({ name, volts, amps, wire, poles: volts === 240 ? 2 : 1, length: run, ...extra });
  add('Lighting, fans, smoke/CO (AFCI)', 120, 15, '14/2');
  if (g.Li > 24) add('Lighting zone 2 (AFCI)', 120, 15, '14/2');
  for (let i = 0; i < ceil(g.Li / 14); i++) add(`General receptacles ${i + 1} (AFCI)`, 120, 20, '12/2');
  add('Kitchen countertop A (GFCI)', 120, 20, '12/2', { gfci: true });
  if (g.Li >= 18) add('Kitchen countertop B (GFCI)', 120, 20, '12/2', { gfci: true });
  add('Bathroom (GFCI)', 120, 20, '12/2', { gfci: true });
  add('Exterior receptacle (GFCI, WR)', 120, 20, '12/2', { gfci: true });
  if (o.fridge === 'ac') add('Refrigerator', 120, 20, '12/2');
  if (o.cooktop === 'induction') add('Induction cooktop', 120, 20, '12/2');
  if (o.waterHeater === 'electric-tank') add('Water heater (6 gal)', 120, 20, '12/2');
  if (o.waterHeater === 'electric-tankless') add('Tankless water heater 13 kW', 240, 70, '4 AWG Cu', { heavy: true });
  if (ld.heater.type === 'minisplit') add(`Mini-split ${ld.heater.btu / 1000}k`, ld.heater.v240 ? 240 : 120, 20, ld.heater.v240 ? '12/2 (240 V)' : '12/2');
  if (ld.heater.type === 'electric') for (let i = 0; i < ld.heater.count; i++) add(`Electric wall heater ${i + 1}`, 240, 20, '12/2 (240 V)');
  if (g.segments.some(s => s.rooms.some(r => r.type === 'laundry'))) add('Washer/dryer combo', 120, 20, '12/2');
  const poles = c.reduce((s, x) => s + x.poles, 0);
  const spaces = poles <= 12 ? 12 : poles <= 20 ? 20 : 30;
  return { list: c, poles, spaces, run };
}

// ---------------------------------------------------------------------------
// Weight
export function weight(g, o, sol) {
  const area = g.L * g.W;
  const parts = [];
  const add = (n, lb) => parts.push({ name: n, lb: round(lb) });
  add('Shell: framing, sheathing, roofing, siding', area * 22);
  add('Insulation, interior finish, flooring', area * 9 + g.loftArea * 6);
  add('Kitchen, bath, appliances, fixtures', 900);
  if (o.water !== 'city') add('Fresh water tank (full, 46 gal)', 46 * 8.34 + 40);
  if (o.power !== 'shore') add('Batteries + inverter + panels', sol.modules * 105 + 70 + sol.panels * 48);
  if (o.heater === 'propane' || o.cooktop === 'propane' || o.waterHeater === 'propane-tankless') add('Propane (2 × 30 lb full)', 110);
  if (g.trailer) add('Trailer', g.L * 135 + (g.gooseneck ? 800 : 0));
  const gross = parts.reduce((s, p) => s + p.lb, 0);
  const axles = g.trailer ? Math.max(2, ceil(gross * 1.15 / CONST.axleRating)) : 0;
  let tow = '';
  if (g.trailer) {
    if (g.gooseneck) tow = 'Gooseneck hitch: 3/4-ton (2500/250) minimum; 1-ton (3500/350) dually recommended';
    else if (gross <= 10000) tow = '3/4-ton (2500/250) pickup with weight-distribution hitch';
    else if (gross <= 14000) tow = '1-ton (3500/350) pickup, dually recommended';
    else tow = 'Heavy-duty / commercial truck. Check whether a CDL is required (GCWR over 26,001 lb).';
  }
  return { parts, gross, axles, tongue: g.trailer && !g.gooseneck ? round(gross * 0.12) : 0, tow };
}

// ---------------------------------------------------------------------------
// Materials
function lumberKey(size, len) {
  const tbl = {
    '2x4': [[8, 'lum_2x4_stud'], [12, 'lum_2x4_12'], [16, 'lum_2x4_16']],
    '2x6': [[10, 'lum_2x6_10'], [12, 'lum_2x6_12'], [16, 'lum_2x6_16'], [20, 'lum_2x6_20']],
    '2x8': [[12, 'lum_2x8_12'], [16, 'lum_2x8_16'], [20, 'lum_2x8_20']],
    '2x10': [[12, 'lum_2x10_12'], [16, 'lum_2x10_16'], [20, 'lum_2x10_20']],
  }[size];
  const hit = tbl.find(([l]) => len <= l);
  return hit ? { key: hit[1], pieces: 1 } : { key: tbl[tbl.length - 1][1], pieces: ceil(len / tbl[tbl.length - 1][0]) };
}

export function materials(g, o, ld, sol, circ, wt, th, prices) {
  const P = { ...DEFAULT_PRICES, ...(prices || {}) };
  const lines = [];
  const add = (cat, key, qty, note = '') => {
    qty = Math.max(0, Math.ceil(qty * 100) / 100);
    if (!qty) return;
    const p = P[key] || { label: key, unit: 'ea', price: 0 };
    const existing = lines.find(l => l.key === key && l.cat === cat && l.note === note);
    if (existing) { existing.qty += qty; existing.total = existing.qty * existing.price; return; }
    lines.push({ cat, key, item: p.label, unit: p.unit, qty, price: p.price, total: qty * p.price, note });
  };
  const { L, W, H, Li, rise, porch } = g;
  const nWin = g.openings.filter(x => x.kind === 'window').length;
  const nDoor = g.openings.filter(x => x.kind === 'door').length;

  // --- Trailer / foundation
  if (g.trailer) {
    const deck = g.gooseneck ? L - g.model.gooseneck : L;
    add('Trailer & foundation', 'trailer_base', deck, `${deck} ft deck, ${W >= 8.5 ? '8.5' : W} ft wide, ${wt.axles} axles`);
    if (g.gooseneck) add('Trailer & foundation', 'trailer_gooseneck', 1);
    if (wt.axles > 2) add('Trailer & foundation', 'trailer_axle_extra', wt.axles - 2, 'For estimated weight');
    add('Trailer & foundation', 'trailer_tiedown', ceil(Li / 4) * 2 + 4, 'Every 4 ft each side + corners');
    add('Trailer & foundation', 'underbelly_flashing', Li * W);
  } else {
    const lines_ = W <= 10 ? 2 : 3;
    const perLine = ceil(L / 6) + 1;
    const piers = lines_ * perLine;
    add('Trailer & foundation', 'pier_footing', piers, `${lines_} beam lines × ${perLine} piers at ≤ 6 ft`);
    add('Trailer & foundation', 'pier_post', piers);
    add('Trailer & foundation', 'beam_2x10', lines_ * 2 * ceil(L / 16), 'Doubled 2x10 PT beams');
    add('Trailer & foundation', 'anchor_strap', piers);
  }
  // --- Floor
  const fj = g.trailer ? '2x6' : '2x8';
  const joists = ceil(Li * 12 / CONST.joistOC) + 1;
  const jk = lumberKey(fj, W);
  add('Floor framing', jk.key, joists * jk.pieces, `${fj} floor joists @ 16" o.c. (${joists})`);
  add('Floor framing', lumberKey(fj, 16).key, ceil(2 * Li / 16) + 1, 'Rim joists');
  if (g.gooseneck) add('Floor framing', 'lum_2x6_12', ceil(g.model.gooseneck * 12 / 16) + 6, 'Gooseneck raised platform + step');
  add('Floor framing', 'subfloor_34', ceil(Li * W / 32 * 1.1));
  if (porch) {
    add('Porch', 'decking', porch * W * 12 / 5.5 * 1.1, `${porch} ft porch`);
    add('Porch', 'lum_2x6_pt_12', ceil(porch * 12 / 16) + 3, 'Porch joists + rims');
    add('Porch', 'pier_post', 2, 'Porch roof posts');
    if (!g.trailer) add('Porch', 'pier_footing', 2);
    if (g.frontSlider) {
      const stairWidth = Math.min(3.25, W - 1.5);
      add('Porch', 'porch_guardrail', 2 * porch + W - stairWidth, '36 in. perimeter rail, stair opening on the left');
      add('Porch', 'porch_steps', 1, 'Pressure-treated front steps');
    }
  }
  // --- Walls
  const studKey = H <= 8.05 ? 'lum_2x4_stud' : H <= 9.05 ? 'lum_2x4_stud9' : 'lum_2x4_12';
  const sidePer = ceil(Li * 12 / CONST.studOC) + 1;
  const endPer = ceil(W * 12 / CONST.studOC) + 1;
  let studs, tallStuds = 0;
  if (H < 4) { // knee walls (A-frame)
    studs = 0; tallStuds = ceil((2 * sidePer) / Math.floor(12 / Math.max(H, 1)));
  } else if (g.roof === 'shed') {
    studs = sidePer + 8 + 5 * (nWin + nDoor);
    tallStuds = sidePer + 2 * endPer; // high wall + trapezoid ends
  } else {
    studs = 2 * sidePer + 2 * endPer + 8 + 5 * (nWin + nDoor);
    tallStuds = ceil(2 * endPer / (rise / 2 < 6 ? 2 : 1)); // gable end studs from 12s
  }
  if (g.roof === 'aframe') { tallStuds += 2 * endPer + 5 * (nWin + nDoor); }
  add('Wall framing', studKey, studs, `2x4 studs @ 16" o.c. (wall height ${ftIn(H)})`);
  add('Wall framing', 'lum_2x4_12', tallStuds, 'Gable/high-wall studs, cut to length');
  const perim = 2 * Li + 2 * W;
  add('Wall framing', 'lum_2x4_16', ceil(3 * perim / 16 * 1.1), 'Bottom plate + double top plate');
  const hdr = g.openings.reduce((s, x) => s + (x.w + 0.5) * 2, 0);
  add('Wall framing', 'lum_2x8_12', ceil(hdr / 12), 'Doubled 2x8 headers over openings');
  const partitions = g.segments.filter(s => ['bath', 'bedroom'].includes(s.type)).length;
  add('Wall framing', 'lum_2x4_stud', partitions * (endPer + 4), `${partitions} interior partition wall(s)`);
  add('Wall framing', 'lum_2x4_16', partitions * 2);
  // --- Lofts
  g.lofts.forEach(l => {
    const lj = ceil(l.len * 12 / 16) + 1;
    add('Loft framing', lumberKey('2x6', W).key, lj, `${l.name}: 2x6 joists @ 16" (${lj})`);
    add('Loft framing', 'lum_2x6_16', ceil(2 * l.len / 16), `${l.name}: ledgers / rim`);
    add('Loft framing', 'ply_34', ceil(l.area / 32 * 1.1), `${l.name} deck`);
    add('Interior', 'loft_rail', W, `${l.name} guard rail`);
  });
  if (g.lofts.length) {
    add('Interior', g.stairs ? 'storage_stairs' : 'ladder', 1, 'Access to main loft');
    if (g.lofts.length > 1) add('Interior', 'ladder', g.lofts.length - 1, 'Access to second loft');
  }
  // --- Roof
  const rs = th.rafter;
  const bays = ceil(g.roofLen * 12 / CONST.rafterOC) + 1;
  const rafters = g.roof === 'shed' ? bays : bays * 2;
  const rk = lumberKey(rs, g.rafterLen);
  add('Roof framing', rk.key, rafters * rk.pieces, `${rafters} ${rs} rafters @ 24" o.c., ${ftIn(g.rafterLen)} long`);
  if (g.roof !== 'shed') {
    const ridgeSize = rs === '2x6' ? '2x8' : rs === '2x8' ? '2x10' : '2x10';
    add('Roof framing', lumberKey(ridgeSize, 16).key, ceil(g.roofLen / 16), `${ridgeSize} ridge board`);
    add('Roof framing', 'lum_2x4_12', ceil(bays / 2), 'Collar ties (every other pair)');
  }
  add('Roof framing', 'hurricane_tie', rafters);
  if (g.dormers) add('Roof framing', 'dormer_kit', 2, 'Shed dormers each side of loft');
  add('Roofing', 'roof_osb_58', ceil(g.roofArea / 32 * 1.08));
  add('Roofing', 'roof_underlay', ceil(g.roofArea * 1.1 / 1000));
  add('Roofing', 'ice_water', ['cold', 'verycold'].includes(o.climate) ? ceil(2 * g.roofLen * 3 / 200) : 1, 'Eaves (cold) / penetrations');
  add('Roofing', 'roof_metal', g.roofArea * 1.08);
  add('Roofing', 'ridge_cap', ceil(g.roofLen / 10), g.roof === 'shed' ? 'High-side transition flashing' : 'Ridge cap');
  const dripLf = 2 * g.roofLen + (g.roof === 'shed' ? 2 : 4) * g.rafterLen;
  add('Roofing', 'drip_edge', ceil(dripLf / 10));
  // --- Envelope
  const wa = g.wall;
  add('Sheathing & envelope', 'osb_716', ceil(wa.gross / 32 * 1.1), `${round(wa.gross)} sf of wall`);
  add('Sheathing & envelope', 'housewrap', ceil(wa.gross * 1.15 / 900));
  add('Sheathing & envelope', 'tape_flash', Math.max(1, ceil(wa.perimeterOpen * 1.5 / 75)));
  add('Sheathing & envelope', { lap: 'siding_lap', batten: 'siding_batten', metal: 'siding_metal' }[o.siding] || 'siding_lap', wa.net * 1.12);
  add('Sheathing & envelope', 'trim_board', ceil((4 * (H + rise / 2) + wa.perimeterOpen + 2 * g.roofLen) / 12 * 1.1));
  // --- Openings
  g.openings.forEach(x => {
    if (x.kind === 'door') add('Windows & doors', x.style === 'sliding' ? 'door_slider' : 'door_ext', 1, x.label);
    else { const a = x.w * x.h; add('Windows & doors', a <= 4 ? 'win_small' : a <= 10 ? 'win_med' : 'win_large', 1, x.label); }
  });
  const pocket = g.segments.reduce((s, sg) => s + sg.rooms.filter(r => ['bath', 'bedroom'].includes(r.type)).length, 0);
  add('Windows & doors', 'door_pocket', pocket, 'Bath / bedroom');
  // --- Insulation
  const c = th.climate;
  if (o.insulation === 'sprayfoam') {
    const bf = wa.net * c.wallIn + g.ceilingArea * Math.min(c.roofIn, depthIn[rs] - 0.5) + g.floorArea * c.floorIn;
    add('Insulation', 'sprayfoam_kit', ceil(bf * 1.15 / 600), `${round(bf)} board-ft: walls ${c.wallIn}", roof ${Math.min(c.roofIn, depthIn[rs] - 0.5)}", floor ${c.floorIn}"`);
  } else {
    add('Insulation', 'mw_r15', ceil(wa.net * 0.85 / 59.7), 'Walls R-15');
    add('Insulation', depthIn[rs] >= 7.25 ? 'mw_r30' : 'mw_r23', ceil(g.ceilingArea * 0.88 / (depthIn[rs] >= 7.25 ? 25 : 30)), 'Roof');
    add('Insulation', 'mw_r23', ceil(g.floorArea * 0.88 / 30), 'Floor R-23');
    add('Insulation', 'vapor_retarder', ceil((wa.net + g.ceilingArea) / 1000));
  }
  // --- Interior
  const partArea = partitions * W * 7.5 * 2;
  add('Interior', 'paneling', (wa.net + g.ceilingArea + partArea) * 1.1);
  add('Interior', 'flooring_lvp', (g.floorArea + g.loftArea) * 1.1);
  add('Interior', 'interior_trim', g.floorArea + g.loftArea);
  add('Interior', 'paint_finish', g.floorArea + g.loftArea);
  // --- Kitchen
  const kSeg = g.segments.find(s => s.rooms.some(r => r.type === 'kitchen'));
  const counter = Math.max(3, (kSeg ? kSeg.len : 5) - 2) + (W >= 10 ? 3 : 0);
  add('Kitchen', 'cabinet_base', counter, `${r1(counter)} lf counter run`);
  add('Kitchen', 'cabinet_upper', r1(counter * 0.7));
  add('Kitchen', 'countertop', counter);
  add('Kitchen', 'sink_kitchen', 1);
  add('Kitchen', o.cooktop === 'induction' ? 'cooktop_induction' : 'cooktop_propane', 1);
  add('Kitchen', 'range_hood', 1);
  add('Kitchen', o.fridge === 'dc' ? 'fridge_dc' : 'fridge_ac', 1);
  // --- Bath
  add('Bathroom', 'shower_kit', 1);
  add('Bathroom', 'vanity', 1);
  add('Bathroom', o.toilet === 'composting' ? 'toilet_composting' : 'toilet_flush', 1);
  add('Bathroom', 'bath_fan', 1);
  if (g.segments.some(s => s.rooms.some(r => r.type === 'laundry'))) add('Bathroom', 'washer_combo', 1, 'Laundry closet');
  // --- Plumbing
  add('Plumbing', 'pex_red', 1);
  add('Plumbing', 'pex_blue', Li > 24 ? 2 : 1);
  add('Plumbing', 'pex_fittings', Li > 24 ? 2 : 1);
  add('Plumbing', 'drain_pipe', ceil((Li * 1.2 + 10) / 10));
  add('Plumbing', 'drain_fittings', 1);
  if (o.water !== 'tank') add('Plumbing', 'city_inlet', 1);
  if (o.water !== 'city') { add('Plumbing', 'fresh_tank', 1); add('Plumbing', 'water_pump', 1); }
  if (g.trailer && o.water !== 'tank' && o.climate !== 'mild') add('Plumbing', 'heat_tape', 1);
  if (g.trailer && o.toilet === 'composting') add('Plumbing', 'grey_tank', 1, 'Grey water (sinks + shower)');
  add('Plumbing', 'sewer_outlet', 1, o.toilet === 'flush' ? 'Black + grey to sewer/RV hookup' : 'Grey-water outlet');
  add('Plumbing', { 'propane-tankless': 'wh_propane_tankless', 'electric-tank': 'wh_electric_tank', 'electric-tankless': 'wh_electric_tankless' }[o.waterHeater], 1);
  // --- Gas
  const gasApps = [o.heater === 'propane', o.cooktop === 'propane', o.waterHeater === 'propane-tankless'].filter(Boolean).length;
  if (gasApps) {
    add('Propane', 'propane_tanks', 1);
    add('Propane', 'propane_regulator', 1);
    add('Propane', 'propane_line', 10 + gasApps * Math.min(Li * 0.5, 12), `${gasApps} appliance(s)`);
    add('Propane', 'propane_detector', 1);
  }
  // --- HVAC
  const h = ld.heater;
  if (h.type === 'propane') add('Heating & ventilation', 'heater_propane', 1, h.label);
  if (h.type === 'minisplit') add('Heating & ventilation', 'heater_minisplit', h.btu > 12000 ? 1.3 : 1, h.label);
  if (h.type === 'electric') add('Heating & ventilation', 'heater_electric', h.count, h.label);
  add('Heating & ventilation', 'erv', 1, 'Fresh air for a tight spray-foam shell');
  // --- Electrical
  add('Electrical', 'load_center', 1, `${circ.spaces}-space panel, ${circ.poles} poles used`);
  add('Electrical', 'breaker', circ.list.length);
  const ft14 = circ.list.filter(x => x.wire === '14/2').reduce((s, x) => s + x.length, 0) + 60;
  const ft12 = circ.list.filter(x => x.wire.startsWith('12/2')).reduce((s, x) => s + x.length, 0);
  add('Electrical', 'wire_14_2', ceil(ft14 / 250));
  add('Electrical', 'wire_12_2', ceil(ft12 / 250));
  const heavy = circ.list.filter(x => x.heavy).reduce((s, x) => s + x.length, 0);
  if (heavy) add('Electrical', 'wire_6_3', heavy, 'Tankless heater feeder (size per manufacturer)');
  const gfci = circ.list.filter(x => x.gfci).length + 1;
  add('Electrical', 'device_receptacle', ceil(perim / 9));
  add('Electrical', 'device_gfci', gfci);
  add('Electrical', 'device_switch', g.segments.length + 2 + g.lofts.length);
  add('Electrical', 'light_fixture', g.segments.length + g.lofts.length + 1);
  add('Electrical', 'light_exterior', 2);
  add('Electrical', 'smoke_co', 1 + g.lofts.length + (g.segments.some(s => s.type === 'bedroom') ? 1 : 0));
  add('Electrical', 'ground_kit', 1);
  add('Electrical', 'dc_panel', 1, '12 V loads: fridge, pump, fans, furnace');
  add('Electrical', 'dc_converter', 1, o.power === 'shore' ? '120 V → 12 V converter' : '48 V → 12 V DC-DC');
  if (o.power !== 'solar') {
    if (o.shoreService === '30A') add('Shore power', 'inlet_30a', 1);
    if (o.shoreService === '50A') add('Shore power', 'inlet_50a', 1);
    if (o.shoreService === '100A') { add('Shore power', 'disconnect_100a', 1); add('Shore power', 'feeder_100a', 50, 'Assumes 50 ft from pedestal'); }
    if (o.shoreService !== '100A') add('Shore power', 'surge_ems', 1);
  }
  if (o.power !== 'shore') {
    add('Solar & battery', 'pv_panel', sol.panels, `${sol.arrayKw} kW array${sol.groundMount ? ' (some ground-mounted)' : ''}`);
    add('Solar & battery', 'pv_racking', sol.panels);
    add('Solar & battery', 'pv_wire', 1);
    add('Solar & battery', 'battery_lfp', sol.modules, `${sol.storedKwh} kWh LiFePO4`);
    add('Solar & battery', 'battery_rack', 1);
    add('Solar & battery', sol.inverterKey, 1);
    add('Solar & battery', 'pv_disconnects', 1);
    add('Solar & battery', 'monitor', 1);
  }
  // --- Misc
  const fa = (g.L * g.W + g.loftArea) / 100;
  add('Fasteners & sundries', 'fasteners', ceil(fa));
  add('Fasteners & sundries', 'adhesive', ceil(fa));

  const subtotal = lines.reduce((s, l) => s + l.total, 0);
  const contPct = (P.contingency && P.contingency.price) || 0;
  const contingency = subtotal * contPct / 100;
  const byCat = {};
  lines.forEach(l => { byCat[l.cat] = (byCat[l.cat] || 0) + l.total; });
  return { lines, subtotal, contingency, contPct, total: subtotal + contingency, byCat };
}

// ---------------------------------------------------------------------------
// Checks
export function checks(g, o, ld, sol, shore, wt) {
  const out = [];
  const add = (level, text) => out.push({ level, text });
  if (g.flex < 4) add('error', `The layout doesn't fit. The flexible room is only ${ftIn(g.flex)} long. Increase the length or reduce the porch.`);
  if (g.trailer) {
    if (g.totalHeight > CONST.maxRoadHeight) add('error', `Height ${ftIn(g.totalHeight)} is over the 13'6" road limit. Lower the wall height or the roof pitch.`);
    else add('ok', `Road height ${ftIn(g.totalHeight)} (limit 13'6").`);
    if (g.overallWidth > CONST.maxRoadWidth + 0.01) add('warn', `Overall width ${ftIn(g.overallWidth)} is over 8'6". An oversize permit (and possibly pilot cars) is needed for every move.`);
    else add('ok', `Overall width ${ftIn(g.overallWidth)} incl. eaves (limit 8'6").`);
    add('info', `Estimated gross weight ${wt.gross.toLocaleString()} lb → ${wt.axles} × 7,000 lb axles. Weigh the finished house at a CAT scale before towing.`);
    if (wt.gross > 26000) add('warn', 'Over 26,000 lb: towing may need a CDL and commercial registration.');
  }
  if (g.lofts.length) {
    const hr = g.loftHeadroom;
    if (hr < 2.75) add('warn', `Loft headroom at the peak is only ${ftIn(hr)} (crawl-only). Consider a steeper pitch, a shed roof or lower walls under the loft.`);
    else add(hr >= 3.5 ? 'ok' : 'info', `Loft headroom at the peak is ${ftIn(hr)}${g.dormers ? `, about ${ftIn(g.dormerHeadroom)} in the dormers` : ''}. Clear height under the loft is ${ftIn(g.underLoftClear)}.`);
    add('info', 'Lofts used for sleeping need an egress window or skylight (IRC Appendix AQ: at least 20" × 24" clear, 5 sf).');
  }
  if (!g.trailer && g.floorArea > 400) add('info', `${round(g.floorArea)} sf is over 400 sf, so the IRC tiny house appendix (AQ) won't apply. Build it to the full IRC.`);
  if (o.power !== 'shore') {
    if (o.waterHeater === 'electric-tankless') add('error', 'An electric tankless water heater (13 kW+) is not practical on solar/battery. Choose propane tankless or an electric mini-tank.');
    if (ld.heater.type === 'electric') add('warn', `Electric resistance heat uses ≈${r1(ld.items.find(i => i.name.startsWith('Electric resistance')).wh / 1000)} kWh/day in the design month. Expect a large battery bank and a backup generator. A mini-split or propane is far better off-grid.`);
    if (sol.groundMount) add('info', `${sol.panels} panels needed, but only about ${sol.fitOnRoof} fit on the roof. Plan a ground mount for the rest.`);
    if (sol.overInverter) add('warn', 'Peak load is over 12 kW. Stagger large loads or switch them to propane.');
    add('ok', `Solar: ${sol.panels} × 410 W (${sol.arrayKw} kW), ${sol.storedKwh} kWh of LiFePO4, ${sol.inverter / 1000} kW ${sol.splitPhase ? 'split-phase' : '120 V'} inverter for ${r1(ld.dailyWh / 1000)} kWh/day.`);
  }
  if (o.power !== 'solar') {
    if (shore.needs240Fail) add('error', '30 A RV service is 120 V only, but this design has 240 V appliances. Choose 50 A or 100 A service' + (o.power === 'hybrid' && sol.splitPhase ? ' (a split-phase inverter can carry them from battery, but not while passing shore power through).' : '.'));
    else if (!shore.ok) add('warn', `Estimated peak ${ld.peakW.toLocaleString()} W is over 80% of ${shore.service} service (${shore.usableW.toLocaleString()} W). Upgrade the service or use propane appliances.`);
    else add('ok', `${shore.service} shore service covers the estimated ${ld.peakW.toLocaleString()} W peak.`);
  }
  const gas = o.heater === 'propane' || o.cooktop === 'propane' || o.waterHeater === 'propane-tankless';
  if (gas) add('info', 'Propane: use sealed or direct-vent appliances only, install a propane/CO detector, store cylinders outside and pressure-test the lines (NFPA 58 / NFPA 1192).');
  if (o.cooktop === 'propane') add('info', 'Gas cooking: a ducted range hood vented outside is required.');
  add('info', g.trailer
    ? 'Tiny houses on wheels are usually built to NFPA 1192 / ANSI A119.5 (RV) and wired to NEC Article 551. Lenders, insurers and RV parks often want RVIA or NOAH certification. That matters if you plan to sell these homes.'
    : 'Foundation tiny homes need a building permit and are built to the IRC (Appendix AQ for 400 sf and under). Electrical follows the NEC, solar follows NEC Article 690.');
  return out;
}

// ---------------------------------------------------------------------------
// Build instructions
export function instructions(g, o, ld, sol, circ, th, wt) {
  const P = [];
  const phase = (title, hours, steps, notes = []) => P.push({ title, hours: round(hours), steps, notes });
  const A = g.floorArea;
  const gas = o.heater === 'propane' || o.cooktop === 'propane' || o.waterHeater === 'propane-tankless';
  const studH = ftIn(g.H);

  phase('Plan, permits & ordering', 8, [
    'Confirm where the house will be parked or set, and check zoning, utility hookup rules and any HOA rules.',
    g.trailer ? 'Decide how it will be certified (self-certified RV, RVIA, NOAH, or state THOW program) before ordering the trailer. Inspectors may need to see the framing.' : 'Apply for a building permit with these plans. Ask whether the jurisdiction has adopted IRC Appendix AQ.',
    'Print the materials list, confirm local prices in the Prices tab, and order long-lead items first: ' + (g.trailer ? 'trailer, ' : '') + 'windows, door, ' + (o.power !== 'shore' ? 'solar/battery equipment, ' : '') + 'appliances.',
    'Check every window rough opening against the actual window spec sheets before framing.',
  ], ['Codes vary by state and county. Have the structure, electrical and gas work reviewed by licensed professionals and your inspector.']);

  if (g.trailer) phase('Trailer preparation', 10 + g.L * 0.2, [
    `Receive the ${g.L - (g.gooseneck ? g.model.gooseneck : 0)} ft ${g.gooseneck ? 'gooseneck ' : ''}trailer (${wt.axles} axles). Check the weight rating is at least ${(wt.gross * 1.15).toLocaleString()} lb GVWR and the deck width is ${g.W} ft.`,
    'Level the trailer on jack stands at all four corners. Never build with weight on the tires alone. Re-check level each day.',
    'Install galvanized flashing on the underside of the deck to keep out moisture and rodents. Lap the seams, fold them toward the rear, and seal with butyl tape.',
    'Mark the tie-down locations every 4 ft along each side and at the corners.',
  ]);
  else phase('Foundation', 16 + g.L * 0.4, [
    `Lay out the ${g.L} ft × ${g.W} ft footprint with batter boards and string. Square it by measuring the diagonals (both should be ${r1(Math.hypot(g.L, g.W))} ft).`,
    `Dig ${g.W <= 10 ? 2 : 3} lines of pier holes no more than 6 ft apart, below your local frost depth. Pour 12" sonotube footings with adjustable post bases.`,
    'Set the posts and the doubled 2x10 pressure-treated beams. Shim them to level within 1/8" over the full length.',
    'Install a foundation anchor strap at every pier.',
  ]);

  phase('Floor system', A * 0.12, [
    `Frame the floor with ${g.trailer ? '2x6' : '2x8'} joists at 16" o.c. across the ${g.W} ft width (${ceil(g.Li * 12 / 16) + 1} joists), plus rim joists along both long sides.`,
    g.trailer ? 'Bolt the rim joists to the trailer frame with the trailer manufacturer\'s bolt-down tabs.' : 'Fasten the joists to the beams with hurricane ties.',
    `Insulate the floor cavities (${o.insulation === 'sprayfoam' ? `${th.climate.floorIn}" closed-cell foam` : 'R-23 mineral wool on the flashing, with a rodent barrier'}).`,
    'Glue and screw 3/4" tongue-and-groove subfloor with the long edge across the joists, staggering the end joints.',
    ...(g.gooseneck ? [`Frame the gooseneck bedroom platform ${ftIn(g.gooseneck.raise)} above the main floor, plus a 2-step stair.`] : []),
    ...(g.porch ? [
      `Frame the ${g.porch} ft porch deck with pressure-treated 2x6 and 5/4 decking, sloped 1/8" per ft away from the house.`,
      ...(g.frontSlider ? ['Build pressure-treated steps at the front-left corner and install a 36" guardrail around the porch, leaving the stair opening clear.'] : []),
    ] : []),
  ]);

  phase('Wall framing', A * 0.25, [
    `Snap lines for the exterior walls. Interior length is ${ftIn(g.Li)}${g.porch ? ` (the porch takes up the last ${g.porch} ft)` : ''}.`,
    `Frame the walls flat on the deck: 2x4 studs at 16" o.c. with a single bottom plate and double top plate. Wall height is ${studH}${g.roof === 'shed' ? `, and the high wall is ${ftIn(g.H + g.rise)}` : ''}.`,
    `Frame rough openings for ${g.openings.filter(x => x.kind === 'window').length} windows and ${g.openings.filter(x => x.kind === 'door').length} door(s) with doubled 2x8 headers, king and jack studs (see the Framing drawing for locations).`,
    'Sheathe the walls with 7/16" OSB while they are still flat, glued and nailed at 6" on the edges and 12" in the field.',
    'Raise the walls, plumb and brace them, nail the corners, and lap the top plates at the corners.',
    g.trailer ? 'Install the 1/2" threaded-rod tie-downs from the top plate to the trailer frame every 4 ft, plus extra at the corners and beside openings. Wind and towing loads are severe.' : 'Fasten the walls to the floor with structural screws and add hold-down straps at the corners.',
    ...(g.segments.some(s => ['bath', 'bedroom'].includes(s.type)) ? ['Frame the interior partition walls for the bath' + (g.segments.some(s => s.type === 'bedroom') ? ' and bedroom' : '') + ', with blocking for grab bars, cabinets and the shower valve.'] : []),
  ]);

  if (g.lofts.length) phase('Loft framing', g.loftArea * 0.3, g.lofts.map(l =>
    `${l.name}: install 2x6 ledgers at ${ftIn(CONST.loftDeck - 0.5)} to the bottom of the joists, then 2x6 joists at 16" o.c. over ${ftIn(l.len)} from the ${l.end} wall. Deck with 3/4" plywood. The top of the deck is at ${ftIn(CONST.loftDeck)}.`
  ).concat(['Build the guard rails before anyone uses the loft (36" high, openings under 4").', g.stairs ? 'Build the storage stairs (max 9.5" rise, min 10" tread is comfortable) or a ships ladder.' : 'Install the hook-on ladder with a catch rail.']));

  phase('Roof framing', g.roofArea * 0.12, [
    g.roof === 'shed'
      ? `Cut ${th.rafter} rafters to ${ftIn(g.rafterLen)} with bird-mouth cuts at the low and high walls (${g.pitch}/12 pitch). Set them at 24" o.c.`
      : `Set a temporary support and the ridge board. Cut ${th.rafter} rafters to ${ftIn(g.rafterLen)} at ${g.pitch}/12 pitch with plumb cuts and bird-mouths. Set them in pairs at 24" o.c.`,
    `Overhangs: ${ftIn(g.eave)} eaves and rakes${g.trailer ? ' (kept small so the overall width stays under 8\'6")' : ''}.`,
    'Install a hurricane tie at every rafter. Add collar ties on every other pair (gable roofs).',
    ...(g.dormers ? ['Frame the shed dormers each side of the loft: double the rafters beside each opening, then frame the dormer face wall and its lower-pitch roof.'] : []),
    'Sheathe with 5/8" roof sheathing, using H-clips between rafters.',
    'Rafter size assumes a light snow load. Check it against span tables or an engineer for your snow load.',
  ]);

  phase('Dry-in: roofing, wrap, windows & doors', A * 0.18, [
    'Install the drip edge at the eaves, then ice & water shield' + (['cold', 'verycold'].includes(o.climate) ? ' 3 ft up from the eaves' : ' at penetrations') + ', then synthetic underlayment lapped shingle-style.',
    'Install the drip edge over the underlayment at the rakes. Install the metal roofing panels and ridge cap or high-side flashing with the fasteners the manufacturer specifies.',
    'Wrap the walls with house wrap, lapping it shingle-style, and tape all seams.',
    'Flash each rough opening: sill pan tape first, then the sides, then the head. Set the windows in sealant, shim and level them, then tape the flange (head tape last, over the wrap flap).',
    g.openings.some(x => x.style === 'sliding')
      ? 'Install the sliding glass door with the manufacturer-specified flashing and sill pan.'
      : 'Hang the exterior door and flash it the same way. Use a sloped sill pan.',
    ...(o.power !== 'shore' ? ['Install the PV roof attachments now (before or with the roofing) so the penetrations are flashed properly.'] : []),
  ]);

  phase('Siding & exterior trim', A * 0.15, [
    'Install corner boards and window/door trim first.',
    { lap: 'Install the fiber-cement lap siding over a rainscreen (furring strips or drainage mat), with about a 7" exposure. Keep a 1/8" gap at the trim and caulk.', batten: 'Install the vertical boards over furring strips, then the battens over the joints. Fasten so the wood can move.', metal: 'Install the ribbed metal panels over horizontal furring with matching closures and trim.' }[o.siding],
    'Seal all penetrations (vents, inlets, hose bibs) with flashing blocks.',
  ]);

  const pl = [
    `Plan the plumbing wall: the kitchen sink, shower, vanity and water heater are all near each other in this layout${g.segments[0].type === 'bath' ? ' at the rear' : ''}.`,
    'Run 1/2" PEX hot (red) and cold (blue) supply lines from a central manifold. Keep every line inside the heated envelope and out of exterior walls where possible.',
    o.water !== 'tank' ? 'Install the city-water inlet with a pressure regulator (≤ 50 psi) and a sediment filter.' : null,
    o.water !== 'city' ? 'Mount the 46 gal fresh tank low, near the axles (trailer) or in a heated crawl space or bench. Install the 12 V pump, accumulator, check valve and a tank fill port.' : null,
    `Install the ${{ 'propane-tankless': 'propane tankless water heater (vented outside, combustion air sealed from the living space)', 'electric-tank': '6 gal electric mini-tank under the sink or vanity', 'electric-tankless': '240 V electric tankless heater' }[o.waterHeater]}.`,
    'Run the drains: 1-1/2" for the sinks and shower with traps, and air-admittance valves or a roof vent. Slope 1/4" per ft.',
    o.toilet === 'composting' ? 'Composting toilet: install the vent fan duct to the exterior and a 12 V supply. No black-water drain is needed.' : 'Flush toilet: a 3" drain to the outlet, slope 1/4" per ft, and a vent through the roof.',
    g.trailer ? (o.toilet === 'composting' ? 'Route the grey water to the 40 gal grey tank with a dump valve and a 3" RV-style outlet.' : 'Terminate the drains at a 3" RV sewer outlet with a cap.') : 'Connect to the approved sewer or septic per your permit.',
    'Add low-point drains so you can winterize, and pressure-test the supply at 100 psi for 15 minutes (or per code) before closing the walls.',
    g.trailer && o.water !== 'tank' && o.climate !== 'mild' ? 'Add heat tape and an insulated wrap on the inlet hose and any exposed supply.' : null,
  ].filter(Boolean);
  phase('Rough plumbing', 24, pl);

  if (gas) phase('Propane system', 10, [
    'Mount 2 × 30 lb cylinders outside on the tongue (trailer) or a pad, with the two-stage auto-changeover regulator. Never store cylinders indoors.',
    `Run CSST or black-iron gas line to each appliance (${[o.heater === 'propane' && 'furnace', o.cooktop === 'propane' && 'cooktop', o.waterHeater === 'propane-tankless' && 'water heater'].filter(Boolean).join(', ')}). Put a shut-off valve at each appliance and use sleeved penetrations.`,
    'Pressure-test (typically 3 psi for 10 min with no drop, or per your inspector) and check every joint with leak-detection solution.',
    'Install the propane/CO detector low on the wall (propane is heavier than air).',
  ], ['Gas work is life-safety work. Have a licensed gas fitter install or inspect it if you are not qualified.']);

  const el = [
    `Mount the ${circ.spaces}-space load center${o.power !== 'shore' ? ' next to the inverter/battery location' : ' near the shore inlet'}. Keep 30" of working clearance in front.`,
    `Run ${circ.list.length} branch circuits as listed on the Electrical tab (AFCI for living areas, GFCI for the kitchen, bath and exterior).`,
    'Staple NM cable within 8" of boxes and every 4.5 ft after that. Protect cable through studs with nail plates where it is closer than 1-1/4" to the face.',
    'Install the 12 V DC fuse panel for the fridge, pump, furnace blower and fans' + (o.power === 'shore' ? ', fed by a 120 V converter/charger.' : ', fed by a 48→12 V DC-DC converter.'),
    'Install boxes for receptacles (at least every 12 ft of wall and every 4 ft of counter), switches, lights, and smoke/CO alarms in each sleeping area.',
    o.power !== 'solar' ? { '30A': 'Install the 30 A RV inlet (TT-30) and wire it to the main breaker with 10 AWG.', '50A': 'Install the 50 A RV inlet (14-50, 120/240 V) and wire it with 6 AWG to the main.', '100A': 'Install the 100 A disconnect at the exterior and run the feeder from the mobile-home pedestal in conduit (sized per NEC for your run length).' }[o.shoreService] : null,
    o.power !== 'shore' ? 'Rough in the conduit chase from the roof (or ground mount) to the inverter location for PV wiring, plus a battery compartment with ventilation and a 3 ft clearance zone.' : null,
    'Bond the frame and ground per NEC 551 (trailer) or 250 (foundation). Install the grounding electrode where required.',
  ].filter(Boolean);
  phase('Rough electrical', 24 + circ.list.length, el, ['Have a licensed electrician do or inspect the service, the panel and any 240 V or battery wiring.']);

  phase('Rough-in inspection', 4, ['Call for (or self-document) the framing, plumbing, gas and electrical inspection before insulating. Photograph every wall for future reference.']);

  phase('Insulation & air sealing', A * 0.08, o.insulation === 'sprayfoam' ? [
    `Spray closed-cell foam: walls ${th.climate.wallIn}", roof ${Math.min(th.climate.roofIn, depthIn[th.rafter] - 0.5)}" (≈R-${th.Rr} effective). Work in passes of 2" at most and follow the kit temperature limits.`,
    'Wear a supplied-air or full-face organic-vapor respirator and full cover. Ventilate and stay out for 24 h after spraying.',
    'Trim the foam flush with the studs. Seal around the windows with low-expansion foam.',
  ] : [
    'Fit R-15 mineral wool in the walls and R-23/R-30 in the roof. Cut it snug around boxes and pipes.',
    'Install the smart vapor retarder on the interior and tape all seams and penetrations.',
    'Keep a 1" vent gap above the roof insulation with baffles if the roof is vented.',
  ]);

  phase('Interior finishes', A * 0.35, [
    'Install the ceiling paneling first, then the walls. Use T&G pine or plywood, which is lighter and holds up better than drywall in a towed house.',
    'Install the shower surround and waterproof the wet-wall per the kit instructions.',
    'Install luxury vinyl plank flooring (floating), leaving the expansion gap at the walls.',
    'Install interior trim, the pocket door(s), loft rails and stairs/ladder. Paint or finish.',
  ]);

  phase('Kitchen & bath', 30, [
    'Set the base cabinets level and screw them to the wall blocking, then the uppers. Install the butcher-block counter and seal it.',
    `Install the sink, faucet, ${o.cooktop === 'induction' ? 'induction cooktop' : 'propane cooktop'}, ducted range hood and ${o.fridge === 'dc' ? '12 V fridge' : 'apartment fridge'}.`,
    `Install the vanity, shower trim, ${o.toilet === 'composting' ? 'composting toilet (vented)' : 'flush toilet'} and bath fan (ducted outside).`,
    'Secure everything for travel: cabinet latches, fridge brackets, appliance straps.',
  ]);

  if (o.power !== 'shore') phase('Solar & battery system', 16 + sol.panels, [
    `Mount ${sol.panels} × 410 W panels (${sol.arrayKw} kW)${sol.groundMount ? `: about ${sol.fitOnRoof} on the roof, the rest on a ground mount` : ' on the roof rails'}. Wire them in strings within the inverter's MPPT voltage limit (check the cold-weather Voc).`,
    `Install ${sol.modules} × 5.12 kWh 48 V LiFePO4 modules (${sol.storedKwh} kWh) in the rack, with bus bars, a class-T fuse and a battery disconnect. Torque the lugs to spec.`,
    `Mount the ${sol.inverter / 1000} kW ${sol.splitPhase ? 'split-phase (120/240 V)' : '120 V'} all-in-one inverter/charger. Wire the PV input, battery and AC output to the main panel${o.power === 'hybrid' ? ', and the shore inlet to the inverter AC input so it charges and passes power through when plugged in' : ''}.`,
    'Install the PV disconnect, rapid-shutdown device (if roof-mounted, NEC 690.12) and battery monitor shunt.',
    'Set the inverter battery profile (LiFePO4, 48 V, charge 56.8 V / float 54 V or per the battery maker), low-voltage cutoff, and charge current limits.',
    `Design target: ${r1(ld.dailyWh / 1000)} kWh/day using ${sol.psh} sun hours, which gives ${sol.days} day(s) of autonomy.`,
  ], ['Battery systems can deliver thousands of amps into a fault. Use correctly rated fuses and have the system inspected.']);

  phase('HVAC & ventilation', 10, [
    { propane: `Install the ${ld.heater.label} on an exterior wall with its direct vent kit (sealed combustion).`, minisplit: `Install the ${ld.heater.label}: indoor head high on a wall, outdoor unit on a bracket or pad, line set sealed through the wall. Pull a vacuum to 500 microns before releasing refrigerant (or hire an HVAC tech).`, electric: `Install the ${ld.heater.label} on a 240 V circuit with a wall thermostat.` }[ld.heater.type],
    `Design heat loss is about ${th.peakBtu.toLocaleString()} BTU/h at a ${th.climate.dT}°F temperature difference.`,
    'Install the ERV for continuous fresh air. The shell is very tight, and moisture builds quickly in a tiny house.',
  ]);

  phase('Commissioning & testing', 8, [
    'Test every circuit and GFCI/AFCI, and check receptacle polarity with a tester.',
    o.power !== 'solar' ? 'Plug in to shore power, confirm the voltage (120 V / 240 V) and check that the surge protector reads OK.' : null,
    o.power !== 'shore' ? 'Run the house on battery under load and confirm the inverter, charging, and the low-battery shutdown.' : null,
    'Fill and pressurize the water system, check for leaks, and run hot water at every fixture.',
    gas ? 'Light each propane appliance and confirm proper flame and venting.' : null,
    'Test the smoke, CO and propane alarms. Put a fire extinguisher by the door.',
    'Make a punch list and fix it before delivery.',
  ].filter(Boolean));

  if (g.trailer) phase('Towing & delivery', 6, [
    `Weigh the house at a CAT scale. The estimate is ${wt.gross.toLocaleString()} lb${wt.tongue ? `, about ${wt.tongue.toLocaleString()} lb tongue weight` : ''}.`,
    `Tow vehicle: ${wt.tow}.`,
    'Torque the lug nuts, check tire pressures and the brake controller, and test the lights and breakaway switch.',
    'Secure everything inside, close the propane valves, and drain the water tanks to save weight.',
    'Plan the route around low bridges. Measure the actual finished height.',
  ]);
  else phase('Site hookup', 8, [
    o.power !== 'solar' ? 'Connect the utility service per your permit (a licensed electrician for the service connection).' : 'Confirm the solar array is producing and the battery charges fully.',
    'Connect water and sewer/septic, then call for final inspection and certificate of occupancy.',
  ]);
  const totalHours = P.reduce((s, p) => s + p.hours, 0);
  return { phases: P, totalHours };
}

// ---------------------------------------------------------------------------
export function compute(design, prices) {
  const g = resolveGeometry(design);
  const o = design.options;
  const th = thermal(g, o);
  const ld = loads(g, o, th);
  const sol = solarSizing(g, o, ld);
  const shore = shoreSizing(o, ld);
  const circ = circuits(g, o, ld);
  const wt = weight(g, o, sol);
  const mat = materials(g, o, ld, sol, circ, wt, th, prices);
  const chk = checks(g, o, ld, sol, shore, wt);
  const ins = instructions(g, o, ld, sol, circ, th, wt);
  return { design, g, th, loads: ld, solar: sol, shore, circuits: circ, weight: wt, materials: mat, checks: chk, instructions: ins };
}
