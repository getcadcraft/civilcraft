/* SPDX-License-Identifier: Apache-2.0 */
// A stand-in for CadCraft's add-on API 1.8 for Node: a drawing with an undo-less change(), layers, draw order, fills, pointer tools,
// overlay, view, workspace, and a command runner. Only what Illustration Studio calls. Modelled on tools/addons-test/cadcraft/.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ADDON = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../addons/illustration-studio');
export const addonPath = (p = '') => path.join(ADDON, p);
const LANG = JSON.parse(fs.readFileSync(addonPath('lang/en.json'), 'utf8'));
export const tr = (key, vars = {}) => String(LANG[key] ?? key).replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? `{${k}}`));

const GROUP = 'CADCRAFT_GROUP';
const groupsOf = (e) => (e.xd?.[GROUP] ?? []).filter((r) => r[0] === 1000 && r[1] && !String(r[1]).startsWith('=')).map((r) => r[1]);

export function makeDoc() {
  const entities = new Map();
  let nextId = 1, pending = null, version = 0;
  const hooks = new Set(), listeners = new Set();
  const layers = new Map([['0', { name: '0', color: 7, on: true, frozen: false, locked: false, plot: true }]]);
  const doc = {
    entities, layers, meta: {}, current: { layer: '0' }, layout: null, inModel: true, blocks: new Map(), editHooks: hooks,
    get version() { return version; }, get pending() { return !!pending; },
    get(id) { return entities.get(id); },
    editable(e) { const l = layers.get(e.layer ?? '0'); return !(l && (l.locked || !l.on || l.frozen)); },
    add(e) { const x = { ...e, id: nextId++ }; entities.set(x.id, x); pending?.ops.push({ id: x.id, before: null, after: x }); version++; return x; },
    remove(id) { const e = entities.get(id); if (e) { entities.delete(id); pending?.ops.push({ id, before: e, after: null }); version++; } },
    update(id, e, map = entities) { const before = map.get(id); const x = { ...e, id }; map.set(id, x); pending?.ops.push({ id, before, after: x, map }); version++; return x; },
    reorder(ids) { const m = new Map(); for (const id of ids) if (entities.has(id)) m.set(id, entities.get(id)); for (const [id, e] of entities) if (!m.has(id)) m.set(id, e); entities.clear(); for (const [id, e] of m) entities.set(id, e); version++; return true; },
    addLayer(l) { layers.set(l.name, { on: true, frozen: false, locked: false, plot: true, ...l }); },
    setLayer(name, patch, o = {}) { const l = layers.get(name) || { name, on: true, frozen: false, locked: false, plot: true }; Object.assign(l, patch); layers.set(l.name, l); if (o.current) doc.current.layer = name; version++; },
    change(label, fn) {
      if (pending) return fn();
      pending = { label, ops: [] };
      let r;
      try { r = fn(); } finally { /* run hooks inside the same step */ }
      const ops = pending.ops;
      for (const h of [...hooks]) h(doc, ops);
      pending = null;
      for (const l of [...listeners]) l();
      doc.history.push(label);
      return r;
    },
    history: [],
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    everyEntity: () => entities.values(),
  };
  return doc;
}

/** Run a command handler with a scripted `c`. answers = a list consumed by point / number / string / keyword / select / entity. */
function runnerFor(doc, api) {
  return async function run(name, answers = [], handlers) {
    const h = handlers.get(name.toUpperCase());
    if (!h) throw new Error('no command ' + name);
    const q = [...answers];
    const next = () => (q.length ? q.shift() : undefined);
    const c = {
      doc, print: (s) => api.said.push(String(s)),
      point: async () => next(), number: async () => next(), string: async () => next(), keyword: async () => next(), select: async () => next() ?? [], entity: async () => next(),
      preview() {}, drag: async () => next(),
    };
    return h(c);
  };
}

