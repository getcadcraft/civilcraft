/* SPDX-License-Identifier: Apache-2.0 */
// node lib/carve/test/test.mjs — the carving engine (0.9 SU.886, session `carve-09`). Toolpaths are cut into a simulated block (lib/sim.js) and the result
// is compared with the ideal: V-carve depth = distance to the edge / tan(half angle), a relief = the picture, never cut below it.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const C = await import(path.join(HERE, '../lib/index.js'));
const { inlay, vcarve, relief, engrave, gcode, parseGcode, cleanPost, POSTS, checkProgram, makeSim, cutPaths, simulate, makeField, nearest, at, medialAxis, contours, simplify, flattenBulges, polish, cleanJob, heightField } = C;

let good = 0, bad = 0;
const ok = (c, m, extra = '') => { if (c) { good++; console.log('  ok   ' + m); } else { bad++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const throws = (fn, key) => { try { fn(); return false; } catch (e) { return e.key === key; } };
const circ = (R, N = 360, cx = 0, cy = 0) => Array.from({ length: N }, (_, k) => [cx + R * Math.cos((k * 2 * Math.PI) / N), cy + R * Math.sin((k * 2 * Math.PI) / N)]);
const star = Array.from({ length: 10 }, (_, k) => { const r = k % 2 ? 5 : 12, a = (k * Math.PI) / 5; return [r * Math.cos(a), r * Math.sin(a)]; });
const SHAPES = { rect: [[[0, 0], [20, 0], [20, 10], [0, 10]]], ring: [circ(10), circ(6)], L: [[[0, 0], [30, 0], [30, 6], [6, 6], [6, 30], [0, 30]]], star: [star], disc: [circ(10)] };

console.log('== MW.109 bit change: park, pause, touch plate');
{
  const fs = await import('node:fs');
  const r = vcarve(SHAPES.rect, { angle: 60, maxDepth: 3, res: 0.1, clear: { mode: 'endmill', dia: 3 } });
  const J = { feed: 800, plunge: 250, rpm: 16000, name: 'Sign' };
  const baseFile = path.join(HERE, 'mw109-baseline.json');
  if (fs.existsSync(baseFile)) {
    const base = JSON.parse(fs.readFileSync(baseFile, 'utf8'));
    const same = ['grbl', 'linuxcnc', 'mach3', 'fanuc'].every((id) => ['mm', 'in'].every((unit) => ['none', 'off', 'zero'].every((how) => {
      const bc = how === 'none' ? undefined : how === 'off' ? { park: false, pause: false, probe: false, plate: 19.05 } : { park: true, probe: true, pause: true, plate: 0, skipFirst: true, ops: 1 };
      const want = base[id + '-' + unit];
      return gcode(r.ops, { ...J, unit, bitChange: how === 'zero' ? { probe: true, plate: 0 } : bc }, POSTS[id]).text === want;
    })));
    ok(same, 'ticks off (or absent, or a probe with no plate): the program is byte for byte the one made before the change, all four dialects, mm and in');
  } else console.log('  skip baseline file not here (only the canonical lib/carve/test has it)');
  const lines = (t) => t.split('\n');
  const idxOf = (L, re, from = 0) => { for (let i = from; i < L.length; i++) if (re.test(L[i])) return i; return -1; };
  const g1 = gcode(r.ops, { ...J, bitChange: { park: true, parkX: 0, parkY: 0, pause: true } }, POSTS.grbl);
  const L1 = lines(g1.text), op2 = idxOf(L1, /Operation .*:/, idxOf(L1, /Operation .*:/) + 1), on1 = idxOf(L1, /^M3 S/), on2 = idxOf(L1, /^M3 S/, on1 + 1);
  ok(g1.stats.changes === 1 && g1.stats.tools === 2, 'stats.changes: one block for two bits (not before the first)');
  ok(on1 > 0 && L1.slice(0, on1 + 1).join('\n') === lines(gcode(r.ops, J, POSTS.grbl).text).slice(0, on1 + 1).join('\n'), 'nothing of the block before the first operation');
  const blk = L1.slice(op2, on2);
  const iOff = idxOf(blk, /^M5$/), iZ = idxOf(blk, /^G0 Z10$/, iOff), iPark = idxOf(blk, /^(G0 )?X0 Y0$/, iZ), iPause = idxOf(blk, /^M0 \(Change to /, iPark);
  ok(iOff >= 0 && iZ > iOff && iPark > iZ && iPause > iPark && /Change to v 60/.test(blk[iPause]), 'order: spindle off, Z to safe, park X0 Y0, a pause naming the bit, then the spindle on', blk.join(' | '));
  ok(blk.filter((l) => /^M0\b/.test(l)).length === 1, 'GRBL: its own M0 is the pause (not doubled)');
  ok(checkProgram(g1.text).ok, 'the program with a park and pause checks clean', JSON.stringify(checkProgram(g1.text).issues));
  const g1b = gcode(r.ops, { ...J, bitChange: { park: true, parkX: 5, parkY: 7, pause: true, skipFirst: false } }, POSTS.grbl);
  ok(g1b.stats.changes === 2 && /^(G0 )?X5 Y7$/m.test(g1b.text) && idxOf(lines(g1b.text), /^(G0 )?X5 Y7$/) < idxOf(lines(g1b.text), /^M3 S/), 'skipFirst off: the block is also written before the first operation');
  // park through goto: the stats and the next move stay right (every word of the move after the block is written)
  ok(lines(g1.text).slice(on2, on2 + 3).some((l) => /^G0 .*Z/.test(l) || /^G0 X/.test(l)) && g1.stats.rapid > gcode(r.ops, J, POSTS.grbl).stats.rapid, 'park counts in the rapid length and the move after the block writes all its words');
  // touch plate
  const g2 = gcode(r.ops, { ...J, bitChange: { park: true, pause: true, probe: true, plate: 19.05 } }, POSTS.grbl);
  const L2 = lines(g2.text), b2 = L2.slice(idxOf(L2, /Operation .*:/, idxOf(L2, /Operation .*:/) + 1), idxOf(L2, /^M3 S/, idxOf(L2, /^M3 S/) + 1) + 1);
  const p1 = idxOf(b2, /^M0 \(Change to/), pr = idxOf(b2, /^G38\.2 Z-25 F100$/, p1), zr = idxOf(b2, /^G10 L20 P0 Z19\.05$/, pr), p2 = idxOf(b2, /^M0 \(Take the touch plate away/, zr);
  ok(p1 >= 0 && b2[pr - 1] === 'G91' && b2[pr + 1] === 'G90' && zr === pr + 2 && p2 > zr && /^G0 Z29\.05$/.test(b2[p2 - 1]) && /^M3 S/.test(b2[b2.length - 1]), 'GRBL touch plate: pause, G91 probe down 25 at F100 G90, Z-zero 19.05, lift above the plate, second pause, spindle on', b2.join(' | '));
  ok(b2.indexOf('G0 Z29.05') > 0 && b2.indexOf('G0 Z29.05') < pr, 'the lift before the probe is the safe Z plus the plate, so the plate fits under the bit');
  const c2 = checkProgram(g2.text);
  ok(c2.ok && !c2.issues.some((i) => i.key === 'nospindle' || i.key === 'rapidcut'), 'the program with probe lines checks clean (no plunge with no spindle, no rapid below the top)', JSON.stringify(c2.issues));
  const pm = parseGcode(g2.text), grp = lines(g2.text);
  ok(!pm.some((m) => /G38|G10/.test(m.raw)) && pm.every((m) => m.z === null || m.z > -3.01), 'parseGcode does not read G38.2 / G10 as a cutting move');
  ok(idxOf(grp, /^G90$/, idxOf(grp, /^G91$/)) === idxOf(grp, /^G91$/) + 2, 'G90 is back right after the probe line');
  // LinuxCNC / Mach3 / Fanuc
  const gl = gcode(r.ops, { ...J, bitChange: { pause: true, probe: true, plate: 19.05, probeDist: 40, probeFeed: 60 } }, POSTS.linuxcnc).text;
  ok(/^T2 M6$/m.test(gl) && /^G43 H2$/m.test(gl) && /^G38\.2 Z-40 F60$/m.test(gl) && /^G10 L20 P0 Z19\.05$/m.test(gl) && (gl.match(/^M0 /gm) || []).length === 1, 'LinuxCNC: T2 M6 still there, its probe lines; no extra pause (M6 is one), only the one after the plate');
  const gm = gcode(r.ops, { ...J, bitChange: { probe: true, plate: 19.05 } }, POSTS.mach3).text, gm0 = gcode(r.ops, J, POSTS.mach3).text;
  ok(/^T2 M6$/m.test(gm) && /^G31 Z-25 F100$/m.test(gm) && /^G92 Z19\.05$/m.test(gm) && /^G92\.1$/m.test(gm) && !/G92/.test(gm0), 'Mach3: G31 and G92 lines, T2 M6, G92.1 at the end, and none of it with the ticks off');
  ok(lines(gm.trim()).slice(-2)[0] === 'G92.1' && checkProgram(gm).ok, 'Mach3: G92.1 comes just before the program end; the check is clean', JSON.stringify(checkProgram(gm).issues));
  ok(POSTS.fanuc.probe.length === 0 && gcode(r.ops, { ...J, bitChange: { probe: true, plate: 19.05 } }, POSTS.fanuc).text === gcode(r.ops, J, POSTS.fanuc).text, 'Fanuc style: no lines of ours, the probe tick writes nothing');
  const gf = gcode(r.ops, { ...J, bitChange: { probe: true, plate: 19.05 } }, { ...POSTS.fanuc, probe: ['G31 Z-{dist} F{pfeed}', 'G10 L20 P0 Z{plate}'] }).text;
  ok(/^N\d+ G31 Z-25 F100$/m.test(gf) && /^N\d+ G10 L20 P0 Z19\.05$/m.test(gf), 'Fanuc style with the person\'s own lines: written, numbered');
  // inches
  const gi = gcode(r.ops, { ...J, unit: 'in', bitChange: { park: true, parkX: 25.4, parkY: 0, pause: true, probe: true, plate: 19.05, probeFeed: 101.6, probeDist: 25.4 } }, POSTS.grbl).text;
  ok(/^G38\.2 Z-1 F4$/m.test(gi) && /^G10 L20 P0 Z0\.75$/m.test(gi) && /^X1 Y0$/m.test(gi) && /^G0 Z1\.144$/m.test(gi), 'inches: plate 0.75, distance 1, feed 4 in/min, park X1, lift 1.144 (safe 0.394 + plate)', gi.split('\n').filter((l) => /G38|G10|X1|Z1/.test(l)).join(' | '));
  // tidy
  const cp = cleanPost({ id: 'grbl', probe: ['G91\u0000', 'A'.repeat(500), ...Array(60).fill('x')] });
  ok(cp.probe.length === 40 && cp.probe[0] === 'G91 ' && cp.probe[1].length === 200 && cleanPost({ id: 'grbl' }).probe.length === 4 && cleanPost({ id: 'fanuc' }).probe.length === 0, 'cleanPost: the probe lines are 40 lines of 200 characters, control characters out, built-in when absent');
  const bcz = C.cleanBitChange({ probe: true, plate: -2, probeDist: 900, probeFeed: 'x', parkX: 'a' });
  ok(bcz.probe === false && bcz.on === false && C.cleanBitChange({ probe: true, plate: 5, probeDist: 900 }).probeDist === 25 && bcz.probeFeed === 100 && bcz.skipFirst === true, 'cleanBitChange: no plate = no probe; distance past 100 mm, bad numbers fall back to the defaults');
  ok(cleanJob({ bitChange: { park: true } }).bitChange.park === true && !('bitChange' in cleanJob({})), 'cleanJob keeps a cleaned bitChange and adds none when absent');
  // the checker
  const noPlate = 'G21\nG90\nM3 S1000\nG0 Z5\nG91\nG38.2 Z-25 F100\nG90\nG0 Z5\nG1 Z-1 F100\nG0 Z5\nM2\n';
  ok(checkProgram(noPlate).issues.some((i) => i.key === 'probe-no-plate' && i.line === 6), 'check: a probe with no Z-zero line after it is flagged (probe-no-plate)');
  ok(!checkProgram(noPlate.replace('G90\nG0 Z5\nG1', 'G90\nG10 L20 P0 Z19\nG0 Z5\nG1')).issues.some((i) => i.key === 'probe-no-plate'), 'and a G10 L20 with a Z after it clears it');
  const hot = 'G21\nG90\nM3 S1000\nG0 Z5\nM0 (change)\nG1 Z-1 F100\nM5\nM2\n';
  ok(checkProgram(hot).issues.some((i) => i.key === 'change-spindle-on' && i.line === 5) && !checkProgram(hot.replace('M3 S1000\nG0 Z5\nM0', 'M3 S1000\nG0 Z5\nM5\nM0')).issues.some((i) => i.key === 'change-spindle-on'), 'check: a pause reached with the spindle on is flagged (change-spindle-on), not after M5');
  ok(!checkProgram('G21\nG90\nG1 Z-1 F10\nM3\nM03\nM2\n').issues.some((i) => i.key === 'change-spindle-on'), 'M03 is a spindle start, not a pause');
  // tiles and inlay: each program gets the same treatment
  const big = vcarve([[[0, 0], [60, 0], [60, 30], [0, 30]]], { angle: 60, maxDepth: 3, res: 0.2, clear: { mode: 'endmill', dia: 3 } });
  const tp = C.tilePlan(big.ops, { bedW: 35, bedH: 35, margin: 0, overlap: 0 });
  const tprog = tp.tiles.filter((t2) => !t2.empty).map((t2) => gcode(t2.ops, { ...J, bitChange: { park: true, pause: true } }, POSTS.grbl));
  ok(tprog.length >= 2 && tprog.every((g) => g.stats.changes === (g.stats.tools > 1 ? g.stats.tools - 1 : 0) && checkProgram(g.text).issues.every((i) => i.key !== 'change-spindle-on')), 'tiles: each tile program gets its own block between its own bits (' + tprog.map((g) => g.stats.changes).join(',') + ')');
  const inl = inlay(SHAPES.disc, { angle: 60, pocketDepth: 3, startDepth: 2.5, glueGap: 0.5, margin: 12, res: 0.2, clear: { mode: 'endmill', dia: 6, stepover: 0.7 } });
  const ip = gcode(inl.pocket.ops, { ...J, bitChange: { park: true, pause: true, probe: true, plate: 19.05 } }, POSTS.grbl), iq = gcode(inl.plug.ops, { ...J, bitChange: { park: true, pause: true, probe: true, plate: 19.05 } }, POSTS.grbl);
  ok(ip.stats.changes === ip.stats.tools - 1 && iq.stats.changes === iq.stats.tools - 1 && ip.stats.changes + iq.stats.changes >= 1 && checkProgram(ip.text).issues.every((i) => !/probe|change/.test(i.key)) && checkProgram(iq.text).issues.every((i) => !/probe|change/.test(i.key)), 'inlay: the pocket and the plug program each get the treatment (' + ip.stats.changes + ' + ' + iq.stats.changes + ')');
}
if (process.env.CARVE_ONLY === 'bitchange') { console.log('== MW.426 texture: patterns of tool marks inside an outline');
{
  const { texture, PATTERNS } = C;
  const rect = [[0, 0], [200, 0], [200, 100], [0, 100]], isl = circ(20, 120, 100, 50);
  const loops = [rect, isl];
  const ball = { type: 'ball', dia: 6 };
  const dist = (x, y) => { let b = Infinity; for (const l of loops) for (let i = 0; i < l.length; i++) { const a = l[i], c = l[(i + 1) % l.length], dx = c[0] - a[0], dy = c[1] - a[1], L2 = dx * dx + dy * dy; let t = ((x - a[0]) * dx + (y - a[1]) * dy) / L2; t = Math.max(0, Math.min(1, t)); b = Math.min(b, Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy)); } return b; };
  const base = { depth: 1, spacing: 8, angle: 30, irregularity: 60, seed: 7, tool: ball };
  for (const pattern of PATTERNS) {
    const r = texture(loops, { ...base, pattern }), P = r.ops[0].paths;
    let inO = true, deep = 0, inIsland = 0, tooClose = 0;
    for (const p of P) for (const q of p) { if (q[0] < 3 || q[0] > 197 || q[1] < 3 || q[1] > 97) inO = false; if (Math.hypot(q[0] - 100, q[1] - 50) < 20 + 3 - 1e-3) inIsland++; if (dist(q[0], q[1]) < 3 - 1e-3) tooClose++; deep = Math.max(deep, -q[2]); }
    ok(P.length > 5 && inO && !inIsland && !tooClose, pattern + ': points inside the outline less the bit radius, none in the island (paths ' + P.length + ')', inIsland + ' ' + tooClose);
    ok(Math.abs(deep - 1) < 1e-9 && P.every((p) => p.every((q) => q[2] <= 0 && q[2] >= -1 - 1e-9)), pattern + ': deepest exactly the depth, never over');
    const again = texture(loops, { ...base, pattern }), other = texture(loops, { ...base, pattern, seed: 8 });
    ok(JSON.stringify(again.ops[0].paths) === JSON.stringify(r.ops[0].paths), pattern + ': same seed, same paths');
    if (pattern !== 'crosshatch') ok(JSON.stringify(other.ops[0].paths) !== JSON.stringify(r.ops[0].paths), pattern + ': another seed, other paths');
    const wide = texture(loops, { ...base, pattern, spacing: 16 });
    ok(wide.stats.paths < r.stats.paths, pattern + ': a wider spacing makes fewer paths (' + r.stats.paths + ' → ' + wide.stats.paths + ')');
  }
  const sc = texture(loops, { ...base, pattern: 'scallops', irregularity: 0 });
  const S = simulate(sc.ops, { x0: -2, y0: -2, x1: 202, y1: 102, res: 1 });
  let cutIsl = 0, cutRect = 0; for (let j = 0; j < S.h; j++) for (let i = 0; i < S.w; i++) { const x = S.x0 + i * S.res, y = S.y0 + j * S.res; if (S.z[j * S.w + i] < -1e-6) { if (Math.hypot(x - 100, y - 50) < 20) cutIsl++; if (x < -0.01 || x > 200.01 || y < -0.01 || y > 100.01) cutRect++; } }
  ok(cutRect === 0 && cutIsl === 0, 'scallops cut into the block: nothing in the island, nothing outside the outline', cutRect + ' ' + cutIsl);
  ok(sc.ops[0].paths.some((p) => p.length > 3 && p[0][2] === 0 || p[0][2] > -0.2), 'a scoop goes down, along and up (it starts shallow)');
  const v = texture([rect], { ...base, pattern: 'crosshatch', tool: { type: 'v', angle: 90 } });
  ok(v.stats.margin > 0.99 && v.stats.margin < 1.01 && v.ops[0].paths.every((p) => p.every((q) => q[0] >= 0.99 && q[0] <= 199.01 && q[1] >= 0.99 && q[1] <= 99.01)), 'V-bit 90°: the margin is the width at the largest depth (1 mm)');
  const rp = texture([rect], { ...base, pattern: 'ripples', irregularity: 0, center: [50, 50] });
  const dd = (p) => { const q = p[Math.floor(p.length / 2)]; return [Math.hypot(q[0] - 50, q[1] - 50), -q[2]]; };
  const ds = rp.ops[0].paths.map(dd).sort((a, b) => a[0] - b[0]);
  ok(ds.length > 3 && ds[0][1] > ds[ds.length - 1][1], 'ripples round a chosen point fade outward (' + ds[0][1].toFixed(2) + ' → ' + ds[ds.length - 1][1].toFixed(2) + ')');
  ok(throws(() => texture([], base), 'carve.err.noshape') && throws(() => texture(loops, { ...base, spacing: 0.01 }), 'carve.err.texture.spacing') && throws(() => texture(loops, { ...base, pattern: 'x' }), 'carve.err.texture.pattern'), 'errors are codes');
  ok(throws(() => texture([rect], { ...base, pattern: 'crosshatch', spacing: 0.2, maxPoints: 1000 }), 'carve.err.texture.big'), 'a very long job is stopped with a code, before it is made');
  ok(throws(() => texture([[[0, 0], [4, 0], [4, 4], [0, 4]]], base), 'carve.err.texture.empty'), 'an outline smaller than the bit gives an error code, not an empty job');
  // the program
  const small = texture([[[0, 0], [60, 0], [60, 40], [0, 40]]], { ...base, pattern: 'hammered', irregularity: 60 });
  const g = gcode(small.ops, { feed: 800, plunge: 250, rpm: 16000, name: 'Texture' }, POSTS.grbl), c = checkProgram(g.text, { maxDepth: 1.01 }), pm = parseGcode(g.text);
  ok(c.ok && Math.abs(Math.min(...pm.filter((m) => m.z !== null).map((m) => m.z)) + 1) < 1e-6, 'G-code of a small job: the check passes and the deepest Z is the depth', JSON.stringify(c.issues));
  ok(JSON.stringify(rp.ops[0].paths).length > 100 && !/NaN/.test(g.text), 'no NaN in the program');
}

console.log((bad ? 'FAILED ' : 'passed ') + good + ' / ' + (good + bad)); process.exit(bad ? 1 : 0); }
// MW.126: the depth map as a PNG and the layer masks (CARVE_ONLY=depthmap runs the bit-change baseline above and this)
async function depthMapTests() {
  console.log('== MW.126 depth map: PNG writer, samples, layer masks');
  const zlib = await import('node:zlib');
  const { pngGrey, pngGreyAsync, readPngGrey, adler32, crc32, depthSamples, layerMasks } = C;
  const enc = (s) => new TextEncoder().encode(s);
  ok(crc32(enc('123456789')) === 0xcbf43926 && crc32(enc('IEND')) === 0xae426082, 'CRC-32: "123456789" and "IEND" give the known values');
  ok(adler32(enc('Wikipedia')) === 0x11e60398 && adler32(new Uint8Array(0)) === 1, 'Adler-32: "Wikipedia" and the empty string give the known values');
  const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  const s8 = Uint8Array.from({ length: 7 * 5 }, (_, i) => (i * 37) % 256), s16 = Uint16Array.from({ length: 7 * 5 }, (_, i) => (i * 1873) % 65536);
  s16[0] = 0; s16[1] = 65535; s16[2] = 0x1234;
  for (const [bits, s] of [[8, s8], [16, s16]]) {
    const back = readPngGrey(pngGrey(7, 5, s, bits));
    ok(back.w === 7 && back.h === 5 && back.bits === bits && same(back.samples, s), bits + '-bit file reads back sample for sample');
    const packed = await pngGreyAsync(7, 5, s, bits), back2 = readPngGrey(packed, (z) => zlib.inflateSync(z));
    ok(back2.bits === bits && same(back2.samples, s), bits + '-bit deflated file reads back sample for sample');
  }
  const stored16 = pngGrey(7, 5, s16, 16);
  const idatAt = 8 + 25 + 8;
  ok(stored16[idatAt + 7 + 1 + 4] === 0x12 && stored16[idatAt + 7 + 1 + 5] === 0x34, '16-bit samples are written big-endian');
  // wider than one stored block (65,535 bytes): 40,000 16-bit samples a row
  const W = 40000, big = Uint16Array.from({ length: W * 3 }, (_, i) => (i * 7) % 65536), bf = pngGrey(W, 3, big, 16), bb = readPngGrey(bf);
  const viaZlib = readPngGrey(bf, (z) => zlib.inflateSync(z));   // an independent inflater accepts the stored blocks and the Adler-32
  ok(bb.w === W && same(bb.samples, big) && same(viaZlib.samples, big) && bf.length > 3 * 65535, 'a picture wider than one stored block is split, and zlib reads it too');
  // depthSamples: a hand-made field, row 0 at the bottom
  const field = { w: 2, h: 2, p: 1, width: 2, height: 2, depth: 4, z: Float32Array.from([-4, -2, -1, 0]) };
  ok(same(depthSamples(field, 4, 16), Uint16Array.from([49151, 65535, 0, 32768])), 'depthSamples 16: top = 65535, deepest = 0, the top row first', depthSamples(field, 4, 16).join());
  ok(same(depthSamples(field, 4, 8), Uint8Array.from([191, 255, 0, 128])), 'depthSamples 8', depthSamples(field, 4, 8).join());
  ok(throws(() => depthSamples(field, 0, 8), 'carve.err.dm.size'), 'a depth of zero is refused');
  // a ramp 0..255
  const ramp = { w: 256, h: 40, data: Float32Array.from({ length: 256 * 40 }, (_, i) => (i % 256) / 255) };
  const H = heightField(ramp, { width: 100, depth: 3 });
  const r16 = depthSamples(H, 3, 16).subarray(0, 256);
  ok(r16[0] === 0 && r16[255] === 65535 && r16.every((v, i) => !i || v > r16[i - 1]) && r16.every((v, i) => v === i * 257), 'a ramp picture rises steadily from 0 to 65535, every level at its own value');
  const inv = depthSamples(heightField(ramp, { width: 100, depth: 3, invert: true }), 3, 16).subarray(0, 256);
  ok(inv.every((v, i) => v === 65535 - r16[i]), 'turned over: the negative');
  const m = layerMasks(H, 1.5);
  ok(m.layers.length === 2 && m.layers[0].z === -1.5 && m.layers[1].z === -3 && m.layers[0].count === 255 * 40 && Math.abs(m.layers[1].count / m.layers[0].count - 0.5) < 0.01, 'masks, depth 3 step 1.5: two layers, the second about half the first', m.layers.map((l) => l.count).join());
  const m2 = layerMasks(H, 1.4);
  ok(m2.layers.length === 3 && m2.layers[2].z === -3 && Math.abs(m2.layers[2].top + 2.8) < 1e-9, 'a last thin layer ends at the full depth');
  ok(layerMasks(heightField(ramp, { width: 100, depth: 0.3 }), 0.1).layers.length === 3, 'no extra empty layer from rounding (0.3 by 0.1)');
  ok(throws(() => layerMasks(heightField(ramp, { width: 100, depth: 30 }), 0.1), 'carve.err.dm.layers'), 'more than 100 layers is refused');
  // the masks hold every roughing pass of relief() at the same level
  const dome = { w: 80, h: 60, data: Float32Array.from({ length: 4800 }, (_, i) => Math.max(0, 1 - Math.hypot((i % 80) - 40, Math.floor(i / 80) - 30) / 32)) };
  for (const [sd, leave, dia, direction] of [[1.5, 0.3, 6, 'x'], [1.4, 0, 1, 'y']]) {
    const o = { width: 80, depth: 5, tool: { type: 'ball', dia: 3 }, direction, rough: { tool: { type: 'flat', dia }, stepdown: sd, stepover: 0.5, leave } };
    const r = relief(dome, o), mk = layerMasks(r.height, sd), rough = r.ops.find((op) => op.id === 'rough');
    let n = 0, outside = 0;
    const levels = new Set();
    for (const path_ of rough.paths) {
      const a = path_[0], b = path_[path_.length - 1], k = Math.ceil(-a[2] / sd - 1e-6), mask = mk.layers[k - 1];
      levels.add(k);
      const steps = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / r.height.p);
      for (let s = 0; s <= steps; s++) {
        const f = steps ? s / steps : 0, i = Math.round((a[0] + (b[0] - a[0]) * f) / r.height.p - 0.5), j = Math.round((a[1] + (b[1] - a[1]) * f) / r.height.p - 0.5);
        n++; if (!mask || mask.samples[(r.height.h - 1 - j) * r.height.w + i] !== 255) outside++;
      }
    }
    ok(n > 50 && outside === 0 && levels.size >= 2 && levels.size <= mk.layers.length, 'step down ' + sd + ': every roughing pass point lies in the white of its level\'s mask', n + ' points, ' + outside + ' outside, levels ' + [...levels].join() + ' of ' + mk.layers.length);
  }
}
// MW.96: what a relief keeps: settings in the drawing, the picture on this computer (CARVE_ONLY=kept runs the bit-change baseline above and this)
function keptTests() {
  console.log('== MW.96 kept relief: record, checksum, picture');
  const { packSettings, unpackSettings, makeRecord, markOf, cleanRecord, cleanKept, checksum, packPicture, unpackPicture, keepOrder, RECORD_MAX } = C;
  const DEF = { relWidth: 100, relDepth: 3, relInvert: false, relTool: 'ball', relDia: 3, relStep: 12, relDir: 'x', relRough: true, relX: 0, relY: 0, relSource: 'picture', relModelName: '', relBlack: 0, relWhite: 100, relGamma: 1, relSmooth: 0, relStepdown: 1.5, relLeave: 0.3, relRoughDia: 6, relAngle: 60, relView: 'top', relRx: 0, relRy: 0, relRz: 0 };
  const keys = Object.keys(DEF);
  const S = { ...DEF, relWidth: 123.5, relDepth: 5, relInvert: true, relTool: 'v', relModelName: 'lion é.stl', mode: 'relief', postEdit: { big: 'x'.repeat(5000) } };
  const set = packSettings(S, keys);
  ok(JSON.stringify(set).length < 1000 && !('postEdit' in set) && !('mode' in set), 'settings record holds only the relief keys', String(JSON.stringify(set).length));
  const back = unpackSettings(JSON.parse(JSON.stringify(set)), DEF, keys);
  ok(keys.every((k) => back[k] === S[k]), 'settings round trip through JSON: every relief key back');
  const bad2 = unpackSettings({ relWidth: 'x', relInvert: 3, relTool: 5, relDepth: NaN }, DEF, keys);
  ok(bad2.relWidth === 100 && bad2.relInvert === false && bad2.relTool === 'ball' && bad2.relDepth === 3, 'unpackSettings: a value of the wrong type falls back to the default');
  const img = { w: 40, h: 30, data: Float32Array.from({ length: 1200 }, (_, i) => ((i * 7) % 256) / 255) };
  const sum = checksum(img);
  const rec = makeRecord({ id: 'r1', name: 'lion.png', settings: set, pic: { name: 'lion.png', w: 40, h: 30, sum } });
  ok(JSON.stringify(rec).length < 2000 && JSON.stringify(rec).length <= RECORD_MAX, 'a whole record is well under 2,000 characters', String(JSON.stringify(rec).length));
  ok(JSON.stringify(cleanRecord(JSON.parse(JSON.stringify(rec)))) === JSON.stringify(rec), 'record round trip through JSON and cleanRecord');
  const list = [rec, markOf('r1'), markOf('r1'), makeRecord({ id: 'r2', name: 'cat', settings: set, pic: null }), markOf('r3'), null, 5, 'x', { v: 2, relief: 'q' }, { v: 1, relief: 7 }, { v: 1, relief: 'z', settings: 'no' }, { v: 1, relief: 'y', settings: { a: 1 }, pic: { w: 'no' } }];
  const kept = cleanKept(list);
  ok(kept.map((k) => k.relief).join() === 'r1,r2,y' && kept[0].n === 3 && kept[1].pic === null && kept[2].pic === null, 'cleanKept: broken records dropped, a mark with no full record is not listed, lines counted');
  ok(cleanKept(null).length === 0 && cleanKept('x').length === 0 && cleanKept([{ get v() { throw new Error('x'); } }]).length === 0, 'cleanKept never throws');
  ok(cleanRecord({ v: 1, relief: 'a', settings: { big: 'x'.repeat(80), ...Object.fromEntries(Array.from({ length: 200 }, (_, i) => ['k' + i, 1.123456789])) } }) === null, 'a record over the size limit is dropped');
  ok(checksum(img) === sum && checksum({ ...img, data: Float32Array.from(img.data) }) === sum, 'checksum is stable');
  const img2 = { ...img, data: Float32Array.from(img.data) }; img2.data[500] = img2.data[500] > 0.5 ? 0 : 1;
  ok(checksum(img2) !== sum && checksum({ w: 30, h: 40, data: img.data }) !== sum, 'checksum differs for a changed picture and for another shape');
  const pk = unpackPicture(JSON.parse(JSON.stringify(packPicture(img))));
  ok(pk && pk.w === 40 && pk.h === 30 && pk.data.every((v, i) => Math.abs(v - img.data[i]) <= 1 / 255 + 1e-6), 'picture pack and unpack within 1/255');
  const big = { w: 1024, h: 512, data: Float32Array.from({ length: 1024 * 512 }, (_, i) => ((i % 1024) / 1023)) };
  const pb = packPicture(big);
  ok(pb.w === 256 && pb.h === 128 && pb.from.w === 1024, 'a picture larger than 256 is reduced to 256 on the long side, shape kept');
  const ub = unpackPicture(pb);
  ok(ub.data.every((v, i) => Math.abs(v - ((i % 256) / 255)) < 0.01), 'the reduction averages blocks (a ramp stays a ramp)');
  ok(packPicture({ w: 5, h: 3, data: new Float32Array(15).fill(0.5) }).w === 5, 'a small picture is not reduced');
  ok(unpackPicture({ w: 2, h: 2, data: 'AAAA' }) === null && unpackPicture(null) === null && unpackPicture({ w: 2, h: 2, data: '***' }) === null, 'unpackPicture: broken input gives null');
  let order = [], dropped = [];
  for (let i = 0; i < 11; i++) { const r = keepOrder(order, 's' + i); order = r.list; dropped.push(...r.drop); }
  ok(order.length === 8 && order[0] === 's3' && order[7] === 's10' && dropped.join() === 's0,s1,s2', 'eight pictures kept, the oldest dropped first');
  ok(keepOrder(['a', 'b', 'c'], 'a').list.join() === 'b,c,a', 'a picture used again moves to the newest');
  // Relief output: the same picture and settings give the same toolpaths whether the settings came through a record or not
  const ri = { w: 24, h: 24, data: Float32Array.from({ length: 576 }, (_, i) => 0.5 + 0.5 * Math.sin((i % 24) / 3) * Math.cos(Math.floor(i / 24) / 4)) };
  const run = (s) => relief(ri, { width: s.relWidth, depth: s.relDepth, invert: s.relInvert, tool: { type: 'ball', dia: s.relDia }, stepover: s.relStep / 100, direction: s.relDir, rough: s.relRough ? { tool: { type: 'flat', dia: s.relRoughDia }, stepdown: s.relStepdown, stepover: 0.5, leave: s.relLeave } : null });
  const viaRec = unpackSettings(JSON.parse(JSON.stringify(packSettings({ ...DEF, relWidth: 60, relDepth: 4 }, keys))), DEF, keys);
  ok(JSON.stringify(run(viaRec).ops) === JSON.stringify(run({ ...DEF, relWidth: 60, relDepth: 4 }).ops), 'Relief output is the same for settings that went through a record');
  const viaPic = { ...ri, data: unpackPicture(packPicture(ri)).data };
  ok(Math.abs(relief(viaPic, { width: 60, depth: 4, tool: { type: 'ball', dia: 3 }, stepover: 0.12 }).stats.width - relief(ri, { width: 60, depth: 4, tool: { type: 'ball', dia: 3 }, stepover: 0.12 }).stats.width) < 1e-9, 'a kept picture makes a relief of the same size');
}
keptTests();
if (process.env.CARVE_ONLY === 'kept') { console.log('== MW.426 texture: patterns of tool marks inside an outline');
{
  const { texture, PATTERNS } = C;
  const rect = [[0, 0], [200, 0], [200, 100], [0, 100]], isl = circ(20, 120, 100, 50);
  const loops = [rect, isl];
  const ball = { type: 'ball', dia: 6 };
  const dist = (x, y) => { let b = Infinity; for (const l of loops) for (let i = 0; i < l.length; i++) { const a = l[i], c = l[(i + 1) % l.length], dx = c[0] - a[0], dy = c[1] - a[1], L2 = dx * dx + dy * dy; let t = ((x - a[0]) * dx + (y - a[1]) * dy) / L2; t = Math.max(0, Math.min(1, t)); b = Math.min(b, Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy)); } return b; };
  const base = { depth: 1, spacing: 8, angle: 30, irregularity: 60, seed: 7, tool: ball };
  for (const pattern of PATTERNS) {
    const r = texture(loops, { ...base, pattern }), P = r.ops[0].paths;
    let inO = true, deep = 0, inIsland = 0, tooClose = 0;
    for (const p of P) for (const q of p) { if (q[0] < 3 || q[0] > 197 || q[1] < 3 || q[1] > 97) inO = false; if (Math.hypot(q[0] - 100, q[1] - 50) < 20 + 3 - 1e-3) inIsland++; if (dist(q[0], q[1]) < 3 - 1e-3) tooClose++; deep = Math.max(deep, -q[2]); }
    ok(P.length > 5 && inO && !inIsland && !tooClose, pattern + ': points inside the outline less the bit radius, none in the island (paths ' + P.length + ')', inIsland + ' ' + tooClose);
    ok(Math.abs(deep - 1) < 1e-9 && P.every((p) => p.every((q) => q[2] <= 0 && q[2] >= -1 - 1e-9)), pattern + ': deepest exactly the depth, never over');
    const again = texture(loops, { ...base, pattern }), other = texture(loops, { ...base, pattern, seed: 8 });
    ok(JSON.stringify(again.ops[0].paths) === JSON.stringify(r.ops[0].paths), pattern + ': same seed, same paths');
    if (pattern !== 'crosshatch') ok(JSON.stringify(other.ops[0].paths) !== JSON.stringify(r.ops[0].paths), pattern + ': another seed, other paths');
    const wide = texture(loops, { ...base, pattern, spacing: 16 });
    ok(wide.stats.paths < r.stats.paths, pattern + ': a wider spacing makes fewer paths (' + r.stats.paths + ' → ' + wide.stats.paths + ')');
  }
  const sc = texture(loops, { ...base, pattern: 'scallops', irregularity: 0 });
  const S = simulate(sc.ops, { x0: -2, y0: -2, x1: 202, y1: 102, res: 1 });
  let cutIsl = 0, cutRect = 0; for (let j = 0; j < S.h; j++) for (let i = 0; i < S.w; i++) { const x = S.x0 + i * S.res, y = S.y0 + j * S.res; if (S.z[j * S.w + i] < -1e-6) { if (Math.hypot(x - 100, y - 50) < 20) cutIsl++; if (x < -0.01 || x > 200.01 || y < -0.01 || y > 100.01) cutRect++; } }
  ok(cutRect === 0 && cutIsl === 0, 'scallops cut into the block: nothing in the island, nothing outside the outline', cutRect + ' ' + cutIsl);
  ok(sc.ops[0].paths.some((p) => p.length > 3 && p[0][2] === 0 || p[0][2] > -0.2), 'a scoop goes down, along and up (it starts shallow)');
  const v = texture([rect], { ...base, pattern: 'crosshatch', tool: { type: 'v', angle: 90 } });
  ok(v.stats.margin > 0.99 && v.stats.margin < 1.01 && v.ops[0].paths.every((p) => p.every((q) => q[0] >= 0.99 && q[0] <= 199.01 && q[1] >= 0.99 && q[1] <= 99.01)), 'V-bit 90°: the margin is the width at the largest depth (1 mm)');
  const rp = texture([rect], { ...base, pattern: 'ripples', irregularity: 0, center: [50, 50] });
  const dd = (p) => { const q = p[Math.floor(p.length / 2)]; return [Math.hypot(q[0] - 50, q[1] - 50), -q[2]]; };
  const ds = rp.ops[0].paths.map(dd).sort((a, b) => a[0] - b[0]);
  ok(ds.length > 3 && ds[0][1] > ds[ds.length - 1][1], 'ripples round a chosen point fade outward (' + ds[0][1].toFixed(2) + ' → ' + ds[ds.length - 1][1].toFixed(2) + ')');
  ok(throws(() => texture([], base), 'carve.err.noshape') && throws(() => texture(loops, { ...base, spacing: 0.01 }), 'carve.err.texture.spacing') && throws(() => texture(loops, { ...base, pattern: 'x' }), 'carve.err.texture.pattern'), 'errors are codes');
  ok(throws(() => texture([rect], { ...base, pattern: 'crosshatch', spacing: 0.2, maxPoints: 1000 }), 'carve.err.texture.big'), 'a very long job is stopped with a code, before it is made');
  ok(throws(() => texture([[[0, 0], [4, 0], [4, 4], [0, 4]]], base), 'carve.err.texture.empty'), 'an outline smaller than the bit gives an error code, not an empty job');
  // the program
  const small = texture([[[0, 0], [60, 0], [60, 40], [0, 40]]], { ...base, pattern: 'hammered', irregularity: 60 });
  const g = gcode(small.ops, { feed: 800, plunge: 250, rpm: 16000, name: 'Texture' }, POSTS.grbl), c = checkProgram(g.text, { maxDepth: 1.01 }), pm = parseGcode(g.text);
  ok(c.ok && Math.abs(Math.min(...pm.filter((m) => m.z !== null).map((m) => m.z)) + 1) < 1e-6, 'G-code of a small job: the check passes and the deepest Z is the depth', JSON.stringify(c.issues));
  ok(JSON.stringify(rp.ops[0].paths).length > 100 && !/NaN/.test(g.text), 'no NaN in the program');
}

console.log((bad ? 'FAILED ' : 'passed ') + good + ' / ' + (good + bad)); process.exit(bad ? 1 : 0); }
await depthMapTests();
if (process.env.CARVE_ONLY === 'depthmap') { console.log('== MW.426 texture: patterns of tool marks inside an outline');
{
  const { texture, PATTERNS } = C;
  const rect = [[0, 0], [200, 0], [200, 100], [0, 100]], isl = circ(20, 120, 100, 50);
  const loops = [rect, isl];
  const ball = { type: 'ball', dia: 6 };
  const dist = (x, y) => { let b = Infinity; for (const l of loops) for (let i = 0; i < l.length; i++) { const a = l[i], c = l[(i + 1) % l.length], dx = c[0] - a[0], dy = c[1] - a[1], L2 = dx * dx + dy * dy; let t = ((x - a[0]) * dx + (y - a[1]) * dy) / L2; t = Math.max(0, Math.min(1, t)); b = Math.min(b, Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy)); } return b; };
  const base = { depth: 1, spacing: 8, angle: 30, irregularity: 60, seed: 7, tool: ball };
  for (const pattern of PATTERNS) {
    const r = texture(loops, { ...base, pattern }), P = r.ops[0].paths;
    let inO = true, deep = 0, inIsland = 0, tooClose = 0;
    for (const p of P) for (const q of p) { if (q[0] < 3 || q[0] > 197 || q[1] < 3 || q[1] > 97) inO = false; if (Math.hypot(q[0] - 100, q[1] - 50) < 20 + 3 - 1e-3) inIsland++; if (dist(q[0], q[1]) < 3 - 1e-3) tooClose++; deep = Math.max(deep, -q[2]); }
    ok(P.length > 5 && inO && !inIsland && !tooClose, pattern + ': points inside the outline less the bit radius, none in the island (paths ' + P.length + ')', inIsland + ' ' + tooClose);
    ok(Math.abs(deep - 1) < 1e-9 && P.every((p) => p.every((q) => q[2] <= 0 && q[2] >= -1 - 1e-9)), pattern + ': deepest exactly the depth, never over');
    const again = texture(loops, { ...base, pattern }), other = texture(loops, { ...base, pattern, seed: 8 });
    ok(JSON.stringify(again.ops[0].paths) === JSON.stringify(r.ops[0].paths), pattern + ': same seed, same paths');
    if (pattern !== 'crosshatch') ok(JSON.stringify(other.ops[0].paths) !== JSON.stringify(r.ops[0].paths), pattern + ': another seed, other paths');
    const wide = texture(loops, { ...base, pattern, spacing: 16 });
    ok(wide.stats.paths < r.stats.paths, pattern + ': a wider spacing makes fewer paths (' + r.stats.paths + ' → ' + wide.stats.paths + ')');
  }
  const sc = texture(loops, { ...base, pattern: 'scallops', irregularity: 0 });
  const S = simulate(sc.ops, { x0: -2, y0: -2, x1: 202, y1: 102, res: 1 });
  let cutIsl = 0, cutRect = 0; for (let j = 0; j < S.h; j++) for (let i = 0; i < S.w; i++) { const x = S.x0 + i * S.res, y = S.y0 + j * S.res; if (S.z[j * S.w + i] < -1e-6) { if (Math.hypot(x - 100, y - 50) < 20) cutIsl++; if (x < -0.01 || x > 200.01 || y < -0.01 || y > 100.01) cutRect++; } }
  ok(cutRect === 0 && cutIsl === 0, 'scallops cut into the block: nothing in the island, nothing outside the outline', cutRect + ' ' + cutIsl);
  ok(sc.ops[0].paths.some((p) => p.length > 3 && p[0][2] === 0 || p[0][2] > -0.2), 'a scoop goes down, along and up (it starts shallow)');
  const v = texture([rect], { ...base, pattern: 'crosshatch', tool: { type: 'v', angle: 90 } });
  ok(v.stats.margin > 0.99 && v.stats.margin < 1.01 && v.ops[0].paths.every((p) => p.every((q) => q[0] >= 0.99 && q[0] <= 199.01 && q[1] >= 0.99 && q[1] <= 99.01)), 'V-bit 90°: the margin is the width at the largest depth (1 mm)');
  const rp = texture([rect], { ...base, pattern: 'ripples', irregularity: 0, center: [50, 50] });
  const dd = (p) => { const q = p[Math.floor(p.length / 2)]; return [Math.hypot(q[0] - 50, q[1] - 50), -q[2]]; };
  const ds = rp.ops[0].paths.map(dd).sort((a, b) => a[0] - b[0]);
  ok(ds.length > 3 && ds[0][1] > ds[ds.length - 1][1], 'ripples round a chosen point fade outward (' + ds[0][1].toFixed(2) + ' → ' + ds[ds.length - 1][1].toFixed(2) + ')');
  ok(throws(() => texture([], base), 'carve.err.noshape') && throws(() => texture(loops, { ...base, spacing: 0.01 }), 'carve.err.texture.spacing') && throws(() => texture(loops, { ...base, pattern: 'x' }), 'carve.err.texture.pattern'), 'errors are codes');
  ok(throws(() => texture([rect], { ...base, pattern: 'crosshatch', spacing: 0.2, maxPoints: 1000 }), 'carve.err.texture.big'), 'a very long job is stopped with a code, before it is made');
  ok(throws(() => texture([[[0, 0], [4, 0], [4, 4], [0, 4]]], base), 'carve.err.texture.empty'), 'an outline smaller than the bit gives an error code, not an empty job');
  // the program
  const small = texture([[[0, 0], [60, 0], [60, 40], [0, 40]]], { ...base, pattern: 'hammered', irregularity: 60 });
  const g = gcode(small.ops, { feed: 800, plunge: 250, rpm: 16000, name: 'Texture' }, POSTS.grbl), c = checkProgram(g.text, { maxDepth: 1.01 }), pm = parseGcode(g.text);
  ok(c.ok && Math.abs(Math.min(...pm.filter((m) => m.z !== null).map((m) => m.z)) + 1) < 1e-6, 'G-code of a small job: the check passes and the deepest Z is the depth', JSON.stringify(c.issues));
  ok(JSON.stringify(rp.ops[0].paths).length > 100 && !/NaN/.test(g.text), 'no NaN in the program');
}

console.log((bad ? 'FAILED ' : 'passed ') + good + ' / ' + (good + bad)); process.exit(bad ? 1 : 0); }


console.log('== geometry helpers');
{
  const pts = Array.from({ length: 101 }, (_, i) => [i, 0.001 * Math.sin(i), i * 0.5]);
  ok(simplify(pts, 0.05).length === 2, 'simplify drops points on a straight 3D ramp');
  ok(simplify([[0, 0, 0], [5, 0, 0], [5, 0, -3], [10, 0, -3]], 0.1).length === 4, 'simplify keeps a corner and a plunge (z counts)');
  const arc = flattenBulges([{ x: 0, y: 0, b: 1 }, { x: 10, y: 0 }], false, 0.02);   // bulge 1 = a half circle of radius 5
  const sag = Math.max(...arc.map((p) => Math.abs(Math.hypot(p[0] - 5, p[1]) - 5)));
  ok(arc.length > 10 && sag < 1e-9, 'a bulge becomes chords whose corners lie on the arc', String(sag));
  const mid = arc[Math.floor(arc.length / 2)], chordMid = [(arc[Math.floor(arc.length / 2) - 1][0] + mid[0]) / 2, (arc[Math.floor(arc.length / 2) - 1][1] + mid[1]) / 2];
  ok(Math.abs(Math.hypot(chordMid[0] - 5, chordMid[1]) - 5) <= 0.021, 'and no chord sags more than the tolerance (0.02 mm)');
}

console.log('== distance field');
{
  const F = makeField(SHAPES.rect, { res: 0.1 });
  ok(Math.abs(at(F, 10, 5) - 5) < 0.06 && Math.abs(F.max - 5) < 0.1, 'a 20 × 10 rectangle is 5 mm from its edge in the middle', String(F.max));
  const nn = nearest(F, 3, 4);
  ok(Math.abs(nn.d - 3) < 1e-9 && Math.abs(nn.px) < 1e-9 && Math.abs(nn.py - 4) < 1e-9, 'nearest(): exact distance (3 mm to the left edge) and its foot point (0, 4)');
  const C = makeField(SHAPES.disc, { res: 0.1 });
  ok(Math.abs(nearest(C, 3, 4).d - 5) < 0.001, 'the disc: 5 mm from the edge at radius 5');
  const R = makeField(SHAPES.ring, { res: 0.1 });
  ok(R.inside[Math.floor((8 - R.x0) / R.res) + Math.floor((0 - R.y0) / R.res) * R.w] === 1 && R.inside[Math.floor((0 - R.x0) / R.res) + Math.floor((0 - R.y0) / R.res) * R.w] === 0, 'even-odd: the ring is filled, its hole is not');
  ok(throws(() => makeField(SHAPES.rect, { res: 0.001 }), 'carve.err.big'), 'a grid over 12 million cells is refused with a message');
  const t = Date.now(); const B = makeField([[[0, 0], [300, 0], [300, 200], [0, 200]]], { res: 0.1 });
  ok(Date.now() - t < 6000 && B.w * B.h > 5e6, 'a 300 × 200 mm part at 0.1 mm (6 million cells) builds in a few seconds', Date.now() - t + ' ms');
}

console.log('== contours');
{
  const F = makeField(SHAPES.disc, { res: 0.1 });
  const cs = contours(F.dist, F.w, F.h, 4, { x0: F.x0, y0: F.y0, res: F.res });
  const r = cs[0].pts.map((p) => Math.hypot(p[0], p[1]));
  ok(cs.length === 1 && cs[0].closed && Math.abs(Math.max(...r) - 6) < 0.03 && Math.abs(Math.min(...r) - 6) < 0.03, 'the level 4 mm inside a radius-10 disc is one closed loop of radius 6', Math.min(...r) + '..' + Math.max(...r));
  const G = makeField(SHAPES.ring, { res: 0.1 });
  ok(contours(G.dist, G.w, G.h, 1, { x0: G.x0, y0: G.y0, res: G.res }).length === 2, 'a level inside a ring is two loops (outer and inner)');
  ok(contours(G.dist, G.w, G.h, 99, { x0: G.x0, y0: G.y0, res: G.res }).length === 0, 'a level higher than the field is nothing');
}

console.log('== medial axis');
{
  const R = medialAxis(makeField(SHAPES.ring, { res: 0.1 }));
  const loop = R.find((p) => p.closed);
  ok(R.length === 1 && loop && Math.abs(Math.min(...loop.pts.map((p) => Math.hypot(p[0], p[1]))) - 8) < 0.12 && Math.abs(Math.max(...loop.pts.map((p) => Math.hypot(p[0], p[1]))) - 8) < 0.12, 'a ring (radius 6 to 10) has one closed axis at radius 8');
  const D = medialAxis(makeField(SHAPES.disc, { res: 0.1 }));
  ok(D.length === 1 && D[0].pts.length === 1 && Math.hypot(D[0].pts[0][0], D[0].pts[0][1]) < 0.3, 'a disc has a single point, its center', JSON.stringify(D.map((p) => p.pts.length)));
  const Rt = medialAxis(makeField(SHAPES.rect, { res: 0.1 }));
  const ends = Rt.flatMap((p) => [p.pts[0], p.pts[p.pts.length - 1]]).filter((p) => p[2] < 0.6);
  const corners = [[0, 0], [20, 0], [20, 10], [0, 10]];
  ok(corners.every((c) => ends.some((p) => Math.hypot(p[0] - c[0], p[1] - c[1]) < 0.8)), 'a rectangle: a branch runs into each of its four corners');
  const F = makeField(SHAPES.rect, { res: 0.1 });
  const q = polish(F, 7.04, 5.07);
  ok(Math.abs(q[1] - 5) < 0.002 && Math.abs(q[2] - 5) < 0.002, 'polish() moves a point off the axis back onto the bisector (the middle of the 10 mm width)', q.join());
  const c = polish(F, 1.23, 0.6);   // on the diagonal toward the corner the axis is where the two distances match
  ok(Math.abs(c[0] - c[1]) < 0.01 && Math.abs(c[2] - c[0]) < 0.01, 'and onto the corner bisector, where the distance to both edges is equal', c.join());
}

console.log('== V-carve against the ideal (the simulator cuts the toolpaths)');
{
  const maxDepth = 3, res = 0.1, sr = 0.05;
  for (const angle of [60, 90]) {
    for (const [name, loops] of Object.entries(SHAPES)) {
      const r = vcarve(loops, { angle, maxDepth, res, clear: { mode: 'endmill', dia: 3 } });
      const F = r.field, S = simulate(r.ops, { x0: F.x0, y0: F.y0, x1: F.x0 + F.w * res, y1: F.y0 + F.h * res, res: sr });
      const tanH = Math.tan((angle * Math.PI) / 360), tolG = (1.5 * sr) / tanH + 0.05;
      let n = 0, gouge = 0, left = 0, wG = 0, wL = 0;
      for (let j = 0; j < S.h; j++) {
        for (let i = 0; i < S.w; i++) {
          const x = S.x0 + i * sr, y = S.y0 + j * sr, ci = Math.floor((x - F.x0) / res), cj = Math.floor((y - F.y0) / res);
          if (ci < 0 || cj < 0 || ci >= F.w || cj >= F.h || !F.inside[cj * F.w + ci]) continue;
          const d = nearest(F, x, y).d;
          if (d < 0.3) continue;
          n++;
          const want = -Math.min(d / tanH, maxDepth), got = S.z[j * S.w + i];
          if (got < want - tolG) { gouge++; wG = Math.max(wG, want - got); }
          if (got > want + 0.3) { left++; wL = Math.max(wL, got - want); }
        }
      }
      ok(gouge === 0 && wG < tolG, `${angle}° ${name}: nothing cut deeper than the ideal V-carve (more than ${tolG.toFixed(2)} mm)`, `${gouge} cells, worst ${wG.toFixed(3)}`);
      ok(left / n < 0.005, `${angle}° ${name}: under 0.5 % of the shape is left more than 0.3 mm shallower`, `${left} of ${n} (${(100 * left / n).toFixed(2)} %), worst ${wL.toFixed(2)}`);
    }
  }
  const r = vcarve(SHAPES.ring, { angle: 60, maxDepth: 5, res: 0.1 });
  const axis = r.ops.find((o) => o.id === 'vcarve').paths.flat();
  ok(r.ops.length === 1 && Math.abs(axis[0][2] + 2 / Math.tan(Math.PI / 6)) < 0.03, 'a ring 4 mm wide, deep enough: one V-bit pass, the tip at 2 / tan(30°) = 3.46 mm', String(axis[0][2]));
  ok(r.stats.wide === false && r.ops.every((o) => o.paths.flat().every((p) => p[2] >= -5 - 1e-9)), 'no clearing and nothing below the maximum depth');
  const w = vcarve(SHAPES.rect, { angle: 60, maxDepth: 3, res: 0.1, clear: { mode: 'endmill', dia: 3 } });
  ok(w.ops[0].id === 'clear' && w.ops[0].tool.type === 'flat' && w.ops[1].tool.type === 'v' && w.ops.every((o) => o.paths.flat().every((p) => p[2] >= -3 - 1e-9)), 'a wide shape: the flat mill clears first, then the V-bit; nothing below the flat depth');
  ok(vcarve(SHAPES.rect, { angle: 60, maxDepth: 3, res: 0.1, clear: { mode: 'none' } }).stats.warnings.includes('carve.warn.floor'), 'clearing off: the floor is left and the plan says so');
  ok(throws(() => vcarve(SHAPES.disc, { angle: 60, maxDepth: 3, res: 0.1, clear: { mode: 'vbit' }, ridgeTol: 0.001 }), 'carve.err.manypasses'), 'V-bit clearing of a huge floor is refused when it would take over 400 passes');
  ok(vcarve(SHAPES.rect, { angle: 60, maxDepth: 3, res: 0.1, clear: { mode: 'vbit' }, ridgeTol: 0.2 }).ops.length === 1, 'V-bit clearing works as one operation when the floor is small enough');
  ok(throws(() => vcarve([], {}), 'carve.err.noshape') && throws(() => vcarve([[[0, 0], [1, 1]]], {}), 'carve.err.noshape'), 'no closed shape is refused with a message');
}

console.log('== relief from a depth map');
{
  const N = 120, data = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = (i - N / 2 + 0.5) / (N / 2), y = (j - N / 2 + 0.5) / (N / 2), r = Math.hypot(x, y); data[j * N + i] = r < 1 ? Math.sqrt(1 - r * r) : 0; }
  const img = { w: N, h: N, data };
  const hf = heightField(img, { width: 60, depth: 5 });
  ok(hf.w === 120 && Math.abs(hf.p - 0.5) < 1e-9 && Math.abs(Math.min(...hf.z) + 5) < 1e-6 && Math.max(...hf.z) <= 0 && Math.abs(hf.z[Math.floor(N / 2) * N + N / 2] - 0) < 0.07, 'the picture becomes a height field: white at the top (0), black at the full depth, 0.5 mm cells');
  ok(Math.abs(heightField(img, { width: 60, depth: 5, invert: true }).z[0]) < 1e-6, 'inverted: black is the top');
  const flatImg = { w: 4, h: 4, data: new Float32Array(16).fill(1) };
  ok(heightField(flatImg, { width: 8, depth: 2 }).z.every((v) => v === 0) && throws(() => heightField({ w: 1, h: 1, data: [1] }, {}), 'carve.err.image'), 'a white picture is the untouched top; a bad picture is refused');
  const target = (H, x, y) => { const fx = x / H.p - 0.5, fy = y / H.p - 0.5, i = Math.max(0, Math.min(H.w - 2, Math.floor(fx))), j = Math.max(0, Math.min(H.h - 2, Math.floor(fy))), tx = fx - i, ty = fy - j; const z = (a, b) => H.z[b * H.w + a]; return z(i, j) * (1 - tx) * (1 - ty) + z(i + 1, j) * tx * (1 - ty) + z(i, j + 1) * (1 - tx) * ty + z(i + 1, j + 1) * tx * ty; };
  const slope = (H, x, y) => { const i = Math.min(H.w - 2, Math.max(1, Math.floor(x / H.p))), j = Math.min(H.h - 2, Math.max(1, Math.floor(y / H.p))); return Math.hypot((H.z[j * H.w + i + 1] - H.z[j * H.w + i - 1]) / (2 * H.p), (H.z[(j + 1) * H.w + i] - H.z[(j - 1) * H.w + i]) / (2 * H.p)); };
  for (const tool of [{ type: 'ball', dia: 3 }, { type: 'v', angle: 60 }, { type: 'flat', dia: 2 }]) {
    const r = relief(img, { width: 60, depth: 5, tool, rough: { tool: { type: 'flat', dia: 6 }, stepdown: 1.5, stepover: 0.5, leave: 0.3 } });
    const H = r.height, sr = 0.25;
    const S = makeSim({ x0: 0, y0: 0, x1: H.width, y1: H.height, res: sr });
    const rough = r.ops.find((o) => o.id === 'rough'), fin = r.ops.find((o) => o.id === 'finish');
    const scan = (lo, hi) => { let n = 0, over = 0, left = 0, wO = 0, wL = 0; for (let j = 0; j < S.h; j++) for (let i = 0; i < S.w; i++) { const x = i * sr, y = j * sr; if (x < 3.6 || y < 3.6 || x > H.width - 3.6 || y > H.height - 3.6 || slope(H, x, y) > 1) continue; n++; const t = target(H, x, y), g = S.z[j * S.w + i]; if (g < t + lo) { over++; wO = Math.max(wO, t + lo - g); } if (g > t + hi) { left++; wL = Math.max(wL, g - t - hi); } } return { n, over, left, wO, wL }; };
    cutPaths(S, rough.paths, rough.tool);
    let s = scan(-0.05, 1e9);
    let removed = 0, wanted = 0;
    for (let j = 0; j < S.h; j++) for (let i = 0; i < S.w; i++) { const x = i * sr, y = j * sr; if (x < 3.6 || y < 3.6 || x > H.width - 3.6 || y > H.height - 3.6 || slope(H, x, y) > 1) continue; removed -= S.z[j * S.w + i]; wanted -= target(H, x, y); }
    ok(s.over === 0, `${tool.type}: roughing never cuts into the picture`, `${s.over} cells, worst ${s.wO.toFixed(3)}`);
    ok(removed / wanted > 0.35, `${tool.type}: and takes out a good part of the material before finishing (a flat mill leaves a wedge on slopes: the finishing pass does the rest)`, (100 * removed / wanted).toFixed(0) + ' %');
    cutPaths(S, fin.paths, fin.tool);
    s = scan(-0.1, tool.type === 'v' ? 0.7 : 0.3);
    ok(s.over === 0, `${tool.type}: finishing never cuts below the picture (a cutter dropped on it cannot gouge)`, `${s.over} cells, worst ${s.wO.toFixed(3)}`);
    ok(s.left / s.n < 0.02, `${tool.type}: and leaves almost nothing above it (stepover ${r.stats.stepover.toFixed(2)} mm${r.stats.scallop !== null ? ', scallop ' + r.stats.scallop.toFixed(3) + ' mm' : ''})`, `${s.left} of ${s.n}, worst ${s.wL.toFixed(2)}`);
  }
  const ball = relief(img, { width: 60, depth: 5, tool: { type: 'ball', dia: 6 }, stepover: 0.1, rough: null });
  ok(ball.ops.length === 1 && ball.ops[0].id === 'finish' && Math.abs(ball.stats.scallop - (3 - Math.sqrt(9 - 0.09))) < 1e-9, 'rough: null → only the finishing pass, and the ball scallop is r - sqrt(r² - (stepover / 2)²)');
  const vert = relief(img, { width: 60, depth: 5, tool: { type: 'ball', dia: 3 }, rough: null, direction: 'y' }).ops[0].paths[0];
  ok(vert.every((p) => Math.abs(p[0] - vert[0][0]) < 1e-9), 'direction y: each line runs along y');
  ok(relief(img, { width: 60, depth: 5, tool: { type: 'ball', dia: 3 }, rough: null }).ops[0].paths.every((p) => p.every((q) => q[2] <= 0 && q[2] >= -5 - 1e-9)), 'every point is between the top and the full depth');
  ok(throws(() => relief(img, { tool: { type: 'ball', dia: 0 } }), 'carve.err.tool'), 'a ball tool needs a diameter');
}

