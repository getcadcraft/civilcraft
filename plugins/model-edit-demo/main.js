/* SPDX-License-Identifier: Apache-2.0 */
/**
 * main.js — model-edit-demo (TZ-002 §4.5): a switchable-by-default demo generator for CivilCraft.
 *
 * "Create demo site" uses one api.model.editGisPoints call to add a 5×5 grid of survey points (d: 'demo',
 * numbered with api.model.nextId('demo')) and the GIS boundary of the site in one undo step attributed to
 * "addon.model-edit-demo: create demo site". "Clear demo site" removes only d:'demo' points and only the
 * features of the demo-site layer, leaving the person's own points, GIS features, alignments and surface edits intact.
 *
 * CivilCraft GIS layers must have ids matching /^g\d{1,16}$/ (gis-state.js), so the layer is created with a
 * generated `g<n>` id and the name 'demo-site'. Its features carry a plugin stamp in `xd` in the cleanAddonData
 * shape ({ <add-on id>: { kind, v, data } }), stored as text in the declared 'xd' field so it survives a
 * save/reopen. Switching the add-on off removes only its toolbar group, panel section and onChange listener;
 * demo data already in the model stays (and is removable with "Clear demo site").
 */

import { cleanAddonData } from '../../addons.js';

export const ADDON_ID = 'model-edit-demo';
export const DEMO_LAYER = 'demo-site';
export const DEMO_DESC = 'demo';
const GRID = 5;
const STEP = 10;
const MARGIN = 10;
const OFFSET = 100;
const XD_DATA = cleanAddonData({ [ADDON_ID]: { kind: 'demo', v: 1, data: { layer: DEMO_LAYER } } });
const XD_TEXT = JSON.stringify(XD_DATA);

/** The plugin's stamp in xd (an object in memory, or a JSON string as stored on a GIS feature). */
function stampOf(v) {
  if (!v) return null;
  let obj = v;
  if (typeof obj === 'string') { try { obj = JSON.parse(obj); } catch { return null; } }
  const clean = cleanAddonData(obj);
  return clean && clean[ADDON_ID] ? clean[ADDON_ID] : null;
}

function isDemoFeature(f) {
  if (!f || typeof f !== 'object') return false;
  return f.p?.KIND === DEMO_LAYER || !!stampOf(f.p?.xd);
}

function demoLayerIds(state) {
  const out = new Set();
  for (const l of state.gis?.layers || []) if (l && l.name === DEMO_LAYER) out.add(String(l.id));
  return out;
}

function hasDemo(ed, map, state) {
  for (let i = 0; i < ed.length; i++) if (ed.table.get(i)?.d === DEMO_DESC) return true;
  const layers = demoLayerIds(state);
  for (const [id, list] of map) if (layers.has(id) || (list || []).some(isDemoFeature)) return true;
  return false;
}

/** The demo-site GIS layer (name 'demo-site', id g<n>), created inside the same undo step as the features. */
function demoLayer(state) {
  if (!state.gis || typeof state.gis !== 'object') state.gis = { layers: [], maps: [] };
  if (!Array.isArray(state.gis.layers)) state.gis.layers = [];
  let layer = state.gis.layers.find((l) => l && l.name === DEMO_LAYER && /^g\d{1,16}$/.test(String(l.id)));
  if (!layer) {
    const used = new Set(state.gis.layers.map((l) => String(l?.id)));
    let n = 1;
    while (used.has('g' + n)) n++;
    layer = {
      id: 'g' + n, name: DEMO_LAYER, geom: 'pg',
      fields: [{ name: 'NAME', type: 'text' }, { name: 'KIND', type: 'text' }, { name: 'xd', type: 'text' }],
      visible: true, color: 'green', hasZ: false,
    };
    state.gis.layers.push(layer);
  }
  return layer;
}

export function demoStats(api) {
  return api.model.read((p) => {
    let points = 0;
    for (const q of p.points) if (q.d === DEMO_DESC) points++;
    const layers = demoLayerIds(p.state);
    let features = 0;
    for (const [id, list] of p.gisFeatures) if (layers.has(id)) features += (list || []).length;
    const undo = p.undoStack.length ? p.undoStack[p.undoStack.length - 1].label : '';
    return { points, features, undo };
  });
}

