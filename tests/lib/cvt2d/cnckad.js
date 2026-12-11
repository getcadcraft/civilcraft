/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — file-format reader. */
/**
 * cnckad.js — cncKad sheet-metal drawings (.dft written by the cncKad CAD/CAM program: UTF-16 text starting "gKad 15.00" / "cncKad Version ..."). Not a Solid Edge draft
 * (those are binary compound files and share the extension). Read from the five sample files:
 *   [300] and [310]    two entity sets (the part outline; the second set is empty in the samples), each LINES n / POINTS n / CIRCLES n / ARCS n
 *   LINES   per line: "x1 y1 x2 y2 flags..." then "id layer length pen type"          POINTS: "x y ..."
 *   CIRCLES per circle: "cx cy r pen type ..."          ARCS per arc: "cx cy r pen type ...", "xs ys xe ye", "a0 a1" (degrees, counter-clockwise, y up)
 *   /E x0 y0 x1 y1 is the sheet extent; "KFactor" the bend allowance; millimeters.
 * Not read: bend lines and tech data in sections other than [300] / [310], text, dimensions, tool / punch data.
 *   readCnckad(bytes) → { svg, notes, stats, empty }
 */
import { Canvas } from './svg.js';

export function readCnckad(bytes) {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (!(u[0] === 0xff && u[1] === 0xfe)) throw new Error('Not a cncKad drawing (no UTF-16 text)');
  const text = new TextDecoder('utf-16le').decode(u.subarray(2));
  if (!/^\s*gKad\b/.test(text)) throw new Error('Not a cncKad drawing (no "gKad" line); a Solid Edge draft with the .dft extension is a binary file this reader does not open');
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  const cv = new Canvas({ mm: 1 });
  const stats = { lines: 0, circles: 0, arcs: 0, points: 0 };
  const nums = (l) => l.split(/\s+/).map(Number);
  let i = 0, set = 0, kfactor = null;
  const next = () => { while (i < lines.length && lines[i] === '') i++; return i < lines.length ? lines[i++] : null; };
  const layerOf = () => (set === 300 ? 'Outline' : 'Set ' + set);
  while (i < lines.length) {
    const l = next(); if (l === null) break;
    let m;
    if ((m = /^\[(\d+)\]$/.exec(l))) { set = +m[1]; continue; }
    if ((m = /^KFactor\s+([\d.]+)/.exec(l))) { kfactor = +m[1]; continue; }
    if (!(set === 300 || set === 310)) continue;
    if (l === 'LINES') { const n = +next(); for (let k = 0; k < n; k++) { const a = nums(next()), b = next(); void b; if (a.length >= 4 && a.slice(0, 4).every(Number.isFinite)) { cv.poly(layerOf(), [[a[0], a[1]], [a[2], a[3]]], {}); stats.lines++; } } }
    else if (l === 'POINTS') { const n = +next(); for (let k = 0; k < n; k++) { next(); stats.points++; } }
    else if (l === 'CIRCLES') { const n = +next(); for (let k = 0; k < n; k++) { const a = nums(next()); if (a.length >= 3 && a.slice(0, 3).every(Number.isFinite)) { cv.circle(layerOf(), a[0], a[1], a[2], {}); stats.circles++; } } }
    else if (l === 'ARCS') { const n = +next(); for (let k = 0; k < n; k++) { const a = nums(next()), e = nums(next()), g = nums(next()); if (a.length >= 3 && g.length >= 2 && [a[0], a[1], a[2], g[0], g[1]].every(Number.isFinite)) { cv.arc(layerOf(), a[0], a[1], a[2], g[0], g[1], { ccw: true }); stats.arcs++; } void e; } }
  }
  const notes = ['Millimeters. Bend lines, text, dimensions and tool data are not carried over.'];
  if (kfactor !== null) notes.push('K-factor ' + kfactor + ' is in the file; not used.');
  return { svg: cv.toSvg(), notes, stats, empty: cv.empty };
}