console.log('== engraving');
{
  const e = engrave([{ pts: [[0, 0], [20, 0]], closed: false }], { depth: 1, tool: { type: 'v', angle: 60 } });
  ok(Math.abs(e.stats.width - 2 * Math.tan(Math.PI / 6)) < 1e-9 && e.ops[0].paths.length === 1 && e.ops[0].paths[0].every((p) => p[2] === -1), 'a 1 mm deep line with a 60° V-bit is 1.155 mm wide at the top');
  const S = simulate(e.ops, { x0: -2, y0: -3, x1: 22, y1: 3, res: 0.02 });
  let wTop = 0;
  const j0 = Math.round(3 / 0.02), mid = Math.round((10 + 2) / 0.02);
  for (let j = 0; j < S.h; j++) if (S.z[j * S.w + mid] < -0.02) wTop = Math.max(wTop, Math.abs((j - j0) * 0.02) * 2);
  ok(Math.abs(wTop - 1.155) < 0.1 && (() => { let m = 0; for (const v of S.z) if (v < m) m = v; return Math.abs(m + 1) < 0.02; })(), 'cut into the block, the groove is that wide and 1 mm deep', String(wTop));
  const m = engrave([{ pts: [[0, 0], [10, 0], [10, 10]], closed: true }], { depth: 2, passDepth: 0.5 });
  ok(m.stats.passes === 4 && m.ops[0].paths.length === 4 && m.ops[0].paths.every((p) => p[0][0] === p[p.length - 1][0] && p[0][1] === p[p.length - 1][1]), 'passDepth 0.5 for 2 mm: four passes, each a closed loop back to its start');
  ok(throws(() => engrave([], {}), 'carve.err.noshape'), 'nothing to engrave is refused');
}

