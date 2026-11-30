/* SPDX-License-Identifier: Apache-2.0 */
/**
 * constraints.js — FPGA pin and clock constraints, read and written (0.12 EC.16). DOM-free. Written from the formats' public
 * descriptions; no tool's code was read. Exactly these five text formats, and in each exactly the lines listed (every other line is
 * kept as it is and written back at the end, so nothing a person wrote is lost):
 *
 *   xdc   Tcl-style pin and timing file:  set_property PACKAGE_PIN | IOSTANDARD | PULLUP | PULLDOWN | DRIVE | SLEW <v> [get_ports <p>]
 *                                         set_property -dict { NAME value … } [get_ports <p>]
 *                                         create_clock -period <ns> [-name <n>] [-waveform {r f}] [get_ports <p>]
 *   sdc   Tcl-style timing file:          create_clock (as above) only
 *   qsf   Tcl-style settings file:        set_location_assignment PIN_<pin> -to <p>
 *                                         set_instance_assignment -name IO_STANDARD | WEAK_PULL_UP_RESISTOR | CURRENT_STRENGTH_NEW | SLEW_RATE <v> -to <p>
 *                                         set_global_assignment -name FAMILY | DEVICE | TOP_LEVEL_ENTITY <v>
 *   pcf   open-flow pin file (iCE40):     set_io [-nowarn] [-pullup yes|no] <p> <pin>      set_frequency <net> <MHz>
 *   lpf   open-flow pin file (ECP5):      LOCATE COMP "<p>" SITE "<pin>";   IOBUF PORT "<p>" IO_TYPE=… PULLMODE=UP|DOWN|NONE DRIVE=… SLEWRATE=…;
 *                                         FREQUENCY PORT|NET "<p>" <n> MHZ;
 *
 *   cons = { pins: [{ port, pin, iostandard, pull: '' | 'up' | 'down' | 'none', drive, slew }], clocks: [{ name, port, periodNs, waveform? }],
 *            device: { family, part, top }, other: [lines kept] }
 *   readConstraints(kind, text) → { cons, problems }      writeConstraints(kind, cons) → { text, problems }
 *   kindOfFile(name) → 'xdc' | 'sdc' | 'qsf' | 'pcf' | 'lpf' | ''
 *   mergeConstraints(a, b) → a with b's pins and clocks laid over it;   checkConstraints(cons, ports) → problems
 * I/O standard names are each vendor's own words: they are kept as typed and never translated between formats (a note says so
 * when a file is written in another format than it was read in).
 */
import { msg } from '../messages.js';
export const KINDS = Object.freeze(['xdc', 'sdc', 'qsf', 'pcf', 'lpf']);
export const kindOfFile = (name) => { const m = /\.([a-z0-9]+)$/i.exec(name || ''); const e = m ? m[1].toLowerCase() : ''; return KINDS.includes(e) ? e : ''; };
export const emptyConstraints = () => ({ pins: [], clocks: [], device: { family: '', part: '', top: '' }, other: [] });
const P = (code, text, severity = 'warning', line = 0) => ({ code, text, severity, line, source: 'fpga-constraints' });
const num = (v) => String(+Number(v).toPrecision(12));

