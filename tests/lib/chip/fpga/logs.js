/* SPDX-License-Identifier: Apache-2.0 */
/**
 * logs.js — reading what the FPGA tools print (0.12 EC.16). DOM-free. Each reader takes the text of a log or report and gives
 * Problems rows and a short summary. Written from the message shapes the tools' own documentation and public logs show; the
 * samples in fpga/samples are labelled with where each came from. Vivado's, Quartus's and nextpnr's readers were checked only
 * against hand-written samples, never against a run of ours.
 *
 *   parseVivado(log, { timing, utilization }) → { rows, summary: { errors, criticals, warnings, wns, tns, whs, lut, ff, bram, dsp, bitstream } }
 *   parseQuartus(log) → { rows, summary: { errors, criticals, warnings, ok, setupSlack, holdSlack, fmax: [{ clock, mhz }] } }
 *   parseNextpnr(log) → { rows, summary: { errors, warnings, clocks: [{ clock, mhz, target, pass }], cells: [{ type, used, of }] } }
 *   parseYosysSynth(log) → { rows, summary: { errors, warnings, cells: { type: n }, total } }
 *   readFpgaResult(flow, files) → { rows, summary, bitstream: name | '' }     files = what the run handed back (name → bytes)
 */
import { msg } from '../messages.js';
const row = (code, severity, text, where = {}) => ({ code, severity, text: String(text).trim().slice(0, 500), file: where.file || '', line: where.line || 0, source: 'fpga-build' });
const lines = (t) => String(t || '').split(/\r?\n/);
const rel = (p) => String(p || '').replace(/\\/g, '/').replace(/^.*\/(?=[^/]+\/[^/]+$)/, '').replace(/^.*\//, (m) => (m.split('/').length > 2 ? '' : m));

export function parseVivado(log, { timing = '', utilization = '' } = {}) {
  const rows = [], s = { errors: 0, criticals: 0, warnings: 0, wns: null, tns: null, whs: null, lut: null, ff: null, bram: null, dsp: null, bitstream: false };
  for (const l of lines(log)) {
    const m = /^(ERROR|CRITICAL WARNING|WARNING):\s*\[([^\]]+)\]\s*(.*)$/.exec(l);
    if (m) {
      const at = /\[([^\[\]]+?):(\d+)\]\s*$/.exec(m[3]), text = (at ? m[3].slice(0, at.index) : m[3]).trim();
      const sev = m[1] === 'ERROR' ? 'error' : 'warning';
      if (m[1] === 'ERROR') s.errors++; else if (m[1] === 'CRITICAL WARNING') s.criticals++; else s.warnings++;
      if (rows.length < 500) rows.push(row('fpga.vivado.' + m[2].replace(/\s+/g, '-'), sev, (m[1] === 'CRITICAL WARNING' ? 'Critical: ' : '') + text, at ? { file: at[1].replace(/^.*[\\/]/, ''), line: Number(at[2]) } : {}));
    }
    if (/write_bitstream completed successfully|Bitgen Completed Successfully/i.test(l)) s.bitstream = true;
  }
  const tl = lines(timing || log);
  for (let i = 0; i < tl.length; i++) if (/WNS\(ns\)\s+TNS\(ns\)/.test(tl[i])) { const cols = tl[i].trim().split(/\s{2,}/), v = (tl[i + 2] || '').trim().split(/\s+/).map(Number); const ix = (n) => cols.findIndex((c) => c.startsWith(n)); if (v.length >= 2 && Number.isFinite(v[0])) { s.wns = v[ix('WNS')]; s.tns = v[ix('TNS(ns)')]; const h = ix('WHS'); if (h >= 0 && Number.isFinite(v[h])) s.whs = v[h]; break; } }
  for (const l of lines(utilization || log)) { const m = /^\|\s*(Slice LUTs|CLB LUTs|Slice Registers|CLB Registers|Block RAM Tile|DSPs)\*?\s*\|\s*(\d+)\s*\|/.exec(l); if (m) { const k = /LUT/.test(m[1]) ? 'lut' : /Reg/.test(m[1]) ? 'ff' : /RAM/.test(m[1]) ? 'bram' : 'dsp'; if (s[k] === null) s[k] = Number(m[2]); } }
  if (s.wns !== null && s.wns < 0) rows.push(row('fpga.timing', 'error', msg('chip.say.fpga.logs.timing_is_not_met_worst_setup', { wns: s.wns })));
  return { rows, summary: s };
}

