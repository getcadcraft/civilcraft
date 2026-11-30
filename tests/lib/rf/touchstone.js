/* SPDX-License-Identifier: Apache-2.0 */
/**
 * touchstone.js — read and write Touchstone files (.s1p .s2p … .sNp), the public text format for network parameters (0.12 EC.8).
 * Written from the published format description (version 1.1 and the version 2.0 keywords) as remembered; NOT re-read line by line against the
 * document this round — "not checked against the format text" is said in the panel and in the listing. What is read:
 *   option line  "# <Hz|kHz|MHz|GHz> <S|Y|Z|H|G> <MA|DB|RI> R <ohms>"  (defaults GHz S MA R 50), "!" comments, any number of points,
 *   1 to N ports (for more than 2 ports a matrix row may continue on following lines), a 2-port noise block after the data (the frequency drops),
 *   version 2.0 keywords [Version] [Number of Ports] [Two-Port Data Order] [Number of Frequencies] [Reference] [Matrix Format] [Network Data] [Noise Data] [End]
 *   (full matrices only; lower / upper triangle files are refused by name).
 * Version 1 two-port data order is S11 S21 S12 S22 (column order); every other size is row order. Y, Z, H, G are read as normalised to R
 * (value / R for Z, value * R for Y) as in the format description; Y and Z are converted to S for any size; H and G are refused (not built).
 * The network in memory is { freqs: Hz[], nports, z0: number[] (per port, ohms), s: complex[][][] per point, noise?, comments }.
 */
import { C, cabs, carg, polar, cmul, cdiv, cadd, csub, cscale, db20, deg, rad, mident, mmul, minv, msub, madd, mzero } from './cx.js';

const UNIT = { hz: 1, khz: 1e3, mhz: 1e6, ghz: 1e9 };
export const MAX_POINTS = 200000;
export const MAX_PORTS = 16;

const pairToC = (a, b, fmt) => (fmt === 'RI' ? C(a, b) : fmt === 'MA' ? polar(a, rad(b)) : polar(10 ** (a / 20), rad(b)));
const cToPair = (c, fmt) => (fmt === 'RI' ? [c.re, c.im] : fmt === 'MA' ? [cabs(c), deg(carg(c))] : [db20(Math.max(cabs(c), 1e-300)), deg(carg(c))]);

/** nports from a file name such as "amp.s2p" or "x.S4P", else null. */
export const portsFromName = (name) => { const m = /\.s(\d{1,2})p$/i.exec(String(name || '')); return m ? Number(m[1]) : null; };

/**
 * parseTouchstone(text, { nports, name }) → { ok, net?, problems[] }. `nports` (or the .sNp name) is needed for a version 1 file.
 * Problems are { line, message }; a problem on a data line stops the read (the points before it are kept in `partial`).
 */
