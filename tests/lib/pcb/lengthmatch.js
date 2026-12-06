/* SPDX-License-Identifier: Apache-2.0 */
/**
 * lengthmatch.js — routed length of nets, length-matched groups and the rules of fast memory and serial-link groups (0.12 EC.1.2). DOM-free.
 *
 * Length of a net = its track segments + the barrel of each via that joins tracks on two different layers (the board's copper layers are taken as evenly spaced
 * over the board thickness: barrel = thickness × (layer steps spanned) / (copper layers - 1)) + optional package delays the person gives per pad
 * (`pkg`: { 'U1.A5': 2.1 } mm, the length equal to the die-to-ball delay). Delay = length / v, v = c / sqrt(eps_eff) with the person's eps_eff (default 3.2, an
 * example: use the effective permittivity the stackup tool gives for the layer in use). The length of a pad-to-pad route that branches is the sum of every
 * branch: for a point-to-point signal that is the length; a multi-drop net says so with `branches`.
 *
 * A group is { name, nets: [names], match: { tolerance (mm) | toleranceDelay (ps), ref?: net name (default the longest) }, pairs?: [[p, n], …] with skew (mm | ps),
 * min?, max? (mm) }. Checks: every net's length against the reference ± tolerance, every pair's skew, min and max length.
 *
 * THE RULE TEMPLATES ARE EMPTY SHELLS. Fast memory and serial links each have their own tolerances in the device's data sheet and the interface's layout guide;
 * this file does not hold them. A template names the groups such an interface usually has (data lanes with a strobe pair, address and command, clock pair; serial
 * lanes with intra-pair skew and lane-to-lane skew) and carries EXAMPLE tolerances marked `example: true` and "not checked against any standard or data sheet".
 * Set the numbers from the document of the part in use.
 *
 * Tuning: `meander(board, net, extra, opts)` lengthens a track of the net by exactly `extra` mm with a rectangular serpentine (each bump of height A adds 2 A: the along
 * distance is unchanged), on the longest straight segment that has room; it returns what it did, and the rule check (drc.js) is the person's next step. The change is
 * made on the board you pass: pass a copy if you want to keep the original.
 */
import { problem } from './board.js';
import { msg as say } from './messages.js';

const C_MM_PER_PS = 0.299792458;    // speed of light, mm per ps (c = 299 792 458 m/s exactly)
export const delayPerMm = (epsEff) => Math.sqrt(epsEff) / C_MM_PER_PS;    // ps per mm
const seg = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const layerIdx = (board, l) => board.layers.indexOf(l);

/** → { net, tracks, vias, pkg, total (mm), byLayer: { layer: mm }, branches (number of track objects), viaCount }. */
export function netLength(board, net, opts = {}) {
  let tracks = 0, vias = 0, pkg = 0; const byLayer = {}, n = board.layers.length;
  const mine = board.tracks.filter((t) => t.net === net);
  for (const t of mine) { let L = 0; for (let i = 1; i < t.pts.length; i++) L += seg(t.pts[i - 1], t.pts[i]); tracks += L; byLayer[t.layer] = (byLayer[t.layer] || 0) + L; }
  const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6;
  let viaCount = 0;
  for (const v of board.vias) {
    if (v.net !== net) continue; viaCount++;
    const layers = new Set(); for (const t of mine) if (near(t.pts[0], [v.x, v.y]) || near(t.pts[t.pts.length - 1], [v.x, v.y])) layers.add(layerIdx(board, t.layer));
    // a track passing through a via point also joins it
    for (const t of mine) for (const p of t.pts) if (near(p, [v.x, v.y])) layers.add(layerIdx(board, t.layer));
    if (layers.size >= 2 && n > 1) { const a = Math.min(...layers), b = Math.max(...layers); vias += board.thickness * (b - a) / (n - 1); }
  }
  for (const part of board.parts) for (const pad of part.pads) if (part.padNets[pad.num] === net) { const d = opts.pkg && opts.pkg[part.ref + '.' + pad.num]; if (Number.isFinite(+d)) pkg += +d; }
  return { net, tracks, vias, pkg, total: tracks + vias + pkg, byLayer, branches: mine.length, viaCount };
}

/** Every net with routing → [{ net, total, … }] sorted by name. */
export function allLengths(board, opts = {}) { return [...board.nets].sort().map((n) => netLength(board, n, opts)).filter((r) => r.branches > 0); }

