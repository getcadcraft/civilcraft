/* SPDX-License-Identifier: Apache-2.0 */
/**
 * corridors-ui.js — the Corridors panel (0.13 FX.780, suggestion #2408 recommendation 5): corridors as objects of their own,
 * listed under the alignment they follow, and alignments referenced from another project file (corridor-objects.js).
 * Everything it changes is one undo step through project.change.
 *
 *   createCorridors(ctx) → { command(c) → handled, open(), close(), list(), browserActions(key), referenceText(text, name, alignmentId?) }
 *   ctx = { root, el, project: () => Project, units, say, select({kind, id}), command(c), fit(bounds), refocus, planEl, relayout,
 *           selection(), armPick(label, cb, extra), tol() (world tolerance of a click), settings(alignment) → the corridor settings blocks (FX.803: props-ui.js builds them) }
 *   start(alignmentId?) = the command: a selected alignment is used at once, else the prompt asks for one on the plan (alignment-pick.js), then the panel opens on it
 *
 * Surface › More › Corridors… (command `corridors`, typed CORRIDORS): a panel `[data-co-explorer]` with `[data-co-ref]` ("Reference an
 * alignment from another file…"), one `<details data-co-al="<alignment id>">` per alignment (its corridors as `[data-co-row="<key>"]`:
 * switch `[data-co-on]`, name `[data-co-name]`, stations `[data-co-from]` `[data-co-to]`, `[data-co-select]`, `[data-co-order]`,
 * `[data-co-link]` (move to another alignment), `[data-co-del]`), `[data-co-add="<alignment id>"]`, and for a referenced alignment its
 * source line `[data-co-source]` with `[data-co-reload]`.
 */

import { t } from './i18n.js';
import { fixed } from './units.js';
import { floatPanel } from './float-panel.js';
import { Project } from './project.js';
import { decodePartsAsync, parseJsonParts } from './textin.js';
import * as CO from './corridor-objects.js';
import * as RB from './ref-bundle.js';
import * as XR from './xref.js';   // 0.16 FX.981: surfaces and alignments referenced from other project files
   // 0.13 FX.803: an alignment referenced with the source's ground and corridors
import { stationBox } from './station-box.js';   // 0.13.2 #2564: 10+00 or 1000, and a Pick button on the alignment
import * as AD from './apply-draft.js';   // 0.15 FX.1088: a corridor's stations wait for Apply
import { applyBar } from './apply-draft-ui.js';
import { editCorridor, applyCorridor, discardCorridor } from './apply-pc.js';
import { runOnAlignment } from './alignment-pick.js';   // 0.13 FX.803: run, then pick the alignment

const BIG = 32 * 1048576;

