/* SPDX-License-Identifier: Apache-2.0 */
/**
 * antenna.js — wire antennas for the Fields add-on (0.12 EC.9): ready shapes, feed impedance, match, pattern cuts and gain, on the method of
 * moments solver of lib/em/wire.js (thin-wire electric-field integral equation, Galerkin with triangle basis functions; see that file).
 *
 * Textbook case used as the check: the thin half-wave dipole, Z = 73.1 + j42.5 Ω and directivity 1.643 (2.15 dBi) for a sinusoidal current on
 * an infinitely thin wire (Balanis, "Antenna Theory: Analysis and Design", 3rd ed., §4.6 and §8.6; Kraus, "Antennas", ch. 5). A real wire of
 * finite radius solved by moments differs a little from that idealisation: the resistance comes out a few ohms higher and falls towards it as
 * the wire thins, which is what the references themselves show for moment solutions.
 * Gain here is for perfectly conducting wires (no ohmic loss), so gain = directivity. A calculation aid, not an approval.
 */
import { Antenna, C0 } from '../em/wire.js';

export const SHAPES = ['dipole', 'monopole', 'folded', 'yagi3', 'invertedv'];
export const TEXTBOOK = { R: 73.1, X: 42.5, D: 1.643, dBi: 2.15 };

/** The wires (metres) and feed point of a ready shape. Lengths are in wavelengths: len (driven element), and for the Yagi refl, dir, gap. */
export function shape({ kind = 'dipole', freq, len = 0.5, radius = 0.0005, segments = 41, refl = 0.5, dir = 0.44, gap = 0.2, apex = 120, spacing = 0.02 }) {
  const lam = C0 / freq, a = radius, L = len * lam, seg = Math.max(5, Math.round(segments) | 1);
  if (kind === 'monopole') return { wires: [{ pts: [[0, 0, 0], [0, 0, L]], radius: a, segments: Math.max(5, seg >> 1) }], feed: [0, 0, 0], ground: 'perfect', lam };
  if (kind === 'folded') { const s = spacing * lam, h = L / 2; return { wires: [{ pts: [[0, 0, -h], [0, 0, 0], [0, 0, h]], radius: a, segments: seg - 1 }, { pts: [[0, 0, h], [s, 0, h]], radius: a, segments: 1 }, { pts: [[s, 0, h], [s, 0, -h]], radius: a, segments: seg - 1 }, { pts: [[s, 0, -h], [0, 0, -h]], radius: a, segments: 1 }], feed: [0, 0, 0], ground: 'none', lam }; }
  if (kind === 'yagi3') { const g = gap * lam, el = (x, l) => ({ pts: [[x, 0, -l * lam / 2], [x, 0, 0], [x, 0, l * lam / 2]], radius: a, segments: Math.max(10, (seg - 1) & ~1) }); return { wires: [el(-g, refl), el(0, len), el(g, dir)], feed: [0, 0, 0], ground: 'none', lam }; }
  if (kind === 'invertedv') { const half = (Math.PI / 180) * apex / 2, h = L / 2, dx = h * Math.sin(half), dz = h * Math.cos(half); return { wires: [{ pts: [[-dx, 0, -dz], [0, 0, 0], [dx, 0, -dz]], radius: a, segments: seg - 1 }], feed: [0, 0, 0], ground: 'none', lam }; }
  return { wires: [{ pts: [[0, 0, -L / 2], [0, 0, 0], [0, 0, L / 2]], radius: a, segments: seg - 1 }], feed: [0, 0, 0], ground: 'none', lam };
}

const dB = (x) => 10 * Math.log10(Math.max(x, 1e-30));

/**
 * Solve one antenna. → { ok, Zin, vswr, gamma, returnLoss, D, dBi, balance, dirMax (deg), cuts: { elevation: [[θ°, dBi]], azimuth: [[φ°, dBi]] },
 *   frontToBack (dB, along ±x in the horizontal plane), currents, problems, segments }
 * z0: the line impedance for the match figures (Ω).
 */
