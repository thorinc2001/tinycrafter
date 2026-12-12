// TinyCrafter — UI controller.
import { MODELS, OPTIONS, getModel, newDesign, validateModel, modelsFromFile, registerModels, removeModel, designToModel, modelFile } from './models.js';
import { DEFAULT_PRICES } from './prices.js';
import { compute, ftIn } from './engine.js';
import * as D from './drawings.js';
import { HousePreview, Walkthrough } from './walkthrough.js';

const $ = s => document.querySelector(s);
const money = v => '$' + Math.round(v).toLocaleString();
const money2 = v => '$' + (Math.round(v * 100) / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const state = {
  design: newDesign(MODELS[0].id),
  prices: {},          // user overrides: key -> price
  projectId: null,
  tab: 'overview',
  result: null,
  progress: {},
  dirty: false,
};

// ---------------------------------------------------------------------------
// API (falls back to localStorage when the server is not reachable)
const api = {
  async get(path) { const r = await fetch(path); if (!r.ok) throw new Error(r.status); return r.json(); },
  async send(path, method, body) { const r = await fetch(path, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); if (!r.ok) throw new Error(r.status); return r.json(); },
};
let serverOK = true;
async function loadPrices() {
  try { state.prices = (await api.get('api/prices')).prices || {}; }
  catch { serverOK = false; try { state.prices = JSON.parse(localStorage.getItem('tc_prices') || '{}'); } catch { state.prices = {}; } }
}
let priceTimer;
function savePrices() {
  clearTimeout(priceTimer);
  priceTimer = setTimeout(async () => {
    if (serverOK) { try { await api.send('api/prices', 'PUT', { prices: state.prices }); flash('Prices saved'); return; } catch { serverOK = false; } }
    localStorage.setItem('tc_prices', JSON.stringify(state.prices)); flash('Prices saved (this browser)');
  }, 500);
}
// Custom models (server, or this browser when offline)
let customModels = [];
async function loadCustomModels() {
  if (serverOK) { try { customModels = (await api.get('api/models')).models || []; } catch { customModels = []; } }
  else { try { customModels = JSON.parse(localStorage.getItem('tc_models') || '[]'); } catch { customModels = []; } }
  customModels = customModels.map(m => validateModel(m)).filter(v => v.ok).map(v => v.model);
  registerModels(customModels);
}
async function storeCustomModel(m) {
  customModels = customModels.filter(x => x.id !== m.id).concat([m]);
  if (serverOK) { try { await api.send('api/models', 'POST', { model: m }); } catch { serverOK = false; } }
  if (!serverOK) localStorage.setItem('tc_models', JSON.stringify(customModels));
  registerModels(customModels);
}
async function deleteCustomModel(id) {
  customModels = customModels.filter(x => x.id !== id);
  if (serverOK) { try { await api.send('api/models/' + encodeURIComponent(id), 'DELETE'); } catch { /* already gone */ } }
  else localStorage.setItem('tc_models', JSON.stringify(customModels));
  removeModel(id);
}
function download(name, obj) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function showMessage(title, html) {
  $('#msgTitle').textContent = title; $('#msgBody').innerHTML = html;
  if (!$('#msgDialog').open) $('#msgDialog').showModal();
}
async function importFiles(files) {
  const report = [];
  let lastId = null;
  for (const file of files) {
    let json;
    try { json = JSON.parse(await file.text()); } catch (e) { report.push(`<p><b>${esc(file.name)}</b>: not valid JSON (${esc(e.message)}).</p>`); continue; }
    for (const raw of modelsFromFile(json)) {
      const v = validateModel(raw);
      if (v.ok) { // make sure it actually builds in both foundation types
        registerModels(customModels.concat([v.model]));
        for (const f of ['trailer', 'foundation']) { try { compute(newDesign(v.model.id, f)); } catch (e) { v.ok = false; v.errors.push(`Could not build the ${f} version: ${e.message}`); } }
        registerModels(customModels);
      }
      if (v.ok) { await storeCustomModel(v.model); lastId = v.model.id; }
      report.push(`<p><b>${esc(v.model.name || file.name)}</b>: ${v.ok ? '<span style="color:var(--ok)">imported ✓</span>' : '<span style="color:var(--err)">not imported</span>'}</p>` +
        (v.errors.length ? `<ul>${v.errors.map(e => `<li style="color:var(--err)">${esc(e)}</li>`).join('')}</ul>` : '') +
        (v.warnings.length ? `<ul>${v.warnings.map(e => `<li class="muted">${esc(e)}</li>`).join('')}</ul>` : ''));
    }
  }
  renderGallery();
  if (lastId) selectModel(lastId);
  showMessage('Import models', report.join('') || '<p>No models found in the file.</p>');
}
function selectModel(id) {
  const opts = state.design.options;
  state.design = newDesign(id);
  for (const k of ['power', 'shoreService', 'heater', 'waterHeater', 'cooktop', 'fridge', 'water', 'toilet', 'insulation', 'climate', 'siding', 'sunHours', 'autonomyDays']) state.design.options[k] = opts[k];
  state.projectId = null; state.progress = {}; state.dirty = false;
  $('#projectName').value = '';
  renderOptions(); recompute();
}

function priceTable() {
  const out = {};
  for (const [k, v] of Object.entries(DEFAULT_PRICES)) out[k] = { ...v, price: state.prices[k] ?? v.price };
  return out;
}
function flash(t) { const el = $('#saveState'); el.textContent = t; clearTimeout(flash.t); flash.t = setTimeout(() => { el.textContent = state.dirty ? 'Unsaved changes' : ''; }, 2200); }

// ---------------------------------------------------------------------------
function recompute() {
  state.result = compute(state.design, priceTable());
  renderGalleryActive();
  render();
}
function markDirty() { state.dirty = true; $('#saveState').textContent = 'Unsaved changes'; }

// ---------------------------------------------------------------------------
// Gallery
function renderGallery() {
  const list = $('#modelList');
  const cards = MODELS.map(m => {
    let r;
    try { r = compute(newDesign(m.id)); } catch { return ''; }
    return `<div class="model-card" role="button" tabindex="0" data-model="${m.id}">
      <div class="thumb">${D.thumbnail(r)}</div>
      <div class="name">${esc(m.name)} ${m.custom ? '<span class="pill">custom</span>' : ''}</div>
      <div class="meta">${Math.round(r.g.floorArea + r.g.loftArea)} sf · sleeps ${m.sleeps} · ${m.defaultFoundation === 'trailer' ? 'on wheels' : 'foundation'}</div>
      ${m.custom ? `<div class="card-actions"><span class="link" data-export="${m.id}">Export</span> · <span class="link danger" data-delete="${m.id}">Delete</span></div>` : ''}
    </div>`;
  }).join('');
  list.innerHTML = `<div class="gallery-actions"><button class="btn small" id="btnImport">Import model…</button><input type="file" id="importFile" accept=".json,application/json" multiple hidden></div>` + cards;
  $('#btnImport').addEventListener('click', () => $('#importFile').click());
  $('#importFile').addEventListener('change', e => { if (e.target.files.length) importFiles([...e.target.files]); e.target.value = ''; });
  list.querySelectorAll('.model-card').forEach(b => {
    const go = () => {
      if (state.dirty && !confirm('Switch models? Unsaved changes to this design will be lost.')) return;
      selectModel(b.dataset.model);
    };
    b.addEventListener('click', e => { if (e.target.closest('[data-export],[data-delete]')) return; go(); });
    b.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
  });
  list.querySelectorAll('[data-export]').forEach(s => s.addEventListener('click', () => {
    const m = customModels.find(x => x.id === s.dataset.export); if (m) download(`${m.id}.tcmodel.json`, modelFile([m]));
  }));
  list.querySelectorAll('[data-delete]').forEach(s => s.addEventListener('click', async () => {
    const m = getModel(s.dataset.delete);
    if (!confirm(`Delete the custom model "${m.name}"? Saved designs that use it won't open until it's imported again.`)) return;
    await deleteCustomModel(s.dataset.delete);
    if (state.design.modelId === s.dataset.delete) selectModel(MODELS[0].id);
    renderGallery(); renderGalleryActive();
  }));
  renderGalleryActive();
}
function renderGalleryActive() {
  document.querySelectorAll('.model-card').forEach(b => b.classList.toggle('active', b.dataset.model === state.design.modelId));
}

// ---------------------------------------------------------------------------
// Options panel
function renderOptions() {
  const d = state.design, o = d.options, m = getModel(d.modelId);
  const trailer = o.foundation === 'trailer';
  const isA = m.roof === 'aframe';
  const range = (key, label, min, max, step, val, fmt, target = 'design') => `
    <div class="field"><label>${label} <span id="v_${key}">${fmt(val)}</span></label>
    <input type="range" data-key="${key}" data-target="${target}" min="${min}" max="${max}" step="${step}" value="${val}"></div>`;
  const select = key => `<div class="field"><label>${OPTIONS[key].label}</label><select data-opt="${key}">${OPTIONS[key].choices.map(c => `<option value="${c.value}" ${o[key] === c.value ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}</select></div>`;
  const powerShore = o.power !== 'solar', powerSolar = o.power !== 'shore';
  $('#optionsPanel').innerHTML = `
    <div class="opt-group"><h5>Foundation</h5>
      <div class="seg">${OPTIONS.foundation.choices.map(c => `<button data-found="${c.value}" class="${o.foundation === c.value ? 'on' : ''}">${c.value === 'trailer' ? 'On wheels' : 'Foundation'}</button>`).join('')}</div>
    </div>
    <div class="opt-group"><h5>Size &amp; shape</h5>
      ${range('length', 'Length (overall)', trailer ? 12 : 12, trailer ? 40 : 48, 0.5, d.length, ftIn)}
      ${range('width', 'Width (walls)', trailer ? 7 : 8, trailer ? 12 : 20, 0.25, d.width, ftIn)}
      ${range('wallHeight', isA ? 'Knee wall height' : 'Wall height', isA ? 0.5 : 6, isA ? 4 : 11, 0.25, d.wallHeight, ftIn)}
      ${range('pitch', 'Roof pitch', isA ? 14 : 2, isA ? 28 : 14, 1, d.pitch, v => `${v}/12`)}
      ${range('porch', 'Porch depth', 0, 8, 0.5, o.porch ?? 0, ftIn, 'option')}
      ${m.lofts.length ? `<label class="toggle"><input type="checkbox" data-opt-bool="lofts" ${o.lofts !== false ? 'checked' : ''}> Include loft${m.lofts.length > 1 ? 's' : ''}</label>` : ''}
      <div style="margin-top:8px"><button class="btn small secondary" id="btnResetDims">Reset to model defaults</button></div>
    </div>
    <div class="opt-group"><h5>Power</h5>
      ${select('power')}
      ${powerShore ? select('shoreService') : ''}
      ${powerSolar ? `
        <div class="field"><label>Design sun hours/day <span class="muted">winter ≈ 3–4</span></label><input type="number" min="1" max="8" step="0.5" data-num="sunHours" value="${o.sunHours}"></div>
        <div class="field"><label>Battery autonomy (days without sun)</label><input type="number" min="0.5" max="5" step="0.5" data-num="autonomyDays" value="${o.autonomyDays}"></div>` : ''}
    </div>
    <div class="opt-group"><h5>Heat &amp; hot water</h5>${select('heater')}${select('waterHeater')}${select('climate')}${select('insulation')}</div>
    <div class="opt-group"><h5>Kitchen</h5>${select('cooktop')}${select('fridge')}</div>
    <div class="opt-group"><h5>Water &amp; waste</h5>${select('water')}${select('toilet')}</div>
    <div class="opt-group"><h5>Exterior</h5>${select('siding')}${select('glazing')}
      ${!trailer ? `<label class="toggle"><input type="checkbox" data-opt-bool="frontSlider" ${o.frontSlider ? 'checked' : ''}> Sliding glass front door</label><p class="muted" style="font-size:12px;margin:4px 0 0">Replaces the current entry; porch depth is unchanged.</p>` : ''}
    </div>
    <div class="opt-group"><h5>Model file</h5>
      <p class="muted" style="font-size:12px;margin:0 0 8px">Save this design as a reusable model, or export it as a .tcmodel.json file to share or edit.</p>
      <button class="btn small" id="btnSaveModel">Save as new model…</button>
      <button class="btn small secondary" id="btnExportModel">Export model file</button>
    </div>
  `;
  const P = $('#optionsPanel');
  P.querySelectorAll('input[type=range]').forEach(inp => inp.addEventListener('input', () => {
    const v = +inp.value, k = inp.dataset.key;
    if (inp.dataset.target === 'option') state.design.options[k] = v; else state.design[k] = v;
    $('#v_' + k).textContent = k === 'pitch' ? `${v}/12` : ftIn(v);
    markDirty(); scheduleRecompute();
  }));
  P.querySelectorAll('select[data-opt]').forEach(s => s.addEventListener('change', () => {
    state.design.options[s.dataset.opt] = s.value; markDirty();
    if (s.dataset.opt === 'power') renderOptions();
    recompute();
  }));
  P.querySelectorAll('input[data-num]').forEach(i => i.addEventListener('change', () => { state.design.options[i.dataset.num] = +i.value; markDirty(); recompute(); }));
  P.querySelectorAll('input[data-opt-bool]').forEach(i => i.addEventListener('change', () => { state.design.options[i.dataset.optBool] = i.checked; markDirty(); recompute(); }));
  P.querySelectorAll('[data-found]').forEach(b => b.addEventListener('click', () => {
    const f = b.dataset.found; if (f === state.design.options.foundation) return;
    const fresh = newDesign(state.design.modelId, f);
    Object.assign(state.design, { length: fresh.length, width: fresh.width, wallHeight: fresh.wallHeight, pitch: fresh.pitch });
    state.design.options.foundation = f; markDirty(); renderOptions(); recompute();
  }));
  $('#btnSaveModel').addEventListener('click', async () => {
    const name = prompt('Name for the new model:', `${getModel(state.design.modelId).name} (custom)`);
    if (!name) return;
    const v = validateModel(designToModel(state.design, name));
    if (!v.ok) { showMessage('Could not save model', `<ul>${v.errors.map(e => `<li>${esc(e)}</li>`).join('')}</ul>`); return; }
    await storeCustomModel(v.model);
    renderGallery(); selectModel(v.model.id); flash('Model saved');
  });
  $('#btnExportModel').addEventListener('click', () => {
    const m = designToModel(state.design, state.design.name && state.design.name !== getModel(state.design.modelId).name ? state.design.name : getModel(state.design.modelId).name);
    download(`${m.id}.tcmodel.json`, modelFile([m]));
  });
  $('#btnResetDims').addEventListener('click', () => {
    const fresh = newDesign(state.design.modelId, state.design.options.foundation);
    Object.assign(state.design, { length: fresh.length, width: fresh.width, wallHeight: fresh.wallHeight, pitch: fresh.pitch });
    state.design.options.porch = fresh.options.porch; state.design.options.lofts = true;
    markDirty(); renderOptions(); recompute();
  });
}
let rcTimer; function scheduleRecompute() { clearTimeout(rcTimer); rcTimer = setTimeout(recompute, 60); }

// ---------------------------------------------------------------------------
// Views
function render() {
  const r = state.result;
  const v = $('#view');
  const walk = state.tab === 'walk';
  $('#walkView').hidden = !walk; v.hidden = walk;
  if (walk) { startWalk(); return; } else stopWalk();
  const scroll = v.scrollTop;
  const previewCanvas = state.tab === 'overview' ? v.querySelector('#housePreviewCanvas') : null;
  v.innerHTML = ({ overview, plans, electrical, plumbing, materials, guide, prices })[state.tab](r);
  if (previewCanvas) {
    previewCanvas.setAttribute('aria-label', `Interactive 3D exterior model of ${state.design.name || r.g.model.name}`);
    v.querySelector('#housePreviewCanvas').replaceWith(previewCanvas);
  }
  bindView(state.tab);
  if (state.tab === 'overview') {
    try {
      if (!housePreview) housePreview = new HousePreview($('#housePreviewCanvas'));
      housePreview.load(r);
    } catch (e) {
      const error = document.createElement('p');
      error.className = 'preview-error';
      error.textContent = `3D preview unavailable: ${e.message}`;
      $('.house-preview-wrap').append(error);
    }
  } else if (housePreview) {
    housePreview.dispose();
    housePreview = null;
  }
  v.scrollTop = scroll;
}

function overview(r) {
  const g = r.g, m = g.model, mat = r.materials, wt = r.weight;
  const cats = Object.entries(mat.byCat).sort((a, b) => b[1] - a[1]);
  const maxCat = cats[0] ? cats[0][1] : 1;
  const powerTxt = { shore: `${r.shore.service} shore`, solar: `${r.solar.arrayKw} kW PV · ${r.solar.storedKwh} kWh`, hybrid: `${r.shore.service} + ${r.solar.arrayKw} kW PV` }[r.design.options.power];
  return `
  <div class="card hero">
    <div class="hero-copy">
      <h3>${esc(state.design.name || m.name)} <span class="pill">${g.trailer ? 'On wheels' : 'Foundation'}</span></h3>
      <p class="desc">${esc(m.description)}</p>
      <span class="hero-style">${m.archetype}</span>
    </div>
    <div class="house-preview-wrap">
      <canvas id="housePreviewCanvas" aria-label="Interactive 3D exterior model of ${esc(state.design.name || m.name)}"></canvas>
      <div class="preview-caption"><span>3D EXTERIOR</span><span>Drag to orbit · scroll to zoom</span></div>
    </div>
  </div>
  <div class="stats">
    <div class="stat"><div class="k">Living area</div><div class="v">${Math.round(g.floorArea + g.loftArea)} sf</div><div class="s">${Math.round(g.floorArea)} main${g.loftArea ? ` + ${Math.round(g.loftArea)} loft` : ''}</div></div>
    <div class="stat"><div class="k">Footprint</div><div class="v">${ftIn(g.L)} × ${ftIn(g.W)}</div><div class="s">${ftIn(g.totalHeight)} tall</div></div>
    <div class="stat"><div class="k">Material cost</div><div class="v">${money(mat.total)}</div><div class="s">incl. ${mat.contPct}% contingency</div></div>
    <div class="stat"><div class="k">Est. weight</div><div class="v">${(wt.gross / 1000).toFixed(1)}k lb</div><div class="s">${g.trailer ? `${wt.axles} axles` : 'on piers'}</div></div>
    <div class="stat"><div class="k">Energy use</div><div class="v">${(r.loads.dailyWh / 1000).toFixed(1)} kWh/d</div><div class="s">peak ≈ ${r.loads.peakW.toLocaleString()} W</div></div>
    <div class="stat"><div class="k">Power</div><div class="v" style="font-size:16px">${powerTxt}</div><div class="s">${r.loads.heater.label}</div></div>
    <div class="stat"><div class="k">Labor</div><div class="v">${r.instructions.totalHours} h</div><div class="s">experienced 2-person crew</div></div>
  </div>
  <div class="grid2">
    <div class="card"><h3>Design checks</h3><ul class="checks">${r.checks.map(c => `<li class="${c.level}">${esc(c.text)}</li>`).join('')}</ul></div>
    <div class="card"><h3>Cost by category</h3>
      ${cats.map(([c, v]) => `<div class="cost-row"><span>${esc(c)}</span><div class="bar"><span style="width:${(v / maxCat * 100).toFixed(1)}%"></span></div><span class="num" style="text-align:right">${money(v)}</span></div>`).join('')}
      <div class="cost-row" style="font-weight:700;border-top:1px solid var(--line);padding-top:6px"><span>Total (incl. contingency)</span><span></span><span style="text-align:right">${money(mat.total)}</span></div>
      <p class="muted" style="font-size:12px">Materials only, at the prices in the Prices tab. Labor, delivery, permits and certification are not included.</p>
    </div>
  </div>
  <div class="grid2">
    <div class="card drawing">${D.floorPlan(r, { maxW: 760 })}</div>
    <div class="card drawing">${D.endElevation(r, 'front')}</div>
  </div>`;
}

function plans(r) {
  const g = r.g;
  return `
  <div class="card drawing">${D.floorPlan(r)}</div>
  ${g.lofts.length ? `<div class="card drawing">${D.loftPlan(r)}</div>` : ''}
  <div class="card drawing">${D.sideElevation(r, 'L')}</div>
  <div class="card drawing">${D.sideElevation(r, 'R')}</div>
  <div class="grid2"><div class="card drawing">${D.endElevation(r, 'front')}</div><div class="card drawing">${D.endElevation(r, 'rear')}</div></div>
  <div class="card drawing">${D.framingElevation(r, 'L')}</div>
  <div class="card drawing">${D.framingElevation(r, 'R')}</div>
  <div class="card"><h3>Openings schedule</h3><table><thead><tr><th>#</th><th>Type</th><th>Wall</th><th>Location</th><th class="num">Size (W×H)</th><th class="num">Sill</th><th>Notes</th></tr></thead><tbody>
  ${g.openings.map((o, i) => `<tr><td>${i + 1}</td><td>${o.kind === 'door' ? 'Door' : 'Window'}</td><td>${{ L: 'Left (door side)', R: 'Right', rear: 'Rear', front: 'Front' }[o.wall]}</td><td>${ftIn(o.x)} ${o.wall === 'L' || o.wall === 'R' ? 'from rear' : 'from left'}</td><td class="num">${Math.round(o.w * 12)}" × ${Math.round(o.h * 12)}"</td><td class="num">${ftIn(o.sill)}</td><td>${esc(o.label)}${o.egress ? ' · egress' : ''}</td></tr>`).join('')}
  </tbody></table></div>
  <div class="card"><h3>Key dimensions</h3><table><tbody>
    <tr><td>Interior length</td><td>${ftIn(g.Li)}</td><td>Roof</td><td>${g.roof === 'shed' ? 'Shed' : g.roof === 'aframe' ? 'A-frame' : 'Gable'} ${g.pitch}/12, ${ftIn(g.eave)} overhangs</td></tr>
    <tr><td>Wall height</td><td>${ftIn(g.H)}${g.roof === 'shed' ? ` (high wall ${ftIn(g.H + g.rise)})` : ''}</td><td>Rafters</td><td>${r.th.rafter} @ 24" o.c., ${ftIn(g.rafterLen)}</td></tr>
    <tr><td>Floor height above grade</td><td>${ftIn(g.floorZ)}</td><td>Peak inside</td><td>${ftIn(g.peakInterior)} above floor</td></tr>
    <tr><td>Overall height</td><td>${ftIn(g.totalHeight)}</td><td>Overall width</td><td>${ftIn(g.overallWidth)} incl. eaves</td></tr>
    ${g.lofts.length ? `<tr><td>Loft deck height</td><td>${ftIn(6.75)}</td><td>Loft headroom</td><td>${ftIn(g.loftHeadroom)} at peak</td></tr>` : ''}
  </tbody></table></div>`;
}

function electrical(r) {
  const o = r.design.options, sol = r.solar, ld = r.loads;
  return `
  <div class="card drawing">${D.oneLine(r)}</div>
  <div class="card drawing">${D.floorPlan(r, { electrical: true })}</div>
  <div class="grid2">
    <div class="card"><h3>Daily energy budget</h3><table><thead><tr><th>Load</th><th class="num">Watts</th><th class="num">h/day</th><th class="num">Wh/day</th></tr></thead><tbody>
      ${ld.items.map(i => `<tr><td>${esc(i.name)}</td><td class="num">${i.watts.toLocaleString()}</td><td class="num">${i.hours}</td><td class="num">${i.wh.toLocaleString()}</td></tr>`).join('')}
      <tr class="total"><td>Total</td><td></td><td></td><td class="num">${ld.dailyWh.toLocaleString()}</td></tr></tbody></table>
      <p class="muted" style="font-size:12px">Heating is shown for the coldest design month. Peak simultaneous load ≈ ${ld.peakW.toLocaleString()} W${ld.needs240 ? ', and 240 V appliances are present' : ''}.</p>
    </div>
    <div class="card"><h3>${o.power === 'shore' ? 'Shore power' : 'Solar & battery sizing'}</h3>
      ${o.power !== 'shore' ? `<table><tbody>
        <tr><td>Array</td><td><b>${sol.panels} × 410 W = ${sol.arrayKw} kW</b> (${sol.arrayW.toLocaleString()} W needed)</td></tr>
        <tr><td>Fits on roof</td><td>${sol.fitOnRoof} panels${sol.groundMount ? ' → ground-mount the rest' : ''}</td></tr>
        <tr><td>Production</td><td>≈ ${sol.dailyProductionKwh} kWh/day at ${sol.psh} sun-hours</td></tr>
        <tr><td>Battery</td><td><b>${sol.modules} × 5.12 kWh = ${sol.storedKwh} kWh</b> LiFePO4 48 V (${sol.batteryKwh} kWh needed for ${sol.days} day(s))</td></tr>
        <tr><td>Inverter</td><td><b>${sol.inverter / 1000} kW</b> all-in-one, ${sol.splitPhase ? '120/240 V split-phase' : '120 V'}</td></tr>
      </tbody></table>` : ''}
      ${o.power !== 'solar' ? `<h4>Shore service</h4><p>${esc(OPTIONS.shoreService.choices.find(c => c.value === o.shoreService).label)}. Usable ≈ ${r.shore.usableW.toLocaleString()} W continuous${r.shore.ok ? ', which covers the estimated peak.' : ' — <b>below the estimated peak</b>.'}${o.power === 'hybrid' ? ' In hybrid mode the shore inlet feeds the inverter\'s AC input. The batteries charge whenever you are plugged in, and the house switches to battery automatically when you unplug.' : ''}</p>` : ''}
    </div>
  </div>
  <div class="card"><h3>Panel schedule — ${r.circuits.spaces}-space load center, ${r.circuits.poles} poles used</h3><table><thead><tr><th>#</th><th>Circuit</th><th class="num">Volts</th><th class="num">Breaker</th><th>Wire</th><th class="num">Est. run</th></tr></thead><tbody>
    ${r.circuits.list.map((c, i) => `<tr><td>${i + 1}</td><td>${esc(c.name)}</td><td class="num">${c.volts}</td><td class="num">${c.amps} A ${c.poles}P</td><td>${esc(c.wire)}</td><td class="num">${c.length} ft</td></tr>`).join('')}
  </tbody></table><p class="muted" style="font-size:12px">Planning only. Final conductor sizes, AFCI/GFCI requirements and grounding must follow the NEC as adopted locally (Art. 551 for RVs, 690 for solar, 706 for batteries).</p></div>`;
}

function plumbing(r) {
  const o = r.design.options;
  const lines = r.materials.lines.filter(l => ['Plumbing', 'Propane', 'Bathroom', 'Kitchen'].includes(l.cat));
  return `
  <div class="card drawing">${D.plumbingSchematic(r)}</div>
  <div class="grid2">
    <div class="card"><h3>System summary</h3><table><tbody>
      <tr><td>Fresh water</td><td>${esc(OPTIONS.water.choices.find(c => c.value === o.water).label)}</td></tr>
      <tr><td>Water heater</td><td>${esc(OPTIONS.waterHeater.choices.find(c => c.value === o.waterHeater).label)}</td></tr>
      <tr><td>Toilet / waste</td><td>${esc(OPTIONS.toilet.choices.find(c => c.value === o.toilet).label)}</td></tr>
      <tr><td>Space heat</td><td>${esc(r.loads.heater.label)} — design load ${r.th.peakBtu.toLocaleString()} BTU/h at ΔT ${r.th.climate.dT}°F</td></tr>
      <tr><td>Envelope</td><td>Walls ≈ R-${r.th.Rw}, roof ≈ R-${r.th.Rr}, floor ≈ R-${r.th.Rf} (effective, incl. framing)</td></tr>
    </tbody></table></div>
    <div class="card"><h3>Fixtures &amp; fittings</h3><table><tbody>${lines.map(l => `<tr><td>${esc(l.item)}</td><td class="num">${fmtQty(l.qty)} ${esc(l.unit)}</td></tr>`).join('')}</tbody></table></div>
  </div>`;
}

const fmtQty = q => (Math.round(q * 100) / 100).toLocaleString();
function materials(r) {
  const mat = r.materials;
  const cats = [...new Set(mat.lines.map(l => l.cat))];
  return `
  <div class="toolbar"><button class="btn" id="btnCsv">Export CSV</button><span class="muted">Edit any unit price. It's saved for future designs and the totals update right away.</span></div>
  <div class="card" style="padding:0"><table><thead><tr><th>Item</th><th>Notes</th><th class="num">Qty</th><th>Unit</th><th class="num">Unit price</th><th class="num">Total</th></tr></thead><tbody>
  ${cats.map(c => {
    const ls = mat.lines.filter(l => l.cat === c);
    return `<tr class="cat"><td colspan="5">${esc(c)}</td><td class="num">${money(mat.byCat[c])}</td></tr>` + ls.map(l => `<tr><td>${esc(l.item)}</td><td class="muted">${esc(l.note)}</td><td class="num">${fmtQty(l.qty)}</td><td>${esc(l.unit)}</td><td class="num"><input class="price ${state.prices[l.key] !== undefined ? 'changed' : ''}" data-price="${l.key}" value="${l.price}" inputmode="decimal"></td><td class="num">${money2(l.total)}</td></tr>`).join('');
  }).join('')}
  <tr class="total"><td colspan="5">Subtotal</td><td class="num">${money(mat.subtotal)}</td></tr>
  <tr><td colspan="5">Contingency (${mat.contPct}%)</td><td class="num">${money(mat.contingency)}</td></tr>
  <tr class="total"><td colspan="5">Total materials</td><td class="num">${money(mat.total)}</td></tr>
  </tbody></table></div>`;
}

function guide(r) {
  const ins = r.instructions;
  const total = ins.phases.reduce((s, p) => s + p.steps.length, 0);
  const done = Object.values(state.progress).filter(Boolean).length;
  return `
  <div class="card"><h3>Build guide — ${ins.phases.length} phases, about ${ins.totalHours} labor hours</h3>
  <div class="progress"><span style="width:${(done / total * 100).toFixed(1)}%"></span></div>
  <span class="muted">${done} of ${total} steps checked off. Progress is saved with the design.</span></div>
  ${ins.phases.map((p, pi) => `<details class="phase" ${pi < 2 ? 'open' : ''}><summary><span>${pi + 1}. ${esc(p.title)}</span><span class="hrs">≈ ${p.hours} h</span></summary>
    <ol>${p.steps.map((s, si) => { const id = `${pi}-${si}`; const on = !!state.progress[id]; return `<li class="${on ? 'done' : ''}"><label><input type="checkbox" data-step="${id}" ${on ? 'checked' : ''}><span>${esc(s)}</span></label></li>`; }).join('')}</ol>
    ${p.notes.map(n => `<div class="note">⚠ ${esc(n)}</div>`).join('')}
  </details>`).join('')}`;
}

function prices() {
  const P = priceTable();
  return `
  <div class="toolbar"><input type="search" id="priceSearch" placeholder="Search items…"><button class="btn secondary" id="btnResetPrices">Reset all to defaults</button><span class="muted">${Object.keys(state.prices).length} custom price(s)${serverOK ? ', saved on the server' : ', saved in this browser'}.</span></div>
  <div class="card" style="padding:0"><table id="priceTbl"><thead><tr><th>Item</th><th>Unit</th><th class="num">Default</th><th class="num">Your price</th></tr></thead><tbody>
  ${Object.entries(P).map(([k, v]) => `<tr data-search="${esc((v.label + ' ' + k).toLowerCase())}"><td>${esc(v.label)}</td><td>${esc(v.unit)}</td><td class="num muted">${DEFAULT_PRICES[k].price}</td><td class="num"><input class="price ${state.prices[k] !== undefined ? 'changed' : ''}" data-price="${k}" value="${v.price}" inputmode="decimal"></td></tr>`).join('')}
  </tbody></table></div>`;
}

function bindView(tab) {
  const v = $('#view');
  v.querySelectorAll('input[data-price]').forEach(i => i.addEventListener('change', () => {
    const k = i.dataset.price, val = parseFloat(i.value);
    if (!isFinite(val) || val < 0) { i.value = priceTable()[k].price; return; }
    if (val === DEFAULT_PRICES[k].price) delete state.prices[k]; else state.prices[k] = val;
    savePrices(); recompute();
  }));
  if (tab === 'materials') $('#btnCsv').addEventListener('click', exportCsv);
  if (tab === 'prices') {
    $('#priceSearch').addEventListener('input', e => { const q = e.target.value.toLowerCase(); v.querySelectorAll('#priceTbl tbody tr').forEach(tr => { tr.hidden = !tr.dataset.search.includes(q); }); });
    $('#btnResetPrices').addEventListener('click', () => { if (confirm('Reset all prices to the defaults?')) { state.prices = {}; savePrices(); recompute(); } });
  }
  if (tab === 'guide') v.querySelectorAll('input[data-step]').forEach(i => i.addEventListener('change', () => { state.progress[i.dataset.step] = i.checked; markDirty(); render(); }));
}

function exportCsv() {
  const r = state.result, mat = r.materials;
  const q = s => `"${String(s).replace(/"/g, '""')}"`;
  const rows = [['Category', 'Item', 'Notes', 'Qty', 'Unit', 'Unit price', 'Total']];
  mat.lines.forEach(l => rows.push([l.cat, l.item, l.note, fmtQty(l.qty), l.unit, l.price, (Math.round(l.total * 100) / 100)]));
  rows.push([], ['', 'Subtotal', '', '', '', '', Math.round(mat.subtotal)], ['', `Contingency ${mat.contPct}%`, '', '', '', '', Math.round(mat.contingency)], ['', 'Total', '', '', '', '', Math.round(mat.total)]);
  const blob = new Blob([rows.map(r => r.map(q).join(',')).join('\n')], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${(state.design.name || 'tinycrafter').replace(/[^\w\- ]+/g, '').trim() || 'tinycrafter'} materials.csv`;
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ---------------------------------------------------------------------------
// Walkthrough
let walker = null, walkDesignKey = null, housePreview = null;
function startWalk() {
  try {
    if (!walker) {
      walker = new Walkthrough($('#walkCanvas'), $('#walkHud'));
      document.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); walker.setView(b.dataset.view); }));
    }
    const key = JSON.stringify(state.design);
    if (key !== walkDesignKey) { walker.load(state.result); walkDesignKey = key; }
    walker.start();
  } catch (e) {
    $('#walkHud').textContent = '3D view unavailable: ' + e.message;
  }
}
function stopWalk() { if (walker) walker.stop(); }

// ---------------------------------------------------------------------------
// Projects
function currentPayload() {
  state.design.name = $('#projectName').value.trim() || getModel(state.design.modelId).name;
  return { id: state.projectId, name: state.design.name, design: state.design, progress: state.progress };
}
async function saveProject() {
  const p = currentPayload();
  try {
    if (!serverOK) throw new Error('offline');
    const res = await api.send('api/projects' + (p.id ? '/' + encodeURIComponent(p.id) : ''), p.id ? 'PUT' : 'POST', p);
    state.projectId = res.id;
  } catch {
    const all = JSON.parse(localStorage.getItem('tc_projects') || '{}');
    p.id = p.id || 'local-' + Date.now(); state.projectId = p.id; p.updated = new Date().toISOString(); all[p.id] = p;
    localStorage.setItem('tc_projects', JSON.stringify(all));
  }
  state.dirty = false; flash('Saved');
}
async function listProjects() {
  if (serverOK) { try { return (await api.get('api/projects')).projects; } catch { serverOK = false; } }
  return Object.values(JSON.parse(localStorage.getItem('tc_projects') || '{}'));
}
async function openDialog() {
  const list = await listProjects();
  const el = $('#projectList');
  el.innerHTML = list.length ? list.sort((a, b) => (b.updated || '').localeCompare(a.updated || '')).map(p => `<div class="row"><div><b>${esc(p.name)}</b><div class="muted" style="font-size:12px">${esc(getModel(p.modelId || (p.design && p.design.modelId)).name)} · ${p.updated ? new Date(p.updated).toLocaleString() : ''}</div></div><div><button class="btn small" data-open="${esc(p.id)}">Open</button> <button class="btn small ghost" style="color:var(--err)" data-del="${esc(p.id)}">Delete</button></div></div>`).join('') : '<p class="muted">No saved designs yet.</p>';
  el.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', async e => { e.preventDefault(); await loadProject(b.dataset.open); $('#openDialog').close(); }));
  el.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', async e => {
    e.preventDefault(); if (!confirm('Delete this design? This cannot be undone.')) return;
    if (serverOK && !b.dataset.del.startsWith('local-')) await api.send('api/projects/' + encodeURIComponent(b.dataset.del), 'DELETE');
    else { const all = JSON.parse(localStorage.getItem('tc_projects') || '{}'); delete all[b.dataset.del]; localStorage.setItem('tc_projects', JSON.stringify(all)); }
    openDialog();
  }));
  if (!$('#openDialog').open) $('#openDialog').showModal();
}
async function loadProject(id) {
  let p;
  if (serverOK && !id.startsWith('local-')) p = await api.get('api/projects/' + encodeURIComponent(id));
  else p = JSON.parse(localStorage.getItem('tc_projects') || '{}')[id];
  if (!p) return;
  if (!MODELS.some(m => m.id === p.design.modelId)) { showMessage('Model missing', `<p>This design uses the custom model "<b>${esc(p.design.modelId)}</b>", which isn't installed. Import its .tcmodel.json file, then open the design again.</p>`); return; }
  const base = newDesign(p.design.modelId, p.design.options.foundation);
  state.design = { ...base, ...p.design, options: { ...base.options, ...p.design.options } };
  state.progress = p.progress || {}; state.projectId = p.id; state.dirty = false;
  $('#projectName').value = p.name || '';
  renderOptions(); recompute(); flash('Opened');
}

