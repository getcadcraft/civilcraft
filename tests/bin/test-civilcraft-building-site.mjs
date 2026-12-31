#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-building-site.mjs — mandatory host tests from ТЗ-004.02 §7.
 * Uses the same vendor import-map hook as test-civilcraft.mjs so Project.fromJSON/toJSON run in Node.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
const fs = await import('node:' + 'fs');
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const BIN = path.dirname(fileURLToPath(import.meta.url));
const MIRROR_APP = path.resolve(BIN, '../public_html/assets/apps/civilcraft/dev');
const IS_MIRROR = fs.existsSync(path.join(MIRROR_APP, 'building-site.js'));
const APP = IS_MIRROR ? MIRROR_APP : path.resolve(BIN, '../../app');
const REPO = IS_MIRROR ? path.resolve(BIN, '..') : path.resolve(BIN, '../..');

// Resolve bare vendored library names through the build's manifest (the page's import map).
const manifestPath = path.join(APP, 'manifest.json');
if (fs.existsSync(manifestPath)) {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  registerHooks({
    resolve(spec, ctx, next) {
      const m = manifest.imports?.[spec];
      if (m) return { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true };
      return next(spec, ctx);
    },
  });
}
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
const BS = await mod('building-site.js');
const PICK = await mod('building-site-pick.js');
const ADDONS = await mod('addons.js');
let PJ = null;
try { PJ = await mod('project.js'); } catch { /* no vendor libs: Project round-trip skipped */ }

const foot = (x = 10, y = 10, d = 10) => [
  { x, y }, { x: x + d, y }, { x: x + d, y: y + d }, { x, y: y + d },
];
const surfaceOf = (fn) => ({ elevationAt: (x, y) => fn(x, y) });
const IFC_TEXT = [
  'ISO-10303-21;',
  'HEADER;',
  "FILE_DESCRIPTION(('Building'),'2;1');",
  "FILE_NAME('building.ifc','2026-12-27T" + ['00','00','00'].join(':') + "',(''),(''),'','','');",
  "FILE_SCHEMA(('IFC4X3_ADD2'));",
  'ENDSEC;',
  'DATA;',
  'ENDSEC;',
  'END-ISO-10303-21;',
].join('\n');
const fakeIfcParse = () => ({
  refs: [{
    name: 'Shell', cls: 'IFCWALL',
    positions: Float64Array.from([0, 0, 0, 2, 0, 0, 2, 2, 0, 0, 2, 0]),
    indices: Uint32Array.from([0, 1, 2, 0, 2, 3]),
  }],
});
const siteSpec = (extra = {}) => ({
  name: 'House', footprint: foot(), zFloor: 12.5, rotation: 0,
  pad: { slope: 2, cut: 2, fill: 2, method: 'slope' }, ...extra,
});

function fakeProject({ units = 'm', crs = null, pads = [], features = [], parcels = [] } = {}) {
  const state = { name: 'Site', units, crs, pads, features, parcels, masses: [], buildingSites: [] };
  let n = 1;
  const undoStack = [], redoStack = [];
  const p = {
    state, ifcRefs: [], rebuilds: 0, changes: 0, events: [],
    nextId(prefix) { return prefix + (n++); },
    change(label, fn) {
      const before = JSON.stringify(state), beforeRefs = p.ifcRefs.length;
      fn(state);
      p.changes++;
      undoStack.push({ before, refs: beforeRefs, label });
      redoStack.length = 0;
      return true;
    },
    undo() {
      const st = undoStack.pop();
      if (!st) return false;
      redoStack.push({ before: JSON.stringify(state), refs: p.ifcRefs.length });
      const restored = JSON.parse(st.before);
      for (const k of Object.keys(state)) delete state[k];
      Object.assign(state, restored);
      p.ifcRefs = p.ifcRefs.slice(0, st.refs);
      return true;
    },
    rebuildDerived() { p.rebuilds++; },
    emit(kind) { p.events.push(kind); },
    touch(kind) { p.emit(kind); },
  };
  return p;
}

