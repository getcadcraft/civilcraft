/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — parse-failure diagnostics of a file-format reader: technical English that names the format's own fields and limits (0.14 fixup 2026-12-12, flagged for the owner) */
/**
 * read-off.js — Object File Format .off (Geomview / Princeton Shape Benchmark; CVT.3). Text, line by line: "OFF" (optionally with
 * the prefixes ST texture, C colour, N normal, 4 four-dimensional, n of dimension n), the counts "nVertices nFaces nEdges" (on the
 * keyword's line or the next), the vertices, then each face as "n i1 … in [r g b [a]]" (colours 0–255 integers or 0–1 floats).
 * Comments start with #.   readOff(bytes) → scene  (Z up, units unknown)
 */
import { newScene, note, asText, u8, MeshBuilder, sane, bad, LIMITS } from './core.js';

export function sniffOff(b) { const s = new TextDecoder().decode(b.subarray(0, 8)); return /^(ST)?(C)?(N)?(4)?(n)?OFF\b/.test(s); }

export function readOff(input) {
  const b = u8(input); const S = newScene('OFF', 'z', null);
  const lines = asText(b).split(/\r\n|\n|\r/).map((l) => l.replace(/#.*/, '').trim()).filter(Boolean);
  const head = /^(ST)?(C)?(N)?(4)?(n)?OFF\b\s*(.*)$/.exec(lines[0] || ''); if (!head) throw bad('OFF', 'it does not start with OFF');
  const hasC = !!head[2], hasN = !!head[3], hasST = !!head[1];
  let at = 1; let rest = head[6].trim(); let dim = head[4] ? 4 : 3;
  if (head[5]) { if (!rest) rest = lines[at++] || ''; const t = rest.split(/\s+/); dim = parseInt(t.shift(), 10); rest = t.join(' '); }
  if (!rest) rest = lines[at++] || '';
  const [nv, nf] = rest.split(/\s+/).map((x) => parseInt(x, 10));
  if (!(nv >= 0 && nf >= 0) || nv > LIMITS.vertices || nf > LIMITS.faces) throw bad('OFF', 'the counts are not usable');
  if (lines.length < at + nv + nf) throw bad('OFF', 'the vertex or face list is cut short');
  const mb = new MeshBuilder('OFF'); const col = hasC ? [] : null;
  for (let i = 0; i < nv; i++) {
    const t = lines[at++].split(/\s+/).map(Number); if (t.length < Math.min(3, dim)) throw bad('OFF', 'a vertex has too few numbers');
    mb.P.push(t[0], t[1], dim >= 3 ? t[2] : 0);
    if (hasC) { const o = dim + (hasN ? 3 : 0); const k = Math.max(t[o], t[o + 1], t[o + 2]) > 1 ? 255 : 1; col.push(t[o] / k, t[o + 1] / k, t[o + 2] / k, Number.isFinite(t[o + 3]) ? t[o + 3] / k : 1); }
  }
  void hasST; if (col) mb.col = col;
  let fcolors = 0; const fcol = [];
  for (let i = 0; i < nf; i++) {
    const t = lines[at++].split(/\s+/).map(Number); const n = t[0]; if (!(n >= 0 && n < 100000) || t.length < 1 + n) throw bad('OFF', 'a face line is cut short');
    const rest2 = t.slice(1 + n); let c = null;
    if (rest2.length >= 3 && rest2.every(Number.isFinite)) { const k = Math.max(rest2[0], rest2[1], rest2[2]) > 1 ? 255 : 1; c = [rest2[0] / k, rest2[1] / k, rest2[2] / k, rest2.length > 3 ? rest2[3] / k : 1]; fcolors++; }
    mb.f(t.slice(1, 1 + n), null); fcol.push(c || [0.8, 0.8, 0.8, 1]);
  }
  if (fcolors) { mb.fcol = fcol.flat(); }
  if (mb.counts.length !== fcol.length) { mb.fcol = null; }   // short faces were dropped by MeshBuilder: colours would not line up
  const mesh = sane(mb.done(), S); if (!mesh) throw bad('OFF', 'no faces');
  S.meshes.push(mesh); if (dim > 3) note(S, 'extra dimensions beyond x y z were dropped'); return S;
}