// ---------------------------------------------------------------------------
// Print plan set
function printSet() {
  const r = state.result, g = r.g;
  const page = (title, body) => `<div class="print-page"><h2>${esc(state.design.name || g.model.name)} — ${title}</h2>${body}</div>`;
  $('#printRoot').innerHTML = [
    page('Cover & summary', `<p>${esc(g.model.description)}</p>${D.sideElevation(r, 'L')}<ul class="checks">${r.checks.map(c => `<li class="${c.level}">${esc(c.text)}</li>`).join('')}</ul>`),
    page('Floor plan', D.floorPlan(r) + (g.lofts.length ? D.loftPlan(r) : '')),
    page('Elevations', D.sideElevation(r, 'R') + D.endElevation(r, 'front') + D.endElevation(r, 'rear')),
    page('Framing', D.framingElevation(r, 'L') + D.framingElevation(r, 'R')),
    page('Electrical', D.oneLine(r) + D.floorPlan(r, { electrical: true })),
    page('Plumbing & gas', D.plumbingSchematic(r)),
    page('Materials', materials(r).replace(/<input[^>]*value="([^"]*)"[^>]*>/g, '$$$1').replace(/<div class="toolbar">[\s\S]*?<\/div>/, '')),
    page('Build guide', guide(r).replace(/<input[^>]*>/g, '☐').replace(/<details/g, '<details open')),
  ].join('');
  setTimeout(() => window.print(), 50);
}

