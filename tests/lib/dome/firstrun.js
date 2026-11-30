/* SPDX-License-Identifier: Apache-2.0 */
/**
 * firstrun.js — the short first-run questions of "Concrete shell dome" in BimCraft's New building wizard (0.12.1 DOME.13, lane bimnative).
 * A card at the top of the Dome generator tab: the plan (round, oval, long; domes are joined in the model, by dragging them together: 0.12 DOME.18), the size, the stem wall, the number of floors or "Floors every", then
 * "Place the dome". It only sets the design's own boxes (`panel.set`, millimetres) and presses the panel's Place button: no logic of its own.
 *   firstRunPlan(answers, metric) → the values to give panel.set(...) (pure, tested)
 *   mountFirstRun(root, { t, panel, metric, name, place, done }) → the card's element
 * Every figure here is a STARTING figure for the person to change in the boxes below (said on the card); none is from a standard.
 */
import { floorsEvery } from './floors.js';
import { cleanDome, resolve } from './model.js';

const FT = 304.8;
/** answers: { plan, size (feet or metres as typed), stem (same unit), floors (count of upper floors, 0..), every (the storey height in the same unit, 0 = use the count) } → panel.set values. */
export function firstRunPlan(a, metric) {
  const k = metric ? 1000 : FT, d = Math.max(1, Number(a.size) || 0) * k, stem = Math.max(0, Number(a.stem) || 0) * k, plan = ['round', 'oval', 'long', 'joined'].includes(a.plan) ? a.plan : 'round';
  const out = { units: metric ? 'metric' : 'imperial', plan: plan === 'joined' ? 'round' : plan, diameter: d, height: d / 2, stem, shape: 'sphere', floors: [], joined: [] };
  if (plan === 'oval') out.width = Math.round(d * 0.6);
  if (plan === 'long') out.straight = Math.round(d / 2);
  if (plan === 'joined') out.joined = [{ dx: Math.round(d * 0.8), dy: 0, diameter: Math.round(d * 0.7), height: Math.round(d * 0.35), shape: 'sphere' }];
  const every = Number(a.every) > 0 ? Number(a.every) * k : 0, n = Math.max(0, Math.min(6, Math.round(Number(a.floors) || 0)));
  if (every > 0) {
    const cleaned = cleanDome({ ...out }).dome, res = resolve(cleaned), dome = res && res.dome ? res.dome : res && res.design ? res.design : cleaned;
    const fe = floorsEvery({ ...cleaned, ...dome, joined: out.joined }, every);
    out.floors = fe.floors;
  } else {
    // n floors spread evenly under the crown, the first at one storey (a third of the height for one floor, a quarter for two ...)
    const storey = (stem + d / 2) / (n + 1);
    for (let i = 1; i <= n; i++) out.floors.push({ level: Math.round(storey * i), thickness: 150, load: 0 });
  }
  return out;
}

export function mountFirstRun(root, o) {
  const { t, panel, metric } = o, u = metric ? 'm' : 'ft';
  const doc = root.ownerDocument || document, E = (tag, attrs = {}, ...kids) => { const n = doc.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (k === 'className') n.className = v; else n.setAttribute(k, v); } n.append(...kids.filter((x) => x !== null && x !== undefined)); return n; };
  const num = (id, v, label, hint) => E('label', { className: 'dome-field' }, E('span', {}, label + ' (' + u + ')'), E('input', { type: 'number', min: '0', step: 'any', value: String(v), 'data-dome-first': id }), hint ? E('small', {}, hint) : null);
  const plan = E('select', { 'data-dome-first': 'plan' }, ...['round', 'oval', 'long'].map((p) => E('option', { value: p }, t('dome.first.plan.' + p))));
  const floors = E('select', { 'data-dome-first': 'floors' }, ...[0, 1, 2, 3].map((n) => E('option', { value: String(n) }, t('dome.first.floors.n', { n }))));
  const card = E('section', { className: 'dome-first', 'data-dome-firstrun': '' },
    E('h3', {}, t('dome.first.title', { name: o.name || '' })), E('p', { className: 'dome-note' }, t('dome.first.lede')),
    E('label', { className: 'dome-field' }, E('span', {}, t('dome.first.plan')), plan),
    num('size', metric ? 12 : 40, t('dome.first.size')), num('stem', metric ? 0.6 : 2, t('dome.first.stem'), t('dome.first.stem.hint')),
    E('label', { className: 'dome-field' }, E('span', {}, t('dome.first.floors')), floors),
    num('every', 0, t('dome.first.every'), t('dome.first.every.hint')),
    E('p', { className: 'dome-note' }, t('dome.first.start')));
  const read = () => { const g = (id) => card.querySelector('[data-dome-first="' + id + '"]').value; return { plan: g('plan'), size: Number(g('size')), stem: Number(g('stem')), floors: Number(g('floors')), every: Number(g('every')) }; };
  const apply = () => panel().set(firstRunPlan(read(), metric));
  const go = E('button', { type: 'button', className: 'btn-line', 'data-dome-first-place': '' }, t('dome.first.place'));
  go.onclick = async () => { try { apply(); await new Promise((r) => setTimeout(r, 400)); const m = await o.place(); if (o.done) o.done(m); } catch (e) { if (o.done) o.done(String((e && e.message) || e)); } };
  const set = E('button', { type: 'button', className: 'btn-line', 'data-dome-first-set': '' }, t('dome.first.set'));
  set.onclick = () => apply();
  card.append(E('p', { className: 'dome-row' }, set, go));
  root.prepend(card);
  return card;
}