/** Tcl commands of a file: [{ words: [text], line, raw }]. A word in braces or quotes loses them; a [bracket] word keeps its inside as text. */
export function tclCommands(text) {
  const out = [], s = String(text).replace(/\\\r?\n/g, ' ');
  let i = 0, line = 1;
  const n = s.length;
  while (i < n) {
    while (i < n && (s[i] === ' ' || s[i] === '\t' || s[i] === '\r' || s[i] === '\n' || s[i] === ';')) { if (s[i] === '\n') line++; i++; }
    if (i >= n) break;
    const start = i, startLine = line;
    if (s[i] === '#') { while (i < n && s[i] !== '\n') i++; out.push({ words: [], comment: true, line: startLine, raw: s.slice(start, i) }); continue; }
    const words = [];
    while (i < n && s[i] !== '\n' && s[i] !== ';') {
      if (s[i] === ' ' || s[i] === '\t' || s[i] === '\r') { i++; continue; }
      let w = '';
      if (s[i] === '{' || s[i] === '[') {
        const open = s[i], close = open === '{' ? '}' : ']'; let depth = 0; const a = i;
        for (; i < n; i++) { if (s[i] === open) depth++; else if (s[i] === close && --depth === 0) { i++; break; } else if (s[i] === '\n') line++; }
        w = s.slice(a + 1, i - 1); words.push({ t: open === '{' ? 'brace' : 'bracket', v: w.trim() }); continue;
      }
      if (s[i] === '"') { const a = ++i; while (i < n && s[i] !== '"') { if (s[i] === '\\') i++; i++; } w = s.slice(a, i); i++; words.push({ t: 'word', v: w }); continue; }
      const a = i; while (i < n && !' \t\r\n;'.includes(s[i])) { if (s[i] === '[') { let d = 0; for (; i < n; i++) { if (s[i] === '[') d++; else if (s[i] === ']' && --d === 0) break; } } i++; }
      words.push({ t: 'word', v: s.slice(a, i) });
    }
    out.push({ words, line: startLine, raw: s.slice(start, i).trim() });
  }
  return out;
}
/** The port a [get_ports …] word names (first one), or a plain word. */
function portOf(w) {
  if (!w) return '';
  let v = w.v;
  if (w.t === 'bracket' || /^get_ports\b/.test(v)) { const m = /^get_ports\s+(.*)$/s.exec(v.trim()); if (!m) return ''; v = m[1].trim(); }
  v = v.replace(/^\{\s*|\s*\}$/g, '').replace(/^"|"$/g, '').trim();
  return v.split(/\s+/)[0] || '';
}
const pinFor = (cons, port) => { let p = cons.pins.find((x) => x.port === port); if (!p) cons.pins.push((p = { port, pin: '', iostandard: '', pull: '', drive: '', slew: '' })); return p; };

function applyProp(p, name, value) {
  const k = name.toUpperCase(), v = String(value);
  if (k === 'PACKAGE_PIN' || k === 'LOC') p.pin = v;
  else if (k === 'IOSTANDARD') p.iostandard = v;
  else if (k === 'PULLUP') { if (/^(true|1|yes)$/i.test(v)) p.pull = 'up'; }
  else if (k === 'PULLDOWN') { if (/^(true|1|yes)$/i.test(v)) p.pull = 'down'; }
  else if (k === 'PULLTYPE') p.pull = /up/i.test(v) ? 'up' : /down/i.test(v) ? 'down' : 'none';
  else if (k === 'DRIVE') p.drive = v;
  else if (k === 'SLEW') p.slew = v;
  else return false;
  return true;
}
function readClock(c, cons, problems) {
  const w = c.words, ck = { name: '', port: '', periodNs: 0 };
  for (let i = 1; i < w.length; i++) {
    const v = w[i].v;
    if (v === '-period') ck.periodNs = Number(w[++i]?.v);
    else if (v === '-name') ck.name = w[++i]?.v || '';
    else if (v === '-waveform') { const e = (w[++i]?.v || '').trim().split(/\s+/).map(Number); if (e.length === 2 && e.every(Number.isFinite)) ck.waveform = e; }
    else if (v === '-add') continue;
    else if (w[i].t === 'bracket' || /^get_ports/.test(v)) ck.port = portOf(w[i]);
    else if (!v.startsWith('-')) ck.port = ck.port || portOf(w[i]);
  }
  if (!(ck.periodNs > 0)) { problems.push(P('con.clock.period', msg('chip.say.fpga.constraints.a_create_clock_line_has_no'), 'error', c.line)); return false; }
  if (!ck.name) ck.name = ck.port || 'clk';
  cons.clocks = cons.clocks.filter((x) => x.name !== ck.name); cons.clocks.push(ck);
  return true;
}

