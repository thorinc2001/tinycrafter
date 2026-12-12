// TinyCrafter — model catalog and option definitions.
// The ten models are original designs based on the most popular tiny home
// archetypes (gable THOW, modern shed-roof, double loft, gooseneck, main-floor
// bedroom, farmhouse dormer, A-frame, park model, micro cabin, backyard cottage).
// They are not copies of any builder's proprietary plans.
//
// Layout segments run from the REAR of the house (x = 0) to the FRONT / hitch
// end (x = length). One segment per model has len: 'flex' and absorbs whatever
// interior length is left. A segment may have `split` to divide it across the
// width (used only when the house is at least 11 ft wide).

export const MODELS = [
  {
    id: 'classic-gable-20',
    name: 'Classic Gable 20',
    archetype: 'Traditional gable-roof tiny house on wheels with a sleeping loft',
    description: 'The iconic starter tiny house: steep gable roof, one sleeping loft over the kitchen and bath, and a cathedral-ceiling living room at the front.',
    sleeps: 2,
    roof: 'gable', pitch: 8, eave: { trailer: 0.25, foundation: 1.0 },
    dims: {
      trailer: { length: 20, width: 8.0, wallHeight: 7.75 },
      foundation: { length: 20, width: 10, wallHeight: 8 },
    },
    defaultFoundation: 'trailer',
    porch: 0,
    layout: [ { type: 'bath', len: 5 }, { type: 'kitchen', len: 6 }, { type: 'living', len: 'flex' } ],
    lofts: [ { from: 0, len: 10.5, name: 'Sleeping loft' } ],
    door: { segment: 2 },
  },
  {
    id: 'modern-shed-24',
    name: 'Modern Shed-Roof 24',
    archetype: 'Modern / minimalist mono-pitch roof with tall clerestory wall',
    description: 'A single-slope roof that gives a tall, bright front wall with big windows and a roomier loft than a gable of the same height.',
    sleeps: 2,
    roof: 'shed', pitch: 4, eave: { trailer: 0.25, foundation: 1.5 },
    dims: {
      trailer: { length: 24, width: 8.0, wallHeight: 8.0 },
      foundation: { length: 24, width: 12, wallHeight: 8.5 },
    },
    defaultFoundation: 'trailer',
    porch: 0,
    layout: [ { type: 'bath', len: 6 }, { type: 'kitchen', len: 7 }, { type: 'living', len: 'flex' } ],
    lofts: [ { from: 0, len: 9, name: 'Sleeping loft' } ],
    door: { segment: 2 },
  },
  {
    id: 'double-loft-26',
    name: 'Double-Loft Gable 26',
    archetype: 'Family-style gable THOW with a loft at each end',
    description: 'Two lofts (bedroom plus guest/kids loft) with an open cathedral kitchen in the middle. Popular for couples with a child or frequent guests.',
    sleeps: 4,
    roof: 'gable', pitch: 10, eave: { trailer: 0.25, foundation: 1.0 },
    dims: {
      trailer: { length: 26, width: 8.0, wallHeight: 7.25 },
      foundation: { length: 26, width: 10, wallHeight: 7.5 },
    },
    defaultFoundation: 'trailer',
    porch: 0,
    layout: [ { type: 'bath', len: 6.5 }, { type: 'kitchen', len: 'flex' }, { type: 'living', len: 8 } ],
    lofts: [ { from: 0, len: 7, name: 'Main loft' }, { fromEnd: 0, len: 8, name: 'Guest loft' } ],
    door: { segment: 1 },
  },
  {
    id: 'gooseneck-32',
    name: 'Gooseneck 32',
    archetype: 'Gooseneck trailer with a walk-up bedroom over the hitch',
    description: 'A 24 ft main deck plus an 8 ft gooseneck. The bedroom sits on the raised gooseneck, so there is no ladder and the main floor stays open.',
    sleeps: 2,
    roof: 'gable', pitch: 6, eave: { trailer: 0.25, foundation: 1.0 },
    dims: {
      trailer: { length: 32, width: 8.0, wallHeight: 8.5 },
      foundation: { length: 32, width: 10, wallHeight: 8.5 },
    },
    defaultFoundation: 'trailer',
    porch: 0,
    gooseneck: 8,
    layout: [ { type: 'living', len: 'flex' }, { type: 'kitchen', len: 8 }, { type: 'bath', len: 6 }, { type: 'gooseneck', len: 8 } ],
    lofts: [],
    door: { segment: 1 },
  },
  {
    id: 'main-floor-bedroom-28',
    name: 'Main-Floor Bedroom 28',
    archetype: 'No-ladder, single-level layout (aging-in-place friendly)',
    description: 'Everything on one level: a real bedroom with a door at one end, full bath, galley kitchen and living room. No lofts or ladders.',
    sleeps: 2,
    roof: 'shed', pitch: 3, eave: { trailer: 0.25, foundation: 1.5 },
    dims: {
      trailer: { length: 28, width: 8.0, wallHeight: 8.0 },
      foundation: { length: 28, width: 12, wallHeight: 8.5 },
    },
    defaultFoundation: 'trailer',
    porch: 0,
    layout: [ { type: 'living', len: 'flex' }, { type: 'kitchen', len: 7 }, { type: 'bath', len: 6 }, { type: 'bedroom', len: 7.5 } ],
    lofts: [],
    door: { segment: 0 },
  },
  {
    id: 'farmhouse-dormer-24',
    name: 'Farmhouse Dormer 24',
    archetype: 'Modern farmhouse styling: steep 12/12 roof, shed dormers, front porch',
    description: 'Board-and-batten farmhouse look with shed dormers that make the loft much more usable, plus a small covered front porch.',
    sleeps: 2,
    roof: 'gable', pitch: 12, dormers: true, eave: { trailer: 0.25, foundation: 1.0 },
    dims: {
      trailer: { length: 24, width: 8.0, wallHeight: 6.5 },
      foundation: { length: 24, width: 10, wallHeight: 7 },
    },
    defaultFoundation: 'trailer',
    porch: 4,
    layout: [ { type: 'bath', len: 6 }, { type: 'kitchen', len: 7 }, { type: 'living', len: 'flex' } ],
    lofts: [ { from: 0, len: 10, name: 'Dormer loft' } ],
    door: { porch: true },
  },
  {
    id: 'a-frame-cabin',
    name: 'A-Frame Cabin',
    archetype: 'Classic A-frame with 4 ft knee walls and sheltering roof eaves',
    description: 'A steep A-frame roof rises from 4 ft knee walls, with overhanging eaves that shelter the walls. Glazed gable ends brighten the open loft and living space.',
    sleeps: 3,
    roof: 'aframe', pitch: 20, loftsOn: ['foundation'], eave: { trailer: 0.25, foundation: 1.0 },
    dims: {
      trailer: { length: 20, width: 8.0, wallHeight: 4.0 },
      foundation: { length: 20, width: 16, wallHeight: 4.0 },
    },
    defaultFoundation: 'foundation',
    porch: 6,
    layout: [ { type: 'bath', len: 7, split: [ { type: 'bath', frac: 0.5 }, { type: 'kitchen', frac: 0.5 } ] }, { type: 'living', len: 'flex' } ],
    lofts: [ { from: 0, len: 8, name: 'Open loft' } ],
    door: { end: 'front', style: 'sliding' },
  },
  {
    id: 'park-model-34',
    name: 'Park Model 34',
    archetype: 'Wide park-model RV / ADU (under 400 sq ft, ANSI A119.5 style)',
    description: 'The roomiest model: 12 ft wide on a foundation (or 8 ft on wheels), with a separate bedroom, full bath with laundry, full kitchen and living room.',
    sleeps: 4,
    roof: 'gable', pitch: 4, eave: { trailer: 0.25, foundation: 1.0 },
    dims: {
      trailer: { length: 32, width: 8.0, wallHeight: 8.0 },
      foundation: { length: 34, width: 12, wallHeight: 8.0 },
    },
    defaultFoundation: 'foundation',
    porch: 0,
    layout: [ { type: 'bedroom', len: 9 }, { type: 'bath', len: 7, split: [ { type: 'bath', frac: 0.6 }, { type: 'laundry', frac: 0.4 } ] }, { type: 'kitchen', len: 8 }, { type: 'living', len: 'flex' } ],
    lofts: [],
    door: { segment: 3 },
  },
  {
    id: 'micro-cabin-16',
    name: 'Micro Cabin 16',
    archetype: 'Minimalist starter / weekend cabin',
    description: 'The smallest and cheapest model. It is light enough to tow with a half-ton truck, with a compact wet bath, kitchenette and a small sleeping loft.',
    sleeps: 2,
    roof: 'shed', pitch: 3, eave: { trailer: 0.25, foundation: 1.0 },
    dims: {
      trailer: { length: 16, width: 8.0, wallHeight: 8.0 },
      foundation: { length: 16, width: 10, wallHeight: 8.0 },
    },
    defaultFoundation: 'trailer',
    porch: 0,
    layout: [ { type: 'bath', len: 4.5 }, { type: 'kitchen', len: 5 }, { type: 'living', len: 'flex' } ],
    lofts: [ { from: 0, len: 7, name: 'Sleeping loft' } ],
    door: { segment: 2 },
  },
  {
    id: 'backyard-cottage-24',
    name: 'Backyard Cottage 28',
    archetype: 'Foundation cottage / ADU with covered porch',
    description: 'A cottage meant for a foundation, 14 ft wide with a deep porch, a bath and closet side by side, a loft, and a full-width living room.',
    sleeps: 3,
    roof: 'gable', pitch: 8, eave: { trailer: 0.25, foundation: 1.0 },
    dims: {
      trailer: { length: 26, width: 8.0, wallHeight: 7.75 },
      foundation: { length: 28, width: 14, wallHeight: 8.0 },
    },
    defaultFoundation: 'foundation',
    porch: 6,
    layout: [ { type: 'bath', len: 6.5, split: [ { type: 'bath', frac: 0.55 }, { type: 'closet', frac: 0.45 } ] }, { type: 'kitchen', len: 7 }, { type: 'living', len: 'flex' } ],
    lofts: [ { from: 0, len: 8, name: 'Loft' } ],
    door: { porch: true },
  },
  {
    id: 'farmhouse-bunk-399',
    name: 'Farmhouse Bunk Loft 33',
    archetype: 'Farmhouse park model: queen bedroom, his & hers closets, bunk loft',
    description: 'A 12 ft wide farmhouse park model just under 400 sq ft. It has a private queen bedroom with his & hers closets, a full bath, a bunk-bed loft over both reached by wide storage stairs, and an open kitchen and living room at the front. Room for the whole family.',
    sleeps: 6,
    roof: 'gable', pitch: 6, pitchByFoundation: { trailer: 10, foundation: 6 }, eave: { trailer: 0.25, foundation: 1.0 },
    dims: {
      trailer: { length: 32, width: 8.0, wallHeight: 7.25 },
      foundation: { length: 33, width: 12, wallHeight: 8.5 },
    },
    defaultFoundation: 'foundation',
    porch: 0,
    layout: [
      { type: 'bedroom', len: 10, bed: 'queen', split: [ { type: 'bedroom', frac: 0.72 }, { type: 'closet', frac: 0.28, label: 'His & hers closets' } ] },
      { type: 'bath', len: 7 },
      { type: 'kitchen', len: 8 },
      { type: 'living', len: 'flex' } ],
    lofts: [ { from: 0, len: 17, name: 'Bunk loft', bunks: true } ],
    door: { segment: 3 },
  },
  {
    id: 'porch-loft-394',
    name: 'Porch & Loft Park Model 37',
    archetype: 'Farmhouse park model: front porch, king bedroom, hall pantry, stair-access loft',
    description: 'You enter from a covered front porch into a bright living room with oversized windows, then a kitchen, then a hall pantry beside the full bath. A king bedroom with his & hers closets is at the back, and a private loft over the bedroom and bath is reached by a full set of stairs.',
    sleeps: 4,
    roof: 'gable', pitch: 8, pitchByFoundation: { trailer: 10, foundation: 8 }, eave: { trailer: 0.25, foundation: 1.0 },
    glazing: 'high',
    dims: {
      trailer: { length: 36, width: 8.0, wallHeight: 7.25 },
      foundation: { length: 37, width: 12, wallHeight: 8.0 },
    },
    defaultFoundation: 'foundation',
    porch: 4,
    layout: [
      { type: 'bedroom', len: 11, bed: 'king', split: [ { type: 'bedroom', frac: 0.75 }, { type: 'closet', frac: 0.25, label: 'His & hers closets' } ] },
      { type: 'bath', len: 7, split: [ { type: 'bath', frac: 0.62 }, { type: 'pantry', frac: 0.38, label: 'Hall pantry' } ] },
      { type: 'kitchen', len: 8 },
      { type: 'living', len: 'flex' } ],
    lofts: [ { from: 0, len: 18, name: 'Private loft' } ],
    door: { porch: true },
  },
  {
    id: 'window-ranch-394',
    name: 'Window Ranch 33',
    archetype: 'Single-level rustic farmhouse with lots of windows and a vaulted ceiling',
    description: 'No loft and no ladders. A vaulted farmhouse ceiling and oversized windows on every wall make it feel much bigger than 394 sq ft. A queen bedroom with a master closet is at the back, a full bath with a linen closet next to it, then the kitchen and a glassy living room.',
    sleeps: 2,
    roof: 'gable', pitch: 5, pitchByFoundation: { trailer: 4, foundation: 5 }, eave: { trailer: 0.25, foundation: 1.25 },
    glazing: 'high',
    dims: {
      trailer: { length: 32, width: 8.0, wallHeight: 8.5 },
      foundation: { length: 33, width: 12, wallHeight: 9.0 },
    },
    defaultFoundation: 'foundation',
    porch: 0,
    layout: [
      { type: 'bedroom', len: 11, bed: 'queen', split: [ { type: 'bedroom', frac: 0.7 }, { type: 'closet', frac: 0.3, label: 'Master closet' } ] },
      { type: 'bath', len: 7, split: [ { type: 'bath', frac: 0.65 }, { type: 'closet', frac: 0.35, label: 'Linen closet' } ] },
      { type: 'kitchen', len: 8 },
      { type: 'living', len: 'flex' } ],
    lofts: [],
    door: { segment: 3 },
  },
];

