/* SPDX-License-Identifier: Apache-2.0 */
/**
 * panel2.js — the second set of folds of the PLC programming panel (0.12 EC.18.2): download to the soft PLC, control room, process control, plant network, drive sizing and
 * G-code. mountExtras(root, { api, t, download }) appends them to the panel mountPanel made (`api` is its return value). Text is set as text, never as HTML (the one SVG the
 * control room draws comes from scada.js, which escapes every name, and is put in through a parsed document, never innerHTML on page text).
 * Returns { target, downloadNow(), ... } for the tests; see the bottom.
 */
import { buildPackage, checkPackage, SoftTarget } from './download.js';
import { Scada, alarmsCsv } from './scada.js';
import { engineerObjects, OBJECT_TYPES, checkRecipe, applyRecipe, runBatch, RedundantPair } from './batch.js';
import { planNetwork, netCsv } from './netplan.js';
import { sizeMove, bestRatio, screwInertia, parseMotorTable, pickMotors } from './drive.js';
import { parseGcode, estimate, SimController, streamProgram } from './gcode.js';

function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'className') n.className = v; else if (k.startsWith('on')) n[k] = v; else if (v !== false && v !== null && v !== undefined) n.setAttribute(k, v === true ? '' : String(v)); }
  if (tag === 'select' || tag === 'textarea' || (tag === 'input' && !/^(checkbox|radio|range|file|color|hidden|button|submit)$/.test(n.getAttribute('type') || 'text'))) n.classList.add('field-cc');   // the site's field look
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) n.append(c);
  return n;
}
const f3 = (v) => (Number.isFinite(v) ? String(+v.toFixed(3)) : '');
const num = (v) => (v === '' || v === undefined ? undefined : Number(v));

export const SAMPLE_NET = 'node PLC plc\nnode SW1 switch\nnode IO1 io\nnode Drive1 drive\nnode HMI hmi\nlink PLC SW1 100 30\nlink SW1 IO1 100 60\nlink SW1 Drive1 100 20\nlink SW1 HMI 100 40\nflow PLC IO1 64 2\nflow PLC Drive1 128 1\nflow HMI PLC 1200 100';
export const SAMPLE_GCODE = 'G21 G90\nM3 S8000\nG0 X5 Y5 Z5\nG1 Z-1 F150\nG1 X45 F400\nG2 X55 Y-5 I0 J-10\nG1 X5 Y-5\nG3 X5 Y5 I0 J5\nG0 Z5\nM5\nM30';
export const SAMPLE_MOTORS = '# an example table of made-up motors: use your own\nname,rated_torque_Nm,peak_torque_Nm,max_speed_rpm,inertia_kgm2\nExample S,0.32,0.95,6000,0.00003\nExample M,1.3,3.9,4500,0.00012\nExample L,3.2,9.6,3500,0.00055';
export const SAMPLE_RECIPE = { name: 'Warm-up', parameters: [{ name: 'target', path: 'Main.SP', min: 0, max: 100, value: 50, unit: 'C' }], phases: [{ name: 'heat', set: { target: 50 }, until: { path: 'Main.T', op: '>', value: 45 }, timeout: 5000 }, { name: 'hold', set: {}, until: { time: 200 } }] };

