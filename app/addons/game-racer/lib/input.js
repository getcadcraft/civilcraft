/* SPDX-License-Identifier: Apache-2.0 */
/**
 * input.js — the controls of Blueprint Racer, apart from the page so they can be tested: a gamepad or racing wheel read into
 * { steer, throttle, brake, hand }, and keys that steer gently. A pad or wheel is only read when the person has switched it on
 * (a plugged-in wheel or pedals is never read behind their back).
 */
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const dead = (v, d = 0.05) => (Math.abs(v) < d ? 0 : (v - Math.sign(v) * d) / (1 - d));

/** A pedal's raw axis value to 0..1, given where it rests: 'min' (-1 released), 'max' (+1 released) or 'zero' (0 released, 1 pressed). */
export function pedal(v, rest = 'min') {
  if (typeof v !== 'number' || !Number.isFinite(v)) return 0;
  if (rest === 'max') return clamp((1 - v) / 2, 0, 1);
  if (rest === 'zero') return clamp(v, 0, 1);
  return clamp((v + 1) / 2, 0, 1);
}

export const PAD_DEFAULTS = { pad: false, padMode: 'standard', steerAxis: 0, throttleAxis: 2, brakeAxis: 3, pedalRest: 'min', steerRange: 1 };

/**
 * Read a Gamepad object (axes[], buttons[] with .value / .pressed). cfg = PAD_DEFAULTS shape.
 * 'standard': the left stick steers, the right and left triggers (buttons 7 and 6) are throttle and brake, button 0 or 2 is the handbrake.
 * 'wheel': the axes named in cfg are the wheel and the pedals (the numbers differ from wheel to wheel: the settings show them live).
 * Returns null when no pad is given or it is switched off.
 */
export function readPad(pad, cfg = PAD_DEFAULTS) {
  if (!pad || !cfg || !cfg.pad) return null;
  const ax = (i) => (pad.axes && typeof pad.axes[i] === 'number' ? pad.axes[i] : 0), bt = (i) => (pad.buttons && pad.buttons[i] ? (pad.buttons[i].value ?? (pad.buttons[i].pressed ? 1 : 0)) : 0);
  if (cfg.padMode === 'wheel') {
    const st = dead(ax(cfg.steerAxis) / Math.max(0.05, cfg.steerRange || 1), 0.02);
    return { steer: clamp(-st, -1, 1), throttle: pedal(ax(cfg.throttleAxis), cfg.pedalRest), brake: pedal(ax(cfg.brakeAxis), cfg.pedalRest), hand: bt(1) > 0.5 || bt(5) > 0.5 ? 1 : 0 };
  }
  return { steer: clamp(-dead(ax(0), 0.12), -1, 1), throttle: bt(7), brake: bt(6), hand: bt(0) > 0.5 || bt(2) > 0.5 ? 1 : 0 };
}

/** The first connected pad of a list (navigator.getGamepads()). */
export const firstPad = (list) => { for (const p of list || []) if (p && p.connected !== false) return p; return null; };

/** Keys steer gently: the wheel turns toward the key at 3.5 per second and back at 6. `dir` is -1, 0 or 1 (left is +1). */
export function ease(cur, dir, dt) {
  const rate = dir === 0 ? 6 : (Math.sign(cur) === -dir && cur !== 0 ? 9 : 3.5);
  const target = dir;
  return cur + clamp(target - cur, -rate * dt, rate * dt);
}

/** Merge the keyboard and a pad: a pad channel that is being used wins over the keys. */
export function merge(keys, pad) {
  if (!pad) return keys;
  return {
    steer: Math.abs(pad.steer) > 0.02 ? pad.steer : keys.steer, throttle: pad.throttle > 0.02 ? pad.throttle : keys.throttle,
    brake: pad.brake > 0.02 ? pad.brake : keys.brake, hand: pad.hand ? 1 : keys.hand,
  };
}
