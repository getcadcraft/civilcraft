/* SPDX-License-Identifier: Apache-2.0 */
/**
 * tab-rack.js — the Rack tab (0.13 LVS.6): the rack elevation (rack units, switches, patch panels, recorders, power) drawn as SVG and saved as SVG or DXF, the
 * patch-panel schedule and the switch-port schedule, all from the same connection model as the Cabinet tab.
 */
import { registerTab } from './tabs.js';
import { node } from './model.js';
import { rackLayout, rackEnts, placeInRack, removeFromRack, autoRack, patchSchedule, switches, switchPorts, unitsOf, U_MM } from './rack.js';
import { entsToSvg, entsToDxf } from './cabinet-draw.js';
import { toCsv } from '../cabinet3d/terminals.js';
import { el, section, field, select, button, table, num, sevClass, removeX, tip } from './ui.js';
import { svgNode, selectInModel, selectedGuid, modelButton } from './cabinet-ui.js';
import { cabinetForGuid } from './cabinet.js';

registerTab({
  id: 'rack', order: 45, title: 'syscabling.tab.rack',
  render(body, ctx) {
    const { t, model } = ctx, F = ctx.form;
    if (!ctx.loaded) { body.append(el('p', { className: 'sc-warn' }, t('syscabling.nomodel'))); return; }
    const racks = model.cabinets.filter((c) => c.kind === 'rack');
    const fname = (s) => String(s || 'rack').replace(/[^\w.-]+/g, '-');

    // ---- the elevation
    if (!racks.length) { body.append(el('p', { className: 'sc-note', 'data-sc': 'rack-none' }, t('syscabling.rack.none'))); }
    else {
      if (!racks.some((c) => c.id === F['rk-pick'])) F['rk-pick'] = racks[0].id;
      const rid = F['rk-pick'], rack = node(model, rid);
      const pick = ctx.bind(select(racks.map((c) => [c.id, c.name]), rid, { 'data-sc': 'rack-pick' }), 'rk-pick', rid);
      pick.addEventListener('change', () => ctx.draw());
      body.append(el('div', { className: 'sc-grid' }, field(t('syscabling.rack.rack'), pick, 'sc-wide')),
        el('div', { className: 'sc-row' },
          button(t('syscabling.cab.fromsel'), 'cursor', () => {
            const g = selectedGuid(ctx), hit = cabinetForGuid(model, g);
            if (!g) { ctx.say(t('syscabling.cab.noselection'), 'sc-warn'); return; }
            if (!hit || hit.cabinet.kind !== 'rack') { ctx.say(t('syscabling.rack.notrack'), 'sc-warn'); return; }
            F['rk-pick'] = hit.cabinet.id; ctx.draw(); ctx.say(t('syscabling.cab.picked', { name: hit.cabinet.name }), 'sc-ok');
          }, { 'data-sc-act': 'rack-from-selection', ...tip(t('syscabling.cab.fromsel.tip')) }),
          modelButton(ctx, rack.name, rack.guid, { 'data-sc-act': 'rack-select-model' })));
      const L = rackLayout(model, rid);
      const ents = rackEnts(model, rid, { t });
      const svg = svgNode(entsToSvg(ents, { title: t('syscabling.rack.drawing.title', { name: rack.name, n: rack.units }) }), { 'data-sc': 'rack-svg', class: 'sc-drawing' });
      for (const n of svg.querySelectorAll('[data-sc-dev]')) { n.style.cursor = 'pointer'; n.addEventListener('click', () => { const d = model.devices.find((x) => x.id === n.getAttribute('data-sc-dev')); if (d) ctx.say(selectInModel(ctx, d.guid) ? t('syscabling.cab.selected', { name: d.name }) : t('syscabling.cab.noselect'), 'sc-ok'); }); }
      const warn = [
        ...L.overlaps.map(([a, b]) => t('syscabling.rack.overlap', { a: a.name, b: b.name })),
        ...L.beyond.map((d) => t('syscabling.rack.beyond', { name: d.name, u: unitsOf(d), n: L.units })),
        ...L.unplaced.map((d) => t('syscabling.rack.unplaced', { name: d.name })),
      ];
      body.append(section(t('syscabling.rack.sec.elevation', { name: rack.name }), el('div', {},
        el('p', { className: 'sc-note', 'data-sc': 'rack-summary', 'data-units': L.units, 'data-used': L.usedU, 'data-free': L.freeU, 'data-devices': L.slots.length, 'data-unplaced': L.unplaced.length, 'data-load': L.loadW },
          t('syscabling.rack.summary', { used: L.usedU, units: L.units, free: L.freeU, n: L.slots.length, w: num(L.loadW, 1) }) + (L.loadUnknown ? ' ' + t('syscabling.rack.loadunknown', { n: L.loadUnknown }) : '')),
        svg,
        warn.length ? el('ul', { className: 'sc-note sc-warn', 'data-sc': 'rack-warn' }, ...warn.map((w) => el('li', {}, w))) : null,
        el('p', { className: 'sc-note' }, t('syscabling.rack.note', { u: U_MM })),
        el('div', { className: 'sc-row' },
          button(t('syscabling.cab.save.svg'), 'filetype-svg', () => ctx.host.download(fname(rack.name) + '-elevation.svg', entsToSvg(ents, { title: rack.name }), 'image/svg+xml'), { 'data-sc-act': 'rack-save-svg' }),
          button(t('syscabling.cab.save.dxf'), 'file-earmark-ruled', () => ctx.host.download(fname(rack.name) + '-elevation.dxf', entsToDxf(ents), 'application/dxf'), { 'data-sc-act': 'rack-save-dxf' }))), true));

      // ---- put devices into units
      {
        const cand = model.devices.filter((d) => d.parent === rid || !d.parent);
        const dev = ctx.bind(select(cand.length ? cand.map((d) => [d.id, d.name + ' (' + unitsOf(d) + ' U' + (d.parent === rid && d.rackU ? ', ' + t('syscabling.rack.atu', { u: d.rackU }) : '') + ')']) : [['', '–']], cand[0] && cand[0].id, { 'data-sc': 'rack-dev' }), 'rk-dev', cand[0] ? cand[0].id : '');
        const at = ctx.bind(el('input', { type: 'number', min: 1, step: 1, 'data-sc': 'rack-u' }), 'rk-u', L.free[0] ? L.free[0].u0 : 1);
        const rows = L.slots.slice().reverse().map((s) => {
          const r = [s.u0 === s.u1 ? 'U' + s.u0 : 'U' + s.u0 + '-' + s.u1, s.name, String(s.device.ports.length), removeX(t('syscabling.rack.takeout'), () => ctx.apply(t('syscabling.rack.takeout.label'), (m) => { removeFromRack(m, s.id); return t('syscabling.rack.takenout', { name: s.name }); }))];
          r.attrs = { 'data-sc-row': s.id };
          return r;
        });
        body.append(section(t('syscabling.rack.sec.place', { n: L.slots.length }), el('div', {},
          el('div', { className: 'sc-grid' }, field(t('syscabling.f.device'), dev), field(t('syscabling.rack.u'), at)),
          el('p', { className: 'sc-note' }, t('syscabling.rack.place.note')),
          el('div', { className: 'sc-row' },
            button(t('syscabling.rack.place'), 'plus-circle', () => { if (!dev.value) { ctx.say(t('syscabling.rack.nodev'), 'sc-warn'); return; } ctx.apply(t('syscabling.rack.place.label'), (m) => { const d = placeInRack(m, dev.value, rid, Number(at.value)); return t('syscabling.rack.placed', { name: d.name, u: Number(at.value) }); }); }, { 'data-sc-act': 'rack-place' }),
            button(t('syscabling.rack.fill'), 'magic', () => ctx.apply(t('syscabling.rack.fill.label'), (m) => { const r = autoRack(m, rid); return t('syscabling.rack.filled', { n: r.placed.length, f: r.failed.length }); }), { 'data-sc-act': 'rack-fill', ...tip(t('syscabling.rack.fill.tip')) })),
          rows.length ? table([t('syscabling.rack.u'), t('syscabling.f.name'), t('syscabling.f.ports'), ''], rows, { 'data-sc': 'rack-slots' }) : null)));
      }

      // ---- patch panels
      {
        const rows = patchSchedule(model, rid);
        const used = rows.filter((r) => r.state !== 'free').length;
        const cell = (r) => [r.panelName + ' ' + r.jackName,
          r.rear ? r.rear.name + (r.rear.field ? ' (' + r.rear.field.name + ')' : '') : '–',
          r.front ? (r.front.target ? r.front.target.name + ' ' + r.front.target.portName : r.front.via.length ? '…' : '?') : '–'];
        const trs = rows.map((r) => { const c = cell(r); c.attrs = { 'data-sc-row': r.jack, 'data-state': r.state }; return c; });
        const csv = () => toCsv({ columns: ['panel', 'jack', 'rear', 'from', 'length', 'front', 'port'].map((k) => t('syscabling.rack.col.' + k)), rows: rows.map((r) => [r.panelName, r.jackName, r.rear ? r.rear.name : '', r.rear && r.rear.field ? r.rear.field.name + ' ' + r.rear.field.portName : '', r.rear ? r.rear.lengthM : '', r.front && r.front.target ? r.front.target.name : '', r.front && r.front.target ? r.front.target.portName : '']) });
        body.append(section(t('syscabling.rack.sec.patch', { used, n: rows.length }), rows.length ? el('div', {}, el('p', { className: 'sc-note', 'data-sc': 'patch-summary', 'data-jacks': rows.length, 'data-used': used }, t('syscabling.rack.patch.summary', { used, n: rows.length, spare: rows.length - used })),
          table([t('syscabling.rack.col.jack'), t('syscabling.rack.col.rear'), t('syscabling.rack.col.front')], trs, { 'data-sc': 'patch-list' }),
          el('div', { className: 'sc-row' }, button(t('syscabling.cab.save.csv'), 'filetype-csv', () => ctx.host.download(fname(rack.name) + '-patch.csv', csv(), 'text/csv'), { 'data-sc-act': 'patch-save-csv' }))) : el('p', { className: 'sc-note', 'data-sc': 'patch-none' }, t('syscabling.rack.patch.none'))));
      }
    }

    // ---- switch ports (any switch of the model, in a rack or not)
    {
      const sws = switches(model);
      if (!sws.length) { body.append(section(t('syscabling.rack.sec.switch', { n: 0 }), el('p', { className: 'sc-note', 'data-sc': 'switch-none' }, t('syscabling.rack.switch.none')))); return; }
      if (F['rk-focus'] && !F['rk-switch']) { const p = F['rk-focus'].split('#')[0]; if (sws.some((s) => s.id === p)) F['rk-switch'] = p; }
      if (!sws.some((s) => s.id === F['rk-switch'])) F['rk-switch'] = sws[0].id;
      const sid = F['rk-switch'], sw = node(model, sid);
      const pick = ctx.bind(select(sws.map((s) => [s.id, s.name]), sid, { 'data-sc': 'switch-pick' }), 'rk-switch', sid);
      pick.addEventListener('change', () => { F['rk-focus'] = ''; ctx.draw(); });
      const rows = switchPorts(model, sid, ctx.checks);
      const used = rows.filter((r) => r.state !== 'free').length, poeRows = rows.filter((r) => r.poe && r.poe.allocW !== null);
      const poeSum = ctx.checks.poe.find((p) => p.switch === sid);
      const focus = F['rk-focus'];
      const trs = rows.map((r) => {
        const via = r.via.length ? ' ' + t('syscabling.rack.via', { name: r.via.map((v) => v.name + ' ' + v.portName).join(', ') }) : '';
        const c = [r.portName, r.to ? r.to.name + ' ' + r.to.portName + via : r.state === 'open' ? t('syscabling.rack.open') : '–', r.cables.length ? num(r.lengthM, 1) + ' m' : '–',
          r.poe ? el('span', { className: sevClass(r.poe.severity) }, t('syscabling.rack.poe', { type: r.poe.type, w: num(r.poe.allocW, 1) })) : r.poePse ? t('syscabling.poe.type', { n: r.poePse }) : ''];
        c.attrs = { 'data-sc-row': r.port, 'data-state': r.state, ...(r.port === focus ? { class: 'sc-hl', 'data-sc-focus': '' } : {}) };
        return c;
      });
      const csv = () => toCsv({ columns: ['port', 'feeds', 'cable', 'length', 'poe', 'watts'].map((k) => t('syscabling.rack.scol.' + k)), rows: rows.map((r) => [r.portName, r.to ? r.to.name + ' ' + r.to.portName : '', r.cableName, r.cables.length ? r.lengthM : '', r.poe ? 'Type ' + r.poe.type : r.poePse ? 'Type ' + r.poePse : '', r.poe && r.poe.allocW !== null ? r.poe.allocW : '']) });
      body.append(section(t('syscabling.rack.sec.switch', { n: rows.length }), el('div', {},
        el('div', { className: 'sc-grid' }, field(t('syscabling.f.switch'), pick, 'sc-wide')),
        el('p', { className: 'sc-note', 'data-sc': 'switch-summary', 'data-ports': rows.length, 'data-used': used, 'data-poe-ports': poeRows.length, 'data-alloc': poeSum ? poeSum.allocW : 0, 'data-budget': sw.poeBudgetW || 0 },
          t('syscabling.rack.switch.summary', { used, n: rows.length, spare: rows.length - used, poe: poeRows.length }) + (poeSum ? ' ' + t('syscabling.rack.switch.poe', { alloc: num(poeSum.allocW, 1), budget: num(poeSum.budgetW, 0), pct: num(poeSum.pct, 1) }) : '')),
        table([t('syscabling.f.port'), t('syscabling.rack.col.feeds'), t('syscabling.f.length'), t('syscabling.f.poe')], trs, { 'data-sc': 'switch-list' }),
        el('div', { className: 'sc-row' }, button(t('syscabling.cab.save.csv'), 'filetype-csv', () => ctx.host.download(fname(sw.name) + '-ports.csv', csv(), 'text/csv'), { 'data-sc-act': 'switch-save-csv' }),
          modelButton(ctx, sw.name, sw.guid, { 'data-sc-act': 'switch-select-model' }))), !!focus));
    }
  },
});