export function solve(o) {
  const g = shape(o), ant = new Antenna({ wires: g.wires, freq: o.freq, ground: g.ground }), r = ant.solve({ feed: g.feed });
  if (!r.ok) return { ok: false, problems: r.problems };
  const p = ant.pattern(60, 72), z0 = o.z0 > 0 ? o.z0 : 50, Z = r.Zin;
  const dn = (Z.re + z0) ** 2 + Z.im ** 2, gr = ((Z.re - z0) * (Z.re + z0) + Z.im * Z.im) / dn, gi = (Z.im * (Z.re + z0) - (Z.re - z0) * Z.im) / dn, gm = Math.hypot(gr, gi);
  const gain = (th, ph) => 4 * Math.PI * ant.intensity(th, ph).U / p.P;
  const elevation = [], azimuth = [], top = g.ground === 'perfect' ? 90 : 180;
  for (let d = 0; d <= 360; d += 3) {   // a full turn in the x-z plane: θ from 0 to 180 on the +x side, back on the −x side
    const th = d <= 180 ? d : 360 - d, ph = d <= 180 ? 0 : Math.PI;
    elevation.push([d, th > top ? -Infinity : dB(gain(th * Math.PI / 180 || 1e-6, ph))]);
    azimuth.push([d, dB(gain(Math.PI / 2 - (g.ground === 'perfect' ? 1e-3 : 0), d * Math.PI / 180))]);
  }
  const fwd = gain(Math.PI / 2, 0), back = gain(Math.PI / 2, Math.PI);
  return { ok: true, Zin: Z, z0, gamma: gm, vswr: gm < 1 ? (1 + gm) / (1 - gm) : Infinity, returnLoss: -20 * Math.log10(Math.max(gm, 1e-12)), mismatchLoss: -10 * Math.log10(Math.max(1 - gm * gm, 1e-12)),
    D: p.Dmax, dBi: dB(p.Dmax), balance: p.balance, dirMax: [p.dirMax[0] * 180 / Math.PI, p.dirMax[1] * 180 / Math.PI], cuts: { elevation, azimuth }, frontToBack: dB(fwd / back),
    currents: r.currents.map((c) => ({ mid: c.mid, mag: Math.hypot(c.re, c.im) })), problems: r.problems, segments: ant.segs.length, lam: g.lam, wires: g.wires, ground: g.ground };
}

/** Feed impedance over a band: n points from f·(1 − span) to f·(1 + span). → [{ f, re, im }] and the resonance (X = 0, rising) if it is inside. */
export function sweep(o, span = 0.1, n = 11) {
  const pts = [], lam0 = C0 / o.freq;
  for (let i = 0; i < n; i++) {
    const f = o.freq * (1 - span + 2 * span * i / (n - 1));
    // the antenna keeps its size in metres: lengths in wavelengths scale with f
    const k = f / o.freq, g = shape({ ...o, freq: f, len: o.len * k, refl: (o.refl || 0.5) * k, dir: (o.dir || 0.44) * k, gap: (o.gap || 0.2) * k, spacing: (o.spacing || 0.02) * k });
    const r = new Antenna({ wires: g.wires, freq: f, ground: g.ground }).solve({ feed: g.feed });
    if (r.ok) pts.push({ f, re: r.Zin.re, im: r.Zin.im });
  }
  let res = null;
  for (let i = 1; i < pts.length; i++) if (pts[i - 1].im < 0 && pts[i].im >= 0) { const s = -pts[i - 1].im / (pts[i].im - pts[i - 1].im); res = { f: pts[i - 1].f + s * (pts[i].f - pts[i - 1].f), R: pts[i - 1].re + s * (pts[i].re - pts[i - 1].re) }; break; }
  return { pts, resonance: res, lam0 };
}
