/* SPDX-License-Identifier: Apache-2.0 */
/**
 * tab-devices.js — the Devices tab (0.13 LVS.1): place a device from the type list (it comes with its ports), place cabinets and racks, add terminals and
 * jacks, make your own types, and list what the model holds.
 */
import { registerTab } from './tabs.js';
import { addDevice, addCabinet, addPorts, removeNode, setFields, portCounts, node } from './model.js';
import { CABINET_TYPES, PORT_KINDS, IFC_CLASSES, SYSTEM_KEYS, parsePortLines } from './catalog.js';
import { el, section, field, select, button, removeX, table, num } from './ui.js';

const typeName = (t, ty) => ty.name || t(ty.nameKey);

registerTab({
  id: 'devices', order: 10, title: 'syscabling.tab.devices',
  render(body, ctx) {
    const { t, model } = ctx;
    const levels = ctx.levels();
    const levelSel = (key) => ctx.bind(select(levels.map((l) => [l.guid, l.name || l.guid]), levels[0] && levels[0].guid, { 'data-sc': key }), key, levels[0] ? levels[0].guid : '');
    const numIn = (key, def, attrs = {}) => ctx.bind(el('input', { type: 'number', step: 'any', 'data-sc': key, ...attrs }), key, def);
    const where = (kind) => {
      const lv = levelSel(kind + '-level'), x = numIn(kind + '-x', 0), y = numIn(kind + '-y', 0), h = numIn(kind + '-h', kind === 'cab' ? 0 : 2500);
      const read = () => { const l = levels.find((q) => q.guid === lv.value) || levels[0]; return { storey: l ? l.guid : '', at: [Number(x.value) || 0, Number(y.value) || 0, (l ? l.elevation : 0) + (Number(h.value) || 0)] }; };
      const fromSel = ctx.host.selectionPoint ? button(t('syscabling.useselected'), 'cursor', () => {
        const p = ctx.host.selectionPoint();
        if (!p) { ctx.say(t('syscabling.noselection'), 'sc-warn'); return; }
        const l = levels.find((q) => q.guid === lv.value) || levels[0];
        x.value = Math.round(p[0]); y.value = Math.round(p[1]); h.value = Math.round(p[2] - (l ? l.elevation : 0));
        x.dispatchEvent(new Event('change')); y.dispatchEvent(new Event('change')); h.dispatchEvent(new Event('change'));
      }, { className: 'btn btn-sm btn-outline-secondary sc-btn', 'data-sc-act': kind + '-selected' }) : null;
      return { nodes: [field(t('syscabling.f.level'), lv), field(t('syscabling.f.x'), x), field(t('syscabling.f.y'), y), field(t('syscabling.f.height'), h)], read, fromSel };
    };
    if (!ctx.loaded) { body.append(el('p', { className: 'sc-warn' }, t('syscabling.nomodel'))); return; }
    if (!levels.length) body.append(el('p', { className: 'sc-warn' }, t('syscabling.nolevel')));

    // ---- place a device
    {
      const types = ctx.types();
      const typ = ctx.bind(select(types.map((ty) => [ty.id, typeName(t, ty)]), types[0].id, { 'data-sc': 'dev-type' }), 'dev-type', types[0].id);
      const name = ctx.bind(el('input', { type: 'text', 'data-sc': 'dev-name', placeholder: t('syscabling.f.name.auto') }), 'dev-name', '');
      const cabs = ctx.bind(select([['', t('syscabling.f.nocabinet')], ...model.cabinets.map((c) => [c.id, c.name])], '', { 'data-sc': 'dev-parent' }), 'dev-parent', '');
      const w = where('dev');
      body.append(section(t('syscabling.sec.place'), el('div', {},
        el('div', { className: 'sc-grid' }, field(t('syscabling.f.type'), typ, 'sc-wide'), field(t('syscabling.f.name'), name), field(t('syscabling.f.incabinet'), cabs), ...w.nodes),
        el('p', { className: 'sc-note' }, t('syscabling.place.note')),
        el('div', { className: 'sc-row' }, button(t('syscabling.place'), 'plus-circle', () => {
          const ty = types.find((x) => x.id === typ.value), p = w.read();
          ctx.apply(t('syscabling.place.label'), (m) => { const d = addDevice(m, ty, { name: name.value.trim() || (typeName(t, ty) + ' ' + (m.devices.filter((q) => q.typeId === ty.id).length + 1)), parent: cabs.value, ...p }); ctx.form['dev-name'] = ''; return t('syscabling.placed', { name: d.name, n: d.ports.length }); });
        }, { 'data-sc-act': 'place-device' }), w.fromSel)), true));
    }
    // ---- cabinets and racks
    {
      const typ = ctx.bind(select(CABINET_TYPES.map((ty) => [ty.id, t(ty.nameKey)]), CABINET_TYPES[0].id, { 'data-sc': 'cab-type' }), 'cab-type', CABINET_TYPES[0].id);
      const name = ctx.bind(el('input', { type: 'text', 'data-sc': 'cab-name', placeholder: t('syscabling.f.name.auto') }), 'cab-name', '');
      const w = where('cab');
      body.append(section(t('syscabling.sec.cabinet'), el('div', {},
        el('div', { className: 'sc-grid' }, field(t('syscabling.f.type'), typ), field(t('syscabling.f.name'), name), ...w.nodes),
        el('div', { className: 'sc-row' }, button(t('syscabling.place.cabinet'), 'plus-circle', () => {
          const ty = CABINET_TYPES.find((x) => x.id === typ.value), p = w.read();
          ctx.apply(t('syscabling.place.cabinet.label'), (m) => { const c = addCabinet(m, ty, { name: name.value.trim() || (t(ty.nameKey) + ' ' + (m.cabinets.length + 1)), ...p }); ctx.form['cab-name'] = ''; return t('syscabling.placed', { name: c.name, n: c.ports.length }); });
        }, { 'data-sc-act': 'place-cabinet' }), w.fromSel))));
    }
    // ---- more terminals / jacks
    if (model.cabinets.length) {
      const cab = ctx.bind(select(model.cabinets.map((c) => [c.id, c.name]), model.cabinets[0].id, { 'data-sc': 'ports-cabinet' }), 'ports-cabinet', model.cabinets[0].id);
      const kind = ctx.bind(select([['terminal', t('syscabling.kind.terminal')], ['jack', t('syscabling.kind.jack')]], 'terminal', { 'data-sc': 'ports-kind' }), 'ports-kind', 'terminal');
      const count = numIn('ports-count', 12, { min: 1, max: 200, step: 1 });
      body.append(section(t('syscabling.sec.terminals'), el('div', {}, el('div', { className: 'sc-grid sc-grid3' }, field(t('syscabling.f.cabinet'), cab), field(t('syscabling.f.kind'), kind), field(t('syscabling.f.count'), count)),
        el('div', { className: 'sc-row' }, button(t('syscabling.add'), 'plus-circle', () => ctx.apply(t('syscabling.terminals.label'), (m) => { const ps = addPorts(m, cab.value, { count: Number(count.value) || 1, kind: kind.value }); return t('syscabling.terminals.added', { n: ps.length }); }), { 'data-sc-act': 'add-terminals' })))));
    }
    // ---- your own types
    {
      const own = ctx.customTypes();
      const f = { name: ctx.bind(el('input', { type: 'text', 'data-sc': 'my-name' }), 'my-name', ''), ifc: ctx.bind(select(IFC_CLASSES.map((c) => [c, c]), 'IFCSENSOR', { 'data-sc': 'my-ifc' }), 'my-ifc', 'IFCSENSOR'),
        predef: ctx.bind(el('input', { type: 'text', 'data-sc': 'my-predef' }), 'my-predef', ''), system: ctx.bind(select(SYSTEM_KEYS.map((k) => [k, t('syscabling.system.' + k)]), 'security', { 'data-sc': 'my-system' }), 'my-system', 'security'),
        supplyV: numIn('my-supplyV', ''), drawW: numIn('my-drawW', ''), ports: ctx.bind(el('textarea', { rows: 4, 'data-sc': 'my-ports', placeholder: t('syscabling.my.ports.example') }), 'my-ports', '') };
      body.append(section(t('syscabling.sec.types'), el('div', {},
        el('p', { className: 'sc-note' }, t('syscabling.types.note')),
        el('div', { className: 'sc-grid' }, field(t('syscabling.f.name'), f.name), field(t('syscabling.f.ifc'), f.ifc), field(t('syscabling.f.predefined'), f.predef), field(t('syscabling.f.system'), f.system), field(t('syscabling.f.supplyv'), f.supplyV), field(t('syscabling.f.draww'), f.drawW), field(t('syscabling.f.portlines'), f.ports, 'sc-wide')),
        el('p', { className: 'sc-note' }, t('syscabling.portlines.help', { kinds: Object.keys(PORT_KINDS).join(', ') })),
        el('div', { className: 'sc-row' }, button(t('syscabling.type.save'), 'check-lg', () => {
          const parsed = parsePortLines(f.ports.value);
          if (!f.name.value.trim()) { ctx.say(t('syscabling.type.noname'), 'sc-warn'); return; }
          if (!parsed.ok) { ctx.say(t('syscabling.type.badports', { line: parsed.errors[0] ? parsed.errors[0].line : 1 }), 'sc-warn'); return; }
          ctx.saveType({ id: f.name.value.trim().toLowerCase(), name: f.name.value.trim(), ifc: f.ifc.value, predefined: f.predef.value, system: f.system.value, supplyV: f.supplyV.value, drawW: f.drawW.value, ports: parsed.ports, panel: true });
          ctx.say(t('syscabling.type.saved', { name: f.name.value.trim() }), 'sc-ok');
        }, { 'data-sc-act': 'save-type' })),
        own.length ? table([t('syscabling.f.name'), t('syscabling.f.ports'), ''], own.map((ty) => [ty.name, String(ty.ports.reduce((a, g) => a + g.count, 0)), removeX(t('syscabling.remove'), () => ctx.removeType(ty.id))])) : null)));
    }
    // ---- what is in the model
    {
      const whatIs = (n) => { const ty = n.kind ? CABINET_TYPES.find((c) => c.id === n.typeId) : ctx.types().find((c) => c.id === n.typeId); return ty ? typeName(t, ty) : (n.kind ? t('syscabling.kind.' + n.kind) : t('syscabling.system.' + n.system)); };
      const rows = [...model.cabinets, ...model.devices].map((n) => {
        const pc = portCounts(model, n.id), used = Object.values(pc).reduce((a, q) => a + q.used, 0), total = Object.values(pc).reduce((a, q) => a + q.total, 0);
        const r = [el('a', { href: '#', onclick: (ev) => { ev.preventDefault(); ctx.select(n.id); } }, n.name), whatIs(n) + (n.parent ? ', ' + (node(model, n.parent) || {}).name : ''), used + ' / ' + total,
          removeX(t('syscabling.remove'), () => ctx.apply(t('syscabling.remove.label'), (m) => { removeNode(m, n.id); return t('syscabling.removed', { name: n.name }); }))];
        r.attrs = { 'data-sc-row': n.id };
        return r;
      });
      body.append(section(t('syscabling.sec.list', { n: rows.length }), rows.length ? table([t('syscabling.f.name'), t('syscabling.f.what'), t('syscabling.f.portsused'), ''], rows, { 'data-sc': 'device-list' }) : el('p', { className: 'sc-note' }, t('syscabling.list.empty')), true));
      const sel = ctx.selected && node(model, ctx.selected);
      if (sel) body.append(section(sel.name, detail(ctx, sel), true));
    }
  },
});

