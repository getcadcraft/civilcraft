/* SPDX-License-Identifier: Apache-2.0 */
/**
 * cdf.js — the IEEE Common Data Format for solved load flow cases, read into the cc-network system shape (0.12 EC.11; DOM-free).
 * Format: "Common Format For Exchange of Solved Load Flow Data", IEEE Trans. PAS-92 no. 6, 1973, pp. 1916-1925, as used by the University of
 * Washington Power Systems Test Case Archive (https://labs.ece.uw.edu/pstca/). A file carries the network AND its solved voltages, so a case
 * read here is its own reference: `published` is what the file says the answer is.
 *
 *   readCdf(text) → { ok, title, baseMVA, sys: { baseMVA, buses, branches } (the shape power.js loadFlow takes, per unit),
 *                     published: { busId: { V, theta (deg), Pg, Qg (MW, MVAr) } }, names: { busId: name }, kV: { busId: kV }, error? }
 *   Bus type column: 0 and 1 = load bus, 2 = voltage-controlled, 3 = swing. The off-nominal ratio of a branch sits on its first (tap) bus,
 *   which is the "from" side of power.js. Q limits of 0 / 0 mean "none given".
 *   IEEE14 is the 14-bus test case exactly as the archive publishes it (ieee14cdf.txt, dated 08/19/93; read 2026-11-24).
 */
import { msg } from './numeric.js';
const num = (s) => { const v = Number(s); return Number.isFinite(v) ? v : 0; };

export function readCdf(text) {
  if (typeof text !== 'string' || text.length > 20e6) return { ok: false, error: 'empty' };
  const lines = text.split(/\r\n|\n|\r/);
  const at = (re) => lines.findIndex((l) => re.test(l));
  const b0 = at(/^BUS DATA FOLLOWS/i), l0 = at(/^BRANCH DATA FOLLOWS/i);
  if (b0 < 0 || l0 < 0) return { ok: false, error: 'sections' };
  const title = lines.slice(0, b0).join(' ').trim(), tm = /\s(\d+(?:\.\d+)?)\s+\d{4}\s+[SW]\b/.exec(lines[0] || '');
  const baseMVA = tm ? Number(tm[1]) : 100;
  const buses = [], branches = [], published = {}, names = {}, kV = {};
  for (let i = b0 + 1; i < lines.length; i++) {
    const l = lines[i]; if (/^\s*-999/.test(l)) break; if (!l.trim()) continue;
    const id = String(parseInt(l.slice(0, 5), 10)), name = l.slice(5, 17).trim(), f = l.slice(17).trim().split(/\s+/).map(num);
    if (id === 'NaN' || f.length < 15) return { ok: false, error: msg('ccnet.cdf.busline', { n: i + 1 }) };
    const [, , type, V, ang, Pd, Qd, Pg, Qg, baseKV, Vdes, Qmax, Qmin, G, B] = f;
    const kind = type === 3 ? 'slack' : type === 2 ? 'pv' : 'pq', bus = { id, type: kind, Pd: Pd / baseMVA, Qd: Qd / baseMVA, Pg: Pg / baseMVA, Qg: kind === 'pq' ? Qg / baseMVA : 0, Gs: G, Bs: B };
    if (kind !== 'pq') { bus.V = Vdes > 0 ? Vdes : V; if (Qmax !== 0 || Qmin !== 0) { bus.Qmax = Qmax / baseMVA; bus.Qmin = Qmin / baseMVA; } }
    if (kind === 'slack') bus.theta = ang;
    buses.push(bus); published[id] = { V, theta: ang, Pg, Qg }; names[id] = name; kV[id] = baseKV;
  }
  const seen = new Map();
  for (let i = l0 + 1; i < lines.length; i++) {
    const l = lines[i]; if (/^\s*-999/.test(l)) break; if (!l.trim()) continue;
    const f = l.trim().split(/\s+/).map(num); if (f.length < 9) return { ok: false, error: msg('ccnet.cdf.branchline', { n: i + 1 }) };
    const from = String(f[0]), to = String(f[1]), key = from + '-' + to, k = (seen.get(key) || 0) + 1; seen.set(key, k);
    const br = { id: key + (k > 1 ? '#' + k : ''), from, to, r: f[6], x: f[7], b: f[8] };
    if (f[9] > 0) br.rating = f[9];
    if (f[14] > 0 && f[14] !== 1) br.tap = f[14];
    if (f[15]) br.shift = f[15];
    branches.push(br);
  }
  if (!buses.length || !branches.length) return { ok: false, error: 'empty' };
  return { ok: true, title, baseMVA, sys: { baseMVA, buses, branches }, published, names, kV };
}

