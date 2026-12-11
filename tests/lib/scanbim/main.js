/* SPDX-License-Identifier: Apache-2.0 */
/**
 * main.js — the Scan to BIM add-on (0.9 SU.1132, session `scan-bim-09`): floors, walls, doors and windows PROPOSED from a point cloud already open in BimCraft (the Point clouds
 * add-on's), each with its measured distance from the scanned points. Nothing changes the model until the person accepts; Accept draws the ticked proposals as ONE undo step.
 * The engine is lib/engine.js (DOM-free, tested in Node on synthetic clouds); the host adapter (host.js) reads the cloud and writes the model.
 * Panel: Cloud → Find floors → pick a floor (floor and ceiling heights can be typed) → Propose (one floor or every floor) → table of proposals (tick, edit, reject) → Show on plan / Accept / Reject.
 */
import { ZHistogram, storeysFromPlanes, proposeStorey, DEFAULTS } from './lib/engine.js';
import * as hostMod from './host.js';

export function activate(api) {
  const t = (k, v) => api.t(k, v);
  const host = typeof hostMod.detect === 'function' ? hostMod.detect(api, { t }) : null;
  const R = { storeys: null, pick: 0, S: null, all: null, error: '', message: '', busy: '', info: null, planes: null, thickness: DEFAULTS.thickness, previewed: false };
  let pane = null, styleEl = null;
  const failure = (e) => (e && e.key ? t(e.key, e.vars || {}) : String((e && e.message) || e));
  const fmt = (x, d = 0) => (Number.isFinite(x) ? x.toFixed(d) : '-');
  const say = (m) => { try { api.print(m); } catch { /* no history */ } };
  const tick = () => new Promise((r) => setTimeout(r, 20));

  // ------------------------------------------------------------------------------------------------ the work
  async function findFloors() {
    R.error = ''; R.message = ''; R.S = null; R.all = null; R.busy = t('busy.floors'); render(); await tick();
    try {
      const d = await host.histogram((f) => { R.busy = t('busy.floors') + ' ' + Math.round(f * 100) + ' %'; });
      const planes = ZHistogram.fromData(d).planes();
      R.planes = planes; R.storeys = storeysFromPlanes(planes).map((s) => ({ ...s, on: true }));
      R.pick = 0;
      if (!R.storeys.length) R.error = t('err.noplanes');
    } catch (e) { R.error = failure(e); }
    R.busy = ''; render();
  }
  function levelFor(s, i) {
    return host.levels().then((ls) => {
      const near = (ls || []).find((l) => Math.abs(l.elevation - s.floor) <= 150);
      return near ? { guid: near.guid, name: near.name, elevation: near.elevation, height: near.height, exists: true } : { guid: null, name: t('level.new', { n: i + 1 }), elevation: Math.round(s.floor), height: Math.round(s.height || 2700), exists: false };
    });
  }
  async function proposeOne(i) {
    const s = R.storeys[i];
    const P = await host.points(s.floor, s.ceiling);
    if (P.n < 1000) throw Object.assign(new Error('err.fewpoints'), { key: 'err.fewpoints', vars: { n: P.n } });
    const S = proposeStorey(P, { floor: s.floor, ceiling: s.ceiling }, { thickness: Number(R.thickness) || DEFAULTS.thickness });
    S.level = await levelFor(s, i); S.points = P.n; S.total = P.total; S.floorZ = s.floor;
    for (const list of listsOf(S)) for (const x of list) x.on = true;
    for (const r of S.runs) settle(r);
    return S;
  }
  const listsOf = (S) => [S.walls, S.openings, S.floors, S.ceilings, S.curves, S.stairs, S.runs, S.slopes];
  /** A run needs a system (pipes, ducts) or a section (steel): chosen for it, changed in the table. */
  function settle(r) {
    if (r.kind === 'pipe' || r.kind === 'duct') { const ok = host.systems(r.kind); if (!ok.includes(r.system)) r.system = ok[0]; }
    if (r.shape === 'i') { r.choices = host.sections(r.w, r.h).map((c) => c.name); if (!r.choices.includes(r.section)) r.section = r.choices[0]; }
  }
  const more = (S) => S.curves.length + S.stairs.length + S.runs.length + S.slopes.length;
  const found = (list) => { const n = list.reduce((m, S) => m + more(S), 0); return n ? ' ' + t('done.more', { n, k: list.reduce((m, S) => m + S.curves.length, 0), s: list.reduce((m, S) => m + S.stairs.length, 0), r: list.reduce((m, S) => m + S.runs.length, 0), p: list.reduce((m, S) => m + S.slopes.length, 0) }) : ''; };
  const counts = (list) => ({ w: list.reduce((n, S) => n + S.walls.length, 0), o: list.reduce((n, S) => n + S.openings.length, 0), f: list.reduce((n, S) => n + S.floors.length, 0), c: list.reduce((n, S) => n + S.ceilings.length, 0) });
  /** every = true: each floor found, kept per floor so each can be looked at and edited before one Accept. */
  async function propose(every = false) {
    if (!R.storeys || !R.storeys[R.pick]) return;
    R.error = ''; R.message = ''; R.busy = t('busy.propose'); R.S = null; R.all = null; await host.clearPreview(); R.previewed = false; render(); await tick();
    try {
      if (every === true) {
        const all = [];
        for (let i = 0; i < R.storeys.length; i++) {
          R.busy = t('busy.propose') + ' ' + (i + 1) + ' / ' + R.storeys.length; render(); await tick();
          try { all.push(await proposeOne(i)); } catch (e) { if (!e || e.key !== 'err.fewpoints') throw e; all.push(null); }
        }
        const got = all.filter(Boolean);
        if (!got.length) throw Object.assign(new Error('err.nothing'), { key: 'err.nothing' });
        R.all = all; R.S = all[R.pick] || null;
        R.message = t('done.proposeall', { n: got.length, ...counts(got) }) + found(got);
      } else {
        R.S = await proposeOne(R.pick);
        R.message = t('done.propose', counts([R.S])) + found([R.S]);
      }
      say(R.message);
    } catch (e) { R.error = failure(e); }
    R.busy = ''; render();
  }
  const chosen = (S) => {
    const on = S.walls.filter((w) => w.on);
    return { level: S.level, floorZ: S.floorZ, walls: on, openings: S.openings.filter((o) => o.on && on.some((w) => w.id === o.wall)), floors: S.floors.filter((f) => f.on), ceilings: S.ceilings.filter((c) => c.on), curves: S.curves.filter((c) => c.on), stairs: S.stairs.filter((c) => c.on), runs: S.runs.filter((c) => c.on), slopes: S.slopes.filter((c) => c.on) };
  };
  async function preview() {
    try { await host.preview(R.S.level.guid || (await host.levels())[0]?.guid, R.S); R.previewed = true; R.message = t('done.preview'); } catch (e) { R.error = failure(e); }
    render();
  }
  async function accept() {
    R.error = ''; R.message = '';
    let drawn = null;
    try {
      const specs = (R.all || [R.S]).filter(Boolean).map(chosen).filter((x) => x.walls.length || x.floors.length || x.ceilings.length || x.curves.length || x.stairs.length || x.runs.length || x.slopes.length);
      if (!specs.length) throw Object.assign(new Error('err.nothing'), { key: 'err.nothing' });
      await host.clearPreview();
      drawn = await host.accept(specs);
      R.message = t('done.accept', { w: drawn.walls, o: drawn.openings, f: drawn.floors, c: drawn.ceilings });
      if (drawn.curves + drawn.stairs + drawn.pipes + drawn.ducts + drawn.columns + drawn.beams + drawn.slopes) R.message += ' ' + t('done.accept.more', { k: drawn.curves, s: drawn.stairs, p: drawn.pipes, d: drawn.ducts, m: drawn.columns, b: drawn.beams, r: drawn.slopes });
      say(R.message); R.S = null; R.all = null; R.previewed = false;
    } catch (e) { R.error = failure(e); }
    render();
    return drawn;
  }
  async function reject() { await host.clearPreview(); R.S = null; R.all = null; R.previewed = false; R.message = t('done.reject'); render(); }

  // ------------------------------------------------------------------------------------------------ assistants (MCP): offered only while the person has granted this add-on its tools
  const summary = (S) => (S ? { level: S.level.name, newLevel: !S.level.exists, floorZ: Math.round(S.floorZ),
    walls: S.walls.map((w) => ({ id: w.id, on: w.on, a: w.a.map(Math.round), b: w.b.map(Math.round), thickness: w.thickness, thicknessFrom: w.thicknessFrom, height: w.height, heightFrom: w.heightFrom, deviationMm: w.deviation.rms })),
    openings: S.openings.map((o) => ({ id: o.id, on: o.on, kind: o.kind, wall: o.wall, offset: o.offset, width: o.width, sill: o.sill, height: o.height, deviationMm: o.deviation.rms })),
    floors: S.floors.map((f) => ({ id: f.id, on: f.on, areaM2: f.area, deviationMm: f.deviation.rms })),
    ceilings: S.ceilings.map((c) => ({ id: c.id, on: c.on, areaM2: c.area, height: c.height, deviationMm: c.deviation.rms })),
    curves: S.curves.map((k) => ({ id: k.id, on: k.on, center: k.center.map(Math.round), radius: k.radius, angle: Math.round((k.sweep * 180) / Math.PI), thickness: k.thickness, height: k.height, deviationMm: k.deviation.rms })),
    stairs: S.stairs.map((q) => ({ id: q.id, on: q.on, start: q.start, direction: q.angle, width: q.width, risers: q.risers, riser: q.riser, going: q.going, deviationMm: q.deviation.rms })),
    runs: S.runs.map((r) => ({ id: r.id, on: r.on, kind: r.kind, shape: r.shape, a: r.a, b: r.b, w: r.w, h: r.h, system: r.system, section: r.section, deviationMm: r.deviation.rms })),
    slopes: S.slopes.map((r) => ({ id: r.id, on: r.on, kind: r.kind, pitch: r.pitch, areaM2: r.area, base: r.base, deviationMm: r.deviation.rms })) } : null);
  const needCloud = () => { if (!host || !host.cloudInfo()) throw new Error(t('err.nocloud')); };
  function addTools() {
    if (!host || typeof api.tools?.add !== 'function') return;
    api.tools.add({ name: 'propose', group: 'read', title: 'Scan to BIM: propose from the point cloud', // i18n-ignore (read by the assistant)
      description: 'Finds the floors in the open point cloud and proposes walls (straight and curved), doors, windows, floors, ceilings, stairs, pipes, ducts, columns, beams, ramps and sloped ceilings for every floor, each with its measured distance from the points (mm). Draws nothing.', // i18n-ignore
      inputSchema: { type: 'object', properties: { thickness: { type: 'number', description: 'Wall thickness in mm to assume where only one face was scanned.' } } }, // i18n-ignore
      async run(a = {}) {
        needCloud();
        if (Number(a.thickness) >= 50) R.thickness = Number(a.thickness);
        await findFloors(); if (R.error) throw new Error(R.error);
        await propose(true); if (R.error) throw new Error(R.error);
        return { floors: R.all.map(summary) };
      } });
    api.tools.add({ name: 'accept', group: 'edit', title: 'Scan to BIM: draw the proposals', // i18n-ignore
      description: 'Draws the proposals now in the panel into the model as one undo step. skip = ids to leave out, per floor: [{floor: 0, ids: ["w2"]}].', // i18n-ignore
      inputSchema: { type: 'object', properties: { skip: { type: 'array', items: { type: 'object', properties: { floor: { type: 'integer' }, ids: { type: 'array', items: { type: 'string' } } } } } } },
      async run(a = {}) {
        const all = R.all || (R.S ? [R.S] : null);
        if (!all) throw new Error('Nothing is proposed: run the propose tool first.'); // i18n-ignore
        for (const k of a.skip || []) { const S = all[k.floor || 0]; if (S) for (const x of listsOf(S).flat()) if ((k.ids || []).includes(x.id)) x.on = false; }
        const r = await accept(); if (!r) throw new Error(R.error);
        return r;
      } });
  }

  // ------------------------------------------------------------------------------------------------ the panel
  const CSS = `.sb { font-size: .85rem; padding: .25rem .1rem; } .sb h4 { font-size: .8rem; margin: .8rem 0 .3rem; font-weight: 600; text-transform: none; }
.sb .sb-row { display: flex; flex-wrap: wrap; gap: .4rem .8rem; align-items: center; margin: .25rem 0; } .sb label { display: inline-flex; flex-wrap: wrap; gap: .3rem; align-items: center; max-width: 100%; }
.sb input[type=number] { width: 5rem; } .sb .sb-note { opacity: .75; } .sb .sb-err { color: #b91c1c; font-weight: 600; } .sb .sb-warn { color: #92400e; } .sb .sb-ok { color: #166534; }
.sb table { border-collapse: collapse; width: 100%; } .sb td, .sb th { padding: .1rem .5rem .1rem 0; text-align: left; font-weight: normal; vertical-align: middle; } .sb th { opacity: .75; font-size: .75rem; }
.sb tr.sb-off td { opacity: .45; }`;
  const h = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === false || v === null || v === undefined) continue;
      if (k === 'class') n.className = v; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else if (k === 'value') n.value = v; else if (k === 'checked' || k === 'selected' || k === 'disabled') n[k] = !!v; else n.setAttribute(k, v === true ? '' : String(v));
    }
    for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) n.append(c.nodeType ? c : document.createTextNode(String(c)));
    if (n.tagName === 'SELECT' || n.tagName === 'TEXTAREA' || (n.tagName === 'INPUT' && !/^(checkbox|radio|range|file|color|hidden|button|submit)$/.test(n.type))) n.classList.add('field-cc');
    return n;
  };
  const num = (obj, key, o = {}) => h('input', { type: 'number', value: obj[key], step: o.step ?? 1, min: o.min, 'aria-label': o.label, 'data-sb-edit': o.id, onchange: (e) => { const v = Number(e.target.value); if (Number.isFinite(v)) { obj[key] = v; if (o.after) o.after(); } else e.target.value = obj[key]; } });
  const dev = (d) => (d && d.rms != null ? fmt(d.rms, 1) + ' mm' : '-');

  let rendering = false, again = false;
  function render() {
    if (!pane) return;
    if (rendering) { again = true; return; }   // replacing the panel blurs the field being edited, which can fire change: draw once more afterwards
    rendering = true;
    try { draw(); } finally { rendering = false; }
    if (again) { again = false; render(); }
  }
  function draw() {
    const kids = [];
    kids.push(h('p', { class: 'sb-note' }, t('intro')));
    const info = host ? host.cloudInfo() : null;
    R.info = info;
    kids.push(h('h4', {}, t('sec.cloud')));
    if (!host) kids.push(h('p', { class: 'sb-err' }, t('host.none')));
    else if (!info) kids.push(h('p', { class: 'sb-warn', 'data-sb-nocloud': '' }, t('cloud.none')));
    else kids.push(h('p', { 'data-sb-cloud': '' }, t('cloud.open', { n: info.count.toLocaleString(), how: t('cloud.how.' + info.how) })));
    kids.push(h('div', { class: 'sb-row' }, h('button', { type: 'button', class: 'btn-plot btn-sm-cc', 'data-sb': 'floors', disabled: !info || !!R.busy, onclick: findFloors }, t('act.floors'))));
    if (R.busy) kids.push(h('p', { class: 'sb-note', 'data-sb-busy': '', role: 'status' }, R.busy));
    if (R.error) kids.push(h('p', { class: 'sb-err', role: 'alert', 'data-sb-error': '' }, R.error));
    if (R.message) kids.push(h('p', { class: 'sb-ok', 'data-sb-message': '', role: 'status' }, R.message));

    if (R.storeys && R.storeys.length) {
      kids.push(h('h4', {}, t('sec.floors')));
      kids.push(h('p', { class: 'sb-note' }, t('floors.note')));
      kids.push(h('table', { 'data-sb-storeys': '' }, h('tr', {}, h('th', {}, ''), h('th', {}, t('f.floor')), h('th', {}, t('f.ceiling')), h('th', {}, t('f.height')), h('th', {}, t('f.seen'))),
        R.storeys.map((s, i) => h('tr', {}, h('td', {}, h('input', { type: 'radio', name: 'sb-pick', checked: R.pick === i, 'aria-label': t('f.pick', { n: i + 1 }), onchange: async () => { R.pick = i; await host.clearPreview(); R.previewed = false; R.S = R.all ? R.all[i] : null; render(); } })),
          h('td', {}, num(s, 'floor', { label: t('f.floor'), id: 'floor' + i, after: () => { s.height = s.ceiling != null ? s.ceiling - s.floor : null; } }), ' mm'),
          h('td', {}, s.ceiling != null ? num(s, 'ceiling', { label: t('f.ceiling'), id: 'ceiling' + i, after: () => { s.height = s.ceiling - s.floor; render(); } }) : '-', s.ceiling != null ? ' mm' : ''),
          h('td', {}, s.height != null ? fmt(s.height) + ' mm' : '-'), h('td', { class: 'sb-note' }, s.note)))));
      kids.push(h('div', { class: 'sb-row' }, h('label', {}, t('f.thickness'), h('input', { type: 'number', value: R.thickness, min: 50, max: 600, 'data-sb': 'thickness', onchange: (e) => { R.thickness = Number(e.target.value) || DEFAULTS.thickness; } }), h('span', { class: 'sb-note' }, 'mm')),
        h('button', { type: 'button', class: 'btn-plot btn-sm-cc', 'data-sb': 'propose', disabled: !!R.busy, onclick: () => propose() }, t('act.propose')),
        R.storeys.length > 1 ? h('button', { type: 'button', class: 'btn-line btn-sm-cc', 'data-sb': 'proposeall', disabled: !!R.busy, onclick: () => propose(true) }, t('act.proposeall')) : null));
    }

    const S = R.S;
    if (S) {
      kids.push(h('h4', {}, t('sec.proposals')));
      kids.push(h('p', { class: 'sb-note', 'data-sb-level': '' }, S.level.exists ? t('level.exists', { name: S.level.name }) : t('level.create', { name: S.level.name, z: fmt(S.level.elevation) })));
      kids.push(h('p', { class: 'sb-note' }, t('proposals.note', { n: S.points.toLocaleString(), slice: S.slice.n.toLocaleString() })));
      if (S.walls.length) {
        kids.push(h('table', { 'data-sb-walls': '' }, h('tr', {}, h('th', {}, ''), h('th', {}, t('col.wall')), h('th', {}, t('col.length')), h('th', {}, t('col.thickness')), h('th', {}, t('col.height')), h('th', {}, t('col.dev'))),
          S.walls.map((w) => h('tr', { class: w.on ? '' : 'sb-off', 'data-sb-wall': w.id },
            h('td', {}, h('input', { type: 'checkbox', checked: w.on, 'aria-label': t('col.accept', { id: w.id }), onchange: (e) => { w.on = e.target.checked; render(); } })), h('td', {}, w.id),
            h('td', {}, fmt(Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1])) + ' mm'),
            h('td', {}, num(w, 'thickness', { min: 50, label: t('col.thickness'), id: 'th-' + w.id, after: () => { w.thicknessFrom = 'edited'; render(); } }), ' ', h('span', { class: 'sb-note', title: t('from.' + w.thicknessFrom + '.tip') }, t('from.' + w.thicknessFrom))),
            h('td', {}, num(w, 'height', { min: 300, label: t('col.height'), id: 'h-' + w.id, after: () => { w.heightFrom = 'edited'; render(); } }), ' ', h('span', { class: 'sb-note', title: t('hfrom.' + w.heightFrom + '.tip') }, t('hfrom.' + w.heightFrom))),
            h('td', {}, dev(w.deviation), h('span', { class: 'sb-note' }, ' (' + w.deviation.n + ')'))))));
      } else kids.push(h('p', { class: 'sb-warn', 'data-sb-nowalls': '' }, t('walls.none')));
      if (S.openings.length) {
        kids.push(h('h4', {}, t('sec.openings')));
        kids.push(h('table', { 'data-sb-openings': '' }, h('tr', {}, h('th', {}, ''), h('th', {}, t('col.kind')), h('th', {}, t('col.on')), h('th', {}, t('col.offset')), h('th', {}, t('col.width')), h('th', {}, t('col.sill')), h('th', {}, t('col.height')), h('th', {}, t('col.dev'))),
          S.openings.map((o) => h('tr', { class: o.on ? '' : 'sb-off', 'data-sb-opening': o.id },
            h('td', {}, h('input', { type: 'checkbox', checked: o.on, 'aria-label': t('col.accept', { id: o.id }), onchange: (e) => { o.on = e.target.checked; render(); } })), h('td', {}, t('kind.' + o.kind)), h('td', {}, o.wall),
            h('td', {}, num(o, 'offset', { min: 0, label: t('col.offset'), id: 'of-' + o.id })), h('td', {}, num(o, 'width', { min: 300, label: t('col.width'), id: 'wi-' + o.id })),
            h('td', {}, o.kind === 'door' ? '0' : num(o, 'sill', { min: 0, label: t('col.sill'), id: 'si-' + o.id })), h('td', {}, num(o, 'height', { min: 300, label: t('col.height'), id: 'oh-' + o.id })),
            h('td', {}, dev(o.deviation), o.deviation.inside ? h('span', { class: 'sb-warn' }, ' ' + t('col.inside', { n: o.deviation.inside })) : null)))));
      }
      if (S.floors.length) {
        kids.push(h('h4', {}, t('sec.floorslabs')));
        kids.push(h('table', { 'data-sb-floors': '' }, h('tr', {}, h('th', {}, ''), h('th', {}, t('col.floor')), h('th', {}, t('col.area')), h('th', {}, t('col.z')), h('th', {}, t('col.dev'))),
          S.floors.map((f) => h('tr', { class: f.on ? '' : 'sb-off', 'data-sb-floor': f.id },
            h('td', {}, h('input', { type: 'checkbox', checked: f.on, 'aria-label': t('col.accept', { id: f.id }), onchange: (e) => { f.on = e.target.checked; render(); } })), h('td', {}, f.id), h('td', {}, fmt(f.area, 2) + ' m²'), h('td', {}, fmt(f.z) + ' mm'), h('td', {}, dev(f.deviation), h('span', { class: 'sb-note' }, ' (' + f.deviation.n + ')'))))));
      }
      if (S.ceilings.length) {
        kids.push(h('h4', {}, t('sec.ceilings')));
        kids.push(h('table', { 'data-sb-ceilings': '' }, h('tr', {}, h('th', {}, ''), h('th', {}, t('col.ceiling')), h('th', {}, t('col.area')), h('th', {}, t('col.height')), h('th', {}, t('col.dev'))),
          S.ceilings.map((c) => h('tr', { class: c.on ? '' : 'sb-off', 'data-sb-ceiling': c.id },
            h('td', {}, h('input', { type: 'checkbox', checked: c.on, 'aria-label': t('col.accept', { id: c.id }), onchange: (e) => { c.on = e.target.checked; render(); } })), h('td', {}, c.id), h('td', {}, fmt(c.area, 2) + ' m²'),
            h('td', {}, num(c, 'height', { min: 300, label: t('col.height'), id: 'ch-' + c.id }), ' mm'), h('td', {}, dev(c.deviation), h('span', { class: 'sb-note' }, ' (' + c.deviation.n + ')'))))));
      }
      const tickOf = (x) => h('td', {}, h('input', { type: 'checkbox', checked: x.on, 'aria-label': t('col.accept', { id: x.id }), onchange: (e) => { x.on = e.target.checked; render(); } }));
      const table = (list, name, title, heads, cells) => {
        if (!list.length) return;
        kids.push(h('h4', {}, t(title)));
        kids.push(h('table', { ['data-sb-' + name]: '' }, h('tr', {}, h('th', {}, ''), heads.map((c) => h('th', {}, t(c))), h('th', {}, t('col.dev'))),
          list.map((x) => h('tr', { class: x.on ? '' : 'sb-off', 'data-sb-row': x.id }, tickOf(x), cells(x).map((c) => h('td', {}, c)), h('td', {}, dev(x.deviation))))));
      };
      const pick = (value, options, label, set) => h('select', { 'aria-label': label, onchange: (e) => { set(e.target.value); render(); } }, options.map(([v, text]) => h('option', { value: v, selected: v === value }, text)));
      table(S.curves, 'curves', 'sec.curves', ['col.wall', 'col.radius', 'col.angle', 'col.thickness', 'col.height'], (k) => [k.id, fmt(k.radius) + ' mm', fmt((k.sweep * 180) / Math.PI) + '°',
        [num(k, 'thickness', { min: 50, label: t('col.thickness'), id: 'th-' + k.id }), ' ', h('span', { class: 'sb-note' }, t('from.' + k.thicknessFrom))], num(k, 'height', { min: 300, label: t('col.height'), id: 'h-' + k.id })]);
      table(S.stairs, 'stairs', 'sec.stairs', ['col.width', 'col.risers', 'col.riser', 'col.going'], (q) => [num(q, 'width', { min: 300, label: t('col.width'), id: 'wi-' + q.id }),
        num(q, 'risers', { min: 2, label: t('col.risers'), id: 'rn-' + q.id, after: () => { q.rise = Math.round(q.riser * q.risers); } }), fmt(q.riser) + ' mm', fmt(q.going) + ' mm']);
      table(S.runs, 'runs', 'sec.runs', ['col.what', 'col.size', 'col.length', 'col.as'], (r) => {
        const kinds = r.shape === 'i' ? [r.kind] : r.vertical ? (r.shape === 'round' ? ['pipe', 'duct', 'column'] : ['column', 'duct']) : r.shape === 'round' ? ['pipe', 'duct'] : ['duct', 'beam'];
        const as = r.shape === 'i' ? pick(r.section, r.choices.map((c) => [c, c]), t('col.as'), (v) => { r.section = v; })
          : r.kind === 'pipe' || r.kind === 'duct' ? pick(r.system, host.systems(r.kind).map((k) => [k, t('sys.' + k)]), t('col.as'), (v) => { r.system = v; }) : t('as.concrete');
        return [pick(r.kind, kinds.map((k) => [k, t('run.' + k)]), t('col.what'), (v) => { r.kind = v; settle(r); }), r.shape === 'round' ? 'Ø' + r.w : r.w + ' × ' + r.h, r.length + ' mm', as];
      });
      table(S.slopes, 'slopes', 'sec.slopes', ['col.what', 'col.pitch', 'col.area', 'col.z'], (r) => [t('slope.' + r.kind), fmt(r.pitch, 1) + '°', fmt(r.area, 2) + ' m²', fmt(r.base) + ' mm']);
      if (R.all) kids.push(h('p', { class: 'sb-note', 'data-sb-allnote': '' }, t('all.note', { n: R.all.filter(Boolean).length })));
      kids.push(h('ul', { class: 'sb-note' }, [...S.problems.map((p) => p.text), ...S.notes].map((x) => h('li', {}, x))));
      kids.push(h('div', { class: 'sb-row', style: 'margin-top:.6rem' },
        h('button', { type: 'button', class: 'btn-line btn-sm-cc', 'data-sb': 'preview', onclick: preview }, t('act.preview')),
        h('button', { type: 'button', class: 'btn-plot btn-sm-cc', 'data-sb': 'accept', onclick: accept }, t('act.accept')),
        h('button', { type: 'button', class: 'btn-line btn-sm-cc', 'data-sb': 'reject', onclick: reject }, t('act.reject'))));
    }
    kids.push(h('p', { class: 'sb-note' }, t('disclaimer')));
    pane.replaceChildren(h('div', { class: 'sb', 'data-sb-root': '' }, kids));
  }

  addTools();
  styleEl = document.createElement('style'); styleEl.textContent = CSS; document.head.append(styleEl);
  api.ui.panelTab({ id: 'scanbim', title: t('tab'), render: (el) => { pane = el; render(); } });
  api.onDeactivate(() => { pane = null; try { styleEl.remove(); } catch { /* no page */ } if (host) host.clearPreview(); });
  window.ccScanBim = { state: R, propose, findFloors, accept, reject, preview, render, host, api };   // for the tests and the console
  api.log('Scan to BIM ready');   // i18n-ignore (developer log)
}
