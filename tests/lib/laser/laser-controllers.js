/* SPDX-License-Identifier: Apache-2.0 */
/**
 * laser-controllers.js — MW.425: how a program says "laser power" for each controller form. DOM-free, no imports. One small table per form;
 * laser-gcode.js writes through it, laser-model.js reads the power range from it, the panel reads what a form can do.
 *
 * Each form is taken from the firmware's own published user documentation of its laser G-code (documentation only, no firmware source):
 *   grbl      GRBL 1.1 wiki "Laser Mode" and "G-code Reference": M3/M4 with S, S rides on the G1 line, G0 is dark in laser mode ($32=1),
 *             G4 P in seconds, spindle range = $30.
 *   marlin    Marlin documentation, G-code index: M3 / M4 / M5 with the I (inline) flag, "Laser/Spindle" feature pages: with inline mode the
 *             S word rides on G1, G0 is a rapid with the laser off, G4 P is in milliseconds, power 0 to 255 unless the firmware was built with
 *             another range (so the range is editable here), M4 I = dynamic (power follows speed).
 *   smoothie  Smoothieware documentation, "laser" page: the laser module is armed with M3 and disarmed with M5, S on a G1 is a fraction 0 to 1,
 *             G0 never fires, G4 P is in milliseconds.
 *   plain     the generic RepRap / CNC dialect any controller reads: M3 S<n> lights the laser, M5 puts it out, moves carry no power word.
 *             The laser is switched off before each travel and lit again before each burn; own start and end lines fit an unusual machine.
 * None of these forms was run on a real machine.
 *
 *   CONTROLLERS · formOf(machine) → form · isGrbl(machine) · sRange(machine) → the integer the plan's power is made in
 *   powerWord(machine, s) → text of the power as the file writes it · topPower(machine) → { word, range } the highest value the file can hold
 *   canDo(machine, feature) → null | 'reason-code' (the panel words the code): features 'dynamic', 'lasermode', 'frame'
 *   cleanLines(text) → the own start / end lines, cleaned (≤ 10 lines of ≤ 70 printable characters)
 */
export const CONTROLLERS = ['grbl', 'marlin', 'smoothie', 'plain'];

const trim = (v) => { const s = (Math.abs(v) < 5e-4 ? 0 : v).toFixed(3); return s.replace(/\.?0+$/, '') || '0'; };

export const FORMS = Object.freeze({
  grbl: { id: 'grbl', sMax: 1000, editable: true, fraction: false, power: 'move', dynamic: 'M4 S0', constant: 'M3 S0', laserMode: true, frame: true, pierceMs: false },
  marlin: { id: 'marlin', sMax: 255, editable: true, fraction: false, power: 'move', dynamic: 'M4 I', constant: 'M3 I', laserMode: false, frame: false, pierceMs: true },
  smoothie: { id: 'smoothie', sMax: 1000, editable: false, fraction: true, power: 'move', dynamic: null, constant: 'M3 S0', laserMode: false, frame: false, pierceMs: true },
  plain: { id: 'plain', sMax: 255, editable: true, fraction: false, power: 'line', dynamic: null, constant: null, laserMode: false, frame: false, pierceMs: true },
});

export const formOf = (machine) => FORMS[machine && FORMS[machine.controller] ? machine.controller : 'grbl'];
export const isGrbl = (machine) => formOf(machine).id === 'grbl';
/** The range the plan makes power in: the machine's own S maximum; Smoothieware's fraction is made in thousandths. */
export const sRange = (machine) => { const f = formOf(machine); return f.fraction ? 1000 : machine.sMax; };
export const powerWord = (machine, s) => { const f = formOf(machine); return f.fraction ? trim(s / 1000) : String(s); };
export const topPower = (machine) => { const f = formOf(machine); return { word: f.fraction ? '1' : String(machine.sMax), range: f.fraction ? '0 to 1' : '0 to ' + machine.sMax }; };
/** null = the form can do it; else a code the panel turns into words. */
export function canDo(machine, feature) {
  const f = formOf(machine);
  if (feature === 'dynamic') return f.dynamic ? null : 'ctl-no-dynamic';
  if (feature === 'lasermode') return f.laserMode ? null : 'ctl-no-lasermode';
  if (feature === 'frame') return f.frame ? null : 'ctl-no-frame';
  return null;
}
export const cleanLines = (text) => String(text ?? '').split(/\r?\n/).map((l) => l.replace(/[^\x20-\x7e]/g, ' ').trim().slice(0, 70)).filter(Boolean).slice(0, 10).join('\n');
