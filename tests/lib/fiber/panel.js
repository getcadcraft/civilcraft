/* SPDX-License-Identifier: Apache-2.0 */
/**
 * panel.js — the Fiber networks panel (0.12 EC.3), the same in every host. The only file of lib/fiber that touches a page; its form kit is
 * ui.js, which tools/panels/sync.mjs copies in from lib/panelcheck/ui.js (so this file is not importable from lib/fiber itself in Node).
 *
 * mountPanel(root, host) → { state(), set(state), evaluated(), example(), unmount() }
 * host = { t(key, vars), storage: { get, set }, download(name, text, type), notes?: [text], drawPlan?: (planEnts result, closure name) → text,
 *          drawMap?: (map entities in metres, name) → text }   (the inventory over a map, EC.3.2: lib/fiber/invpanel.js)
 */
import { evaluate, clean, read, toText, reportMd, reportCsv, linkLines, citeList } from './report.js';
import { straight, fiberCount } from './splice.js';
import { planEnts } from './draw.js';
import { PRESETS, CLASSES, COLORS } from './data.js';
import { el, css, fold, field, grid, rowsTable, table, badge, note, button, tips, untips, openFile, icon, sv } from './ui.js';
import { inventoryUi } from './invpanel.js';
import { msg } from './messages.js';

const f2 = (v) => (Number.isFinite(v) ? v.toFixed(2) : '–');

/** A small network to start from: a 48-fiber feeder, a 24-fiber distribution cable and a drop, two closures, two links. */
export function exampleState() {
  const A = { id: 'C1', name: 'Feeder', tubes: 4, perTube: 12, scheme: 'tia598', lengthM: 1200 }, B = { id: 'C2', name: 'Distribution 1', tubes: 2, perTube: 12, scheme: 'tia598', lengthM: 800 }, C = { id: 'C3', name: 'Drop 7', tubes: 1, perTube: 4, scheme: 'tia598', lengthM: 150 };
  return clean({ name: msg('fiber.say.panel.example_network'), cables: [A, B, C],
    closures: [{ id: 'J1', name: 'Closure 1', splices: straight(A, B, { from: 13, count: 24, toFrom: 1 }) }, { id: 'J2', name: 'Closure 2', splices: [{ a: { cable: 'C2', fiber: 5 }, b: { cable: 'C3', fiber: 1 }, type: 'fusion', tray: 1 }, { a: { cable: 'C2', fiber: 6 }, b: { cable: 'C3', fiber: 2 }, type: 'mechanical', tray: 1 }] }],
    links: [{ name: msg('fiber.say.panel.drop_7_fiber_1'), cable: 'C3', fiber: 1, preset: 'g652d-1310', att: 0.4, spliceLoss: 0.3, connectors: 2, connectorLoss: 0.5, margin: 1, txMin: -8.2, txMax: 0.5, rxSens: -14.4, rxMax: 0.5 },
      { name: msg('fiber.say.panel.pon_branch'), lengthKm: 20, preset: 'g652d-1310', att: 0.4, splices: 6, spliceLoss: 0.3, connectors: 4, connectorLoss: 0.5, splitters: [{ ways: 32, loss: '' }], cls: 'gpon-b+' }] });
}

/** The neutral entities as a picture (y up in the drawing, down on the screen). */
export function picture(d, label) {
  const g = sv('svg', { viewBox: `-4 ${-d.h - 4} ${d.w + 8} ${d.h + 8}`, class: 'ecp-pic', role: 'img', 'aria-label': label, preserveAspectRatio: 'xMinYMin meet' });
  for (const e of d.ents) {
    if (e.type === 'line') g.append(sv('line', { x1: e.x1, y1: -e.y1, x2: e.x2, y2: -e.y2, stroke: e.ink || 'currentColor', 'stroke-width': e.ink ? 1.1 : 0.3 }));
    else if (e.type === 'circle') g.append(sv('circle', { cx: e.cx, cy: -e.cy, r: e.r, fill: 'none', stroke: 'currentColor', 'stroke-width': 0.35 }));
    else if (e.type === 'poly') g.append(sv('polygon', { points: e.pts.map((p) => p.x + ',' + -p.y).join(' '), fill: 'none', stroke: 'currentColor', 'stroke-width': 0.35 }));
    else if (e.type === 'text') g.append(sv('text', { x: e.x, y: -e.y + e.h * 0.35, 'font-size': e.h * 1.25, 'text-anchor': e.ha === 'right' ? 'end' : 'start', fill: 'currentColor' }, e.s));
  }
  return g;
}