/**
 * `feat` switches on the calls the app added in 0.15 VX.8 (each is off by default, so older behavior stays tested too):
 * { drawingData, strokes, hex, measure } = api.drawing.data, api.strokes.set, `hex` on api.layers, api.text.measure.
 */
export function makeApi({ doc = makeDoc(), view = { zoom: 1, w: 800, h: 600 }, feat = {} } = {}) {
  const said = [], storage = new Map(), handlers = new Map(), tools = [], overlays = new Map(), menus = [], menuItems = [];
  let selection = [], active = null;
  const selListeners = new Set(), wsListeners = new Set();
  const state = { workspaceOn: false, rulers: false, forcedRulers: undefined, guides: [], guideSeq: 1, guidesLocked: false };

  const api = {
    said, doc, handlers, tools, overlays, menus, menuItems, state,
    t: tr, print: (s) => said.push(String(s)), log: () => {},
    url: (p) => p,
    storage: { get: (k) => (storage.has(k) ? structuredClone(storage.get(k)) : undefined), set: (k, v) => { storage.set(k, structuredClone(v)); }, remove: (k) => storage.delete(k), has: (k) => storage.has(k) },
    data: { get: (e) => (e.__d ? JSON.parse(e.__d) : null), set: (e, v) => ({ ...e, __d: JSON.stringify(v) }) },
    selection: () => [...selection],
    select(ids) { selection = [...ids]; for (const f of [...selListeners]) f([...selection]); },
    onSelection(fn) { selListeners.add(fn); return () => selListeners.delete(fn); },
    drawing: {
      afterChange(fn) { doc.editHooks.add(fn); return () => doc.editHooks.delete(fn); },
      ...(feat.drawingData ? { data: {
        keys: () => Object.keys(doc.meta.addonData || {}),
        get: (k) => (doc.meta.addonData && k in doc.meta.addonData ? structuredClone(doc.meta.addonData[k]) : undefined),
        set(k, v) { if (JSON.stringify(doc.meta.addonData?.[k]) === JSON.stringify(v)) return true; doc.meta.addonData = { ...(doc.meta.addonData || {}), [k]: JSON.parse(JSON.stringify(v)) }; api.dataWrites = (api.dataWrites || 0) + 1; return true; },
        remove(k) { if (!doc.meta.addonData || !(k in doc.meta.addonData)) return false; const n = { ...doc.meta.addonData }; delete n[k]; doc.meta.addonData = n; return true; },
      } } : {}),
    },
    ...(feat.strokes ? { strokes: {
      calls: [],
      set(ids, spec) { api.strokes.calls.push({ ids: [...ids], spec: structuredClone(spec) }); doc.change('STROKE', () => { for (const id of ids) { const e = doc.get(id); if (e) doc.update(id, { ...e, __stroke: structuredClone(spec) }); } }); return ids.length; },
      get: (id) => doc.get(id)?.__stroke ?? null,
    } } : {}),
    ...(feat.measure ? { text: { measure: (text, o) => feat.measure(text, o) } } : {}),
    commands: {
      add(name, aliases, fn) { handlers.set(name.toUpperCase(), fn); },
      option: (key, label) => ({ option: key, label }),
      run: (name, answers) => runnerFor(doc, api)(name, answers, handlers),
    },
    toolbar: { group() {}, menuItem() {} },
    ui: { panelSection(spec) { api.panels = [...(api.panels || []), spec]; } },
    files: { importer(spec) { (api.importers ||= []).push(spec); api.importer ??= spec; }, exporter(spec) { (api.exporters ||= []).push(spec); api.exporter ??= spec; } },   // the first one registered (SVG) stays api.importer / api.exporter; the lists hold every one (VX.7 formats)
    onDeactivate(fn) { api.deact = fn; },
    redraw() {},
    view: {
      scale: () => view.zoom,
      toScreen: (p) => ({ x: p.x * view.zoom, y: view.h - p.y * view.zoom }),
      toWorld: (p) => ({ x: p.x / view.zoom, y: (view.h - p.y) / view.zoom }),
      units: () => ({ unit: 'mm', mmPerUnit: 1 }),
      size: () => ({ w: view.w, h: view.h }),
    },
    overlay: { add(spec) { overlays.set(spec.id, spec); return () => overlays.delete(spec.id); }, redraw() {} },
    pointer: {
      tool(spec) {
        const h = { spec, running: false, start() { active?.stop(); active = h; h.running = true; }, stop() { h.running = false; if (active === h) active = null; }, active: () => h.running };
        tools.push(h);
        return h;
      },
    },
    layers: {
      list: () => [...doc.layers.values()].map((l) => ({ ...l, ...(feat.hex ? { hex: feat.hex(l.color) } : {}), current: doc.current.layer === l.name })),
      get: (n) => { const k = [...doc.layers.keys()].find((x) => x.toUpperCase() === String(n).toUpperCase()); return k ? { ...doc.layers.get(k), ...(feat.hex ? { hex: feat.hex(doc.layers.get(k).color) } : {}), name: k } : null; },
      current: () => doc.current.layer,
      setCurrent(n) { const l = api.layers.get(n); if (!l) return false; doc.current.layer = l.name; return true; },
      add(spec) { const have = api.layers.get(spec.name); if (have) return have; doc.setLayer(spec.name, { color: 7 }); return api.layers.get(spec.name); },
      of(ids) { const o = {}; for (const id of ids) { const e = doc.get(id); if (e) o[id] = e.layer ?? '0'; } return o; },
      objects(name) { return [...doc.entities.values()].filter((e) => (e.layer ?? '0') === name).map((e) => e.id); },
      move(ids, name, { create = false, groups = false } = {}) {
        let n = api.layers.get(name)?.name;
        if (!n) { if (!create) return false; doc.setLayer(name, { color: 7 }); n = name; }
        const set = new Set(ids);
        if (groups) {
          const names = new Set([...set].flatMap((id) => groupsOf(doc.get(id) || {})));
          for (const e of doc.entities.values()) if (groupsOf(e).some((g) => names.has(g))) set.add(e.id);
        }
        let moved = 0;
        doc.change('LAYMCH', () => { for (const id of set) { const e = doc.get(id); if (e && (e.layer ?? '0') !== n && doc.editable(e)) { doc.update(id, { ...e, layer: n }); moved++; } } });
        return moved;
      },
      onChange(fn) { return doc.on(() => fn('objects', ['objects'])); },
    },
    draworder: {
      front(ids) { const rest = [...doc.entities.keys()].filter((i) => !ids.includes(i)); doc.change('ORDER', () => doc.reorder([...rest, ...ids.filter((i) => doc.get(i))])); return true; },
      back(ids) { const rest = [...doc.entities.keys()].filter((i) => !ids.includes(i)); doc.change('ORDER', () => doc.reorder([...ids.filter((i) => doc.get(i)), ...rest])); return true; },
      forward() { return true; }, backward() { return true; },
      list: () => [...doc.entities.keys()],
    },
    fills: {
      gradient: {
        get(e) {
          if (e.__grad) return structuredClone(e.__grad);
          const rows = e.xd?.CADCRAFT_GRAD;
          if (!rows) return null;
          const g = JSON.parse(rows.map((r) => r[1]).join('')), radial = /SPHERICAL/.test(g.n);
          return { type: radial ? 'radial' : 'linear', angle: g.a || 0, stops: [{ at: 0, color: radial ? g.c2 : g.c1 }, { at: 1, color: radial ? g.c1 : g.c2 }] };
        },
        set(e, spec) { const x = { ...e }; if (spec) { if (!spec.stops && !(spec.c1 && spec.c2)) throw new Error('gradient: stops'); x.__grad = { type: spec.type, angle: spec.angle || 0, stops: spec.stops || [{ at: 0, color: spec.c1 }, { at: 1, color: spec.c2 }] }; } else delete x.__grad; return x; },
      },
      opacity: {
        get: (e) => (Number.isFinite(e.tr) ? Math.round((1 - e.tr / 100) * 1e4) / 1e4 : null),
        set(e, v) { if (!(v >= 0 && v <= 1)) throw new Error('opacity'); return { ...e, tr: Math.round((1 - v) * 1e4) / 100 }; },
      },
    },
    rulers: {
      show(on) { state.forcedRulers = !!on; }, shown: () => (state.forcedRulers !== undefined ? state.forcedRulers : state.rulers),
    },
    guides: {
      add({ axis, at }) { if (state.guidesLocked) return null; const id = 'g' + state.guideSeq++; state.guides.push({ id, axis, at }); return id; },
      list: () => state.guides.map((g) => ({ ...g })), clear() { if (state.guidesLocked) return false; state.guides = []; return true; }, lock(on) { state.guidesLocked = !!on; },
      move() { return true; }, remove() { return true; }, onChange() { return () => {}; },
    },
    workspace: {
      register(layout, o) {
        const h = { layout, commands: o?.commands, use() { state.workspaceOn = true; for (const f of wsListeners) f({ key: 'addon:illustration-studio', mine: true }); return true; }, leave() { state.workspaceOn = false; for (const f of wsListeners) f({ key: 'standard', mine: false }); return true; }, isOn: () => state.workspaceOn, why: () => '', remove() {} };
        api.workspaceHandle = h; return h;
      },
      block(slot, def) { (api.blocks ||= {})[slot] = def; return () => delete api.blocks[slot]; },
      menu(spec) { menus.push(spec); return () => {}; },
      menuItems(menu, items, o) { menuItems.push({ menu, items, ...o }); return () => {}; },
      onChange(fn) { wsListeners.add(fn); return () => wsListeners.delete(fn); },
      current: () => ({ key: 'x', mine: state.workspaceOn }),
    },
    zoomTo() {},
    __expose(c) { api.ctx = c; },
  };
  /** Drive the pointer tool of the add-on with this id: events are { type: 'down'|'move'|'up', x, y, ...modifiers }. */
  api.drive = (id, events) => {
    const h = tools.find((t) => t.spec.id === id);
    if (!h) throw new Error('no tool ' + id);
    let pressed = null;
    for (const e of events) {
      const ev = { x: e.x, y: e.y, raw: { x: e.rx ?? e.x, y: e.ry ?? e.y }, sx: e.x * view.zoom, sy: view.h - e.y * view.zoom, shift: false, alt: false, ctrl: false, down: false, dragged: false, detail: 1, ...e };
      delete ev.type;
      if (e.type === 'down') { pressed = { x: e.x, y: e.y }; ev.down = true; h.spec.onDown(ev); }
      else if (e.type === 'move') { ev.down = !!pressed; ev.dragged = !!pressed && Math.hypot(e.x - pressed.x, e.y - pressed.y) * view.zoom > 4; h.spec.onMove(ev); }
      else if (e.type === 'up') { ev.down = false; ev.dragged = !!pressed && Math.hypot(e.x - pressed.x, e.y - pressed.y) * view.zoom > 4; h.spec.onUp(ev); pressed = null; }
      else if (e.type === 'key') h.spec.onKey?.({ key: e.key, shift: !!e.shift, alt: !!e.alt });
      else if (e.type === 'text') h.spec.onText?.(e.text);
    }
  };
  return api;
}

/** Load the add-on's activate() against a stub api. */
export async function load(opts = {}) {
  const api = makeApi(opts);
  const main = await import(path.join(ADDON, 'main.js') + '?' + Math.random());
  main.activate(api);
  return { api, doc: api.doc, main };
}
export const sorted = (api) => [...api.doc.entities.values()];
