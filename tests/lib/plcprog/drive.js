/* SPDX-License-Identifier: Apache-2.0 */
/**
 * drive.js — drive sizing (0.12 EC.18.2): the torque, speed and power a motor must give for a move, the gear ratio that suits the load, and a pick from the PERSON'S OWN motor table.
 * Textbook mechanics only (Newton for rotation); no maker's data is bundled. A sizing aid: confirm with the maker's sizing tool before buying.
 *
 *   reflectedInertia(JL, i) → JL / i^2                      load inertia seen at the motor, gear ratio i (motor turns per load turn)
 *   screwInertia(mass, lead) → m (lead / 2 pi)^2             a mass on a lead screw or belt pulley of `lead` metres per turn, kg m^2
 *   bestRatio(JL, JM) → sqrt(JL / JM)                       the ratio that minimises the torque for a pure inertia load (the inertia match: the motor inertia equals the reflected load)
 *   sizeMove({ JL, JM = 0, ratio = 1, angle, time, accelFraction = 1/3, frictionTorque = 0, constantTorque = 0, gearEfficiency = 1 }) → profile and loads at the MOTOR shaft
 *        A move of `angle` load radians in `time` seconds with a trapezoid speed profile: accelerating for accelFraction of the time, cruising, decelerating for the same.
 *        Peak load speed w = angle / (time (1 - accelFraction)), acceleration alpha = w / (accelFraction time). At the motor: speed i w, acceleration i alpha.
 *        Torque while accelerating: T = (JM + JL / i^2) i alpha + (T_friction + T_const) / (i eff);  cruising: (T_friction + T_const) / (i eff);  decelerating: (JM + JL/i^2) (-i alpha) + ...
 *        RMS torque over a cycle that rests for `rest` seconds: sqrt(sum T^2 t / (time + rest)) — the figure compared with a motor's continuous (rated) torque.
 *   pickMotors(need, table, { margin = 1.0, maxInertiaRatio = 10 }) → candidates [{name, ok, why[], ratioJ, ...}] from a table [{name, ratedTorque, peakTorque, maxSpeedRpm, inertia, ratedSpeedRpm?}]
 *        A motor passes when rms torque <= margin x rated, peak torque <= peak, speed <= max speed, and the load-to-motor inertia ratio (at the motor) is within maxInertiaRatio
 *        (a rule of thumb that depends on the application: a setting, not a standard). Sorted by the smallest inertia that passes.
 *   parseMotorTable(csv) → rows        header: name, rated_torque_Nm, peak_torque_Nm, max_speed_rpm, inertia_kgm2
 */
import { msg as say } from './messages.js';
const PI2 = 2 * Math.PI;
export const reflectedInertia = (JL, i) => JL / (i * i);
export const screwInertia = (mass, lead) => mass * (lead / PI2) ** 2;
export const bestRatio = (JL, JM) => Math.sqrt(JL / JM);

