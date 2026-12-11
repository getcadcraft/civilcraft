/* SPDX-License-Identifier: Apache-2.0 */
/**
 * rampspanel.js — the "Raised floors and ramps" section of the dome panel (0.12 DOME.11, lane ramps; 0.12 DOME.13, lane ramps2: sunk areas, curved ways down, the fit of a
 * ramp round the wall, joined and ring rooms, guards and handrails). Host-free: the page's own helpers are handed in (panel.js is the only file of lib/dome that touches a
 * page; this one only builds nodes through the `el` it is given). Every string is a text key `dome.rp.*` / `dome.pl.*` / `dome.dn.*` / `dome.pr.*` / `dome.gd.*` /
 * `dome.rail.*`. Units go through units.js (feet and inches for every box and figure).
 * Hooks for the tests: data-dome-plat="<i>.<field>" (a way down: "<i>.d<j>.<field>"; "<i>.remove", "<i>.adddown"), data-dome-pramp="<i>.<field>" ("<i>.remove"),
 * data-dome-guard="<field>", data-dome-act="add-platform" | "add-sunk" | "add-pramp" | "fit-<n>-<gap|wide|widening>", data-dome-ramps-result,
 * data-dome-pramp-fig="length|sweep|slope|area|headroom|walk|gap|between|fit|strips|steepest|rails|floorguard|room|seam" (per ramp: data-n), data-dome-guards-note.
 *
 * mountRampsPanel({ t, el, raw (a function: the panel's input object), setRaw(key, value), sys, fx, U, table, offer(o) }) → { node, draw(), update(result) }
 */
import { fieldUnit, toShown, fromShown, tidy } from './units.js';
import { MAX_PLATFORMS, MAX_PRAMPS, MAX_DOWNS, RAMP_START, SIDES, DOWN_KINDS, DIRS, AT, FITS, CURVES } from './ramps.js';
import { GUARD_START, INFILLS } from './guards.js';
import { MAX_FLOORS } from './model.js';

/** A box's unit kind, by an existing field of units.js (long = ft / mm, short = in / mm); none = degrees, a ratio, a number. */
const KIND = { depth: 'diameter', width: 'diameter', height: 'diameter', cx: 'diameter', cy: 'diameter', offset: 'diameter', landingEvery: 'diameter', landing: 'diameter', gap: 'diameter', radius: 'diameter', handrail: 'diameter', drop: 'diameter', spacing: 'diameter', maxRiser: 'shell', going: 'shell', thickness: 'shell', wall: 'shell', slab: 'shell', postSize: 'shell', railSize: 'shell', panel: 'shell' };
const START = { width: RAMP_START.width, slope: RAMP_START.slope, landingEvery: RAMP_START.landingEvery, landing: RAMP_START.landing, thickness: RAMP_START.thickness, maxRiser: RAMP_START.maxRiser, going: RAMP_START.going, radius: RAMP_START.radius, wall: RAMP_START.wall, drop: GUARD_START.drop, spacing: GUARD_START.spacing, postSize: GUARD_START.postSize, railSize: GUARD_START.railSize, rails: GUARD_START.rails, panel: GUARD_START.panel };
const DOWN_STEPS = ['width', 'maxRiser', 'going'], DOWN_RAMP = ['width', 'slope', 'landingEvery', 'landing', 'thickness'], DOWN_CURVED = ['width', 'radius', 'slope', 'landingEvery', 'landing', 'thickness'];
const RAIL_STRAIGHT = ['none', 'left', 'right', 'both'], RAIL_CURVED = ['none', 'inner', 'outer', 'both'];

