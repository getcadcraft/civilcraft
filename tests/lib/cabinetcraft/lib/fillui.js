/* SPDX-License-Identifier: Apache-2.0 */
/**
 * fillui.js — the "Fill wall" view of the panel, shown where the host can fill a model wall (app.host.fill). The DOM side only: createElement through
 * the panel's own helpers, no HTML parsing. What the person typed is kept in state.fill while the page lives.
 *   fillView({ add, h, field, numIn, sel, btn, row2, app, t, F, U })
 */
import { FILL_TEMPLATES, bandOf } from './fillrun.js';
import { conv } from './core.js';

export function fillView({ add, h, field, numIn, sel, btn, row2, app, t, F, U }) {
  const S = app.get(), host = app.host.fill, unit = U();
  const form = S.fill || (S.fill = { wall: '', other: false, whole: true, from: '', to: '', tpl: 'base-door', target: conv(600, unit), min: conv(450, unit), max: conv(650, unit), rule: 'equal', fillerAt: 'end', maxFiller: conv(150, unit), gap: 0, counter: true,
    slatW: conv(40, unit), slatD: conv(20, unit), slatGap: conv(20, unit), slatH: conv(2400, unit), slatZ: 0, backing: true, backT: conv(12, unit), unit });
  if (form.unit !== unit) {   // the job's unit changed: the typed lengths follow it
    const k = unit === 'in' ? 1 / 25.4 : 25.4;
    for (const key of ['from', 'to', 'target', 'min', 'max', 'maxFiller', 'gap', 'slatW', 'slatD', 'slatGap', 'slatH', 'slatZ', 'backT']) if (form[key] !== '' && form[key] !== null) form[key] = Math.round(form[key] * k * 1000) / 1000;
    form.unit = unit;
  }
  const num = (key, label) => field(label, numIn(form[key], (v) => { form[key] = v === null ? '' : v; }, { min: 0, attrs: { 'data-cc-fill': key } }));
  const pickOne = (key, label, opts, again = false) => field(label, sel(opts, form[key], (v) => { form[key] = v; if (again) app.setView('fill'); }, { 'data-cc-fill': key }));
  const check = (key, label, again = false) => h('label', { style: 'display:flex;gap:6px;align-items:center;font-size:0.8rem;margin:4px 0' },
    h('input', { type: 'checkbox', checked: form[key] !== false && !!form[key], 'data-cc-fill': key, on: { change: (e) => { form[key] = e.target.checked; if (again) app.setView('fill'); } } }), label);
  const box = (title, ...kids) => h('fieldset', { style: 'border:1px solid var(--line,#ccc);padding:6px;margin:6px 0' }, h('legend', { style: 'font-size:0.8rem' }, title), ...kids);

  let walls = [], sets = [];
  try { walls = host.walls(); sets = host.sets(); } catch { walls = []; sets = []; }
  add(h('p', { style: 'font-size:0.8rem' }, t('bim.fill.intro')));
  if (!walls.length) { add(h('p', { style: 'font-size:0.8rem', 'data-cc-fill-nowall': '' }, t('bim.fill.nowall'))); }
  else {
    if (!walls.some((w) => w.guid === form.wall)) form.wall = walls[0].guid;
    const say = (w) => t('bim.fill.wall.row', { level: w.level, n: w.no, len: F(unit === 'in' ? w.length / 25.4 : w.length), unit }) + (w.selected ? ' — ' + t('bim.fill.wall.selected') : '');
    const run = (fn) => app.run(async () => { app.say2(await fn()); });
    add(box(t('bim.fill.where'),
      pickOne('wall', t('bim.fill.wall'), walls.map((w) => [w.guid, say(w)])),
      check('other', t('bim.fill.other')),
      check('whole', t('bim.fill.whole'), true),
      form.whole === false ? [row2(num('from', t('bim.fill.from', { unit })), num('to', t('bim.fill.to', { unit }))), h('p', { style: 'font-size:0.75rem;opacity:0.8' }, t('bim.fill.fromnote'))] : null,
      host.canPick ? btn(t('bim.fill.pick'), () => { if (!host.pick(form, app.get().project, (v) => { if (v) Object.assign(form, v); app.setView('fill'); })) app.say2(t('bim.fill.pick.no')); }, { 'data-cc-fill-pick': '' }) : null));
    const group = (bandOf(form.tpl) || {}).group;
    add(box(t('bim.fill.cabinets'),
      pickOne('tpl', t('bim.fill.type'), FILL_TEMPLATES.map((x) => [x.id, t('group.' + x.group) + ' — ' + t(x.name)]), true),
      row2(num('target', t('bim.fill.target', { unit })), num('gap', t('bim.fill.gap', { unit }))),
      row2(num('min', t('bim.fill.min', { unit })), num('max', t('bim.fill.max', { unit }))),
      pickOne('rule', t('bim.fill.rule'), [['equal', t('bim.fill.rule.equal')], ['filler', t('bim.fill.rule.filler')]], true),
      row2(num('maxFiller', t('bim.fill.maxfiller', { unit })), pickOne('fillerAt', t('bim.fill.fillerat'), [['end', t('bim.fill.at.end')], ['start', t('bim.fill.at.start')], ['both', t('bim.fill.at.both')]])),
      group === 'base' ? check('counter', t('bim.fill.counter')) : null,
      h('p', { style: 'font-size:0.75rem;opacity:0.8' }, t('bim.fill.note')),
      btn(t('bim.fill.do'), () => run(() => host.place(form, app.get().project)), { 'data-cc-fill-do': '' })));
    add(box(t('bim.slat.title'),
      row2(num('slatW', t('bim.slat.w', { unit })), num('slatD', t('bim.slat.d', { unit }))),
      row2(num('slatGap', t('bim.slat.gap', { unit })), num('slatH', t('bim.slat.h', { unit }))),
      row2(num('slatZ', t('bim.slat.z', { unit })), num('backT', t('bim.slat.backt', { unit }))),
      check('backing', t('bim.slat.backing.on')),
      h('p', { style: 'font-size:0.75rem;opacity:0.8' }, t('bim.slat.note')),
      btn(t('bim.slat.do'), () => run(() => host.slats(form, app.get().project)), { 'data-cc-slat-do': '' })));
  }
  add(box(t('bim.fill.inmodel'),
    sets.length ? h('ul', { style: 'list-style:none;padding:0;margin:0;font-size:0.78rem', 'data-cc-fill-sets': String(sets.length) }, ...sets.map((s) => h('li', { style: 'display:flex;gap:6px;align-items:start;margin:4px 0', 'data-cc-fill-set': s.set },
      h('span', { style: 'flex:1' }, s.label), btn(t('bim.fill.again'), () => app.run(async () => { app.say2(await host.again(s.key, app.get().project)); }), { 'data-cc-fill-again': s.set }), btn('✕', () => app.run(async () => { app.say2(await host.remove(s.key)); }), { title: t('bim.fill.remove'), 'aria-label': t('bim.fill.remove') + ' ' + s.set, 'data-cc-fill-remove': s.set }))))
      : h('p', { style: 'font-size:0.75rem', 'data-cc-fill-sets': '0' }, t('bim.fill.sets.none')),
    sets.length ? btn(t('bim.fill.list'), () => { const text = host.csv(); if (text) app.download((app.get().project.name || 'job') + '-wall-list.csv', text, 'text/csv'); }, { 'data-cc-fill-csv': '' }) : null));
}