console.log('== G-code and the post-processor');
{
  const r = vcarve(SHAPES.rect, { angle: 60, maxDepth: 3, res: 0.1, clear: { mode: 'endmill', dia: 3 } });
  const job = { feed: 800, plunge: 250, rpm: 16000, name: 'Sign' };
  const g = gcode(r.ops, job, POSTS.grbl);
  const moves = parseGcode(g.text);
  const cuts = moves.filter((m) => m.g === 1 && m.z !== null && m.z < 0);
  const want = r.ops.flatMap((o) => o.paths.flat()).length;
  ok(cuts.length >= want * 0.9 && moves.every((m) => m.x === null || Number.isFinite(m.x)), 'the program reads back: its cutting moves are the toolpath points', cuts.length + ' vs ' + want);
  const first = r.ops[0].paths[0][1];
  ok(moves.some((m) => m.g === 1 && Math.abs(m.x - first[0]) < 0.001 && Math.abs(m.y - first[1]) < 0.001 && Math.abs(m.z - first[2]) < 0.001), 'a point of the toolpath appears in the G-code to 0.001 mm');
  ok(/^G21$/m.test(g.text) && /^M3 S16000$/m.test(g.text) && /\(Sign\)/.test(g.text) && /^M2$/m.test(g.text.trim().split('\n').slice(-1)[0]) && (g.text.match(/^M3 S/gm) || []).length === 2 && (g.text.match(/^M5$/gm) || []).length >= 3, 'GRBL post: millimeters, spindle on per tool, a comment, M5 between, M2 at the end');
  ok(/^M0 \(Change to flat 3 mm/m.test(g.text), 'GRBL asks you to change the tool (it has no M6): a pause naming the tool');
  const lc = gcode(r.ops, job, POSTS.linuxcnc).text;
  ok(/^T1 M6$/m.test(lc) && /^T2 M6$/m.test(lc) && /^G43 H2$/m.test(lc), 'LinuxCNC post: T1 M6 then T2 M6 with a length offset');
  const fn = gcode(r.ops, job, POSTS.fanuc).text;
  ok(/^%$/m.test(fn) && /^O0001$/m.test(fn) && /^N\d+ T1 M6$/m.test(fn), 'Fanuc post: % and a program number, numbered blocks');
  const inch = gcode(r.ops, job, POSTS.fanuc).text, inchG = gcode(r.ops, { ...job, unit: 'in' }, POSTS.fanuc);
  ok(/G20/.test(inchG.text) && !/G21/.test(inchG.text) && inch !== inchG.text, 'inches: G20 even in a header line with several words');
  const mi = parseGcode(inchG.text).filter((m) => m.g === 1 && m.z !== null && m.z < 0);
  ok(mi.every((m) => m.mm === false) && Math.abs(mi.map((m) => m.z).reduce((a, b) => Math.min(a, b)) * 25.4 + 3) < 0.01, 'and the coordinates are divided by 25.4 (3 mm deep = 0.1181 in)');
  const modal = gcode(r.ops, job, { ...POSTS.grbl, modal: false }), compact = gcode(r.ops, job, POSTS.grbl);
  ok(compact.text.length < modal.text.length * 0.8 && parseGcode(modal.text).length === parseGcode(compact.text).length, 'modal output (words that did not change left out) is shorter and means the same');
  const mine = { ...POSTS.grbl, id: 'mine', name: 'My router', header: ['G21', 'G90', '(my header {unit})'], spindleOn: 'M3 S{rpm} (on)', footer: ['G0 Z{safe}', 'M30'], decimals: 2, lineNumbers: true };
  const mt = gcode(r.ops, job, mine).text;
  ok(/\(my header mm\)/.test(mt) && /M3 S16000 \(on\)/.test(mt) && /M30/.test(mt) && /^N\d+ /m.test(mt) && !/\d\.\d{3}\b/.test(mt.split('\n').filter((l) => /^N\d+ [GXYZ]/.test(l)).join('\n')), 'an edited post: its header, spindle line, footer, numbering and two decimals are used');
  const dirty = cleanPost({ id: 'x y!', header: ['G21\u0000', 'A'.repeat(500)], decimals: 99, comment: 'weird' });
  ok(dirty.id === 'grbl' && dirty.header[0] === 'G21 ' && dirty.header[1].length === 200 && dirty.decimals === 3 && dirty.comment === 'paren', 'cleanPost: bad id, control characters, long lines, decimals and comment style are corrected');
  ok(cleanJob({ unit: 'x', feed: -5, rpm: 1e9, safeZ: 'a', name: 'a(b)\nc' }).feed === 1000 && cleanJob({ rpm: 1e9 }).rpm === 12000 && cleanJob({ name: 'a(b)' }).name === 'a b ', 'cleanJob: out-of-range numbers fall back, parentheses leave the name');
  ok(g.stats.tools === 2 && g.stats.minutes > 0 && g.stats.cut > 0 && g.stats.rapid > 0, 'stats: tools, cutting length, rapid length and a time estimate');
}

console.log('== the checker (for our programs and anyone\'s)');
{
  const r = vcarve(SHAPES.rect, { angle: 60, maxDepth: 3, res: 0.1, clear: { mode: 'endmill', dia: 3 } });
  const text = gcode(r.ops, { feed: 800, plunge: 250, rpm: 16000 }, POSTS.grbl).text;
  const limits = { bed: { x0: -1, y0: -1, x1: 25, y1: 15 }, maxDepth: 3.01 };
  const good1 = checkProgram(text, limits);
  ok(good1.ok && good1.stats.cuts > 100 && good1.stats.unit === 'mm' && Math.abs(good1.stats.minZ + 3) < 1e-6, 'our own program passes (millimeters, 3 mm deep, many cuts)', JSON.stringify(good1.issues));
  const keys = (t, l = limits) => checkProgram(t, l).issues.map((i) => i.key);
  ok(keys(text.replace(/ F\d+/g, '')).includes('nofeed'), 'no feed rate anywhere: flagged');
  ok(keys(text.replace(/^M3 S\d+$/gm, '')).includes('nospindle'), 'cutting with the spindle never started: flagged');
  ok(keys(text.replace(/^G0 Z2$/m, 'G0 Z-1')).includes('rapidcut') || keys(text.replace(/^(G1 Z0 F250)$/m, 'G0 Z-2\nG0 X30 Y30\n$1')).includes('rapidcut'), 'a rapid across the work below the top: flagged');
  ok(keys(text, { ...limits, bed: { x0: 0, y0: 0, x1: 10, y1: 5 } }).includes('outsidebed'), 'a move outside the bed: flagged');
  ok(keys(text, { ...limits, maxDepth: 2 }).includes('toodeep'), 'cutting deeper than the stock allows: flagged');
  ok(keys(text.replace(/^G21$/m, '')).includes('nounit') && keys(text.replace(/^M2$/m, '')).includes('noend'), 'no unit declared and no program end: flagged');
  ok(keys('G21\nM3 S1000\nG0 X0 Y0 Z5\nM2\n').includes('nocuts'), 'a program with no cuts: flagged');
  const inch = checkProgram('G20\nM3 S1000\nG0 X0 Y0 Z0.2\nG1 Z-0.1 F20\nG1 X2 F20\nM5\nM2\n', { bed: { x0: 0, y0: 0, x1: 100, y1: 100 }, maxDepth: 3 });
  ok(inch.ok && Math.abs(inch.stats.minZ + 2.54) < 1e-9 && inch.stats.unit === 'in', 'someone else\'s inch program: read in inches, depth converted to millimetres (0.1 in = 2.54 mm)', JSON.stringify(inch.issues));
}

console.log('== inlay: a pocket and a plug that fit (MW.51)');
{
  const row = (S2, y) => { const j = Math.round((y - S2.y0) / S2.res); return (i) => S2.z[j * S2.w + i]; };
  // the width along y = cy of the cells that satisfy `test` (mm)
  const width = (S2, y, test) => { const z = row(S2, y); let a = -1, b = -1; for (let i = 0; i < S2.w; i++) if (test(z(i))) { if (a < 0) a = i; b = i; } return (b - a) * S2.res; };
  for (const angle of [60, 90]) {
    const tanH = Math.tan((angle * Math.PI) / 360), disc = [circ(15, 360, 20, 20)];
    const r = inlay(disc, { angle, pocketDepth: 3, startDepth: 2.5, glueGap: 0.5, margin: 12, res: 0.1, clear: { mode: 'endmill', dia: 6, stepover: 0.7 } });
    ok(Math.abs(r.fit.inset - 2.5 * tanH) < 1e-3 && r.fit.gapGlue === 0.5 && r.fit.gapSaw === 2.5 && r.fit.seats && r.fit.plugDepth === 3.5, angle + '°: plug face moved in by startDepth × tan(half angle) = ' + (2.5 * tanH).toFixed(3) + ' mm; glue gap 0.5, saw gap 2.5', JSON.stringify(r.fit));
    const box = { x0: 0, y0: 0, x1: 40, y1: 40, res: 0.05 };
    const P = simulate(r.pocket.ops, box), G = simulate(r.plug.ops, box);
    const wp = width(P, 20, (z) => z < -0.02), wg = width(G, 20, (z) => z >= -2.5 + 0.0);   // the pocket's opening; the plug's width 2.5 mm below its face
    ok(Math.abs(wp - 30) < 0.15 && Math.abs(wg - wp) < 0.15, angle + '°: pocket opening ' + wp.toFixed(2) + ' mm = plug width 2.5 mm below its face ' + wg.toFixed(2) + ' mm (30 mm circle)');
    const wf = width(G, 20, (z) => z >= -0.05);
    ok(Math.abs(wf - (30 - 2 * 2.5 * tanH)) < 0.2, angle + '°: the plug face is ' + wf.toFixed(2) + ' mm (30 − 2 × ' + (2.5 * tanH).toFixed(3) + ')');
    const wz = width(P, 20, (z) => z <= -2.9), wp3 = 30 - 2 * 3 * tanH;
    ok(Math.abs(wz - wp3) < 0.25 || wp3 < 0, angle + '°: the pocket floor is ' + wz.toFixed(2) + ' mm, hand number ' + wp3.toFixed(2));
    const chk = (res) => checkProgram(gcode(res.ops, { feed: 800, plunge: 250, rpm: 16000 }, POSTS.grbl).parts, { maxDepth: 10 });
    ok(chk(r.pocket).ok && chk(r.plug).ok, angle + '°: both programs pass the G-code check', JSON.stringify([chk(r.pocket).issues, chk(r.plug).issues]));
    if (angle === 60) ok(Math.abs(r.plug.stats.maxDepth - 3.5) < 1e-9 && Math.abs(r.pocket.stats.maxDepth - 3) < 1e-9, 'pocket cut to 3 mm, plug to startDepth + 1 = 3.5 mm');
  }
  // the mirror: an L whose foot points right becomes one whose foot points left, in the same place
  const Lc = [[0, 0], [30, 0], [30, 8], [8, 8], [8, 30], [0, 30]];
  const m = inlay([Lc], { angle: 60, pocketDepth: 3, startDepth: 2.5, margin: 12, res: 0.1 });
  const fb = m.plug.stats.face;
  ok(Math.abs(fb.x0 - (1.443)) < 0.3 && Math.abs(fb.x1 - (30 - 1.443)) < 0.3 && m.plug.stats.mirror === 30, 'the plug is mirrored about the middle of the bounds (x → 30 − x), same bounds', JSON.stringify(fb));
  const Gm = simulate(m.plug.ops, { x0: -2, y0: -2, x1: 34, y1: 34, res: 0.1 }), zAt = (x, y) => Gm.z[Math.round((y + 2) / 0.1) * Gm.w + Math.round((x + 2) / 0.1)];
  ok(zAt(26, 20) >= -0.05 && zAt(4, 26) < -2 && zAt(4, 4) >= -0.05 && zAt(26, 4) >= -0.05, 'mirrored: the L\'s tall arm stands at the right (x = 26), not the left (x = 4); the foot runs along the bottom', [zAt(26, 20), zAt(4, 26), zAt(4, 4), zAt(26, 4)].join(' '));
  // the ring
  const ring = inlay([circ(15, 240, 20, 20), circ(8, 240, 20, 20)], { angle: 60, pocketDepth: 3, startDepth: 2.5, margin: 12, res: 0.1 });
  const Rp = simulate(ring.pocket.ops, { x0: 0, y0: 0, x1: 40, y1: 40, res: 0.1 }), Rg = simulate(ring.plug.ops, { x0: 0, y0: 0, x1: 40, y1: 40, res: 0.1 });
  const at2 = (S2, x, y) => S2.z[Math.round(y / S2.res) * S2.w + Math.round(x / S2.res)];
  ok(at2(Rp, 31.5, 20) < -2.5 && at2(Rp, 20, 20) === 0 && at2(Rg, 31.5, 20) >= -0.05 && at2(Rg, 20, 20) < -2.5, 'a ring: the pocket is a ring (the middle stands), the plug is a ring (the middle is cut away)');
  ok(checkProgram(gcode(ring.pocket.ops, { feed: 800, plunge: 250, rpm: 16000 }, POSTS.grbl).parts, { maxDepth: 10 }).ok && checkProgram(gcode(ring.plug.ops, { feed: 800, plunge: 250, rpm: 16000 }, POSTS.grbl).parts, { maxDepth: 10 }).ok, 'ring: both programs pass the G-code check');
  // refusals
  const key = (o2) => { try { inlay(disc15, { margin: 12, res: 0.2, ...o2 }); return null; } catch (e) { return e.key; } };
  const disc15 = [circ(15, 120, 20, 20)];
  ok(key({ pocketDepth: 3, startDepth: 4 }) === 'carve.err.inlay.bottom', 'start depth 4 in a pocket 3 deep: refused, the plug bottoms out');
  ok(key({ pocketDepth: 3, startDepth: 2.8, glueGap: 0.5 }) === 'carve.err.inlay.gap' && key({ glueGap: -1 }) === 'carve.err.inlay.glue', 'less glue room than the glue gap asked for, and a negative glue gap: refused');
  ok(key({ margin: 2 }) === 'carve.err.inlay.margin' && key({ angle: 2 }) === 'carve.err.inlay.angle', 'a margin too thin for the flank, an absurd bit angle: refused');
  ok(throws(() => inlay([], {}), 'carve.err.noshape'), 'no shape: refused');
  // a 1 mm neck between two blobs
  const neck = [[0, 0], [20, 0], [20, 9.5], [30, 9.5], [30, 0], [50, 0], [50, 20], [30, 20], [30, 10.5], [20, 10.5], [20, 20], [0, 20]];
  const nk = inlay([neck], { angle: 60, pocketDepth: 3, startDepth: 2.5, margin: 12, res: 0.1 });
  const w0 = nk.fit.warnings;
  ok(w0.length === 1 && w0[0].key === 'carve.warn.inlay.neck' && Math.abs(w0[0].x - 25) < 5 && Math.abs(w0[0].y - 10) < 1 && Math.abs(w0[0].w - 1) < 0.2, 'a 1 mm neck is named with a point and its width, the rest is planned', JSON.stringify(w0));
  ok(nk.pocket.ops.length && nk.plug.ops.length && inlay([SHAPES.rect[0].map((p) => [p[0] * 2, p[1] * 3])], { margin: 12, res: 0.2 }).fit.warnings.length === 0, 'both programs are still made; a plain rectangle has no neck (corners do not count)');
  // the other modes are what they were: the same call gives the same program
  const vc = vcarve(SHAPES.rect, { angle: 60, maxDepth: 3, res: 0.1 });
  ok(vc.ops[vc.ops.length - 1].tool.angle === 60 && vc.stats.maxDepth === 3 && vc.stats.deepest === -3, 'V-carve with a flat floor is unchanged (an inlay only calls it)');
}

console.log('== tiles (MW.97)');
{
  const { tileGrid, tileOps, tilePlan, registration, zipStore, zipRead } = C;
  const B = { x0: 0, y0: 0, x1: 800, y1: 250 };
  const g = tileGrid(B, { bedW: 300, bedH: 300, margin: 10, overlap: 0 });
  ok(g.cols === 3 && g.rows === 1 && g.tiles.map((t) => t.id).join() === 'A1,A2,A3' && g.tiles[1].x0 === 280 && g.tiles[2].x1 === 800, '800 x 250 on 300 x 300, margin 10: A1 A2 A3 from the left', JSON.stringify(g.tiles.map((t) => [t.id, t.x0, t.x1])));
  const g2 = tileGrid(B, { bedW: 300, bedH: 300, margin: 10, overlap: 20 });
  ok(g2.cols === 3 && g2.tiles[1].x0 === 260 && g2.tiles[2].x0 === 520 && g2.tiles[2].x1 === 800, 'overlap 20: the step is 260, still three', JSON.stringify(g2.tiles.map((t) => t.x0)));
  const g3 = tileGrid({ x0: 0, y0: 0, x1: 500, y1: 600 }, { bedW: 300, bedH: 300, margin: 10 });
  ok(g3.cols === 2 && g3.rows === 3 && g3.tiles[2].id === 'B1' && g3.tiles[5].id === 'C2', 'rows are letters from the bottom, columns numbers from the left');
  ok(tileGrid({ x0: 0, y0: 0, x1: 280, y1: 10 }, { bedW: 300, bedH: 300, margin: 10 }).tiles.length === 1, 'a job that just fits is one tile');
  const code = (b, o2) => { try { tileGrid(b, o2); return null; } catch (e) { return e.key + (e.count ? ':' + e.count : ''); } };
  ok(code(B, {}) === 'carve.err.tiles.nobed' && code(B, { bedW: 300 }) === 'carve.err.tiles.nobed', 'no table size: refused');
  ok(code(B, { bedW: 300, bedH: 300, margin: 145 }) === 'carve.err.tiles.small', 'usable under 20 mm: refused');
  ok(code(B, { bedW: 300, bedH: 300, margin: 10, overlap: 140 }) === 'carve.err.tiles.overlap', 'overlap of half the usable size or more: refused');
  ok(code({ x0: 0, y0: 0, x1: 4000, y1: 4000 }, { bedW: 300, bedH: 300, margin: 10 }) === 'carve.err.tiles.many:225', 'more than 100 tiles: refused with the number');
  // a segment with z, cut at the edge
  const R1 = { x0: 0, y0: 0, x1: 100, y1: 100, zx: 0, zy: 0 };
  const seg = tileOps([{ id: 'v', tool: { type: 'v', angle: 60 }, paths: [[[50, 50, -1], [150, 50, -3]]] }], R1).ops[0].paths;
  ok(seg.length === 1 && seg[0].length === 2 && Math.abs(seg[0][1][0] - 100) < 1e-9 && Math.abs(seg[0][1][2] + 2) < 1e-9, 'a segment leaving the tile ends at the edge with z interpolated (-2 at half way)', JSON.stringify(seg));
  const back = tileOps([{ id: 'v', tool: { type: 'v', angle: 60 }, paths: [[[10, 10, -1], [150, 10, -1], [150, 50, -1], [10, 50, -1]]] }], R1).ops[0].paths;
  ok(back.length === 2 && back[0][1][0] === 100 && back[1][0][0] === 100 && back[1][0][1] === 50 + 0 && back[1][1][0] === 10, 'a path that leaves and comes back becomes two paths');
  ok(tileOps([{ id: 'v', tool: {}, paths: [[[200, 0, -1], [300, 0, -1]]] }], R1).empty, 'nothing in the tile: marked empty, the op is dropped');
  // the re-zero and the post
  const tl = { x0: 280, y0: 0, x1: 560, y1: 250, zx: 270, zy: -10 };
  const mv = tileOps([{ id: 'v', tool: { type: 'v', angle: 60 }, paths: [[[300, 20, -1], [310, 20, -1]]] }], tl).ops[0].paths[0];
  ok(mv[0][0] === 30 && mv[0][1] === 30 && mv[1][0] === 40, 'points are moved so the table corner is the zero (margin kept)');
  // total length before and after (overlap 0)
  const big = vcarve([[[0, 0], [700, 0], [700, 40], [0, 40]]], { angle: 60, maxDepth: 3, res: 0.5 });
  const L = (ops) => ops.reduce((s, op) => s + op.paths.reduce((a, p) => a + C.pathLength(p), 0), 0);
  const plan = tilePlan(big.ops, { bedW: 300, bedH: 300, margin: 10, overlap: 0 });
  const sumL = plan.tiles.reduce((s, t) => s + L(t.ops), 0), whole = L(big.ops);
  ok(plan.tiles.length === 3 && Math.abs(sumL - whole) / whole < 1e-3, 'the cut length of the tiles adds up to the untiled job (0.1 %)', whole.toFixed(3) + ' vs ' + sumL.toFixed(3));
  // every tile passes the table check and starts paths at the plunge feed
  let allOk = true, plunges = true;
  for (const t of plan.tiles) {
    const gc = gcode(t.ops, { feed: 800, plunge: 250 }, POSTS.grbl), ck = checkProgram(gc.parts, { bed: { x0: 0, y0: 0, x1: 300, y1: 300 } });
    if (!ck.ok) { allOk = false; console.log(t.id, JSON.stringify(ck.issues.slice(0, 3))); }
    const mvs = parseGcode(gc.text);
    for (let i = 1; i < mvs.length; i++) if (mvs[i].g === 1 && mvs[i - 1].g === 0 && mvs[i].z !== null && mvs[i].z < 0 && mvs[i].f !== 250) plunges = false;
  }
  ok(allOk, 'each tile goes through the post and the check with the table as the bed: no "outside the table"');
  ok(plunges, 'every path start goes down at the plunge feed (F250), also at a tile edge');
  // empty tile
  const two = [{ id: 'e', tool: { type: 'v', angle: 60 }, paths: [[[0, 0, -1], [100, 0, -1]], [[700, 0, -1], [750, 0, -1]]] }];
  const pe = tilePlan(two, { bedW: 300, bedH: 300, margin: 10 });
  ok(pe.tiles.length === 3 && pe.empty === 1 && pe.tiles[1].empty && !pe.tiles[0].empty, 'a grid with a hole in the middle: one empty tile counted');
  // registration
  const pr = tilePlan(big.ops, { bedW: 300, bedH: 300, margin: 10, overlap: 0, holes: true, holeSpacing: 100, holeDepth: 2 });
  const d1 = pr.tiles[0].ops.find((o2) => o2.id === 'drill'), d2 = pr.tiles[1].ops.filter((o2) => o2.id === 'drill')[0];
  const xl = pr.tiles[1].x0;
  const board = (t, op, onx) => op.paths.map((p) => [p[0][0] + t.zx, p[0][1] + t.zy]).filter((q) => Math.abs(q[0] - onx) < 1e-6).map((q) => q.join(',')).sort().join(';');
  ok(d1 && d2 && board(pr.tiles[0], d1, xl) === board(pr.tiles[1], d2, xl) && board(pr.tiles[0], d1, xl).split(';').length >= 2, 'registration holes on the shared line are at the same board place in both tiles', board(pr.tiles[0], d1, xl));
  ok(d1.paths.every((p) => p[0][2] === -2), 'drilled to the depth asked for');
  ok(checkProgram(gcode(pr.tiles[1].ops, {}, POSTS.grbl).parts, { bed: { x0: 0, y0: 0, x1: 300, y1: 300 } }).ok, 'with holes the tile still passes the table check');
  ok(registration(tileGrid(B, { bedW: 300, bedH: 300, margin: 10 }), { spacing: 100 }).length === 2, 'two shared lines for three tiles in a row');
  ok(!tilePlan(big.ops, { bedW: 300, bedH: 300, margin: 10 }).tiles[0].ops.some((o2) => o2.id === 'drill'), 'registration is off unless asked for');
  // relief at the edge
  const img = { w: 50, h: 20, data: Float32Array.from({ length: 1000 }, (_, i) => Math.min(1, Math.abs((i % 50) - 25) / 12)) };
  const rl = relief(img, { width: 500, depth: 3, tool: { type: 'ball', dia: 3 }, stepover: 0.5, direction: 'x', rough: { tool: { type: 'flat', dia: 6 }, stepdown: 1.5, stepover: 0.5, leave: 0.3 } });
  const rp = tilePlan(rl.ops, { bedW: 300, bedH: 300, margin: 10 });
  ok(rp.tiles.length === 2 && rp.tiles.every((t) => t.ops.some((o2) => o2.id === 'rough') && t.ops.some((o2) => o2.id === 'finish')), 'relief 500 x 200: two tiles, rough and finish both cut in each');
  const simB = (ops, w, h) => simulate(ops, { x0: 0, y0: 0, x1: w, y1: h, res: 1 });
  const full = simB(rl.ops, 500, 200);
  let below = 0;
  for (const t of rp.tiles) {
    const st = simB(t.ops, 300, 300);
    for (let j = 0; j < st.h; j++) for (let i = 0; i < st.w; i++) {
      const X = Math.round(i * st.res + t.zx), Y = Math.round(j * st.res + t.zy);
      if (X < 0 || Y < 0 || X >= full.w || Y >= full.h) continue;
      if (i * st.res < 10 - 1e-6 || i * st.res > 10 + (t.x1 - t.x0) + 1e-6) continue;
      if (st.z[j * st.w + i] < full.z[Y * full.w + X] - 0.05) below++;
    }
  }
  ok(below === 0, 'the simulated block of each tile never goes below the untiled one', String(below));
  // the zip
  const zz = zipStore([{ name: 'a-A1.gcode', text: 'G21\nG0 X1\n' }, { name: 'tiles.txt', text: 'grid ü' }, { name: 'b.bin', bytes: new Uint8Array([0, 1, 2, 255]) }]);
  const back2 = zipRead(zz);
  ok(back2.length === 3 && back2[0].name === 'a-A1.gcode' && new TextDecoder().decode(back2[0].bytes) === 'G21\nG0 X1\n' && new TextDecoder().decode(back2[1].bytes) === 'grid ü' && back2[2].bytes.join() === '0,1,2,255', 'the zip reads back: names, text, bytes, CRC-32');
  ok(C.crc32(new TextEncoder().encode('123456789')) === 0xcbf43926, 'CRC-32 of "123456789" is cbf43926');
  // untiled output is not touched
  ok(gcode(big.ops, { feed: 800 }, POSTS.grbl).text === gcode(big.ops.map((o2) => ({ ...o2 })), { feed: 800 }, POSTS.grbl).text && !('tiles' in (big.stats || {})), 'tiles code does not change what gcode makes for an untiled job');
}

console.log('== a relief from a 3D model (MW.234)');
{
  const { readStl, readObj, readModel, modelMap, modelShade, adjustMap, qualityOf, QUALITY, readPng16, depthSamples, pngGreyAsync, adler32 } = C;
  const stlText = (tris) => 'solid t\n' + tris.map((t) => ' facet normal 0 0 0\n  outer loop\n' + t.map((v) => '   vertex ' + v.join(' ')).join('\n') + '\n  endloop\n endfacet').join('\n') + '\nendsolid t\n';
  const stlBin = (tris) => { const u = new Uint8Array(84 + 50 * tris.length), d = new DataView(u.buffer); u.set(new TextEncoder().encode('solid but binary')); d.setUint32(80, tris.length, true); tris.forEach((t, i) => t.flat().forEach((v, k) => d.setFloat32(84 + 50 * i + 12 + 4 * k, v, true))); return u; };
  // a square pyramid 20 x 20, 8 high, on its base (z = 0)
  const A = [0, 0, 0], B = [20, 0, 0], Cc = [20, 20, 0], D = [0, 20, 0], T = [10, 10, 8];
  const pyr = [[A, B, T], [B, Cc, T], [Cc, D, T], [D, A, T], [A, Cc, B], [A, D, Cc]];
  const mt = readStl(new TextEncoder().encode(stlText(pyr))), mb = readStl(stlBin(pyr));
  ok(mt.n === 6 && mb.n === 6, 'text and binary STL both read 6 triangles (a binary one that begins "solid" too)', mt.n + ' ' + mb.n);
  const a = modelMap(mt, { width: 20, cell: 0.1 }), b = modelMap(mb, { width: 20, cell: 0.1 });
  ok(a.w === 200 && a.h === 200 && a.data.every((v, i) => Math.abs(v - b.data[i]) < 1e-7), 'text and binary STL give the same map');
  const ideal = (i, j, w) => 1 - Math.max(Math.abs((i + 0.5) / w - 0.5), Math.abs((j + 0.5) / w - 0.5)) * 2;
  let worst = 0;
  for (let j = 0; j < a.h; j++) for (let i = 0; i < a.w; i++) worst = Math.max(worst, Math.abs(a.data[j * a.w + i] - ideal(i, j, a.w)));
  ok(worst < 1e-6 && a.size.z === 8 && a.size.x === 20, 'pyramid: every cell is the face height (largest error ' + worst.toExponential(1) + ')');
  // a hemisphere on a plate
  const dome = (R, plate, base, N = 48, M = 24) => {
    const P = (u, v) => { const th = (u * 2 * Math.PI) / N, ph = (v * Math.PI) / 2 / M; return [R * Math.cos(ph) * Math.cos(th), R * Math.cos(ph) * Math.sin(th), base + R * Math.sin(ph)]; };
    const out = [];
    for (let u = 0; u < N; u++) for (let v = 0; v < M; v++) { out.push([P(u, v), P(u + 1, v), P(u + 1, v + 1)]); out.push([P(u, v), P(u + 1, v + 1), P(u, v + 1)]); }
    const q = [[-plate, -plate], [plate, -plate], [plate, plate], [-plate, plate]];
    out.push([[...q[0], base], [...q[1], base], [...q[2], base]], [[...q[0], base], [...q[2], base], [...q[3], base]]);
    out.push([[...q[0], 0], [...q[2], 0], [...q[1], 0]], [[...q[0], 0], [...q[3], 0], [...q[2], 0]]);
    return out;
  };
  const md = readStl(stlBin(dome(10, 15, 2)));
  const s = modelMap(md, { width: 30, cell: 0.1 });
  let w2 = 0;
  for (let j = 0; j < s.h; j++) for (let i = 0; i < s.w; i++) {
    const x = ((i + 0.5) / s.w) * 30 - 15, y = 15 - ((j + 0.5) / s.h) * 30, r = Math.hypot(x, y);
    if (r > 9.5 && r < 10.2) continue;   // the steep rim, where one cell is many heights
    const want = 2 + (r < 10 ? Math.sqrt(100 - r * r) : 0), got = s.data[j * s.w + i] * 12;
    w2 = Math.max(w2, Math.abs(got - want));
  }
  ok(w2 < 0.1, 'dome on a plate: heights within one cell (0.1 mm), largest ' + w2.toFixed(3) + ' mm', w2);
  const mid = s.data[150 * s.w + 150], corner = s.data[5 * s.w + 5];
  ok(mid > 0.99 && Math.abs(corner - 2 / 12) < 1e-6, 'light in the middle, the plate darker', mid + ' ' + corner);
  // orientation
  const f = modelMap(md, { width: 30, cell: 0.1, view: 'front' });
  ok(f.size.x === 30 && Math.abs(f.size.y - 12) < 1e-5 && f.size.z === 30 && f.h === Math.round((f.w * 12) / 30), 'Front: 30 across, 12 up: the side view', JSON.stringify(f.size));
  ok(f.data[2 * f.w + 3] === 0 && f.data[2 * f.w + (f.w >> 1)] > 0, 'Front: nothing beside the top of the dome (floor), the dome in the middle');
  const turned = modelMap(md, { width: 30, cell: 0.1, rx: -90 });
  ok(turned.data.length === f.data.length && turned.data.every((v, i) => Math.abs(v - f.data[i]) < 1e-5), 'a typed turn of -90 about X is the Front view');
  const mark = readStl(stlBin([[[0, 0, 0], [10, 0, 0], [10, 1, 5]], [[0, 0, 0], [10, 1, 5], [0, 1, 0]]]));
  const hi = (o) => { const m = modelMap(mark, { width: 10, ...o }); let bi = 0; for (let i = 1; i < m.data.length; i++) if (m.data[i] > m.data[bi]) bi = i; return [(bi % m.w) / m.w > 0.5, Math.floor(bi / m.w) / m.h < 0.5]; };
  ok(hi({})[0] === true && hi({ rz: 180 })[0] === false, 'a turn of 180 about Z moves the high corner to the other side');
  // MW.639: triangles handed by a host ({ format: 'drawing', n, pos: Float64Array }) give the same map as the same model read from STL
  const handed = { format: 'drawing', n: pyr.length, pos: Float64Array.from(pyr.flat(2)) };
  const hm = modelMap(handed, { width: 20, cell: 0.1 }), hs = modelShade(handed, { width: 20, cell: 0.1 });
  ok(hm.w === a.w && hm.h === a.h && hm.data.every((v, i) => v === a.data[i]) && hs.w > 8, 'MW.639: a model handed over as triangles by the host gives the same map as the STL');
  // slivers: a 20 x 20 sheet cut into 2000 thin strips and a fan of needles leaves no holes
  const slivers = [];
  for (let k = 0; k < 2000; k++) { const x0 = k * 0.01, x1 = (k + 1) * 0.01; slivers.push([[x0, 0, 1], [x1, 0, 1], [x1, 20, 1]], [[x0, 0, 1], [x1, 20, 1], [x0, 20, 1]]); }
  const fan = [];
  for (let k = 0; k < 1000; k++) { const p = (q) => [q < 0.5 ? q * 40 : 20, q < 0.5 ? 20 : 20 - (q - 0.5) * 40, 1]; fan.push([[0, 0, 1], p((k + 1) / 1000), p(k / 1000)]); }
  const flat = (m) => m.data.every((v) => v === 1);
  ok(flat(modelMap({ n: slivers.length, pos: Float64Array.from(slivers.flat(2)) }, { width: 20 })) && flat(modelMap({ n: fan.length, pos: Float64Array.from(fan.flat(2)) }, { width: 20 })), 'slivers and needles: no holes in the map');
  // OBJ
  const obj = '# a pyramid\n' + [A, B, Cc, D, T].map((v) => 'v ' + v.join(' ')).join('\n') + '\nvn 0 0 1\nf 1//1 2//1 5//1\nf 2/1 3/1 5/1\nf -3 -2 -1\nf 4 1 5\nf 1 4 3 2 # base\n';
  const mo = readModel('p.OBJ', new TextEncoder().encode(obj));
  const o = modelMap(mo, { width: 20, cell: 0.1 });
  ok(mo.format === 'obj' && mo.n === 6 && o.data.every((v, i) => Math.abs(v - a.data[i]) < 1e-6), 'OBJ with slashes, counting back and a four-cornered face gives the same map', String(mo.n));
  ok(throws(() => readStl(new Uint8Array(40)), 'carve.err.model') && throws(() => readObj('v 0 0 0\n'), 'carve.err.model.empty') && throws(() => modelMap(readStl(stlBin([[[0, 0, 0], [0, 1, 0], [0, 0, 1]]])), {}), 'carve.err.model.flat'), 'not a model, no faces, edge on: said in words');
  ok(modelShade(md, {}).rgba.some((v) => v > 100), 'the small shaded picture has a model in it');
  // adjustments
  const img = { w: 5, h: 1, data: Float32Array.from([0, 0.25, 0.5, 0.75, 1]) };
  const same = adjustMap(img, { invert: true });
  ok(same.image === img && same.invert === true, 'nothing set: the picture is untouched and Invert is left as it was');
  const close = (x, y) => y.every((v, i) => Math.abs(x[i] - v) < 1e-6);
  ok(close(adjustMap(img, { black: 25, white: 75 }).image.data, [0, 0, 0.5, 1, 1]), 'levels: black 25, white 75');
  ok(close(adjustMap(img, { gamma: 2 }).image.data, [0, 0.5, Math.SQRT1_2, Math.sqrt(0.75), 1]), 'gamma 2 lifts the middle');
  const inv = adjustMap(img, { invert: true, gamma: 2 });
  ok(inv.invert === false && close(inv.image.data, [1, Math.sqrt(0.75), Math.SQRT1_2, 0.5, 0]), 'invert, then gamma');
  ok(throws(() => adjustMap(img, { black: 60, white: 50 }), 'carve.err.levels'), 'white not above black: refused');
  const spike = { w: 21, h: 21, data: new Float32Array(441) }; spike.data[10 * 21 + 10] = 1;
  const sm = adjustMap(spike, { smooth: 0.4, cell: 0.1 }).image.data;
  let sum = 0, far = 0; for (let i = 0; i < 441; i++) { sum += sm[i]; if (sm[i] > 1e-9) far = Math.max(far, Math.abs((i % 21) - 10)); }
  ok(Math.abs(sum - 1) < 1e-5 && far === 4 && sm[10 * 21 + 10] < 0.1, 'smoothing 0.4 mm on 0.1 mm cells spreads a spike 4 cells and keeps its volume', sum + ' ' + far);
  const hf = heightField(s, { width: 30, depth: 6 });
  ok(Math.abs(hf.z[(hf.h / 2) * hf.w + hf.w / 2]) < 0.05 && Math.abs(hf.z[0] + 6 * (1 - 2 / 12)) < 1e-5, 'depth range: 6 mm deep, the dome top stays at 0 and the plate is 5 mm down');
  const d16 = depthSamples(hf, 6, 16);
  ok(d16[150 * hf.w + 150] > d16[5 * hf.w + 5] && new Set(d16).size > 1000, '16-bit map: center above the rim, far more than 256 levels', String(new Set(d16).size));
  // quality
  const dm = { w: 400, h: 400, data: new Float32Array(160000).fill(0.5) };
  const lines = ['draft', 'normal', 'fine'].map((q) => relief(dm, { width: 40, depth: 3, tool: { type: 'ball', dia: 4 }, stepover: QUALITY[q] / 100, rough: null }).stats);
  ok(lines[0].finishLines < lines[1].finishLines && lines[1].finishLines < lines[2].finishLines && Math.abs(lines[0].stepover - 0.8) < 1e-9, 'Draft, Normal, Fine: 20, 10, 5 percent of the bit, more lines each', lines.map((l) => l.finishLines).join());
  ok(qualityOf(20) === 'draft' && qualityOf('10') === 'normal' && qualityOf(5) === 'fine' && qualityOf(12) === 'custom', 'a typed spacing reads Custom');
  // 16-bit PNG read back, and all five filters
  const vals = Uint16Array.from({ length: 300 * 7 }, (_, i) => (i * 131) % 65536);
  const p16 = await readPng16(await pngGreyAsync(300, 7, vals, 16));
  ok(p16 && p16.w === 300 && p16.data.every((v, i) => Math.round(v * 65535) === vals[i]), 'a 16-bit PNG reads back with all its levels');
  ok((await readPng16(await pngGreyAsync(3, 3, new Uint8Array(9), 8))) === null, 'an 8-bit PNG is left to the browser');
  const zlib = await import('node:zlib');
  const W = 9, H = 5, rows = Array.from({ length: H }, (_, j) => Uint8Array.from({ length: 2 * W }, (_, i) => (i * 37 + j * 91 + i * j * 13) & 255));
  const paeth = (x, y, z) => { const q = x + y - z, pa = Math.abs(q - x), pb = Math.abs(q - y), pc = Math.abs(q - z); return pa <= pb && pa <= pc ? x : pb <= pc ? y : z; };
  const raw = Buffer.concat(rows.map((r, j) => { const up = j ? rows[j - 1] : new Uint8Array(2 * W), f = j % 5; return Buffer.from([f, ...Array.from(r, (v, i) => { const l = i >= 2 ? r[i - 2] : 0, c = i >= 2 ? up[i - 2] : 0; return (v - [0, l, up[i], (l + up[i]) >> 1, paeth(l, up[i], c)][f]) & 255; })]); }));
  const chunk = (type, data) => { const o2 = Buffer.alloc(12 + data.length); o2.writeUInt32BE(data.length, 0); o2.write(type, 4); data.copy(o2, 8); o2.writeUInt32BE(C.crc32(o2.subarray(4, 8 + data.length)), 8 + data.length); return o2; };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 16;
  const filtered = await readPng16(new Uint8Array(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])));
  ok(filtered.data.every((v, i) => Math.round(v * 65535) === ((rows[Math.floor(i / W)][2 * (i % W)] << 8) | rows[Math.floor(i / W)][2 * (i % W) + 1])), 'all five PNG filters are undone');
}

