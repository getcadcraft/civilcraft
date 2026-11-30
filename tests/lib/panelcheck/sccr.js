/* SPDX-License-Identifier: Apache-2.0 */
/**
 * sccr.js — the short-circuit current rating (SCCR) of an industrial control panel by the weakest-part method used for North American panels
 * (UL 508A Supplement SB). 0.12 EC.2. DOM-free, kiloamperes throughout. We do not hold UL 508A: the method and the table values are as the
 * public sources in data.js give them (SC.cites), marked not checked against the standard. A marked rating you type always wins.
 *
 * The method in our words:
 *   1. Every part of the power circuit (feeder and branches) has a rating: the one marked on it or in its instructions, the rating of a tested
 *      combination, or, when it has none, an assumed one from the table of assumed ratings. Parts wholly inside the control circuit do not
 *      count; the protective device that feeds the control circuit from the feeder does.
 *   2. A branch is as good as its weakest part and its own protective device's interrupting rating.
 *   3. A feeder part that limits the current can lift the branches behind it, never the feeder itself and never a branch protective device:
 *      - a current-limiting fuse (classes CC, G, J, L, RK1, RK5, T): if every part of the branch is rated at or above the fuse's peak
 *        let-through current from the table, those parts count at the fuse's interrupting rating;
 *      - a current-limiting circuit breaker: the same with the peak let-through from its maker's curve (your figure);
 *      - a power transformer: (2018 rule) its secondary short-circuit current is its full-load current divided by its impedance (2.1 % when
 *        not known); if every part and protective device on the secondary is rated at or above it, the secondary counts at the rating of the
 *        primary protective device; (older rule) the same for a transformer of 10 kVA or less whose secondary parts are all 5 kA or more,
 *        or 5 kVA or less with a 120 V secondary whose parts are all 2 kA or more.
 *   4. The panel's rating is the lowest of the feeder parts and the branches.
 * One level of limiting only: a limiter behind another limiter is not worked out (take the branch as two panels).
 *
 *   assumedRating(kind, hp, table) → kA | null      fuseLetThrough(cls, amps, available) → { ip, size } | null
 *   transformerIsc({ kva, volts, phases, zPct }) → A
 *   sccr(panel) → { ok, errors, kA, weakest: [{ where, name, kA }], feeder: [...], branches: [...], available, pass, cites }
 */
import { SC } from './data.js';

const num = (v) => (v === '' || v === null || v === undefined ? NaN : Number(v));
const pos = (v) => Number.isFinite(num(v)) && num(v) > 0;

export function assumedRating(kind, hp, table = '2018') {
  if (kind === 'controller') {
    const rows = SC.CONTROLLER[table] || SC.CONTROLLER['2018'], h = pos(hp) ? num(hp) : 0;
    for (const [upTo, ka] of rows) if (h <= upTo) return ka;
    return null;
  }
  return Object.prototype.hasOwnProperty.call(SC.ASSUMED, kind) ? SC.ASSUMED[kind] : null;
}

/** Peak let-through of a fuse: the table row of its size, or of the next size up; the column of the available current (50, 100 or 200 kA) at or above yours. */
export function fuseLetThrough(cls, amps, available = 200) {
  const rows = SC.FUSE_IP[cls];
  if (!rows || !pos(amps)) return null;
  const row = rows.find((r) => r[0] >= num(amps));
  if (!row) return null;
  const col = SC.AVAILABLE.findIndex((a) => a >= num(available));
  if (col < 0) return null;
  // a size with no figure in that column: the next column up that has one
  for (let c = col; c < 3; c++) if (row[1 + c] !== null) return { ip: row[1 + c], size: row[0], column: SC.AVAILABLE[c] };
  return null;
}

export function transformerIsc({ kva, volts, phases = 3, zPct }) {
  const z = pos(zPct) ? num(zPct) : SC.XF_Z_DEFAULT;
  const ifl = (num(kva) * 1000) / (num(volts) * (Number(phases) === 1 ? 1 : Math.sqrt(3)));
  return ifl / (z / 100);
}

function ratePart(p, table) {
  if (pos(p.sccr)) return { name: p.name || '', kind: p.kind || 'other', kA: num(p.sccr), assumed: false };
  const a = assumedRating(p.kind, p.hp, table);
  return { name: p.name || '', kind: p.kind || 'other', kA: a, assumed: true };
}

/**
 * panel = { table: '2008' | '2018', strict (bool: a part must be rated ABOVE the let-through, not at it), available (kA at the supply terminals, optional),
 *   feeder: [{ name, kind, sccr, hp }],
 *   branches: [{ name, ocpd (kA: the branch protective device's interrupting rating; empty = none), parts: [{ name, kind, sccr, hp }],
 *     limiter: null | { type: 'fuse', cls, amps, ir, available, ip (your own reading of the table, optional) }
 *                   | { type: 'clcb', ir, ip }
 *                   | { type: 'transformer', rule: '2018' | 'kva', kva, volts (secondary), phases, zPct, primaryIr } }] }
 */