/** One device: its fields you can type (draw, supply volts, battery) and its ports with what each is connected to. */
function detail(ctx, n) {
  const { t, model } = ctx;
  const isDev = model.devices.includes(n);
  const f = (key, label, val) => field(label, el('input', { type: 'number', step: 'any', 'data-sc': 'f-' + key, value: val === null || val === undefined ? '' : String(val) }));
  const inputs = isDev ? { drawW: f('drawW', t('syscabling.f.draww'), n.drawW), standbyW: f('standbyW', t('syscabling.f.standbyw'), n.standbyW), supplyV: f('supplyV', t('syscabling.f.supplyv'), n.supplyV), vMin: f('vMin', t('syscabling.f.vmin'), n.vMin),
    batteryAh: f('batteryAh', t('syscabling.f.batteryah'), n.batteryAh), poeBudgetW: f('poeBudgetW', t('syscabling.f.poebudget'), n.poeBudgetW) } : {};
  const root = el('div', {});
  root.append(el('p', { className: 'sc-note' }, t('syscabling.f.position') + ': ' + num(n.at[0], 0) + ', ' + num(n.at[1], 0) + ', ' + num(n.at[2], 0)));
  if (isDev) {
    const grid = el('div', { className: 'sc-grid sc-grid3' }, Object.values(inputs));
    root.append(el('p', { className: 'sc-note' }, t('syscabling.detail.note')), grid, el('div', { className: 'sc-row' }, button(t('syscabling.save'), 'check-lg', () => {
      const fields = {};
      for (const [k, lab] of Object.entries(inputs)) { const v = lab.querySelector('input').value; fields[k] = v === '' ? null : Number(v); }
      ctx.apply(t('syscabling.save.label'), (m) => { setFields(m, n.id, fields); return t('syscabling.saved', { name: n.name }); });
    }, { 'data-sc-act': 'save-device' })));
  }
  const rows = model.connections;
  const ports = n.ports.map((p) => {
    const ref = n.id + '#' + p.id, cs = rows.filter((c) => c.a === ref || c.b === ref);
    return [p.name, t('syscabling.kind.' + p.kind), p.poeClass !== undefined ? t('syscabling.poe.class', { n: p.poeClass }) : p.poePse ? t('syscabling.poe.type', { n: p.poePse }) : '', p.voltageV ? num(p.voltageV, 1) + ' V' : '', cs.length ? cs.map((c) => (c.a === ref ? c.b : c.a)).join(', ') : t('syscabling.port.free')];
  });
  root.append(table([t('syscabling.f.port'), t('syscabling.f.kind'), t('syscabling.f.poe'), t('syscabling.f.volts'), t('syscabling.f.connected')], ports, { 'data-sc': 'port-list' }));
  return root;
}