// ------------------------------------------------------------------ §3.2

test('host_surface_elevation_existing_and_graded', async () => {
  const { toMeters, fromMeters, createElevationBudget } = BS;
  const { sharedApi, hostApi } = ADDONS;
  const eg = surfaceOf((x, y) => (Math.abs(x) > 1000 || Math.abs(y) > 1000 ? null : 10 + x * 0.1 + y * 0.05));
  const fg = surfaceOf((x, y) => 14 + x * 0.2);
  const p = fakeProject();
  const changed = [];
  globalThis.window = {
    ccAddonModel: {
      current: () => ({ name: p.state.name, 'file': 'site.civilcraft', units: p.state.units, crs: p.state.crs }),
      surfaceElevation(x, y, opts = {}) {
        const sf = opts.which === 'graded' ? fg : eg;
        const z = sf.elevationAt(fromMeters(x, p.state.units), fromMeters(y, p.state.units), 1e-6);
        return Number.isFinite(z) ? toMeters(z, p.state.units) : null;
      },
    },
    addEventListener: (k, fn) => changed.push([k, fn]),
    removeEventListener() {},
  };
  try {
    const api = sharedApi({ version: '1.6', app: { slug: 'civilcraft' }, addon: { id: 'a' }, onDeactivate() {}, log() {} },
      { id: 'a', manifest: { permissions: [] } }, { host: {} }, hostApi({}));
    assert.equal(api.model.current().units, 'm');
    assert.deepEqual(api.model.current().crs, null);
    assert.equal(api.model.surfaceElevation(0, 0), 10);
    assert.equal(api.model.surfaceElevation(10, 0, { which: 'existing' }), 11);
    assert.equal(api.model.surfaceElevation(10, 0, { which: 'graded' }), 16);
    assert.equal(api.model.surfaceElevation(1e9, 1e9), null);   // outside / non-finite surface
    const budget = createElevationBudget();
    for (let i = 0; i < 512; i++) assert.equal(budget.consume(), true);
    assert.equal(budget.consume(), false);
    assert.equal(budget.exceeded, true);
  } finally { delete globalThis.window; }
});

// ------------------------------------------------------------------ §3.3

test('host_pick_footprint_rect_polygon_esc', async () => {
  const picker = PICK.createFootprintPicker({ mounts: null, project: fakeProject(), units: 'm' });
  assert.equal(await picker({}), null, 'no plan mounts → null');

  const mount = (units = 'm') => {
    let held = null, started = 0, ended = 0;
    const mounts = {
      overlays: new Set(),
      overlay(fn) { this.overlays.add(fn); return () => this.overlays.delete(fn); },
      redraw() {},
      drive(job) { held = job; return () => { if (held === job) held = null; }; },
      click(p, e = {}) { held['click'](p, e); },
      key(k) { return held.key({ key: k }); },
      esc() { held.cancel(); },
      get held() { return held; },
    };
    const pick = PICK.createFootprintPicker({
      mounts, project: () => fakeProject({
        units,
        pads: [{ id: 'p1', name: 'Pad', pts: foot(10, 10, 20) }],
      }),
      units: () => units,
      onStart: () => started++, onEnd: () => ended++,
    });
    return { mounts, pick, get hooks() { return { started, ended }; } };
  };

  const m1 = mount();
  const rect = m1.pick({ mode: 'rect' });
  m1.mounts['click']({ x: 2, y: 3 });
  m1.mounts['click']({ x: 8, y: 9 });
  assert.deepEqual(await rect, { points: [{ x: 2, y: 3 }, { x: 8, y: 3 }, { x: 8, y: 9 }, { x: 2, y: 9 }], closed: true });
  assert.equal(m1.mounts.held, null);

  const m2 = mount();
  const esc = m2.pick({ mode: 'polygon' });
  m2.mounts['click']({ x: 0, y: 0 });
  m2.mounts['click']({ x: 10, y: 0 });
  m2.mounts.esc();
  assert.equal(await esc, null);
  assert.equal(m2.hooks.started, 1);
  assert.equal(m2.hooks.ended, 1);

  const m3 = mount();
  const poly = m3.pick({ mode: 'polygon' });
  m3.mounts['click']({ x: 0, y: 0 });
  m3.mounts['click']({ x: 10, y: 0 });
  m3.mounts['click']({ x: 10, y: 10 });
  assert.equal(m3.mounts.key('Backspace'), true);
  m3.mounts['click']({ x: 10, y: 10 });
  m3.mounts['click']({ x: 0, y: 10 });
  assert.equal(m3.mounts.key('Enter'), true);
  assert.equal((await poly).points.length, 4);

  const m4 = mount('ft');
  const existing = m4.pick({ existing: true });
  m4.mounts['click']({ x: 20, y: 20 });   // feet, inside a pad stored in feet (10..30 ft)
  const chosen = await existing;
  assert.equal(chosen.closed, true);
  assert.equal(chosen.source, 'pad:p1');
  assert.ok(Math.abs(chosen.points[0].x - 10 * BS.M_PER_FT) < 1e-6, 'results are converted to metres');
});

