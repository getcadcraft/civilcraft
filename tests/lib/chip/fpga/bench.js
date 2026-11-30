/* SPDX-License-Identifier: Apache-2.0 */
/**
 * bench.js — a starting test bench for the top module (0.12 EC.16). DOM-free.
 * Written as plain Verilog that the Chip design simulation stage runs as it runs any test bench (run/sim.js: Icarus Verilog or
 * Verilator on the person's computer, the waves into the Waves tab). The bench drives every clock of the project at its period,
 * holds resets (ports named rst, reset, …; *_n and *n are taken as active low) for a few cycles, leaves the other inputs at 0
 * for the person to drive, dumps every signal, and stops after `cycles` of the first clock. It is a start, not a test.
 *
 *   makeTestbench(mod, { clocks: [{ port, periodNs }], cycles, ports }) → { name, file, text, notes: [text] }
 *     ports = [{ name, dir, bits }] (project.js topPorts)
 */
import { msg } from '../messages.js';
const fmt = (v) => String(+Number(v).toPrecision(9));
const isReset = (n) => /^(a?rst|a?reset|a?resetn|a?rstn|a?rst_n|a?reset_n|nrst|nreset|a?rst_ni|rst_i|reset_i)$/i.test(n);
const activeLow = (n) => /(_n|_ni|n)$/i.test(n) && !/^(rst|reset)$/i.test(n) || /^n(rst|reset)$/i.test(n);

export function makeTestbench(mod, { clocks = [], cycles = 200, ports = [] } = {}) {
  const notes = [], name = mod.name + '_tb', L = [];
  const ck = clocks.filter((c) => ports.some((p) => p.name === c.port && p.dir === 'input') && c.periodNs > 0);
  if (!ck.length) { const guess = ports.find((p) => p.dir === 'input' && /^(clk|clock|i_clk|clk_i|sys_clk|sysclk)$/i.test(p.name)); if (guess) { ck.push({ port: guess.name, periodNs: 10 }); notes.push(msg('chip.say.fpga.bench.no_clock_is_set_in_the', { name: guess.name })); } else notes.push(msg('chip.say.fpga.bench.no_clock_was_found_the_bench')); }
  const period = ck[0] ? ck[0].periodNs : 10;
  L.push('// Test bench for ' + mod.name + ', started by CadCraft Chip design. Add your own stimulus where it says so.', '`timescale 1ns/1ps', 'module ' + name + ';');   // i18n-ignore: Verilog test bench text written to a file
  const rng = (p) => (p.bits > 1 ? '[' + (p.bits - 1 + (p.lsb || 0)) + ':' + (p.lsb || 0) + '] ' : '');
  for (const p of ports) L.push('  ' + (p.dir === 'input' ? 'reg  ' : 'wire ') + rng(p) + p.name + (p.dir === 'input' ? ' = ' + (isReset(p.name) && activeLow(p.name) ? '0' : isReset(p.name) ? "{" + p.bits + "{1'b1}}" : '0') : '') + ';');
  L.push('', '  ' + mod.name + ' dut (' + ports.map((p) => '.' + p.name + '(' + p.name + ')').join(', ') + ');', '');
  for (const c of ck) L.push('  always #(' + fmt(c.periodNs / 2) + ') ' + c.port + ' = ~' + c.port + ';');
  const resets = ports.filter((p) => p.dir === 'input' && isReset(p.name) && !ck.some((c) => c.port === p.name));
  L.push('', '  initial begin', '    $dumpfile("out/wave.vcd");', '    $dumpvars;');   // i18n-ignore: Verilog test bench text written to a file
  if (resets.length) { L.push('    #(' + fmt(period * 5) + ');'); for (const r of resets) L.push('    ' + r.name + ' = ' + (activeLow(r.name) ? "{" + r.bits + "{1'b1}}" : '0') + ';'); }
  L.push('    // your stimulus here', '    #(' + fmt(period * cycles) + ');', '    $display("' + name + ': finished at %0t", $time);', '    $finish;', '  end', 'endmodule', '');
  if (ports.some((p) => p.dir === 'inout')) notes.push(msg('chip.say.fpga.bench.two_way_ports_are_left_as'));
  return { name, file: name + '.v', text: L.join('\n'), notes };
}