export function readConstraints(kind, text) {
  const cons = emptyConstraints(), problems = [];
  if (!KINDS.includes(kind)) return { cons, problems: [P('con.kind', msg('chip.say.fpga.constraints.not_a_constraint_format_this_reads', { kind }), 'error')] };
  if (kind === 'lpf') {
    for (const [idx, rawLine] of String(text).split(/\r?\n/).entries()) {
      const raw = rawLine.trim(); if (!raw) continue;
      const line = raw.replace(/\s*(#|\/\/).*$/, '').trim(); if (!line) { cons.other.push(raw); continue; }
      let m;
      if ((m = /^LOCATE\s+COMP\s+"([^"]+)"\s+SITE\s+"([^"]+)"\s*;?$/i.exec(line))) pinFor(cons, m[1]).pin = m[2];
      else if ((m = /^IOBUF\s+PORT\s+"([^"]+)"\s+(.*?);?$/i.exec(line))) {
        const p = pinFor(cons, m[1]); let all = true;
        for (const kv of m[2].trim().split(/\s+/)) { const [k, v = ''] = kv.split('='); const K = k.toUpperCase(); if (K === 'IO_TYPE') p.iostandard = v; else if (K === 'PULLMODE') p.pull = v.toLowerCase(); else if (K === 'DRIVE') p.drive = v; else if (K === 'SLEWRATE') p.slew = v; else all = false; }
        if (!all) cons.other.push(raw);
      } else if ((m = /^FREQUENCY\s+(PORT|NET)\s+"([^"]+)"\s+([\d.eE+-]+)\s*(MHZ|KHZ|HZ)\s*;?$/i.exec(line))) {
        const hz = Number(m[3]) * ({ MHZ: 1e6, KHZ: 1e3, HZ: 1 })[m[4].toUpperCase()];
        if (!(hz > 0)) problems.push(P('con.clock.period', msg('chip.say.fpga.constraints.a_frequency_line_has_no_usable'), 'error', idx + 1)); else { cons.clocks = cons.clocks.filter((x) => x.name !== m[2]); cons.clocks.push({ name: m[2], port: m[2], periodNs: 1e9 / hz }); }
      } else cons.other.push(raw);
    }
    return { cons, problems };
  }
  for (const c of tclCommands(text)) {
    if (c.comment) { cons.other.push(c.raw); continue; }
    const w = c.words, cmd = w[0]?.v;
    let used = false;
    if (kind === 'pcf') {
      if (cmd === 'set_io') {
        const rest = []; let pull = '';
        for (let i = 1; i < w.length; i++) { const v = w[i].v; if (v === '-nowarn') continue; if (v === '-pullup') { pull = /^yes$/i.test(w[++i]?.v || '') ? 'up' : 'none'; continue; } if (v === '-pullup_resistor') { i++; continue; } if (v.startsWith('-')) continue; rest.push(v); }
        if (rest.length >= 2) { const p = pinFor(cons, rest[0]); p.pin = rest[1]; if (pull) p.pull = pull; used = true; } else problems.push(P('con.line', msg('chip.say.fpga.constraints.a_set_io_line_needs_a'), 'error', c.line));
      } else if (cmd === 'set_frequency' && w.length >= 3) { const mhz = Number(w[2].v); if (mhz > 0) { cons.clocks = cons.clocks.filter((x) => x.name !== w[1].v); cons.clocks.push({ name: w[1].v, port: w[1].v, periodNs: 1000 / mhz }); used = true; } }
    } else if (kind === 'qsf') {
      const opt = (name) => { const i = w.findIndex((x) => x.v === name); return i >= 0 ? w[i + 1]?.v ?? '' : null; };
      if (cmd === 'set_location_assignment' && opt('-to') !== null && w[1]) { pinFor(cons, opt('-to')).pin = w[1].v.replace(/^PIN_/i, ''); used = true; }
      else if (cmd === 'set_instance_assignment' && opt('-to') !== null && opt('-name') !== null) {
        const p = () => pinFor(cons, opt('-to')), nm = opt('-name').toUpperCase(), i = w.findIndex((x) => x.v === '-name'), val = w.filter((x, k) => k > 0 && k !== i && k !== i + 1 && x.v !== '-to' && w[k - 1].v !== '-to')[0]?.v ?? '';
        if (nm === 'IO_STANDARD') { p().iostandard = val; used = true; } else if (nm === 'WEAK_PULL_UP_RESISTOR') { p().pull = /^on$/i.test(val) ? 'up' : 'none'; used = true; } else if (nm === 'CURRENT_STRENGTH_NEW') { p().drive = val; used = true; } else if (nm === 'SLEW_RATE') { p().slew = val; used = true; }
      } else if (cmd === 'set_global_assignment' && opt('-name') !== null) {
        const nm = opt('-name').toUpperCase(), i = w.findIndex((x) => x.v === '-name'), val = w[i + 2]?.v ?? '';
        if (nm === 'FAMILY') { cons.device.family = val; used = true; } else if (nm === 'DEVICE') { cons.device.part = val; used = true; } else if (nm === 'TOP_LEVEL_ENTITY') { cons.device.top = val; used = true; }
      }
    } else {   // xdc, sdc
      if (cmd === 'create_clock') used = readClock(c, cons, problems);
      else if (kind === 'xdc' && cmd === 'set_property') {
        const port = portOf(w[w.length - 1]);
        if (port && (w[w.length - 1].t === 'bracket' || /^get_ports/.test(w[w.length - 1].v))) {
          if (w[1]?.v === '-dict' && w[2]) { const kv = w[2].v.trim().split(/\s+/); const p = pinFor(cons, port); used = kv.length >= 2; for (let i = 0; i + 1 < kv.length; i += 2) if (!applyProp(p, kv[i], kv[i + 1])) used = false; if (!used && kv.length >= 2) { cons.other.push(c.raw); used = true; problems.push(P('con.prop', msg('chip.say.fpga.constraints.line_sets_a_property_this_does', { line: c.line }), 'note', c.line)); } }
          else if (w.length === 4) used = applyProp(pinFor(cons, port), w[1].v, w[2].v);
          if (!used) cons.pins = cons.pins.filter((p) => p.pin || p.iostandard || p.pull || p.drive || p.slew);
        }
      }
    }
    if (!used) cons.other.push(c.raw);
  }
  return { cons, problems };
}