/** Untrusted group → { group, problems }. */
export function cleanGroup(raw = {}) {
  const problems = [], num = (v) => (v === undefined || v === null || v === '' ? null : Number.isFinite(+v) && +v >= 0 ? +v : NaN);
  const nets = Array.isArray(raw.nets) ? [...new Set(raw.nets.map((s) => String(s).trim()).filter(Boolean))] : [];
  const m = raw.match || {}, tol = num(m.tolerance), tolD = num(m.toleranceDelay), min = num(raw.min), max = num(raw.max);
  for (const [k, v] of [['tolerance', tol], ['toleranceDelay', tolD], ['min', min], ['max', max]]) if (Number.isNaN(v)) problems.push({ code: 'group.number', key: k });
  const pairs = Array.isArray(raw.pairs) ? raw.pairs.filter((p) => Array.isArray(p) && p.length === 2 && p[0] && p[1] && p[0] !== p[1]).map((p) => [String(p[0]), String(p[1])]) : [];
  const ps = raw.pairSkew || {}, skew = num(ps.mm), skewD = num(ps.ps);
  if (Number.isNaN(skew) || Number.isNaN(skewD)) problems.push({ code: 'group.number', key: 'pairSkew' });
  return { group: { name: String(raw.name || 'group').slice(0, 60), nets, match: { tolerance: tol, toleranceDelay: tolD, ref: m.ref ? String(m.ref) : '' }, pairs, pairSkew: { mm: skew, ps: skewD }, min: min, max: max, example: !!raw.example }, problems };
}

/**
 * Check groups against the board. opts: { epsEff (3.2), pkg }. → { groups: [{ name, rows: [{ net, length, delay, delta, deltaDelay, ok }], reference, longest, spread, pairs: [{ p, n, skew, skewDelay, ok }] }], problems }
 * A net named in a group with no routing is a problem of its own ('unrouted').
 */
export function checkGroups(board, groups, opts = {}) {
  const eps = opts.epsEff > 0 ? opts.epsEff : 3.2, dpm = delayPerMm(eps), out = [], problems = [], len = new Map(allLengths(board, opts).map((r) => [r.net, r]));
  for (const raw of groups) {
    const { group: g, problems: gp } = cleanGroup(raw); for (const p of gp) problems.push({ ...problem('length.' + p.code, say('boardlink.m.length.group_a_number_is_not', { name: g.name, key: p.key }), { severity: 'warning' }), rule: p.code });
    const rows = []; let refLen = null;
    for (const net of g.nets) {
      if (!board.nets.has(net)) { problems.push({ ...problem('length.nonet', say('boardlink.m.length.group_the_board_has_no', { name: g.name, net }), { severity: 'warning', net }), rule: 'nonet', group: g.name, net }); continue; }
      const r = len.get(net); if (!r) { problems.push({ ...problem('length.unrouted', say('boardlink.m.length.group_net_has_no_routing', { name: g.name, net }), { severity: 'warning', net }), rule: 'unrouted', group: g.name, net }); continue; }
      rows.push({ net, length: r.total, delay: r.total * dpm, vias: r.viaCount, branches: r.branches });
    }
    if (!rows.length) { out.push({ name: g.name, rows, reference: null, longest: 0, spread: 0, pairs: [], example: g.example }); continue; }
    const longest = Math.max(...rows.map((r) => r.length)), shortest = Math.min(...rows.map((r) => r.length));
    refLen = g.match.ref ? (rows.find((r) => r.net === g.match.ref) || {}).length : longest; if (refLen === undefined) { problems.push({ ...problem('length.noref', say('boardlink.m.length.group_the_reference_net_is', { name: g.name, ref: g.match.ref }), { severity: 'warning' }), rule: 'noref', group: g.name }); refLen = longest; }
    const tolMm = g.match.tolerance !== null ? g.match.tolerance : g.match.toleranceDelay !== null ? g.match.toleranceDelay / dpm : null;
    for (const r of rows) {
      r.delta = r.length - refLen; r.deltaDelay = r.delta * dpm; r.ok = true;
      if (tolMm !== null && Math.abs(r.delta) > tolMm + 1e-9) { r.ok = false; problems.push({ ...problem('length.match', say(r.delta < 0 ? 'boardlink.m.length.group_shorter' : 'boardlink.m.length.group_longer', { name: g.name, net: r.net, length: r.length.toFixed(3), delta: Math.abs(r.delta).toFixed(3), refLen: refLen.toFixed(3), tolMm: tolMm.toFixed(3) }), { severity: 'error', net: r.net }), rule: 'match', group: g.name, net: r.net, found: r.delta, req: tolMm, add: r.delta < 0 ? -r.delta : 0 }); }
      if (g.min !== null && r.length < g.min - 1e-9) { r.ok = false; problems.push({ ...problem('length.min', say('boardlink.m.length.group_is_mm_the_least', { name: g.name, net: r.net, length: r.length.toFixed(3), min: g.min }), { severity: 'error', net: r.net }), rule: 'min', group: g.name, net: r.net }); }
      if (g.max !== null && r.length > g.max + 1e-9) { r.ok = false; problems.push({ ...problem('length.max', say('boardlink.m.length.group_is_mm_the_most', { name: g.name, net: r.net, length: r.length.toFixed(3), max: g.max }), { severity: 'error', net: r.net }), rule: 'max', group: g.name, net: r.net }); }
    }
    const pairs = [], skMm = g.pairSkew.mm !== null ? g.pairSkew.mm : g.pairSkew.ps !== null ? g.pairSkew.ps / dpm : null;
    for (const [a, b] of g.pairs) {
      const ra = len.get(a), rb = len.get(b); if (!ra || !rb) { problems.push({ ...problem('length.pair', say('boardlink.m.length.group_the_pair_is_not', { name: g.name, a, b }), { severity: 'warning' }), rule: 'pair', group: g.name }); continue; }
      const skew = Math.abs(ra.total - rb.total), ok = skMm === null || skew <= skMm + 1e-9; pairs.push({ p: a, n: b, skew, skewDelay: skew * dpm, ok });
      if (!ok) problems.push({ ...problem('length.skew', say('boardlink.m.length.group_pair_differs_by_mm', { name: g.name, a, b, skew: skew.toFixed(3), skMm: skMm.toFixed(3) }), { severity: 'error' }), rule: 'skew', group: g.name, found: skew, req: skMm, add: skew });
    }
    out.push({ name: g.name, rows, reference: refLen, longest, spread: longest - shortest, pairs, example: g.example });
  }
  return { groups: out, problems, epsEff: eps, psPerMm: dpm };
}

