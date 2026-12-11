/* SPDX-License-Identifier: Apache-2.0 */
/**
 * tab-cabinet.js — the Cabinet tab (0.13 LVS.3): pick a cabinet or rack of the model (or the one selected in the app), see its panel layout drawn by the Control panel
 * layout engine (lib/cabinet3d) with every incoming cable landed on a terminal, follow a terminal to the controller point or the switch port it feeds, and go back to
 * the device in the model. Changes to landings and wires go into the IFC through ctx.apply (one undo step each).
 */
import { registerTab } from './tabs.js';
import { node, addPorts, connectInside, disconnect, wirablePorts, portRef, devicesIn } from './model.js';
import { terminalView, incoming, cabinetIssues, controllers, ioList, landCable, cabinetForGuid } from './cabinet.js';
import { panelLayout, terminalCsv } from './cabinet-layout.js';
import { entsToSvg, entsToDxf } from './cabinet-draw.js';
import { toCsv } from '../cabinet3d/terminals.js';
import { el, section, field, select, button, table, num, sevClass, tip } from './ui.js';
import { svgNode, selectInModel, selectedGuid, modelButton, openTab } from './cabinet-ui.js';

const CSS = `
.sc-terms{display:flex;flex-wrap:wrap;gap:3px;margin:.3rem 0}
.sc-term{min-width:2.3rem;padding:.1rem .25rem;border:1px solid #64748b;border-radius:3px;font-size:.8em;line-height:1.3;background:#e2e8f0;color:#0f172a;cursor:pointer}
.sc-term[data-state=complete]{background:#86efac}.sc-term[data-state=landed]{background:#fde68a}.sc-term[data-state=wire]{background:#93c5fd}
.sc-term[aria-pressed=true]{outline:2px solid #1d4ed8;outline-offset:1px;font-weight:700}
.sc-legend{display:flex;flex-wrap:wrap;gap:.2rem .8rem;font-size:.8em;margin:.2rem 0}
.sc-legend i{display:inline-block;width:.8em;height:.8em;border:1px solid #64748b;vertical-align:-.1em;margin-right:.25em}
.sc-hl td{background:rgba(250,204,21,.28)}
.sc-drawing{border:1px solid rgba(128,128,128,.4);border-radius:3px;background:#fff}
.sc-drawing [data-sc-dev],.sc-drawing [data-sc-term]{cursor:pointer}
.sc-drawing [data-sc-dev]:hover{stroke:#1d4ed8}
`;
const STATE_FILL = { complete: '#86efac', landed: '#fde68a', wire: '#93c5fd', free: '#e2e8f0' };
const kindName = (t, k) => t('syscabling.kind.' + k);

/** Tell the page which strip checks the layout engine raised, in words. */
const stripText = (t, i) => t('syscabling.cab.strip.' + (['mm2', 'toomany', 'dupnum', 'nolabel', 'wire.count'].includes(i.code) ? i.code : 'other'), { ...i.vars, code: i.code });