/** The IEEE 14-bus test case as published by the UW archive (the file's own bytes, line for line). */
export const IEEE14_CDF = ` 08/19/93 UW ARCHIVE           100.0  1962 W IEEE 14 Bus Test Case
BUS DATA FOLLOWS                            14 ITEMS
   1 Bus 1     HV  1  1  3 1.060    0.0      0.0      0.0    232.4   -16.9     0.0  1.060     0.0     0.0   0.0    0.0        0
   2 Bus 2     HV  1  1  2 1.045  -4.98     21.7     12.7     40.0    42.4     0.0  1.045    50.0   -40.0   0.0    0.0        0
   3 Bus 3     HV  1  1  2 1.010 -12.72     94.2     19.0      0.0    23.4     0.0  1.010    40.0     0.0   0.0    0.0        0
   4 Bus 4     HV  1  1  0 1.019 -10.33     47.8     -3.9      0.0     0.0     0.0  0.0       0.0     0.0   0.0    0.0        0
   5 Bus 5     HV  1  1  0 1.020  -8.78      7.6      1.6      0.0     0.0     0.0  0.0       0.0     0.0   0.0    0.0        0
   6 Bus 6     LV  1  1  2 1.070 -14.22     11.2      7.5      0.0    12.2     0.0  1.070    24.0    -6.0   0.0    0.0        0
   7 Bus 7     ZV  1  1  0 1.062 -13.37      0.0      0.0      0.0     0.0     0.0  0.0       0.0     0.0   0.0    0.0        0
   8 Bus 8     TV  1  1  2 1.090 -13.36      0.0      0.0      0.0    17.4     0.0  1.090    24.0    -6.0   0.0    0.0        0
   9 Bus 9     LV  1  1  0 1.056 -14.94     29.5     16.6      0.0     0.0     0.0  0.0       0.0     0.0   0.0    0.19       0
  10 Bus 10    LV  1  1  0 1.051 -15.10      9.0      5.8      0.0     0.0     0.0  0.0       0.0     0.0   0.0    0.0        0
  11 Bus 11    LV  1  1  0 1.057 -14.79      3.5      1.8      0.0     0.0     0.0  0.0       0.0     0.0   0.0    0.0        0
  12 Bus 12    LV  1  1  0 1.055 -15.07      6.1      1.6      0.0     0.0     0.0  0.0       0.0     0.0   0.0    0.0        0
  13 Bus 13    LV  1  1  0 1.050 -15.16     13.5      5.8      0.0     0.0     0.0  0.0       0.0     0.0   0.0    0.0        0
  14 Bus 14    LV  1  1  0 1.036 -16.04     14.9      5.0      0.0     0.0     0.0  0.0       0.0     0.0   0.0    0.0        0
-999 
BRANCH DATA FOLLOWS                         20 ITEMS
   1    2  1  1 1 0  0.01938   0.05917     0.0528     0     0     0    0 0  0.0       0.0 0.0    0.0     0.0    0.0   0.0
   1    5  1  1 1 0  0.05403   0.22304     0.0492     0     0     0    0 0  0.0       0.0 0.0    0.0     0.0    0.0   0.0
   2    3  1  1 1 0  0.04699   0.19797     0.0438     0     0     0    0 0  0.0       0.0 0.0    0.0     0.0    0.0   0.0
   2    4  1  1 1 0  0.05811   0.17632     0.0340     0     0     0    0 0  0.0       0.0 0.0    0.0     0.0    0.0   0.0
   2    5  1  1 1 0  0.05695   0.17388     0.0346     0     0     0    0 0  0.0       0.0 0.0    0.0     0.0    0.0   0.0
   3    4  1  1 1 0  0.06701   0.17103     0.0128     0     0     0    0 0  0.0       0.0 0.0    0.0     0.0    0.0   0.0
   4    5  1  1 1 0  0.01335   0.04211     0.0        0     0     0    0 0  0.0       0.0 0.0    0.0     0.0    0.0   0.0
   4    7  1  1 1 0  0.0       0.20912     0.0        0     0     0    0 0  0.978     0.0 0.0    0.0     0.0    0.0   0.0
   4    9  1  1 1 0  0.0       0.55618     0.0        0     0     0    0 0  0.969     0.0 0.0    0.0     0.0    0.0   0.0
   5    6  1  1 1 0  0.0       0.25202     0.0        0     0     0    0 0  0.932     0.0 0.0    0.0     0.0    0.0   0.0
   6   11  1  1 1 0  0.09498   0.19890     0.0        0     0     0    0 0  0.0       0.0 0.0    0.0     0.0    0.0   0.0
   6   12  1  1 1 0  0.12291   0.25581     0.0        0     0     0    0 0  0.0       0.0 0.0    0.0     0.0    0.0   0.0
   6   13  1  1 1 0  0.06615   0.13027     0.0        0     0     0    0 0  0.0       0.0 0.0    0.0     0.0    0.0   0.0
   7    8  1  1 1 0  0.0       0.17615     0.0        0     0     0    0 0  0.0       0.0 0.0    0.0     0.0    0.0   0.0
   7    9  1  1 1 0  0.0       0.11001     0.0        0     0     0    0 0  0.0       0.0 0.0    0.0     0.0    0.0   0.0
   9   10  1  1 1 0  0.03181   0.08450     0.0        0     0     0    0 0  0.0       0.0 0.0    0.0     0.0    0.0   0.0
   9   14  1  1 1 0  0.12711   0.27038     0.0        0     0     0    0 0  0.0       0.0 0.0    0.0     0.0    0.0   0.0
  10   11  1  1 1 0  0.08205   0.19207     0.0        0     0     0    0 0  0.0       0.0 0.0    0.0     0.0    0.0   0.0
  12   13  1  1 1 0  0.22092   0.19988     0.0        0     0     0    0 0  0.0       0.0 0.0    0.0     0.0    0.0   0.0
  13   14  1  1 1 0  0.17093   0.34802     0.0        0     0     0    0 0  0.0       0.0 0.0    0.0     0.0    0.0   0.0
-999
LOSS ZONES FOLLOWS                     1 ITEMS
  1 IEEE 14 BUS
-99
INTERCHANGE DATA FOLLOWS                 1 ITEMS
 1    2 Bus 2     HV    0.0  999.99  IEEE14  IEEE 14 Bus Test Case
-9
TIE LINES FOLLOWS                     0 ITEMS
-999
END OF DATA`;
export const ieee14 = () => readCdf(IEEE14_CDF);