export function writeConstraints(kind, cons, { from = '' } = {}) {
  const problems = [], L = [];
  if (!KINDS.includes(kind)) return { text: '', problems: [P('con.kind', msg('chip.say.fpga.constraints.not_a_constraint_format_this_writes', { kind }), 'error')] };
  if (from && from !== kind && cons.pins.some((p) => p.iostandard) && !(from === 'sdc' || kind === 'sdc')) problems.push(P('con.iostandard', msg('chip.say.fpga.constraints.i_o_standard_names_are_each'), 'note'));
  const q = (s) => (/^[\w./$-]+$/.test(s) ? s : '{' + s + '}');
  const pins = cons.pins.filter((p) => p.port);
  if (kind === 'xdc' || kind === 'sdc') {
    if (kind === 'xdc') for (const p of pins) {
      if (p.pin) L.push('set_property PACKAGE_PIN ' + p.pin + ' [get_ports ' + q(p.port) + ']');
      if (p.iostandard) L.push('set_property IOSTANDARD ' + q(p.iostandard) + ' [get_ports ' + q(p.port) + ']');
      if (p.pull === 'up') L.push('set_property PULLUP true [get_ports ' + q(p.port) + ']');
      if (p.pull === 'down') L.push('set_property PULLDOWN true [get_ports ' + q(p.port) + ']');
      if (p.drive) L.push('set_property DRIVE ' + p.drive + ' [get_ports ' + q(p.port) + ']');
      if (p.slew) L.push('set_property SLEW ' + p.slew + ' [get_ports ' + q(p.port) + ']');
    }
    for (const c of cons.clocks) L.push('create_clock -period ' + num(c.periodNs) + ' -name ' + q(c.name || c.port) + (c.waveform ? ' -waveform {' + c.waveform.map(num).join(' ') + '}' : '') + ' [get_ports ' + q(c.port || c.name) + ']');
  } else if (kind === 'qsf') {
    const s = (v) => (/^[\w.$-]+$/.test(v) ? v : '"' + v + '"');
    if (cons.device.family) L.push('set_global_assignment -name FAMILY ' + s(cons.device.family));
    if (cons.device.part) L.push('set_global_assignment -name DEVICE ' + s(cons.device.part));
    if (cons.device.top) L.push('set_global_assignment -name TOP_LEVEL_ENTITY ' + s(cons.device.top));
    for (const p of pins) {
      if (p.pin) L.push('set_location_assignment PIN_' + p.pin.replace(/^PIN_/i, '') + ' -to ' + s(p.port));
      if (p.iostandard) L.push('set_instance_assignment -name IO_STANDARD ' + s(p.iostandard) + ' -to ' + s(p.port));
      if (p.pull === 'up') L.push('set_instance_assignment -name WEAK_PULL_UP_RESISTOR ON -to ' + s(p.port));
      if (p.pull === 'down') problems.push(P('con.pull', msg('chip.say.fpga.constraints.a_pull_down_on_has_no', { port: p.port })));
      if (p.drive) L.push('set_instance_assignment -name CURRENT_STRENGTH_NEW ' + s(p.drive) + ' -to ' + s(p.port));
      if (p.slew) L.push('set_instance_assignment -name SLEW_RATE ' + s(p.slew) + ' -to ' + s(p.port));
    }
    if (cons.clocks.length) problems.push(P('con.clocks.sdc', msg('chip.say.fpga.constraints.clocks_are_not_part_of_this'), 'note'));
  } else if (kind === 'pcf') {
    for (const p of pins) { if (!p.pin) continue; L.push('set_io ' + (p.pull === 'up' ? '-pullup yes ' : '') + p.port + ' ' + p.pin); if (p.pull === 'down') problems.push(P('con.pull', msg('chip.say.fpga.constraints.a_pull_down_on_has_no', { port: p.port }))); if (p.iostandard || p.drive || p.slew) problems.push(P('con.pcf.extra', msg('chip.say.fpga.constraints.the_i_o_standard_drive_and', { port: p.port }), 'note')); }
    for (const c of cons.clocks) L.push('set_frequency ' + (c.port || c.name) + ' ' + num(1000 / c.periodNs));
  } else {
    for (const p of pins) {
      if (p.pin) L.push('LOCATE COMP "' + p.port + '" SITE "' + p.pin + '";');   // i18n-ignore: constraint file syntax written to a file
      const kv = [p.iostandard && 'IO_TYPE=' + p.iostandard, p.pull && 'PULLMODE=' + p.pull.toUpperCase(), p.drive && 'DRIVE=' + p.drive, p.slew && 'SLEWRATE=' + p.slew].filter(Boolean);
      if (kv.length) L.push('IOBUF PORT "' + p.port + '" ' + kv.join(' ') + ';');   // i18n-ignore: constraint file syntax written to a file
    }
    for (const c of cons.clocks) L.push('FREQUENCY PORT "' + (c.port || c.name) + '" ' + num(1000 / c.periodNs) + ' MHZ;');   // i18n-ignore: constraint file syntax written to a file
  }
  for (const o of cons.other || []) L.push(o);
  return { text: L.join('\n') + (L.length ? '\n' : ''), problems };
}

