/* SPDX-License-Identifier: Apache-2.0 */
/**
 * panel2.js — the second set of folds of the Robot cells panel (0.12 EC.19 / EC.19.2): the real PLC link, a maker's package folder, welding and painting, safety zones
 * and calibration. mountExtras(panelRoot, { api, t, download, studio }) appends the folds to the panel mountPanel made; `api` is that panel's return value.
 * The only page code of these features; the engines are plclink.js, package.js, process.js, zones.js. Text is set as text, never as HTML.
 * Returns { link(), runLink(), deviceWrites, opcua, loadFolder(files), pickRobot(path), weld(o), paint(o), zones(), checkZones(), fit(), unmount() } for tests.
 */
import { signalWiring } from './plcio.js';
import { parseProgram, analyzeProgram } from './program.js';
import { ModbusClient, loopbackPipe, plcServer, runWithLink, linkWiring, studioPipe } from './plclink.js';
import { readPackage, loadPackageCell } from './package.js';
import { weldSeam, paintPatch, THERMAL_EFFICIENCY } from './process.js';
import { makeZone, checkZones, separationDistance, stopDistance, fitRigid, applyCalibration } from './zones.js';
import { SAMPLE_PLC } from './sample.js';
import { mountDeviceWrites, mountOpcUa } from './panel3.js';

function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'className') n.className = v; else if (k.startsWith('on')) n[k] = v; else if (v !== false && v !== null && v !== undefined) n.setAttribute(k, v === true ? '' : String(v)); }
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) n.append(c);
  if (tag === 'select' || tag === 'textarea' || (tag === 'input' && !/^(checkbox|radio|range|file|color|hidden|button|submit)$/.test(n.type))) n.classList.add('field-cc');
  return n;
}
const f3 = (v) => (Number.isFinite(v) ? String(+v.toFixed(3)) : '');
const nums = (s) => String(s).trim().split(/[\s,;]+/).filter(Boolean).map(Number);

