/* SPDX-License-Identifier: Apache-2.0 */
/**
 * flow.js — the run scripts that make a bitstream with the person's own tools (0.12 EC.16). DOM-free.
 * CadCraft does not compile an FPGA design. It writes, for the flow the project names, the files and command lines that the
 * person's own programs need, and CadCraft Studio starts those programs one after another through the Chip design run script
 * (engine/cc-chip-run.mjs; run/runner.js) — or the same package is saved to run by hand. Nothing is bundled or downloaded.
 * Written from each tool's public command reference. NONE of these four flows was run by us: the scripts are tested for what they
 * contain, not for what the tools do with them.
 *
 *   planFpga(project, files, { modules }) → { steps: [{ tool, args, label }], extra: { name: text }, collect, inputs: [names], bitstream, problems: [text] }
 *     vivado   fpga/build.tcl (read sources, read fpga/<top>.xdc, synth_design, opt_design, place_design, route_design, reports, write_bitstream)
 *              one step: vivado -mode batch -nojournal -log out/vivado.log -source fpga/build.tcl
 *     quartus  <top>.qsf (device, top, sources, pins, output folder) + fpga/<top>.sdc;  one step: quartus_sh --flow compile <top>
 *     ice40    yosys synth_ice40 → nextpnr-ice40 with fpga/<top>.pcf → icepack
 *     ecp5     yosys synth_ecp5 → nextpnr-ecp5 with fpga/<top>.lpf → ecppack
 *   shellScript(plan) → a plain sh script with the same command lines (for a build server)
 */
import { FLOWS } from './project.js';
import { writeConstraints } from './constraints.js';
import { msg } from '../messages.js';

const VERILOG = /\.(v|sv)$/i, VHDL = /\.(vhd|vhdl)$/i, SAFE = /^[A-Za-z0-9_][A-Za-z0-9_.+-]*(\/[A-Za-z0-9_][A-Za-z0-9_.+-]*)*$/;
const ident = (s) => /^[A-Za-z_][\w$]*$/.test(s || '');

