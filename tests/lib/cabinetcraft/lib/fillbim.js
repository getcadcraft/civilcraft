/* SPDX-License-Identifier: Apache-2.0 */
/**
 * fillbim.js — "Fill a wall" in BimCraft: pick a wall of the open model, fill a stretch of one of its faces with even cabinets, or put a slatted panel
 * on it. Everything written goes into the model in ONE undo step per action, so it is saved with the model and exported to IFC with it.
 * The BimCraft adapter (hosts/bim.js) passes in how elements are written, found and dropped. The words are the adapter's (bim.* keys).
 *
 *   fillHost(api, { t, writeElements, dropJob, elementsOf }) → null when the api cannot say where the walls are, else
 *     { walls(), place(form, project), slats(form, project), sets(), remove(key), csv(), pick(form, done) }
 *   A form holds what the person typed, in the job's unit (mm or in): { wall, other, whole, from, to, tpl, target, min, max, rule, fillerAt, maxFiller,
 *   gap, counter, slatW, slatD, slatGap, slatH, slatZ, backing, backT }. from / to are measured along the wall from its first end.
 */
import { planFill, fillElements, planSlats, slatElements, FILL_TEMPLATES } from './fillrun.js';
import { faceOf, faceParam, wallBlocks, openingBlocks } from './wallface.js';

export const CABINET_KEY = 'wallfill:', SLAT_KEY = 'slatpanel:';
const csvCell = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) || /^[=+\-@]/.test(s) ? '"' + s.replace(/"/g, '""').replace(/^([=+\-@])/, "'$1") + '"' : s; };
const one = (v) => String(Math.round(v * 10) / 10);
const inPoly = (p, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) c = !c; } return c; };