// ---------------------------------------------------------------------------
// Options. Each option: key, label, choices [{value,label}], default.
export const OPTIONS = {
  foundation: { label: 'Foundation', choices: [
    { value: 'trailer', label: 'On wheels (tiny house trailer)' },
    { value: 'foundation', label: 'Fixed foundation (piers and beams)' } ] },
  power: { label: 'Power system', choices: [
    { value: 'shore', label: 'Shore / mobile-home style power hookup' },
    { value: 'solar', label: 'Off-grid solar + battery' },
    { value: 'hybrid', label: 'Hybrid: shore hookup + solar/battery' } ] },
  shoreService: { label: 'Shore service', choices: [
    { value: '30A', label: '30 A / 120 V RV inlet (TT-30)' },
    { value: '50A', label: '50 A / 120/240 V RV inlet (14-50)' },
    { value: '100A', label: '100 A hard-wired feeder from a mobile-home pedestal' } ] },
  heater: { label: 'Space heat', choices: [
    { value: 'propane', label: 'Propane direct-vent wall furnace' },
    { value: 'minisplit', label: 'Electric mini-split heat pump (also cools)' },
    { value: 'electric', label: 'Electric resistance wall heater' } ] },
  waterHeater: { label: 'Water heater', choices: [
    { value: 'propane-tankless', label: 'Propane tankless (vented)' },
    { value: 'electric-tank', label: 'Electric mini-tank (6 gal, 120 V)' },
    { value: 'electric-tankless', label: 'Electric tankless (240 V whole-house)' } ] },
  cooktop: { label: 'Cooktop', choices: [
    { value: 'propane', label: 'Propane 2-burner cooktop' },
    { value: 'induction', label: 'Induction 2-burner cooktop' } ] },
  fridge: { label: 'Refrigerator', choices: [
    { value: 'dc', label: '12 V DC compressor fridge (off-grid efficient)' },
    { value: 'ac', label: '120 V apartment fridge (10 cu ft)' } ] },
  water: { label: 'Fresh water', choices: [
    { value: 'city', label: 'City / hose hookup only' },
    { value: 'tank', label: 'Fresh tank + 12 V pump only' },
    { value: 'both', label: 'Hookup + fresh tank (recommended)' } ] },
  toilet: { label: 'Toilet / waste', choices: [
    { value: 'composting', label: 'Composting toilet + grey-water outlet' },
    { value: 'flush', label: 'Flush toilet to sewer / RV hookup' } ] },
  insulation: { label: 'Insulation', choices: [
    { value: 'sprayfoam', label: 'Closed-cell spray foam (DIY kits)' },
    { value: 'mineralwool', label: 'Mineral wool batts + vapor retarder' } ] },
  climate: { label: 'Climate', choices: [
    { value: 'mild', label: 'Mild (IECC zones 1–3)' },
    { value: 'moderate', label: 'Moderate (zone 4)' },
    { value: 'cold', label: 'Cold (zones 5–6)' },
    { value: 'verycold', label: 'Very cold (zones 7+)' } ] },
  glazing: { label: 'Windows', choices: [
    { value: 'standard', label: 'Standard windows' },
    { value: 'high', label: 'Oversized windows (more glass)' } ] },
  siding: { label: 'Siding', choices: [
    { value: 'lap', label: 'Fiber-cement lap siding' },
    { value: 'batten', label: 'Board and batten (wood)' },
    { value: 'metal', label: 'Corrugated / ribbed metal' } ] },
};