// ---- rule templates (shells; the numbers are the person's) --------------------------------------------------------------------------------------------
export const TEMPLATES = ['memory', 'serial'];
const idx = (re) => (s) => { const m = re.exec(s); return m ? +m[1] : null; };
/**
 * Build groups from the net names on the board by a template. 'memory': byte lanes (DQ<n> grouped eight at a time with DQS pairs named DQS<lane>_P / _N or
 * DQS<lane>P / N or DQS_P / N), an address-and-command group (A<n>, BA<n>, RAS, CAS, WE, CS, CKE, ODT) and the clock pair (CK_P / CK_N, CLK_P / CLK_N).
 * 'serial': lanes named TX<n>_P / TX<n>_N (also RX, and + / - suffixes): one group per lane with its pair skew, and one group per direction with the lane-to-lane match.
 * tol = { lane, address, clock, pair, lanes } in mm (example numbers when absent, marked example: true).
 */
export function templateGroups(board, kind, tol = {}) {
  const names = [...board.nets], have = (n) => board.nets.has(n), groups = [], ex = { lane: 1.0, address: 2.5, clock: 0.5, pair: 0.25, lanes: 5.0 };
  const t = (k) => (Number.isFinite(+tol[k]) && tol[k] !== '' && tol[k] !== null ? +tol[k] : ex[k]), own = (k) => Number.isFinite(+tol[k]) && tol[k] !== '' && tol[k] !== null;
  if (kind === 'memory') {
    const dq = names.map((n) => ({ n, i: idx(/^DQ(\d+)$/i)(n) })).filter((x) => x.i !== null).sort((a, b) => a.i - b.i);
    for (let lane = 0; lane * 8 < (dq.length ? dq[dq.length - 1].i + 1 : 0); lane++) {
      const nets = dq.filter((x) => Math.floor(x.i / 8) === lane).map((x) => x.n), strobe = [[`DQS${lane}_P`, `DQS${lane}_N`], [`DQS${lane}P`, `DQS${lane}N`], ['DQS_P', 'DQS_N']].find(([p, n]) => have(p) && have(n)); // i18n-ignore: net names the rule looks for, not words
      if (strobe) nets.push(...strobe);
      // i18n-ignore: group names are stored in the board's constraint list (written into the saved board), shown as stored
      if (nets.length) groups.push({ name: 'Byte lane ' + lane, nets, match: { tolerance: t('lane') }, pairs: strobe ? [strobe] : [], pairSkew: { mm: t('pair') }, example: !(own('lane') && own('pair')) });
    }
    // i18n-ignore: stored group name (see above)
    const addr = names.filter((n) => /^(A\d+|BA\d+|BG\d+|RAS|CAS|WE|CS\d*|CKE\d*|ODT\d*|ACT|CMD\d*)$/i.test(n)); if (addr.length) groups.push({ name: 'Address and command', nets: addr, match: { tolerance: t('address') }, example: !own('address') });
    // i18n-ignore: stored group name (see above)
    const ck = [['CK_P', 'CK_N'], ['CLK_P', 'CLK_N'], ['CK', 'CK_B']].find(([p, n]) => have(p) && have(n)); if (ck) groups.push({ name: 'Clock pair', nets: [...ck], match: { tolerance: t('clock') }, pairs: [ck], pairSkew: { mm: t('pair') }, example: !(own('clock') && own('pair')) });
  } else if (kind === 'serial') {
    const lanes = new Map();
    for (const n of names) { const m = /^((?:TX|RX)\d*)[_]?(P|N|\+|-)$/i.exec(n); if (!m) continue; const key = m[1].toUpperCase(), side = /^(P|\+)$/i.test(m[2]) ? 'p' : 'n'; if (!lanes.has(key)) lanes.set(key, {}); lanes.get(key)[side] = n; }
    const dirs = new Map();
    // i18n-ignore: stored group name (see above)
    for (const [key, v] of [...lanes.entries()].sort()) { if (!v.p || !v.n) continue; groups.push({ name: 'Lane ' + key, nets: [v.p, v.n], pairs: [[v.p, v.n]], pairSkew: { mm: t('pair') }, example: !own('pair') }); const dir = key.slice(0, 2); if (!dirs.has(dir)) dirs.set(dir, []); dirs.get(dir).push(v.p, v.n); }
    // i18n-ignore: stored group name (see above)
    for (const [dir, nets] of dirs) if (nets.length > 2) groups.push({ name: (dir === 'TX' ? 'Transmit' : 'Receive') + ' lanes together', nets, match: { tolerance: t('lanes') }, example: !own('lanes') });
  }
  return groups;
}