export function createCorridors(ctx) {
  const { el } = ctx;
  const P = () => ctx.project();
  let fp = null, dlg = null, off = null, heard = null, pending = null, flash = null, reloadFor = null, focusId = null;
  const bring = { ground: true, corridor: false };   // 0.13 FX.803: what a new reference brings along besides the alignment (the two switches at the top of the panel)
  const srcNotes = new Map();   // alignment id → what the source's corridors use that stays in the source file (counts), read when the reference was made   // focusId: the alignment whose corridor settings the panel shows (FX.803)
  const openIds = new Set();
  let xpend = null, xmsg = null, xmode = null, xstate = null;   // 0.16 FX.981: the file being chosen from, the last message, what the file box was opened for, the last check
  const xinput = el('input', { type: 'file', accept: '.civilcraft,.json,application/json', multiple: true, hidden: true, 'data-xr-file': '' });
  const input = el('input', { type: 'file', accept: '.civilcraft,.json,application/json', hidden: true, 'data-co-file': '' });
  const alOf = (id) => (P().state.alignments || []).find((a) => a.id === id) || null;
  const lenOf = (a) => { const al = P().alignment(a); return al.ok ? { start: al.start, end: al.end } : { start: a.start || 0, end: null }; };
  const note = (text, ok) => { flash = { text, ok: !!ok, v: P().version }; render(); };
  const st = (v) => (Number.isFinite(v) ? fixed(v, 2) : '');

  // ------------------------------------------------------------------ actions
  function add(aid) {
    const a = alOf(aid);
    if (!a) return null;
    const L = lenOf(a);
    let key = null;
    const p = P();
    p.change(t('co.undo.add'), (s) => { key = CO.addCorridor(s, aid, (x) => p.nextId(x), { end: L.end, assembly: a.corridor ? undefined : {}, name: t('co.default', { n: CO.corridorObjects(s).filter((c) => c.alignment === aid).length + 1 }) }); });
    if (!key) { ctx.say(t('co.err.add')); return null; }
    openIds.add(aid);
    ctx.say(t('co.added', { alignment: a.name }));
    return key;
  }
  function remove(key) {
    const c = CO.corridorObjects(P().state).find((x) => x.key === key);
    if (!c) return;
    P().change(t('co.undo.delete'), (s) => { CO.removeCorridor(s, key); });
    ctx.say(t('co.deleted', { name: c.name }));
  }
  function rename(key, v) {
    const c = CO.corridorObjects(P().state).find((x) => x.key === key);
    if (!c || !v.trim() || v.trim() === c.name) { render(); return; }
    P().change(t('co.undo.rename'), (s) => { CO.renameCorridor(s, key, v); });
  }
  function range(key, from, to, box) {
    const c = CO.corridorObjects(P().state).find((x) => x.key === key);
    if (!c) return false;
    if (from === undefined && to === undefined) return false;
    const w = AD.working(c.c), f = from === undefined ? w.from : from, e = to === undefined ? w.to : to;
    if (Number.isFinite(f) && Number.isFinite(e) && e <= f) { note(t('co.err.range'), false); return false; }
    editCorridor(P(), key, t('co.undo.range'), (cc) => { if (Number.isFinite(f)) cc.from = f; else delete cc.from; if (Number.isFinite(e)) cc.to = e; else delete cc.to; }, { auto: !!ctx.autoApply?.() });   // 0.15 FX.1088: waits for Apply
    return true;
  }
  function link(key, aid) {
    const c = CO.corridorObjects(P().state).find((x) => x.key === key), to = alOf(aid), p = P();
    if (!c || !to) return;
    let id = null;
    p.change(t('co.undo.link'), (s) => { id = CO.moveCorridor(s, key, aid, (x) => p.nextId(x)); });
    if (id) { openIds.add(aid); ctx.say(t('co.linked', { name: c.name, alignment: to.name })); } else ctx.say(t('co.err.link'));
  }
  /** 0.13.2 #2564: a corridor rebuilds by itself after every change; this builds the graded surface, sections and volumes again from the model on demand (no file change, no undo step). */
  function rebuild(a) {
    P().rebuildDerived();
    const n = CO.corridorObjects(P().state).filter((c) => c.alignment === a.id && c.on).length;
    ctx.say(t('co.rebuilt', { name: a.name, n }));
    render();
  }
  function zoom(aid) {
    const a = alOf(aid), al = a && P().alignment(a), ps = al?.ok ? al.pieces() : [];
    if (!ps.length) return;
    const pts = ps.flatMap((e) => [e.p0, e.p1]), xs = pts.map((q) => q.x), ys = pts.map((q) => q.y), pad = Math.max(1, (Math.max(...xs) - Math.min(...xs)) * 0.1);
    ctx.fit?.({ minX: Math.min(...xs) - pad, minY: Math.min(...ys) - pad, maxX: Math.max(...xs) + pad, maxY: Math.max(...ys) + pad });
  }

  // ------------------------------------------------------------------ another file
  async function readFile(f) {
    const text = f.size > BIG ? await decodePartsAsync(f) : await f.text();
    const obj = typeof text === 'string' ? JSON.parse(text) : parseJsonParts(text);
    return Project.fromJSON(obj).project;
  }
  /** The other project's alignments → import one (or, when it has several and none is named, ask which). Returns { ok, id?|choose? }. */
  function takeOther(otherP, name, alignmentId = null, opts = bring) {
    const other = otherP.state;
    if (other.units !== P().state.units && !RB.emptyFile(P())) { note(t('co.err.units', { file: name, units: other.units }), false); return { ok: false }; }
    const list = CO.alignmentsOf(other);
    if (!list.length) { note(t('co.err.none', { file: name }), false); return { ok: false }; }
    if (alignmentId === null && list.length > 1) { pending = { other: otherP, name, list, opts: { ...opts } }; render(); return { ok: true, choose: true }; }
    return importOne(otherP, name, alignmentId || list[0].id, opts);
  }
  function importOne(otherP, name, srcId, opts = bring) {
    const p = P();
    const r = RB.referenceWithBundle(p, otherP, srcId, name, { ground: !!opts.ground, corridor: !!opts.corridor, adoptUnits: true });
    pending = null;
    if (!r) { note(t('co.err.none', { file: name }), false); return { ok: false }; }
    const id = r.id;
    srcNotes.set(id, r.notes);
    openIds.add(id);
    const a = alOf(id), nc = CO.corridorObjects(p.state).filter((c) => c.alignment === id).length;
    const text = (opts.ground || opts.corridor) ? t('co.ref.done.bundle', { name: a.name, file: name, ground: r.ground, corridors: opts.corridor ? nc : 0 }) : t('co.ref.done', { name: a.name, file: name });
    ctx.say(text);
    flash = { text: text + (r.unitsAdopted ? ' ' + t('co.units.adopted', { units: r.unitsAdopted === 'm' ? t('co.units.m') : t('co.units.ft'), file: name }) : '') + (r.notes && (r.notes.targets || r.notes.clips) && opts.corridor ? ' ' + t('co.what.notbrought', { n: r.notes.targets + r.notes.clips, file: name }) : ''), ok: true, v: p.version };
    render();
    return { ok: true, id, ground: r.ground, notes: r.notes };
  }
  async function picked(f) {
    if (!f) return;
    try {
      const other = await readFile(f);
      if (reloadFor) {
        const aid = reloadFor; reloadFor = null;
        return reload(aid, other, f.name);
      }
      takeOther(other, f.name);
    } catch (e) { const was = reloadFor; reloadFor = null; note(t('co.err.read', { file: f.name, why: e.message }) + (was ? ' ' + t('co.err.keeps') : ''), false); }   // 0.13 FX.803: a reload that fails changes nothing
  }
  /** Reload: the same alignment from the source file again (one undo step). */
  function reload(aid, otherP, name) {
    const a = alOf(aid), p = P();
    if (!a?.ref) return { ok: false };
    const bundle = !!(a.ref.ground || a.ref.corridor), aname = a.ref.name;
    const r = RB.reloadWithBundle(p, aid, otherP, name);
    if (!r?.ok) { note(t(bundle ? 'co.err.missing2' : 'co.err.missing', { name: aname, file: name }), false); return r; }
    const changed = r.changed || r.groundChanged;
    note(changed ? t('co.reload.changed', { name: a.name, file: name }) : t('co.reload.same', { name: a.name, file: name }), true);
    return r;
  }
  function chooseFile(forAlignment = null) { reloadFor = forAlignment; input.value = ''; input.click(); }
  input.addEventListener('change', () => picked(input.files?.[0]));

  // ------------------------------------------------------------------ the panel
  const btn = (text, onclick, data = {}, icon = null) => el('button', { type: 'button', className: 'btn-line btn-sm-cc', onclick, ...Object.fromEntries(Object.entries(data).map(([k, v]) => ['data-' + k, v])) }, icon ? el('i', { className: 'bi ' + icon, 'aria-hidden': 'true' }) : null, icon ? ' ' : null, text);
  const xbtn = (ic, label, onclick, data = {}) => el('button', { type: 'button', className: 'cv-x btn-icon-cc', 'aria-label': label, 'data-bs-toggle': 'tooltip', 'data-bs-title': label, onclick, ...Object.fromEntries(Object.entries(data).map(([k, v]) => ['data-' + k, v])) }, el('i', { className: 'bi ' + ic, 'aria-hidden': 'true' }));
  /** A station box of a corridor row: shown as "10+00.00", takes "10+00" or "1000", Pick reads the station off the corridor's alignment (station-box.js). Empty = the alignment's own start / end. */
  function staBox(c, key, value, label, what, onset) {
    return stationBox({ el, units: ctx.units, say: ctx.say, armPick: ctx.armPick }, { value, label, width: '7.5rem', what, alignment: () => P().alignment(alOf(c.alignment)), data: { ['co-' + key]: c.key }, onCommit: (v) => onset(v), afterCommit: () => setTimeout(() => { if (dlg && !dlg.contains(dlg.ownerDocument.activeElement?.closest?.('[data-co-settings]'))) render(); }, 0) });
  }
  function row(c, alignments) {
    const L = lenOf(alOf(c.alignment));
    const on = el('input', { type: 'checkbox', checked: c.on, 'data-co-on': c.key, 'aria-label': t('co.on.label', { name: c.name }) });
    on.addEventListener('change', () => { P().change(t('co.undo.on'), (s) => { CO.setCorridorOn(s, c.key, on.checked); }); ctx.say(t(on.checked ? 'co.on.yes' : 'co.on.no', { name: c.name })); });
    const nm = el('input', { type: 'text', className: 'cv-input', value: c.name, maxLength: 80, 'data-co-name': c.key, 'aria-label': t('co.name.label') });
    nm.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); nm.blur(); } else if (e.key === 'Escape') { e.preventDefault(); nm.value = c.name; nm.blur(); } });
    nm.addEventListener('change', () => rename(c.key, nm.value));
    const others = alignments.filter((a) => a.id !== c.alignment);
    const mv = others.length ? el('select', { className: 'cv-select', 'data-co-link': c.key, 'aria-label': t('co.link.label', { name: c.name }) }, el('option', { value: '' }, t('co.link.pick')), ...others.map((a) => el('option', { value: a.id }, a.name))) : null;
    mv?.addEventListener('change', () => { if (mv.value) link(c.key, mv.value); });
    const item = P().graded().items?.find((x) => x.id === c.key), w = AD.working(c.c);   // 0.15 FX.1088: the stations as they are being edited
    const bar = c.c.pend && !(c.main && focusId === c.alignment && ctx.settings) ? applyBar({ el, autoApply: ctx.autoApply || (() => false) }, { items: [{ ...c.c, id: c.key }], key: 'co-' + c.key, missing: () => [],
      apply: () => { applyCorridor(P(), c.key, t('ap.undo.corridor')); ctx.say(t('ap.applied', { names: c.name })); },
      discard: () => { discardCorridor(P(), c.key, t('ap.undo.discard')); ctx.say(t('ap.discarded')); } }) : [];
    return el('li', { className: 'cv-co-row', 'data-co-row': c.key },
      el('div', { className: 'cv-row' }, on, nm,
        xbtn('bi-cursor', t('co.select'), () => ctx.select({ kind: 'alignment', id: c.alignment }), { 'co-select': c.key }),
        xbtn('bi-intersect', t('co.order'), () => ctx.command?.('surface-merge'), { 'co-order': c.key }),
        xbtn('bi-trash3', t('co.delete', { name: c.name }), () => remove(c.key), { 'co-del': c.key })),
      el('div', { className: 'cv-row cv-co-range' },
        el('label', {}, t('co.from'), ' ', staBox(c, 'from', w.from, t('co.from.label', { name: c.name }), t('co.from.what', { name: c.name }), (v) => range(c.key, v, undefined))),
        el('label', {}, t('co.to'), ' ', staBox(c, 'to', w.to, t('co.to.label', { name: c.name }), t('co.to.what', { name: c.name }), (v) => range(c.key, undefined, v))),
        el('span', { className: 'cv-note' }, Number.isFinite(L.end) ? t('co.span', { a: st(L.start), b: st(L.end) }) : ''), mv),
      item?.problems?.length ? el('div', { className: 'cv-report is-error' }, item.problems[0]) : item?.sections ? el('p', { className: 'cv-note', 'data-co-facts': c.key }, t('co.facts', { n: item.sections.length, from: st(item.from), to: st(item.to) })) : (c.on ? null : el('p', { className: 'cv-note' }, t('co.off'))), ...bar);
  }
  /** 0.13 FX.803: the corridor settings that used to fill the alignment's Properties (ctx.settings builds the SAME blocks), for the alignment the panel is on. */
  function settingsBlock(a) {
    if (!ctx.settings) return null;
    if (focusId !== a.id) return el('div', { className: 'cv-actions' }, btn(t('co.settings.open'), () => { focusId = a.id; openIds.add(a.id); render(); }, { 'co-settings-open': a.id }, 'bi-sliders'));
    return el('div', { className: 'cv-co-settings', 'data-co-settings': a.id }, ...ctx.settings(a));
  }
  /** 0.13 FX.803: what this reference holds and from which file, and what happens when the source changes or cannot be found. */
  function refWhat(a) {
    const d = RB.describeRef(P(), a, srcNotes.get(a.id) || null), file = d.file || '?';
    const rows = [el('li', {}, t('co.what.align', { name: d.name, file }))];
    if (d.ground) {
      const pts = d.surfaces.reduce((n, x) => n + x.nPts, 0);
      rows.push(el('li', { 'data-co-whatground': a.id }, t('co.what.ground', { names: d.surfaces.map((x) => x.name).join(', ') || '?', file, n: d.surfaces.length, points: pts.toLocaleString('en-US') }), ' ', t(d.ownGround ? 'co.what.ground.own' : 'co.what.ground.used')));
    } else rows.push(el('li', {}, t('co.what.noground')));
    rows.push(el('li', { 'data-co-whatcorr': a.id }, d.corridor ? t('co.what.corridor', { n: d.corridors, file }) : t('co.what.nocorridor')));
    if (d.corridor && d.notes && (d.notes.targets || d.notes.clips)) rows.push(el('li', {}, t('co.what.notbrought', { n: d.notes.targets + d.notes.clips, file })));
    return el('div', { 'data-co-refwhat': a.id }, el('p', { className: 'cv-note' }, el('strong', {}, t('co.what.title'))), el('ul', { className: 'cv-note' }, ...rows),
      el('p', { className: 'cv-note', 'data-co-whatchanges': '' }, t('co.what.changes')), el('p', { className: 'cv-note', 'data-co-whatmissing': '' }, t('co.what.missing')));
  }

  // ------------------------------------------------------------------ 0.16 FX.981: files referenced (xref.js)
  const xnote = (text, ok = true) => { xmsg = { text, ok }; render(); };
  async function xpicked(files) {
    const mode = xmode; xmode = null;
    if (!files.length) return;
    try {
      if (mode === 'add') {
        const f = files[0], other = await readFile(f);
        if (other.state.units !== P().state.units && !RB.emptyFile(P())) return xnote(t('xref.err.units', { file: f.name, units: other.state.units }), false);
        xpend = { other, name: f.name, info: XR.listSource(other), ps: new Set(), pa: new Set(), corridor: false };
        for (const x of xpend.info.surfaces) xpend.ps.add(x.name);
        render();
      } else if (mode === 'check') {
        const m = new Map();
        for (const f of files) m.set(f.name, await readFile(f));
        xstate = XR.checkSources(P(), m);
        xnote(xstate.map((g) => g.found ? g.items.map((i) => t('xref.state.' + i.state, { name: i.name })).join(' · ') : t('xref.sources.none', { file: g.file })).join(' | '));
      } else if (mode?.startsWith('refresh:')) {
        const file = mode.slice(8), f = files[0], other = await readFile(f), r = XR.refreshFile(P(), other, file);
        xstate = null;
        xnote(!r.ok ? t('xref.err.read', { file, why: r.why }) : r.changed ? t('xref.refreshed', { file, alignments: r.alignments, surfaces: r.surfaces }) : t('xref.refreshed.same', { file }), !!r.ok);
      }
    } catch (e) { xnote(t('xref.err.read', { file: files[0]?.name || '', why: e.message }), false); }
  }
  xinput.addEventListener('change', () => { const f = [...(xinput.files || [])]; xinput.value = ''; xpicked(f); });
  const xchoose = (mode) => { xmode = mode; xinput.multiple = mode === 'check'; xinput.value = ''; xinput.click(); };
  function xgo() {
    const q = xpend; if (!q) return;
    const r = XR.referenceFile(P(), q.other, q.name, { surfaces: [...q.ps], alignments: [...q.pa], corridor: q.corridor, adoptUnits: true });
    xpend = null;
    if (!r.ok) return xnote(t(r.why === 'already' ? 'xref.err.already' : 'xref.err.nothing', { file: q.name }), false);
    ctx.say(t('xref.done', { surfaces: r.surfaces, alignments: r.alignments.length, file: q.name }));
    xnote(t('xref.done', { surfaces: r.surfaces, alignments: r.alignments.length, file: q.name }));
  }
  function xrefBlock() {
    const refs = XR.refsOf(P()), ci = XR.containerInfo(P());
    const chk = (label, on, set, data) => { const cb = el('input', { type: 'checkbox', checked: on, ...data }); cb.addEventListener('change', set); return el('label', { className: 'cv-check' }, cb, ' ', label); };
    const pick = xpend ? el('div', { className: 'cv-report', 'data-xr-pick': '' },
      el('p', {}, t('xref.pick', { file: xpend.name, units: xpend.info.units })),
      el('p', { className: 'cv-note' }, el('strong', {}, t('xref.surfaces'))),
      ...xpend.info.surfaces.map((x) => chk(x.name + ' (' + t('xref.kind.' + x.kind) + ', ' + x.nPts.toLocaleString('en-US') + ')', xpend.ps.has(x.name), (e) => { if (e.target.checked) xpend.ps.add(x.name); else xpend.ps.delete(x.name); }, { 'data-xr-surface': x.name })),
      el('p', { className: 'cv-note' }, el('strong', {}, t('xref.alignments'))),
      ...xpend.info.alignments.map((a) => chk(a.name, xpend.pa.has(a.id), (e) => { if (e.target.checked) xpend.pa.add(a.id); else xpend.pa.delete(a.id); }, { 'data-xr-align': a.id })),
      chk(t('xref.with.corridor'), xpend.corridor, (e) => { xpend.corridor = e.target.checked; }, { 'data-xr-corridor': '' }),
      el('div', { className: 'cv-actions' }, btn(t('xref.go'), xgo, { 'xr-go': '' }), btn(t('xref.cancel'), () => { xpend = null; render(); }, { 'xr-cancel': '' }))) : null;
    return el('div', { className: 'cv-co-xref', 'data-xr-block': '' },
      el('div', { className: 'cv-actions' }, btn(t('xref.btn'), () => xchoose('add'), { 'xr-add': '' }, 'bi-files'), refs.length ? btn(t('xref.check'), () => xchoose('check'), { 'xr-check': '' }, 'bi-arrow-repeat') : null, xinput),
      pick,
      xmsg ? el('p', { className: 'cv-report ' + (xmsg.ok ? 'is-ok' : 'is-error'), role: 'status', 'data-xr-msg': '' }, xmsg.text) : null,
      ci.container ? el('p', { className: 'cv-note', 'data-xr-container': '' }, t('xref.container')) : null,
      refs.length ? el('ul', { className: 'cv-tn-ul', 'data-xr-list': '' }, ...refs.map((g) => el('li', { className: 'cv-tn-li', 'data-xr-file-row': g.file }, el('div', { style: 'width:100%' },
        el('strong', {}, g.file || '?'), el('p', { className: 'cv-note' }, t('xref.file.items', { surfaces: g.surfaces.length, alignments: g.alignments.length, at: g.at ? g.at.slice(0, 10) : '?' })),
        el('div', { className: 'cv-actions' }, btn(t('xref.refresh'), () => xchoose('refresh:' + g.file), { 'xr-refresh': g.file }, 'bi-arrow-repeat'),
          btn(t('xref.remove'), () => { const n = XR.unreference(P(), g.file); xnote(t('xref.removed', { n, file: g.file })); }, { 'xr-remove': g.file }, 'bi-trash3')))))) : el('p', { className: 'cv-note', 'data-xr-none': '' }, t('xref.none')),
      el('p', { className: 'cv-note' }, t('xref.lede')));
  }
  function alignmentNode(a, all) {
    const mine = CO.corridorObjects(P().state).filter((c) => c.alignment === a.id);
    const head = el('summary', { className: 'cv-tn-sum' }, el('span', { className: 'cv-tn-name', 'data-co-aname': a.id }, a.name), el('span', { className: 'cv-tn-stats' }, t('co.n', { n: mine.length })),
      a.ref ? el('span', { className: 'cv-badge', 'data-co-refbadge': a.id }, t('co.badge')) : null);
    const L = lenOf(a);
    const body = el('div', { className: 'cv-tn-body' },
      a.ref ? el('div', { className: 'cv-report', 'data-co-source': a.id },
        el('p', { className: 'cv-note' }, t('co.source', { file: a.ref.file || '?', name: a.ref.name, at: a.ref.at ? a.ref.at.slice(0, 10) : '?' })), el('p', { className: 'cv-note' }, t(a.ref.corridor ? 'co.readonly2' : 'co.readonly')),
        refWhat(a),
        btn(t('co.reload'), () => chooseFile(a.id), { 'co-reload': a.id }, 'bi-arrow-repeat')) : null,
      mine.length ? el('ul', { className: 'cv-tn-ul cv-co-ul' }, ...mine.map((c) => row(c, all))) : el('p', { className: 'cv-note' }, t('co.none')),
      settingsBlock(a),
      el('div', { className: 'cv-actions' },
        btn(t('co.add'), () => add(a.id), { 'co-add': a.id }, 'bi-plus-lg'),
        btn(t('co.zoom'), () => zoom(a.id), { 'co-zoom': a.id }, 'bi-zoom-in'),
        btn(t('co.rebuild'), () => rebuild(a), { 'co-rebuild': a.id }, 'bi-arrow-repeat'),
        a.corridor || a.corridors?.length ? null : null),
      Number.isFinite(L.end) ? null : el('p', { className: 'cv-note' }, t('co.noalign')));
    const d = el('details', { className: 'cv-tn', 'data-co-al': a.id, open: openIds.has(a.id) }, head, body);
    d.addEventListener('toggle', () => { if (d.open) openIds.add(a.id); else openIds.delete(a.id); });
    return d;
  }
  function render() {
    if (!dlg) return;
    const body = dlg.querySelector('[data-co-body]'), A = P().state.alignments || [], keep = dlg.scrollTop;
    body.replaceChildren(...[
      el('div', { className: 'cv-actions' }, btn(t('co.ref.btn'), () => chooseFile(null), { 'co-ref': '' }, 'bi-box-arrow-in-down'), input),
      xrefBlock(),
      el('div', { className: 'cv-co-bring', 'data-co-bring': '' },
        ...[['ground', 'co.bring.ground'], ['corridor', 'co.bring.corridor']].map(([k, key]) => {
          const cb = el('input', { type: 'checkbox', checked: bring[k], ['data-co-bring-' + k]: '' });
          cb.addEventListener('change', () => { bring[k] = cb.checked; });
          return el('label', { className: 'cv-check' }, cb, ' ', t(key));
        }),
        el('p', { className: 'cv-note' }, t('co.bring.note'))),
      flash ? el('p', { className: 'cv-report ' + (flash.ok ? 'is-ok' : 'is-error'), role: 'status', 'data-co-flash': flash.ok ? 'ok' : 'error' }, flash.text) : null,
      pending ? el('div', { className: 'cv-report', 'data-co-choose': '' }, el('p', {}, t('co.choose', { file: pending.name })),
        el('ul', { className: 'cv-tn-ul' }, ...pending.list.map((q) => el('li', { className: 'cv-tn-li' }, btn(q.name + ' (' + t('co.pis', { n: q.pis }) + ')', () => importOne(pending.other, pending.name, q.id, pending.opts), { 'co-pick': q.id }))))) : null,
      A.length ? el('div', { className: 'cv-tn-tree', 'data-co-tree': '' }, ...A.map((a) => alignmentNode(a, A))) : el('p', { className: 'cv-note', 'data-co-empty': '' }, t('co.empty')),
      el('p', { className: 'cv-note' }, t('co.lede'))].filter(Boolean));
    dlg.scrollTop = keep;
    window.bootstrap?.Tooltip && dlg.querySelectorAll('[data-bs-toggle="tooltip"]').forEach((x) => { try { window.bootstrap.Tooltip.getOrCreateInstance(x, { container: dlg }); } catch { /* none */ } });
  }
  function open() {
    if (dlg) { render(); return; }
    const hid = 'cv-co-h';
    const close = el('button', { type: 'button', className: 'cv-x', 'aria-label': t('co.close'), 'data-co-close': '', onclick: () => shut() }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' }));
    const help = el('a', { className: 'btn-line btn-sm-cc', href: '#', 'data-co-help': '', onclick: (e) => { e.preventDefault(); window.cadcraftHelp?.open('corridors'); } }, t('co.help'));
    const undo = el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-co-undo': '', onclick: () => { P().undo(); } }, t('co.undo'));
    dlg = el('div', { className: 'cv-dialog dlg-cc cv-gisv cv-tnx', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': hid, 'data-co-explorer': '', 'data-popfit': 'off', open: '' },
      el('div', { className: 'cv-dlg' }, el('div', { className: 'cv-dlg-head' }, el('h2', { className: 'cv-h', id: hid }, t('co.title')), close), el('div', { className: 'cv-dlg-body', 'data-co-body': '' }), el('div', { className: 'cv-dlg-foot' }, help, undo)));
    dlg.addEventListener('keydown', (e) => { if (e.key === 'Escape' && ctx.root.querySelector('.is-picking')) return;   /* 0.13.2 #2598: Esc ends a waiting Pick even while a button of this panel has the focus */
      if (e.target.closest('button, summary, input, select, a')) e.stopPropagation(); });
    listen();
    ctx.root.append(dlg);
    fp = floatPanel(dlg, { handle: dlg.querySelector('.cv-dlg-head'), key: 'cc-civil-co-panel', plan: ctx.planEl, onChange: () => ctx.relayout?.(), labels: { left: t('co.dock.left'), right: t('co.dock.right'), float: t('co.dock.float') } });
    if ((P().state.alignments || []).length === 1) { openIds.add(P().state.alignments[0].id); focusId ||= P().state.alignments[0].id; }
    if (focusId && !alOf(focusId)) focusId = null;
    if (focusId) openIds.add(focusId);
    render();
    dlg.querySelector('[data-co-ref]')?.focus();
  }
  function listen() {
    off?.();
    heard = P();
    off = heard.on?.(() => {
      if (flash && flash.v !== P().version) flash = null;
      if (heard !== P()) { listen(); pending = null; }
      if (focusId && !alOf(focusId)) focusId = null;
      const ae = dlg.ownerDocument.activeElement;
      if (!dlg.contains(ae) || !ae.matches('input') || ae.closest('[data-co-settings]') || ae.matches('[type=checkbox]')) render();   // a committed edit of a setting redraws its facts
    }) || null;
  }
  function shut() { if (!dlg) return; fp?.destroy(); fp = null; off?.(); off = null; heard = null; dlg.remove(); dlg = null; ctx.refocus?.(); }
  /** 0.13 FX.803: run, then pick. A selected alignment is used at once; else the prompt asks for one on the plan. The panel still lists the others. */
  function start(aid = null) {
    const go = (id) => { if (id) { focusId = id; openIds.add(id); } open(); if (id) render(); };
    if (aid) { go(aid); return true; }
    return runOnAlignment(ctx, { prompt: 'co.pick.a', done: go, noneKey: null });
  }
  function command(c) { if (c !== 'corridors') return false; return start(); }
  function browserActions(key) {
    const c = CO.corridorObjects(P().state).find((x) => x.key === key);
    if (!c) return [];
    return [
      { label: t('cv.ws.pb.select'), icon: 'bi-cursor', run: () => ctx.select({ kind: 'alignment', id: c.alignment }) },
      { label: t('cv.ws.pb.zoom'), icon: 'bi-zoom-in', run: () => zoom(c.alignment) },
      { label: t('cv.ws.pb.order'), icon: 'bi-intersect', run: () => ctx.command?.('surface-merge') },
      { label: t('co.pb.open'), icon: 'bi-signpost-split', run: () => start(c.alignment) },
    ];
  }
  return { command, start, open, close: () => shut(), list: () => CO.corridorObjects(P().state), browserActions, add, remove, rename, link, reload, referenceText: (text, name, alignmentId = null, opts = {}) => takeOther(Project.fromJSON(typeof text === 'string' ? JSON.parse(text) : text).project, name, alignmentId, opts),
    reloadText: (aid, text, name) => reload(aid, Project.fromJSON(typeof text === 'string' ? JSON.parse(text) : text).project, name), bring };
}
