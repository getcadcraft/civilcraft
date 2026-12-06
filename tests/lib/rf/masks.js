/* SPDX-License-Identifier: Apache-2.0 */
/**
 * masks.js — compliance masks for serial and memory bus eyes (0.12 EC.8.2): a mask is a set of polygons in (unit interval, volts) around the sampling instant; the eye
 * (lib/rf/eye.js, traces of two unit intervals with the decision instant in the middle) passes when no trace enters a keep-out polygon (and, for a keep-in polygon, stays inside).
 * The mask can be scaled (the largest scale that still passes is the margin in time and in voltage), typed, read from a text file and written back.
 *
 * File format (ours; one statement per line; '#' starts a comment):
 *   name <text>            bit <bits per second>          swing <volts, peak to peak at the transmitter>
 *   keepout x,y x,y x,y …  one polygon the eye must stay out of (x in unit intervals from the sampling instant, y in volts from the middle of the eye)
 *   keepin  x,y x,y x,y …  one polygon the eye must stay inside
 *   source <text>          where the numbers come from       checked yes|no
 *
 * NAMED MASKS: the six USB 2.0 high-speed templates are READ FROM THE PUBLIC SPECIFICATION (usb.org; section, figures, URL and date in the comment at USB_TEMPLATES) and marked `checked: true`.
 * PCI Express, Serial ATA and DDR3 are NOT public standards: each is a plain hexagonal keep-out shape of the width and height we remember from public summaries, marked
 * `checked: false` (not checked against the standard), and shown with those words in the panel. Replace them with the figures of your own copy of the specification
 * (type the polygon, or open a mask file) before you rely on a result.
 */