export const DEFAULT_OPTIONS = {
  foundation: null, // filled from model
  power: 'hybrid',
  shoreService: '50A',
  heater: 'propane',
  waterHeater: 'propane-tankless',
  cooktop: 'propane',
  fridge: 'dc',
  water: 'both',
  toilet: 'composting',
  insulation: 'sprayfoam',
  climate: 'moderate',
  siding: 'lap',
  sunHours: 4,      // design peak sun hours (winter-ish)
  autonomyDays: 2,  // days of battery without sun
  porch: null,      // from model
  lofts: true,
  frontSlider: false,
};

export function getModel(id) {
  return MODELS.find(m => m.id === id) || MODELS[0];
}

// Build a fresh design object for a model.
export function newDesign(modelId, foundation) {
  const m = getModel(modelId);
  const f = foundation || m.defaultFoundation;
  const d = m.dims[f];
  return {
    modelId: m.id,
    name: m.name,
    length: d.length,
    width: d.width,
    wallHeight: d.wallHeight,
    pitch: (m.pitchByFoundation && m.pitchByFoundation[f]) || m.pitch,
    options: { ...DEFAULT_OPTIONS, foundation: f, porch: m.porch, glazing: m.glazing || 'standard', frontSlider: m.door.style === 'sliding' },
  };
}