export function parseTouchstone(text, { nports = null, name = '' } = {}) {
  const problems = [];
  const bad = (line, message) => { problems.push({ line, message }); return { ok: false, problems }; };
  const lines = String(text).replace(/\r\n?/g, '\n').split('\n');
  let n = nports || portsFromName(name), fmt = 'MA', param = 'S', unit = 1e9, r = 50, optionSeen = false;
  let version = 1, order21_12 = false, refs = null, nfreqExpected = null, matrixFormat = 'Full', section = 'data';
  const comments = [], recs = [], noiseRecs = [];
  let pending = [], pendingLine = 0, lastF = -Infinity, inNoise = false;
  for (let li = 0; li < lines.length; li++) {
    const raw = lines[li], ln = li + 1;
    const bang = raw.indexOf('!');
    if (bang >= 0 && comments.length < 50) comments.push(raw.slice(bang + 1).trim());
    const s = (bang >= 0 ? raw.slice(0, bang) : raw).trim();
    if (!s) continue;
    if (s[0] === '[') {
      const m = /^\[\s*([^\]]+?)\s*\]\s*(.*)$/.exec(s); if (!m) return bad(ln, 'badKeyword');
      const k = m[1].toLowerCase(), v = m[2].trim();
      if (k === 'version') version = parseFloat(v) >= 2 ? 2 : 1;
      else if (k === 'number of ports') { n = parseInt(v, 10); if (!(n >= 1 && n <= MAX_PORTS)) return bad(ln, 'badPorts'); }   // i18n-ignore: Touchstone keyword names
      else if (k === 'two-port data order') order21_12 = /21_12/i.test(v);   // i18n-ignore: Touchstone keyword names
      else if (k === 'number of frequencies') nfreqExpected = parseInt(v, 10);   // i18n-ignore: Touchstone keyword names
      else if (k === 'reference') { refs = (v ? v : '').split(/\s+/).filter(Boolean).map(Number); section = 'ref'; }
      else if (k === 'matrix format') { matrixFormat = v || 'Full'; if (!/^full$/i.test(matrixFormat)) return bad(ln, 'triangle'); }   // i18n-ignore: Touchstone keyword names
      else if (k === 'network data') section = 'data';   // i18n-ignore: Touchstone keyword names
      else if (k === 'noise data') { section = 'noise'; inNoise = true; }   // i18n-ignore: Touchstone keyword names
      else if (k === 'end') break;
      continue;
    }
    if (s[0] === '#') {
      if (optionSeen) continue;   // only the first option line counts
      optionSeen = true;
      const t = s.slice(1).trim().split(/\s+/).filter(Boolean);
      for (let i = 0; i < t.length; i++) {
        const u = t[i].toLowerCase();
        if (UNIT[u]) unit = UNIT[u];
        else if (['s', 'y', 'z', 'h', 'g'].includes(u)) param = u.toUpperCase();
        else if (['ma', 'db', 'ri'].includes(u)) fmt = u.toUpperCase();
        else if (u === 'r') { r = Number(t[++i]); if (!(r > 0)) return bad(ln, 'badReference'); }
        else return bad(ln, 'badOption');
      }
      continue;
    }
    // a reference line of version 2 continues the keyword on its own line
    const nums = s.split(/\s+/).map(Number);
    if (nums.some((x) => !Number.isFinite(x))) return bad(ln, 'notNumber');
    if (section === 'ref') { refs = (refs || []).concat(nums); continue; }
    if (!n) return bad(ln, 'needPorts');
    if (n > MAX_PORTS) return bad(ln, 'badPorts');
    const full = 1 + 2 * n * n;
    if (n === 2 && version === 1 && nums.length === 5 && recs.length && (inNoise || nums[0] < lastF || section === 'noise')) { inNoise = true; noiseRecs.push({ line: ln, v: nums }); continue; }
    if (section === 'noise') { noiseRecs.push({ line: ln, v: nums }); continue; }
    if (n === 1 || n === 2) {
      if (nums.length !== full) return bad(ln, 'badCount');
      recs.push({ line: ln, v: nums }); lastF = nums[0];
    } else {
      if (!pending.length) pendingLine = ln;
      pending.push(...nums);
      if (pending.length === full) { recs.push({ line: pendingLine, v: pending }); lastF = pending[0]; pending = []; }
      else if (pending.length > full) return bad(ln, 'badCount');
    }
    if (recs.length > MAX_POINTS) return bad(ln, 'tooMany');
  }
  if (pending.length) return bad(pendingLine, 'badCount');
  if (!n) return bad(0, 'needPorts');
  if (!recs.length) return bad(0, 'noData');
  if (nfreqExpected !== null && nfreqExpected !== recs.length) problems.push({ line: 0, message: 'countDiffers' });
  const z0 = refs && refs.length === n ? refs : refs && refs.length === 1 ? Array(n).fill(refs[0]) : Array(n).fill(r);
  if (refs && refs.length && refs.length !== n && refs.length !== 1) problems.push({ line: 0, message: 'refCount' });
  if (z0.some((x) => !(x > 0))) return bad(0, 'badReference');
  const freqs = [], mats = [];
  let prev = -Infinity;
  for (const rec of recs) {
    const f = rec.v[0] * unit;
    if (!(f >= prev)) return bad(rec.line, 'notIncreasing');
    prev = f; freqs.push(f);
    const m = mzero(n);
    let k = 1;
    for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
      const c = pairToC(rec.v[k], rec.v[k + 1], fmt); k += 2;
      // version 1 / default 2-port order: the file lists 11 21 12 22
      if (n === 2 && !(version === 2 && !order21_12)) m[b][a] = c; else m[a][b] = c;
    }
    mats.push(m);
  }
  let net = { freqs, nports: n, z0, s: mats, param: 'S', comments, sourceParam: param, sourceFormat: fmt, version };
  if (param !== 'S') {
    const conv = toS({ ...net, param, z0 }, param);
    if (!conv) return bad(0, 'badConversion');
    net = { ...net, s: conv, param: 'S' };
  }
  if (noiseRecs.length && n === 2) {
    const noise = [];
    for (const rec of noiseRecs) { const [f, nfmin, gm, ga, rn] = rec.v; noise.push({ f: f * unit, nfmin, gammaOpt: polar(gm, rad(ga)), rn: rn * z0[0] }); }
    net.noise = noise;
  }
  return { ok: true, net, problems };
}