/** Create the 5×5 demo grid and its boundary in ONE editGisPoints step. `confirm: true` is required. */
export function createDemoSite(api, { confirm = false } = {}) {
  if (!confirm) return false;
  return api.model.editGisPoints('create demo site', (map, state, ed) => {
    if (hasDemo(ed, map, state)) return null;   // idempotent: no second step, no duplicates
    const { xs, ys } = ed.table.getXY();
    let maxX = -Infinity, minY = Infinity;
    const used = new Set();
    for (let i = 0; i < xs.length; i++) {
      if (xs[i] > maxX) maxX = xs[i];
      if (ys[i] < minY) minY = ys[i];
      used.add(xs[i] + '|' + ys[i]);
    }
    if (!xs.length) { maxX = 0; minY = 0; }
    let ox = maxX + OFFSET, oy = minY;
    // Keep the grid clear of every existing point (and of any prior demo points).
    for (let guard = 0; guard < 1000; guard++) {
      let hit = false;
      for (let j = 0; j < GRID && !hit; j++) for (let i = 0; i < GRID; i++) if (used.has((ox + i * STEP) + '|' + (oy + j * STEP))) { hit = true; break; }
      if (!hit) break;
      ox += OFFSET;
    }
    const pts = [];
    for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
      pts.push({ n: api.model.nextId('demo'), x: ox + i * STEP, y: oy + j * STEP, z: 0, d: DEMO_DESC });
    }
    ed.add(pts);
    const x1 = ox - MARGIN, y0 = oy - MARGIN, x2 = ox + (GRID - 1) * STEP + MARGIN, y2 = oy + (GRID - 1) * STEP + MARGIN;
    const ring = [[x1, y0], [x2, y0], [x2, y2], [x1, y2], [x1, y0]];
    const layer = demoLayer(state);
    map.set(layer.id, [...(map.get(layer.id) || []), {
      g: { t: 'pg', c: [[ring]] },
      p: { NAME: 'Demo site', KIND: DEMO_LAYER, xd: XD_TEXT },
    }]);
    return map;
  });
}

/** Remove only d:'demo' points and the demo-site layer's features, in ONE undo step. */
export function clearDemoSite(api) {
  return api.model.editGisPoints('clear demo site', (map, state, ed) => {
    ed.removeWhere((q) => q.d === DEMO_DESC);
    const layers = demoLayerIds(state);
    const next = new Map();
    for (const [id, list] of map) {
      if (layers.has(id)) continue;   // the demo-site layer holds only demo features
      const kept = (list || []).filter((f) => !isDemoFeature(f));
      if (kept.length !== (list || []).length) next.set(id, kept);
      else next.set(id, list);
    }
    return next;
  });
}

/** Add-on entry: toolbar group, statistics panel, change subscription and cleanup. */
export function activate(api) {
  if (typeof api.model?.editGisPoints !== 'function') throw new Error('model-edit-demo needs the model.edit permission');
  let body = null, armed = false, alive = true;
  const nodes = {};

  const refresh = () => {
    if (!body || !alive) return;
    const st = demoStats(api);
    if (nodes.points) nodes.points.textContent = String(st.points);
    if (nodes.features) nodes.features.textContent = String(st.features);
    if (nodes.undo) nodes.undo.textContent = st.undo || '—';
    if (nodes.confirm) nodes.confirm.textContent = armed ? 'Click "Create demo site" again to confirm.' : '';
  };

  const create = () => {
    if (!alive) return;
    if (!(nodes.box && nodes.box.checked) && !armed) { armed = true; refresh(); return; }
    armed = false;
    createDemoSite(api, { confirm: true });
    refresh();
  };
  const clear = () => { if (alive) { clearDemoSite(api); refresh(); } };

  api.ui.toolbarGroup({
    id: 'demo-site', label: 'Demo site',
    tools: [
      { id: 'demo-create', label: 'Create demo site', icon: 'bi-plus-square', title: 'Create a demo survey grid and site boundary', run: create },
      { id: 'demo-clear', label: 'Clear demo site', icon: 'bi-trash', title: 'Remove only demo points and demo-site features', run: clear },
    ],
  });
  body = api.ui.panelSection({
    id: 'demo-site', title: 'Demo site', side: 'right',
    render(el) {
      const d = el.ownerDocument;
      const p = (text) => { const x = d.createElement('p'); x.textContent = text; return x; };
      const row = (name, key) => {
        const div = d.createElement('div');
        div.className = 'demo-stat';
        div.textContent = name + ': ';
        nodes[key] = d.createElement('span');
        div.append(nodes[key]);
        return div;
      };
      nodes.box = d.createElement('input');
      nodes.box.type = 'checkbox';
      const lab = d.createElement('label');
      lab.append(nodes.box, d.createTextNode(' Confirm creating 25 demo points and a site boundary'));
      // The same actions live in the panel: in ribbon layouts the shell hides the classic toolbar
      // that api.ui.toolbarGroup appends to, so the panel is the reliable place to find them.
      const actions = d.createElement('div');
      actions.className = 'demo-actions';
      const btn = (text, run) => {
        const b = d.createElement('button');
        b.type = 'button';
        b.className = 'btn btn-sm-cc';
        b.textContent = text;
        b.addEventListener('click', run);
        return b;
      };
      actions.append(btn('Create demo site', create), btn('Clear demo site', clear));
      nodes.confirm = p('');
      el.append(lab, actions, nodes.confirm, row('Demo points', 'points'), row('Demo features', 'features'), row('Last undo step', 'undo'));
      refresh();
    },
  });
  const off = api.model.onChange(refresh);
  const deactivate = () => { alive = false; off(); body = null; };
  api.onDeactivate(deactivate);
  refresh();
  return deactivate;
}