registerTab({
  id: 'cabinet', order: 40, title: 'syscabling.tab.cabinet',
  render(body, ctx) {
    const { t, model } = ctx;
    if (!document.getElementById('sc-cab-css')) document.head.append(el('style', { id: 'sc-cab-css' }, CSS));
    if (!ctx.loaded) { body.append(el('p', { className: 'sc-warn' }, t('syscabling.nomodel'))); return; }
    if (!model.cabinets.length) { body.append(el('p', { className: 'sc-note', 'data-sc': 'cab-none' }, t('syscabling.cab.none'))); return; }
    const F = ctx.form;
    if (!model.cabinets.some((c) => c.id === F['cab-pick'])) F['cab-pick'] = model.cabinets[0].id;
    const cid = F['cab-pick'], cab = node(model, cid);
    const isRack = cab.kind === 'rack';

    // ---- pick a cabinet: from the list or the element selected in the app
    {
      const pick = ctx.bind(select(model.cabinets.map((c) => [c.id, c.name + (c.kind === 'rack' ? ' (' + t('syscabling.cab.rack') + ')' : '')]), cid, { 'data-sc': 'cab-pick' }), 'cab-pick', cid);
      pick.addEventListener('change', () => { F['cab-term'] = ''; F['cab-ctl'] = ''; F['cab-ctl-focus'] = ''; ctx.draw(); });
      body.append(el('div', { className: 'sc-grid' }, field(t('syscabling.f.cabinet'), pick, 'sc-wide')),
        el('div', { className: 'sc-row' },
          button(t('syscabling.cab.fromsel'), 'cursor', () => {
            const g = selectedGuid(ctx), hit = cabinetForGuid(model, g);
            if (!g) { ctx.say(t('syscabling.cab.noselection'), 'sc-warn'); return; }
            if (!hit) { ctx.say(t('syscabling.cab.nocabinet'), 'sc-warn'); return; }
            F['cab-pick'] = hit.cabinet.id; F['cab-term'] = ''; F['cab-ctl'] = ''; F['cab-focus'] = hit.via === 'device' ? hit.node.id : '';
            ctx.draw(); ctx.say(t('syscabling.cab.picked', { name: hit.cabinet.name }), 'sc-ok');
          }, { 'data-sc-act': 'cab-from-selection', ...tip(t('syscabling.cab.fromsel.tip')) }),
          modelButton(ctx, cab.name, cab.guid, { 'data-sc-act': 'cab-select-model' })));
    }

    const view = terminalView(model, cid), inc = incoming(model, cid), issues = cabinetIssues(model, cid), ctls = controllers(model, cid);
    const count = (s) => view.filter((r) => r.state === s).length;
    const landed = view.filter((r) => r.landing).length, wired = view.filter((r) => r.wire).length;
    const points = ctls.flatMap((c) => ioList(model, c.id)), pointsWired = points.filter((p) => p.wired).length;
    body.append(el('p', { className: 'sc-note', 'data-sc': 'cab-summary', 'data-terminals': view.length, 'data-landed': landed, 'data-wired': wired, 'data-complete': count('complete'), 'data-incoming': inc.length, 'data-points': points.length, 'data-points-wired': pointsWired },
      t('syscabling.cab.summary', { n: view.length, landed, wired, spare: count('free'), cables: inc.length, points: points.length, pw: pointsWired })));

    // ---- the panel layout
    if (isRack) {
      body.append(el('div', { className: 'sc-row' }, el('span', { className: 'sc-note' }, t('syscabling.cab.israck')), button(t('syscabling.cab.openrack'), 'hdd-rack', () => { F['rk-pick'] = cid; openTab(body, 'rack'); }, { 'data-sc-act': 'cab-open-rack' })));
    } else {
      const lay = panelLayout(model, cid);
      const cellOf = new Map(view.map((r) => [r.ref, r]));
      /** The drawing: the engine's entities plus one real rectangle per terminal (colored by what is connected) and a click box per device. */
      const drawing = (selected) => {
        const out = [...lay.ents];
        for (const c of lay.cells) { const r = cellOf.get(c.ref); out.push({ type: 'rect', layer: 'TERMINAL', x0: c.x0, y0: c.y0, x1: c.x1, y1: c.y1, fill: c.ref === selected ? '#2563eb' : STATE_FILL[r ? r.state : 'free'], attrs: { 'data-sc-term': c.ref, 'data-state': r ? r.state : 'free' } }); }
        for (const b of lay.boxes) if (b.device && b.device !== '-X1') out.push({ type: 'rect', layer: 'TERMINAL', x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1, fill: 'rgba(0,0,0,0)', svgOnly: true, attrs: { 'data-sc-dev': b.device } });
        return out;
      };
      const plain = (list) => list.filter((e) => !e.svgOnly).map((e) => (e.attrs ? { ...e, attrs: undefined } : e));
      const svg = svgNode(entsToSvg(drawing(F['cab-term']), { title: t('syscabling.cab.drawing.title', { name: cab.name }) }), { 'data-sc': 'panel-svg', class: 'sc-drawing' });
      for (const n of svg.querySelectorAll('[data-sc-term]')) n.addEventListener('click', () => { F['cab-term'] = n.getAttribute('data-sc-term'); ctx.draw(); });
      for (const n of svg.querySelectorAll('[data-sc-dev]')) n.addEventListener('click', () => { const d = model.devices.find((x) => x.id === n.getAttribute('data-sc-dev')); if (d) ctx.say(selectInModel(ctx, d.guid) ? t('syscabling.cab.selected', { name: d.name }) : t('syscabling.cab.noselect'), 'sc-ok'); });
      const probs = [
        ...lay.unplaced.map((u) => ({ severity: 'warn', text: t('syscabling.cab.unplaced', { name: u.name }) })),
        ...lay.issues.map((i) => ({ severity: 'warn', text: t('syscabling.cab.issue.' + i.code, i.vars) })),
        ...lay.stripIssues.map((i) => ({ severity: 'info', text: stripText(t, i) })),
      ];
      const save = (ext, make, type) => () => ctx.host.download((cab.name || cab.id).replace(/[^\w.-]+/g, '-') + '-layout' + ext, make(), type);
      body.append(section(t('syscabling.cab.sec.layout'), el('div', {},
        el('p', { className: 'sc-note' }, t('syscabling.cab.layout.note', { w: num(lay.size.w, 0), h: num(lay.size.h, 0), d: num(lay.size.d, 0), n: lay.cabinet.items.length })),
        svg,
        el('div', { className: 'sc-legend', 'data-sc': 'cab-legend' }, ...['complete', 'landed', 'wire', 'free'].map((s) => el('span', {}, el('i', { style: 'background:' + STATE_FILL[s] }), t('syscabling.cab.state.' + s)))),
        probs.length ? el('ul', { className: 'sc-note', 'data-sc': 'cab-layout-issues' }, ...probs.map((p) => el('li', { className: sevClass(p.severity) }, p.text))) : el('p', { className: 'sc-ok sc-note', 'data-sc': 'cab-layout-ok' }, t('syscabling.cab.layout.ok')),
        el('div', { className: 'sc-row' },
          button(t('syscabling.cab.save.svg'), 'filetype-svg', save('.svg', () => entsToSvg(plain(drawing(null)), { title: cab.name }), 'image/svg+xml'), { 'data-sc-act': 'cab-save-svg' }),
          button(t('syscabling.cab.save.dxf'), 'file-earmark-ruled', save('.dxf', () => entsToDxf(drawing(null)), 'application/dxf'), { 'data-sc-act': 'cab-save-dxf' }),
          button(t('syscabling.cab.save.csv'), 'filetype-csv', () => ctx.host.download((cab.name || cab.id).replace(/[^\w.-]+/g, '-') + '-terminals.csv', terminalCsv(model, cid, ['terminal', 'cable', 'from', 'port', 'wired', 'point', 'address', 'length', 'size'].map((k) => t('syscabling.cab.col.' + k))), 'text/csv'), { 'data-sc-act': 'cab-save-csv' }))), true));
    }

    // ---- the terminals, and the one picked
    {
      const sel = view.find((r) => r.ref === F['cab-term']) || null;
      const cells = view.map((r) => el('button', { type: 'button', className: 'sc-term', 'data-sc-term': r.ref, 'data-state': r.state, 'aria-pressed': r.ref === F['cab-term'] ? 'true' : 'false',
        ...tip(r.name + ': ' + t('syscabling.cab.state.' + r.state) + (r.landing ? ', ' + r.landing.name : '')), onclick: () => { F['cab-term'] = r.ref; ctx.draw(); } }, r.name));
      const parts = [el('div', { className: 'sc-terms', 'data-sc': 'cab-terminals' }, ...cells)];
      const nIn = ctx.bind(el('input', { type: 'number', min: 1, max: 200, step: 1, 'data-sc': 'cab-add-count' }), 'cab-add-count', 8);
      parts.push(el('div', { className: 'sc-row' }, el('span', { className: 'sc-note' }, t('syscabling.cab.addterm')), el('span', { style: 'width:5rem' }, nIn),
        button(t('syscabling.add'), 'plus-circle', () => ctx.apply(t('syscabling.cab.addterm.label'), (m) => { const made = addPorts(m, cid, { count: Number(nIn.value) || 1, kind: 'terminal' }); return t('syscabling.cab.addterm.done', { n: made.length }); }), { 'data-sc-act': 'cab-add-terminals' })));
      if (sel) parts.push(detail(ctx, cab, sel, view, body));
      else parts.push(el('p', { className: 'sc-note', 'data-sc': 'cab-pickterm' }, t('syscabling.cab.pickterm')));
      body.append(section(t('syscabling.cab.sec.terminals', { n: view.length }), el('div', {}, ...parts), true));
    }

    // ---- controller points (the I/O list)
    if (ctls.length) {
      if (!ctls.some((c) => c.id === F['cab-ctl'])) F['cab-ctl'] = ctls[0].id;
      const pick = ctx.bind(select(ctls.map((c) => [c.id, c.name]), F['cab-ctl'], { 'data-sc': 'cab-ctl' }), 'cab-ctl', F['cab-ctl']);
      pick.addEventListener('change', () => { F['cab-ctl-focus'] = ''; ctx.draw(); });
      const io = ioList(model, F['cab-ctl']);
      const focus = F['cab-ctl-focus'];
      const rows = io.map((r) => {
        const row = [el('strong', {}, r.address), r.portName, r.terminal ? el('a', { href: '#', 'data-sc-goterm': r.terminal.ref, onclick: (ev) => { ev.preventDefault(); F['cab-term'] = r.terminal.ref; ctx.draw(); } }, r.terminal.name) : (r.wired ? '·' : '–'), r.field ? r.field.name + (r.cable ? ' (' + num(r.cable.lengthM, 1) + ' m)' : '') : '–'];
        row.attrs = { 'data-sc-row': r.port, ...(r.port === focus ? { class: 'sc-hl', 'data-sc-focus': '' } : {}) };
        return row;
      });
      const csv = () => toCsv({ columns: ['address', 'direction', 'point', 'terminal', 'field', 'cable', 'length'].map((k) => t('syscabling.cab.col.' + k)), rows: io.map((r) => [r.address, t('syscabling.cab.dir.' + r.direction), r.portName, r.terminal ? r.terminal.name : '', r.field ? r.field.name + ' ' + r.field.portName : '', r.cable ? r.cable.name : '', r.cable ? r.cable.lengthM : '']) });
      body.append(section(t('syscabling.cab.sec.points', { n: points.length }), el('div', {},
        el('p', { className: 'sc-note' }, t('syscabling.cab.points.note')),
        el('div', { className: 'sc-grid' }, field(t('syscabling.cab.controller'), pick, 'sc-wide')),
        table([t('syscabling.cab.col.address'), t('syscabling.f.port'), t('syscabling.f.terminal'), t('syscabling.cab.col.field')], rows, { 'data-sc': 'cab-io' }),
        el('div', { className: 'sc-row' }, button(t('syscabling.cab.save.io'), 'filetype-csv', () => ctx.host.download(((node(model, F['cab-ctl']) || {}).name || 'controller').replace(/[^\w.-]+/g, '-') + '-io.csv', csv(), 'text/csv'), { 'data-sc-act': 'cab-save-io' }))), !!focus));
    }

    // ---- the cables that end here
    {
      const freeTerms = view.filter((r) => !r.landing);
      const rows = inc.map((i) => {
        const w = model.cables.find((x) => x.id === i.cable), d = i.device ? node(model, i.device) : null;
        let act = '';
        if (!i.onTerminal && freeTerms.length) {
          const s = select(freeTerms.map((r) => [r.ref, r.name]), freeTerms[0].ref, { 'data-sc': 'land-to', 'data-sc-cable': i.cable });
          act = el('span', { className: 'sc-row' }, s, button(t('syscabling.cab.land'), 'box-arrow-in-down', () => ctx.apply(t('syscabling.cab.land.label'), (m) => { landCable(m, i.cable, s.value); return t('syscabling.cab.land.done', { cable: i.name }); }), { 'data-sc-act': 'cab-land', 'data-sc-cable': i.cable }));
        }
        const where = i.onTerminal ? (view.find((r) => r.ref === i.endRef) || { name: i.endRef }).name : (d ? d.name : i.device) + ' ' + (((d && d.ports.find((p) => p.id === i.endRef.split('#')[1])) || {}).name || '');
        const row = [w ? w.name : i.cable, i.onTerminal ? t('syscabling.cab.onterminal', { name: where }) : t('syscabling.cab.ondevice', { name: where }), num(i.lengthM, 1) + ' m', act];
        row.attrs = { 'data-sc-row': i.cable, 'data-on-terminal': i.onTerminal ? '1' : '0' };
        return row;
      });
      body.append(section(t('syscabling.cab.sec.incoming', { n: inc.length }), inc.length ? el('div', {}, el('p', { className: 'sc-note' }, t('syscabling.cab.incoming.note')),
        table([t('syscabling.f.name'), t('syscabling.cab.landson'), t('syscabling.f.length'), ''], rows, { 'data-sc': 'cab-incoming' })) : el('p', { className: 'sc-note' }, t('syscabling.cab.incoming.none')), inc.some((i) => !i.onTerminal)));
    }

    // ---- findings
    {
      const shown = issues.slice(0, 40);
      body.append(section(t('syscabling.cab.sec.findings', { n: issues.length }), issues.length ? el('div', {}, el('ul', { className: 'sc-note', 'data-sc': 'cab-findings' }, ...shown.map((i) => el('li', { className: sevClass(i.severity), 'data-sc-code': i.code }, t('syscabling.cab.find.' + i.code, i.vars)))), issues.length > shown.length ? el('p', { className: 'sc-note' }, t('syscabling.cab.find.more', { n: issues.length - shown.length })) : null) : el('p', { className: 'sc-ok sc-note' }, t('syscabling.cab.find.none'))));
    }
  },
});