// ---------------------------------------------------------------------------
function initTabs() {
  document.querySelectorAll('#tabs button').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('#tabs button').forEach(x => x.classList.toggle('active', x === b));
    state.tab = b.dataset.tab; render();
  }));
}

async function init() {
  initTabs();
  await loadPrices();
  await loadCustomModels();
  renderGallery();
  renderOptions();
  recompute();
  $('#btnSave').addEventListener('click', saveProject);
  $('#btnOpen').addEventListener('click', openDialog);
  $('#btnPrint').addEventListener('click', printSet);
  $('#btnNew').addEventListener('click', () => {
    if (state.dirty && !confirm('Start a new design? Unsaved changes will be lost.')) return;
    state.design = newDesign(state.design.modelId); state.projectId = null; state.progress = {}; state.dirty = false;
    $('#projectName').value = ''; renderOptions(); recompute();
  });
  $('#projectName').addEventListener('input', () => { state.design.name = $('#projectName').value; markDirty(); });
  const gal = document.querySelector('.gallery');
  gal.addEventListener('dragover', e => { e.preventDefault(); gal.classList.add('drop'); });
  gal.addEventListener('dragleave', () => gal.classList.remove('drop'));
  gal.addEventListener('drop', e => { e.preventDefault(); gal.classList.remove('drop'); const fs = [...e.dataTransfer.files].filter(f => f.name.endsWith('.json')); if (fs.length) importFiles(fs); });
  window.addEventListener('beforeunload', e => { if (state.dirty) { e.preventDefault(); e.returnValue = ''; } });
}
init();