/** The project's design files: the listed ones, or every HDL file outside out/ and fpga/ that is not a test bench. */
export function designFiles(project, names, benches = []) {
  const all = names.filter((n) => (VERILOG.test(n) || VHDL.test(n)) && !/^(out|fpga)\//.test(n) && SAFE.test(n));
  const pick = project.sources.length ? all.filter((n) => project.sources.includes(n)) : all.filter((n) => !benches.includes(n) && !/(^|[_/.-])(tb|test|bench)([_.-]|$)/i.test(n.replace(/\.[^.]+$/, '')));
  return pick.sort();
}

export function planFpga(project, files, { benches = [] } = {}) {
  const names = Object.keys(files), problems = [], flow = FLOWS[project.flow], top = project.top;
  const plan = { steps: [], extra: {}, collect: ['out/'], inputs: [], bitstream: '', problems, flow: project.flow };
  if (!flow) { problems.push(msg('chip.say.fpga.flow.flow_not_set')); return plan; }
  if (!ident(top)) problems.push(msg('chip.say.fpga.flow.top_the_project_has_no_top'));
  const src = designFiles(project, names, benches);
  if (!src.length) problems.push(msg('chip.say.fpga.flow.sources_no_design_files_in_the'));
  if (!project.device.part) problems.push(msg('chip.say.fpga.flow.device_no_part_is_set'));
  const vhdl = src.filter((n) => VHDL.test(n));
  if (vhdl.length && !flow.languages.includes('vhdl')) problems.push(msg('chip.say.fpga.flow.sources_this_flow_reads_verilog_only', { vhdl: vhdl[0] }));
  if (problems.length) return plan;
  plan.inputs = src; plan.bitstream = flow.bitstream.replace('{top}', top);
  const cons = { ...project.constraints, device: { family: project.device.family, part: project.device.part, top } };
  const mhz = project.constraints.clocks[0] ? 1000 / project.constraints.clocks[0].periodNs : 0;
  const note = (r) => { for (const p of r.problems) if (p.severity !== 'note') problems.push('constraints: ' + p.text); return r.text; };
  const head = '# Written by CadCraft Chip design for the project "' + project.name + '". Edit the project, not this file.\n';   // i18n-ignore: comment or command written into a generated file
  if (project.flow === 'vivado') {
    plan.extra['fpga/' + top + '.xdc'] = head + note(writeConstraints('xdc', cons));
    const part = project.device.part;
    const t = [head.trim()];
    for (const n of src) t.push(VHDL.test(n) ? 'read_vhdl {' + n + '}' : /\.sv$/i.test(n) ? 'read_verilog -sv {' + n + '}' : 'read_verilog {' + n + '}');
    t.push('read_xdc {fpga/' + top + '.xdc}', 'synth_design -top ' + top + ' -part ' + part, 'opt_design', 'place_design', 'route_design',
      'report_utilization -file out/utilization.rpt', 'report_timing_summary -file out/timing.rpt', 'write_bitstream -force out/' + top + '.bit');
    plan.extra['fpga/build.tcl'] = t.join('\n') + '\n';
    plan.steps.push({ tool: 'vivado', label: 'vivado', args: ['-mode', 'batch', '-nojournal', '-log', 'out/vivado.log', '-source', 'fpga/build.tcl'] });
  } else if (project.flow === 'quartus') {
    const q = note(writeConstraints('qsf', cons)).split('\n').filter(Boolean), s = (v) => (/^[\w.$/-]+$/.test(v) ? v : '"' + v + '"');
    const lines = [head.trim(), ...q.filter((l) => /^set_global_assignment/.test(l)), 'set_global_assignment -name PROJECT_OUTPUT_DIRECTORY out'];
    for (const n of src) lines.push('set_global_assignment -name ' + (VHDL.test(n) ? 'VHDL_FILE' : /\.sv$/i.test(n) ? 'SYSTEMVERILOG_FILE' : 'VERILOG_FILE') + ' ' + s(n));
    lines.push('set_global_assignment -name SDC_FILE fpga/' + top + '.sdc', ...q.filter((l) => !/^set_global_assignment/.test(l)));
    plan.extra[top + '.qsf'] = lines.join('\n') + '\n';
    plan.extra['fpga/' + top + '.sdc'] = head + writeConstraints('sdc', { ...cons, other: [] }).text;
    plan.steps.push({ tool: 'quartus_sh', label: 'quartus', args: ['--flow', 'compile', top] });
  } else {
    const ice = project.flow === 'ice40', kind = ice ? 'pcf' : 'lpf', cf = 'fpga/' + top + '.' + kind;
    plan.extra[cf] = (ice ? head : head.replace(/^# /, '# ')) + note(writeConstraints(kind, cons));
    const dev = project.device.part.replace(/^--/, ''), pkg = project.device.package;
    if (!/^[\w-]+$/.test(dev)) { problems.push(msg('chip.say.fpga.flow.device_the_part_for_this_flow', { value: ice ? msg('chip.say.fpga.flow.hx8k_or_up5k') : '25k or um5g-85k' })); return plan; }
    plan.steps.push({ tool: 'yosys', label: 'yosys', args: ['-l', 'out/yosys.log', '-p', (ice ? 'synth_ice40' : 'synth_ecp5') + ' -top ' + top + ' -json out/' + top + '.json', ...src] });
    const pnr = ['--' + dev, ...(pkg ? ['--package', pkg] : []), '--json', 'out/' + top + '.json', ice ? '--pcf' : '--lpf', cf, ice ? '--asc' : '--textcfg', 'out/' + top + (ice ? '.asc' : '.config'), ...(mhz ? ['--freq', String(+mhz.toPrecision(6))] : []), '--log', 'out/nextpnr.log'];
    plan.steps.push({ tool: ice ? 'nextpnr-ice40' : 'nextpnr-ecp5', label: 'nextpnr', args: pnr });
    plan.steps.push(ice ? { tool: 'icepack', label: 'icepack', args: ['out/' + top + '.asc', 'out/' + top + '.bin'] } : { tool: 'ecppack', label: 'ecppack', args: ['out/' + top + '.config', 'out/' + top + '.bit'] });
  }
  return plan;
}

const sh = (a) => (/^[\w@%+=:,./-]+$/.test(a) ? a : "'" + a.replace(/'/g, "'\\''") + "'");
export function shellScript(plan, { name = 'fpga' } = {}) {
  return ['#!/bin/sh', '# Build script for "' + name + '", written by CadCraft Chip design. It starts your own tools; nothing is bundled.', 'set -e', 'mkdir -p out', ...plan.steps.map((s) => [s.tool, ...s.args].map(sh).join(' ')), ''].join('\n');   // i18n-ignore: comment or command written into a generated file
}
