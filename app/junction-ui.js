/* SPDX-License-Identifier: Apache-2.0 */
/**
 * junction-ui.js — the Junctions block in a corridor's Properties (0.12 SU.1937c): for every junction the road is part of, the
 * curb return radius (every corner, then each corner on its own), what the returns came out as, and the turn lane of each
 * approach (left or right, width, taper, storage). The radii are stored on the SIDE road's corridor (`corridor.returns`),
 * the turn lanes on the corridor that is widened (`corridor.turns`). Every change is one undo step (project.change).
 *
 *   junctionProps(ctx, a, item) → nodes     ctx = { el, project: () => Project, units: () => 'ft'|'m', numInput, row, graded: () => graded, say }
 *   compass(deg) → 'n' | 'ne' | … 'nw'      the compass point of a bearing (math degrees: 0 = east, 90 = north)
 */

import { t } from './i18n.js';
import { fixed } from './units.js';
import { MIN_ANGLE } from './junction.js';
import { turnDefaults, DEFAULT_RADIUS } from './junction-corner.js';

const POINTS = ['e', 'ne', 'n', 'nw', 'w', 'sw', 's', 'se'];
export const compass = (deg) => POINTS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];

/** The corridor object a graded item's key names: an alignment's own corridor, or another corridor on it. */
function corridorOf(s, key) {
  for (const a of s.alignments) { if (a.id === key) return a.corridor; const c = (a.corridors || []).find((x) => x.id === key); if (c) return c; }
  return null;
}