console.log('== MW.426 texture: patterns of tool marks inside an outline');
{
  const { texture, PATTERNS } = C;
  const rect = [[0, 0], [200, 0], [200, 100], [0, 100]], isl = circ(20, 120, 100, 50);
  const loops = [rect, isl];
  const ball = { type: 'ball', dia: 6 };
  const dist = (x, y) => { let b = Infinity; for (const l of loops) for (let i = 0; i < l.length; i++) { const a = l[i], c = l[(i + 1) % l.length], dx = c[0] - a[0], dy = c[1] - a[1], L2 = dx * dx + dy * dy; let t = ((x - a[0]) * dx + (y - a[1]) * dy) / L2; t = Math.max(0, Math.min(1, t)); b = Math.min(b, Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy)); } return b; };
  const base = { depth: 1, spacing: 8, angle: 30, irregularity: 60, seed: 7, tool: ball };
  for (const pattern of PATTERNS) {
    const r = texture(loops, { ...base, pattern }), P = r.ops[0].paths;
    let inO = true, deep = 0, inIsland = 0, tooClose = 0;
    for (const p of P) for (const q of p) { if (q[0] < 3 || q[0] > 197 || q[1] < 3 || q[1] > 97) inO = false; if (Math.hypot(q[0] - 100, q[1] - 50) < 20 + 3 - 1e-3) inIsland++; if (dist(q[0], q[1]) < 3 - 1e-3) tooClose++; deep = Math.max(deep, -q[2]); }
    ok(P.length > 5 && inO && !inIsland && !tooClose, pattern + ': points inside the outline less the bit radius, none in the island (paths ' + P.length + ')', inIsland + ' ' + tooClose);
    ok(Math.abs(deep - 1) < 1e-9 && P.every((p) => p.every((q) => q[2] <= 0 && q[2] >= -1 - 1e-9)), pattern + ': deepest exactly the depth, never over');
    const again = texture(loops, { ...base, pattern }), other = texture(loops, { ...base, pattern, seed: 8 });
    ok(JSON.stringify(again.ops[0].paths) === JSON.stringify(r.ops[0].paths), pattern + ': same seed, same paths');
    if (pattern !== 'crosshatch') ok(JSON.stringify(other.ops[0].paths) !== JSON.stringify(r.ops[0].paths), pattern + ': another seed, other paths');
    const wide = texture(loops, { ...base, pattern, spacing: 16 });
    ok(wide.stats.paths < r.stats.paths, pattern + ': a wider spacing makes fewer paths (' + r.stats.paths + ' → ' + wide.stats.paths + ')');
  }
  const sc = texture(loops, { ...base, pattern: 'scallops', irregularity: 0 });
  const S = simulate(sc.ops, { x0: -2, y0: -2, x1: 202, y1: 102, res: 1 });
  let cutIsl = 0, cutRect = 0; for (let j = 0; j < S.h; j++) for (let i = 0; i < S.w; i++) { const x = S.x0 + i * S.res, y = S.y0 + j * S.res; if (S.z[j * S.w + i] < -1e-6) { if (Math.hypot(x - 100, y - 50) < 20) cutIsl++; if (x < -0.01 || x > 200.01 || y < -0.01 || y > 100.01) cutRect++; } }
  ok(cutRect === 0 && cutIsl === 0, 'scallops cut into the block: nothing in the island, nothing outside the outline', cutRect + ' ' + cutIsl);
  ok(sc.ops[0].paths.some((p) => p.length > 3 && p[0][2] === 0 || p[0][2] > -0.2), 'a scoop goes down, along and up (it starts shallow)');
  const v = texture([rect], { ...base, pattern: 'crosshatch', tool: { type: 'v', angle: 90 } });
  ok(v.stats.margin > 0.99 && v.stats.margin < 1.01 && v.ops[0].paths.every((p) => p.every((q) => q[0] >= 0.99 && q[0] <= 199.01 && q[1] >= 0.99 && q[1] <= 99.01)), 'V-bit 90°: the margin is the width at the largest depth (1 mm)');
  const rp = texture([rect], { ...base, pattern: 'ripples', irregularity: 0, center: [50, 50] });
  const dd = (p) => { const q = p[Math.floor(p.length / 2)]; return [Math.hypot(q[0] - 50, q[1] - 50), -q[2]]; };
  const ds = rp.ops[0].paths.map(dd).sort((a, b) => a[0] - b[0]);
  ok(ds.length > 3 && ds[0][1] > ds[ds.length - 1][1], 'ripples round a chosen point fade outward (' + ds[0][1].toFixed(2) + ' → ' + ds[ds.length - 1][1].toFixed(2) + ')');
  ok(throws(() => texture([], base), 'carve.err.noshape') && throws(() => texture(loops, { ...base, spacing: 0.01 }), 'carve.err.texture.spacing') && throws(() => texture(loops, { ...base, pattern: 'x' }), 'carve.err.texture.pattern'), 'errors are codes');
  ok(throws(() => texture([rect], { ...base, pattern: 'crosshatch', spacing: 0.2, maxPoints: 1000 }), 'carve.err.texture.big'), 'a very long job is stopped with a code, before it is made');
  ok(throws(() => texture([[[0, 0], [4, 0], [4, 4], [0, 4]]], base), 'carve.err.texture.empty'), 'an outline smaller than the bit gives an error code, not an empty job');
  // the program
  const small = texture([[[0, 0], [60, 0], [60, 40], [0, 40]]], { ...base, pattern: 'hammered', irregularity: 60 });
  const g = gcode(small.ops, { feed: 800, plunge: 250, rpm: 16000, name: 'Texture' }, POSTS.grbl), c = checkProgram(g.text, { maxDepth: 1.01 }), pm = parseGcode(g.text);
  ok(c.ok && Math.abs(Math.min(...pm.filter((m) => m.z !== null).map((m) => m.z)) + 1) < 1e-6, 'G-code of a small job: the check passes and the deepest Z is the depth', JSON.stringify(c.issues));
  ok(JSON.stringify(rp.ops[0].paths).length > 100 && !/NaN/.test(g.text), 'no NaN in the program');
}