export function sizeMove({ JL, JM = 0, ratio = 1, angle, time, accelFraction = 1 / 3, frictionTorque = 0, constantTorque = 0, gearEfficiency = 1, rest = 0 }) {
  const problems = [];
  if (!(time > 0) || !(angle !== 0) || !(accelFraction > 0 && accelFraction <= 0.5) || !(ratio > 0) || !(gearEfficiency > 0 && gearEfficiency <= 1)) return { ok: false, problems: [{ code: 'drive.input', severity: 'error', text: say('plcprog.m.drive.give_a_move_angle_and') }] };
  const a = Math.abs(angle), tAcc = accelFraction * time, tCruise = time - 2 * tAcc, w = a / (time - tAcc), alpha = w / tAcc;
  const Jtot = JM + JL / (ratio * ratio), wm = w * ratio, am = alpha * ratio, Tload = (frictionTorque + constantTorque) / (ratio * gearEfficiency);
  const Tacc = Jtot * am + Tload, Tcr = Tload, Tdec = -Jtot * am + Tload, phases = [[Tacc, tAcc], [Tcr, tCruise], [Tdec, tAcc]];
  const rms = Math.sqrt(phases.reduce((s, [T, t]) => s + T * T * t, 0) / (time + rest)), peak = Math.max(Math.abs(Tacc), Math.abs(Tdec), Math.abs(Tcr));
  const peakPower = Math.max(Math.abs(Tacc * wm * 1), Math.abs(Tcr * wm), Math.abs(Tdec * wm));
  if (tCruise < -1e-12) problems.push({ code: 'drive.profile', severity: 'error', text: say('plcprog.m.drive.the_acceleration_share_is_too') });
  return { ok: !problems.length, loadSpeed: w, loadAccel: alpha, motorSpeed: wm, motorSpeedRpm: wm * 60 / PI2, motorAccel: am, Jtotal: Jtot, inertiaRatio: reflectedInertia(JL, ratio) / (JM || NaN), tAcc, tCruise, torque: { acc: Tacc, cruise: Tcr, dec: Tdec }, rms, peak, peakPower, problems };
}
export function parseMotorTable(csv) {
  const lines = String(csv).split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#')), rows = [], problems = [];
  const head = (lines.shift() || '').split(',').map((h) => h.trim().toLowerCase());
  const col = (re) => head.findIndex((h) => re.test(h)), ix = { name: col(/^name/), rated: col(/rated/), peak: col(/peak/), speed: col(/speed/), inertia: col(/inertia/) };
  if (Object.values(ix).some((i) => i < 0)) return { rows, problems: [{ code: 'drive.table', severity: 'error', text: 'The table needs the columns name, rated_torque_Nm, peak_torque_Nm, max_speed_rpm, inertia_kgm2.' }] };
  lines.forEach((l, n) => { const c = l.split(',').map((x) => x.trim()), r = { name: c[ix.name], ratedTorque: +c[ix.rated], peakTorque: +c[ix.peak], maxSpeedRpm: +c[ix.speed], inertia: +c[ix.inertia] }; if (!r.name || [r.ratedTorque, r.peakTorque, r.maxSpeedRpm, r.inertia].some((v) => !(v > 0))) problems.push({ code: 'drive.row', severity: 'warning', text: say('plcprog.m.drive.row_is_skipped_every_figure', { n: (n + 2) }) }); else rows.push(r); });
  return { rows, problems };
}
export function pickMotors(spec, table, { margin = 1.0, maxInertiaRatio = 10 } = {}) {
  const out = [];
  for (const m of table) {
    const r = sizeMove({ ...spec, JM: m.inertia }), why = [];
    if (!r.ok) { out.push({ name: m.name, ok: false, why: [say('plcprog.m.drive.move_not_valid')] }); continue; }
    if (r.rms > margin * m.ratedTorque) why.push(say('plcprog.m.drive.rms_torque_above_rated', { rms: r.rms.toFixed(3), ratedTorque: (margin * m.ratedTorque).toFixed(3) }));
    if (r.peak > m.peakTorque) why.push(say('plcprog.m.drive.peak_torque_above', { peak: r.peak.toFixed(3), peakTorque: m.peakTorque }));
    if (r.motorSpeedRpm > m.maxSpeedRpm) why.push(say('plcprog.m.drive.speed_rpm_above', { motorSpeedRpm: r.motorSpeedRpm.toFixed(0), maxSpeedRpm: m.maxSpeedRpm }));
    if (r.inertiaRatio > maxInertiaRatio) why.push(say('plcprog.m.drive.inertia_ratio_above', { inertiaRatio: r.inertiaRatio.toFixed(1), maxInertiaRatio }));
    out.push({ name: m.name, ok: !why.length, why, rms: r.rms, peak: r.peak, rpm: r.motorSpeedRpm, ratioJ: r.inertiaRatio, inertia: m.inertia });
  }
  return out.sort((a, b) => (b.ok - a.ok) || (a.inertia - b.inertia));
}
