/* SPDX-License-Identifier: Apache-2.0 */
/**
 * panel.js — the Bus analysis panel (0.12 EC.20), the same in every host. The only file of lib/bus that touches a page, and only
 * inside mountPanel(). Text is always set as text, never as HTML. Every word a person sees is a `busanalysis.*` text key, except
 * the protocols' own terms (service, error and type names), which come from the engine tables in English.
 *
 * mountPanel(root, host) → { state, loadDbc(text, name), loadLog(text, name), simulate(seconds), show(tab), unmount(),
 *   loadCapture(bytes, name), demoCapture(), runChecks(), suggestChecks(), loadA2l(text, name), measure(names, { seconds }), calibrate(name, value) }  (the last seven: panel2.js, EC.20.2)
 * host = { t(key, vars), storage: { get, set }, download(name, text | bytes, type), runner: studio runner | null, script() → Promise<Uint8Array>,
 *          actions?: [{ id, label, run(ctx) → text | Promise }], notes?: [text] }
 */
import { el, css, tabs, fold, table, plot, field, select, button, tip, pickFile, statusLine, fmt } from '../buslab/ui.js';
import { parseDbc, writeDbc, SAMPLE_DBC, cycleMs, isFd } from './dbc.js';
import { parseLog, writeCandump, writeAsc, decodeLog, idStats } from './log.js';
import { createBus, guessRules, checkLog, CHECKSUMS } from './sim.js';
import * as diag from './diag.js';
import * as xcp from './xcp.js';
import * as ocpp from './ocpp.js';
import * as tc from './telecontrol.js';
import { parseHex, toHex } from './bytes.js';
import { extraTabs } from './panel2.js';

const idText = (m) => '0x' + m.id.toString(16).toUpperCase() + (m.extended ? ' x' : '');
const SAMPLES_TC = {
  iec104: ['68 04 07 00 00 00', '68 0E 00 00 00 00 64 01 06 00 01 00 00 00 00 14', '68 12 04 00 02 00 0D 01 03 00 01 00 02 01 00 00 00 C0 3F 00'],
  dnp3: [toHex(tc.buildDnp3({ dest: 1, src: 1024, control: 0xc0 })), toHex(tc.buildDnp3({ dest: 1, src: 1024, app: parseHex('C0 01 3C 01 06') })), toHex(tc.buildDnp3({ dest: 1024, src: 1, control: 0x44, app: parseHex('C0 81 00 00 01 02 00 00 01 81 01 1E 02 00 00 01 01 E8 03 01 18 FC 1E 05 17 01 07 01 00 00 C0 3F') }))],
};
const DIAG_PRESETS = [['22 F1 90', 'ReadDataByIdentifier'], ['10 03', 'DiagnosticSessionControl'], ['27 01', 'SecurityAccess'], ['27 02 ED CB A9 87', 'SecurityAccess'], ['2E 01 00 12 34', 'WriteDataByIdentifier'], ['19 02 FF', 'ReadDTCInformation'], ['14 FF FF FF', 'ClearDiagnosticInformation'], ['3E 00', 'TesterPresent'], ['11 01', 'ECUReset']]; // i18n-ignore: protocol service names and a command name used as a preset value

/** A gentle sine on every plain signal with a usable range, so a simulated run has something to plot (the person's own rules replace it). */
function demoRules(db) {
  const out = {};
  let i = 0;
  for (const m of db.messages) for (const s of m.signals) {
    if (s.mux !== null && s.mux !== undefined) continue;
    const range = s.max - s.min;
    if (!(range > 0) || !Number.isFinite(range) || s.length < 3) continue;
    const mean = s.min < 0 && s.max > 0 ? 0 : s.min + 0.3 * range;
    out[m.name + '.' + s.name] = { kind: 'sine', mean, amplitude: 0.25 * range, periodS: 2 + (i++ % 4) };
  }
  return out;
}