// ---------------------------------------------------------------------------
// Custom models: the TinyCrafter model file format (.tcmodel.json)
//   { "format": "tinycrafter-model", "version": 1, "model": { ...same shape as MODELS entries... } }
// A file may also hold "models": [ ... ] or be a bare model object.
export const BUILTIN_IDS = new Set(MODELS.map(m => m.id));
export const ROOM_TYPES = ['living', 'kitchen', 'bath', 'bedroom', 'gooseneck', 'laundry', 'closet', 'pantry'];

const num = (v, lo, hi) => typeof v === 'number' && isFinite(v) && v >= lo && v <= hi;
const slug = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);

// Returns { ok, errors: [], warnings: [], model } — model is normalized and ready to register.
export function validateModel(input) {
  const errors = [], warnings = [];
  const m0 = input && typeof input === 'object' ? input : {};
  const m = {};
  m.name = String(m0.name || '').trim().slice(0, 60);
  if (!m.name) errors.push('"name" is required.');
  m.id = slug(m0.id || m.name);
  if (!m.id) errors.push('"id" could not be made from the name.');
  if (BUILTIN_IDS.has(m.id)) { m.id += '-custom'; warnings.push(`id matched a built-in model, renamed to "${m.id}".`); }
  m.archetype = String(m0.archetype || 'Custom model').slice(0, 120);
  m.description = String(m0.description || '').slice(0, 800);
  m.source = m0.source ? String(m0.source).slice(0, 300) : undefined;
  m.sleeps = num(m0.sleeps, 1, 20) ? Math.round(m0.sleeps) : 2;
  m.roof = ['gable', 'shed', 'aframe'].includes(m0.roof) ? m0.roof : (errors.push('"roof" must be "gable", "shed" or "aframe".'), 'gable');
  m.pitch = num(m0.pitch, 1, 30) ? m0.pitch : (errors.push('"pitch" must be a number from 1 to 30 (rise per 12).'), 6);
  if (m0.pitchByFoundation) m.pitchByFoundation = { trailer: num(m0.pitchByFoundation.trailer, 1, 30) ? m0.pitchByFoundation.trailer : m.pitch, foundation: num(m0.pitchByFoundation.foundation, 1, 30) ? m0.pitchByFoundation.foundation : m.pitch };
  m.eave = { trailer: num(m0.eave?.trailer, 0, 2) ? m0.eave.trailer : 0.25, foundation: num(m0.eave?.foundation, 0, 3) ? m0.eave.foundation : 1.0 };
  if (m0.glazing === 'high') m.glazing = 'high';
  if (m0.dormers && m.roof === 'gable') m.dormers = true;
  // dimensions
  const dimOK = d => d && num(d.length, 10, 60) && num(d.width, 6, 24) && num(d.wallHeight, 0.5, 14);
  const dt = m0.dims?.trailer, df = m0.dims?.foundation;
  if (!dimOK(dt) && !dimOK(df)) errors.push('"dims" needs "trailer" and/or "foundation" with length (10–60), width (6–24) and wallHeight (0.5–14), in feet.');
  m.dims = {
    trailer: dimOK(dt) ? { length: dt.length, width: dt.width, wallHeight: dt.wallHeight } : dimOK(df) ? { length: Math.min(df.length, 40), width: 8, wallHeight: Math.min(df.wallHeight, 8) } : { length: 24, width: 8, wallHeight: 8 },
    foundation: dimOK(df) ? { length: df.length, width: df.width, wallHeight: df.wallHeight } : dimOK(dt) ? { ...dt } : { length: 24, width: 10, wallHeight: 8 },
  };
  if (!dimOK(dt) && dimOK(df)) warnings.push('No trailer size given; using an 8 ft wide road-legal version.');
  m.defaultFoundation = ['trailer', 'foundation'].includes(m0.defaultFoundation) ? m0.defaultFoundation : (dimOK(df) && !dimOK(dt) ? 'foundation' : 'trailer');
  m.porch = num(m0.porch, 0, 8) ? m0.porch : 0;
  // layout
  if (!Array.isArray(m0.layout) || !m0.layout.length) errors.push('"layout" must be a list of rooms from the rear of the house to the front.');
  m.layout = (Array.isArray(m0.layout) ? m0.layout : []).map((s, i) => {
    const seg = { type: s?.type, len: s?.len };
    if (!ROOM_TYPES.includes(seg.type)) errors.push(`layout[${i}].type "${s?.type}" must be one of: ${ROOM_TYPES.join(', ')}.`);
    if (seg.len !== 'flex' && !num(seg.len, 2, 40)) errors.push(`layout[${i}].len must be feet (2–40) or "flex".`);
    if (s?.label) seg.label = String(s.label).slice(0, 40);
    if (['queen', 'king', 'full'].includes(s?.bed)) seg.bed = s.bed;
    if (Array.isArray(s?.split) && s.split.length > 1) {
      seg.split = s.split.map((p, j) => {
        if (!ROOM_TYPES.includes(p?.type)) errors.push(`layout[${i}].split[${j}].type is not a room type.`);
        if (!num(p?.frac, 0.05, 0.95)) errors.push(`layout[${i}].split[${j}].frac must be 0.05–0.95.`);
        return { type: p?.type, frac: p?.frac, ...(p?.label ? { label: String(p.label).slice(0, 40) } : {}) };
      });
      const sum = seg.split.reduce((a, p) => a + (p.frac || 0), 0);
      if (Math.abs(sum - 1) > 0.02) errors.push(`layout[${i}].split fractions must add up to 1 (they add up to ${sum.toFixed(2)}).`);
    }
    return seg;
  });
  const flexCount = m.layout.filter(s => s.len === 'flex').length;
  if (m.layout.length && flexCount !== 1) errors.push(`Exactly one room needs "len": "flex" (found ${flexCount}). It absorbs the leftover length.`);
  const gn = m.layout.findIndex(s => s.type === 'gooseneck');
  if (gn >= 0) {
    if (gn !== m.layout.length - 1) errors.push('A "gooseneck" room must be the last (front) room.');
    m.gooseneck = num(m.layout[gn].len, 4, 12) ? m.layout[gn].len : 8;
  }
  // lofts
  m.lofts = (Array.isArray(m0.lofts) ? m0.lofts : []).slice(0, 2).map((l, i) => {
    const o = { name: String(l?.name || `Loft ${i + 1}`).slice(0, 40), len: num(l?.len, 3, 30) ? l.len : (errors.push(`lofts[${i}].len must be 3–30 ft.`), 6) };
    if (l?.fromEnd !== undefined || l?.end === 'front') o.fromEnd = 0; else o.from = 0;
    if (l?.bunks) o.bunks = true;
    return o;
  });
  if (m.lofts.length === 2 && m.lofts[0].from === m.lofts[1].from) errors.push('Two lofts must be at opposite ends (one with "end": "front").');
  if (m.roof === 'aframe') m.loftsOn = ['foundation'];
  // door
  const d = m0.door || {};
  if (d.style !== undefined && (d.style !== 'sliding' || d.end !== 'front')) errors.push('"door.style" must be "sliding" on a front door.');
  if (d.porch) { m.door = { porch: true }; if (!m.porch) { m.porch = 4; warnings.push('Door is on the porch, so a 4 ft porch was added.'); } }
  else if (d.end === 'front') m.door = { end: 'front', ...(d.style === 'sliding' ? { style: 'sliding' } : {}) };
  else if (Number.isInteger(d.segment) && d.segment >= 0 && d.segment < m.layout.length) m.door = { segment: d.segment };
  else { const li = m.layout.findIndex(s => s.type === 'living'); m.door = { segment: li >= 0 ? li : 0 }; warnings.push('No valid door given; it was put in the living room.'); }
  if (m0.gooseneck && gn < 0) warnings.push('"gooseneck" ignored: add a room with type "gooseneck" as the last room.');
  return { ok: !errors.length, errors, warnings, model: m };
}

