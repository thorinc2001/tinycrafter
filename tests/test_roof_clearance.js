// Interior fixtures stay below the roof, and solar panels clear dormer roofs.
import { MODELS, newDesign } from '../web/js/models.js';
import { compute } from '../web/js/engine.js';
import { buildHouse } from '../web/js/walkthrough.js';

let fails = 0, designs = 0, fixtures = 0, panels = 0;
const variants = [
  {},
  { power: 'solar', lofts: false },
  { power: 'hybrid', minimumWall: true },
];

for (const model of MODELS) for (const foundation of ['trailer', 'foundation']) for (const variant of variants) {
  const design = newDesign(model.id, foundation);
  for (const [key, value] of Object.entries(variant)) {
    if (key !== 'minimumWall') design.options[key] = value;
  }
  if (variant.minimumWall) design.wallHeight = model.roof === 'aframe' ? 0.5 : 6;

  const result = compute(design), { mesh } = buildHouse(result), g = result.g;
  const roofY = z => g.roof === 'shed'
    ? g.floorZ + g.H + z / g.W * g.rise
    : g.floorZ + g.H + (1 - Math.abs(z - g.W / 2) / (g.W / 2)) * g.rise;

  for (const [, , z0, , top, z1] of mesh.interiorBounds) {
    fixtures++;
    const clearance = Math.min(roofY(z0), roofY(z1)) - 0.12;
    if (top > clearance + 1e-5) {
      fails++;
      console.log('ROOF CLIP', model.id, foundation, JSON.stringify(variant), z0, z1, top, clearance);
    }
  }
  for (const panel of mesh.solarPanels) {
    panels++;
    if (mesh.dormerRanges.some(([x0, x1]) => panel.x0 < x1 && panel.x1 > x0)) {
      fails++;
      console.log('PANEL OVER DORMER', model.id, foundation, panel);
    }
  }
  if (design.options.power !== 'shore' && mesh.solarPanels.length < Math.min(result.solar.panels, result.solar.fitOnRoof)) {
    fails++;
    console.log('MISSING ROOF PANELS', model.id, foundation, mesh.solarPanels.length, result.solar.panels);
  }
  designs++;
}

console.log('designs', designs, 'interior objects', fixtures, 'solar panels', panels, 'fails', fails);
process.exit(fails ? 1 : 0);