export function mountPanel(root, host) {
  const t = (k, v) => host.t('fiber.' + k, v);
  css();
  let state; try { state = clean(host.storage.get('state') || {}); } catch { state = clean({}); }
  let ev = evaluate(state);
  const save = () => { try { host.storage.set('state', state); } catch { /* storage is a convenience */ } };
  const status = el('p', { className: 'ecp-note', role: 'status', 'data-ecp-status': '' });
  const say = (text, bad = false) => { status.textContent = text || ''; status.className = 'ecp-note' + (bad ? ' ecp-err' : ''); };
  const inv = inventoryUi(host, t, (text, bad) => say(text, bad));
  const outProblems = el('div', { 'data-ecp-out': 'problems' }), outCites = el('div', { 'data-ecp-out': 'cites' });
  const outClosure = new Map(), outLink = new Map();
  const words = () => ({ tray: t('col.tray'), fusion: t('type.fusion').toLowerCase(), mechanical: t('type.mechanical').toLowerCase(), express: t('type.express').toLowerCase(), tube: t('abbr.tube'), fiber: t('abbr.fiber'), colors: Object.fromEntries([...new Set([...COLORS.tia598, ...COLORS.din])].map((c) => [c, t('color.' + c)])) });
  const cableOpts = () => [['', '–'], ...state.cables.map((c) => [c.id, c.name || c.id])];
  const plan = (i) => planEnts(ev.closures[i], { ...words(), title: (state.closures[i].name || state.closures[i].id) + ': ' + t('plan.title') });

  function refresh() {
    ev = evaluate(state);
    outProblems.replaceChildren(...ev.problems.map((p) => note(t('prob.' + p.code, p), 'err')));
    outProblems.setAttribute('data-ecp-problems', String(ev.problems.length));
    ev.closures.forEach((m, i) => {
      const box = outClosure.get(i); if (!box) return;
      box.replaceChildren(
        note(t('plan.counts', { fusion: m.counts.fusion, mechanical: m.counts.mechanical, express: m.counts.express }) + ' ' + Object.entries(m.counts.dark).map(([id, n]) => t('plan.dark', { cable: state.cables.find((c) => c.id === id)?.name || id, n })).join(' ')),
        m.rows.length ? picture(plan(i), t('plan.title')) : null);
      box.setAttribute('data-ecp-splices', String(m.rows.length));
    });
    ev.links.forEach((L, i) => {
      const box = outLink.get(i); if (!box) return;
      const r = L.result, one = { state: ev.state, links: [L] };
      box.replaceChildren(
        el('p', { className: 'ecp-big', 'data-ecp-val': 'loss' }, t('out.loss') + ': ' + f2(r.total) + ' dB' + (r.margin !== null ? ', ' + t('out.margin').toLowerCase() + ' ' + f2(r.margin) + ' dB' : '')),
        r.pass === null ? null : el('p', { className: 'ecp-note ' + (r.pass ? 'ecp-ok' : 'ecp-err'), 'data-ecp-verdict': r.pass ? 'pass' : 'fail' }, icon(r.pass ? 'check-circle' : 'x-circle'), ' ', t(r.pass ? 'verdict.ok' : 'verdict.bad')),
        r.overload && !r.overload.pass ? el('p', { className: 'ecp-note ecp-err', 'data-ecp-overload': 'fail' }, icon('exclamation-triangle'), ' ', t(r.mode === 'class' ? 'verdict.classmin.bad' : 'verdict.overload.bad', { limit: f2(r.overload.limit), att: f2(r.overload.attenuator), min: f2(r.classMin) })) : null,
        table(linkLines(one, host.t).map((x) => x.slice(1)), [t('rep.item'), t('rep.value'), t('rep.note')]));
    });
    const C = citeList(ev);
    outCites.replaceChildren(note(t('rep.sources.note')), C.length ? table(C.map((c) => ({ cells: [c.what, c.std + (c.clause ? ', ' + c.clause : ''), c.readIn, badge(t(c.checked ? 'rep.checked' : 'rep.unchecked'), c.checked ? 'ok' : 'warn')] })), [t('rep.what'), t('rep.std'), t('rep.readin'), t('rep.mark')]) : note(t('cites.none')));
    outCites.setAttribute('data-ecp-cites', String(C.length));
    save();
    return ev;
  }

  const onNum = (obj, key) => (v) => { obj[key] = v; refresh(); };
  const cableNote = el('p', { className: 'ecp-note', 'data-ecp-out': 'cables' });
  /** After a cable is added, renamed or removed: its count line, and every list that offers the cables (without redrawing the form being typed in). */
  function cableLists() {
    cableNote.textContent = state.cables.map((c) => (c.name || c.id) + ': ' + t('cables.count', { n: fiberCount(c) })).join(' · ');
    for (const sel of root.querySelectorAll('select')) {
      const k = sel.getAttribute('data-ecp') || sel.getAttribute('data-ecp-cell') || '';
      if (!/^(st\.\d+\.[ab]|ln\.\d+\.cable|splices\d+:\d+:[ab]c)$/.test(k)) continue;
      const v = sel.value;
      sel.replaceChildren(...cableOpts().map(([val, lab]) => el('option', { value: val }, lab)));
      sel.value = state.cables.some((c) => c.id === v) ? v : '';
    }
  }
  const xBtn = (label, fn, data) => el('button', { type: 'button', className: 'ecp-x', 'aria-label': label, 'data-ecp-remove': data, onclick: (e) => { e.preventDefault(); e.stopPropagation(); fn(); } }, icon('x'));
  const cardTitle = (text, fn, data) => el('span', { style: 'display:flex;gap:.4rem;align-items:center' }, xBtn(t('act.remove'), fn, data), text);
  const nextId = (list, p) => { let n = list.length + 1; while (list.some((x) => x.id === p + n)) n++; return p + n; };

  function closureCard(cl, i) {
    const h = { a: state.cables[0]?.id || '', b: state.cables[1]?.id || '', from: 1, toFrom: 1, count: '', perTray: 12, type: 'fusion' };
    const out = el('div'); outClosure.set(i, out);
    const types = [['fusion', t('type.fusion')], ['mechanical', t('type.mechanical')], ['express', t('type.express')]];
    return fold('cl' + i, cardTitle(cl.name || cl.id, () => { state.closures.splice(i, 1); draw(); }, 'cl:' + i), true,
      grid(field({ label: t('col.name'), type: 'text', value: cl.name, data: 'cl.' + i + '.name', wide: true, onchange: (v) => { cl.name = v; refresh(); } })),
      fold('cl' + i + 'h', t('plan.straight'), !cl.splices.length, note(t('plan.straight.note')),
        grid(field({ label: t('f.cableA'), type: 'select', value: h.a, data: 'st.' + i + '.a', options: cableOpts(), onchange: (v) => { h.a = v; } }), field({ label: t('f.from'), value: h.from, data: 'st.' + i + '.from', onchange: (v) => { h.from = v; }, min: 1 }),
          field({ label: t('f.cableB'), type: 'select', value: h.b, data: 'st.' + i + '.b', options: cableOpts(), onchange: (v) => { h.b = v; } }), field({ label: t('f.from'), value: h.toFrom, data: 'st.' + i + '.toFrom', onchange: (v) => { h.toFrom = v; }, min: 1 }),
          field({ label: t('f.count'), value: h.count, data: 'st.' + i + '.count', tip: t('tip.count'), onchange: (v) => { h.count = v; }, min: 1 }), field({ label: t('f.pertray'), value: h.perTray, data: 'st.' + i + '.perTray', onchange: (v) => { h.perTray = v; }, min: 1 }),
          field({ label: t('col.type'), type: 'select', value: h.type, data: 'st.' + i + '.type', options: types, onchange: (v) => { h.type = v; } })),
        el('div', { className: 'ecp-row' }, button(t('act.straight'), () => {
          const a = state.cables.find((c) => c.id === h.a), b = state.cables.find((c) => c.id === h.b);
          if (!a || !b || a === b) { say(t('err.twocables'), true); return; }
          const tray = cl.splices.reduce((m, s) => Math.max(m, Number(s.tray) || 0), 0) + 1;
          const made = straight(a, b, { from: h.from || 1, toFrom: h.toFrom || 1, count: h.count, perTray: h.perTray || 12, type: h.type, tray });
          cl.splices.push(...made); draw(); say(t('done.straight', { n: made.length }));
        }, { icon: 'arrow-left-right', data: 'straight:' + i }))),
      spliceRows(cl, i),
      out,
      host.drawPlan ? el('div', { className: 'ecp-row' }, button(t('act.draw'), async () => { try { say(await host.drawPlan(plan(i), cl.name || cl.id)); } catch (err) { say(String((err && err.message) || err), true); } }, { icon: 'pencil', data: 'draw:' + i })) : null);
  }
  // a splice has two ends: the list edits a flat row and writes it back
  const flat = (s) => ({ ac: s.a.cable, af: s.a.fiber, bc: s.b.cable, bf: s.b.fiber, type: s.type, tray: s.tray });
  function spliceRows(cl, i) {
    const rows = cl.splices.map(flat);
    const back = () => { cl.splices = rows.map((r) => ({ a: { cable: r.ac, fiber: r.af }, b: { cable: r.bc, fiber: r.bf }, type: r.type, tray: r.tray === '' ? 1 : r.tray })); state.closures[i] = cl; refresh(); };
    return rowsTable({ data: 'splices' + i, rows, onchange: back, add: t('act.addsplice'), removeLabel: t('act.remove'), max: 5000, blank: () => ({ ac: state.cables[0]?.id || '', af: '', bc: state.cables[1]?.id || '', bf: '', type: 'fusion', tray: rows.length ? rows[rows.length - 1].tray : 1 }),
      cols: [{ key: 'tray', label: t('col.tray'), width: '3.2rem' }, { key: 'ac', label: t('f.cableA'), type: 'select', options: cableOpts() }, { key: 'af', label: t('col.no'), width: '3.6rem' }, { key: 'bc', label: t('f.cableB'), type: 'select', options: cableOpts() }, { key: 'bf', label: t('col.no'), width: '3.6rem' },
        { key: 'type', label: t('col.type'), type: 'select', options: [['fusion', t('type.fusion')], ['mechanical', t('type.mechanical')], ['express', t('type.express')]] }] });
  }
  function linkCard(l, i) {
    const out = el('div'); outLink.set(i, out);
    const byClass = !!l.cls;
    const tx = ['txMin', 'txMax', 'rxSens', 'rxMax'].map((k) => field({ label: t('f.' + k), unit: 'dBm', value: l[k], data: 'ln.' + i + '.' + k, tip: t('tip.' + k), onchange: onNum(l, k) }));
    const pen = field({ label: t('f.penalty'), unit: 'dB', value: l.penalty, data: 'ln.' + i + '.penalty', tip: t('tip.penalty'), onchange: onNum(l, 'penalty'), min: 0 });
    const minO = field({ label: t('f.minOther'), unit: 'dB', value: l.minOther, data: 'ln.' + i + '.minOther', tip: t('tip.minOther'), onchange: onNum(l, 'minOther'), min: 0 });
    for (const n of [...tx, pen, minO]) n.hidden = byClass;
    return fold('ln' + i, cardTitle(l.name || t('link') + ' ' + (i + 1), () => { state.links.splice(i, 1); draw(); }, 'ln:' + i), true,
      grid(field({ label: t('col.name'), type: 'text', value: l.name, data: 'ln.' + i + '.name', wide: true, onchange: (v) => { l.name = v; refresh(); } }),
        field({ label: t('f.startcable'), type: 'select', value: l.cable, data: 'ln.' + i + '.cable', options: cableOpts(), tip: t('tip.start'), onchange: (v) => { l.cable = v; refresh(); } }), field({ label: t('f.startfiber'), value: l.fiber, data: 'ln.' + i + '.fiber', onchange: onNum(l, 'fiber'), min: 1 }),
        field({ label: t('f.length'), unit: 'km', value: l.lengthKm, data: 'ln.' + i + '.lengthKm', tip: t('tip.length'), onchange: onNum(l, 'lengthKm'), min: 0 }),
        field({ label: t('f.preset'), type: 'select', value: l.preset, data: 'ln.' + i + '.preset', options: [['', t('preset.own')], ...Object.keys(PRESETS).map((k) => [k, t('preset.' + k)])], tip: t('tip.preset'),
          onchange: (v) => { l.preset = v; const p = PRESETS[v]; if (p) { l.att = p.att; l.spliceLoss = p.splice; l.connectorLoss = p.connector; } draw(); } }),
        field({ label: t('f.att'), unit: 'dB/km', value: l.att, data: 'ln.' + i + '.att', onchange: onNum(l, 'att'), min: 0 }),
        field({ label: t('f.splices'), value: l.splices, data: 'ln.' + i + '.splices', tip: t('tip.splices'), onchange: onNum(l, 'splices'), min: 0 }), field({ label: t('f.spliceLoss'), unit: 'dB', value: l.spliceLoss, data: 'ln.' + i + '.spliceLoss', onchange: onNum(l, 'spliceLoss'), min: 0 }),
        field({ label: t('f.connectors'), value: l.connectors, data: 'ln.' + i + '.connectors', tip: t('tip.connectors'), onchange: onNum(l, 'connectors'), min: 0 }), field({ label: t('f.connectorLoss'), unit: 'dB', value: l.connectorLoss, data: 'ln.' + i + '.connectorLoss', onchange: onNum(l, 'connectorLoss'), min: 0 }),
        field({ label: t('f.other'), unit: 'dB', value: l.other, data: 'ln.' + i + '.other', tip: t('tip.other'), onchange: onNum(l, 'other'), min: 0 }), field({ label: t('f.margin'), unit: 'dB', value: l.margin, data: 'ln.' + i + '.margin', tip: t('tip.margin'), onchange: onNum(l, 'margin'), min: 0 })),
      el('h4', {}, t('sec.splitters')),
      rowsTable({ data: 'splitters' + i, rows: l.splitters, onchange: refresh, add: t('act.addsplitter'), removeLabel: t('act.remove'), max: 8, blank: () => ({ ways: 8, loss: '' }), cols: [{ key: 'ways', label: t('col.ways'), tip: t('tip.ways') }, { key: 'loss', label: t('col.ownloss'), tip: t('tip.ownloss') }] }),
      grid(field({ label: t('f.against'), type: 'select', value: l.cls, data: 'ln.' + i + '.cls', wide: true, options: [['', t('against.transceiver')], ...Object.keys(CLASSES).map((k) => [k, t('cls.' + k) + ' (' + CLASSES[k][0] + ' – ' + CLASSES[k][1] + ' dB)'])], onchange: (v) => { l.cls = v; draw(); } }), ...tx, pen, minO),
      el('h4', {}, t('sec.result')), out);
  }

  const base = () => String(state.name || 'fiber').replace(/[^\w.-]+/g, '-').slice(0, 60) || 'fiber';
  function draw() {
    untips(root);
    const was = new Set([...root.querySelectorAll('details[open]')].map((x) => x.getAttribute('data-ecp-sec')));
    const first = !root.querySelector('details');
    const isOpen = (id, d) => (first ? d : was.has(id));
    outClosure.clear(); outLink.clear();
    root.replaceChildren(el('div', { className: 'ecp', 'data-fiber': '' },
      note(t('notice'), 'warn'),
      ...(host.notes || []).map((n) => note(n)),
      grid(field({ label: t('f.name'), type: 'text', value: state.name, data: 'name', wide: true, onchange: (v) => { state.name = v; save(); } })),
      fold('cables', t('sec.cables'), isOpen('cables', true), note(t('cables.intro')),
        rowsTable({ data: 'cables', rows: state.cables, onchange: () => { refresh(); cableLists(); }, add: t('act.addcable'), removeLabel: t('act.remove'), blank: () => ({ id: nextId(state.cables, 'C'), name: '', tubes: 1, perTube: 12, scheme: 'tia598', lengthM: '' }),
          cols: [{ key: 'name', label: t('col.name'), type: 'text' }, { key: 'tubes', label: t('col.tubes'), width: '4rem' }, { key: 'perTube', label: t('col.pertube'), width: '4.5rem' }, { key: 'scheme', label: t('col.scheme'), type: 'select', options: [['tia598', t('scheme.tia598')], ['din', t('scheme.din')]], tip: t('tip.scheme') }, { key: 'lengthM', label: t('col.lengthm'), width: '5rem' }] }),
        cableNote),
      fold('closures', t('sec.closures'), isOpen('closures', true), note(t('closures.intro')), ...state.closures.map(closureCard),
        el('div', { className: 'ecp-row' }, button(t('act.addclosure'), () => { state.closures.push({ id: nextId(state.closures, 'J'), name: '', splices: [] }); draw(); }, { icon: 'plus', data: 'addclosure' })), outProblems),
      fold('links', t('sec.links'), isOpen('links', true), note(t('links.intro')), ...state.links.map(linkCard),
        el('div', { className: 'ecp-row' }, button(t('act.addlink'), () => { state.links.push(clean({ links: [{}] }).links[0]); draw(); }, { icon: 'plus', data: 'addlink' }))),
      inv.fold(isOpen('inv', false)),
      fold('cites', t('rep.sources'), isOpen('cites', false), outCites),
      el('div', { className: 'ecp-row' },
        button(t('act.example'), () => { state = exampleState(); draw(); say(t('done.example')); }, { icon: 'lightbulb', data: 'example' }),
        button(t('act.md'), () => { host.download(base() + ' fiber report.md', reportMd(state, host.t), 'text/markdown'); say(t('done.md')); }, { icon: 'file-earmark-text', data: 'md' }),   // i18n-ignore: default file name
        button(t('act.csv'), () => { host.download(base() + ' fiber report.csv', '﻿' + reportCsv(state, host.t), 'text/csv'); say(t('done.csv')); }, { icon: 'table', data: 'csv' }),   // i18n-ignore: default file name
        button(t('act.save'), () => { host.download(base() + '.fiber.json', toText(state), 'application/json'); say(t('done.save')); }, { icon: 'download', data: 'save' }),
        button(t('act.open'), () => openFile('.json,application/json', (text) => { const r = read(text); if (!r.ok) { say(t('err.file.' + r.error), true); return; } state = r.state; draw(); say(t('done.open')); }), { icon: 'folder2-open', data: 'open' }),
        button(t('act.clear'), () => { state = clean({}); draw(); say(t('done.clear')); }, { icon: 'eraser', data: 'clear' })),
      status));
    refresh(); cableLists();
    tips(root);
  }
  inv.setRedraw(draw);
  draw();
  return {
    state: () => clean(state), evaluated: () => ev, inventory: inv,
    set(next) { state = clean(next); draw(); return ev; },
    example() { state = exampleState(); draw(); return ev; },
    unmount() { untips(root); root.replaceChildren(); },
  };
}
