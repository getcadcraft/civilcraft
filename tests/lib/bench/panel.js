/* SPDX-License-Identifier: Apache-2.0 */
/**
 * panel.js — the Test bench panel (0.12 EC.21), the same in every host. The only file of lib/bench that touches a page, and only
 * inside mountPanel(). Text is always set as text, never as HTML. Every word a person sees is a `testbench.*` text key.
 *
 * mountPanel(root, host) → { state, send(instrument, command), runSequence(), openFile(bytes, name), useChannel(key), analyse(), vision: { … }, show(tab), unmount(),
 *   resource(text, command), runStations(opts), indexChannel(samples), addMadeParts(), train(), inspect(), readCodes(img), makeCode(kind, text) }  (the last eight: panel2.js, EC.21.2)
 * host = { t(key, vars), storage: { get, set }, download(name, text | bytes, type), runner: studio runner | null, script() → Promise<Uint8Array>,
 *          actions?: [{ id, label, run(ctx) → text | Promise }], notes?: [text] }
 */
import { el, css, tabs, fold, table, plot, field, select, button, tip, pickFile, statusLine, fmt } from '../buslab/ui.js';
import { createBench, simTransport, studioTransport, waveformOf } from './scpi.js';
import { runSequence, checkSequence, reportHtml, reportCsv, SAMPLE_SEQUENCE, KINDS } from './sequence.js';
import { readTdms, writeTdms, waveformTiming } from './tdms.js';
import { readMdf4, writeMdf4 } from './mdf4.js';
import * as an from './analysis.js';
import * as vi from './vision.js';
import { extraTabs } from './panel2.js';

const INSTRUMENTS = ['psu', 'dmm', 'scope', 'net'];
const QUICK = { psu: ['*IDN?', 'VOLT 5;CURR 1;:OUTP ON', 'MEAS:VOLT?', 'MEAS:CURR?', 'OUTP OFF'], dmm: ['*IDN?', 'MEAS:VOLT:DC?', 'MEAS:CURR:DC?', 'MEAS:RES?'], scope: ['*IDN?', 'MEAS:FREQ?', 'MEAS:VPP?', 'SOUR:FREQ 2 kHz', 'SYST:ERR?'], net: ['*IDN?', 'SYST:ERR?'] };   // i18n-ignore: SCPI commands