export function parseQuartus(log) {
  const rows = [], s = { errors: 0, criticals: 0, warnings: 0, ok: false, setupSlack: null, holdSlack: null, fmax: [] };
  for (const l of lines(log)) {
    const m = /^\s*(Error|Critical Warning|Warning)\s*\((\d+)\):\s*(.*)$/.exec(l);
    if (m) {
      const at = /File:\s*(\S+)\s+Line:\s*(\d+)/.exec(m[3]) || /\bat\s+([\w.\-]+)\((\d+)\)/.exec(m[3]);
      const text = m[3].replace(/\s*File:\s*\S+\s+Line:\s*\d+\s*$/, '');
      if (m[1] === 'Error') s.errors++; else if (m[1] === 'Critical Warning') s.criticals++; else s.warnings++;   // i18n-ignore: token in a vendor log
      if (rows.length < 500) rows.push(row('fpga.quartus.' + m[2], m[1] === 'Error' ? 'error' : 'warning', (m[1] === 'Critical Warning' ? 'Critical: ' : '') + text, at ? { file: at[1].replace(/^.*[\\/]/, ''), line: Number(at[2]) } : {}));   // i18n-ignore: token in a vendor log
      continue;
    }
    let k;
    if ((k = /Worst-case (setup|hold) slack is\s+(-?[\d.]+)/.exec(l))) { const v = Number(k[2]); if (k[1] === 'setup') s.setupSlack = s.setupSlack === null ? v : Math.min(s.setupSlack, v); else s.holdSlack = s.holdSlack === null ? v : Math.min(s.holdSlack, v); }
    if ((k = /^\s*;\s*([\d.]+)\s*MHz\s*;\s*([\d.]+)\s*MHz\s*;\s*([^;]+?)\s*;/.exec(l))) s.fmax.push({ clock: k[3], mhz: Number(k[1]) });
    if (/Full Compilation was successful/.test(l)) s.ok = true;
  }
  if (s.setupSlack !== null && s.setupSlack < 0) rows.push(row('fpga.timing', 'error', msg('chip.say.fpga.logs.timing_is_not_met_worst_setup_2', { setupSlack: s.setupSlack })));
  return { rows, summary: s };
}

export function parseNextpnr(log) {
  const rows = [], s = { errors: 0, warnings: 0, clocks: [], cells: [] }, clocks = new Map(), cells = new Map();
  for (const l of lines(log)) {
    let m;
    if ((m = /^ERROR:\s*(.*)$/.exec(l))) { s.errors++; rows.push(row('fpga.nextpnr.error', 'error', m[1])); }
    else if ((m = /^Warning:\s*(.*)$/.exec(l))) { s.warnings++; if (rows.length < 500) rows.push(row('fpga.nextpnr.warning', 'warning', m[1])); }
    else if ((m = /^Info:\s*Max frequency for clock\s+'([^']+)':\s*([\d.]+)\s*MHz\s*\((PASS|FAIL) at ([\d.]+) MHz\)/.exec(l))) clocks.set(m[1], { clock: m[1], mhz: Number(m[2]), target: Number(m[4]), pass: m[3] === 'PASS' });
    else if ((m = /^Info:\s+([A-Z][A-Z0-9_]+):\s*(\d+)\s*\/\s*(\d+)\s+\d+%/.exec(l))) cells.set(m[1], { type: m[1], used: Number(m[2]), of: Number(m[3]) });
  }
  s.clocks = [...clocks.values()]; s.cells = [...cells.values()];
  for (const c of s.clocks) if (!c.pass) rows.push(row('fpga.timing', 'error', msg('chip.say.fpga.logs.timing_is_not_met_clock_reaches', { clock: c.clock, mhz: c.mhz, target: c.target })));
  return { rows, summary: s };
}

