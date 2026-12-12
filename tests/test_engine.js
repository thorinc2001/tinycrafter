import { MODELS, designToModel, newDesign, validateModel } from '../web/js/models.js';
import { compute, endWallTop, ftIn } from '../web/js/engine.js';
let fails = 0;
for (const m of MODELS) for (const f of ['trailer','foundation']) {
  const d = newDesign(m.id, f);
  const r = compute(d);
  const errs = r.checks.filter(c => c.level === 'error').map(c => c.text);
  const bad = r.materials.lines.filter(l => !isFinite(l.total) || l.qty < 0 || isNaN(l.qty));
  if (bad.length) { fails++; console.log('BAD LINES', m.id, f, bad); }
  if (errs.length) { fails++; console.log('ERR', m.id, f, errs); }
  console.log(`${m.id.padEnd(24)} ${f.padEnd(10)} H=${ftIn(r.g.totalHeight).padEnd(7)} W=${ftIn(r.g.overallWidth).padEnd(6)} loftHR=${r.g.lofts.length?ftIn(r.g.loftHeadroom):'-'} flex=${r.g.flex.toFixed(1)} win=${r.g.openings.length} kWh/d=${(r.loads.dailyWh/1000).toFixed(1)} peak=${r.loads.peakW} pv=${r.solar.panels} bat=${r.solar.modules} inv=${r.solar.inverter} wt=${r.weight.gross} ax=${r.weight.axles} $${Math.round(r.materials.total)} hrs=${r.instructions.totalHours}`);
}
const aframe = compute(newDesign('a-frame-cabin', 'foundation')).g;
const aframeTrailer = compute(newDesign('a-frame-cabin', 'trailer')).g;
const foundationSlider = aframe.openings.find(o => o.kind === 'door' && o.wall === 'front');
const trailerSlider = aframeTrailer.openings.find(o => o.kind === 'door' && o.wall === 'front');
const importedSliderModel = validateModel({ ...MODELS.find(m => m.id === 'a-frame-cabin'), id: 'sliding-door-test' });
const sliderRoofClearance = g => {
  const d = g.openings.find(o => o.kind === 'door' && o.wall === 'front');
  return d && d.sill + d.h <= Math.min(endWallTop(g, d.x - d.w / 2), endWallTop(g, d.x + d.w / 2)) - 0.24;
};
const oldAframe = newDesign('a-frame-cabin', 'foundation');
oldAframe.wallHeight = 1;
const oldAframeGeometry = compute(oldAframe).g;
const symmetricRoofEnds = g => Math.abs(g.roofStart + g.eave) < 1e-8 &&
  Math.abs(g.roofEnd - g.Li - g.eave) < 1e-8 &&
  Math.abs(g.roofLen - g.Li - 2 * g.eave) < 1e-8;
if (aframe.H !== 4 || aframe.pitch !== 20 || aframe.eave !== 1 ||
    Math.abs(aframe.overallWidth - (aframe.W + 2)) > 1e-8 ||
    aframe.loftHeadroom < oldAframeGeometry.loftHeadroom + 2.99 ||
    !symmetricRoofEnds(aframe) || !symmetricRoofEnds(aframeTrailer) ||
    aframe.porch !== 6 || foundationSlider?.style !== 'sliding' || foundationSlider.w !== 6 ||
    trailerSlider?.style !== 'sliding' || !sliderRoofClearance(aframe) || !sliderRoofClearance(aframeTrailer) ||
    !importedSliderModel.ok || importedSliderModel.model.door.style !== 'sliding' ||
    aframeTrailer.H !== 4 || aframeTrailer.pitch !== aframe.pitch ||
    aframeTrailer.totalHeight > 13.5 || aframeTrailer.overallWidth > 8.5) {
  fails++;
  console.log('BAD A-FRAME DEFAULTS', {
    wallHeight: aframe.H, pitch: aframe.pitch, eave: aframe.eave,
    loftHeadroom: aframe.loftHeadroom, oldLoftHeadroom: oldAframeGeometry.loftHeadroom,
    roofStart: aframe.roofStart, roofEnd: aframe.roofEnd, roofLength: aframe.roofLen,
    porch: aframe.porch, foundationSlider: foundationSlider && { style: foundationSlider.style, width: foundationSlider.w },
    trailerSlider: trailerSlider && { style: trailerSlider.style, width: trailerSlider.w },
    importedSliderStyle: importedSliderModel.model.door.style,
    trailerWallHeight: aframeTrailer.H, trailerPitch: aframeTrailer.pitch,
    trailerHeight: aframeTrailer.totalHeight, trailerWidth: aframeTrailer.overallWidth,
  });
}
for (const m of MODELS) {
  const design = newDesign(m.id, 'foundation');
  design.options.frontSlider = true;
  const g = compute(design).g, door = g.openings.find(o => o.kind === 'door');
  const doors = g.openings.filter(o => o.kind === 'door');
  if (!g.frontSlider || doors.length !== 1 || door?.wall !== 'front' || door.style !== 'sliding' ||
      !sliderRoofClearance(g)) {
    fails++;
    console.log('BAD FOUNDATION SLIDER', m.id, doors.map(o => ({ wall: o.wall, style: o.style, width: o.w })));
  }
}
const sliderExportDesign = newDesign('classic-gable-20', 'foundation');
sliderExportDesign.options.frontSlider = true;
const sliderExport = validateModel(designToModel(sliderExportDesign, 'Sliding Door Export'));
if (!sliderExport.ok || sliderExport.model.door.end !== 'front' || sliderExport.model.door.style !== 'sliding') {
  fails++;
  console.log('BAD FOUNDATION SLIDER EXPORT', sliderExport.errors, sliderExport.model.door);
}
// option permutations
const opts = { power:['shore','solar','hybrid'], shoreService:['30A','50A','100A'], heater:['propane','minisplit','electric'], waterHeater:['propane-tankless','electric-tank','electric-tankless'], cooktop:['propane','induction'], fridge:['dc','ac'], water:['city','tank','both'], toilet:['composting','flush'], insulation:['sprayfoam','mineralwool'], climate:['mild','moderate','cold','verycold'], siding:['lap','batten','metal'] };
let n=0;
for (const m of MODELS) for (const [k, vals] of Object.entries(opts)) for (const v of vals) {
  const d = newDesign(m.id); d.options[k]=v; const r = compute(d); n++;
  if (r.materials.lines.some(l=>!isFinite(l.total))) { fails++; console.log('NaN', m.id,k,v); }
  if (r.instructions.phases.some(p=>p.steps.some(s=>typeof s!=='string'))) { fails++; console.log('step', m.id,k,v); }
}
console.log('permutations', n, 'fails', fails);
process.exit(fails?1:0);