export function mountPanel(root, host) {
  const T = (k, v) => host.t('testbench.' + k, v), style = css('cc-buslab-css');
  const bench = createBench({ loadOhms: 10 });
  const state = { bench, net: { host: '192.168.0.10', port: 5025 }, sequence: JSON.parse(JSON.stringify(SAMPLE_SEQUENCE)), result: null, channels: {}, channel: '', file: null, last: {}, picture: null };
  try { const s = host.storage && host.storage.get('sequence'); if (s && Array.isArray(s.steps) && s.steps.length <= 200) state.sequence = s; } catch { /* nothing kept */ }
  const status = statusLine('bench'), say = (text, bad = false) => { status.textContent = text; status.className = 'bl-note' + (bad ? ' bl-bad' : ''); };
  const panel = el('div', { className: 'bl-panel' }, el('p', { className: 'bl-note', text: T('notice') }), ...(host.notes || []).map((n) => el('p', { className: 'bl-note', text: n })), status);
  root.append(panel);
  const redo = {}, fresh = (id) => { if (redo[id]) redo[id](); };
  const transports = () => { const t = { psu: simTransport(bench.psu), dmm: simTransport(bench.dmm), scope: simTransport(bench.scope) }; if (host.runner) t.net = { kind: 'studio', query: async (cmd) => studioTransport(host.runner, await host.script(), { host: state.net.host, port: state.net.port }).query(cmd) }; return t; };
  const names = () => Object.fromEntries(INSTRUMENTS.map((k) => [k, T('inst.' + k)]));
  const whyOf = (e) => { const c = String((e && (e.code || e.message)) || ''); return T('net.why.' + (['studio_only', 'no_node', 'not_allowed', 'cancelled', 'public_host', 'bad_host', 'bad_port', 'timeout', 'connect_timeout', 'closed'].includes(c) ? c : /^socket_/.test(c) ? 'socket' : 'other')); };

  async function send(inst, command) {
    const t = transports()[inst];
    if (!t) throw Object.assign(new Error('studio_only'), { code: 'studio_only' });
    return t.query(command);
  }
  function setChannels(list, source) {             // list: [{ key, data, unit, dt }]
    for (const c of list) state.channels[c.key] = { data: Array.from(c.data), unit: c.unit || '', dt: c.dt || 1, source };
    if (list.length) state.channel = list[0].key;
    fresh('analysis'); fresh('files');
  }
  function openFile(bytes, name) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), isTdms = b[0] === 0x54 && b[1] === 0x44 && b[2] === 0x53 && b[3] === 0x6d;
    let rows;
    try {
      if (isTdms) { const f = readTdms(b); rows = f.groups.flatMap((g) => g.channels.map((c) => ({ group: g.name, name: c.name, type: c.type || '', unit: String(c.properties.unit_string || ''), data: c.data, text: c.type === 'string', dt: (waveformTiming(c) || {}).dt || 1, unsupported: c.unsupported || '' }))); state.file = { name, kind: 'TDMS', rows, notes: f.notes, info: T('files.tdms.info', { segments: f.segments }) }; }
      else { const f = readMdf4(b); rows = f.groups.flatMap((g) => { const m = g.channels.find((c) => c.master && c.data.length > 1), dt = m ? (m.data[m.data.length - 1] - m.data[0]) / (m.data.length - 1) : 1; return g.channels.map((c) => ({ group: g.name, name: c.name, type: c.conversion, unit: c.unit, data: c.data, text: !!c.text, dt: dt > 0 ? dt : 1, master: c.master, unsupported: c.unsupported || g.unsupported || '' })); }); state.file = { name, kind: 'MF4', rows, notes: f.notes, info: T('files.mf4.info', { version: f.version }) }; }
    } catch (e) { state.file = null; fresh('files'); say(T('files.bad', { name }), true); return null; }
    setChannels(rows.filter((r) => !r.text && !r.unsupported && r.data.length).map((r) => ({ key: (r.group ? r.group + '.' : '') + r.name, data: r.data, unit: r.unit, dt: r.dt })), name);
    say(T('files.opened', { name, kind: state.file.kind, channels: rows.length, notes: state.file.notes.length }));
    return state.file;
  }
  const sampleSignal = () => { const fs = 1000, n = 1000; return { key: T('analysis.sample.name'), unit: 'V', dt: 1 / fs, data: Array.from({ length: n }, (_, i) => 1.5 + 3 * Math.sin((2 * Math.PI * 50 * i) / fs) + 0.5 * Math.cos((2 * Math.PI * 120 * i) / fs)) }; };
  const words = () => ({ title: T('report.title'), sequence: T('report.sequence'), unit: T('report.unit'), started: T('report.started'), finished: T('report.finished'), result: T('report.result'), pass: T('pass'), fail: T('fail'), skipped: T('skipped'), step: T('seq.col.step'), name: T('seq.col.name'), instrument: T('seq.col.instrument'), command: T('seq.col.command'), value: T('seq.col.value'), low: T('seq.col.low'), high: T('seq.col.high'), unitCol: T('seq.col.unit'), verdict: T('seq.col.verdict'), note: T('report.note'), error: T('report.error'), summary: T('report.summary'),
    errors: Object.fromEntries(['no_instrument', 'no_answer', 'no_number', 'not_one_number', 'expr', 'failed', 'kind'].map((c) => [c, T('seq.error.' + c)])) });
  async function run() {
    const t = transports(), problems = checkSequence(state.sequence, Object.keys(t));
    if (problems.length) { state.result = null; state.last.problems = problems; fresh('seq'); say(T('seq.problems', { n: problems.length }), true); return null; }
    state.last.problems = [];
    state.result = await runSequence(state.sequence, { transports: t, wait: async (ms) => { bench.tick(ms); if (t.net && state.sequence.steps.some((s) => s.instrument === 'net')) await new Promise((r) => setTimeout(r, Math.min(ms, 10000))); } });
    try { host.storage && host.storage.set('sequence', state.sequence); } catch { /* storage blocked */ }
    fresh('seq');
    say(T(state.result.pass ? 'seq.passed' : 'seq.failed', { passed: state.result.passed, failed: state.result.failed }), !state.result.pass);
    return state.result;
  }
  function print() {
    if (!state.result) return false;
    const f = el('iframe', { style: 'position:fixed;right:0;bottom:0;width:0;height:0;border:0', 'aria-hidden': 'true' });
    f.srcdoc = reportHtml(state.result, words());
    f.addEventListener('load', () => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch { /* the browser refused: the saved report prints from any browser */ } setTimeout(() => f.remove(), 60000); });
    document.body.append(f);
    return true;
  }

  // ---------------------------------------------------------------- vision helpers (the canvas is the picture's own size)
  const V = { canvas: el('canvas', { className: 'bl-canvas', width: 160, height: 120, 'data-bench-canvas': '' }), overlay: [] };
  const paint = () => {
    const img = state.picture; if (!img) return;
    V.canvas.width = img.w; V.canvas.height = img.h;
    const ctx = V.canvas.getContext('2d'); ctx.putImageData(new ImageData(vi.toRgba(img), img.w, img.h), 0, 0);
    ctx.lineWidth = 1;
    for (const o of V.overlay) {
      ctx.strokeStyle = ctx.fillStyle = o.color || '#ff3b30';
      if (o.kind === 'box') ctx.strokeRect(o.x + 0.5, o.y + 0.5, o.w, o.h);
      else if (o.kind === 'cross') { ctx.beginPath(); ctx.moveTo(o.x - 4 + 0.5, o.y + 0.5); ctx.lineTo(o.x + 5 + 0.5, o.y + 0.5); ctx.moveTo(o.x + 0.5, o.y - 4 + 0.5); ctx.lineTo(o.x + 0.5, o.y + 5 + 0.5); ctx.stroke(); }
      else if (o.kind === 'line') { ctx.beginPath(); ctx.moveTo(o.x0 + 0.5, o.y0 + 0.5); ctx.lineTo(o.x1 + 0.5, o.y1 + 0.5); ctx.stroke(); }
      else if (o.kind === 'mask') { const d = ctx.getImageData(0, 0, img.w, img.h); for (let i = 0; i < o.mask.length; i++) if (o.mask[i]) { d.data[4 * i] = Math.min(255, d.data[4 * i] * 0.5 + 20); d.data[4 * i + 1] = Math.min(255, d.data[4 * i + 1] * 0.5 + 110); d.data[4 * i + 2] = Math.min(255, d.data[4 * i + 2] * 0.5 + 40); } ctx.putImageData(d, 0, 0); }
    }
  };
  const setPicture = (img, name) => { state.picture = img; V.overlay = []; state.last.picture = { name, w: img.w, h: img.h }; paint(); fresh('vision'); say(T('vision.loaded', { name, w: img.w, h: img.h })); };
  const fromSource = (src, w, h, name) => { const k = Math.min(1, 640 / Math.max(w, h)), c = el('canvas', { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) }), ctx = c.getContext('2d'); ctx.drawImage(src, 0, 0, c.width, c.height); setPicture(vi.fromRgba(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height), name); };
  const vision = {
    sample() { setPicture(vi.samplePicture(), T('vision.sample.name')); },
    blobs({ level = null, dark = false, minArea = 20 } = {}) { const img = state.picture; if (!img) return null; const t = level === null || level === '' ? vi.otsu(img) : Number(level), mask = vi.threshold(img, t, { dark }), list = vi.blobs(mask, img.w, img.h, { minArea }); V.overlay = [{ kind: 'mask', mask }, ...list.flatMap((b) => [{ kind: 'box', x: b.x0, y: b.y0, w: b.x1 - b.x0 + 1, h: b.y1 - b.y0 + 1 }, { kind: 'cross', x: Math.round(b.cx), y: Math.round(b.cy), color: '#ffd60a' }])]; paint(); state.last.blobs = { threshold: t, list }; return state.last.blobs; },
    measure(x0, y0, x1, y1, pixelSize = 1) { const img = state.picture; if (!img) return null; const d = vi.distance(img, x0, y0, x1, y1, { pixelSize }); V.overlay = [{ kind: 'line', x0, y0, x1, y1, color: '#0a84ff' }, ...(d ? d.edges.map((e) => ({ kind: 'cross', x: Math.round(e.x), y: Math.round(e.y), color: '#ffd60a' })) : [])]; paint(); state.last.measure = d; return d; },
    match(x, y, w, h) { const img = state.picture; if (!img) return null; const tpl = vi.crop(img, x, y, w, h), m = vi.matchTemplate(img, tpl, { stride: img.w * img.h * w * h > 4e8 ? 2 : 1 }); V.overlay = [{ kind: 'box', x, y, w, h, color: '#0a84ff' }, { kind: 'box', x: m.x, y: m.y, w, h, color: '#30d158' }]; paint(); state.last.match = m; return m; },
    edges() { const img = state.picture; if (!img) return null; const g = vi.sobel(img); let max = 0; for (const v of g.mag) if (v > max) max = v; const out = vi.image(img.w, img.h); for (let i = 0; i < out.data.length; i++) out.data[i] = max ? (g.mag[i] / max) * 255 : 0; const keep = state.picture; state.picture = out; V.overlay = []; paint(); state.picture = keep; state.last.edges = { max }; return state.last.edges; },
  };

  const extra = extraTabs({ T, say, host, state, bench, setPicture, fresh, show: (id) => tabset.show(id) });
  const tabset = tabs(panel, 'bench', [
    { id: 'inst', title: T('tab.inst'), render(body) {
      const which = select(INSTRUMENTS.map((k) => [k, T('inst.' + k)]), 'psu', { 'data-bench': 'instrument' }), cmd = el('input', { type: 'text', value: '*IDN?', className: 'form-control form-control-sm bl-mono', 'data-bench': 'command' }), load = el('input', { type: 'number', min: '0.1', step: '0.1', value: String(bench.state.loadOhms), 'data-bench': 'load' });
      const hostIn = el('input', { type: 'text', value: state.net.host, 'data-bench': 'net-host' }), portIn = el('input', { type: 'number', min: '1', max: '65535', value: String(state.net.port), 'data-bench': 'net-port' }), netBox = el('div', { className: 'bl-grid', hidden: true }, field(T('net.host'), hostIn, T('net.host.hint')), field(T('net.port'), portIn, T('net.port.hint')), el('p', { className: 'bl-note bl-wide ' + (host.runner ? '' : 'bl-warn'), 'data-bench-net': '', text: T(host.runner ? 'net.studio' : 'net.web') }));
      const quick = el('div', { className: 'bl-row' }), log = [], out = el('div', { 'data-bench-log': '' }), pic = el('div', { 'data-bench-wave': '' });
      const doSend = async (text) => {
        state.net.host = hostIn.value.trim(); state.net.port = Number(portIn.value) || 5025; bench.state.loadOhms = Math.max(0.1, Number(load.value) || 10);
        let ans, bad = false;
        try { const a = await send(which.value, text); ans = a === null || a === undefined ? T('inst.noanswer') : a instanceof Uint8Array ? T('inst.block', { n: a.length }) : a; } catch (e) { ans = whyOf(e); bad = true; }
        log.unshift({ cells: [T('inst.' + which.value), text, ans], className: bad ? 'bl-bad' : '' }); state.last.answer = ans; state.last.answerBad = bad;
        out.replaceChildren(table([T('seq.col.instrument'), T('inst.col.sent'), T('inst.col.answer')], log.slice(0, 25), { mono: [1, 2], attrs: { 'data-bench-table': 'log' } }));
        say(bad ? ans : T('inst.sent'), bad);
      };
      const fill = () => { quick.replaceChildren(...QUICK[which.value].map((q) => button(q, null, () => { cmd.value = q; doSend(q); }, { 'data-bench-quick': q }))); netBox.hidden = which.value !== 'net'; };
      which.addEventListener('change', fill); fill();
      cmd.addEventListener('keydown', (e) => { if (e.key === 'Enter') doSend(cmd.value); });
      const wave = async () => {
        try {
          const pre = await send('scope', 'WAV:PRE?'), data = await send('scope', 'WAV:DATA?'), w = waveformOf(data, pre), ch = String(await send('scope', 'WAV:SOUR?'));
          pic.replaceChildren(plot([{ name: ch, x: w.t.map((t) => t * 1000), y: w.y }], { xlabel: T('inst.axis.ms'), ylabel: 'V' }));
          setChannels([{ key: T('inst.wave.name'), data: w.y, unit: 'V', dt: w.t[1] - w.t[0] }], T('inst.scope'));
          state.last.wave = { points: w.y.length, max: Math.max(...w.y), min: Math.min(...w.y) };
          say(T('inst.wave.done', { n: w.y.length }));
        } catch (e) { say(whyOf(e), true); }
      };
      body.append(el('p', { className: 'bl-note', text: T('inst.intro') }), el('div', { className: 'bl-grid' }, field(T('inst.which'), which), field(T('inst.load'), load, T('inst.load.hint')), field(T('inst.command'), cmd, T('inst.command.hint'), true)), netBox, quick,
        el('div', { className: 'bl-row' }, button(T('inst.send'), 'send', () => doSend(cmd.value), { primary: true, 'data-bench-act': 'send' }), button(T('inst.wave'), 'activity', wave, { 'data-bench-act': 'wave' })), pic, out,
        fold(T('inst.commands.title'), false, el('p', { className: 'bl-note', text: T('inst.commands') })));
    } },
    { id: 'seq', title: T('tab.seq'), render(body) {
      const out = el('div');
      body.append(out);
      redo.seq = () => {
        const s = state.sequence, res = state.result, inst = names();
        const name = el('input', { type: 'text', value: s.name || '', 'data-bench': 'seq-name' }), uut = el('input', { type: 'text', value: s.unitUnderTest || '', 'data-bench': 'seq-uut' }), onFail = select([['continue', T('seq.onfail.continue')], ['stop', T('seq.onfail.stop')]], s.onFail || 'continue', { 'data-bench': 'seq-onfail' });
        name.addEventListener('change', () => { s.name = name.value; }); uut.addEventListener('change', () => { s.unitUnderTest = uut.value; }); onFail.addEventListener('change', () => { s.onFail = onFail.value; });
        const inp = (step, key, w, type = 'text') => { const i = el('input', { type, value: step[key] ?? '', className: 'form-control form-control-sm' + (key === 'command' || key === 'expr' ? ' bl-mono' : ''), style: 'min-width:' + w + 'rem', 'aria-label': T('seq.col.' + (key === 'expr' ? 'command' : key === 'ms' ? 'command' : key)) }); i.addEventListener('change', () => { step[key] = type === 'number' ? (i.value === '' ? null : Number(i.value)) : i.value; }); return i; };
        const rows = s.steps.map((st, i) => {
          const kind = select(KINDS.map((k) => [k, T('seq.kind.' + k)]), st.kind), which = select(Object.entries(inst), st.instrument || 'dmm');
          kind.addEventListener('change', () => { st.kind = kind.value; if (st.kind === 'compute') { st.expr = st.expr || st.command || ''; } redo.seq(); }); which.addEventListener('change', () => { st.instrument = which.value; });
          const needsInst = st.kind === 'write' || st.kind === 'measure', limits = st.kind === 'measure' || st.kind === 'compute';
          const rm = el('button', { type: 'button', className: 'bl-x', onclick: () => { s.steps.splice(i, 1); redo.seq(); } }, el('i', { className: 'bi bi-x', 'aria-hidden': 'true' })); tip(rm, T('seq.remove'));
          return [String(i + 1), inp(st, 'name', 7), kind, needsInst ? which : '', st.kind === 'wait' ? inp(st, 'ms', 5, 'number') : st.kind === 'compute' ? inp(st, 'expr', 9) : inp(st, 'command', 9), needsInst || st.kind === 'wait' ? (st.kind === 'measure' ? inp(st, 'id', 3) : '') : inp(st, 'id', 3), limits ? inp(st, 'low', 4, 'number') : '', limits ? inp(st, 'high', 4, 'number') : '', limits ? inp(st, 'unit', 3) : '', rm];
        });
        const kids = [el('p', { className: 'bl-note', text: T('seq.intro') }), el('div', { className: 'bl-grid bl-grid3' }, field(T('report.sequence'), name), field(T('report.unit'), uut), field(T('seq.onfail'), onFail)),
          el('div', { className: 'bl-scroll', style: 'max-height:22rem' }, table([T('seq.col.step'), T('seq.col.name'), T('seq.col.kind'), T('seq.col.instrument'), T('seq.col.command'), T('seq.col.id'), T('seq.col.low'), T('seq.col.high'), T('seq.col.unit'), ''], rows, { attrs: { 'data-bench-table': 'steps' } })),
          el('div', { className: 'bl-row' }, button(T('seq.add'), 'plus', () => { s.steps.push({ kind: 'measure', instrument: 'dmm', name: '', command: 'READ?', id: 'M' + (s.steps.length + 1), low: null, high: null, unit: '' }); redo.seq(); }, { 'data-bench-act': 'seq-add' }), button(T('seq.sample'), 'arrow-counterclockwise', () => { state.sequence = JSON.parse(JSON.stringify(SAMPLE_SEQUENCE)); state.result = null; redo.seq(); }, { 'data-bench-act': 'seq-sample' }), button(T('seq.run'), 'play-fill', run, { primary: true, 'data-bench-act': 'seq-run' }))];
        if (state.last.problems && state.last.problems.length) kids.push(table([T('seq.col.step'), T('seq.col.problem')], state.last.problems.map((p) => [p.step || '', T('seq.problem.' + p.code)]), { attrs: { 'data-bench-table': 'problems' } }));
        if (res) {
          const W = words();
          kids.push(el('p', { className: 'fw-bold ' + (res.pass ? 'bl-ok' : 'bl-bad'), 'data-bench-verdict': res.pass ? 'pass' : 'fail', text: T('seq.verdict', { verdict: res.pass ? T('pass') : T('fail'), passed: res.passed, failed: res.failed, skipped: res.skipped }) }),
            el('div', { className: 'bl-scroll', style: 'max-height:22rem' }, table([T('seq.col.step'), T('seq.col.name'), T('seq.col.value'), T('seq.col.low'), T('seq.col.high'), T('seq.col.unit'), T('seq.col.verdict')], res.steps.map((r) => ({ cells: [r.index, r.name, r.value === null ? '' : fmt(r.value, 6), r.low ?? '', r.high ?? '', r.unit, r.skipped ? T('skipped') : r.pass === true ? T('pass') : r.pass === false ? T('fail') + (r.error ? ': ' + (W.errors[r.error] || r.error) : '') : ''], className: r.pass === false ? 'bl-bad' : r.pass === true ? 'bl-ok' : '' })), { attrs: { 'data-bench-table': 'results' } })),
            el('div', { className: 'bl-row' }, button(T('report.print'), 'printer', print, { 'data-bench-act': 'report-print' }), button(T('report.save'), 'download', () => { host.download('test-report.html', reportHtml(res, W), 'text/html'); say(T('report.saved')); }, { 'data-bench-act': 'report-html' }), button(T('report.csv'), 'download', () => { host.download('test-results.csv', reportCsv(res, W), 'text/csv'); say(T('report.saved')); }, { 'data-bench-act': 'report-csv' })));
        }
        out.replaceChildren(...kids.filter(Boolean));
      };
      redo.seq();
    } },
    { id: 'files', title: T('tab.files'), render(body) {
      const out = el('div');
      const mkTdms = () => { const n = 1000, fs = 1000, sig = sampleSignal(); return writeTdms({ properties: { name: 'CadCraft sample' }, groups: [{ name: 'Bench', properties: {}, channels: [{ name: 'Voltage', type: 'f64', data: sig.data, properties: { unit_string: 'V', wf_increment: 1 / fs, wf_start_offset: 0 } }, { name: 'Counts', type: 'i32', data: Array.from({ length: n }, (_, i) => i % 100), properties: {} }, { name: 'Label', type: 'string', data: Array.from({ length: n }, (_, i) => 's' + (i % 10)), properties: {} }] }] }, { split: 2 }); };
      const mkMf4 = () => { const n = 500, t = Array.from({ length: n }, (_, i) => i * 0.002); return writeMdf4({ groups: [{ name: 'Drive', channels: [{ name: 'time', unit: 's', master: true, type: 'f64', data: t }, { name: 'Speed', unit: 'km/h', type: 'f32', data: t.map((x) => 50 + 20 * Math.sin(2 * Math.PI * 2 * x)) }, { name: 'Voltage', unit: 'V', type: 'u16', linear: [0, 0.01], data: t.map((x) => Math.round((12 + Math.cos(2 * Math.PI * 5 * x)) * 100) / 100) }] }] }, { dataList: 2 }); };
      body.append(el('p', { className: 'bl-note', text: T('files.intro') }), el('div', { className: 'bl-row' },
        button(T('files.open'), 'folder2-open', async () => { const f = await pickFile('.tdms,.mf4,.mdf,.dat'); if (f) openFile(f.bytes, f.name); }, { 'data-bench-act': 'file-open' }),
        button(T('files.sample.tdms'), 'file-earmark-plus', () => { const b = mkTdms(); openFile(b, 'sample.tdms'); state.last.sampleBytes = b.length; }, { 'data-bench-act': 'file-tdms' }),
        button(T('files.sample.mf4'), 'file-earmark-plus', () => { const b = mkMf4(); openFile(b, 'sample.mf4'); state.last.sampleBytes = b.length; }, { 'data-bench-act': 'file-mf4' }),
        button(T('files.save.tdms'), 'download', () => host.download('sample.tdms', mkTdms(), 'application/octet-stream'), { 'data-bench-act': 'file-save-tdms' }), button(T('files.save.mf4'), 'download', () => host.download('sample.mf4', mkMf4(), 'application/octet-stream'), { 'data-bench-act': 'file-save-mf4' })), out,
        fold(T('files.limits.title'), false, el('p', { className: 'bl-note', text: T('files.limits.tdms') }), el('p', { className: 'bl-note', text: T('files.limits.mf4') })));
      redo.files = () => {
        const f = state.file;
        if (!f) { out.replaceChildren(el('p', { className: 'bl-note', text: T('files.none') })); return; }
        const pic = el('div', { 'data-bench-fileplot': '' });
        const show = (r) => { if (r.text || r.unsupported || !r.data.length) { pic.replaceChildren(el('p', { className: 'bl-note', text: T(r.unsupported ? 'files.unsupported' : 'files.noplot') })); return; } pic.replaceChildren(plot([{ name: r.name, x: r.data.map((_, i) => i * r.dt), y: r.data }], { xlabel: r.dt === 1 ? T('files.axis.sample') : T('files.axis.s'), ylabel: r.unit })); state.channel = (r.group ? r.group + '.' : '') + r.name; fresh('analysis'); };
        out.replaceChildren(el('p', { className: 'bl-note', 'data-bench-fileinfo': '', text: T('files.info', { name: f.name, kind: f.kind, channels: f.rows.length }) + ' ' + f.info }),
          f.notes.length ? el('p', { className: 'bl-warn', 'data-bench-filenotes': '', text: T('files.notes', { list: f.notes.map((n) => { const k = 'files.note.' + n.replace(/_\d+$/, ''), v = T(k); return v === 'testbench.' + k ? n : v; }).join('; ') }) }) : null,
          el('div', { className: 'bl-scroll' }, table([T('files.col.group'), T('files.col.channel'), T('files.col.type'), T('files.col.values'), T('seq.col.unit'), T('files.col.first')], f.rows.map((r) => [r.group, r.name + (r.master ? ' ' + T('files.master') : ''), r.unsupported ? T('files.unsupported') + ' (' + r.unsupported + ')' : r.type, r.data.length, r.unit, r.data.length ? (r.text ? String(r.data[0]) : fmt(Number(r.data[0]), 6)) : '']), { onPick: (i) => show(f.rows[i]), attrs: { 'data-bench-table': 'channels' } })), pic);
        const first = f.rows.find((r) => !r.text && !r.unsupported && r.data.length && !r.master); if (first) show(first);
      };
      redo.files();
    } },
    { id: 'analysis', title: T('tab.analysis'), render(body) {
      const out = el('div');
      body.append(out);
      const opt = { window: 'hann', filter: 'none', corner: 80, taps: 31, expr: '' };
      redo.analysis = () => {
        if (!Object.keys(state.channels).length) setChannelsQuiet(sampleSignal());
        const keys = Object.keys(state.channels); if (!state.channels[state.channel]) state.channel = keys[0];
        const ch = state.channels[state.channel], fs = 1 / ch.dt;
        const pickCh = select(keys, state.channel, { 'data-bench': 'channel' }), win = select(Object.keys(an.WINDOWS).map((w) => [w, T('analysis.window.' + w)]), opt.window, { 'data-bench': 'window' }), filt = select(['none', 'average', 'fir', 'lowpass', 'highpass'].map((k) => [k, T('analysis.filter.' + k)]), opt.filter, { 'data-bench': 'filter' }), corner = el('input', { type: 'number', min: '0', step: 'any', value: String(opt.corner), 'data-bench': 'corner' }), expr = el('input', { type: 'text', value: opt.expr, className: 'form-control form-control-sm bl-mono', placeholder: "abs('" + state.channel + "') * 2", 'data-bench': 'expr' });
        pickCh.addEventListener('change', () => { state.channel = pickCh.value; redo.analysis(); }); win.addEventListener('change', () => { opt.window = win.value; redo.analysis(); }); filt.addEventListener('change', () => { opt.filter = filt.value; redo.analysis(); }); corner.addEventListener('change', () => { opt.corner = Number(corner.value) || 0; redo.analysis(); }); expr.addEventListener('change', () => { opt.expr = expr.value; redo.analysis(); });
        let x = ch.data, note = '', exprErr = '';
        if (opt.expr.trim()) { try { const v = an.evalExpr(opt.expr, Object.fromEntries(keys.map((k) => [k, state.channels[k].data])), { dt: ch.dt }); x = Array.isArray(v) ? v : [v]; note = T('analysis.expr.used'); } catch (e) { exprErr = T('analysis.expr.bad'); } }
        let y = null;
        try {
          if (opt.filter === 'average') y = an.movingAverage(x, Math.max(1, Math.round(fs / Math.max(opt.corner, 1e-9))));
          else if (opt.filter === 'fir') y = an.filterFir(x, an.firLowpass(opt.taps, opt.corner, fs));
          else if (opt.filter === 'lowpass' || opt.filter === 'highpass') y = an.filterIir(x, an.butter2(opt.filter, opt.corner, fs));
        } catch (e) { note = T('analysis.filter.bad', { half: fmt(fs / 2, 4) }); }
        const shown = y || x, st = an.stats(shown), n = Math.min(shown.length, 65536), sp = shown.length > 1 ? an.spectrum(shown.slice(0, n), fs, { window: opt.window }) : null, t = shown.map((_, i) => i * ch.dt);
        state.last.analysis = { channel: state.channel, stats: st, peak: sp ? sp.peak : null, fs, filtered: !!y };
        const S = (k, v) => [T('analysis.stat.' + k), fmt(v, 7), k === 'n' ? '' : ch.unit];
        out.replaceChildren(el('p', { className: 'bl-note', text: T('analysis.intro') }), el('div', { className: 'bl-grid' }, field(T('analysis.channel'), pickCh, T('analysis.channel.hint', { n: ch.data.length, fs: fmt(fs, 5), source: ch.source || '' })), field(T('analysis.window'), win), field(T('analysis.filter'), filt), field(T('analysis.corner'), corner, T('analysis.corner.hint')), field(T('analysis.expr'), expr, T('analysis.expr.hint'), true)),
          exprErr ? el('p', { className: 'bl-bad', 'data-bench-exprerr': '', text: exprErr }) : null, note ? el('p', { className: 'bl-note', text: note }) : null,
          table([T('analysis.col.what'), T('seq.col.value'), T('seq.col.unit')], [S('n', st.n), S('mean', st.mean), S('rms', st.rms), S('std', st.std), S('min', st.min), S('max', st.max), S('peakToPeak', st.peakToPeak)], { attrs: { 'data-bench-table': 'stats' } }),
          plot(y ? [{ name: T('analysis.raw'), x: t, y: x }, { name: T('analysis.filtered'), x: t, y }] : [{ name: state.channel, x: t, y: x }], { xlabel: T('files.axis.s'), ylabel: ch.unit, attrs: { 'data-bench-plot': 'time' } }),
          sp ? el('p', { 'data-bench-peak': '', text: T('analysis.peak', { f: fmt(sp.peak.f, 6), a: fmt(sp.peak.amplitude, 6), unit: ch.unit, df: fmt(sp.df, 4) }) }) : null,
          sp ? plot([{ name: T('analysis.spectrum'), x: sp.f, y: sp.amplitude }], { xlabel: 'Hz', ylabel: ch.unit, attrs: { 'data-bench-plot': 'spectrum' } }) : null,
          el('div', { className: 'bl-row' }, button(T('analysis.csv'), 'download', () => { host.download('channel.csv', 'time_s,value\n' + shown.map((v, i) => t[i] + ',' + v).join('\n') + '\n', 'text/csv'); }, { 'data-bench-act': 'analysis-csv' }),
            ...(host.actions || []).map((a) => button(a.label, 'pencil', async () => { try { say(String(await a.run({ series: [{ name: state.channel, t, v: shown, unit: ch.unit }], t0: 0 }))); } catch (e) { say(String(e.message || e), true); } }, { 'data-bench-act': 'host-' + a.id }))));
      };
      const setChannelsQuiet = (c) => { state.channels[c.key] = { data: c.data, unit: c.unit, dt: c.dt, source: T('analysis.sample.source') }; state.channel = c.key; };
      redo.analysis();
    } },
    { id: 'vision', title: T('tab.vision'), render(body) {
      const level = el('input', { type: 'number', min: '0', max: '255', placeholder: T('vision.auto'), 'data-bench': 'level' }), dark = el('input', { type: 'checkbox', className: 'form-check-input', 'data-bench': 'dark' }), minArea = el('input', { type: 'number', min: '1', value: '20', 'data-bench': 'minarea' });
      const line = el('input', { type: 'text', value: '80, 90, 140, 90', className: 'form-control form-control-sm bl-mono', 'data-bench': 'line' }), px = el('input', { type: 'number', step: 'any', min: '0', value: '0.05', 'data-bench': 'pixelsize' }), box = el('input', { type: 'text', value: '48, 38, 24, 20', className: 'form-control form-control-sm bl-mono', 'data-bench': 'box' });
      const out = el('div', { 'data-bench-vision': '' }), video = el('video', { hidden: true, playsinline: true, muted: true });
      let stream = null;
      const four = (v) => { const a = String(v).split(/[,\s]+/).filter(Boolean).map(Number); return a.length === 4 && a.every(Number.isFinite) ? a : null; };
      const need = () => { if (!state.picture) { say(T('vision.none'), true); return false; } return true; };
      const stopCam = () => { if (stream) { for (const t of stream.getTracks()) t.stop(); stream = null; } };
      const camera = async () => {
        if (stream) { fromSource(video, video.videoWidth, video.videoHeight, T('vision.camera.name')); stopCam(); return; }
        try { if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('none'); stream = await navigator.mediaDevices.getUserMedia({ video: true }); video.srcObject = stream; await video.play(); say(T('vision.camera.ready')); } catch { say(T('vision.camera.no'), true); }
      };
      body.append(el('p', { className: 'bl-note', text: T('vision.intro') }), el('div', { className: 'bl-row' },
        button(T('vision.sample'), 'image', () => vision.sample(), { 'data-bench-act': 'vision-sample' }),
        button(T('vision.open'), 'folder2-open', async () => { const f = await pickFile('image/*'); if (!f) return; try { const bmp = await createImageBitmap(new Blob([f.bytes])); fromSource(bmp, bmp.width, bmp.height, f.name); } catch { say(T('vision.bad'), true); } }, { 'data-bench-act': 'vision-open' }),
        button(T('vision.camera'), 'camera-video', camera, { 'data-bench-act': 'vision-camera' })), video, el('div', {}, V.canvas),
        fold(T('vision.blobs.title'), true, el('div', { className: 'bl-grid bl-grid3' }, field(T('vision.level'), level, T('vision.level.hint')), field(T('vision.minarea'), minArea), el('label', { className: 'bl-field' }, el('span', { text: T('vision.dark') }), dark)),
          el('div', { className: 'bl-row' }, button(T('vision.blobs'), 'bounding-box', () => { if (!need()) return; const r = vision.blobs({ level: level.value, dark: dark.checked, minArea: Number(minArea.value) || 1 }); out.replaceChildren(el('p', { 'data-bench-blobline': '', text: T('vision.blobs.result', { n: r.list.length, t: fmt(r.threshold, 4) }) }), el('div', { className: 'bl-scroll' }, table(['#', T('vision.col.area'), T('vision.col.cx'), T('vision.col.cy'), T('vision.col.box')], r.list.map((b) => [b.label, b.area, fmt(b.cx, 6), fmt(b.cy, 6), b.x0 + ', ' + b.y0 + ' – ' + b.x1 + ', ' + b.y1]), { attrs: { 'data-bench-table': 'blobs' } }))); say(T('vision.done')); }, { primary: true, 'data-bench-act': 'vision-blobs' }),
            button(T('vision.edges'), 'border-outer', () => { if (!need()) return; vision.edges(); out.replaceChildren(el('p', { text: T('vision.edges.result') })); }, { 'data-bench-act': 'vision-edges' }), button(T('vision.clear'), 'eraser', () => { V.overlay = []; paint(); out.replaceChildren(); }, { 'data-bench-act': 'vision-clear' }))),
        fold(T('vision.measure.title'), true, el('div', { className: 'bl-grid' }, field(T('vision.line'), line, T('vision.line.hint')), field(T('vision.pixelsize'), px, T('vision.pixelsize.hint'))),
          el('div', { className: 'bl-row' }, button(T('vision.measure'), 'rulers', () => { if (!need()) return; const a = four(line.value); if (!a) { say(T('vision.four'), true); return; } const d = vision.measure(a[0], a[1], a[2], a[3], Number(px.value) || 1); out.replaceChildren(el('p', { 'data-bench-measure': '', className: d ? '' : 'bl-warn', text: d ? T('vision.measure.result', { n: d.edges.length, pixels: fmt(d.pixels, 7), length: fmt(d.length, 7), a: fmt(d.edges[0].at, 6), b: fmt(d.edges[d.edges.length - 1].at, 6) }) : T('vision.measure.none') })); }, { 'data-bench-act': 'vision-measure' }))),
        fold(T('vision.match.title'), true, field(T('vision.box'), box, T('vision.box.hint'), true),
          el('div', { className: 'bl-row' }, button(T('vision.match'), 'search', () => { if (!need()) return; const a = four(box.value), img = state.picture; if (!a || a[2] < 2 || a[3] < 2 || a[0] < 0 || a[1] < 0 || a[0] + a[2] > img.w || a[1] + a[3] > img.h) { say(T('vision.four'), true); return; } const m = vision.match(...a.map(Math.round)); out.replaceChildren(el('p', { 'data-bench-match': '', text: T('vision.match.result', { x: m.x, y: m.y, score: fmt(m.score, 6) }) })); }, { 'data-bench-act': 'vision-match' }))), out);
      redo.vision = () => { out.replaceChildren(); };
      V.stopCam = stopCam;
      if (!state.picture) vision.sample();
    } },
    ...extra.tabs,
  ]);
  return { state, ...extra.api, send, runSequence: run, openFile, vision, print, words, show: tabset.show, fresh, unmount() { if (V.stopCam) V.stopCam(); panel.remove(); if (style) style.remove(); } };
}