export function fillHost(api, { t, writeElements, dropJob, elementsOf }) {
  if (!api.model || typeof api.model.levelPlan !== 'function' || typeof api.model.walls !== 'function' || typeof api.model.levels !== 'function') return null;

  /** The straight walls of the model, the selected ones first. */
  function walls() {
    const sel = new Set((api.model.selection ? api.model.selection() : []).map(Number));
    const all = api.model.walls(), out = [];
    for (const level of api.model.levels()) {
      const here = all.filter((w) => w.storey === level.guid);
      if (!here.length) continue;
      const plan = api.model.levelPlan(level.guid);
      const straight = new Set(plan.walls.filter((w) => w.segs.length === 1).map((w) => w.guid));
      here.forEach((w, i) => {
        if (!straight.has(w.guid)) return;
        out.push({ guid: w.guid, storey: level.guid, level: level.name, no: i + 1, a: w.a, b: w.b, t: w.t, height: w.height, length: Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), selected: sel.has(Number(w.id)) });
      });
    }
    return out.sort((x, y) => Number(y.selected) - Number(x.selected));
  }

  /** The face of the wall the form means: the room's side when the wall has a room on one side, the other one when asked. */
  function faceFor(form) {
    const list = walls();
    const wall = list.find((w) => w.guid === form.wall) || list[0];
    if (!wall) return null;
    let right = false;
    const left = faceOf(wall);
    const mid = [(wall.a[0] + wall.b[0]) / 2, (wall.a[1] + wall.b[1]) / 2], off = wall.t / 2 + 100;
    const probe = (k) => [mid[0] + left.n[0] * off * k, mid[1] + left.n[1] * off * k];
    try {
      const rooms = api.model.roomPlans().filter((r) => r.storey === wall.storey);
      if (!rooms.some((r) => inPoly(probe(1), r.poly)) && rooms.some((r) => inPoly(probe(-1), r.poly))) right = true;
    } catch { /* no rooms: the left face */ }
    if (form.other) right = !right;
    const face = faceOf(wall, { right });
    const plan = api.model.levelPlan(wall.storey);
    const all = api.model.walls().filter((w) => w.storey === wall.storey);
    const blocks = [...openingBlocks(face, plan.openings.filter((o) => o.wall === wall.guid)), ...wallBlocks(face, wall, all)];
    return { wall, face, right, blocks, list };
  }

  /** The form's lengths in millimetres, in the face's own direction. */
  function spec(form, project, f) {
    const k = project.unit === 'in' ? 25.4 : 1;
    const v = (x) => (x === null || x === undefined || x === '' ? NaN : Number(x) * k);
    let from = 0, to = f.face.length;
    if (form.whole === false) {
      const a = Number.isFinite(v(form.from)) ? v(form.from) : 0, b = Number.isFinite(v(form.to)) ? v(form.to) : f.wall.length;
      from = faceParam(f.face, f.right, a); to = faceParam(f.face, f.right, b);
    }
    return { v, length: f.face.length, from: Math.min(from, to), to: Math.max(from, to), blocks: f.blocks };
  }

  const elementsInModel = () => api.model.read((w) => elementsOf(w, null).map((x) => ({ ...x.ps })).filter((p) => String(p.Job).startsWith(CABINET_KEY) || String(p.Job).startsWith(SLAT_KEY)));
  const nextNo = (prefix, letter) => letter + (1 + Math.max(0, ...elementsInModel().filter((p) => String(p.Job).startsWith(prefix)).map((p) => Number(String(p.Job).slice(prefix.length + 1)) || 0)));
  const project0 = { name: '' };

  function left(plan) {
    const list = plan.hit.filter((b) => b.kind !== 'wall').map((b) => t('bim.fill.' + b.kind, { w: one(Math.max(0, b.x1 - b.x0)) }));
    return list.length ? ' ' + t('bim.fill.leftfree', { list: list.join(', ') }) : '';
  }
  const why = (plan) => t('bim.fill.err.' + plan.error) + (plan.hit ? left(plan) : '');

  async function place(form, project, keep = null) {
    const f = faceFor(form);
    if (!f) return t('bim.fill.nowall');
    const s = spec(form, project, f);
    const u = (key, d) => (Number.isFinite(s.v(form[key])) ? s.v(form[key]) : d);
    const plan = planFill({ length: s.length, from: s.from, to: s.to, blocks: s.blocks, tpl: form.tpl || FILL_TEMPLATES[0].id, target: u('target', 600), min: u('min', 450), max: u('max', 650),
      rule: form.rule === 'filler' ? 'filler' : 'equal', fillerAt: form.fillerAt, maxFiller: u('maxFiller', 150), gap: u('gap', 0) });
    if (plan.error) return why(plan);
    const no = keep || nextNo(CABINET_KEY, 'F');
    const els = fillElements(plan, { project, frame: f.face, no, word: t, counter: form.counter !== false });
    remember(els, form, project);
    await api.model.write(t('bim.fill.label'), (w) => writeElements(w, f.wall.storey, els, CABINET_KEY + no, project0));
    const widths = new Map();
    for (const g of plan.segments) for (const w of g.modules) widths.set(one(w), (widths.get(one(w)) || 0) + 1);
    let msg = t('bim.fill.placed', { set: no, n: plan.modules, widths: [...widths].map(([w, n]) => n + ' × ' + w).join(', ') || '0' });
    const fill = plan.segments.filter((g) => g.filler).map((g) => one(g.filler));
    if (fill.length) msg += ' ' + t('bim.fill.fillers', { list: fill.join(', ') });
    const tops = els.filter((e) => e.kind === 'counter').length;
    if (tops) msg += ' ' + t('bim.fill.counters', { n: tops });
    if (plan.open > 0.5) msg += ' ' + t('bim.fill.open', { w: one(plan.open) });
    return msg + left(plan);
  }

  async function slats(form, project, keep = null) {
    const f = faceFor(form);
    if (!f) return t('bim.fill.nowall');
    const s = spec(form, project, f);
    const u = (key, d) => (form[key] === null || form[key] === undefined || form[key] === '' ? d : s.v(form[key]));
    const plan = planSlats({ length: s.length, from: s.from, to: s.to, blocks: s.blocks, width: u('slatW', 40), depth: u('slatD', 20), gap: u('slatGap', 20), height: u('slatH', 2400), bottom: u('slatZ', 0),
      backing: form.backing !== false, backT: u('backT', 12) });
    if (plan.error) return why(plan);
    const no = keep || nextNo(SLAT_KEY, 'S');
    const els = slatElements(plan, { frame: f.face, no, word: t });
    remember(els, form, project);
    await api.model.write(t('bim.slat.done.label'), (w) => writeElements(w, f.wall.storey, els, SLAT_KEY + no, project0));
    let msg = t('bim.slat.placed', { set: no, n: plan.slats, len: one(plan.height), gap: [...new Set(plan.segments.map((g) => one(g.gap)))].join(', ') });
    if (plan.narrow.length) msg += ' ' + t('bim.slat.narrow', { n: plan.narrow.length });
    return msg + left(plan);
  }

  /** The typed values travel with the first element, so a run can be filled again after its wall has changed. */
  function remember(els, form, project) {
    if (els.length) els[0].extra = [...(els[0].extra || []), ['FillForm', 'IFCTEXT', JSON.stringify({ ...form, unit: project.unit === 'in' ? 'in' : 'mm' })]];
  }
  const formOf = (list) => { try { const f = JSON.parse(String(list.find((p) => p.FillForm)?.FillForm)); return f && typeof f === 'object' ? f : null; } catch { return null; } };

  /** The same run or panel again, with the wall as it is now: it replaces the old one in ONE undo step. When nothing fits any more the old one stays. */
  async function again(key, project) {
    const form = formOf(elementsInModel().filter((p) => p.Job === key));
    if (!form) return t('bim.none');
    if (!walls().some((w) => w.guid === form.wall)) return t('bim.fill.again.nowall');
    const no = key.slice(key.indexOf(':') + 1);
    const p = { ...project, unit: form.unit === 'in' ? 'in' : 'mm' };
    return key.startsWith(SLAT_KEY) ? slats(form, p, no) : place(form, p, no);
  }

  /** What stands in the model now: one row per filled stretch and per panel. */
  function sets() {
    const by = new Map();
    for (const p of elementsInModel()) { if (!by.has(p.Job)) by.set(p.Job, []); by.get(p.Job).push(p); }
    return [...by].map(([key, list]) => {
      const set = key.slice(key.indexOf(':') + 1);
      if (key.startsWith(SLAT_KEY)) {
        return { key, set, label: t('bim.slat.set', { set, n: list.reduce((a, p) => a + Number(p.SlatCount || 0), 0), len: one(Number(list[0].SlatLength)), w: one(list.reduce((a, p) => a + Number(p.WidthMm || 0), 0)) }) };
      }
      const cabs = list.filter((p) => p.Kind === 'cabinet').sort((a, b) => String(a.Number).localeCompare(String(b.Number), undefined, { numeric: true }));
      const total = list.filter((p) => p.Kind === 'cabinet' || p.Kind === 'filler').reduce((a, p) => a + Number(p.WidthMm || 0), 0);
      return { key, set, label: t('bim.fill.set', { set, n: cabs.length, widths: cabs.map((p) => one(Number(p.WidthMm))).join(' + '), total: one(total), fillers: list.filter((p) => p.Kind === 'filler').length, tops: list.filter((p) => p.Kind === 'counter').length }) };
    }).sort((a, b) => a.set.localeCompare(b.set, undefined, { numeric: true }));
  }

  async function remove(key) {
    const r = await api.model.write(t('bim.fill.remove.label'), (w) => dropJob(w, key));
    return r.value ? t('bim.removed', { n: r.value }) : t('bim.none');
  }

  /** The cut and placing list of everything filled and every panel, read back from the model. Lengths in millimetres. */
  function csv() {
    const list = elementsInModel().sort((a, b) => String(a.Number).localeCompare(String(b.Number), undefined, { numeric: true }));
    if (!list.length) return null;
    const rows = [['set', 'number', 'item', 'count', 'length', 'width', 'depth'].map((c) => t('bim.list.' + c))];
    for (const p of list) {
      const set = String(p.Job).slice(String(p.Job).indexOf(':') + 1);
      if (String(p.Job).startsWith(SLAT_KEY)) {
        rows.push([set, p.Number, t('bim.slat.slat'), p.SlatCount, p.SlatLength, p.SlatWidth, p.SlatDepth]);
        if (p.Backing === true || p.Backing === 'T' || p.Backing === 1) rows.push([set, p.Number, t('bim.slat.backing'), 1, p.HeightMm, p.WidthMm, p.BackingThickness]);
      } else {
        const cab = p.Kind === 'cabinet';
        rows.push([set, p.Number, cab ? t('tpl.' + p.Template) : t('el.' + p.Kind), 1, p.Kind === 'counter' ? p.WidthMm : p.HeightMm, p.Kind === 'counter' ? p.DepthMm : p.WidthMm, p.Kind === 'counter' ? p.HeightMm : p.DepthMm]);
      }
    }
    return rows.map((r) => r.map((v) => csvCell(typeof v === 'number' ? Math.round(v * 10) / 10 : v)).join(',')).join('\n') + '\n';
  }

  /** Two points clicked on the plan → the stretch along the chosen wall. false when the page has no plan to click on. */
  function pick(form, project, done) {
    const f = faceFor(form);
    if (!f || !api.planPick) return false;
    const k = project.unit === 'in' ? 25.4 : 1;
    const { a, b } = f.wall;
    const L = f.wall.length, u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    const along = (p) => Math.max(0, Math.min(L, (p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1]));
    const on = (s) => [a[0] + u[0] * s, a[1] + u[1] * s];
    const got = [];
    let hover = null, h = null;
    h = api.planPick.start({
      storey: f.wall.storey,
      move(p) { hover = p; h?.redraw(); },
      click(p) {
        got.push(along(p));
        if (got.length < 2) { h.redraw(); return; }
        const [x, y] = got.sort((m, n) => m - n);
        h.stop();
        done({ whole: false, from: Math.round((x / k) * 1000) / 1000, to: Math.round((y / k) * 1000) / 1000 });
      },
      typed: () => false,
      cancel: () => done(null),
      outline() {
        const s = hover ? along(hover) : null;
        const lines = [{ pts: [a, b], closed: false, dashed: true }];
        if (got.length && s !== null) lines.push({ pts: [on(got[0]), on(s)], closed: false, dashed: false });
        return { lines, at: hover, hud: s === null ? '' : one(s / k), status: t(got.length ? 'bim.fill.pick.second' : 'bim.fill.pick.first') };
      },
    });
    return !!h;
  }

  return { walls, place, slats, again, sets, remove, csv, pick, canPick: !!api.planPick };
}