export function mountPanel(root, host) {
  const T = (k, v) => host.t('busanalysis.' + k, v), style = css('cc-buslab-css');
  const state = { db: null, dbName: '', frames: [], logFormat: null, series: {}, rules: {}, last: {} };
  const status = statusLine('bus'), say = (text, bad = false) => { status.textContent = text; status.className = 'bl-note' + (bad ? ' bl-bad' : ''); };
  const panel = el('div', { className: 'bl-panel' }, el('p', { className: 'bl-note', text: T('notice') }), ...(host.notes || []).map((n) => el('p', { className: 'bl-note', text: n })), status);
  root.append(panel);
  const redo = {};                                           // tab id → re-render function, once the tab was shown
  const fresh = (id) => { if (redo[id]) redo[id](); };

  function loadDbc(text, name = '') {
    const db = parseDbc(text);
    state.db = db; state.dbName = name; state.rules = { ...demoRules(db), ...guessRules(db) };
    const again = parseDbc(writeDbc(db)); delete again.problems;
    const same = JSON.stringify(again) === JSON.stringify({ ...db, problems: undefined });
    state.last.roundTrip = same;
    say(T('db.loaded', { messages: db.messages.length, signals: db.messages.reduce((n, m) => n + m.signals.length, 0), nodes: db.nodes.length }) + ' ' + T(same ? 'db.roundtrip.ok' : 'db.roundtrip.bad') + (db.problems.length ? ' ' + T('db.problems', { n: db.problems.length }) : ''), db.problems.length > 0 || !same);
    if (state.frames.length) state.series = decodeLog(db, state.frames).series;
    for (const id of ['db', 'log', 'sim']) fresh(id);
    return db;
  }
  function setFrames(frames, format) {
    state.frames = frames; state.logFormat = format;
    const d = state.db ? decodeLog(state.db, frames) : { series: {}, decoded: 0, unknown: {} };
    state.series = d.series; state.last.decoded = d.decoded; state.last.unknownIds = Object.keys(d.unknown).length;
    fresh('log');
    return d;
  }
  function loadLog(text, name = '') {
    const p = parseLog(text);
    if (!p.format) { say(T('log.unknown'), true); return null; }
    const d = setFrames(p.frames, p.format);
    say(T('log.loaded', { name: name || T('log.pasted'), format: T('log.format.' + p.format), frames: p.frames.length, skipped: p.skipped, decoded: d.decoded }));
    return p;
  }
  function simulate(seconds, under = '') {
    if (!state.db) loadDbc(SAMPLE_DBC, 'sample.dbc');
    const nodes = state.db.nodes.filter((n) => n !== under), bus = createBus(state.db, { simulate: nodes, rules: state.rules }), frames = bus.run(seconds), chk = checkLog(state.db, frames, state.rules);
    state.last.sim = { frames: frames.length, plan: bus.plan, check: chk };
    setFrames(frames, 'simulated');
    say(T('sim.ran', { frames: frames.length, seconds, nodes: nodes.length }));
    return { frames, check: chk, plan: bus.plan };
  }

  const extra = extraTabs({ T, say, host, state, setFrames, show: (id) => tabset.show(id) });
  const tabset = tabs(panel, 'bus', [
    { id: 'db', title: T('tab.db'), render(body) {
      const out = el('div');
      body.append(el('div', { className: 'bl-row' },
        button(T('db.open'), 'folder2-open', async () => { const f = await pickFile('.dbc,text/plain'); if (f) loadDbc(f.text(), f.name); }, { 'data-bus-act': 'db-open' }),
        button(T('db.sample'), 'file-earmark-text', () => loadDbc(SAMPLE_DBC, 'sample.dbc'), { 'data-bus-act': 'db-sample' }),
        button(T('db.save'), 'download', () => { if (!state.db) { say(T('db.none'), true); return; } host.download((state.dbName || 'database.dbc').replace(/\.dbc$/i, '') + '.dbc', writeDbc(state.db), 'text/plain'); say(T('db.saved')); }, { 'data-bus-act': 'db-save' })), out);
      redo.db = () => {
        out.replaceChildren();
        const db = state.db;
        if (!db) { out.append(el('p', { className: 'bl-note', text: T('db.none') })); return; }
        const sigs = el('div', { 'data-bus-signals': '' });
        const showMsg = (m) => {
          sigs.replaceChildren(el('p', { className: 'bl-note', text: T('db.msg.line', { name: m.name, id: idText(m), bytes: m.dlc, sender: m.sender }) + (m.comment ? ' ' + m.comment : '') }),
            el('div', { className: 'bl-scroll' }, table([T('db.col.signal'), T('db.col.bits'), T('db.col.order'), T('db.col.scale'), T('db.col.unit'), T('db.col.mux')], m.signals.map((s) => [s.name, s.start + '|' + s.length + (s.signed ? ' ' + T('db.signed') : '') + (s.float ? ' ' + T('db.float') : ''), T(s.littleEndian ? 'db.le' : 'db.be'), '× ' + s.factor + (s.offset ? (s.offset > 0 ? ' + ' : ' − ') + Math.abs(s.offset) : ''), s.unit, s.mux === null ? '' : s.mux === 'M' ? T('db.mux.switch') : T('db.mux.when', { n: s.mux })]), { mono: [1], attrs: { 'data-bus-table': 'signals' } })));
        };
        out.append(el('p', { className: 'bl-note', text: T('db.summary', { name: state.dbName || '–', nodes: db.nodes.join(', ') || '–', kept: db.other.length }) }),
          el('div', { className: 'bl-scroll' }, table([T('db.col.id'), T('db.col.message'), T('db.col.bytes'), T('db.col.sender'), T('db.col.cycle'), T('db.col.kind'), T('db.col.signals')], db.messages.map((m) => [idText(m), m.name, m.dlc, m.sender, cycleMs(db, m) ?? '', T(isFd(db, m) ? 'db.fd' : 'db.classic'), m.signals.length]), { mono: [0], onPick: (i) => showMsg(db.messages[i]), attrs: { 'data-bus-table': 'messages' } })), sigs);
        if (db.problems.length) out.append(fold(T('db.problems', { n: db.problems.length }), false, table([T('db.col.line')], db.problems.map((p) => [p.line]))));
        if (db.messages.length) showMsg(db.messages[0]);
      };
      redo.db();
    } },
    { id: 'log', title: T('tab.log'), render(body) {
      const out = el('div');
      body.append(el('p', { className: 'bl-note', text: T('log.forms') }), el('div', { className: 'bl-row' },
        button(T('log.open'), 'folder2-open', async () => { const f = await pickFile('.log,.asc,.txt,text/plain'); if (f) loadLog(f.text(), f.name); }, { 'data-bus-act': 'log-open' }),
        button(T('log.fromSim'), 'broadcast', () => { simulate(2); tabset.show('log'); }, { 'data-bus-act': 'log-sim' })), out);
      redo.log = () => {
        out.replaceChildren();
        if (!state.frames.length) { out.append(el('p', { className: 'bl-note', text: T('log.none') })); return; }
        const names = Object.keys(state.series), pick = el('select', { className: 'form-select form-select-sm', multiple: true, size: Math.min(7, Math.max(2, names.length)), 'data-bus': 'signals' }, names.map((n, i) => el('option', { value: n, text: n + (state.series[n].unit ? ' [' + state.series[n].unit + ']' : ''), selected: i < 2 })));
        const pic = el('div', { 'data-bus-plot': '' });
        const draw = () => {
          const chosen = [...pick.selectedOptions].map((o) => o.value).slice(0, 6), t0 = state.frames[0].t;
          pic.replaceChildren(chosen.length ? plot(chosen.map((n) => ({ name: n, x: state.series[n].t.map((t) => t - t0), y: state.series[n].v, step: true })), { xlabel: T('log.axis.time') }) : el('p', { className: 'bl-note', text: T('log.pick') }));
          state.last.plotted = chosen;
        };
        pick.addEventListener('change', draw);
        const csv = () => { const chosen = [...pick.selectedOptions].map((o) => o.value); const L = ['signal,time_s,value,unit']; for (const n of chosen) state.series[n].t.forEach((t, i) => L.push([JSON.stringify(n), t, state.series[n].v[i], JSON.stringify(state.series[n].unit || '')].join(','))); host.download('signals.csv', L.join('\n') + '\n', 'text/csv'); say(T('log.saved')); };
        out.append(el('p', { className: 'bl-note', 'data-bus-loginfo': '', text: T('log.info', { frames: state.frames.length, format: T('log.format.' + state.logFormat), decoded: state.last.decoded ?? 0, unknown: state.last.unknownIds ?? 0 }) + (state.db ? '' : ' ' + T('log.nodb')) }),
          names.length ? field(T('log.signals'), pick, T('log.signals.hint'), true) : null, pic,
          el('div', { className: 'bl-row' }, button(T('log.csv'), 'download', csv, { 'data-bus-act': 'log-csv' }), button(T('log.save.candump'), 'download', () => host.download('log.log', writeCandump(state.frames), 'text/plain'), { 'data-bus-act': 'log-candump' }), button(T('log.save.asc'), 'download', () => host.download('log.asc', writeAsc(state.frames), 'text/plain'), { 'data-bus-act': 'log-asc' }),
            ...(host.actions || []).map((a) => button(a.label, 'pencil', async () => { try { say(String(await a.run({ series: [...pick.selectedOptions].map((o) => ({ name: o.value, ...state.series[o.value] })), t0: state.frames[0].t }))); } catch (e) { say(String(e.message || e), true); } }, { 'data-bus-act': 'host-' + a.id }))),
          fold(T('log.ids'), false, el('div', { className: 'bl-scroll' }, table([T('db.col.id'), T('log.col.count'), T('log.col.mean'), T('log.col.min'), T('log.col.max')], idStats(state.frames).map((s) => ['0x' + s.key.replace(/^x/, '') + (s.extended ? ' x' : ''), s.count, s.meanMs === null ? '' : fmt(s.meanMs, 4), s.minMs === null ? '' : fmt(s.minMs, 4), s.maxMs === null ? '' : fmt(s.maxMs, 4)]), { mono: [0], attrs: { 'data-bus-table': 'ids' } }))));
        if (names.length) draw();
      };
      redo.log();
    } },
    { id: 'sim', title: T('tab.sim'), render(body) {
      const out = el('div'), res = el('div', { 'data-bus-simresult': '' });
      body.append(el('p', { className: 'bl-note', text: T('sim.intro') }), out, res);
      redo.sim = () => {
        out.replaceChildren(); res.replaceChildren();
        if (!state.db) { out.append(el('p', { className: 'bl-note', text: T('db.none') }), el('div', { className: 'bl-row' }, button(T('db.sample'), 'file-earmark-text', () => loadDbc(SAMPLE_DBC, 'sample.dbc'), { 'data-bus-act': 'sim-sample' }))); return; }
        const under = select([['', T('sim.under.none')], ...state.db.nodes.map((n) => [n, n])], state.db.nodes[state.db.nodes.length - 1] || '', { 'data-bus': 'under' }), secs = el('input', { type: 'number', min: '0.1', max: '600', step: '0.1', value: '2', 'data-bus': 'seconds' });
        const rows = Object.entries(state.rules).filter(([, r]) => r.kind === 'counter' || r.kind === 'checksum').map(([k, r]) => {
          const kind = select([['counter', T('sim.kind.counter')], ['checksum', T('sim.kind.checksum')], ['const', T('sim.kind.const')]], r.kind), fn = select(Object.keys(CHECKSUMS).filter((n) => n !== 'crc8').map((n) => [n, T('sim.fn.' + n) === 'busanalysis.sim.fn.' + n ? n : T('sim.fn.' + n)]), r.fn || 'xor8', { 'data-bus-fn': k });
          const sync = () => { state.rules[k] = kind.value === 'checksum' ? { kind: 'checksum', fn: fn.value } : kind.value === 'counter' ? { kind: 'counter', step: 1 } : { kind: 'const', value: 0 }; fn.hidden = kind.value !== 'checksum'; };
          kind.addEventListener('change', sync); fn.addEventListener('change', sync); fn.hidden = r.kind !== 'checksum';
          return [k, kind, fn];
        });
        const run = () => {
          const r = simulate(Math.max(0.1, Math.min(600, Number(secs.value) || 2)), under.value), jumps = r.check.counters.reduce((a, c) => a + c.jumps, 0), badSum = r.check.checksums.reduce((a, c) => a + c.bad, 0);
          res.replaceChildren(el('p', { className: jumps || badSum ? 'bl-bad' : 'bl-ok', 'data-bus-simcheck': '', text: T('sim.check', { counters: r.check.counters.length, jumps, checksums: r.check.checksums.length, bad: badSum }) }),
            fold(T('sim.plan'), true, table([T('db.col.message'), T('db.col.sender'), T('db.col.cycle')], r.plan.map((p) => [p.message, p.sender, p.cycleMs]), { attrs: { 'data-bus-table': 'plan' } })),
            fold(T('sim.frames', { n: Math.min(100, r.frames.length) }), false, el('div', { className: 'bl-scroll' }, table([T('log.col.time'), T('db.col.id'), T('log.col.data')], r.frames.slice(0, 100).map((f) => [f.t.toFixed(3), '0x' + f.id.toString(16).toUpperCase(), toHex(f.data)]), { mono: [1, 2], attrs: { 'data-bus-table': 'simframes' } }))));
        };
        out.append(el('div', { className: 'bl-grid' }, field(T('sim.under'), under, T('sim.under.hint')), field(T('sim.seconds'), secs)),
          rows.length ? fold(T('sim.rules'), true, el('p', { className: 'bl-note', text: T('sim.rules.hint') }), table([T('db.col.signal'), T('sim.col.rule'), T('sim.col.fn')], rows, { attrs: { 'data-bus-table': 'rules' } })) : null,
          el('div', { className: 'bl-row' }, button(T('sim.run'), 'play-fill', run, { primary: true, 'data-bus-act': 'sim-run' })));
      };
      redo.sim();
    } },
    { id: 'diag', title: T('tab.diag'), render(body) {
      let ecu = diag.createEcu();
      const preset = select(DIAG_PRESETS.map(([hex, name]) => [hex, name + ': ' + hex]), DIAG_PRESETS[0][0], { 'data-bus': 'diag-preset' }), req = el('input', { type: 'text', value: DIAG_PRESETS[0][0], className: 'form-control form-control-sm bl-mono', 'data-bus': 'diag-request' }), out = el('div', { 'data-bus-diag': '' });
      preset.addEventListener('change', () => { req.value = preset.value; });
      const send = () => {
        try {
          const bytes = parseHex(req.value), frames = diag.exchange(bytes, { blockSize: 0 }), ans = ecu.answer(bytes), back = ans.length ? diag.exchange(ans, { blockSize: 0 }) : [];
          const dq = diag.decodeMessage(bytes), da = ans.length ? diag.decodeMessage(ans) : null;
          state.last.diag = { request: toHex(bytes), answer: toHex(ans), requestText: diag.describe(dq), answerText: da ? diag.describe(da) : '' };
          out.replaceChildren(el('p', { 'data-bus-diag-req': '', text: T('diag.request') + ' ' + diag.describe(dq) }), el('p', { className: da && da.kind === 'negative' ? 'bl-warn' : 'bl-ok', 'data-bus-diag-ans': '', text: T('diag.answer') + ' ' + (da ? diag.describe(da) : T('diag.silent')) }),
            table([T('diag.col.who'), T('diag.col.frame'), T('log.col.data')], [...frames.map((f) => [T(f.from === 'sender' ? 'diag.tester' : 'diag.unit'), frameKind(f.data), toHex(f.data)]), ...back.map((f) => [T(f.from === 'sender' ? 'diag.unit' : 'diag.tester'), frameKind(f.data), toHex(f.data)])], { mono: [2], attrs: { 'data-bus-table': 'diagframes' } }));
          say(T('diag.done'));
        } catch (e) { say(T('hex.bad'), true); }
      };
      const frameKind = (d) => T('diag.kind.' + ['single', 'first', 'consecutive', 'flow'][d[0] >> 4]);
      const hex = el('textarea', { rows: 2, className: 'form-control form-control-sm', 'data-bus': 'diag-hex', placeholder: '7F 22 31' }), words = el('p', { 'data-bus-diag-words': '' });
      body.append(el('p', { className: 'bl-note bl-warn', text: T('diag.unchecked') }), el('div', { className: 'bl-grid' }, field(T('diag.preset'), preset), field(T('diag.bytes'), req, T('diag.bytes.hint'))),
        el('div', { className: 'bl-row' }, button(T('diag.send'), 'send', send, { primary: true, 'data-bus-act': 'diag-send' }), button(T('diag.reset'), 'arrow-counterclockwise', () => { ecu = diag.createEcu(); out.replaceChildren(); say(T('diag.resetDone')); }, { 'data-bus-act': 'diag-reset' })), out,
        fold(T('diag.decode'), false, field(T('diag.decode.label'), hex, null, true), el('div', { className: 'bl-row' }, button(T('decode'), 'search', () => { try { words.textContent = diag.describe(diag.decodeMessage(parseHex(hex.value))); } catch { words.textContent = T('hex.bad'); } }, { 'data-bus-act': 'diag-decode' })), words),
        fold(T('diag.simnote.title'), false, el('p', { className: 'bl-note', text: T('diag.simnote') })));
    } },
    { id: 'xcp', title: T('tab.xcp'), render(body) {
      let slave = xcp.createSlave({ memory: { 0x1000: [0x11, 0x22, 0x33, 0x44, 0x55, 0x66, 0x77, 0x88] } });
      const cmd = select(Object.keys(xcp.COMMANDS), 'CONNECT', { 'data-bus': 'xcp-cmd' }), addr = el('input', { type: 'text', value: '0x1000', 'data-bus': 'xcp-addr' }), count = el('input', { type: 'number', min: '1', max: '7', value: '4', 'data-bus': 'xcp-count' }), data = el('input', { type: 'text', value: 'AA BB', className: 'form-control form-control-sm bl-mono', 'data-bus': 'xcp-data' }), log = [], out = el('div', { 'data-bus-xcp': '' }); // i18n-ignore: protocol service names and a command name used as a preset value
      const send = () => {
        try {
          const bytes = xcp.build(cmd.value, { address: Number(addr.value) || 0, count: Number(count.value) || 1, data: parseHex(data.value) }), ans = slave.answer(bytes), d = xcp.decodeAnswer(ans, cmd.value);
          const text = d.kind === 'error' ? T('xcp.error', { code: '0x' + d.code.toString(16).toUpperCase().padStart(2, '0'), reason: d.reason || '' }) : d.kind === 'positive' ? T('xcp.ok') + (d.data ? ' ' + toHex(d.data) : d.maxCto ? ' ' + T('xcp.connect', { cto: d.maxCto, dto: d.maxDto, order: T(d.msbFirst ? 'db.be' : 'db.le') }) : '') : d.kind;
          log.unshift([cmd.value, toHex(bytes), toHex(ans), text]); state.last.xcp = { command: toHex(bytes), answer: toHex(ans), text };
          out.replaceChildren(table([T('xcp.col.command'), T('xcp.col.sent'), T('xcp.col.answer'), T('xcp.col.meaning')], log.slice(0, 30), { mono: [1, 2], attrs: { 'data-bus-table': 'xcp' } }));
          say(T('xcp.done'));
        } catch (e) { say(T('hex.bad'), true); }
      };
      body.append(el('p', { className: 'bl-note bl-warn', text: T('xcp.unchecked') }), el('div', { className: 'bl-grid' }, field(T('xcp.command'), cmd), field(T('xcp.address'), addr, T('xcp.address.hint')), field(T('xcp.count'), count), field(T('xcp.data'), data)),
        el('div', { className: 'bl-row' }, button(T('xcp.send'), 'send', send, { primary: true, 'data-bus-act': 'xcp-send' }), button(T('diag.reset'), 'arrow-counterclockwise', () => { slave = xcp.createSlave({ memory: { 0x1000: [0x11, 0x22, 0x33, 0x44, 0x55, 0x66, 0x77, 0x88] } }); log.length = 0; out.replaceChildren(); }, { 'data-bus-act': 'xcp-reset' })), out, el('p', { className: 'bl-note', text: T('xcp.simnote') }));
    } },
    { id: 'ocpp', title: T('tab.ocpp'), render(body) {
      const ver = select(ocpp.VERSIONS.map((v) => [v, 'OCPP ' + v]), '1.6', { 'data-bus': 'ocpp-version' }), tag = el('input', { type: 'text', value: 'CC-TAG-1', 'data-bus': 'ocpp-tag' }), out = el('div', { 'data-bus-ocpp': '' });
      const run = () => {
        const s = ocpp.runSession(ver.value, { idTag: tag.value }), bad = s.transcript.filter((x) => !x.check.ok).length;
        state.last.ocpp = { version: ver.value, frames: s.transcript.length, bad, energyWh: s.station.energyWh, calls: s.transcript.filter((x) => x.check.type === 'call').map((x) => x.check.action) };
        out.replaceChildren(el('p', { className: bad ? 'bl-bad' : 'bl-ok', 'data-bus-ocpp-result': '', text: T('ocpp.result', { frames: s.transcript.length, bad, energy: s.station.energyWh }) }),
          el('div', { className: 'bl-scroll' }, table([T('ocpp.col.from'), T('ocpp.col.kind'), T('ocpp.col.message'), T('ocpp.col.check'), T('ocpp.col.text')], s.transcript.map((x) => [T('ocpp.' + x.from), T('ocpp.type.' + x.check.type), x.check.action || '', x.check.ok ? T('ok') : x.check.problems.map((p) => p.path + ': ' + p.why).join('; '), x.text.length > 140 ? x.text.slice(0, 140) + ' …' : x.text]), { mono: [4], attrs: { 'data-bus-table': 'ocpp' } })));
        say(T('ocpp.done'));
      };
      const msg = el('textarea', { rows: 4, className: 'form-control form-control-sm', 'data-bus': 'ocpp-message' }), verdict = el('div', { 'data-bus-ocpp-check': '' });
      msg.value = '[2,"19223201","BootNotification",{"chargePointVendor":"VendorX","chargePointModel":"SingleSocketCharger"}]';
      const check = () => {
        const r = ocpp.checkFrame(ver.value, msg.value);
        state.last.ocppCheck = { ok: r.ok, problems: r.problems.map((p) => p.path + ':' + p.kind) };
        verdict.replaceChildren(r.ok ? el('p', { className: 'bl-ok', text: T('ocpp.check.ok', { type: T('ocpp.type.' + r.type), action: r.action || '' }) }) : table([T('ocpp.col.where'), T('ocpp.col.problem')], r.problems.map((p) => [p.path || '–', T('ocpp.kind.' + p.kind) + ': ' + p.why]), { attrs: { 'data-bus-table': 'ocppcheck' } }));
      };
      body.append(el('p', { className: 'bl-note', text: T('ocpp.intro') }), el('div', { className: 'bl-grid' }, field(T('ocpp.version'), ver), field(T('ocpp.tag'), tag, T('ocpp.tag.hint'))),
        el('div', { className: 'bl-row' }, button(T('ocpp.run'), 'play-fill', run, { primary: true, 'data-bus-act': 'ocpp-run' })), out,
        fold(T('ocpp.check.title'), true, field(T('ocpp.check.label'), msg, T('ocpp.check.hint', { list: ocpp.actions(ver.value).join(', ') }), true), el('div', { className: 'bl-row' }, button(T('ocpp.check.button'), 'check2-circle', check, { 'data-bus-act': 'ocpp-check' })), verdict));
    } },
    { id: 'tele', title: T('tab.tele'), render(body) {
      const proto = select([['iec104', 'IEC 60870-5-104'], ['dnp3', 'DNP3']], 'iec104', { 'data-bus': 'tele-proto' }), hex = el('textarea', { rows: 3, className: 'form-control form-control-sm', 'data-bus': 'tele-hex' }), out = el('div', { 'data-bus-tele': '' }), samples = el('div', { className: 'bl-row' });
      const decode = () => {
        try {
          const b = parseHex(hex.value), rows = [];
          if (proto.value === 'iec104') for (const f of tc.decode104(b)) {
            if (f.error && !f.kind) { rows.push({ cells: ['', T('tele.error'), f.error, ''], className: 'bl-bad' }); continue; }
            const a = f.asdu;
            rows.push([f.kind, f.kind === 'U' ? f.function : f.kind === 'S' ? T('tele.recv', { n: f.receiveNumber }) : a.typeName + (a.typeText ? ' (' + a.typeText + ')' : ''), f.kind === 'I' ? T('tele.i.line', { send: f.sendNumber, recv: f.receiveNumber, cause: a.causeText || a.cause, ca: a.commonAddress }) : '', f.kind === 'I' ? a.objects.map((o) => o.address + ' = ' + (o.time && o.value === undefined ? o.time.iso : fmt(o.value, 6)) + (o.state ? ' (' + o.state + ')' : '') + (o.time && o.value !== undefined ? ' @ ' + o.time.iso : '') + (o.quality && o.quality.invalid ? ' ' + T('tele.invalid') : '')).join('; ') + (a.error ? ' ' + a.error : '') : '']);
          } else for (const f of tc.decodeDnp3(b)) {
            if (f.error && f.length === undefined) { rows.push({ cells: ['', T('tele.error'), f.error, ''], className: 'bl-bad' }); continue; }
            rows.push({ cells: [f.source + ' → ' + f.destination, (f.functionName || f.function) + (f.app ? ' / ' + (f.app.functionName || f.app.function) : ''), T(f.crcOk ? 'tele.crc.ok' : 'tele.crc.bad'), f.app ? f.app.headers.map((h) => 'g' + h.group + 'v' + h.variation + (h.name ? ' ' + h.name : '') + (h.items.length ? ': ' + h.items.map((i) => i.index + ' = ' + (i.value !== undefined ? fmt(Number(i.value), 6) : i.code !== undefined ? T('tele.code', { n: i.code }) : i.timeMs)).join(', ') : '')).join('; ') + (f.app.error ? ' ' + f.app.error : '') : (f.error || '')], className: f.crcOk ? '' : 'bl-bad' });
          }
          state.last.tele = rows.map((r) => (Array.isArray(r) ? r : r.cells).join(' | '));
          out.replaceChildren(table(proto.value === 'iec104' ? [T('tele.col.kind'), T('tele.col.what'), T('tele.col.header'), T('tele.col.objects')] : [T('tele.col.route'), T('tele.col.what'), T('tele.col.crc'), T('tele.col.objects')], rows, { attrs: { 'data-bus-table': 'tele' } }));
          say(T('tele.done', { n: rows.length }));
        } catch (e) { say(T('hex.bad'), true); }
      };
      const fill = () => { samples.replaceChildren(...SAMPLES_TC[proto.value].map((s, i) => button(T('tele.sample', { n: i + 1 }), 'file-earmark-binary', () => { hex.value = s; decode(); }, { 'data-bus-act': 'tele-sample-' + (i + 1) }))); };
      proto.addEventListener('change', () => { hex.value = ''; out.replaceChildren(); fill(); });
      fill();
      body.append(el('p', { className: 'bl-note bl-warn', text: T('tele.unchecked') }), el('div', { className: 'bl-grid' }, field(T('tele.proto'), proto), field(T('tele.hex'), hex, T('tele.hex.hint'), false)), samples,
        el('div', { className: 'bl-row' }, button(T('decode'), 'search', decode, { primary: true, 'data-bus-act': 'tele-decode' })), out, fold(T('tele.types.title'), false, el('p', { className: 'bl-note', text: T('tele.types') })));
    } },
    { id: 'iface', title: T('tab.iface'), render(body) {
      const name = el('input', { type: 'text', value: 'can0', 'data-bus': 'iface-name' }), secs = el('input', { type: 'number', min: '1', max: '600', value: '5', 'data-bus': 'iface-seconds' }), line = el('p', { className: 'bl-note', 'data-bus-iface': '', text: T(host.runner ? 'iface.studio' : 'iface.web') });
      const listen = async () => {
        if (!host.runner) { say(T('iface.web'), true); return; }
        try { say(T('iface.listening', { s: secs.value })); const r = await host.runner.run({ kind: 'can', iface: name.value.trim(), seconds: Number(secs.value) || 5 }, await host.script()); if (!r.ok) throw new Error(r.error); loadLog(r.log, name.value); tabset.show('log'); } catch (e) { say(T('iface.failed', { why: T('iface.why.' + (['not_found', 'bad_interface', 'studio_only', 'no_node', 'not_allowed', 'cancelled'].includes(e.code || e.message) ? e.code || e.message : 'other')) }), true); }
      };
      const b = button(T('iface.listen'), 'ethernet', listen, { primary: true, 'data-bus-act': 'iface-listen', disabled: !host.runner });
      if (!host.runner) tip(b, T('iface.web'));
      body.append(line, el('p', { className: 'bl-note', text: T('iface.how') }), el('div', { className: 'bl-grid' }, field(T('iface.name'), name, T('iface.name.hint')), field(T('iface.seconds'), secs)), el('div', { className: 'bl-row' }, b), el('p', { className: 'bl-note bl-warn', text: T('iface.untested') }));
    } },
    ...extra.tabs,
  ]);
  try { const saved = host.storage && host.storage.get('dbc'); if (saved && typeof saved.text === 'string' && saved.text.length < 2e6) loadDbc(saved.text, saved.name || ''); } catch { /* nothing kept */ }
  const keep = () => { try { if (state.db && host.storage) host.storage.set('dbc', { name: state.dbName, text: writeDbc(state.db) }); } catch { /* storage full or blocked */ } };
  return { state, ...extra.api, loadDbc: (t, n) => { const d = loadDbc(t, n); keep(); return d; }, loadLog, simulate, show: tabset.show, unmount() { keep(); panel.remove(); if (style) style.remove(); } };
}
