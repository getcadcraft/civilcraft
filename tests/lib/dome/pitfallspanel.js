/* SPDX-License-Identifier: Apache-2.0 */
/**
 * pitfallspanel.js — the "Design checks" section and the "Services and places for later" section of the dome panel (0.12.1 DOME.13, lane pitfalls). Host-free: the page's
 * own helpers are handed in (panel.js is the only file of lib/dome that touches a page; this one only builds nodes through the `el` it is given). Every string is a text key
 * `dome.pit.*` / `dome.svc.*`. Units go through units.js (feet and inches in every box and figure). Tooltips are Bootstrap's (data-bs-title), never a native title.
 * Hooks for the tests: data-dome-checks (the list), data-dome-finding="<id>" (a finding), data-dome-fix="<id>" (its fix button), data-dome-svc="<i>.<field>" ("<i>.remove"),
 * data-dome-zone="<i>.<field>", data-dome-pit="<field>" (a check limit), data-dome="keepCrown", data-dome-act="add-service" | "add-zone".
 *
 * mountPitfallsPanel({ t, el, raw (a function: the panel's input), setRaw(key, value), apply(patch), sys, fx, U, tooltip? }) → { checks, services, draw(), update(result), count() }
 */
import { fieldUnit, toShown, fromShown, tidy } from './units.js';
import { lengthText } from './units.js';
import { PIT_FIELDS, cleanPitfallInput, fixVars } from './pitfalls.js';
import { figureText } from './designtab.js';
import { SERVICE_KINDS, SERVICE_WHERE, ZONE_KINDS, MAX_SERVICES, MAX_ZONES, SERVICE_START } from './services.js';

/** A box's unit kind, by an existing field of units.js: 'diameter' = a long length (ft / mm), 'thickness' = a short one (in / mm); none = a share, degrees, a number. */
const KIND = { dia: 'thickness', z: 'diameter', offset: 'diameter', width: 'diameter', depth: 'thickness', length: 'diameter', serviceMargin: 'thickness', pier: 'diameter', furnitureHeight: 'diameter', furnitureLean: 'diameter', furnitureGap: 'thickness', rampRise: 'diameter' };
const SHARES = ['openShare', 'usableShare'];

