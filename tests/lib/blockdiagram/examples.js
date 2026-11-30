/* SPDX-License-Identifier: Apache-2.0 */
/**
 * examples.js — the diagrams the Block diagram panel starts from (0.12 EC.14; DOM-free). Each is built with the engine's own calls, so an
 * example can never be a diagram the engine would refuse. EXAMPLES[id]() → diagram.
 *   pid     a PID loop round 1/(s(s+1)(s+5)) with the Ziegler–Nichols settings of Ogata's Example 8-1 (continuous)
 *   sampled a sampled PI controller, through a sample-and-hold, on the continuous plant 1/(s+1) (continuous and discrete together)
 *   digital a discrete PI loop with a limit on the plant's zero-order-hold model: all discrete, so C code can be made from it
 *   filter  two sines through a discrete low-pass filter: all discrete
 */
import { blocks as B, dsp, control } from '../sys/index.js';

function build(name, list, wires, sim) {
  const d = B.newDiagram(name);
  for (const [id, type, params, pos] of list) B.addBlock(d, type, params || {}, pos, id);
  for (const [a, b, p] of wires) B.connect(d, a, b, p || 0);
  d.sim = { ...d.sim, ...sim };
  return d;
}
export const EXAMPLES = {
  pid: () => build('pid_loop', [
    ['ref', 'step', { time: 0, before: 0, after: 1 }, [20, 60]], ['err', 'sum', { signs: '+-' }, [120, 60]], ['ctl', 'pid', { Kp: 18, Ki: 12.811, Kd: 6.3223, N: 100 }, [220, 60]],
    ['plant', 'tf', { num: [1], den: [1, 6, 5, 0] }, [320, 60]], ['y', 'scope', { label: 'y' }, [430, 60]], ['u', 'scope', { label: 'u' }, [320, 130]],
  ], [['ref', 'err', 0], ['plant', 'err', 1], ['err', 'ctl'], ['ctl', 'plant'], ['plant', 'y'], ['ctl', 'u']], { tEnd: 12, dt: 0.005, solver: 'rk4' }),
  sampled: () => build('sampled_loop', [
    ['ref', 'step', { time: 0.5, before: 0, after: 1 }, [20, 60]], ['err', 'sum', { signs: '+-' }, [120, 60]], ['hold', 'zoh', { Ts: 0.1 }, [220, 60]],
    ['ctl', 'dpid', { Kp: 2, Ki: 3, Kd: 0, Ts: 0.1 }, [320, 60]], ['plant', 'tf', { num: [1], den: [1, 1] }, [420, 60]], ['y', 'scope', { label: 'y' }, [530, 60]], ['u', 'scope', { label: 'u' }, [420, 130]],
  ], [['ref', 'err', 0], ['plant', 'err', 1], ['err', 'hold'], ['hold', 'ctl'], ['ctl', 'plant'], ['plant', 'y'], ['ctl', 'u']], { tEnd: 8, dt: 0.01, solver: 'rk4' }),
  digital: () => {
    const Ts = 0.1, g = control.c2d(control.tf([1], [1, 1]), Ts);
    return build('digital_loop', [
      ['setpoint', 'inport', { name: 'setpoint', value: 1 }, [20, 60]], ['err', 'sum', { signs: '+-' }, [120, 60]], ['ctl', 'dpid', { Kp: 2, Ki: 3, Kd: 0, Ts }, [220, 60]],
      ['lim', 'saturation', { lo: -4, hi: 4 }, [320, 60]], ['plant', 'dtf', { num: g.num, den: g.den, Ts }, [420, 60]], ['y', 'outport', { name: 'y' }, [530, 60]], ['u', 'outport', { name: 'u' }, [420, 130]],
    ], [['setpoint', 'err', 0], ['plant', 'err', 1], ['err', 'ctl'], ['ctl', 'lim'], ['lim', 'plant'], ['plant', 'y'], ['lim', 'u']], { tEnd: 8, dt: Ts, solver: 'rk4' });
  },
  filter: () => {
    const fs = 200, f = dsp.iirDesign({ family: 'butterworth', type: 'lowpass', order: 4, fs, f1: 10 });
    return build('lowpass', [
      ['slow', 'sine', { amp: 1, hz: 2, phase: 0, offset: 0 }, [20, 40]], ['fast', 'sine', { amp: 0.5, hz: 40, phase: 0, offset: 0 }, [20, 110]], ['mix', 'sum', { signs: '++' }, [130, 70]],
      ['lp', 'dtf', { num: f.b, den: f.a, Ts: 1 / fs }, [240, 70]], ['raw', 'outport', { name: 'raw' }, [240, 140]], ['out', 'outport', { name: 'filtered' }, [350, 70]],
    ], [['slow', 'mix', 0], ['fast', 'mix', 1], ['mix', 'lp'], ['mix', 'raw'], ['lp', 'out']], { tEnd: 2, dt: 1 / fs, solver: 'rk4' });
  },
};
export const EXAMPLE_IDS = Object.keys(EXAMPLES);
