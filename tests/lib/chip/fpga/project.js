/* SPDX-License-Identifier: Apache-2.0 */
/**
 * project.js — an FPGA project inside a Chip design project (0.12 EC.16). DOM-free.
 * Kept as one file of the project, fpga-project.json:
 *   { format: 'cadcraft-fpga-project', version: 1, name, top, flow, device: { family, part, package, speed },
 *     sources: [file names] ([] = every HDL file that is not a test bench), testbench,
 *     constraints: { pins, clocks, device, other } (constraints.js), sameDomain: [[clock, clock]], builds: [{ at, flow, ok, inputs: {file: sha256} }] }
 * FLOWS says, for each bitstream compiler a person may have on their own computer, which programs the run script starts and which
 * constraint format it is given. None of these programs is part of CadCraft; none was run by us (tools.js says the same on the page).
 */
import { emptyConstraints } from './constraints.js';
import { msg } from '../messages.js';

export const FPGA_FORMAT = 'cadcraft-fpga-project', FPGA_VERSION = 1, FPGA_FILE = 'fpga-project.json';
export const FLOWS = Object.freeze({
  vivado: { id: 'vivado', open: false, programs: ['vivado'], constraints: 'xdc', bitstream: 'out/{top}.bit', languages: ['verilog', 'vhdl'] },   // i18n-ignore: file names written by the flow
  quartus: { id: 'quartus', open: false, programs: ['quartus_sh'], constraints: 'qsf', bitstream: 'out/{top}.sof', languages: ['verilog', 'vhdl'] },   // i18n-ignore: file names written by the flow
  ice40: { id: 'ice40', open: true, programs: ['yosys', 'nextpnr-ice40', 'icepack'], constraints: 'pcf', bitstream: 'out/{top}.bin', languages: ['verilog'] },   // i18n-ignore: file names written by the flow
  ecp5: { id: 'ecp5', open: true, programs: ['yosys', 'nextpnr-ecp5', 'ecppack'], constraints: 'lpf', bitstream: 'out/{top}.bit', languages: ['verilog'] },   // i18n-ignore: file names written by the flow
});
const str = (v, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '');

export function newFpgaProject({ name = 'fpga', top = '', flow = 'ice40' } = {}) {
  return { format: FPGA_FORMAT, version: FPGA_VERSION, name, top, flow: FLOWS[flow] ? flow : 'ice40', device: { family: '', part: '', package: '', speed: '' }, sources: [], testbench: '', constraints: emptyConstraints(), sameDomain: [], builds: [] };
}
export function readFpgaProject(text) {
  let j; try { j = typeof text === 'string' ? JSON.parse(text) : text; } catch (e) { return { project: null, problems: [msg('chip.say.fpga.project.the_fpga_project_file_is_not', { message: e.message })] }; }
  if (!j || j.format !== FPGA_FORMAT) return { project: null, problems: [msg('chip.say.fpga.project.not_a_cadcraft_fpga_project_file')] };
  const p = newFpgaProject({ name: str(j.name) || 'fpga', top: str(j.top), flow: j.flow }), problems = [];
  if (!FLOWS[j.flow]) problems.push(msg('chip.say.fpga.project.the_flow_is_not_one_this_knows', { flow: j.flow }));
  for (const k of ['family', 'part', 'package', 'speed']) p.device[k] = str(j.device?.[k]);
  p.sources = Array.isArray(j.sources) ? j.sources.filter((s) => typeof s === 'string').slice(0, 2000) : [];
  p.testbench = str(j.testbench);
  const c = j.constraints || {};
  p.constraints.pins = (Array.isArray(c.pins) ? c.pins : []).filter((x) => x && typeof x.port === 'string').map((x) => ({ port: str(x.port), pin: str(x.pin), iostandard: str(x.iostandard), pull: ['up', 'down', 'none'].includes(x.pull) ? x.pull : '', drive: str(String(x.drive ?? '')), slew: str(String(x.slew ?? '')) }));
  p.constraints.clocks = (Array.isArray(c.clocks) ? c.clocks : []).filter((x) => x && Number(x.periodNs) > 0).map((x) => ({ name: str(x.name) || str(x.port), port: str(x.port) || str(x.name), periodNs: Number(x.periodNs), ...(Array.isArray(x.waveform) && x.waveform.length === 2 ? { waveform: x.waveform.map(Number) } : {}) }));
  p.constraints.other = (Array.isArray(c.other) ? c.other : []).filter((x) => typeof x === 'string').slice(0, 5000);
  p.sameDomain = (Array.isArray(j.sameDomain) ? j.sameDomain : []).filter((g) => Array.isArray(g) && g.length > 1).map((g) => g.map(String));
  p.builds = (Array.isArray(j.builds) ? j.builds : []).slice(-50);
  return { project: p, problems };
}
export const writeFpgaProject = (p) => JSON.stringify(p, null, 1) + '\n';

/** The top module's ports as the constraint check wants them: [{ name, dir, bits, lsb }]. */
export function topPorts(mod, rangeBits, env = {}) {
  return (mod?.ports || []).map((p) => { let b = null; try { b = rangeBits(p.width, env); } catch { b = null; } return { name: p.name, dir: p.dir, bits: b ? b.width : 1, lsb: b && !b.scalar ? Math.min(b.msb, b.lsb) : 0 }; });
}