/** Matrices read as Y, Z, H or G (normalised) → S for the file's own reference. Returns null when a matrix is singular. */
function toS(net, param) {
  const n = net.nports, out = [];
  for (const m of net.s) {
    let s;
    if (param === 'Z' || param === 'Y') {
      // normalised z = Z / R, y = Y * R, same reference on every port
      const I = mident(n);
      const A = param === 'Z' ? m : m; // z or y normalised
      const num = param === 'Z' ? msub(A, I) : msub(I, A), den = param === 'Z' ? madd(A, I) : madd(I, A);
      const di = minv(den); if (!di) return null;
      s = mmul(num, di);
    } else return null;
    out.push(s);
  }
  return out;
}

/**
 * writeTouchstone(net, { format: 'MA'|'DB'|'RI', unit: 'Hz'|'kHz'|'MHz'|'GHz', comment }) → text (version 1, S parameters, one reference for all ports).
 * Numbers are written with 12 significant digits so a read gives the same network to about 1e-11 relative.
 */
export function writeTouchstone(net, { format = 'RI', unit = 'GHz', comment = '' } = {}) {
  const u = UNIT[String(unit).toLowerCase()]; if (!u) throw new Error('unit');
  const n = net.nports, z = net.z0 && net.z0[0] || 50;
  if (net.z0 && net.z0.some((x) => Math.abs(x - z) > 1e-9)) throw new Error('mixedReference');
  const out = [];
  for (const c of String(comment).split('\n')) if (c.trim()) out.push('! ' + c.trim());
  out.push(`# ${unit} S ${format} R ${z}`);
  const g = (x) => Number(x.toPrecision(12)).toString();
  net.freqs.forEach((f, i) => {
    const m = net.s[i], cells = [];
    for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) { const c = n === 2 ? m[b][a] : m[a][b]; const [p, q] = cToPair(c, format); cells.push(g(p), g(q)); }
    if (n <= 2) out.push([g(f / u), ...cells].join(' '));
    else { out.push(g(f / u)); for (let k = 0; k < cells.length; k += 8) out.push('  ' + cells.slice(k, k + 8).join(' ')); }
  });
  return out.join('\n') + '\n';
}

/** A short 2-port example (a 6 dB pad with a little delay), the panel's "Example file". Made up: not any real part. */
export const EXAMPLE_S2P = `! Example: made-up lowpass-like 2-port (reciprocal), not a real part
# GHz S MA R 50
0.5   0.050 -20   0.93  -10   0.93  -10   0.060 -25
1.0   0.080 -40   0.90  -20   0.90  -20   0.090 -45
2.0   0.150 -70   0.85  -42   0.85  -42   0.170 -80
3.0   0.240 -105  0.76  -66   0.76  -66   0.270 -115
4.0   0.340 -135  0.66  -92   0.66  -92   0.360 -145
5.0   0.440 -160  0.55  -120  0.55  -120  0.450 -170
6.0   0.540 -178  0.45  -150  0.45  -150  0.540 170
`;