console.log('== MW.506 3D view of the carved block');
{
  const r = vcarve(SHAPES.rect, { angle: 60, maxDepth: 3, res: 0.1, clear: { mode: 'endmill', dia: 3 } });
  const S = simulate(r.ops, { x0: -3, y0: -3, x1: 23, y1: 13, res: 0.25 });
  const { viewQuads, stepFor, exagFor, clampView } = C;
  const step = stepFor(S, 2000), v = viewQuads(S, { step, width: 400, height: 300, depth: 3, exag: exagFor(S, 3) });
  ok(v.quads.length === v.cols * v.rows && v.quads.length > 0 && v.quads.length <= 2600, 'the view has about the cells asked for (' + v.quads.length + ', step ' + step + ')');
  ok(v.quads.every((q) => q.p.every(Number.isFinite) && q.c.every((c) => c >= 0 && c <= 255)), 'every corner and colour is a finite number in range');
  ok(v.quads.every((q, i, a) => !i || a[i - 1].d <= q.d), 'quads are sorted far to near');
  const turned = viewQuads(S, { step, width: 400, height: 300, depth: 3, yaw: 1.2 });
  ok(JSON.stringify(turned.quads[0].p) !== JSON.stringify(viewQuads(S, { step, width: 400, height: 300, depth: 3 }).quads[0].p), 'turning changes where the quads fall');
  const near = viewQuads(S, { step, width: 400, height: 300, depth: 3, zoom: 2 }), xs = (q) => q.quads.flatMap((a) => [a.p[0], a.p[2]]);
  ok(Math.max(...xs(near)) - Math.min(...xs(near)) > 1.9 * (Math.max(...xs(v)) - Math.min(...xs(v))) - 1, 'zoom 2 makes it twice as wide');
  const colours = new Set(v.quads.map((q) => q.c.join())); ok(colours.size > 6, 'the grooves are lit differently from the flat top (' + colours.size + ' colours)');
  ok(stepFor({ w: 90, h: 90 }, 9000) === 1 && stepFor({ w: 1000, h: 1000 }, 9000) === 11, 'a large field is drawn at a reduced step');
  const c = clampView({ yaw: NaN, pitch: 9, zoom: 99 }); ok(c.pitch <= Math.PI / 2 && c.zoom === 8 && Number.isFinite(c.yaw), 'a view is clamped');
  ok(viewQuads({ w: 1, h: 1, res: 1, z: new Float32Array(1) }).quads.length === 0, 'a field too small to draw gives no quads');
}