export function mountExtras(root, { api, t, download = () => {} }) {
  const out = (id) => el('div', { 'data-plcprog2': id });
  const fold = (id, ...kids) => el('details', { 'data-plcprog-sec': id }, el('summary', {}, el('span', {}, t('plcprog.sec.' + id)), el('i', { className: 'bi bi-chevron-right', 'aria-hidden': 'true' })), ...kids);
  const note = (key, cls = '') => el('p', { className: 'plcprog-note ' + cls }, t(key));
  const btn = (id, label, onclick, icon) => el('button', { type: 'button', className: 'btn-line btn-xs-cc' + (/(^|-)stop$/.test(id) ? ' btn-danger' : ''), 'data-plcprog-act': id, onclick }, icon ? el('i', { className: 'bi bi-' + icon + ' me-1', 'aria-hidden': 'true' }) : null, label); // i18n-ignore: icon class names
  const inputs = {};
  const F = (id, key, value, type = 'number') => { const i = el('input', { type, step: 'any', value, className: 'plcprog-num', 'aria-label': t(key), 'data-plcprog2-in': id }); inputs[id] = i; return el('span', { className: 'd-inline-flex align-items-center gap-1' }, el('label', { className: 'plcprog-note' }, t(key)), i); };
  const area = (id, key, value, rows = 6) => { const a = el('textarea', { rows, spellcheck: 'false', 'aria-label': t(key), 'data-plcprog2-in': id }, value); inputs[id] = a; return [el('label', {}, t(key)), a]; };
  const table = (head, rows, id) => el('div', { className: 'plcprog-scroll' }, el('table', { className: 'plcprog-table', 'data-plcprog2-table': id }, el('thead', {}, el('tr', {}, ...head.map((h) => el('th', {}, h)))), el('tbody', {}, ...rows.map((r) => el('tr', {}, ...r.map((c) => el('td', {}, c instanceof Node ? c : String(c))))))));
  const problems = (list) => list.map((p) => el('p', { className: 'plcprog-note ' + (p.severity === 'error' ? 'plcprog-err' : p.severity === 'warning' ? 'plcprog-warn' : ''), 'data-plcprog-problem': p.code }, p.text));
  const target = new SoftTarget({ name: t('plcprog.dl.name') });

  // ---- download -------------------------------------------------------------------------------------------------------------------------------------------
  const dlOut = out('dl-result'), dlState = el('p', { className: 'plcprog-note', 'data-plcprog2': 'dl-state' }); let lastPkg = null;
  const drawTarget = () => { dlState.textContent = t('plcprog.dl.state', { name: target.name, state: t('plcprog.dl.s.' + target.state), loaded: target.pkg ? target.pkg.name : t('plcprog.none') }); };
  function pack() { const m = api.model(), pkg = buildPackage(m); lastPkg = pkg; return pkg; }
  function downloadNow() {
    const pkg = pack(), cp = checkPackage(pkg); if (cp.length) { dlOut.replaceChildren(...problems(cp)); return { ok: false, problems: cp }; }
    target.stop(); const r = target.download(pkg, { mode: inputs.dlwarm.checked ? 'warm' : 'cold' }); drawTarget();
    dlOut.replaceChildren(el('p', { className: r.ok ? 'plcprog-ok' : 'plcprog-err', 'data-plcprog2': 'dl-verdict' }, r.ok ? t('plcprog.dl.done', { name: pkg.name, units: pkg.manifest.units.length, crc: pkg.checksum }) : t('plcprog.dl.failed')), ...problems(r.problems || []));
    if (r.ok) api.say(t('plcprog.dl.done', { name: pkg.name, units: pkg.manifest.units.length, crc: pkg.checksum })); return r;
  }
  const dlStart = () => { const r = target.start(); drawTarget(); return r; }, dlStop = () => { target.stop(); drawTarget(); };
  function dlRun(n = 100) { target.step(n); drawTarget(); dlOut.replaceChildren(el('p', { className: 'plcprog-note', 'data-plcprog2': 'dl-values' }, t('plcprog.dl.values', { list: target.ctl ? target.ctl.tags().slice(0, 12).map((x) => x.path + ' = ' + String(target.read(x.path))).join(', ') : '' }))); }
  function dlCompare() { const rows = target.compare(api.model()); dlOut.replaceChildren(table([t('plcprog.dl.unit'), t('plcprog.dl.cmp')], rows.map((r) => [r.unit, t('plcprog.dl.c.' + r.state)]), 'dl-compare')); return rows; }
  function dlChange() { const r = target.onlineChange(pack()); drawTarget(); dlOut.replaceChildren(el('p', { className: r.ok ? 'plcprog-ok' : 'plcprog-err', 'data-plcprog2': 'dl-verdict' }, r.ok ? t('plcprog.dl.changed', { kept: r.kept.length }) : t('plcprog.dl.failed')), ...problems(r.problems || [])); return r; }
  function dlFiles() { const pkg = pack(); download(pkg.name.replace(/[^A-Za-z0-9_-]+/g, '_') + '.project.xml', pkg.files['project.xml'], 'application/xml'); download(pkg.name.replace(/[^A-Za-z0-9_-]+/g, '_') + '.manifest.json', pkg.files['manifest.json'], 'application/json'); return pkg; }
  const dlWarm = el('input', { type: 'checkbox', id: 'pp2-warm', 'data-plcprog2-in': 'dlwarm' }); inputs.dlwarm = dlWarm;
  const dlFold = fold('download', note('plcprog.dl.help'), dlState,
    el('div', { className: 'plcprog-row' }, btn('dl-download', t('plcprog.dl.download'), downloadNow, 'cloud-arrow-down'), dlWarm, el('label', { for: 'pp2-warm' }, t('plcprog.dl.warm')), btn('dl-start', t('plcprog.dl.start'), dlStart, 'play-fill'), btn('dl-stop', t('plcprog.dl.stop'), dlStop, 'stop-fill'), btn('dl-run', t('plcprog.dl.run'), () => dlRun(100), 'skip-forward')),
    el('div', { className: 'plcprog-row' }, btn('dl-change', t('plcprog.dl.change'), dlChange, 'arrow-repeat'), btn('dl-compare', t('plcprog.dl.compare'), dlCompare, 'files'), btn('dl-files', t('plcprog.dl.files'), dlFiles, 'download')), dlOut, note('plcprog.dl.real', 'plcprog-warn'));

  // ---- control room ----------------------------------------------------------------------------------------------------------------------------------------
  const roomOut = out('room-result'), picBox = out('room-screen'); let scada = null, nowMs = 0;
  const tagLines = () => (target.ctl ? target.ctl.tags() : []).map((x) => x.path.replace(/[^A-Za-z0-9_.]/g, '') + ' path=' + x.path + (x.type === 'BOOL' || x.type === 'bool' ? ' rw' : '')).join('\n');
  function parseTags(text) {
    const tags = [], errs = [];
    text.split(/\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).forEach((l, i) => {
      const w = l.split(/\s+/), tag = { name: w[0], alarm: {}, trend: { every: 100, keep: 600 } }; let hasAlarm = false;
      for (const x of w.slice(1)) { const [k, v] = x.split('='); if (x === 'rw') tag.writable = true; else if (k === 'path') tag.path = v; else if (k === 'unit') tag.unit = v; else if (k === 'min' || k === 'max') tag[k] = Number(v); else if (['h', 'hh', 'l', 'll'].includes(k)) { tag.alarm[k] = Number(v); hasAlarm = true; } else if (k === 'db') tag.alarm.deadband = Number(v); else if (k === 'delay') tag.alarm.onDelay = Number(v); else errs.push({ code: 'room.word', severity: 'warning', text: 'Line ' + (i + 1) + ': "' + x + '" is not understood.' }); } // i18n-ignore: keywords of a text format the person types
      if (!tag.path) { errs.push({ code: 'room.path', severity: 'error', text: 'Line ' + (i + 1) + ': ' + w[0] + ' needs path=…' }); return; }
      if (!hasAlarm) delete tag.alarm; tags.push(tag);
    });
    return { tags, errs };
  }
  function screenOf(tags) { let y = 10; const items = []; for (const x of tags) { const v = target.read(x.path); if (typeof v === 'boolean') items.push({ type: 'lamp', tag: x.name, x: 10, y, label: x.name }); else { items.push({ type: 'bar', tag: x.name, x: 10, y, w: 120, h: 20, label: x.name }); items.push({ type: 'trend', tag: x.name, x: 150, y, w: 120, h: 20, label: '' }); } y += 28; } return [{ name: 'Overview', items }]; }
  function roomStart() {
    if (target.state === 'empty') downloadNow(); if (target.state === 'stopped') dlStart();
    const { tags, errs } = parseTags(inputs.roomtags.value); scada = new Scada({ tags, screens: [] }); scada.screens = screenOf(tags); scada.bind({ read: (p) => target.read(p), write: (p, v) => target.write(p, v) }); nowMs = 0;
    drawRoom(errs); return scada;
  }
  function roomRun(ms = 1000) { if (!scada) roomStart(); for (let i = 0; i < ms / 100; i++) { target.step(10); nowMs += 100; scada.poll(nowMs); } drawRoom([]); return scada; }
  function drawRoom(errs) {
    const al = scada.alarms();
    roomOut.replaceChildren(...problems(errs),
      table([t('plcprog.room.tag'), t('plcprog.room.value'), t('plcprog.room.quality')], [...scada.tags.values()].map((x) => [x.name, x.value === undefined ? '--' : String(typeof x.value === 'number' ? +x.value.toFixed(3) : x.value), x.quality]), 'room-tags'),
      el('h6', {}, t('plcprog.room.alarms')), al.length ? table([t('plcprog.room.tag'), t('plcprog.room.level'), t('plcprog.room.state'), t('plcprog.room.value'), ''], al.map((a) => [a.tag, a.level, t('plcprog.room.s.' + a.state), a.value, btn('room-ack-' + a.tag, t('plcprog.room.ack'), () => { scada.ack(a.tag); drawRoom([]); })]), 'room-alarms') : note('plcprog.room.noalarms'));
    const svg = scada.screens[0] && scada.svg('Overview'); picBox.replaceChildren();
    if (svg) { const doc = new DOMParser().parseFromString(svg, 'image/svg+xml'); if (!doc.querySelector('parsererror')) picBox.append(document.importNode(doc.documentElement, true)); }
  }
  const roomFold = fold('room', note('plcprog.room.help'), ...area('roomtags', 'plcprog.room.tags', '# name path=Program.Variable [unit=…] [min=…] [max=…] [h=… hh=… l=… ll=… db=… delay=…] [rw]\n', 5),
    el('div', { className: 'plcprog-row' }, btn('room-fill', t('plcprog.room.fill'), () => { if (target.state === 'empty') downloadNow(); inputs.roomtags.value = tagLines(); }, 'list-ul'), btn('room-start', t('plcprog.room.start'), roomStart, 'play-fill'), btn('room-run', t('plcprog.room.run'), () => roomRun(1000), 'skip-forward'),
      btn('room-csv', t('plcprog.room.csv'), () => { if (scada) download('alarms.csv', alarmsCsv(scada.events), 'text/csv'); }, 'download')), roomOut, picBox, note('plcprog.room.limits', 'plcprog-warn'));

  // ---- process control ----------------------------------------------------------------------------------------------------------------------------------------
  const procOut = out('proc-result');
  function addObjects() {
    const list = inputs.objects.value.split(/\n/).map((l) => l.trim().split(/\s+/)).filter((w) => w[0]).map(([type, name]) => ({ type, name })), r = engineerObjects(list);
    if (r.problems.length && !r.count) { procOut.replaceChildren(...problems(r.problems)); return r; }
    const m = api.model(); for (const u of r.units) { const i = m.units.findIndex((x) => x.name === u.name); if (i >= 0) m.units[i] = u; else m.units.push(u); }
    api.setModel(m); procOut.replaceChildren(el('p', { className: 'plcprog-ok', 'data-plcprog2': 'proc-verdict' }, t('plcprog.proc.added', { n: r.count, tags: r.tags.length })), ...problems(r.problems)); return r;
  }
  function recipeOf() { try { return { recipe: JSON.parse(inputs.recipe.value) }; } catch (e) { return { error: e.message }; } }
  function recipeDo(what) {
    const { recipe, error } = recipeOf(); if (error) { procOut.replaceChildren(el('p', { className: 'plcprog-err' }, t('plcprog.proc.json', { why: error }))); return null; }
    let r;
    if (what === 'check') { const p = checkRecipe(recipe); r = { ok: !p.length, problems: p }; }
    else { if (target.state === 'empty') downloadNow(); if (target.state === 'stopped') dlStart(); r = what === 'apply' ? applyRecipe(recipe, target.ctl) : runBatch(recipe, target.ctl); }
    procOut.replaceChildren(el('p', { className: r.ok ? 'plcprog-ok' : 'plcprog-err', 'data-plcprog2': 'recipe-verdict' }, r.ok ? t('plcprog.proc.ok.' + what, { time: f3((r.time || 0) / 1000) }) : t('plcprog.proc.bad')), ...problems(r.problems || []), ...(r.log ? [table([t('plcprog.proc.time'), t('plcprog.proc.phase'), t('plcprog.proc.event')], r.log.map((x) => [x.t, x.phase, x.event]), 'recipe-log')] : [])); return r;
  }
  let pair = null;
  function pairRun() {
    const m = api.model(), watch = inputs.watch.value.trim(); pair = new RedundantPair(m, { missLimit: Math.max(1, +inputs.miss.value || 3) });
    for (let i = 0; i < 50; i++) pair.step(); const before = pair.read(watch); pair.fail('A'); for (let i = 0; i < 20; i++) pair.step(); const after = pair.read(watch);
    procOut.replaceChildren(el('p', { className: pair.active === 'B' ? 'plcprog-ok' : 'plcprog-err', 'data-plcprog2': 'pair-verdict' }, t('plcprog.proc.pair', { active: pair.active, cycles: pair.switchover ? pair.switchover.cycles : '--', before: String(before), after: String(after) })), el('p', { className: 'plcprog-note' }, pair.log.map((x) => x.cycle + ': ' + x.event).join('; '))); return pair;
  }
  const procFold = fold('process', note('plcprog.proc.help'),
    // i18n-ignore: the example lines are in the text format the person types (a kind, then a name)
    el('h6', {}, t('plcprog.proc.objects')), ...area('objects', 'plcprog.proc.objlist', 'Motor Pump1\nValve Inlet', 3), el('p', { className: 'plcprog-note' }, t('plcprog.proc.types', { list: Object.keys(OBJECT_TYPES).join(', ') })), el('div', { className: 'plcprog-row' }, btn('proc-objects', t('plcprog.proc.addobj'), addObjects, 'plus-square')),
    el('h6', {}, t('plcprog.proc.recipe')), ...area('recipe', 'plcprog.proc.recipejson', JSON.stringify(SAMPLE_RECIPE, null, 1), 8), el('div', { className: 'plcprog-row' }, btn('recipe-check', t('plcprog.proc.check'), () => recipeDo('check'), 'check2'), btn('recipe-apply', t('plcprog.proc.apply'), () => recipeDo('apply'), 'sliders'), btn('recipe-run', t('plcprog.proc.runbatch'), () => recipeDo('run'), 'play-fill')),
    el('h6', {}, t('plcprog.proc.redundancy')), el('div', { className: 'plcprog-row' }, F('watch', 'plcprog.proc.watch', 'Main.n', 'text'), F('miss', 'plcprog.proc.miss', 3), btn('pair-run', t('plcprog.proc.pairrun'), pairRun, 'diagram-2')), procOut, note('plcprog.proc.limits', 'plcprog-warn'));

  // ---- network --------------------------------------------------------------------------------------------------------------------------------------------------
  const netOut = out('net-result'); let lastNet = null;
  function parseNet(text) {
    const nodes = [], links = [], flows = [], errs = [];
    text.split(/\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).forEach((l, i) => { const w = l.split(/\s+/), bad = (m) => errs.push({ code: 'net.line', severity: 'error', text: 'Line ' + (i + 1) + ': ' + m });
      if (w[0] === 'node' && w[1]) nodes.push({ name: w[1], kind: w[2] || 'io' }); else if (w[0] === 'link' && w[2]) links.push({ a: w[1], b: w[2], speed: num(w[3]) || 100, length: num(w[4]) ?? 10, medium: w[5] || 'copper' }); else if (w[0] === 'flow' && w[2] && num(w[3]) > 0 && num(w[4]) > 0) flows.push({ from: w[1], to: w[2], bytes: num(w[3]), everyMs: num(w[4]) }); else bad('node NAME kind · link A B speed length [medium] · flow FROM TO bytes everyMs.'); }); // i18n-ignore: keywords of a text format the person types
    return { nodes, links, flows, errs };
  }
  function netPlan() {
    const { nodes, links, flows, errs } = parseNet(inputs.net.value), r = planNetwork({ nodes, links, flows, options: { ring: inputs.ring.checked } }); lastNet = r;
    netOut.replaceChildren(...problems(errs), table([t('plcprog.net.link'), t('plcprog.net.speed'), t('plcprog.net.load'), t('plcprog.net.flows')], r.links.map((l) => [l.a + ' - ' + l.b + (l.blocked ? ' (' + t('plcprog.net.blocked') + ')' : ''), l.speed, f3(l.load * 100), l.flows.length]), 'net-links'),
      table([t('plcprog.net.flow'), t('plcprog.net.path'), t('plcprog.net.latency'), t('plcprog.net.headroom')], r.flows.map((f) => [f.name, f.ok ? f.path.join(', ') : '--', f.ok ? f3(f.latencyUs) : '', f.ok ? f3(f.headroom) : '']), 'net-flows'), ...problems(r.problems),
      !r.problems.some((p) => p.severity === 'error') ? el('p', { className: 'plcprog-ok', 'data-plcprog2': 'net-verdict' }, t('plcprog.net.ok')) : el('p', { className: 'plcprog-err', 'data-plcprog2': 'net-verdict' }, t('plcprog.net.bad')));
    return r;
  }
  const ring = el('input', { type: 'checkbox', id: 'pp2-ring' }); inputs.ring = ring;
  const netFold = fold('network', note('plcprog.net.help'), ...area('net', 'plcprog.net.text', SAMPLE_NET, 9), el('div', { className: 'plcprog-row' }, ring, el('label', { for: 'pp2-ring' }, t('plcprog.net.ring')), btn('net-plan', t('plcprog.net.plan'), netPlan, 'diagram-3'), btn('net-csv', t('plcprog.net.csv'), () => { if (!lastNet) netPlan(); download('network-load.csv', netCsv(lastNet), 'text/csv'); }, 'download')), netOut, note('plcprog.net.limits', 'plcprog-warn'));

  // ---- drives --------------------------------------------------------------------------------------------------------------------------------------------------------
  const driveOut = out('drive-result');
  function driveSize() {
    const g = (k) => +inputs[k].value, JL = inputs.dmass.value ? screwInertia(g('dmass'), g('dlead') / 1000) + g('djl') : g('djl');
    const spec = { JL, ratio: g('dratio'), angle: g('dangle') * Math.PI / 180, time: g('dtime'), accelFraction: g('dacc'), frictionTorque: g('dfric'), constantTorque: g('dconst'), gearEfficiency: g('deff'), rest: g('drest') };
    const r = sizeMove({ ...spec, JM: g('djm') || 0 }), tab = parseMotorTable(inputs.motors.value), pick = tab.rows.length ? pickMotors(spec, tab.rows) : [];
    if (!r.ok) { driveOut.replaceChildren(...problems(r.problems)); return r; }
    driveOut.replaceChildren(el('p', { className: 'plcprog-ok', 'data-plcprog2': 'drive-verdict' }, t('plcprog.drive.done', { rpm: f3(r.motorSpeedRpm), acc: f3(r.torque.acc), rms: f3(r.rms), peak: f3(r.peak), power: f3(r.peakPower), jl: JL.toExponential(3) })),
      el('p', { className: 'plcprog-note' }, t('plcprog.drive.best', { ratio: f3(bestRatio(JL, g('djm') || 1e-9)) })), ...problems(tab.problems),
      pick.length ? table([t('plcprog.drive.motor'), t('plcprog.drive.fits'), t('plcprog.drive.rms'), t('plcprog.drive.ratio'), t('plcprog.drive.why')], pick.map((p) => [p.name, p.ok ? t('plcprog.yes') : t('plcprog.no'), f3(p.rms), f3(p.ratioJ), p.why ? p.why.join('; ') : '']), 'drive-motors') : note('plcprog.drive.notable'));
    return { r, pick };
  }
  const driveFold = fold('drive', note('plcprog.drive.help'),
    el('div', { className: 'plcprog-row' }, F('dmass', 'plcprog.drive.mass', ''), F('dlead', 'plcprog.drive.lead', 10), F('djl', 'plcprog.drive.jl', 0.01), F('djm', 'plcprog.drive.jm', 0.001), F('dratio', 'plcprog.drive.gear', 1)),
    el('div', { className: 'plcprog-row' }, F('dangle', 'plcprog.drive.angle', 360), F('dtime', 'plcprog.drive.time', 1), F('dacc', 'plcprog.drive.acc', 0.333), F('drest', 'plcprog.drive.rest', 0), F('dfric', 'plcprog.drive.fric', 0), F('dconst', 'plcprog.drive.const', 0), F('deff', 'plcprog.drive.eff', 1)),
    ...area('motors', 'plcprog.drive.table', '', 4), el('div', { className: 'plcprog-row' }, btn('drive-example', t('plcprog.drive.example'), () => { inputs.motors.value = SAMPLE_MOTORS; }, 'table'), btn('drive-size', t('plcprog.drive.size'), driveSize, 'speedometer2')), driveOut, note('plcprog.drive.limits', 'plcprog-warn'));

  // ---- G-code --------------------------------------------------------------------------------------------------------------------------------------------------------
  const gOut = out('gcode-result'); let machine = new SimController();
  function gEstimate() {
    const p = parseGcode(inputs.gcode.value), e = estimate(p, { rapid: +inputs.grapid.value, accel: +inputs.gaccel.value });
    gOut.replaceChildren(...problems(p.problems), el('p', { className: p.problems.length ? 'plcprog-err' : 'plcprog-ok', 'data-plcprog2': 'gcode-estimate' }, t('plcprog.g.est', { time: f3(e.time), len: f3(e.length), cut: f3(e.cutLength), x0: f3(e.bounds.min[0]), x1: f3(e.bounds.max[0]), y0: f3(e.bounds.min[1]), y1: f3(e.bounds.max[1]) }))); return { p, e };
  }
  function gStream() {
    machine = new SimController({ accel: +inputs.gaccel.value, rapid: +inputs.grapid.value }); const r = streamProgram(inputs.gcode.value, machine), s = machine.status();
    gOut.replaceChildren(el('p', { className: r.finished && !r.errors ? 'plcprog-ok' : 'plcprog-err', 'data-plcprog2': 'gcode-stream' }, t('plcprog.g.stream', { sent: r.sent, acked: r.acked, errors: r.errors, buf: r.maxPending, time: f3(r.time), x: f3(s.pos[0]), y: f3(s.pos[1]), z: f3(s.pos[2]) })),
      ...r.results.filter((x) => x.reply !== 'ok').map((x) => el('p', { className: 'plcprog-note plcprog-err' }, x.line + ': ' + x.reply))); return r;
  }
  function gSend() { const r = machine.receive(inputs.gline.value.trim()); machine.advance(100000); gOut.replaceChildren(el('p', { className: 'plcprog-note', 'data-plcprog2': 'gcode-send' }, t('plcprog.g.send', { reply: r, x: f3(machine.pos[0]), y: f3(machine.pos[1]), z: f3(machine.pos[2]) }))); return r; }
  const gFold = fold('gcode', note('plcprog.g.help'), ...area('gcode', 'plcprog.g.program', SAMPLE_GCODE, 9), el('div', { className: 'plcprog-row' }, F('grapid', 'plcprog.g.rapid', 5000), F('gaccel', 'plcprog.g.accel', 500), btn('gcode-estimate', t('plcprog.g.estimate'), gEstimate, 'stopwatch'), btn('gcode-stream', t('plcprog.g.streambtn'), gStream, 'send')),
    el('div', { className: 'plcprog-row' }, F('gline', 'plcprog.g.line', 'G1 X10 F300', 'text'), btn('gcode-send', t('plcprog.g.sendbtn'), gSend, 'arrow-right-circle')), gOut, note('plcprog.g.limits', 'plcprog-warn'));

  const aid = root.querySelector(':scope > p.plcprog-note:last-child'), folds = [dlFold, roomFold, procFold, netFold, driveFold, gFold];
  if (aid) aid.before(...folds); else root.append(...folds);
  drawTarget();
  return { target, downloadNow, dlStart, dlStop, dlRun, dlChange, dlCompare, dlFiles, roomStart, roomRun, scada: () => scada, addObjects, recipeDo, pairRun, pair: () => pair, netPlan, driveSize, gEstimate, gStream, gSend, machine: () => machine, unmount() { folds.forEach((f) => f.remove()); } };
}