export function parseYosysSynth(log) {
  const rows = [], s = { errors: 0, warnings: 0, cells: {}, total: null };
  let inStat = false, cells = {}, total = null;
  for (const l of lines(log)) {
    let m;
    if ((m = /^(?:(\S+?):(\d+):\s*)?ERROR:\s*(.*)$/.exec(l))) { s.errors++; rows.push(row('fpga.yosys.error', 'error', m[3], m[1] ? { file: m[1].replace(/^.*[\\/]/, ''), line: Number(m[2]) } : {})); }
    else if ((m = /^(?:(\S+?):(\d+):\s*)?Warning:\s*(.*)$/.exec(l))) { s.warnings++; if (rows.length < 500) rows.push(row('fpga.yosys.warning', 'warning', m[3], m[1] ? { file: m[1].replace(/^.*[\\/]/, ''), line: Number(m[2]) } : {})); }
    if (/Printing statistics\./.test(l)) { inStat = true; cells = {}; total = null; continue; }   // the last statistics block is the final one
    if (inStat) {
      if ((m = /^\s*Number of cells:\s*(\d+)/.exec(l)) || (m = /^\s*(\d+)\s+cells$/.exec(l))) total = Number(m[1]);
      else if ((m = /^\s+([A-Za-z_$\\][\w$\\]*)\s+(\d+)\s*$/.exec(l)) && total !== null) cells[m[1].replace(/^\\/, '')] = Number(m[2]);
      else if ((m = /^\s+(\d+)\s+([A-Za-z_$\\][\w$\\]*)\s*$/.exec(l)) && total !== null && m[2] !== 'cells') cells[m[2].replace(/^\\/, '')] = Number(m[1]);
      else if (/^\d+\.\s/.test(l) || /^End of script/.test(l)) inStat = false;
      s.cells = cells; s.total = total;
    }
  }
  return { rows, summary: s };
}

const dec = new TextDecoder();
const text = (b) => (b === undefined || b === null ? '' : typeof b === 'string' ? b : dec.decode(b));
export function readFpgaResult(flow, files) {
  const names = Object.keys(files), find = (re) => names.filter((n) => re.test(n)).sort(), cat = (re) => find(re).map((n) => text(files[n])).join('\n');
  let rows = [], summary = {}, bit = '';
  if (flow === 'vivado') { const r = parseVivado(cat(/(^|\/)(vivado\.log|log-\d+-vivado\.txt)$/), { timing: cat(/timing\.rpt$/), utilization: cat(/utilization\.rpt$/) }); rows = r.rows; summary = r.summary; bit = find(/\.bit$/)[0] || ''; }
  else if (flow === 'quartus') { const r = parseQuartus(cat(/(log-\d+-quartus\.txt|\.(map|fit|sta|flow)\.rpt)$/)); rows = r.rows; summary = r.summary; bit = find(/\.(sof|rbf)$/)[0] || ''; }
  else { const y = parseYosysSynth(cat(/(^|\/)(yosys\.log|log-\d+-yosys\.txt)$/)), n = parseNextpnr(cat(/(^|\/)(nextpnr\.log|log-\d+-nextpnr\.txt)$/)); rows = [...y.rows, ...n.rows]; summary = { synth: y.summary, ...n.summary, errors: y.summary.errors + n.summary.errors, warnings: y.summary.warnings + n.summary.warnings }; bit = find(flow === 'ice40' ? /\.bin$/ : /\.bit$/)[0] || ''; }
  if (!bit) rows.push(row('fpga.nobitstream', 'warning', msg('chip.say.fpga.logs.the_run_handed_back_no_bitstream')));
  return { rows, summary, bitstream: bit };
}
void rel;