console.log('== MW.506 several cuts in one job');
{
  const { newCut, cutRecord, cutsFromKept, moveCut, cutDepth, cutBit, shapeQuery, idsSpec, cleanShapes, cleanRecord, cleanKept } = C;
  const rect = [[0, 0], [40, 0], [40, 20], [0, 20]];
  const S0 = { mode: 'vcarve', angle: 60, maxDepth: 2, clear: 'none', clearDia: 6, clearStep: 60, ridgeTol: 0.15, engDepth: 1, engPass: 0.5, engTool: 'ball', relDia: 2, txDepth: 1 };
  const cutA = newCut(S0, 'Letters', 'layer:TEXT'), cutB = newCut({ ...S0, mode: 'engrave' }, 'Frame', 'ids:3,7,12');
  ok(cutA.kind === 'vcarve' && cutB.kind === 'engrave' && cutDepth(cutA) === 2 && cutDepth(cutB) === 1, 'a cut keeps its kind and depth');
  ok(cutBit(cutA).type === 'v' && cutBit(cutB).type === 'ball' && cutBit(cutB).dia === 2, 'a cut has its own bit');
  const ra = vcarve([rect], { angle: 60, maxDepth: 2, res: 0.1, clear: { mode: 'none' } });
  const loop2 = [[60, 0], [100, 0], [100, 20], [60, 20]];
  const eb = engrave([{ pts: loop2, closed: true }], { depth: 1, passDepth: 0.5, tool: { type: 'ball', dia: 2 } });
  const ops = [...ra.ops, ...eb.ops], box = { x0: -2, y0: -2, x1: 102, y1: 22, res: 0.25 };
  const both = simulate(ops, box), onlyA = simulate(ra.ops, box), onlyB = simulate(eb.ops, box);
  const zmin = (Sx, x0, x1) => { let m = 0; for (let j = 0; j < Sx.h; j++) for (let i = 0; i < Sx.w; i++) { const x = Sx.x0 + i * Sx.res; if (x >= x0 && x <= x1) m = Math.min(m, Sx.z[j * Sx.w + i]); } return m; };
  ok(zmin(both, -2, 45) <= -1.8 && zmin(both, -2, 45) >= -2.05, 'the deepest Z of the V-carve cut in the joined block is about its depth (' + zmin(both, -2, 45).toFixed(2) + ')');
  ok(Math.abs(zmin(both, 55, 102) + 1) < 0.1, 'the deepest Z of the engrave cut in the joined block is its depth (' + zmin(both, 55, 102).toFixed(2) + ')');
  ok(zmin(onlyA, 55, 102) === 0 && zmin(onlyB, -2, 45) === 0, 'one cut alone leaves the other\'s place untouched (what the view shows when a cut is chosen)');
  const bc = { park: true, pause: true, probe: false, plate: 0, skipFirst: true };
  const g = gcode(ops.map((o, i) => ({ ...o, name: o.id + i })), { feed: 800, plunge: 250, rpm: 12000, name: 'Job', bitChange: bc }, POSTS.grbl);
  ok(g.stats.changes === ops.length - 1 && g.stats.tools === ops.length, 'one program with a bit change between operations (' + g.stats.changes + ')');
  ok(g.text.indexOf('vcarve') > 0 && g.text.indexOf('vcarve') < g.text.indexOf('engrave'), 'the cuts are in list order');
  ok(checkProgram(g.parts, { maxDepth: 2.01 }).ok, 'the check reads the whole program and passes');
  const list = [cutA, cutB], recs = list.map((c, k) => cutRecord('jabc', list, k).record);
  ok(recs.every((r) => JSON.stringify(r).length < 2000 && r.relief.length <= 40), 'each kept record is small');
  const kept = cleanKept(recs.map((r) => cleanRecord(JSON.parse(JSON.stringify(r)))));
  const back = cutsFromKept(kept);
  ok(back && back.jobId === 'jabc' && back.cuts.length === 2 && back.cuts[0].name === 'Letters' && back.cuts[1].kind === 'engrave' && back.cuts[1].shapes === 'ids:3,7,12' && back.cuts[0].shapes === 'layer:TEXT', 'the list comes back in order with names, kinds and shapes');
  ok(back.cuts[0].settings.angle === 60 && back.cuts[0].settings.maxDepth === 2 && back.cuts[1].settings.engDepth === 1 && back.cuts[1].settings.engTool === 'ball', 'and with each cut\'s own settings');
  ok(cutsFromKept(cleanKept([...recs].reverse().map((r) => cleanRecord(r)))).cuts[0].name === 'Letters', 'order comes from the record, not from the lines');
  ok(cutsFromKept([{ relief: 'r1', name: 'x', settings: { relWidth: 5 }, n: 1 }]) === null, 'a relief is not a cut');
  const mv = moveCut(list, 0, 1); ok(mv[0].name === 'Frame' && mv[1].name === 'Letters' && moveCut(list, 0, -1)[0].name === 'Letters', 'reorder moves a cut and stays in range');
  ok(idsSpec([5, 2, 2, 9]) === 'ids:2,5,9' && idsSpec([]) === null && idsSpec(Array.from({ length: 60 }, (_, i) => 1000 + i)) === null, 'a selection becomes a short text, or none when it will not fit');
  ok(shapeQuery('ids:2,5').ids.join() === '2,5' && shapeQuery('layer:A').layers.has('A') && Object.keys(shapeQuery('zzz')).length === 0 && cleanShapes('layer:') === 'all', 'shape texts read back safely');
}

console.log((bad ? 'FAILED ' : 'passed ') + good + ' / ' + (good + bad));
process.exit(bad ? 1 : 0);
