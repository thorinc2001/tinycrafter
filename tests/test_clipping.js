// Checks that nothing in the 3D model passes through a window or door opening.
import { MODELS, newDesign } from '../web/js/models.js';
import { compute } from '../web/js/engine.js';
import { buildHouse } from '../web/js/walkthrough.js';
let fails = 0, checked = 0;
const variants = [{}, { lofts: false }, { porch: 6 }, { glazing: 'high' }, { glazing: 'standard' }, { frontSlider: true }];
for (const m of MODELS) for (const f of ['trailer', 'foundation']) for (const v of variants) {
  const d = newDesign(m.id, f); Object.assign(d.options, v);
  const r = compute(d), g = r.g, F = g.floorZ;
  const { mesh } = buildHouse(r);
  const isWall = (b, o) => {
    if (o.wall === 'L') return b[2] >= -0.46 && b[5] <= 0.02;
    if (o.wall === 'R') return b[2] >= g.W - 0.02 && b[5] <= g.W + 0.46;
    if (o.wall === 'rear') return b[0] >= -0.46 && b[3] <= 0.02;
    return b[0] >= g.Li - 0.02 && b[3] <= g.Li + 0.46;
  };
  for (const o of g.openings) {
    if (o.dormer) continue;
    checked++;
    const y0 = F + o.sill + 0.05, y1 = F + o.sill + o.h - 0.05, a = o.x - o.w / 2 + 0.05, b2 = o.x + o.w / 2 - 0.05;
    let vol; // window rect pushed 0.7 ft into the room
    if (o.wall === 'L') vol = [a, y0, 0.0, b2, y1, 0.7];
    else if (o.wall === 'R') vol = [a, y0, g.W - 0.7, b2, y1, g.W];
    else if (o.wall === 'rear') vol = [0, y0, a, 0.7, y1, b2];
    else vol = [g.Li - 0.7, y0, a, g.Li, y1, b2];
    const hit = mesh.colliders.find(c => !isWall(c, o) && c[0] < vol[3] && c[3] > vol[0] && c[1] < vol[4] && c[4] > vol[1] && c[2] < vol[5] && c[5] > vol[2]);
    if (hit) { fails++; if (fails < 25) console.log('CLIP', m.id, f, JSON.stringify(v), o.wall, o.label, 'x=' + o.x.toFixed(1), 'by', hit.map(n => +n.toFixed(2))); }
  }
}
console.log('openings checked', checked, 'clipping', fails); process.exit(fails ? 1 : 0);