export function mergeConstraints(a, b) {
  const out = JSON.parse(JSON.stringify(a));
  for (const p of b.pins) { const t = pinFor(out, p.port); for (const k of ['pin', 'iostandard', 'pull', 'drive', 'slew']) if (p[k]) t[k] = p[k]; }
  for (const c of b.clocks) { out.clocks = out.clocks.filter((x) => x.name !== c.name); out.clocks.push({ ...c }); }
  for (const k of ['family', 'part', 'top']) if (b.device?.[k]) out.device[k] = b.device[k];
  for (const o of b.other || []) if (!out.other.includes(o)) out.other.push(o);
  return out;
}

/** ports: [{ name, dir, bits }] of the top module (bits = 1 for a single wire). A bus is constrained bit by bit, as name[n]. */
export function checkConstraints(cons, ports = []) {
  const out = [], names = new Set();
  for (const p of ports) { if ((p.bits || 1) > 1) for (let i = 0; i < p.bits; i++) names.add(p.name + '[' + (i + (p.lsb || 0)) + ']'); else names.add(p.name); }
  const seenPin = new Map();
  for (const p of cons.pins) {
    if (names.size && !names.has(p.port)) out.push(P('con.port.unknown', msg('chip.say.fpga.constraints.is_constrained_but_is_not_a', { port: p.port })));
    if (p.pin) { if (seenPin.has(p.pin)) out.push(P('con.pin.twice', msg('chip.say.fpga.constraints.pin_is_given_to_both_and', { pin: p.pin, get: seenPin.get(p.pin), port: p.port }), 'error')); else seenPin.set(p.pin, p.port); }
  }
  const placed = new Set(cons.pins.filter((p) => p.pin).map((p) => p.port));
  for (const n of names) if (!placed.has(n)) out.push(P('con.port.nopin', msg('chip.say.fpga.constraints.port_has_no_pin', { n })));
  for (const c of cons.clocks) { if (names.size && c.port && !names.has(c.port)) out.push(P('con.clock.port', msg('chip.say.fpga.constraints.clock_is_on_which_is_not', { name: c.name, port: c.port }))); if (!(c.periodNs > 0)) out.push(P('con.clock.period', msg('chip.say.fpga.constraints.clock_has_no_period', { name: c.name }), 'error')); }
  return out;
}
