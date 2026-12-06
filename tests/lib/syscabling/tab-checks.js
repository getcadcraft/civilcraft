/* SPDX-License-Identifier: Apache-2.0 */
/**
 * tab-checks.js — the Checks tab (0.13 LVS.5): PoE budget per switch, PoE and DC voltage drop per run, battery standby per power supply, ports and I/O per panel,
 * carrier fill, and the figures every one of them rests on (each a stated default the person can change). An aid, not an approval or a certificate.
 */
import { registerTab } from './tabs.js';
import { REQUIREMENTS } from './model.js';
import { POE_CITE } from './poe.js';
import { el, section, button, table, num, sevClass } from './ui.js';

registerTab({
  id: 'checks', order: 30, title: 'syscabling.tab.checks',
  render(body, ctx) {
    const { t, checks: c } = ctx;
    if (!ctx.loaded) { body.append(el('p', { className: 'sc-warn' }, t('syscabling.nomodel'))); return; }
    const sevText = (n) => t('syscabling.sev.' + n);
    const sev = (s) => el('span', { className: sevClass(s) }, sevText(s));
    body.append(el('div', { className: 'sc-row', 'data-sc': 'check-counts' },
      ...['error', 'warn', 'info', 'ok'].map((k) => el('span', { className: 'sc-badge ' + sevClass(k), 'data-sc-count': k }, sevText(k) + ': ' + c.counts[k]))));
    if (!c.items.length) body.append(el('p', { className: 'sc-note' }, t('syscabling.checks.empty')));
    const withRow = (cells, id) => { cells.attrs = { 'data-sc-row': id }; return cells; };

    // ---- the figures
    {
      const inputs = {};
      const blocks = Object.entries(REQUIREMENTS).map(([k, r]) => {
        const inp = el('input', { type: 'number', step: 'any', 'data-sc-setting': k, value: String(c.settings[k]) });
        inputs[k] = inp;
        return el('div', { className: 'sc-set' }, el('strong', {}, t('syscabling.setting.' + k)),
          el('div', { className: 'sc-row' }, inp, el('span', {}, r.unit), el('span', { className: 'sc-badge sc-info' }, c.settings[k] === r.value ? t('syscabling.setting.default') : t('syscabling.setting.yours'))),
          el('span', { className: 'sc-note' }, t('syscabling.setting.cite.' + k)));
      });
      body.append(section(t('syscabling.sec.settings'), el('div', {}, el('p', { className: 'sc-note' }, t('syscabling.settings.note')), ...blocks,
        el('p', { className: 'sc-note' }, t('syscabling.poe.cite', { cite: POE_CITE })),
        el('div', { className: 'sc-row' }, button(t('syscabling.settings.save'), 'check-lg', () => ctx.saveSettings(Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.value === '' ? undefined : Number(i.value)]))), { 'data-sc-act': 'save-settings' })))));
    }
    // ---- PoE per switch, then per run
    body.append(section(t('syscabling.sec.poe', { n: c.poe.length }), c.poe.length ? table([t('syscabling.f.switch'), t('syscabling.f.allocated') + ' / ' + t('syscabling.f.budget'), t('syscabling.f.used'), t('syscabling.f.ports'), t('syscabling.f.status')],
      c.poe.map((r) => withRow([r.name, num(r.allocW, 1) + ' / ' + num(r.budgetW, 0) + ' W', num(r.pct, 1) + ' %', String(r.ports), sev(r.severity)], r.switch)), { 'data-sc': 'poe-switches' }) : el('p', { className: 'sc-note' }, t('syscabling.poe.none')), true));
    body.append(section(t('syscabling.sec.poeruns', { n: c.poeRuns.length }), c.poeRuns.length ? table([t('syscabling.f.device'), t('syscabling.f.class') + ', ' + t('syscabling.f.length'), t('syscabling.f.drop'), t('syscabling.f.vdevice'), t('syscabling.f.pse'), t('syscabling.f.status')],
      c.poeRuns.map((r) => withRow([r.name, t('syscabling.poe.class', { n: r.class }) + ', ' + num(r.lengthM, 1) + ' m', num(r.dropV, 2) + ' V, ' + num(r.rOhm, 2) + ' Ω', num(r.vPd, 1) + ' V (min ' + num(r.vPdMin, 1) + ')', num(r.pPseW, 1) + ' W', sev(r.severity)], r.device)), { 'data-sc': 'poe-runs' }) : el('p', { className: 'sc-note' }, t('syscabling.poe.none'))));
    // ---- DC drop
    body.append(section(t('syscabling.sec.drops', { n: c.drops.length }), c.drops.length ? table([t('syscabling.f.device'), t('syscabling.f.supply'), t('syscabling.f.amps') + ', ' + t('syscabling.f.length'), t('syscabling.f.drop'), t('syscabling.f.vdevice'), t('syscabling.f.status')],
      c.drops.map((r) => withRow([r.name, (r.source || t('syscabling.source.none')) + ', ' + num(r.supplyV, 1) + ' V', num(r.amps, 3) + ' A, ' + num(r.lengthM, 1) + ' m', num(r.dropV, 2) + ' V (' + num(r.dropPct, 1) + ' %)', num(r.vDevice, 2) + ' V (min ' + num(r.vMin, 1) + ')', sev(r.severity)], r.device)), { 'data-sc': 'dc-drops' }) : el('p', { className: 'sc-note' }, t('syscabling.drops.none')), true));
    // ---- battery
    const dflt = (b) => (b ? ' ' + t('syscabling.setting.defaultmark') : '');
    body.append(section(t('syscabling.sec.battery', { n: c.batteries.length }), c.batteries.length ? table([t('syscabling.f.supply'), t('syscabling.f.loads'), t('syscabling.f.standbya') + ' / ' + t('syscabling.f.alarma'), t('syscabling.f.hours') + ', ' + t('syscabling.f.factor'), t('syscabling.f.needah') + ' / ' + t('syscabling.f.haveah'), t('syscabling.f.status')],
      c.batteries.map((r) => withRow([r.name, String(r.loads), num(r.standbyA, 3) + ' A / ' + num(r.alarmA, 3) + ' A', num(r.standbyH, 2) + ' h' + dflt(r.standbyDefault) + ' + ' + num(r.alarmH, 2) + ' h' + dflt(r.alarmDefault) + ', x ' + num(r.factor, 2) + dflt(r.factorDefault), num(r.needAh, 2) + ' Ah / ' + (r.haveAh === null ? '–' : num(r.haveAh, 1) + ' Ah'), sev(r.severity)], r.supply)), { 'data-sc': 'batteries' }) : el('p', { className: 'sc-note' }, t('syscabling.battery.none')), true));
    // ---- ports and I/O
    {
      const row = (r) => withRow([r.name, t('syscabling.kind.' + r.kind), r.used + ' / ' + r.total, r.spare + ' (' + num(r.sparePct, 0) + ' %)', sev(r.severity)], r.node + ':' + r.kind);
      const head = [t('syscabling.f.panel'), t('syscabling.f.kind'), t('syscabling.f.usedn') + ' / ' + t('syscabling.f.total'), t('syscabling.f.spare'), t('syscabling.f.status')];
      body.append(section(t('syscabling.sec.ports', { n: c.ports.length }), c.ports.length ? el('div', {}, table(head, c.ports.map(row), { 'data-sc': 'port-counts' }),
        c.rollups.length ? el('div', {}, el('h4', {}, t('syscabling.rollup')), table(head, c.rollups.map(row), { 'data-sc': 'cabinet-rollup' })) : null) : el('p', { className: 'sc-note' }, t('syscabling.ports.none')), true));
    }
    // ---- carriers
    body.append(section(t('syscabling.sec.fill', { n: c.fills.length }), c.fills.length ? table([t('syscabling.f.name'), t('syscabling.f.cables'), t('syscabling.f.fill') + ' / ' + t('syscabling.f.limit'), t('syscabling.f.status')],
      c.fills.map((r) => withRow([r.name, String(r.n), (r.fillPct === null ? t('syscabling.fill.nosize') : num(r.fillPct, 1) + ' %') + ' / ' + num(r.limitPct, 0) + ' %', sev(r.ok ? (r.sized ? 'ok' : 'info') : 'error')], r.carrier)), { 'data-sc': 'fills' }) : el('p', { className: 'sc-note' }, t('syscabling.fill.none'))));
    // ---- every finding in words
    body.append(section(t('syscabling.sec.findings', { n: c.items.length }), c.items.length ? el('ul', { className: 'list-unstyled', 'data-sc': 'findings' }, c.items.map((i) => el('li', { className: sevClass(i.severity), 'data-sc-code': i.code }, sevText(i.severity) + ': ' + t('syscabling.check.' + i.code, { name: i.name, ...i.vars, ...(i.vars.kind ? { kind: t('syscabling.kind.' + i.vars.kind) } : {}) })))) : el('p', { className: 'sc-note' }, t('syscabling.checks.empty'))));
  },
});