export function sccr(panel = {}) {
  const table = panel.table === '2008' ? '2008' : '2018', errors = [], cites = new Set(['method']);
  const ge = (a, b) => (panel.strict ? a > b : a >= b);
  const feeder = (panel.feeder || []).map((p) => ratePart(p, table));
  feeder.forEach((p, i) => { if (p.kA === null) errors.push({ code: 'unrated', where: 'feeder', name: p.name || String(i + 1) }); });
  const branches = (panel.branches || []).map((b, bi) => {
    const parts = (b.parts || []).map((p) => ratePart(p, table));
    parts.forEach((p, i) => { if (p.kA === null) errors.push({ code: 'unrated', where: b.name || 'branch ' + (bi + 1), name: p.name || String(i + 1) }); });
    const ocpd = pos(b.ocpd) ? num(b.ocpd) : null;
    const rated = parts.filter((p) => p.kA !== null);
    const lowPart = rated.length ? Math.min(...rated.map((p) => p.kA)) : null;
    const plain = [lowPart, ocpd].filter((v) => v !== null);
    const unmodified = plain.length ? Math.min(...plain) : null;
    const out = { name: b.name || '', parts, ocpd, lowPart, unmodified, kA: unmodified, lifted: false, why: 'plain', limiter: null };
    const L = b.limiter;
    if (!L || !L.type || unmodified === null) return out;
    if (L.type === 'fuse' || L.type === 'clcb') {
      let ip = null, note = null;
      if (L.type === 'fuse') {
        cites.add('fuse');
        if (pos(L.ip)) ip = num(L.ip);
        else { const r = fuseLetThrough(L.cls, L.amps, pos(L.available) ? L.available : (pos(panel.available) ? panel.available : 200)); if (r) { ip = r.ip; note = r; } }
      } else { cites.add('clcb'); if (pos(L.ip)) ip = num(L.ip); }
      const ir = pos(L.ir) ? num(L.ir) : null;
      out.limiter = { type: L.type, ip, ir, table: note };
      if (ip === null || ir === null) { errors.push({ code: 'limiter', where: out.name || 'branch ' + (bi + 1) }); return out; }
      if (lowPart === null || ge(lowPart, ip)) { out.kA = ocpd === null ? ir : Math.min(ir, ocpd); out.lifted = out.kA > unmodified; out.why = ocpd !== null && ocpd < ir ? 'ocpd' : 'limited'; }
      else out.why = 'below';
      return out;
    }
    if (L.type === 'transformer') {
      const ir = pos(L.primaryIr) ? num(L.primaryIr) : null;
      if (ir === null || !pos(L.kva)) { errors.push({ code: 'limiter', where: out.name || 'branch ' + (bi + 1) }); return out; }
      if (L.rule === 'kva') {
        cites.add('xfOld');
        const small5 = num(L.kva) <= 5 && Math.abs(num(L.volts) - 120) < 1e-9, small10 = num(L.kva) <= 10;
        const need = small5 ? 2 : small10 ? 5 : null;
        out.limiter = { type: 'transformer', rule: 'kva', need, ir };
        if (need !== null && unmodified >= need) { out.kA = ir; out.lifted = ir > unmodified; out.why = 'transformer'; } else out.why = 'below';
      } else {
        cites.add('xf18');
        if (!pos(L.volts)) { errors.push({ code: 'limiter', where: out.name || 'branch ' + (bi + 1) }); return out; }
        const isc = transformerIsc(L) / 1000;
        out.limiter = { type: 'transformer', rule: '2018', iscKA: isc, ir, z: pos(L.zPct) ? num(L.zPct) : SC.XF_Z_DEFAULT };
        if (unmodified >= isc) { out.kA = ir; out.lifted = ir > unmodified; out.why = 'transformer'; } else out.why = 'below';
      }
      return out;
    }
    return out;
  });
  if ([...feeder, ...branches.flatMap((b) => b.parts)].some((p) => p.assumed && p.kA !== null)) { cites.add('assumed'); if (branches.some((b) => b.parts.some((p) => p.assumed && p.kind === 'controller')) || feeder.some((p) => p.assumed && p.kind === 'controller')) cites.add('assumed18'); }
  const all = [...feeder.filter((p) => p.kA !== null).map((p) => ({ where: 'feeder', name: p.name, kA: p.kA })), ...branches.filter((b) => b.kA !== null).map((b) => ({ where: 'branch', name: b.name, kA: b.kA }))];
  if (!all.length) errors.push({ code: 'empty' });
  const kA = all.length && !errors.some((e) => e.code === 'unrated') ? Math.min(...all.map((x) => x.kA)) : null;
  const available = pos(panel.available) ? num(panel.available) : null;
  if (available !== null) cites.add('mark');
  return { ok: kA !== null && !errors.length, errors, kA, weakest: kA === null ? [] : all.filter((x) => x.kA === kA), feeder, branches, table, available, pass: kA !== null && available !== null ? kA >= available : null, cites: [...cites].map((k) => SC.cites[k]) };
}