/**
 * Lengthen a net by `extra` mm with a rectangular serpentine on its longest straight segment that has room (the segment must be at least 2 × amplitude + extra spans long).
 * opts: { pitch (mm between bump starts; default 4 × track width), amplitude (max bump height; default 1 mm), side (1 | -1) }. The bump count n = ceil(extra / (2 A_max)) and the
 * height is then A = extra / (2 n) exactly. → { ok, added, bumps, amplitude, track, segment, problems }.
 */
export function meander(board, net, extra, opts = {}) {
  if (!(extra > 0)) return { ok: false, problems: [{ code: 'meander.extra' }] };
  const cand = [];
  board.tracks.forEach((t, ti) => { if (t.net !== net) return; for (let i = 1; i < t.pts.length; i++) cand.push({ ti, i, L: seg(t.pts[i - 1], t.pts[i]), w: t.width }); });
  if (!cand.length) return { ok: false, problems: [{ code: 'meander.nonet' }] };
  cand.sort((a, b) => b.L - a.L);
  for (const c of cand) {
    const t = board.tracks[c.ti], w = t.width, pitch = opts.pitch > 0 ? opts.pitch : 4 * w, Amax = opts.amplitude > 0 ? opts.amplitude : 1, side = opts.side === -1 ? -1 : 1;
    const n = Math.max(1, Math.ceil(extra / (2 * Amax))), A = extra / (2 * n), need = (2 * n) * pitch + pitch;   // each bump is two pitches wide (up and across, down and across), plus a lead-in
    if (c.L < need) continue;
    const a = t.pts[c.i - 1], b = t.pts[c.i], ux = (b[0] - a[0]) / c.L, uy = (b[1] - a[1]) / c.L, nx = -uy * side, ny = ux * side;
    const lead = (c.L - 2 * n * pitch) / 2, at = (s, h) => [a[0] + ux * s + nx * h, a[1] + uy * s + ny * h];
    // a rectangular wave: up at s0, across, down at s0 + pitch, across to the next start; the last 'across' returns to the base line
    const fixed = [at(lead, 0)]; for (let k = 0; k < n; k++) { const s0 = lead + 2 * k * pitch; fixed.push(at(s0, A), at(s0 + pitch, A), at(s0 + pitch, 0), at(s0 + 2 * pitch, 0)); }
    const before = netLength(board, net).tracks;
    t.pts.splice(c.i, 0, ...fixed.filter((p, k, arr) => k === 0 || Math.hypot(p[0] - arr[k - 1][0], p[1] - arr[k - 1][1]) > 1e-9));
    const added = netLength(board, net).tracks - before;
    return { ok: true, added, bumps: n, amplitude: A, track: c.ti, segment: c.i, problems: [] };
  }
  return { ok: false, problems: [{ code: 'meander.room' }] };
}