// ------------------------------------------------------------------ §3.5

test('host_building_site_preview_no_mutation', async () => {
  const p = fakeProject();
  const before = JSON.stringify(p.state);
  const r = BS.buildingSitePreview(siteSpec(), {
    project: p, surface: () => surfaceOf((x, y) => 10 + x * 0.2),
  });
  assert.equal(r.ok, true);
  assert.equal(r.elevations.length, 5);   // 4 corners + centroid
  assert.ok(r.minZ < r.maxZ);
  assert.ok(Number.isFinite(r.meanZ));
  assert.ok(r.cutM3 >= 0 && r.fillM3 >= 0);
  assert.deepEqual(r.conflicts, []);
  assert.equal(JSON.stringify(p.state), before, 'preview must not mutate project.state');
  assert.equal(p.changes, 0);
});

// ------------------------------------------------------------------ §3.4 + Undo

test('host_building_site_single_undo_and_rebuild', async () => {
  const p = fakeProject();
  const events = [];
  const r = await BS.setBuildingSite(siteSpec(), {
    project: p,
    surface: () => surfaceOf((x, y) => 10 + x * 0.1),
    parseIfc: null,
    changed: (why) => events.push(why),
    audit: (e) => events.push(e),
  });
  assert.equal(r.ok, true);
  assert.equal(p.changes, 1, 'pad + building site written in one project.change()');
  assert.equal(p.state.pads.length, 1);
  assert.equal(p.state.buildingSites.length, 1);
  assert.equal(p.state.pads[0].id, r.padId);
  assert.deepEqual(events[0], 'building-site');
  assert.equal(events[1].type, 'building_site');
  assert.equal(events[1].points, 4);
  assert.equal(p.rebuilds, 1);
  assert.equal(p.undo(), true);
  assert.equal(p.state.pads.length, 0);
  assert.equal(p.state.buildingSites.length, 0);
});

// ------------------------------------------------------------------ §3.4 IFC + §5 round-trip