export function parseMask(text) {
  const m = { name: '', bit: null, swing: null, source: '', checked: false, polygons: [] }, problems = [];
  String(text).split(/\r?\n/).forEach((raw, i) => {
    const s = raw.replace(/#.*$/, '').trim(); if (!s) return;
    const sp = s.search(/\s/), key = (sp < 0 ? s : s.slice(0, sp)).toLowerCase(), rest = sp < 0 ? '' : s.slice(sp + 1).trim();
    if (key === 'name') m.name = rest; else if (key === 'source') m.source = rest; else if (key === 'checked') m.checked = /^(yes|true|1)$/i.test(rest);
    else if (key === 'bit' || key === 'swing') { const v = Number(rest); if (!(v > 0)) problems.push({ line: i + 1, message: 'bad' }); else m[key] = v; }
    else if (key === 'keepout' || key === 'keepin') {
      const pts = rest.split(/\s+/).map((p) => p.split(',').map(Number)); if (pts.length < 3 || pts.some((p) => p.length !== 2 || p.some((x) => !Number.isFinite(x)))) problems.push({ line: i + 1, message: 'bad' }); else m.polygons.push({ kind: key, pts });
    } else problems.push({ line: i + 1, message: 'unknown' });
  });
  if (!m.polygons.length) problems.push({ line: 0, message: 'empty' });
  return { mask: m, problems };
}
export function writeMask(m) {
  const out = ['# Eye mask: x in unit intervals from the sampling instant, y in volts from the middle of the eye'];
  if (m.name) out.push('name ' + m.name); if (m.bit) out.push('bit ' + m.bit); if (m.swing) out.push('swing ' + m.swing); if (m.source) out.push('source ' + m.source); out.push('checked ' + (m.checked ? 'yes' : 'no'));
  for (const p of m.polygons) out.push(p.kind + ' ' + p.pts.map((q) => q.join(',')).join(' '));
  return out.join('\n') + '\n';
}
/** A hexagon of total width w (UI) and total height h (V): flat top and bottom of width w/2, points at ±w/2 on the axis. */
export const hexagon = (w, h) => [[-w / 2, 0], [-w / 4, h / 2], [w / 4, h / 2], [w / 2, 0], [w / 4, -h / 2], [-w / 4, -h / 2]];
// i18n-ignore: source line stored in the mask data and written into mask files; the hint a person reads is rf.mk.ownhint
const NOTE = 'A hexagon of the width and height recalled from public summaries; not the standard\'s mask and not checked against it. The specification is not public: check it against your own copy.';
/**
 * USB 2.0 high-speed eye templates, READ FROM THE SPECIFICATION (2026-11-25).
 * Source: Universal Serial Bus Specification, Revision 2.0, April 27, 2000 (the file usb_20.pdf inside usb_20_20250603.zip, which usb.org serves as the current download),
 *   https://www.usb.org/document-library/usb-20-specification  (zip: https://www.usb.org/sites/default/files/usb_20_20250603.zip); free, no sign-in. Read on 2026-11-25.
 *   Section 7.1.2.2, "High-speed Signaling Eye Patterns and Rise and Fall Time": Figures 7-13 to 7-18 (Templates 1 to 6), each a hexagon keep-out (Points 1 to 6, time in % of the unit
 *   interval, voltage D+ minus D-) and two level lines (Level 1 above, Level 2 below) that the signal stays between. Templates 1 to 4 are required of hubs and devices, 5 and 6 are
 *   recommended guidelines for designers (the text of 7.1.2.2).
 *   Template 1  transmit, hub at TP2 / device without a captive cable at TP3      Fig 7-13  Level 1 = +525 mV in the UI after a transition (+475 mV in all others); Pt1,2 = 0 V at 7.5, 92.5 % ; Pt3,4 = +300 mV at 37.5, 62.5 % ; Pt5,6 = -300 mV at 37.5, 62.5 %
 *   Template 2  transmit, device with a captive cable at TP2                        Fig 7-14  Level 1 = +525 mV after a transition; Pt1,2 = 0 V at 12.5, 87.5 % ; Pt3,4 = +175 mV at 35, 65 % ; Pt5,6 = -175 mV at 35, 65 %
 *   Template 3  receive, device with a captive cable, signal applied at TP2          Fig 7-15  Level 1 = +575 mV ; Pt1,2 = 0 V at 10, 90 % ; Pt3,4 = +275 mV at 40, 60 % ; Pt5,6 = -275 mV at 40, 60 %
 *   Template 4  receive, device without a captive cable at TP3 / hub at TP2          Fig 7-16  Level 1 = +575 mV ; Pt1,2 = 0 V at 15, 85 % ; Pt3,4 = +150 mV at 35, 65 % ; Pt5,6 = -150 mV at 35, 65 %
 *   Template 5  transmit, hub transceiver at TP1 / device transceiver at TP4         Fig 7-17  Level 1 = +525 mV after a transition; Pt1,2 = 0 V at 5, 95 % ; Pt3,4 = +300 mV at 35, 65 % ; Pt5,6 = -300 mV at 35, 65 %
 *   Template 6  receive, device transceiver at TP4 / hub transceiver at TP1          Fig 7-18  Level 1 = +575 mV ; Pt1,2 = 0 V at 20, 80 % ; Pt3,4 = +150 mV at 40, 60 % ; Pt5,6 = -150 mV at 40, 60 %
 * Level 2 is the mirror (-Level 1). The folded eye here does not tell a bit after a transition from one that is not, so the transmit templates use the 525 mV level for every bit:
 * the 475 mV limit the standard sets for bits that follow no transition is NOT applied (a 475 to 525 mV excursion on such a bit passes here); the panel and the data say so.
 * Time axis: the figure's 0 to 100 % of the unit interval is x = -0.5 to +0.5 here (the sampling instant at 0). Voltage is relative to the middle of the eye.
 */
const USB_URL = 'https://www.usb.org/document-library/usb-20-specification', USB_READ = '2026-11-25';
const usbT = (t, pt) => {
  const x = (pct) => pct / 100 - 0.5, [p1, p3, lvl] = pt, hex = [[x(p1), 0], [x(p3[0]), p3[1]], [x(100 - p3[0]), p3[1]], [x(100 - p1), 0], [x(100 - p3[0]), -p3[1]], [x(p3[0]), -p3[1]]];
  return { kind: 'keepout', hex, lvl, t };
};
// i18n-ignore-start: mask names are the stored identity (written into mask files); the menu a person reads uses rf.mk.mask.<id>
const USB_TEMPLATES = [
  { id: 'usb2-t1', n: 1, fig: '7-13', name: 'USB 2.0 high speed, Template 1 (transmit: hub at TP2, device without captive cable at TP3)', pt: [7.5, [37.5, 0.3], 0.525] },
  { id: 'usb2-t2', n: 2, fig: '7-14', name: 'USB 2.0 high speed, Template 2 (transmit: device with captive cable at TP2)', pt: [12.5, [35, 0.175], 0.525] },
  { id: 'usb2-t3', n: 3, fig: '7-15', name: 'USB 2.0 high speed, Template 3 (receive: device with captive cable, signal at TP2)', pt: [10, [40, 0.275], 0.575] },
  { id: 'usb2-t4', n: 4, fig: '7-16', name: 'USB 2.0 high speed, Template 4 (receive: device without captive cable at TP3, hub at TP2)', pt: [15, [35, 0.15], 0.575] },
  { id: 'usb2-t5', n: 5, fig: '7-17', name: 'USB 2.0 high speed, Template 5 (transmit, guideline: transceiver at TP1 or TP4)', pt: [5, [35, 0.3], 0.525] },
  { id: 'usb2-t6', n: 6, fig: '7-18', name: 'USB 2.0 high speed, Template 6 (receive, guideline: transceiver at TP4 or TP1)', pt: [20, [40, 0.15], 0.575] },
].map((d) => {
  const u = usbT(d.n, d.pt), L = d.pt[2];
  return {
    id: d.id, name: d.name, bit: 480e6, swing: 0.8, checked: true, standard: 'USB 2.0', clause: '7.1.2.2, Figure ' + d.fig, url: USB_URL, read: USB_READ,
    source: `Universal Serial Bus Specification Revision 2.0 (April 27, 2000), section 7.1.2.2, Figure ${d.fig} (Template ${d.n}); ${USB_URL}; read ${USB_READ}. Level lines at +-${L * 1000} mV for every bit (the 475 mV limit for bits that follow no transition is not applied).`,
    polygons: [{ kind: 'keepout', pts: u.hex }, { kind: 'keepout', pts: [[-0.5, L], [0.5, L], [0.5, L + 1], [-0.5, L + 1]] }, { kind: 'keepout', pts: [[-0.5, -L - 1], [0.5, -L - 1], [0.5, -L], [-0.5, -L]] }],
  };
});
const UNCHECKED = [
  { id: 'pcie1', name: 'PCI Express 2.5 GT/s (receiver)', bit: 2.5e9, swing: 0.8, polygons: [{ kind: 'keepout', pts: hexagon(0.4, 0.175) }] },
  { id: 'sata3g', name: 'Serial ATA 3 Gb/s (receiver)', bit: 3e9, swing: 0.6, polygons: [{ kind: 'keepout', pts: hexagon(0.5, 0.275) }] },
  { id: 'ddr3', name: 'DDR3-1600 data (receiver, rectangle)', bit: 1.6e9, swing: 0.8, polygons: [{ kind: 'keepout', pts: [[-0.2, -0.175], [0.2, -0.175], [0.2, 0.175], [-0.2, 0.175]] }] },
].map((m) => ({ ...m, source: NOTE, checked: false }));
// i18n-ignore-end
/** The USB 2.0 masks are read from the public specification; PCIe, SATA and DDR are not public and stay marked "not checked against the standard". */
export const NAMED = [...USB_TEMPLATES, ...UNCHECKED];

const inPoly = (pts, x, y) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const a = pts[i], b = pts[j]; if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
function segHitsEdge(p, q, a, b) { const rx = q[0] - p[0], ry = q[1] - p[1], sx = b[0] - a[0], sy = b[1] - a[1], den = rx * sy - ry * sx; if (Math.abs(den) < 1e-18) return false; const t = ((a[0] - p[0]) * sy - (a[1] - p[1]) * sx) / den, u = ((a[0] - p[0]) * ry - (a[1] - p[1]) * rx) / den; return t >= 0 && t <= 1 && u >= 0 && u <= 1; }
const scaled = (pts, kx, ky) => pts.map(([x, y]) => [x * kx, y * ky]);
/** Does one trace (array of y at 2 UI, sample j at x = (j − spu)/spu) violate the polygon? */
function traceHits(trace, spu, poly, kx, ky) {
  const pts = scaled(poly.pts, kx, ky);
  for (let j = 0; j < trace.length; j++) {
    const p = [(j - spu) / spu, trace[j]]; const inside = inPoly(pts, p[0], p[1]);
    if (poly.kind === 'keepin' ? !inside : inside) return true;
    if (poly.kind === 'keepout' && j + 1 < trace.length) { const q = [(j + 1 - spu) / spu, trace[j + 1]]; for (let k = 0; k < pts.length; k++) if (segHitsEdge(p, q, pts[k], pts[(k + 1) % pts.length])) return true; }
  }
  return false;
}
/** passes(eye, mask, kx, ky) → { hits (number of traces that violate any polygon), pass }. eye = { traces, spu } from rf/eye.js. */
export function test(eye, mask, kx = 1, ky = 1) {
  let hits = 0; for (const tr of eye.traces) { let bad = false; for (const poly of mask.polygons) if (traceHits(tr, eye.spu, poly, kx, ky)) { bad = true; break; } if (bad) hits++; }
  return { hits, traces: eye.traces.length, pass: hits === 0 };
}
/**
 * The margin: the largest scale of the keep-out polygons (in time with the height kept, and in voltage with the width kept) that still passes, found by bisection on [0, kmax].
 * A margin above 1 means room to spare; 1 is just passing; below 1 the eye fails the mask at its own size (the value is then how much smaller the mask would have to be).
 */
export function margins(eye, mask, kmax = 4) {
  const find = (fn) => { let lo = 0, hi = kmax; if (fn(hi)) return hi; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (fn(m)) lo = m; else hi = m; } return lo; };
  return { time: find((k) => test(eye, mask, k, 1).pass), voltage: find((k) => test(eye, mask, 1, k).pass), both: find((k) => test(eye, mask, k, k).pass) };
}
