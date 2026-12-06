/* SPDX-License-Identifier: Apache-2.0 */
/**
 * tab-schedules.js — the Schedules tab (0.13 LVS.4, LVS.7): the connection list read from the model (so it is always in step with it), the cable schedule, a termination
 * sheet per cabinet and the riser diagram drawn from the model, each with CSV or SVG / DXF to save, and a print view of all of them. Also the Library items placed in the
 * model that are not devices yet, with one button to give them their ports. Nothing is kept outside the IFC model: every figure is read from it each time it is drawn.
 * The panel is narrow: at most six columns here; every column goes to the CSV and the print view.
 */
import { registerTab } from './tabs.js';
import { addDevice, takeChanges } from './model.js';
import { connectionRows, cableSchedule, terminationSheets, toCsv } from './schedule.js';
import { riserLayout, riserSvg, riserDxf } from './riser.js';
import { printHtml } from './schedule-print.js';
import { scanPlaced, adoptWrite } from './schedule-libitems.js';
import { el, section, button, table, num } from './ui.js';

const scanned = new WeakMap();   // model object → the Library items placed in the model that are not devices yet (one scan per read of the model)

registerTab({
  id: 'schedules', order: 50, title: 'syscabling.tab.schedules',
  render(body, ctx) {
    const { t, model } = ctx;
    if (!ctx.loaded) { body.append(el('p', { className: 'sc-warn' }, t('syscabling.nomodel'))); return; }
    const key = (k, d) => { const v = t(k); return v && v !== k ? v : d; };
    const cableName = (id) => key('syscabling.cable.' + id, id || '–');
    const sysName = (k) => key('syscabling.system.' + k, k);
    const typeName = (id) => { const ty = ctx.types().find((x) => x.id === id); return ty ? ty.name || key(ty.nameKey, id) : key('syscabling.type.' + id, id); };
    const status = (s) => t('syscabling.sch.status.' + s);
    const mm2 = (v) => (v === null || v === undefined ? '' : Math.round(v * 1000) / 1000);   // 23 AWG is 0.2581601… mm²: three decimals are plenty
    const list = connectionRows(model), sched = cableSchedule(model), sheets = terminationSheets(model), levels = ctx.levels();
    const text = { device: typeName, devices: (n) => t('syscabling.sch.devicesn', { n }), system: sysName, band: (name, elev) => name + ' (' + num(elev / 1000, 2) + ' m)' };
    const layout = riserLayout(model, levels, { width: 640, text });
    const svg = () => riserSvg(layout, { title: t('syscabling.sch.riser.title') });
    const two = (a, b) => el('div', {}, a, b ? el('div', { className: 'sc-note' }, b) : null);   // a cell: the main text and a small line under it
    const save = (name, content, type) => { ctx.host.download(name, content, type); ctx.say(t('syscabling.sch.saved', { name }), 'sc-ok'); };

    // ---- the CSV heads (every column; the panel shows fewer)
    const listHead = [t('syscabling.sch.c.cable'), t('syscabling.f.name'), t('syscabling.f.system'), t('syscabling.f.type'), t('syscabling.sch.c.mm2'), t('syscabling.sch.c.cores'), t('syscabling.f.device'), t('syscabling.sch.c.tag'), t('syscabling.f.port'),
      t('syscabling.sch.c.lands'), t('syscabling.f.cabinet'), t('syscabling.sch.c.far'), t('syscabling.sch.c.via'), t('syscabling.sch.c.length'), t('syscabling.sch.c.total'), t('syscabling.f.carriers'), t('syscabling.f.status')];
    const listRows = list.map((r) => [r.cable, r.cableName, sysName(r.system), cableName(r.typeId), mm2(r.sizeMm2), r.cores === null ? '' : r.cores, r.deviceName, r.deviceTag, r.portName, r.lands, r.cabinetName, r.far, r.via.join('; '), r.lengthM, r.totalM, r.carriers.join('; '), status(r.status)]);
    const cableHead = [t('syscabling.sch.c.cable'), t('syscabling.f.name'), t('syscabling.f.system'), t('syscabling.f.type'), t('syscabling.sch.c.mm2'), t('syscabling.sch.c.cores'), t('syscabling.f.from'), t('syscabling.f.to'), t('syscabling.sch.c.length'), t('syscabling.f.carriers'), t('syscabling.f.cabinet')];
    const cableRows = sched.rows.map((r) => [r.cable, r.name, sysName(r.system), cableName(r.typeId), mm2(r.sizeMm2), r.cores === null ? '' : r.cores, r.from, r.to, r.lengthM, r.carriers.join('; '), r.cabinet]);
    const termHead = [t('syscabling.f.cabinet'), t('syscabling.sch.c.tag'), t('syscabling.sch.c.point'), t('syscabling.f.kind'), t('syscabling.sch.c.cable'), t('syscabling.sch.c.field'), t('syscabling.sch.c.inside'), t('syscabling.sch.c.length'), t('syscabling.f.status')];
    const termRows = sheets.flatMap((s) => s.rows.map((r) => [s.cabinet.name, s.cabinet.tag, r.point, t('syscabling.kind.' + r.kind), r.cableName || r.cable, r.field, r.via, r.lengthM || '', status(r.status)]));

    // ---- the counts, and the print view
    body.append(el('div', { className: 'sc-row', 'data-sc': 'sched-counts' },
      el('span', { className: 'sc-badge sc-info', 'data-sc-count': 'cables' }, t('syscabling.sch.count.cables', { n: sched.total.n })),
      el('span', { className: 'sc-badge sc-info', 'data-sc-count': 'cabinets' }, t('syscabling.sch.count.cabinets', { n: model.cabinets.length })),
      el('span', { className: 'sc-badge sc-info', 'data-sc-count': 'devices' }, t('syscabling.sch.count.devices', { n: model.devices.length })),
      el('span', { className: 'sc-badge sc-info', 'data-sc-count': 'length' }, num(sched.total.lengthM, 1) + ' m')));
    body.append(el('p', { className: 'sc-note' }, t('syscabling.sch.note')));
    body.append(el('div', { className: 'sc-row' }, button(t('syscabling.sch.print'), 'printer', () => {
      const html = printHtml({
        title: t('syscabling.sch.print.title'), subtitle: t('syscabling.sch.print.sub', { when: new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC' }), printLabel: t('syscabling.sch.print.button'), notice: t('syscabling.notice'),
        sections: [
          { title: t('syscabling.sch.sec.list'), note: t('syscabling.sch.list.note'), head: listHead, rows: listRows },
          { title: t('syscabling.sch.sec.cables'), head: cableHead, rows: cableRows },
          ...sheets.map((s) => ({ title: t('syscabling.sch.sec.term') + ': ' + s.cabinet.name + (s.cabinet.tag ? ' (' + s.cabinet.tag + ')' : ''), note: t('syscabling.sch.term.counts', { landed: s.counts.landed, open: s.counts.open, spare: s.counts.spare, direct: s.counts.direct }), head: termHead.slice(2), rows: s.rows.map((r) => [r.point, t('syscabling.kind.' + r.kind), r.cableName || r.cable, r.field, r.via, r.lengthM || '', status(r.status)]) })),
          { title: t('syscabling.sch.sec.riser'), svg: svg() },
        ],
      });
      const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
      const w = window.open(url, '_blank');
      if (!w) ctx.host.download('systems-cabling-schedules.html', html, 'text/html');
      setTimeout(() => URL.revokeObjectURL(url), 120000);
      ctx.say(w ? t('syscabling.sch.print.opened') : t('syscabling.sch.print.blocked'), w ? 'sc-ok' : 'sc-warn');
    }, { 'data-sc-act': 'print' })));

    // ---- the connection list
    {
      const rows = list.map((r) => {
        const row = [two(r.cableName, r.carriers.length ? r.carriers.join(', ') : ''), r.from, r.lands + (r.cabinetName && r.landName !== r.cabinetName ? ' (' + r.cabinetName + ')' : ''), r.far || (r.status === 'direct' ? t('syscabling.sch.direct') : t('syscabling.sch.notwired')), num(r.lengthM, 1) + ' m'];
        row.attrs = { 'data-sc-row': r.cable };
        return row;
      });
      body.append(section(t('syscabling.sch.sec.list') + ' (' + rows.length + ')', el('div', {},
        el('p', { className: 'sc-note' }, t('syscabling.sch.list.note')),
        rows.length ? table([t('syscabling.sch.c.cable'), t('syscabling.f.device') + ', ' + t('syscabling.f.port'), t('syscabling.sch.c.lands'), t('syscabling.sch.c.far'), t('syscabling.sch.c.length')], rows, { 'data-sc': 'conn-list' }) : el('p', { className: 'sc-note', 'data-sc': 'conn-empty' }, t('syscabling.sch.empty')),
        el('div', { className: 'sc-row' }, button(t('syscabling.sch.csv'), 'filetype-csv', () => save('connection-list.csv', toCsv(listHead, listRows), 'text/csv'), { 'data-sc-act': 'csv-list' }))), true));
    }
    // ---- the cable schedule
    {
      const rows = sched.rows.map((r) => {
        const row = [two(r.name, cableName(r.typeId) + (r.cabinet ? ', ' + r.cabinet : '')), r.from, r.to, num(r.lengthM, 1) + ' m'];
        row.attrs = { 'data-sc-row': r.cable };
        return row;
      });
      const tot = sched.byType.map((o) => { const row = [cableName(o.typeId), String(o.n), num(o.lengthM, 1) + ' m']; row.attrs = { 'data-sc-row': 'type:' + o.typeId }; return row; });
      body.append(section(t('syscabling.sch.sec.cables') + ' (' + rows.length + ')', el('div', {},
        rows.length ? table([t('syscabling.sch.c.cable'), t('syscabling.f.from'), t('syscabling.f.to'), t('syscabling.sch.c.length')], rows, { 'data-sc': 'cable-schedule' }) : el('p', { className: 'sc-note' }, t('syscabling.sch.empty')),
        tot.length ? el('div', {}, el('h4', {}, t('syscabling.sch.totals')), table([t('syscabling.f.type'), t('syscabling.f.cables'), t('syscabling.sch.c.length')], tot, { 'data-sc': 'cable-totals' }),
          el('p', { className: 'sc-note', 'data-sc': 'cable-total' }, t('syscabling.sch.total', { n: sched.total.n, len: num(sched.total.lengthM, 1) }))) : null,
        el('div', { className: 'sc-row' }, button(t('syscabling.sch.csv'), 'filetype-csv', () => save('cable-schedule.csv', toCsv(cableHead, cableRows), 'text/csv'), { 'data-sc-act': 'csv-cables' }))), false));
    }
    // ---- the termination sheets
    {
      const inner = sheets.length ? sheets.map((s) => {
        const used = s.rows.filter((r) => r.status !== 'spare');
        const rows = used.map((r) => { const row = [r.point, r.cableName ? two(r.cableName, r.lengthM ? num(r.lengthM, 1) + ' m' : '') : '–', r.field || '–', r.via || '–', status(r.status)]; row.attrs = { 'data-sc-row': r.ref }; return row; });
        return el('details', { 'data-sc': 'sheet', 'data-sc-sheet': s.cabinet.id }, el('summary', {}, s.cabinet.name + (s.cabinet.tag ? ' (' + s.cabinet.tag + ')' : '')),
          el('p', { className: 'sc-note', 'data-sc': 'sheet-counts' }, t('syscabling.sch.term.counts', { landed: s.counts.landed, open: s.counts.open, spare: s.counts.spare, direct: s.counts.direct })),
          rows.length ? table([t('syscabling.sch.c.point'), t('syscabling.sch.c.cable'), t('syscabling.sch.c.field'), t('syscabling.sch.c.inside'), t('syscabling.f.status')], rows, { 'data-sc': 'term-' + s.cabinet.id }) : el('p', { className: 'sc-note' }, t('syscabling.sch.term.none')));
      }) : [el('p', { className: 'sc-note' }, t('syscabling.sch.nocabinets'))];
      body.append(section(t('syscabling.sch.sec.term') + ' (' + sheets.length + ')', el('div', {}, el('p', { className: 'sc-note' }, t('syscabling.sch.term.note')), ...inner,
        el('div', { className: 'sc-row' }, button(t('syscabling.sch.csv'), 'filetype-csv', () => save('termination-sheets.csv', toCsv(termHead, termRows), 'text/csv'), { 'data-sc-act': 'csv-terms' }))), false));
    }
    // ---- the riser diagram
    {
      const holder = el('div', { className: 'sc-scroll', 'data-sc': 'riser' });
      holder.append(document.importNode(new DOMParser().parseFromString(svg(), 'image/svg+xml').documentElement, true));   // parsed as an image document: nothing in it can run
      body.append(section(t('syscabling.sch.sec.riser'), el('div', {},
        el('p', { className: 'sc-note' }, t('syscabling.sch.riser.note')),
        holder,
        el('p', { className: 'sc-note', 'data-sc': 'riser-info' }, t('syscabling.sch.riser.info', { bands: layout.bands.length, boxes: layout.boxes.length, links: layout.links.length })),
        el('div', { className: 'sc-row' },
          button(t('syscabling.sch.svg'), 'filetype-svg', () => save('riser-diagram.svg', svg(), 'image/svg+xml'), { 'data-sc-act': 'riser-svg' }),
          button(t('syscabling.sch.dxf'), 'file-earmark-code', () => save('riser-diagram.dxf', riserDxf(layout, { title: t('syscabling.sch.riser.title') }), 'application/dxf'), { 'data-sc-act': 'riser-dxf' }))), false));
    }
    // ---- Library items placed in the model that are not devices yet
    if (typeof ctx.host.raw === 'function' && typeof ctx.host.rawWrite === 'function') {
      let found = scanned.get(model);
      if (!found) { try { found = ctx.host.raw((w, util) => scanPlaced(w, util)); } catch { found = []; } scanned.set(model, found); }
      const adopt = async () => {
        const m = ctx.model, cands = found;
        try {
          const made = cands.map((c) => ({ eid: c.eid, id: addDevice(m, c.typeId, { name: c.name, tag: c.tag, at: c.at, storey: c.storey }).id }));
          const ch = takeChanges(m);
          const snap = JSON.parse(JSON.stringify({ ...m, changes: undefined }));
          const storey = levels[0] ? levels[0].guid : '';
          await ctx.host.rawWrite(t('syscabling.sch.lib.label'), (w, util) => adoptWrite(w, util, { model: snap, changes: ch, made, storey }));
          scanned.delete(model);
          ctx.reload(); ctx.draw();
          ctx.say(t('syscabling.sch.lib.done', { n: made.length }), 'sc-ok');
        } catch (e) { takeChanges(m); ctx.reload(); ctx.draw(); ctx.say(e && e.key ? t(e.key) : e && e.message ? e.message : String(e), 'sc-err'); }
      };
      body.append(section(t('syscabling.sch.sec.lib') + ' (' + found.length + ')', el('div', {},
        el('p', { className: 'sc-note' }, t('syscabling.sch.lib.note')),
        found.length ? el('ul', { className: 'list-unstyled sc-note', 'data-sc': 'lib-found' }, found.map((c) => el('li', { 'data-sc-row': String(c.eid) }, c.name + ' (' + typeName(c.typeId) + ')'))) : el('p', { className: 'sc-note', 'data-sc': 'lib-none' }, t('syscabling.sch.lib.none')),
        found.length ? el('div', { className: 'sc-row' }, button(t('syscabling.sch.lib.adopt', { n: found.length }), 'plug', adopt, { 'data-sc-act': 'adopt-placed' })) : null), found.length > 0));
    }
  },
});