export function mountRampsPanel(ctx) {
  const { t, el, raw, setRaw, sys, fx, U, table } = ctx;
  const platBox = el('div', { 'data-dome-plats': '' }), prBox = el('div', { 'data-dome-prs': '' }), gdBox = el('div', { 'data-dome-guards': '' }), note = el('div'), result = el('div', { 'data-dome-ramps-result': '' });
  const list = (k) => (Array.isArray(raw()[k]) ? raw()[k] : []);
  const clone = (k) => JSON.parse(JSON.stringify(list(k)));
  const commit = (k, next, redraw) => { setRaw(k, next); if (redraw) draw(); };
  const unitOf = (k) => (KIND[k] ? fieldUnit(KIND[k], sys(), 'mm') : k === 'slope' ? '1:n' : k === 'turn' || k === 'start' ? '°' : '');
  const show = (k, v) => (v === undefined || v === null || v === '' ? '' : KIND[k] ? tidy(toShown(KIND[k], Number(v), sys())) : tidy(Number(v)));
  const store = (k, s) => (s.trim() === '' ? undefined : KIND[k] ? fromShown(KIND[k], Number(s), sys()) : Number(s));
  const tip = (b, text) => { b.setAttribute('data-bs-toggle', 'tooltip'); b.setAttribute('data-bs-title', text); b.setAttribute('aria-label', text); if (ctx.tooltip) ctx.tooltip(b); return b; };

  /** A box: label with its unit, the value, a starting figure as the placeholder when it has one. */
  function box(prefix, attr, label, k, obj, onSet) {
    const input = el('input', { class: 'field-cc',  type: 'number', step: 'any', [attr]: prefix + k });
    input.value = show(k, obj[k]);
    if (k in START && (obj[k] === undefined || obj[k] === '')) input.placeholder = show(k, START[k]);
    input.onchange = () => onSet(k, store(k, input.value));
    const u = unitOf(k);
    return el('label', {}, el('span', {}, label + (u ? ' (' + u + ')' : '')), input, k in START && (obj[k] === undefined || obj[k] === '') ? el('small', { className: 'dome-warn' }, t('dome.rp.start')) : null);
  }
  function pick(prefix, attr, label, k, value, options, onSet, span = false) {
    const s = el('select', { class: 'field-cc',  [attr]: prefix + k }, options.map(([v, text]) => el('option', { value: String(v) }, text)));
    s.value = String(value);
    s.onchange = () => onSet(k, s.value);
    return el('label', span ? { className: 'dome-span' } : {}, el('span', {}, label), s);   // a select with long words takes the whole row, so no word is cut off
  }
  function tick(prefix, attr, label, k, value, onSet) {
    const c = el('input', { type: 'checkbox', [attr]: prefix + k }); c.checked = !!value;
    c.onchange = () => onSet(k, c.checked);
    return el('label', { className: 'dome-check dome-span' }, c, el('span', {}, label));
  }
  const floorCount = () => Math.min(MAX_FLOORS, list('floors').length);
  const floorOptions = (from) => [[0, t('dome.pr.floor0')], ...Array.from({ length: floorCount() }, (_, i) => [i + 1, t('dome.pr.floorn', { n: i + 1 })])].filter((o) => o[0] >= from);
  const railOptions = (kinds) => kinds.map((k) => [k, t('dome.rail.' + k)]);

  // ---- platforms and sunk areas
  function drawPlats() {
    platBox.replaceChildren(...list('platforms').map((p, i) => {
      const edit = (fn, redraw = false) => { const next = clone('platforms'); if (!next[i]) return; fn(next[i]); commit('platforms', next, redraw); };
      const set = (k, v) => edit((x) => { if (v === undefined || (typeof v === 'number' && !Number.isFinite(v))) delete x[k]; else x[k] = v; });
      const at = p.at === 'free' ? 'free' : 'opening', sunk = p.sunk === true;
      const drop = tip(el('button', { type: 'button', className: 'dome-x btn-icon-cc', 'data-dome-plat': i + '.remove', onclick: () => { const next = clone('platforms'); next.splice(i, 1); commit('platforms', next, true); } }, '×'), t('dome.pl.remove'));
      const downs = (Array.isArray(p.downs) ? p.downs : []).map((dn, j) => {
        const editD = (fn, redraw = false) => edit((x) => { x.downs = x.downs || []; if (x.downs[j]) fn(x.downs[j]); }, redraw);
        const setD = (k, v) => editD((x) => { if (v === undefined || (typeof v === 'number' && !Number.isFinite(v))) delete x[k]; else x[k] = v; });
        const kind = DOWN_KINDS.includes(dn.kind) ? dn.kind : 'steps', pre = i + '.d' + j + '.';
        const dropD = tip(el('button', { type: 'button', className: 'dome-x btn-icon-cc', 'data-dome-plat': pre + 'remove', onclick: () => edit((x) => { x.downs.splice(j, 1); }, true) }, '×'), t('dome.dn.remove'));
        const fields = kind === 'steps' ? DOWN_STEPS : kind === 'ramp' ? DOWN_RAMP : DOWN_CURVED;
        const railKinds = kind === 'curved' ? RAIL_CURVED : RAIL_STRAIGHT;
        return el('div', { className: 'dome-down' },
          pick(pre, 'data-dome-plat', t('dome.dn.kind') + ' ' + (j + 1), 'kind', kind, DOWN_KINDS.map((k) => [k, t('dome.dn.kind.' + k)]), (k, v) => editD((x) => { x.kind = v; delete x.rail; }, true)),
          pick(pre, 'data-dome-plat', sunk ? t('dome.dn.side.up') : t('dome.dn.side'), 'side', SIDES.includes(dn.side) ? dn.side : 'far', SIDES.map((s) => [s, t('dome.dn.side.' + s)]), (k, v) => setD(k, v)),
          box(pre, 'data-dome-plat', t('dome.dn.offset'), 'offset', dn, setD),
          ...fields.map((k) => box(pre, 'data-dome-plat', t('dome.dn.' + k), k, dn, setD)),
          ...(kind === 'curved' ? [pick(pre, 'data-dome-plat', t('dome.dn.radiusFrom'), 'radiusFrom', dn.radiusFrom === 'edge' ? 'edge' : 'typed', [['typed', t('dome.dn.radiusFrom.typed')], ['edge', t('dome.dn.radiusFrom.edge')]], (k, v) => setD(k, v === 'edge' ? 'edge' : undefined), true)] : []),
          ...(kind === 'curved' ? [pick(pre, 'data-dome-plat', t('dome.dn.curve'), 'curve', CURVES.includes(dn.curve) ? dn.curve : 'left', CURVES.map((c) => [c, t('dome.dn.curve.' + c)]), (k, v) => setD(k, v))] : []),
          pick(pre, 'data-dome-plat', t('dome.dn.rail'), 'rail', railKinds.includes(dn.rail) ? dn.rail : 'both', railOptions(railKinds), (k, v) => setD(k, v)), dropD);
      });
      const addDown = el('button', { type: 'button', className: 'btn-line', 'data-dome-plat': i + '.adddown', disabled: (p.downs || []).length >= MAX_DOWNS || undefined, onclick: () => edit((x) => { x.downs = x.downs || []; if (x.downs.length < MAX_DOWNS) x.downs.push({ kind: 'steps', side: 'far' }); }, true) }, sunk ? t('dome.dn.add.up') : t('dome.dn.add'));
      return el('div', { className: 'dome-plat' },
        el('small', { className: 'dome-plat-title' }, (sunk ? t('dome.sk.title') : t('dome.pl.title')) + ' ' + (i + 1)), drop,
        pick(i + '.', 'data-dome-plat', t('dome.pl.at'), 'at', at, AT.map((a) => [a, t('dome.pl.at.' + a)]), (k, v) => edit((x) => { x.at = v; }, true)),
        ...(at === 'opening' ? [box(i + '.', 'data-dome-plat', t('dome.pl.opening'), 'opening', p, set)] : [box(i + '.', 'data-dome-plat', t('dome.pl.cx'), 'cx', p, set), box(i + '.', 'data-dome-plat', t('dome.pl.cy'), 'cy', p, set), box(i + '.', 'data-dome-plat', t('dome.pl.turn'), 'turn', p, set)]),
        box(i + '.', 'data-dome-plat', t('dome.pl.depth'), 'depth', p, set), box(i + '.', 'data-dome-plat', t('dome.pl.width'), 'width', p, set), box(i + '.', 'data-dome-plat', sunk ? t('dome.pl.height.sunk') : t('dome.pl.height'), 'height', p, set),
        pick(i + '.', 'data-dome-plat', t('dome.pl.on'), 'on', Number(p.on) || 0, [[0, t('dome.pr.floor0')], ...Array.from({ length: floorCount() }, (_, f) => [f + 1, t('dome.pr.floorn', { n: f + 1 })])], (k, v) => set(k, Number(v))),
        tick(i + '.', 'data-dome-plat', t('dome.pl.sunk'), 'sunk', sunk, (k, v) => edit((x) => { if (v) x.sunk = true; else { delete x.sunk; delete x.wall; delete x.slab; } }, true)),
        ...(sunk ? [box(i + '.', 'data-dome-plat', t('dome.pl.wall'), 'wall', p, set), box(i + '.', 'data-dome-plat', t('dome.pl.slab'), 'slab', p, set)] : []),
        pick(i + '.', 'data-dome-plat', t('dome.pl.rail'), 'rail', p.rail === 'none' ? 'none' : 'edges', [['edges', t('dome.pl.rail.edges')], ['none', t('dome.pl.rail.none')]], (k, v) => set(k, v), true),
        el('div', { className: 'dome-downs' }, el('small', {}, sunk ? t('dome.dn.title.up') : t('dome.dn.title')), ...downs, addDown));
    }));
  }
  const addPlat = el('button', { type: 'button', className: 'btn-line', 'data-dome-act': 'add-platform', onclick: () => {
    const next = clone('platforms'); if (next.length >= MAX_PLATFORMS) return;
    // starting figures, not from any standard: 3 m deep and wide, raised 600 mm (about 2 ft), with one set of steps down
    if (raw().shape === 'torus') next.push({ at: 'free', cx: Math.round(Number(raw().diameter) / 2 - Number(raw().torusWidth) / 2), cy: 0, turn: 90, depth: 3000, width: 3000, height: 600, downs: [{ kind: 'steps', side: 'far' }] });   // 0.12 DOME.34: on the ring's floor band
    else next.push({ at: 'opening', opening: 1, depth: 3000, width: 3000, height: 600, downs: [{ kind: 'steps', side: 'far' }] }); commit('platforms', next, true);
  } }, t('dome.pl.add'));
  const addSunk = el('button', { type: 'button', className: 'btn-line', 'data-dome-act': 'add-sunk', onclick: () => {
    const next = clone('platforms'); if (next.length >= MAX_PLATFORMS) return;
    // starting figures, not from any standard: a pit 3 m by 3 m, 450 mm (about 18 in) down, with one set of steps up
    // 0.12 DOME.34: on a ring the middle of the plan is the courtyard: a new area starts on the tube's centre line, turned along it
    const ringAt = raw().shape === 'torus' ? { cx: Math.round(Number(raw().diameter) / 2 - Number(raw().torusWidth) / 2), cy: 0, turn: 90 } : { cx: 0, cy: 0 };
    next.push({ at: 'free', ...ringAt, depth: 3000, width: 3000, height: 450, sunk: true, downs: [{ kind: 'steps', side: 'far' }] }); commit('platforms', next, true);
  } }, t('dome.sk.add'));

  // ---- perimeter ramps
  const PR_FIELDS = ['start', 'width', 'slope', 'landingEvery', 'landing', 'thickness'];
  const domesCount = () => 1 + (Array.isArray(raw().joined) ? raw().joined.length : 0);
  function drawPrs() {
    const ring = raw().shape === 'torus', joined = domesCount() > 1;
    prBox.replaceChildren(...list('perimeterRamps').map((p, i) => {
      const edit = (fn, redraw = false) => { const next = clone('perimeterRamps'); if (!next[i]) return; fn(next[i]); commit('perimeterRamps', next, redraw); };
      const set = (k, v) => edit((x) => { if (v === undefined || (typeof v === 'number' && !Number.isFinite(v))) delete x[k]; else x[k] = v; });
      const drop = tip(el('button', { type: 'button', className: 'dome-x btn-icon-cc', 'data-dome-pramp': i + '.remove', onclick: () => { const next = clone('perimeterRamps'); next.splice(i, 1); commit('perimeterRamps', next, true); } }, '×'), t('dome.pr.remove'));
      const from = Number(p.from) || 0, to = p.to === undefined || p.to === '' ? from + 1 : Number(p.to), fit = FITS.includes(p.fit) ? p.fit : 'gap';
      return el('div', { className: 'dome-plat' },
        el('small', { className: 'dome-plat-title' }, t('dome.pr.title') + ' ' + (i + 1)), drop,
        pick(i + '.', 'data-dome-pramp', t('dome.pr.from'), 'from', from, floorOptions(0), (k, v) => set(k, Number(v))),
        pick(i + '.', 'data-dome-pramp', t('dome.pr.to'), 'to', to, floorOptions(1), (k, v) => set(k, Number(v))),
        pick(i + '.', 'data-dome-pramp', t('dome.pr.dir'), 'dir', DIRS.includes(p.dir) ? p.dir : 'ccw', DIRS.map((d) => [d, t('dome.pr.dir.' + d)]), (k, v) => set(k, v), true),
        ...(ring ? [pick(i + '.', 'data-dome-pramp', t('dome.pr.wall'), 'wall', p.wall === 'inner' ? 'inner' : 'outer', [['outer', t('dome.pr.wall.outer')], ['inner', t('dome.pr.wall.inner')]], (k, v) => set(k, v), true)] : []),
        ...(joined ? [pick(i + '.', 'data-dome-pramp', t('dome.pr.follow'), 'follow', p.follow === undefined || p.follow === 'all' ? 'all' : String(p.follow), [['all', t('dome.pr.follow.all')], ...Array.from({ length: domesCount() }, (_, n) => [String(n), t('dome.pr.follow.n', { n: n + 1 })])], (k, v) => set(k, v === 'all' ? 'all' : Number(v)), true)] : []),
        pick(i + '.', 'data-dome-pramp', t('dome.pr.fit'), 'fit', fit, FITS.map((f) => [f, t('dome.pr.fit.' + f)]), (k, v) => edit((x) => { x.fit = v; if (v !== 'gap') delete x.gap; }, true), true),
        ...PR_FIELDS.map((k) => box(i + '.', 'data-dome-pramp', k === 'width' && fit !== 'gap' ? t('dome.pr.walk') : t('dome.pr.' + k), k, p, set)),
        ...(fit === 'gap' ? [box(i + '.', 'data-dome-pramp', t('dome.pr.gap'), 'gap', p, set)] : []),
        pick(i + '.', 'data-dome-pramp', t('dome.pr.rail'), 'rail', RAIL_CURVED.includes(p.rail) ? p.rail : 'both', railOptions(RAIL_CURVED), (k, v) => set(k, v)));
    }));
  }
  const addPr = el('button', { type: 'button', className: 'btn-line', 'data-dome-act': 'add-pramp', onclick: () => {
    const next = clone('perimeterRamps'); if (next.length >= MAX_PRAMPS) return;
    // a NEW ramp widens as it climbs (no gap, no fall at the wall); a saved one keeps the fit it has
    const n = Math.min(floorCount(), 1); next.push({ from: 0, to: Math.max(1, n), start: 0, dir: 'ccw', fit: 'widening' }); commit('perimeterRamps', next, true);
  } }, t('dome.pr.add'));

  /** Apply one of the offered ways to meet the shell: the ramp's fit becomes `f` (the gap box is not used by the wider ones). */
  const setFit = (i, f) => { const next = clone('perimeterRamps'); if (!next[i]) return; next[i].fit = f; if (f !== 'gap') delete next[i].gap; commit('perimeterRamps', next, true); };

  // ---- guards and handrails (the person's figures; nothing is drawn until a height is typed)
  function drawGuards() {
    const g = () => (raw().guards && typeof raw().guards === 'object' ? raw().guards : {});
    const setG = (k, v) => { const next = { ...g() }; if (v === undefined || (typeof v === 'number' && !Number.isFinite(v)) || v === '') delete next[k]; else next[k] = v; commit('guards', Object.keys(next).length ? next : undefined, false); };
    const gv = g(), infill = INFILLS.includes(gv.infill) ? gv.infill : 'rail';
    gdBox.replaceChildren(el('div', { className: 'dome-plat' },
      box('', 'data-dome-guard', t('dome.gd.height'), 'height', gv, setG), box('', 'data-dome-guard', t('dome.gd.handrail'), 'handrail', gv, setG),
      box('', 'data-dome-guard', t('dome.gd.drop'), 'drop', gv, setG), box('', 'data-dome-guard', t('dome.gd.spacing'), 'spacing', gv, setG),
      pick('', 'data-dome-guard', t('dome.gd.infill'), 'infill', infill, INFILLS.map((x) => [x, t('dome.gd.infill.' + x)]), (k, v) => setG(k, v), true),
      ...(infill === 'rail' ? [box('', 'data-dome-guard', t('dome.gd.rails'), 'rails', gv, setG)] : [box('', 'data-dome-guard', t('dome.gd.panel'), 'panel', gv, setG)]),
      box('', 'data-dome-guard', t('dome.gd.postSize'), 'postSize', gv, setG), box('', 'data-dome-guard', t('dome.gd.railSize'), 'railSize', gv, setG)));
  }

  function draw() { drawPlats(); drawPrs(); drawGuards(); const full = list('platforms').length >= MAX_PLATFORMS; addPlat.disabled = full; addSunk.disabled = full; addPr.disabled = list('perimeterRamps').length >= MAX_PRAMPS; }

  // ---- results
  const len = (mm) => U(mm / 1000, 'm', 2), ratio = (k) => '1:' + fx(k, 2) + ' (' + fx(100 / k, 1) + '%)', area = (a) => U(a / 1e6, 'm2', 1), vol = (v) => U(v / 1e9, 'm3', 2);
  const brief = (o, key) => t('dome.rp.offer.' + key + '.v', { width: o.deck ? len(o.deck.max) : '', bottom: o.deck ? len(o.deck.bottom) : '', top: o.deck ? len(o.deck.top) : '', gap: o.gap ? len(o.gap) : '', area: area(o.area), concrete: vol(o.volume), steep: o.steepest ? ratio(o.steepest) : '', low: o.strips ? len(o.strips.lowMax) : '', lowArea: o.strips ? area(o.strips.lowArea) : '', walk: o.strips ? len(o.strips.walkWidth) : '', reaches: t(o.walk ? 'dome.rp.offer.walks' : 'dome.rp.offer.nowalk') });
  function update(r) {
    const d = r.design, rp = r.ramps, out = [];
    const bad = (r.inputProblems || []).filter((p) => p.field === 'platforms' || p.field === 'perimeterRamps' || p.field === 'guards');
    note.replaceChildren(...bad.map((p) => el('p', { className: 'dome-note dome-err' }, t('dome.rp.err.' + p.why, { n: p.n || '', part: p.part ? t('dome.rp.part.' + p.part) : '', lo: p.lo === undefined ? '' : p.part && KIND[p.part] ? fx(toShown(KIND[p.part], p.lo, sys()), 2) : p.lo, hi: p.hi === undefined ? '' : p.part && KIND[p.part] ? fx(toShown(KIND[p.part], p.hi, sys()), 2) : p.hi }))));
    if (!rp) { result.replaceChildren(); return; }
    out.push(el('h4', {}, t('dome.rp.res.title')));
    out.push(el('p', { className: 'dome-note dome-warn' }, t('dome.rp.notice')));
    // the guards: what was drawn, or why nothing was
    const G = rp.guards || {}, gel = (r.built && r.built.elements ? r.built.elements : []).filter((e) => e.group === 'guards');
    const gLen = gel.filter((e) => e.predefined === 'GUARDRAIL').reduce((s, e) => s + (e.qty.length || 0), 0), hLen = gel.filter((e) => e.predefined === 'HANDRAIL').reduce((s, e) => s + (e.qty.length || 0), 0), posts = gel.reduce((s, e) => s + (e.qty.posts || 0), 0);
    const anyThing = rp.platforms.some((p) => p.used) || rp.pramps.some((q) => q.used);
    if (anyThing) {
      if (!G.any) out.push(el('p', { className: 'dome-note dome-warn', 'data-dome-guards-note': 'none' }, t('dome.gd.none')));
      else {
        if (!G.guard) out.push(el('p', { className: 'dome-note dome-warn', 'data-dome-guards-note': 'noguard' }, t('dome.gd.noguard')));
        if (!G.hand) out.push(el('p', { className: 'dome-note', 'data-dome-guards-note': 'nohand' }, t('dome.gd.nohand')));
        out.push(el('p', { className: 'dome-note', 'data-dome-guards-note': 'totals' }, t('dome.gd.totals', { guards: len(gLen), hands: len(hLen), posts: fx(posts, 0) })));
      }
    }
    if (rp.room && rp.room.joined) out.push(el('p', { className: 'dome-note' }, t('dome.problem.ramp.joined')));
    for (const p of rp.platforms) {
      if (!p.used) { out.push(el('p', { className: 'dome-note dome-warn' }, t('dome.rp.pl.none', { n: p.n }))); continue; }
      if (p.sunk) out.push(el('p', { className: 'dome-note', 'data-dome-plat-fig': p.n }, el('strong', {}, t('dome.sk.title') + ' ' + p.n + ': '), t(p.on === 0 ? 'dome.rp.sk.ground' : 'dome.rp.sk.upper', { depth: len(p.height), area: area(p.area), concrete: vol(p.volume), dig: vol(p.dig || 0), clear: len(p.clear || 0), slab: len(p.slab || 0), wall: len(p.wall || 0) })));
      else out.push(el('p', { className: 'dome-note', 'data-dome-plat-fig': p.n }, el('strong', {}, t('dome.pl.title') + ' ' + p.n + ': '), t('dome.rp.pl', { height: len(p.height), area: area(p.area), volume: vol(p.volume), head: area(p.headroomArea) })));
      for (const dn of p.downs) {
        const nofit = dn.fit ? '' : t('dome.rp.dn.nofit', { by: len(dn.by) });
        if (dn.kind === 'steps') out.push(el('p', { className: 'dome-note' + (dn.fit ? '' : ' dome-err'), 'data-dome-down-fig': p.n + '.' + dn.n }, t('dome.rp.dn.steps', { n: p.n, k: dn.n, risers: dn.risers, riser: U(dn.riser, 'mm', 1), treads: dn.treads, going: U(dn.going || 0, 'mm', 1), run: len(dn.run || 0), fit: nofit })));
        else if (dn.kind === 'curved') out.push(el('p', { className: 'dome-note' + (dn.fit ? '' : ' dome-err'), 'data-dome-down-fig': p.n + '.' + dn.n }, dn.radiusBad ? t('dome.rp.dn.radius', { n: p.n, k: dn.n }) : t('dome.rp.dn.curved', { n: p.n, k: dn.n, flights: dn.flights, slope: ratio(dn.slope), radius: len(dn.radius), side: t('dome.rp.side.' + dn.curve), deg: fx(dn.sweepDeg, 0), run: len(dn.run), inner: ratio(dn.slopeInner), outer: ratio(dn.slopeOuter), fit: nofit })));
        else out.push(el('p', { className: 'dome-note' + (dn.fit ? '' : ' dome-err'), 'data-dome-down-fig': p.n + '.' + dn.n }, t('dome.rp.dn.ramp', { n: p.n, k: dn.n, flights: dn.flights, slope: ratio(dn.slope), run: len(dn.run), turned: dn.turned ? t('dome.rp.dn.turned', { side: t('dome.rp.side.' + dn.turned) }) : '', fit: nofit })));
      }
      if (p.offer) {
        const o = p.offer, b = el('button', { type: 'button', className: 'btn-line', 'data-dome-act': 'plat-offer-' + p.n, onclick: () => ctx.offer(o) }, t('dome.rp.offer.' + o.field, { n: o.opening, value: len(o.value) }));
        out.push(el('div', { className: 'dome-row' }, b));
      }
    }
    for (const q of rp.pramps) {
      if (!q.used) { out.push(el('p', { className: 'dome-note dome-warn' }, t('dome.rp.pr.none', { n: q.n }))); continue; }
      const H = q.head, fig = (id, label, value, cls = '') => ({ cls, cells: [label, el('span', { 'data-dome-pramp-fig': id, 'data-n': q.n }, value)] });
      const fitv = q.fit === 'gap' ? t('dome.rp.pr.fit.gap.v', { gap: len(q.gap) }) : q.fit === 'wide' ? t('dome.rp.pr.fit.wide.v', { width: len(q.deck.max), walk: len(q.width) }) : t('dome.rp.pr.fit.widening.v', { bottom: len(q.deck.bottom), top: len(q.deck.top), max: len(q.deck.max), walk: len(q.width) });
      const roomv = q.room === 'union' ? t('dome.rp.pr.room.union') : q.room === 'own' ? t('dome.rp.pr.room.own') : q.room === 'ring' ? t(raw().perimeterRamps && raw().perimeterRamps[q.n - 1] && raw().perimeterRamps[q.n - 1].wall === 'inner' ? 'dome.rp.pr.room.inner' : 'dome.rp.pr.room.outer') : t('dome.rp.pr.room.face');
      const rs = q.railStats;
      out.push(el('h5', {}, t('dome.pr.title') + ' ' + q.n + ': ' + t('dome.rp.pr.route', { from: t(q.fromFloor ? 'dome.pr.floorn' : 'dome.pr.floor0', { n: q.fromFloor }), to: t('dome.pr.floorn', { n: q.toFloor }) })));
      out.push(table([
        fig('fit', t('dome.rp.pr.fit'), fitv),
        fig('room', t('dome.rp.pr.room'), roomv),
        ...(q.seam ? [fig('seam', t('dome.rp.pr.seam'), t('dome.rp.pr.seam.v', { z: len(q.z0 + q.rise), wanted: len(q.z1) }), 'dome-warn')] : []),
        fig('length', t('dome.rp.pr.length'), len(q.len3) + ' · ' + t('dome.rp.pr.plan', { plan: len(q.plan) })),
        fig('sweep', t('dome.rp.pr.sweep'), t('dome.rp.pr.sweep.v', { deg: fx(q.sweepDeg, 0), turns: fx(q.turns, 2) })),
        fig('slope', t('dome.rp.pr.slope'), t('dome.rp.pr.slope.v', { centre: ratio(q.slope.centre), inner: ratio(q.slope.inner), outer: ratio(q.slope.outer) })),
        ...(q.fit !== 'gap' && q.innerSteepest > 0 ? [fig('steepest', t('dome.rp.pr.steepest'), ratio(q.innerSteepest))] : []),
        fig('area', t('dome.rp.pr.area'), U(q.area / 1e6, 'm2', 1) + ' · ' + U(q.volume / 1e9, 'm3', 2)),
        ...(q.strips ? [fig('strips', t('dome.rp.pr.strips'), t('dome.rp.pr.strips.v', { low: len(q.strips.lowMax), lowArea: area(q.strips.lowArea), walk: len(q.strips.walkWidth), walkArea: area(q.strips.walkArea) }))] : []),
        fig('headroom', t('dome.rp.pr.head'), t('dome.rp.pr.head.v', { centre: len(H.centre.min), where: len(H.centre.z), outer: len(H.outer.min), inner: len(H.inner.min) }), q.walk ? '' : 'dome-err'),
        fig('below', t('dome.rp.pr.below'), t('dome.rp.pr.below.v', { length: len(H.below), limit: len(H.limit), usable: len(Math.max(0, H.usable.min)) })),
        ...(q.between ? [fig('between', t('dome.rp.pr.between'), len(Math.max(0, q.between.clear)) + (q.between.clear < d.headroom ? ' · ' + t('dome.rp.pr.tight') : ''), q.between.clear < d.headroom ? 'dome-warn' : '')] : []),
        fig('walk', t('dome.rp.pr.walk'), t(q.walk ? 'dome.rp.pr.walk.yes' : 'dome.rp.pr.walk.no', { least: len(H.centre.min), limit: len(H.limit) }), q.walk ? '' : 'dome-err'),
        ...(q.hole ? [fig('hole', t('dome.rp.pr.hole'), t('dome.rp.pr.hole.v', { n: q.hole.floor, area: U((q.holeCut || q.hole.area) / 1e6, 'm2', 1) }))] : []),
        ...(rs && (rs.guardLength > 0 || rs.handLength > 0) ? [fig('rails', t('dome.rp.pr.rails'), t('dome.rp.pr.rails.v', { guard: len(rs.guardLength), hand: len(rs.handLength), posts: fx(rs.posts, 0) }))] : []),
        ...(q.floorGuard ? [fig('floorguard', t('dome.rp.pr.floorguard'), t('dome.rp.pr.floorguard.v', { length: len(q.floorGuard.length), n: q.floorGuard.floor, posts: fx(q.floorGuard.posts, 0) }))] : []),
      ]));   // plain wrapping rows (label, sentence). As a one-line 'dome-wide' table the long sentences ran off the panel's side in every browser
      if (q.fit !== 'gap' && q.options) {
        const other = q.options[q.fit === 'wide' ? 'widening' : 'wide'];
        if (other && q.fit === 'widening') out.push(el('p', { className: 'dome-note', 'data-dome-pramp-fig': 'compare', 'data-n': q.n }, t('dome.rp.fit.compare', { width: len(other.deck.max), area: area(other.area), concrete: vol(other.volume), thisArea: area(q.area), thisConcrete: vol(q.volume) })));
      }
      if (!q.walk) {
        const op = q.options || {}, cards = [];
        for (const f of ['wide', 'widening', 'gap']) {
          const o = op[f]; if (!o || (q.fit === f && f !== 'gap')) continue;
          const b = el('button', { type: 'button', className: 'btn-line', 'data-dome-act': f === 'gap' ? 'pramp-gap-' + q.n : 'fit-' + q.n + '-' + f, onclick: () => (f === 'gap' ? ctx.setGap(q.n - 1, o.gapNeeded) : setFit(q.n - 1, f)) }, t('dome.rp.offer.use'));
          cards.push(el('div', { className: 'dome-offer', 'data-dome-offer': q.n + '.' + f }, el('strong', {}, t('dome.rp.offer.' + f, { gap: o.gapNeeded ? len(o.gapNeeded) : '' })), el('p', { className: 'dome-note' }, brief(o, f)), b));
        }
        if (q.fit === 'gap' && q.gapFor === null && !cards.length) out.push(el('p', { className: 'dome-note dome-err', 'data-dome-pramp-fig': 'gap', 'data-n': q.n }, t('dome.rp.pr.gap.none', { limit: len(H.limit) })));
        if (cards.length) out.push(el('div', { className: 'dome-offers', 'data-dome-pramp-fig': 'gap', 'data-n': q.n }, el('p', { className: 'dome-note' }, t('dome.rp.offer.title', { limit: len(H.limit) })), ...cards));
        else if (q.fit === 'gap' && q.gapFor !== null && q.gapFor !== undefined) out.push(el('div', { className: 'dome-row' }, el('span', { className: 'dome-note', 'data-dome-pramp-fig': 'gap', 'data-n': q.n }, t('dome.rp.pr.gap', { gap: len(q.gapFor), limit: len(H.limit) })), el('button', { type: 'button', className: 'btn-line', 'data-dome-act': 'pramp-gap-' + q.n, onclick: () => ctx.setGap(q.n - 1, q.gapFor) }, t('dome.rp.pr.gap.use'))));
      }
    }
    result.replaceChildren(...out);
  }
  const node = el('div', { className: 'dome-ramps' },
    el('p', { className: 'dome-note' }, t('dome.rp.help')),
    el('h4', {}, t('dome.pl.head')), platBox, el('div', { className: 'dome-row' }, addPlat, addSunk),
    el('h4', {}, t('dome.pr.head')), el('p', { className: 'dome-note' }, t('dome.pr.help')), prBox, el('div', { className: 'dome-row' }, addPr),
    el('h4', {}, t('dome.gd.head')), el('p', { className: 'dome-note' }, t('dome.gd.help')), gdBox, note, result);
  draw();
  return { node, draw, update };
}