// Accepts the parsed contents of a .tcmodel.json file and returns a list of raw models.
export function modelsFromFile(json) {
  if (Array.isArray(json)) return json;
  if (json && Array.isArray(json.models)) return json.models;
  if (json && json.model) return [json.model];
  return [json];
}

export function registerModels(list) {
  for (let i = MODELS.length - 1; i >= 0; i--) if (MODELS[i].custom) MODELS.splice(i, 1);
  for (const m of list) if (!BUILTIN_IDS.has(m.id)) MODELS.push({ ...m, custom: true });
}
export function removeModel(id) { const i = MODELS.findIndex(m => m.id === id && m.custom); if (i >= 0) MODELS.splice(i, 1); }

// Turn the current design into a model (its current size becomes the default for its foundation type).
export function designToModel(design, name) {
  const base = getModel(design.modelId);
  const f = design.options.foundation;
  const m = JSON.parse(JSON.stringify(base));
  delete m.custom;
  m.name = name || `${base.name} (custom)`;
  m.id = slug(m.name);
  m.dims[f] = { length: design.length, width: design.width, wallHeight: design.wallHeight };
  m.pitchByFoundation = { ...(base.pitchByFoundation || { trailer: base.pitch, foundation: base.pitch }), [f]: design.pitch };
  m.porch = design.options.porch ?? base.porch;
  m.defaultFoundation = f;
  if (f === 'foundation' && design.options.frontSlider !== undefined) {
    m.door = design.options.frontSlider
      ? { end: 'front', style: 'sliding' }
      : base.door.style === 'sliding' ? { end: 'front' } : base.door;
  }
  if (design.options.glazing === 'high') m.glazing = 'high'; else delete m.glazing;
  if (design.options.lofts === false) m.lofts = [];
  delete m.loftsOn;
  return m;
}
export function modelFile(models) {
  return { format: 'tinycrafter-model', version: 1, ...(models.length === 1 ? { model: models[0] } : { models }) };
}