export function mountPitfallsPanel(ctx) {
  const { t, el, raw, setRaw, apply, sys, fx, U } = ctx;
  const checks = el('div', { 'data-dome-checks': '' }), svcBox = el('div', { 'data-dome-services': '' }), zoneBox = el('div', { 'data-dome-zones': '' }), limitBox = el('div', { className: 'dome-grid' });
  let last = null, n = 0;
  const tip = (b, text) => { b.setAttribute('data-bs-toggle', 'tooltip'); b.setAttribute('data-bs-title', text); b.setAttribute('aria-label', text); if (ctx.tooltip) ctx.tooltip(b); return b; };
  const unitOf = (k) => (KIND[k] ? fieldUnit(KIND[k], sys(), 'mm') : k === 'az' || k === 'leanLimit' ? '°' : '');
  const show = (k, v) => (v === undefined || v === null || v === '' ? '' : KIND[k] ? tidy(toShown(KIND[k], Number(v), sys())) : tidy(Number(v)));
  const store = (k, s) => (s.trim() === '' ? undefined : KIND[k] ? fromShown(KIND[k], Number(s), sys()) : Number(s));
  const list = (k) => (Array.isArray(raw()[k]) ? raw()[k] : []);
  const clone = (k) => JSON.parse(JSON.stringify(list(k)));

  // ---- one figure as a person reads it (designtab.js words it the same way for the host's Design checks tab)
  const figText = (f) => figureText(f, t, sys());
  const row = (f, quiet) => {
    const body = [el('strong', { className: f.level === 'act' ? 'dome-err' : f.level === 'look' ? 'dome-warn' : '' }, t(f.title, f.vars)), ' ', el('span', { className: 'dome-note' }, t(f.why, f.vars))];
    if (f.figures.length && !quiet) body.push(el('div', { className: 'dome-note', 'data-dome-figs': '' }, f.figures.map(figText).join(' · ')));
    else if (f.figures.length) body.push(el('div', { className: 'dome-note' }, f.figures.map(figText).join(' · ')));
    if (f.fix && !quiet) {
      const b = el('button', { type: 'button', className: 'btn-line', 'data-dome-fix': f.id, onclick: () => apply(f.fix.patch) }, t(f.fix.label, fixVars(f.fix.vars, sys())));
      body.push(el('div', { className: 'dome-row' }, b));
    }
    return el('div', { className: 'dome-finding', 'data-dome-finding': f.id, 'data-level': f.level }, ...body);
  };

  function drawChecks(r) {
    const P = r.pitfalls, groups = [];
    for (let g = 1; g <= 8; g++) {
      if (g === 8 && !P.findings.some((f) => f.problem === 8)) continue;   // 0.12.1 DOME.35: the ramps group shows only when there is a raised area, a way down or a ramp
      const all = P.findings.filter((f) => f.problem === g), need = all.filter((f) => f.level !== 'ok'), fine = all.filter((f) => f.level === 'ok');
      groups.push(el('div', { className: 'dome-group', 'data-dome-group': String(g) },
        el('h4', {}, t('dome.pit.group.' + g)),
        need.length ? need.map((f) => row(f)) : el('p', { className: 'dome-note' }, t('dome.pit.nothing')),
        fine.length ? el('details', { className: 'dome-more', 'data-dome-fine': String(g) }, el('summary', {}, t('dome.pit.fine', { n: fine.length })), fine.map((f) => row(f, true))) : null));
    }
    n = P.counts.look + P.counts.act;
    checks.replaceChildren(el('p', { className: 'dome-note' }, t('dome.pit.help')), ...groups, el('p', { className: 'dome-note dome-warn' }, t('dome.pit.notcovered')), el('p', { className: 'dome-note' }, t('dome.pit.startsnote')));
  }

  // ---- penetrations and zones
  const num = (prefix, attr, k, obj, onSet, label, start) => {
    const input = el('input', { class: 'field-cc',  type: 'number', step: 'any', [attr]: prefix + k });
    input.value = show(k, obj[k]);
    if (start !== undefined && (obj[k] === undefined || obj[k] === '')) input.placeholder = show(k, start);
    input.onchange = () => onSet(k, store(k, input.value));
    const u = unitOf(k);
    return el('label', {}, el('span', {}, label + (u ? ' (' + u + ')' : '')), input);
  };
  const choice = (attr, key, label, options, value, onSet, group) => {
    const sel = el('select', { class: 'field-cc',  [attr]: key, 'aria-label': label }, options.map((c) => el('option', { value: c }, t('dome.opt.' + group + '.' + c))));
    sel.value = options.includes(value) ? value : options[0];
    sel.onchange = () => onSet(sel.value);
    return el('label', {}, el('span', {}, label), sel);
  };
  function drawServices() {
    svcBox.replaceChildren(...list('services').map((s, i) => {
      const edit = (fn) => { const next = clone('services'); if (!next[i]) return; fn(next[i]); setRaw('services', next); };
      const drop = el('button', { type: 'button', className: 'dome-x btn-icon-cc', 'data-dome-svc': i + '.remove', onclick: () => { setRaw('services', clone('services').filter((_, j) => j !== i)); drawServices(); } }, '×');
      tip(drop, t('dome.svc.remove'));
      const where = s.where === 'stem' || s.where === 'floor' ? s.where : 'shell';
      return el('div', { className: 'dome-plat', 'data-dome-svc-row': String(i) },
        el('div', { className: 'dome-plat-title' }, t('dome.svc.n') + ' ' + (i + 1)), drop,
        choice('data-dome-svc', i + '.kind', t('dome.svc.kind'), SERVICE_KINDS, s.kind, (v) => edit((x) => { x.kind = v; }), 'svc'),
        choice('data-dome-svc', i + '.where', t('dome.svc.where'), SERVICE_WHERE, where, (v) => { edit((x) => { x.where = v; }); drawServices(); }, 'where'),
        num(i + '.', 'data-dome-svc', 'dia', s, (k, v) => edit((x) => { if (v === undefined) delete x[k]; else x[k] = v; }), t('dome.svc.dia'), SERVICE_START.dia),
        num(i + '.', 'data-dome-svc', 'az', s, (k, v) => edit((x) => { if (v === undefined) delete x[k]; else x[k] = v; }), t('dome.o.az')),
        where === 'floor'
          ? num(i + '.', 'data-dome-svc', 'offset', s, (k, v) => edit((x) => { if (v === undefined) delete x[k]; else x[k] = v; }), t('dome.svc.offset'))
          : num(i + '.', 'data-dome-svc', 'z', s, (k, v) => edit((x) => { if (v === undefined) delete x[k]; else x[k] = v; }), t('dome.svc.z')));
    }));
  }
  function drawZones() {
    zoneBox.replaceChildren(...list('serviceZones').map((z, i) => {
      const edit = (fn) => { const next = clone('serviceZones'); if (!next[i]) return; fn(next[i]); setRaw('serviceZones', next); };
      const drop = el('button', { type: 'button', className: 'dome-x btn-icon-cc', 'data-dome-zone': i + '.remove', onclick: () => { setRaw('serviceZones', clone('serviceZones').filter((_, j) => j !== i)); drawZones(); } }, '×');
      tip(drop, t('dome.svc.zremove'));
      const kind = z.kind === 'trench' ? 'trench' : 'chase', set = (k, v) => edit((x) => { if (v === undefined) delete x[k]; else x[k] = v; });
      return el('div', { className: 'dome-plat', 'data-dome-zone-row': String(i) },
        el('div', { className: 'dome-plat-title' }, t('dome.svc.zn') + ' ' + (i + 1)), drop,
        choice('data-dome-zone', i + '.kind', t('dome.svc.kind'), ZONE_KINDS, kind, (v) => { edit((x) => { x.kind = v; }); drawZones(); }, 'zone'),
        num(i + '.', 'data-dome-zone', 'az', z, set, t('dome.o.az')),
        num(i + '.', 'data-dome-zone', 'width', z, set, t('dome.svc.zwidth'), SERVICE_START.zoneWidth),
        num(i + '.', 'data-dome-zone', 'depth', z, set, t('dome.svc.zdepth'), SERVICE_START.zoneDepth),
        num(i + '.', 'data-dome-zone', 'length', z, set, kind === 'chase' ? t('dome.svc.zheight') : t('dome.svc.zlength'), kind === 'chase' ? SERVICE_START.zoneHeight : 2000),
        kind === 'trench' ? num(i + '.', 'data-dome-zone', 'offset', z, set, t('dome.svc.zoffset')) : null);
    }));
  }
  const addSvc = el('button', { type: 'button', className: 'btn-line', 'data-dome-act': 'add-service', onclick: () => {
    const l = clone('services'); if (l.length >= MAX_SERVICES) return;
    // a starting figure (not from any standard): a 4 in vent through the shell 1.5 m up, a quarter turn from the last one
    setRaw('services', [...l, { kind: 'vent', where: 'shell', dia: SERVICE_START.dia, az: l.length ? ((Number(l[l.length - 1].az) || 0) + 90) % 360 : 180, z: 1500 }]); drawServices();
  } }, t('dome.svc.add'));
  const addZone = el('button', { type: 'button', className: 'btn-line', 'data-dome-act': 'add-zone', onclick: () => {
    const l = clone('serviceZones'); if (l.length >= MAX_ZONES) return;
    setRaw('serviceZones', [...l, { kind: 'chase', az: l.length ? ((Number(l[l.length - 1].az) || 0) + 90) % 360 : 270 }]); drawZones();
  } }, t('dome.svc.zadd'));
  const crown = el('input', { type: 'checkbox', 'data-dome': 'keepCrown' });
  crown.onchange = () => setRaw('keepCrown', crown.checked ? true : undefined);
  const margin = (() => {
    const input = el('input', { class: 'field-cc',  type: 'number', step: 'any', 'data-dome': 'serviceMargin' });
    input.onchange = () => setRaw('serviceMargin', store('serviceMargin', input.value));
    const span = el('span', {}, ''); return { input, span, label: el('label', { className: 'dome-field' }, span, input, el('small', { className: 'dome-warn', 'data-dome-margin-from': '' }, t('dome.from.start'))) };
  })();

  // ---- the check limits (and the foam's conductivity): every box has its starting figure as a placeholder
  const start = cleanPitfallInput({}).values;
  function drawLimits() {
    limitBox.replaceChildren(...PIT_FIELDS.map((k) => {
      const input = el('input', { class: 'field-cc',  type: 'number', step: 'any', 'data-dome-pit': k });
      input.value = show(k, raw()[k]);
      if (start[k] !== null && start[k] !== undefined) input.placeholder = show(k, start[k]);
      input.onchange = () => setRaw(k, store(k, input.value));
      const u = unitOf(k), typed = raw()[k] !== undefined && raw()[k] !== '';
      return el('label', { className: 'dome-field' }, el('span', {}, t('dome.pit.f.' + k) + (u ? ' (' + u + ')' : SHARES.includes(k) ? ' (' + t('dome.pit.share') + ')' : '')), input,
        el('small', { className: typed || start[k] === null ? '' : 'dome-warn' }, typed ? t('dome.from.yours') : start[k] === null ? t('dome.pit.notyped') : t('dome.from.start')));
    }));
  }

  const servicesNode = el('div', {},
    el('p', { className: 'dome-note' }, t('dome.svc.help')), svcBox, el('div', { className: 'dome-row' }, addSvc),
    el('label', { className: 'dome-check' }, crown, el('span', {}, t('dome.svc.keepcrown'))),
    el('div', { className: 'dome-grid' }, margin.label),
    el('p', { className: 'dome-note' }, t('dome.svc.sleevenote')),
    el('p', { className: 'dome-note' }, t('dome.svc.zhelp')), zoneBox, el('div', { className: 'dome-row' }, addZone),
    el('p', { className: 'dome-note' }, t('dome.pit.limits')), limitBox, el('p', { className: 'dome-note' }, t('dome.pit.uhelp')));

  function draw() { margin.span.textContent = t('dome.svc.margin') + ' (' + fieldUnit('thickness', sys(), 'mm') + ')'; drawServices(); drawZones(); drawLimits(); crown.checked = raw().keepCrown === true || raw().keepCrown === 'true'; const m = raw().serviceMargin; margin.input.value = show('serviceMargin', m); margin.input.placeholder = show('serviceMargin', SERVICE_START.margin); }
  draw();
  return {
    checks, services: servicesNode, draw, count: () => n,
    update(r) {
      last = r;
      try { drawChecks(r); } catch { checks.replaceChildren(); }
      addSvc.disabled = list('services').length >= MAX_SERVICES; addZone.disabled = list('serviceZones').length >= MAX_ZONES;
      const m = raw().serviceMargin, from = margin.label.querySelector('[data-dome-margin-from]');
      if (from) { from.textContent = m !== undefined && m !== '' ? t('dome.from.yours') : t('dome.from.start'); from.className = m !== undefined && m !== '' ? '' : 'dome-warn'; }
      void last;
    },
  };
}
