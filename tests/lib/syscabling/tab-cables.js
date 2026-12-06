/* SPDX-License-Identifier: Apache-2.0 */
/**
 * tab-cables.js — the Cables tab (0.13 LVS.2): carriers (conduit and tray) as points in the model, a cable routed from a device to a cabinet through them with
 * its length, the fill of what it runs in and its voltage drop, and wires inside a cabinet from a terminal to a device's port.
 */
import { registerTab } from './tabs.js';
import { addCarrier, removeNode, connectInside, disconnect, node, freePorts, wirablePorts, portRef, parseRef, cable, devicesIn } from './model.js';
import { routeCable, pathLengthMm } from './routing.js';
import { CABLE_TYPES, CARRIER_TYPES } from './catalog.js';
import { el, section, field, select, button, removeX, table, num, sevClass } from './ui.js';

const parsePoints = (text) => String(text || '').split(/\r?\n/).map((l) => l.replace(/#.*$/, '').trim()).filter(Boolean).map((l) => l.split(/[,;\s]+/).map(Number));

registerTab({
  id: 'cables', order: 20, title: 'syscabling.tab.cables',
  render(body, ctx) {
    const { t, model, checks } = ctx;
    if (!ctx.loaded) { body.append(el('p', { className: 'sc-warn' }, t('syscabling.nomodel'))); return; }
    const levels = ctx.levels();

    // ---- carriers
    {
      const typ = ctx.bind(select(CARRIER_TYPES.map((c) => [c.id, t(c.nameKey)]), CARRIER_TYPES[0].id, { 'data-sc': 'car-type' }), 'car-type', CARRIER_TYPES[0].id);
      const lv = ctx.bind(select(levels.map((l) => [l.guid, l.name || l.guid]), levels[0] && levels[0].guid, { 'data-sc': 'car-level' }), 'car-level', levels[0] ? levels[0].guid : '');
      const name = ctx.bind(el('input', { type: 'text', 'data-sc': 'car-name', placeholder: t('syscabling.f.name.auto') }), 'car-name', '');
      const pts = ctx.bind(el('textarea', { rows: 4, 'data-sc': 'car-points', placeholder: '1000, 1000, 2800\n9000, 1000, 2800' }), 'car-points', '');
      const rows = model.carriers.map((c) => {
        const f = checks.fill.carriers[c.id];
        const r = [c.name, t('syscabling.carrier.kind.' + c.kind), num(pathLengthMm(c.path) / 1000, 1) + ' m', String(f ? f.n : 0),
          f && f.n ? el('span', { className: f.ok ? 'sc-ok' : 'sc-err' }, f.fillPct === null ? t('syscabling.fill.nosize') : num(f.fillPct, 1) + ' % / ' + num(f.limitPct, 0) + ' %') : '–',
          removeX(t('syscabling.remove'), () => ctx.apply(t('syscabling.remove.label'), (m) => { removeNode(m, c.id); return t('syscabling.removed', { name: c.name }); }))];
        r.attrs = { 'data-sc-row': c.id };
        return r;
      });
      body.append(section(t('syscabling.sec.carriers', { n: model.carriers.length }), el('div', {},
        el('div', { className: 'sc-grid' }, field(t('syscabling.f.type'), typ), field(t('syscabling.f.level'), lv), field(t('syscabling.f.name'), name, 'sc-wide'), field(t('syscabling.f.points'), pts, 'sc-wide')),
        el('p', { className: 'sc-note' }, t('syscabling.carrier.note')),
        el('div', { className: 'sc-row' }, button(t('syscabling.carrier.add'), 'plus-circle', () => ctx.apply(t('syscabling.carrier.label'), (m) => {
          const ty = CARRIER_TYPES.find((x) => x.id === typ.value), path = parsePoints(pts.value);
          if (path.length < 2 || path.some((p) => p.length < 3 || p.some((v) => !Number.isFinite(v)))) throw new Error(t('syscabling.carrier.badpoints'));
          const l = levels.find((q) => q.guid === lv.value);
          const c = addCarrier(m, { typeId: ty.id, kind: ty.kind, innerMm: ty.innerMm, widthMm: ty.widthMm, depthMm: ty.depthMm, name: name.value.trim() || (t(ty.nameKey) + ' ' + (m.carriers.length + 1)), path, storey: l ? l.guid : '' });
          ctx.form['car-points'] = ''; ctx.form['car-name'] = '';
          return t('syscabling.carrier.added', { name: c.name });
        }), { 'data-sc-act': 'add-carrier' })),
        rows.length ? table([t('syscabling.f.name'), t('syscabling.f.what'), t('syscabling.f.length'), t('syscabling.f.cables'), t('syscabling.f.fill'), ''], rows, { 'data-sc': 'carrier-list' }) : null), true));
    }

    // ---- route a cable
    {
      const holders = [...model.cabinets, ...model.devices];
      const fromOpts = model.devices.map((d) => [d.id, d.name]);
      const toOpts = holders.map((n) => [n.id, n.name + (n.parent ? ' (' + (node(model, n.parent) || {}).name + ')' : '')]);
      const typ = ctx.bind(select(CABLE_TYPES.map((c) => [c.id, t(c.nameKey)]), 'cat6', { 'data-sc': 'cab-cable-type' }), 'cab-cable-type', 'cat6');
      const from = ctx.bind(select(fromOpts.length ? fromOpts : [['', '–']], fromOpts[0] && fromOpts[0][0], { 'data-sc': 'route-from' }), 'route-from', fromOpts[0] ? fromOpts[0][0] : '');
      const to = ctx.bind(select(toOpts.length ? toOpts : [['', '–']], toOpts[0] && toOpts[0][0], { 'data-sc': 'route-to' }), 'route-to', toOpts[0] ? toOpts[0][0] : '');
      const extra = ctx.bind(el('input', { type: 'number', step: 'any', min: 0, 'data-sc': 'route-extra' }), 'route-extra', model.settings.extraM);
      const portOpts = (id, typeId) => { const ty = CABLE_TYPES.find((c) => c.id === typeId) || CABLE_TYPES[0]; return [['', t('syscabling.f.portauto')], ...freePorts(model, id, ty.family).map((p) => [p.id, p.name])]; };
      const fromPort = ctx.bind(select(portOpts(from.value, typ.value), '', { 'data-sc': 'route-from-port' }), 'route-from-port', '');
      const toPort = ctx.bind(select(portOpts(to.value, typ.value), '', { 'data-sc': 'route-to-port' }), 'route-to-port', '');
      for (const sel of [from, to, typ]) sel.addEventListener('change', () => { ctx.form['route-from-port'] = ''; ctx.form['route-to-port'] = ''; ctx.draw(); });
      const result = el('p', { className: 'sc-note', 'data-sc': 'route-result' });
      body.append(section(t('syscabling.sec.route'), el('div', {},
        el('div', { className: 'sc-grid' }, field(t('syscabling.f.from'), from), field(t('syscabling.f.fromport'), fromPort), field(t('syscabling.f.to'), to), field(t('syscabling.f.toportr'), toPort), field(t('syscabling.f.cabletype'), typ), field(t('syscabling.f.extra'), extra)),
        el('p', { className: 'sc-note' }, t('syscabling.route.note')),
        el('div', { className: 'sc-row' }, button(t('syscabling.route'), 'bezier2', () => ctx.apply(t('syscabling.route.label'), (m) => {
          const r = routeCable(m, { from: from.value + (fromPort.value ? '#' + fromPort.value : ''), to: to.value + (toPort.value ? '#' + toPort.value : ''), typeId: typ.value, extraM: extra.value === '' ? undefined : Number(extra.value) });
          if (!r.ok) throw new Error(t('syscabling.route.err.' + r.error, { why: r.why || '', d: r.distMm || 0 }));
          const w = r.cable;
          return t('syscabling.route.done', { name: w.name, len: num(w.lengthM, 1), n: w.carriers.length, ids: w.carriers.join(', ') || '–' });
        }), { 'data-sc-act': 'route-cable' })), result), true));
    }

    // ---- the cables
    {
      const rows = model.cables.map((w) => {
        const a = parseRef(w.a), b = parseRef(w.b), na = node(model, a.node), nb = node(model, b.node);
        const pr = checks.poeRuns.find((r) => r.cables.includes(w.id)), dr = checks.drops.find((r) => r.cables.includes(w.id));
        const info = pr ? el('span', { className: sevClass(pr.severity) }, t('syscabling.cable.poe', { v: num(pr.vPd, 1), d: num(pr.dropV, 2) })) : dr ? el('span', { className: sevClass(dr.severity) }, t('syscabling.cable.drop', { d: num(dr.dropV, 2), p: num(dr.dropPct, 1) })) : '–';
        const fillBad = w.carriers.some((id) => checks.fill.carriers[id] && !checks.fill.carriers[id].ok);
        const pn = (n, ref) => (n ? n.name + ' ' + ((n.ports.find((p) => p.id === ref.port) || {}).name || ref.port) : ref.node);
        const r = [w.name, pn(na, a) + ' ' + t('syscabling.to') + ' ' + pn(nb, b), num(w.lengthM, 1) + ' m', w.carriers.length ? el('span', { className: fillBad ? 'sc-err' : '' }, w.carriers.join(', ')) : '–', info,
          removeX(t('syscabling.remove'), () => ctx.apply(t('syscabling.remove.label'), (m) => { removeNode(m, w.id); return t('syscabling.removed', { name: w.name }); }))];
        r.attrs = { 'data-sc-row': w.id };
        return r;
      });
      body.append(section(t('syscabling.sec.cables', { n: rows.length }), rows.length ? table([t('syscabling.f.name'), t('syscabling.f.ends'), t('syscabling.f.length'), t('syscabling.f.carriers'), t('syscabling.f.result'), ''], rows, { 'data-sc': 'cable-list' }) : el('p', { className: 'sc-note' }, t('syscabling.cables.empty')), true));
    }

    // ---- wires inside a cabinet
    if (model.cabinets.length) {
      const cab = ctx.bind(select(model.cabinets.map((c) => [c.id, c.name]), model.cabinets[0].id, { 'data-sc': 'in-cabinet' }), 'in-cabinet', model.cabinets[0].id);
      const cid = cab.value && model.cabinets.some((c) => c.id === cab.value) ? cab.value : model.cabinets[0].id;
      const landed = (ref) => { const w = model.cables.find((q) => q.a === ref || q.b === ref); return w ? ' (' + w.name + ')' : ''; };
      const aPorts = wirablePorts(model, cid).map((p) => [portRef(cid, p.id), p.name + landed(portRef(cid, p.id))]);
      const bPorts = devicesIn(model, cid).flatMap((d) => wirablePorts(model, d.id).map((p) => [portRef(d.id, p.id), d.name + ' ' + p.name]));
      const A = ctx.bind(select(aPorts.length ? aPorts : [['', '–']], aPorts[0] && aPorts[0][0], { 'data-sc': 'in-a' }), 'in-a', aPorts[0] ? aPorts[0][0] : '');
      const B = ctx.bind(select(bPorts.length ? bPorts : [['', '–']], bPorts[0] && bPorts[0][0], { 'data-sc': 'in-b' }), 'in-b', bPorts[0] ? bPorts[0][0] : '');
      cab.addEventListener('change', () => ctx.draw());
      const internal = model.connections.filter((c) => c.kind === 'internal').map((c) => { const r = [c.a, c.b, removeX(t('syscabling.remove'), () => ctx.apply(t('syscabling.remove.label'), (m) => { disconnect(m, c.id); return t('syscabling.disconnected'); }))]; r.attrs = { 'data-sc-row': c.id }; return r; });
      body.append(section(t('syscabling.sec.inside'), el('div', {}, el('p', { className: 'sc-note' }, t('syscabling.inside.note')),
        el('div', { className: 'sc-grid sc-grid3' }, field(t('syscabling.f.cabinet'), cab), field(t('syscabling.f.terminal'), A), field(t('syscabling.f.toport'), B)),
        el('div', { className: 'sc-row' }, button(t('syscabling.inside.connect'), 'link-45deg', () => ctx.apply(t('syscabling.inside.label'), (m) => {
          if (!A.value || !B.value) throw new Error(t('syscabling.inside.none'));
          connectInside(m, A.value, B.value); return t('syscabling.inside.done');
        }), { 'data-sc-act': 'connect-inside' })),
        internal.length ? table([t('syscabling.f.from'), t('syscabling.f.to'), ''], internal, { 'data-sc': 'inside-list' }) : null)));
    }
  },
});
export { cable };