export function mountExtras(root, { api, t, download = () => {}, studio = null }) {
  const out = (id) => el('div', { 'data-robotcell2': id });
  const fold = (id, ...kids) => el('details', { 'data-robotcell-sec': id }, el('summary', {}, el('span', {}, t('robotcell.sec.' + id)), el('i', { className: 'bi bi-chevron-right', 'aria-hidden': 'true' })), ...kids);
  const note = (key, cls = '') => el('p', { className: 'robotcell-note ' + cls }, t(key));
  // i18n-ignore: CSS class names of the icon font
  const btn = (id, label, onclick, icon) => el('button', { type: 'button', className: 'btn-line btn-xs-cc', 'data-robotcell-act': id, onclick }, icon ? el('i', { className: 'bi bi-' + icon + ' me-1', 'aria-hidden': 'true' }) : null, label);
  const field = (id, key, value, type = 'number', cls = 'robotcell-num') => { const i = el('input', { type, step: 'any', value, className: cls, 'aria-label': t(key), 'data-robotcell2-in': id }); return [el('label', { className: 'robotcell-note' }, t(key)), i]; };
  const inputs = {};
  const F = (id, key, value, type, cls) => { const [l, i] = field(id, key, value, type, cls); inputs[id] = i; return el('span', { className: 'd-inline-flex align-items-center gap-1' }, l, i); };
  const sel = (id, key, options, value) => { const s = el('select', { 'aria-label': t(key), 'data-robotcell2-in': id }, ...options.map(([v, label]) => el('option', { value: v, selected: v === value }, label))); inputs[id] = s; return el('span', { className: 'd-inline-flex align-items-center gap-1' }, el('label', { className: 'robotcell-note' }, t(key)), s); };
  const table = (head, rows, id) => el('div', { className: 'robotcell-scroll' }, el('table', { className: 'robotcell-table', 'data-robotcell2-table': id }, el('thead', {}, el('tr', {}, ...head.map((h) => el('th', {}, h)))), el('tbody', {}, ...rows.map((r) => el('tr', {}, ...r.map((c) => el('td', {}, String(c))))))));
  const problems = (list) => list.map((p) => el('p', { className: 'robotcell-note ' + (p.severity === 'error' ? 'robotcell-err' : p.severity === 'warning' ? 'robotcell-warn' : ''), 'data-robotcell-problem': p.code }, p.text));

  // ---- the PLC link -------------------------------------------------------------------------------------------------------------------------------
  const linkOut = out('link-result'), wiringOut = out('link-wiring');
  const plcTa = el('textarea', { rows: 5, spellcheck: 'false', 'aria-label': t('robotcell.link.plc'), 'data-robotcell2-in': 'link-plc' }, SAMPLE_PLC);
  const allow = el('input', { type: 'checkbox', 'data-robotcell2-in': 'link-allow', id: 'rc2-allow' });
  let lastLink = null;
  const prepare = () => { let an = api.analysis(); if (!an) an = api.analyze(); return { cell: api.cell(), an, prog: parseProgram(api.program(), api.cell()) }; };
  function drawWiring() {
    const { prog } = prepare(), rows = linkWiring(prog.steps, { outBase: +inputs.outBase.value, inBase: +inputs.inBase.value });
    wiringOut.replaceChildren(rows.length ? table([t('robotcell.link.signal'), t('robotcell.link.dir'), t('robotcell.link.fc'), t('robotcell.link.addr')], rows.map((r) => [r.signal, r.direction, r.fc, r.address]), 'link-wiring') : note('robotcell.plc.nosignals'));
    return rows;
  }
  async function runLink() {
    const { an, prog } = prepare(), opts = { allowWrite: allow.checked, outBase: +inputs.outBase.value, inBase: +inputs.inBase.value, pollMs: Math.max(1, +inputs.poll.value || 20) };
    let client, tick = null, srv = null;
    if (inputs.mode.value === 'standin') {
      srv = plcServer(plcTa.value, prog.steps, { outBase: opts.outBase, inBase: opts.inBase, cycleMs: 10 });
      if (!srv.server) { linkOut.replaceChildren(el('p', { className: 'robotcell-err' }, t('robotcell.plc.bad')), ...problems(srv.problems)); return null; }
      client = new ModbusClient(loopbackPipe(srv.server), { timeoutMs: 300 }); tick = (ms) => srv.advance(ms);
    } else {
      let pipe; try { pipe = await studioPipe((studio || (typeof window !== 'undefined' ? window.cadcraftDesktop : null) || {}).liveNet, { host: inputs.host.value.trim(), port: +inputs.port.value || 502 }); } catch (e) { linkOut.replaceChildren(el('p', { className: 'robotcell-err', 'data-robotcell2': 'link-verdict' }, e.message)); lastLink = { ok: false, problems: [{ code: 'bridge', text: e.message }] }; return lastLink; }
      client = new ModbusClient(pipe, { unit: +inputs.unit.value || 1, timeoutMs: 3000 });
    }
    const r = await runWithLink(prog, an, client, { ...opts, tick, realtime: inputs.mode.value !== 'standin' });
    await client.close(); lastLink = { ...r, writesSeen: srv ? srv.server.writes.length : null };
    linkOut.replaceChildren(
      el('p', { className: r.ok ? 'robotcell-ok' : 'robotcell-err', 'data-robotcell2': 'link-verdict' }, r.ok ? t('robotcell.link.done', { time: f3(r.time), bare: f3(an.cycleTime), writes: r.writes, reads: r.reads }) : t('robotcell.link.stopped')), ...problems(r.problems),
      el('p', { className: 'robotcell-note' }, t('robotcell.link.events', { list: r.events.map((e) => f3(e.t) + ' s ' + e.signal + ' ' + (e.value ? 'on' : 'off')).join(', ') })));
    api.say(r.ok ? t('robotcell.link.done', { time: f3(r.time), bare: f3(an.cycleTime), writes: r.writes, reads: r.reads }) : t('robotcell.link.stopped'));
    return lastLink;
  }
  const linkFold = fold('link', note('robotcell.link.help'),
    el('div', { className: 'robotcell-row' }, sel('mode', 'robotcell.link.mode', [['standin', t('robotcell.link.standin')], ['studio', t('robotcell.link.studio')]], 'standin'), F('host', 'robotcell.link.host', '192.168.0.10', 'text', 'robotcell-host'), F('port', 'robotcell.link.port', 502), F('unit', 'robotcell.link.unit', 1)),
    el('div', { className: 'robotcell-row' }, F('outBase', 'robotcell.link.outbase', 0), F('inBase', 'robotcell.link.inbase', 100), F('poll', 'robotcell.link.poll', 20)),
    el('label', {}, t('robotcell.link.plc')), plcTa, wiringOut,
    el('div', { className: 'robotcell-row' }, allow, el('label', { for: 'rc2-allow' }, t('robotcell.link.allow')), btn('link-run', t('robotcell.link.run'), () => { runLink(); }, 'play-fill'), btn('link-table', t('robotcell.link.table'), drawWiring, 'list-ul')),
    linkOut, note('robotcell.link.gate', 'robotcell-warn'));
  // 0.12 EC.19 round 3: Studio's per-device write permission, and OPC UA next to Modbus
  const dw = mountDeviceWrites({ el, t, studio, defaults: { host: inputs.host.value, port: 502 } });
  const opc = mountOpcUa({ el, t, studio, allow, defaults: { host: inputs.host.value } });
  linkFold.append(dw.node, opc.node);

  // ---- a maker's package folder --------------------------------------------------------------------------------------------------------------------
  const pkgOut = out('pkg-result'); let folder = null;
  function loadFolder(files) {
    folder = files instanceof Map ? files : new Map(Object.entries(files)); const p = readPackage(folder);
    const rows = p.robots.map((r) => [r.file, r.xacro ? t('robotcell.pkg.xacro') : r.name || '', r.joints, r.meshes.filter((m) => m.found).length + ' / ' + r.meshes.length]);
    pkgOut.replaceChildren(p.robots.length ? table([t('robotcell.pkg.file'), t('robotcell.pkg.robot'), t('robotcell.col.joint'), t('robotcell.pkg.meshes')], rows, 'pkg-robots') : null,
      ...p.robots.filter((r) => !r.xacro && r.name).map((r) => btn('pkg-load', t('robotcell.pkg.load', { file: r.file }), () => pickRobot(r.file), 'box-arrow-in-down')), ...problems(p.problems));
    return p;
  }
  function pickRobot(path) {
    const r = loadPackageCell(folder, path);
    if (!r.cell) { pkgOut.append(...problems(r.problems)); return r; }
    api.useCell(r.cell, r.problems, r.cell.robot.name); drawWiring(); return r;
  }
  const picker = el('input', { type: 'file', multiple: true, webkitdirectory: true, 'data-robotcell2-in': 'pkg-files', onchange: async (e) => {
    const m = new Map(); for (const f of e.target.files) m.set(f.webkitRelativePath || f.name, /\.(urdf|xacro|xml|yaml|yml|obj)$/i.test(f.name) ? await f.text() : new Uint8Array(await f.arrayBuffer())); loadFolder(m); } });
  const pkgFold = fold('pkg', note('robotcell.pkg.help'), el('div', { className: 'robotcell-row' }, el('label', { className: 'btn-line btn-xs-cc mb-0' }, el('i', { className: 'bi bi-folder2-open me-1', 'aria-hidden': 'true' }), t('robotcell.pkg.open'), picker)), pkgOut, note('robotcell.pkg.limits'));

  // ---- welding and painting -------------------------------------------------------------------------------------------------------------------------
  const procOut = out('process-result'), pic = el('canvas', { width: 240, height: 160, className: 'robotcell-pic', 'data-robotcell2': 'paint-pic', role: 'img', 'aria-label': t('robotcell.proc.pic') });
  const seamTa = el('textarea', { rows: 3, spellcheck: 'false', 'aria-label': t('robotcell.proc.seam'), 'data-robotcell2-in': 'seam' }, '0.50 -0.05 0.30\n0.50 0.05 0.30');
  let lastProc = null;
  function weld(o) {
    const pts = (o && o.points) || seamTa.value.split(/\n/).map(nums).filter((v) => v.length === 3);
    const r = weldSeam({ points: pts, speed: +inputs.wspeed.value, workAngle: +inputs.wwork.value, travelAngle: +inputs.wtravel.value, standoff: +inputs.wstand.value, arc: { volts: +inputs.wvolts.value, amps: +inputs.wamps.value, process: inputs.wproc.value } });
    lastProc = r;
    procOut.replaceChildren(...(r.ok ? [el('p', { className: 'robotcell-ok', 'data-robotcell2': 'weld-verdict' }, t('robotcell.proc.weld.done', { len: f3(r.length * 1000), time: f3(r.arcTime), heat: r.heatInput.toFixed(3) })), note('robotcell.proc.weld.k')] : []), ...problems(r.problems));
    if (r.ok) { api.appendProgram(r.text); api.say(t('robotcell.proc.added')); }
    return r;
  }
  function paint(o) {
    const g = (k) => +inputs[k].value, r = paintPatch({ centre: [g('pcx'), g('pcy'), g('pcz')], normal: [0, 0, 1], width: g('pw'), height: g('ph'), strokeAxis: +inputs.paxis.value, gun: { fan: g('pfan') / 1000, flow: g('pflow') * 1e-6, efficiency: g('peff'), standoff: g('pstand') / 1000 }, speed: g('pspeed'), overlap: g('pover'), grid: 0.01, ...(o || {}) });
    lastProc = r;
    if (!r.ok) { procOut.replaceChildren(...problems(r.problems)); return r; }
    const c = r.coverage, ctx = pic.getContext('2d'), img = ctx.createImageData(c.nx, c.ny), top = Math.max(c.max, 1e-12);
    for (let i = 0; i < c.grid.length; i++) { const v = Math.min(1, c.grid[i] / top), k = i * 4, row = Math.floor(i / c.nx), col = i % c.nx, j = ((c.ny - 1 - row) * c.nx + col) * 4; img.data[j] = 40 + 200 * v; img.data[j + 1] = 60 + 140 * v; img.data[j + 2] = 190 - 150 * v; img.data[j + 3] = 255; void k; }
    const off = document.createElement('canvas'); off.width = c.nx; off.height = c.ny; off.getContext('2d').putImageData(img, 0, 0); ctx.imageSmoothingEnabled = false; ctx.clearRect(0, 0, pic.width, pic.height); ctx.drawImage(off, 0, 0, pic.width, pic.height);
    procOut.replaceChildren(el('p', { className: 'robotcell-ok', 'data-robotcell2': 'paint-verdict' }, t('robotcell.proc.paint.done', { n: r.strokes.length, time: f3(r.time), mean: f3(c.mean * 1e6), min: f3(c.min * 1e6), max: f3(c.max * 1e6), over: f3((1 - c.onPatchShare) * 100) })), ...problems(r.problems), pic, note('robotcell.proc.paint.k'));
    api.appendProgram(r.text); api.say(t('robotcell.proc.added'));
    return r;
  }
  const procFold = fold('proc', note('robotcell.proc.help'),
    el('h6', {}, t('robotcell.proc.weld')), el('label', {}, t('robotcell.proc.seam')), seamTa,
    el('div', { className: 'robotcell-row' }, F('wspeed', 'robotcell.proc.wspeed', 5), F('wwork', 'robotcell.proc.wwork', 0), F('wtravel', 'robotcell.proc.wtravel', 10), F('wstand', 'robotcell.proc.wstand', 15), F('wvolts', 'robotcell.proc.wvolts', 24), F('wamps', 'robotcell.proc.wamps', 220),
      sel('wproc', 'robotcell.proc.wproc', Object.keys(THERMAL_EFFICIENCY).map((k) => [k, t('robotcell.proc.p.' + k)]), 'mig-mag'), btn('weld', t('robotcell.proc.weld.make'), () => weld(), 'lightning-charge')),
    el('h6', {}, t('robotcell.proc.paint')),
    el('div', { className: 'robotcell-row' }, F('pcx', 'robotcell.proc.pcx', 0.55), F('pcy', 'robotcell.proc.pcy', 0), F('pcz', 'robotcell.proc.pcz', 0.2), F('pw', 'robotcell.proc.pw', 0.3), F('ph', 'robotcell.proc.ph', 0.2), sel('paxis', 'robotcell.proc.paxis', [['0', t('robotcell.proc.axis.w')], ['1', t('robotcell.proc.axis.h')]], '0')),
    el('div', { className: 'robotcell-row' }, F('pfan', 'robotcell.proc.pfan', 100), F('pflow', 'robotcell.proc.pflow', 2), F('peff', 'robotcell.proc.peff', 0.7), F('pstand', 'robotcell.proc.pstand', 150), F('pspeed', 'robotcell.proc.pspeed', 0.5), F('pover', 'robotcell.proc.pover', 0.5), btn('paint', t('robotcell.proc.paint.make'), () => paint(), 'brush')),
    procOut);

  // ---- zones and calibration -------------------------------------------------------------------------------------------------------------------------------
  const zoneBody = el('tbody'), zoneOut = out('zone-result'), zs = []; let zoneNo = 0;
  const drawZones = () => zoneBody.replaceChildren(...zs.map((z) => el('tr', { 'data-robotcell-zone': z.name }, el('td', {}, z.name), el('td', {}, t('robotcell.zone.kind.' + z.kind)), el('td', {}, z.shape), el('td', {}, z.centre.map(f3).join(' ')), el('td', {}, z.shape === 'box' ? z.size.map(f3).join(' x ') : z.shape === 'sphere' ? 'r ' + f3(z.radius) : 'r ' + f3(z.radius) + ' h ' + f3(z.height)),
    el('td', {}, el('button', { type: 'button', className: 'robotcell-x', 'aria-label': t('robotcell.zone.remove'), onclick: () => { zs.splice(zs.indexOf(z), 1); drawZones(); } }, el('i', { className: 'bi bi-x', 'aria-hidden': 'true' }))))));
  function addZone(o) {
    const z = makeZone({ name: o.name || 'zone' + ++zoneNo, ...o }); zs.push(z); drawZones(); return z;
  }
  const zoneAdd = () => { const g = (k) => +inputs[k].value, shape = inputs.zshape.value; addZone({ kind: inputs.zkind.value, shape, centre: [g('zx'), g('zy'), g('zz')], size: [g('zsx'), g('zsy'), g('zsz')], radius: g('zr'), height: g('zh'), limit: g('zlimit') }); };
  function runZones() {
    const { cell, an } = prepare(), r = checkZones(cell, an, zs);
    zoneOut.replaceChildren(el('p', { className: r.ok ? 'robotcell-ok' : 'robotcell-err', 'data-robotcell2': 'zone-verdict' }, zs.length ? (r.ok ? t('robotcell.zone.clear', { n: zs.length }) : t('robotcell.zone.found', { n: r.problems.length })) : t('robotcell.zone.none')), ...problems(r.problems));
    const S = separationDistance({ approach: +inputs.sk.value, reaction: +inputs.st1.value, stop: +inputs.st2.value, intrusion: +inputs.sc.value });
    zoneOut.append(el('p', { className: 'robotcell-note', 'data-robotcell2': 'separation' }, t('robotcell.zone.sep', { s: f3(S), stop: f3(stopDistance(cell, cell.tcp.v)) })));
    return r;
  }
  const fitTa = el('textarea', { rows: 4, spellcheck: 'false', 'aria-label': t('robotcell.cal.points'), 'data-robotcell2-in': 'cal-points' }, ''), calOut = out('cal-result'); let lastFit = null;
  function fit() {
    const rows = fitTa.value.split(/\n/).map(nums).filter((v) => v.length === 6), r = fitRigid(rows.map((v) => v.slice(0, 3)), rows.map((v) => v.slice(3)));
    lastFit = r;
    if (!r.ok) { calOut.replaceChildren(el('p', { className: 'robotcell-err' }, t('robotcell.cal.few'))); return r; }
    calOut.replaceChildren(el('p', { className: 'robotcell-ok', 'data-robotcell2': 'cal-verdict' }, t('robotcell.cal.done', { x: f3(r.p[0] * 1000), y: f3(r.p[1] * 1000), z: f3(r.p[2] * 1000), rms: f3(r.rms * 1000), max: f3(Math.max(...r.errors) * 1000) })),
      btn('cal-apply', t('robotcell.cal.apply'), () => { applyCalibration(api.cell(), { R: r.R, p: r.p }); api.analyze(); api.say(t('robotcell.cal.applied')); }, 'check2'));
    return r;
  }
  const zoneFold = fold('zones', note('robotcell.zone.help'),
    el('div', { className: 'robotcell-scroll' }, el('table', { className: 'robotcell-table', 'data-robotcell2-table': 'zones' }, el('thead', {}, el('tr', {}, ...['name', 'kind', 'shape', 'centre', 'size', ''].map((k) => el('th', {}, k ? t('robotcell.zone.col.' + k) : '')))), zoneBody)),
    el('div', { className: 'robotcell-row' }, sel('zkind', 'robotcell.zone.col.kind', [['keepout', t('robotcell.zone.kind.keepout')], ['speed', t('robotcell.zone.kind.speed')]], 'keepout'), sel('zshape', 'robotcell.zone.col.shape', [['box', 'box'], ['cylinder', 'cylinder'], ['sphere', 'sphere']], 'box'),
      F('zx', 'robotcell.zone.x', 0.3), F('zy', 'robotcell.zone.y', 0), F('zz', 'robotcell.zone.z', 0.5), F('zsx', 'robotcell.zone.sx', 0.5), F('zsy', 'robotcell.zone.sy', 0.5), F('zsz', 'robotcell.zone.sz', 0.5), F('zr', 'robotcell.zone.r', 0.3), F('zh', 'robotcell.zone.h', 1), F('zlimit', 'robotcell.zone.limit', 0.25), btn('zone-add', t('robotcell.zone.add'), zoneAdd, 'plus-lg')),
    el('div', { className: 'robotcell-row' }, F('sk', 'robotcell.zone.k', 1.6), F('st1', 'robotcell.zone.t1', 0.1), F('st2', 'robotcell.zone.t2', 0.3), F('sc', 'robotcell.zone.c', 0.2), btn('zone-run', t('robotcell.zone.run'), runZones, 'shield-check')),
    zoneOut, note('robotcell.zone.sepnote', 'robotcell-warn'),
    el('h6', {}, t('robotcell.cal.title')), note('robotcell.cal.help'), fitTa, el('div', { className: 'robotcell-row' }, btn('cal-fit', t('robotcell.cal.fit'), fit, 'rulers')), calOut, note('robotcell.cal.limits'));

  const aid = root.querySelector(':scope > p.robotcell-note:last-child'), folds = [linkFold, pkgFold, procFold, zoneFold];
  if (aid) aid.before(...folds); else root.append(...folds);
  drawWiring();
  return { link: () => lastLink, runLink, deviceWrites: dw, opcua: opc, loadFolder, pickRobot, weld, paint, zones: () => zs, addZone, checkZones: runZones, fit, process: () => lastProc, wiring: drawWiring, unmount() { folds.forEach((f) => f.remove()); } };
}
void signalWiring; void analyzeProgram;