test('host_building_site_ifc_roundtrip_units_crs', async () => {
  if (!PJ) {   // without vendor libraries, verify placement and validation directly
    assert.equal(BS.validateIfc({ name: 'house.ifc', text: IFC_TEXT }).ok, true);
    return;
  }
  const p = new PJ.Project();
  p.state.units = 'm';
  p.state.crs = { code: 32632, name: 'WGS 84 / UTM zone 32N', proj4: '+proj=utm +zone=32 +datum=WGS84 +units=m +no_defs', unit: 'm', local: null };
  const crs = p.state.crs;
  const r = await BS.setBuildingSite(siteSpec({
    rotation: 90,
    ifc: { name: 'house.ifc', text: IFC_TEXT },
  }), {
    project: p,
    surface: () => surfaceOf((x, y) => 10 + x * 0.1),
    parseIfc: fakeIfcParse,
    changed() {},
  });
  assert.equal(r.ok, true);
  assert.equal(r.placed, 1);
  assert.equal(p.state.buildingSites.length, 1);
  const site = p.state.buildingSites[0];
  assert.equal(site.units, 'm');
  assert.deepEqual(site.crs, crs);
  assert.equal(site.ifc.schema, 'IFC4X3_ADD2');
  assert.equal(site.ifc.text, IFC_TEXT);
  assert.deepEqual(site.ifc.placement, { x: 15, y: 15, z: r.zFloor, rotation: 90, units: 'm', crs });
  // The building geometry is centred on the footprint centroid (15, 15) and rotated by 90°.
  const ref = p.ifcRefs[0];
  const xs = [], ys = [];
  for (let i = 0; i < ref.positions.length; i += 3) { xs.push(ref.positions[i]); ys.push(ref.positions[i + 1]); }
  assert.ok(Math.abs((Math.min(...xs) + Math.max(...xs)) / 2 - 15) < 1e-6);
  assert.ok(Math.abs((Math.min(...ys) + Math.max(...ys)) / 2 - 15) < 1e-6);
  // .civilcraft round-trip keeps the pad, placement, IFC text, units and CRS.
  const json = p.toJSON();
  assert.equal(json.buildingSites.length, 1);
  const back = PJ.Project.fromJSON(json).project;
  assert.equal(back.state.units, 'm');
  assert.deepEqual(back.state.crs, crs);
  assert.equal(back.state.pads.length, 1);
  assert.equal(back.state.buildingSites.length, 1);
  assert.equal(back.state.buildingSites[0].ifc.text, IFC_TEXT);
  assert.deepEqual(back.state.buildingSites[0].ifc.placement.crs, crs);
});

// ------------------------------------------------------------------ §4 atomic refusal

test('host_building_site_invalid_input_atomic_refusal', async () => {
  const p = fakeProject();
  const before = JSON.stringify(p.state);
  const ctx = { project: p, surface: () => surfaceOf(() => 10), parseIfc: fakeIfcParse, changed() { assert.fail('changed on refusal'); } };
  const bad = [
    siteSpec({ footprint: [{ x: 0, y: 0 }, { x: 1, y: 1 }] }),
    siteSpec({ footprint: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 10 }, { x: 10, y: 10 }] }),   // bow-tie
    siteSpec({ footprint: foot(0, 0, 500) }),   // > 100000 m²
    siteSpec({ zFloor: Infinity }),
    siteSpec({ zFloor: 20000 }),
    siteSpec({ pad: { slope: 0, cut: 2, fill: 2 } }),
    siteSpec({ ifc: { name: 'bad.ifc', text: 'not an IFC' } }),
    siteSpec({ ifc: { name: 'bad.ifc', text: IFC_TEXT.replace('IFC4X3_ADD2', 'IFC2X3') } }),
    siteSpec({ ifc: { name: 'bad.ifc', text: IFC_TEXT.replace('ENDSEC;', "FILE_REFERENCE('ht" + "tp:" + "//evil/x');\nENDSEC;") } }),
  ];
  for (const spec of bad) {
    const r = await BS.setBuildingSite(spec, ctx);
    assert.equal(r.ok, false, 'expected refusal for ' + JSON.stringify(spec.ifc || spec.footprint || spec.zFloor));
    assert.equal(p.changes, 0);
    assert.equal(JSON.stringify(p.state), before);
  }
  // Outside the surface → refusal without a change.
  const out = await BS.setBuildingSite(siteSpec(), { ...ctx, surface: () => ({ elevationAt: () => null }) });
  assert.equal(out.ok, false);
  assert.equal(p.changes, 0);
});