/** One terminal: its cable, the field device, what the wire inside feeds, and the changes you can make. */
function detail(ctx, cab, r, view, body) {
  const { t, model } = ctx, F = ctx.form;
  const root = el('div', { 'data-sc': 'cab-detail', 'data-sc-term-open': r.ref, 'data-state': r.state });
  root.append(el('h4', {}, t('syscabling.cab.term', { name: r.name, state: t('syscabling.cab.state.' + r.state) })));
  // the cable side
  if (r.landing) {
    const L = r.landing;
    root.append(el('p', { 'data-sc': 'term-cable' }, t('syscabling.cab.d.cable', { name: L.name, len: num(L.lengthM, 1), size: L.sizeMm2 ? num(L.sizeMm2, 2) : '–', cores: L.cores || '–' })));
    if (L.field) root.append(el('div', { className: 'sc-row', 'data-sc': 'term-field' }, el('span', {}, t('syscabling.cab.d.field', { name: L.field.name, port: L.field.portName })), modelButton(ctx, L.field.name, L.field.guid, { 'data-sc-act': 'term-select-field' })));
  } else root.append(el('p', { className: 'sc-note' }, t('syscabling.cab.d.nocable')));
  // the wire side
  if (r.wire) {
    const T = r.wire.target;
    if (T) {
      const kindWord = t('syscabling.cab.target.' + T.kind);
      root.append(el('div', { className: 'sc-row', 'data-sc': 'term-target', 'data-kind': T.kind, 'data-node': T.node, 'data-port': T.port }, el('span', {}, t('syscabling.cab.d.wire', { kind: kindWord, name: T.name, port: T.portName, extra: T.address ? ' (' + T.address + ')' : T.kind === 'switch' && T.poePse ? ', ' + t('syscabling.cab.d.poetype', { n: T.poePse }) : '' })),
        modelButton(ctx, T.name, T.guid, { 'data-sc-act': 'term-select-target' }),
        T.kind === 'controller' ? button(t('syscabling.cab.goto.point'), 'cpu', () => { F['cab-ctl'] = T.node; F['cab-ctl-focus'] = T.ref; ctx.draw(); }, { 'data-sc-act': 'term-goto-point' }) : null,
        T.kind === 'switch' || T.kind === 'jack' ? button(t('syscabling.cab.goto.port'), 'ethernet', () => { F['rk-focus'] = T.ref; F['rk-switch'] = T.node; const c = node(model, T.node); if (c && c.parent) F['rk-pick'] = c.parent; openTab(body, 'rack'); }, { 'data-sc-act': 'term-goto-port' }) : null));
    } else root.append(el('p', { className: 'sc-note', 'data-sc': 'term-target' }, t('syscabling.cab.d.wire.open', { to: r.wire.to })));
    root.append(el('div', { className: 'sc-row' }, button(t('syscabling.cab.unwire'), 'scissors', () => ctx.apply(t('syscabling.cab.unwire.label'), (m) => { disconnect(m, r.wire.connection); return t('syscabling.disconnected'); }), { className: 'btn-line btn-danger btn-xs-cc sc-btn', 'data-sc-act': 'term-unwire' })));
  } else {
    const opts = devicesIn(model, cab.id).flatMap((d) => wirablePorts(model, d.id).map((p) => [portRef(d.id, p.id), d.name + ' ' + p.name + ' (' + kindName(t, p.kind) + ')']));
    if (opts.length) {
      const s = ctx.bind(select(opts, opts[0][0], { 'data-sc': 'term-wire-to' }), 'term-wire-to', opts[0][0]);
      if (!opts.some((o) => o[0] === s.value)) s.value = opts[0][0];
      root.append(el('div', { className: 'sc-grid' }, field(t('syscabling.cab.wireto'), s, 'sc-wide')), el('div', { className: 'sc-row' }, button(t('syscabling.cab.wire'), 'link-45deg', () => ctx.apply(t('syscabling.inside.label'), (m) => { connectInside(m, r.ref, s.value); return t('syscabling.inside.done'); }), { 'data-sc-act': 'term-wire' })));
    } else root.append(el('p', { className: 'sc-note' }, t('syscabling.cab.d.nodevices')));
  }
  // move the cable to another terminal
  if (r.landing) {
    const free = view.filter((x) => !x.landing && x.kind === r.kind && x.ref !== r.ref);
    if (free.length) {
      const s = select(free.map((x) => [x.ref, x.name]), free[0].ref, { 'data-sc': 'term-land-to' });
      root.append(el('div', { className: 'sc-grid' }, field(t('syscabling.cab.moveto'), s)), el('div', { className: 'sc-row' }, button(t('syscabling.cab.move'), 'arrow-left-right', () => ctx.apply(t('syscabling.cab.land.label'), (m) => { landCable(m, r.landing.cable, s.value); F['cab-term'] = s.value; return t('syscabling.cab.land.done', { cable: r.landing.name }); }), { 'data-sc-act': 'term-move' })), el('p', { className: 'sc-note' }, t('syscabling.cab.move.note')));
    }
  }
  return root;
}
