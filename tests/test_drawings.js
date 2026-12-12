import { MODELS, newDesign } from '../web/js/models.js';
import { compute } from '../web/js/engine.js';
import * as D from '../web/js/drawings.js';
import { buildHouse } from '../web/js/walkthrough.js';
let fails = 0, n = 0;
const variants = [{}, {power:'shore'}, {power:'solar'}, {heater:'electric', waterHeater:'electric-tank', cooktop:'induction'}, {lofts:false}, {porch:6}, {frontSlider:true}];
for (const m of MODELS) for (const f of ['trailer','foundation']) for (const v of variants) {
  const d = newDesign(m.id, f); Object.assign(d.options, v);
  const r = compute(d);
  const svgs = { fp: D.floorPlan(r), fe: D.floorPlan(r,{electrical:true}), lp: D.loftPlan(r), sl: D.sideElevation(r,'L'), sr: D.sideElevation(r,'R'), ef: D.endElevation(r,'front'), er: D.endElevation(r,'rear'), fl: D.framingElevation(r,'L'), fr: D.framingElevation(r,'R'), ol: D.oneLine(r), pl: D.plumbingSchematic(r), th: D.thumbnail(r) };
  for (const [k, s] of Object.entries(svgs)) { n++; if (/NaN|undefined|Infinity/.test(s)) { fails++; console.log('BAD SVG', m.id, f, JSON.stringify(v), k, (s.match(/.{40}(NaN|undefined|Infinity).{20}/)||[])[0]); } }
  const h = buildHouse(r);
  if (h.mesh.v.some(x => !isFinite(x)) || h.mesh.glass.some(x => !isFinite(x))) { fails++; console.log('BAD MESH', m.id, f); }
  const wheelCircles = svg => (svg.match(/<circle\b/g) || []).length;
  if (f === 'trailer' && (h.mesh.wheels.length !== r.weight.axles * 2 ||
      h.mesh.wheels.some(wheel => wheel.radius <= 0 || wheel.lugCount !== 5) ||
      wheelCircles(svgs.sl) !== r.weight.axles * 8 || wheelCircles(svgs.th) !== r.weight.axles * 8)) {
    fails++;
    console.log('BAD TRAILER WHEELS', m.id, h.mesh.wheels.length, r.weight.axles,
      wheelCircles(svgs.sl), wheelCircles(svgs.th));
  }
  // spawn must not be inside a collider
  const s = h.spawn, rad = 0.75;
  const hit = h.mesh.colliders.find(b => s.x + rad > b[0] && s.x - rad < b[3] && s.z + rad > b[2] && s.z - rad < b[5] && s.y + 0.02 + 5.8 > b[1] && s.y + 0.02 < b[4]);
  if (hit) { fails++; console.log('SPAWN BLOCKED', m.id, f, JSON.stringify(v), s, hit.map(x=>+x.toFixed(2))); }
}
const porchResult = compute(newDesign('a-frame-cabin', 'foundation'));
const porchGeometry = porchResult.g, porchHouse = buildHouse(porchResult);
const slider = porchGeometry.openings.find(o => o.kind === 'door' && o.wall === 'front');
const roofBeyondFront = porchHouse.mesh.v.some((_, index, vertices) => {
  if (index % 9 !== 0) return false;
  const x = vertices[index], y = vertices[index + 1];
  return x > porchGeometry.roofEnd + 0.02 && x < porchGeometry.L &&
    y > porchGeometry.floorZ + 3.1;
});
const stepBoxes = porchHouse.mesh.colliders.filter(c =>
  c[0] >= porchGeometry.L - 1e-6 && c[0] < porchGeometry.L + 4 &&
  c[1] < porchGeometry.floorZ - 0.05 && c[2] >= 0.7 && c[5] < porchGeometry.W / 2);
const stairCenter = (0.75 + 0.75 + Math.min(3.25, porchGeometry.W - 1.5)) / 2;
const blockedStairGap = porchHouse.mesh.colliders.some(c =>
  c[0] <= porchGeometry.L + 0.08 && c[3] >= porchGeometry.L - 0.08 &&
  c[2] <= stairCenter && c[5] >= stairCenter &&
  c[1] < porchGeometry.floorZ + 3.1 && c[4] > porchGeometry.floorZ + 1.4);
if (porchGeometry.porch !== 6 || porchGeometry.L - porchGeometry.Li !== 6 ||
    slider?.style !== 'sliding' || slider.w !== 6 || stepBoxes.length < 3 || blockedStairGap ||
    roofBeyondFront ||
    !D.floorPlan(porchResult).includes('Steps')) {
  fails++;
  console.log('BAD A-FRAME PORCH', {
    porch: porchGeometry.porch, slider: slider && { style: slider.style, width: slider.w },
    stepBoxes: stepBoxes.length, blockedStairGap, roofEnd: porchGeometry.roofEnd, roofBeyondFront,
  });
}
console.log('svgs', n, 'fails', fails); process.exit(fails ? 1 : 0);