export function junctionProps(ctx, a, item) {
  const { el } = ctx, P = ctx.project(), U = ctx.units(), g = ctx.graded();
  const mine = [];
  for (const it of g?.items || []) for (const j of it.junctions || []) if (j.major === a.id || j.minor === a.id) mine.push({ j, it, role: j.minor === a.id ? 'minor' : 'major' });
  if (!mine.length) return [];
  const entries = P.corridorEntries(), nameOf = (key) => entries.find((e) => e.key === key)?.a.name || key;
  const out = [el('h3', { className: 'cv-h3' }, t('jn.head'))];
  const unit = U === 'm' ? 'm' : 'ft';
  const keysFor = (key) => ({ keys: P.keysOf('alignments', entries.find((e) => e.key === key)?.a.id || key) });
  const setReturn = (j, mut) => P.change(t('jn.undo.radius'), (s) => {
    const c = corridorOf(s, j.minor);
    if (!c) return;
    const m = (c.returns ||= {}), e = (m[j.id] ||= {});
    mut(e);
    if (e.r === undefined && !e.c) delete m[j.id];
    if (!Object.keys(m).length) delete c.returns;
  }, keysFor(j.minor));
  const setTurn = (j, ap, mut) => P.change(t('jn.undo.turn'), (s) => {
    const c = corridorOf(s, a.id);
    if (!c) return;
    let list = c.turns || [], q = list.find((x) => x.j === j.id && x.approach === ap);
    if (!q) { q = { j: j.id, approach: ap, turn: 'right', ...turnDefaults(U) }; list = [...list, q]; }
    mut(q, (x) => { list = list.filter((y) => y !== x); });
    if (list.length) c.turns = list; else delete c.turns;
  }, keysFor(a.id));
  const num = (v, lo = 0) => { const x = Number(v); return Number.isFinite(x) && x >= lo ? x : null; };

  for (const { j, it, role } of mine) {
    const other = role === 'minor' ? j.major : j.minor, deg = Math.round(((j.angle * 180) / Math.PI) * 10) / 10;
    const box = el('div', { className: 'cv-junction', 'data-junction': j.id }, el('h4', { className: 'cv-h4' }, t(role === 'minor' ? 'jn.title.minor' : 'jn.title.major', { name: nameOf(other), angle: fixed(deg, 1) })));
    // the curb returns: set on the side road's corridor
    const own = (() => { for (const al of P.state.alignments) { const c = al.id === j.minor ? al.corridor : (al.corridors || []).find((x) => x.id === j.minor); if (c) return c.returns?.[j.id] || null; } return null; })();
    for (const pr of j.problems) {
      if (pr.code === 'angle') box.append(el('div', { className: 'cv-report is-error', 'data-jn-angle': '' }, el('p', {}, t('jn.warn.angle', { angle: fixed((pr.angle * 180) / Math.PI, 1), min: fixed((MIN_ANGLE * 180) / Math.PI, 0) }))));
    }
    if (!j.problems.some((x) => x.code === 'angle')) {
      const dflt = j.radius;   // the radius in use for corners without their own
      const all = ctx.numInput(Number.isFinite(own?.r) ? String(own.r) : '', (v) => { const s = String(v).trim(); const x = s === '' ? null : num(s); if (s !== '' && x === null) return false; setReturn(j, (e) => { if (x === null) delete e.r; else e.r = x; }); return true; }, { text: true, id: 'cv-jn-r-' + j.id.replace(/\W/g, '-'), width: '6rem' });
      all.setAttribute('data-jn-radius', j.id);
      all.setAttribute('placeholder', fixed(DEFAULT_RADIUS[U === 'm' ? 'm' : 'ft'], 0));
      box.append(el('div', { className: 'cv-props' }, ...ctx.row(t('jn.radius', { unit }), all, 'cv-jn-r-' + j.id.replace(/\W/g, '-'))));
      box.append(el('p', { className: 'cv-note' }, t('jn.radius.hint', { r: fixed(DEFAULT_RADIUS[U === 'm' ? 'm' : 'ft'], 0), unit, now: fixed(dflt, 2) })));
      for (const k of j.corners) {
        const dir = t('jn.dir.' + compass(k.bearing)), kind = t('jn.kind.' + k.kind);
        const cin = ctx.numInput(Number.isFinite(own?.c?.[k.key]) ? String(own.c[k.key]) : '', (v) => { const s = String(v).trim(); const x = s === '' ? null : num(s); if (s !== '' && x === null) return false; setReturn(j, (e) => { if (x === null) { if (e.c) { delete e.c[k.key]; if (!Object.keys(e.c).length) delete e.c; } } else (e.c ||= {})[k.key] = x; }); return true; }, { text: true, id: 'cv-jn-c-' + j.id.replace(/\W/g, '-') + k.key, width: '6rem' });
        cin.setAttribute('data-jn-corner', k.key); cin.setAttribute('placeholder', fixed(j.radius, 2));
        box.append(el('div', { className: 'cv-props' }, ...ctx.row(t('jn.corner.radius', { dir: t('jn.dir.' + compass(k.bearing)), unit }), cin, 'cv-jn-c-' + j.id.replace(/\W/g, '-') + k.key)));
        box.append(el('p', { className: 'cv-note', 'data-jn-corner-facts': k.key }, `${dir} (${kind}). ` + (k.radius > 0 ? t('jn.corner.facts', { tan: fixed(k.tangent, 2), len: fixed(k.length, 2), unit, area: fixed(k.area, 2), area_unit: U === 'm' ? 'm²' : 'ft²' }) : '')));
      }
      for (const pr of j.problems) {
        const k = j.corners.find((x) => x.key === pr.corner), dir = k ? t('jn.dir.' + compass(k.bearing)) : '';
        if (pr.code === 'radius.long') box.append(el('div', { className: 'cv-report', 'data-jn-long': pr.corner }, el('p', {}, t('jn.warn.long', { dir, r: fixed(pr.radius, 2), unit }))));
        else if (pr.code === 'radius.none') box.append(el('div', { className: 'cv-report', 'data-jn-none': pr.corner }, el('p', {}, t('jn.warn.none', { dir }))));
      }
    }
    // the turn lanes of this corridor at this junction: the approaches it has
    const approaches = role === 'minor' ? (j.end === 'end' ? ['before'] : j.end === 'start' ? ['after'] : ['before', 'after']) : ['before', 'after'];
    box.append(el('h4', { className: 'cv-h4' }, t('jn.turn.head')));
    const al = P.alignment(a), turns = a.corridor?.turns || [];
    for (const ap of approaches) {
      const q = turns.find((x) => x.j === j.id && x.approach === ap);
      const sta = ap === 'before' ? j.mouth[role].before : j.mouth[role].after, pt = Number.isFinite(sta) ? al.pointAt(Math.min(al.end, Math.max(al.start, sta))) : null;
      const from = pt ? t('jn.dir.' + compass(((pt.dir * 180) / Math.PI + (ap === 'before' ? 180 : 0)) % 360)) : t('jn.turn.' + ap);
      const sel = el('select', { className: 'cv-select', id: 'cv-jn-t-' + j.id.replace(/\W/g, '-') + ap, 'data-jn-turn': ap, style: 'width:auto' },
        ...[['', t('jn.turn.none')], ['left', t('jn.turn.left')], ['right', t('jn.turn.right')]].map(([v, l]) => el('option', { value: v, selected: v === (q?.turn || '') }, l)));
      sel.addEventListener('change', () => { setTurn(j, ap, (x, drop) => { if (sel.value === '') drop(x); else x.turn = sel.value; }); });
      box.append(el('div', { className: 'cv-props' }, ...ctx.row(t('jn.turn.approach', { dir: from }), sel, 'cv-jn-t-' + j.id.replace(/\W/g, '-') + ap)));
      if (q) {
        for (const [f, lo] of [['w', 0.5], ['taper', 0], ['storage', 0]]) {
          const inp = ctx.numInput(String(q[f]), (v) => { const x = num(v, lo); if (x === null || (f === 'w' && !(x > 0))) return false; setTurn(j, ap, (y) => { y[f] = x; }); return true; }, { text: true, id: 'cv-jn-t-' + j.id.replace(/\W/g, '-') + ap + f, width: '6rem' });
          inp.setAttribute('data-jn-turn-' + f, ap);
          box.append(el('div', { className: 'cv-props' }, ...ctx.row(t('jn.turn.' + (f === 'w' ? 'w' : f), { unit }), inp, 'cv-jn-t-' + j.id.replace(/\W/g, '-') + ap + f)));
        }
        for (const pr of item?.turnProblems || []) if (pr.jid === j.id && pr.approach === ap && pr.code === 'turn.short') box.append(el('div', { className: 'cv-report', 'data-jn-turn-short': ap }, el('p', {}, t('jn.turn.short', { dir: from, need: fixed(pr.need, 1), unit }))));
      }
    }
    // 0.12 SW.4 (EG.10): an add-on that checks turning vehicles (the Swept path add-on) is asked for the turns round this junction's curb returns
    const check = typeof window !== 'undefined' ? window.civilcraft?.mounts?.junctionCheck?.() : null;
    if (check && !j.problems.some((x) => x.code === 'angle') && j.corners.some((k) => k.radius > 0)) {
      const res = el('div', { className: 'cv-report', 'data-jn-swept-out': j.id, hidden: true });
      const btn = el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-jn-swept': j.id }, t('jn.swept.run'));
      btn.addEventListener('click', () => {
        let r; try { r = check(j); } catch (err) { r = { ok: false, error: String(err && err.message || err), lines: [] }; }
        res.hidden = false;
        res.replaceChildren(...(r && r.ok ? [...r.lines.map((l) => el('p', { className: l.bad ? 'is-bad' : '' }, l.text)), el('p', { className: 'cv-note' }, r.note || '')] : [el('p', {}, (r && r.error) || t('jn.swept.none'))]));
      });
      box.append(el('h4', { className: 'cv-h4' }, t('jn.swept.head')), el('p', { className: 'cv-note' }, t('jn.swept.hint')), el('div', { className: 'cv-actions' }, btn), res);
    }
    out.push(box);
  }
  out.push(el('p', { className: 'cv-note' }, t('jn.turn.note')), el('p', { className: 'cv-note' }, t('jn.note')));
  return out;
}
