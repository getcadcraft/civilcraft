/* SPDX-License-Identifier: Apache-2.0 */
/**
 * post.js — the toolpaths as G-code, through a post-processor you can edit (lib/carve). DOM-free.
 *   POSTS                     the built-in posts: grbl, linuxcnc, mach3, fanuc (generic dialects: check the first run on your machine)
 *   cleanPost(o)              an untrusted post (a file, the panel) → a safe one
 *   gcode(ops, job, post)     → { text, lines, parts, stats }   (parts: the same text in 50,000-line slices, for a program past one string; PERF.26)
 *     job  = { unit: 'mm' | 'in', safeZ (10), clearZ (2), feed (XY, mm/min), plunge (mm/min), rpm, name }, each op may carry its own feed / plunge / rpm / number / name
 *     post = { id, name, header[], toolChange[], spindleOn, spindleOff, footer[], comment: 'paren' | 'semi' | 'none', decimals, lineNumbers, modal }
 *   The text lines of a post are templates with {rpm} {tool} {name} {safe} {feed} {unit}; {safe} is the safe Z in the job's unit.
 *   parseGcode(text) → [{ line, g, x, y, z, f, s, raw }]  the moves back out of a program (modal words filled in): what the checker and the tests read.
 */
// MW.109 touch-plate lines (the `probe` field), written from the controllers' published G-code references, not from any program's output:
//   GRBL      G38.2 (straight probe, alarm if no contact) and G10 L20 P0 (set the work offset of the active system so the current position reads Z = plate):
//             https://github.com/gnea/grbl/wiki/Grbl-v1.1-Commands  (G-code section: G38.2, G10 L20)
//   LinuxCNC  G38.2 and G10 L20 P0 (P0 = the coordinate system now in use): https://linuxcnc.org/docs/html/gcode/g-code.html  (G38, G10)
//   Mach3     G31 (straight probe, stops on the probe input) and G92 (an offset: cleared with G92.1 at the program end): the Mach3 G-code reference
//   Fanuc style: none of ours (probe cycles differ per control and option): the person types their own.
// The probe moves are relative to where the bit stands, so they sit between G91 and G90.
export const POSTS = {
  // i18n-ignore: post names are read by id (post.name.<id>) in main.js; the toolChange lines are G-code text written into the file
  grbl: { id: 'grbl', name: 'GRBL (hobby routers and lasers)', header: ['G21', 'G90', 'G17', 'G94'], toolChange: ['M5', 'M0 (Change to {name}, then press resume)'], spindleOn: 'M3 S{rpm}', spindleOff: 'M5', footer: ['M5', 'G0 Z{safe}', 'G0 X0 Y0', 'M2'], probe: ['G91', 'G38.2 Z-{dist} F{pfeed}', 'G90', 'G10 L20 P0 Z{plate}'], comment: 'paren', decimals: 3, lineNumbers: false, modal: true },
  linuxcnc: { id: 'linuxcnc', name: 'LinuxCNC', header: ['G21', 'G90', 'G17', 'G94', 'G54'], toolChange: ['M5', 'T{tool} M6', 'G43 H{tool}'], spindleOn: 'M3 S{rpm}', spindleOff: 'M5', footer: ['M5', 'G0 Z{safe}', 'M2'], probe: ['G91', 'G38.2 Z-{dist} F{pfeed}', 'G90', 'G10 L20 P0 Z{plate}'], comment: 'paren', decimals: 4, lineNumbers: false, modal: true },
  mach3: { id: 'mach3', name: 'Mach3', header: ['G21', 'G90', 'G17', 'G94', 'G54'], toolChange: ['M5', 'T{tool} M6'], spindleOn: 'M3 S{rpm}', spindleOff: 'M5', footer: ['M5', 'G0 Z{safe}', 'M30'], probe: ['G91', 'G31 Z-{dist} F{pfeed}', 'G90', 'G92 Z{plate}'], comment: 'paren', decimals: 4, lineNumbers: false, modal: true },
  // i18n-ignore: stored dialect name, shown through post.name.fanuc in main.js
  fanuc: { id: 'fanuc', name: 'Fanuc style', header: ['G21 G90 G17 G94 G80 G40 G49', 'G54'], toolChange: ['M5', 'T{tool} M6', 'G43 H{tool} Z{safe}'], spindleOn: 'M3 S{rpm}', spindleOff: 'M5', footer: ['M5', 'G91 G28 Z0', 'G90', 'M30'], probe: [], comment: 'paren', decimals: 3, lineNumbers: true, modal: true },
};
const line = (s, n = 200) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, n);
export function cleanPost(o) {
  const base = POSTS[o && o.id] || POSTS.grbl;
  const arr = (v, d) => (Array.isArray(v) ? v.slice(0, 40).map((x) => line(x)) : d.slice());
  return {
    id: /^[a-z0-9_-]{1,24}$/i.test(String(o && o.id)) ? String(o.id) : base.id, name: line((o && o.name) || base.name, 60),
    header: arr(o && o.header, base.header), toolChange: arr(o && o.toolChange, base.toolChange), footer: arr(o && o.footer, base.footer), probe: arr(o && o.probe, base.probe || []),
    spindleOn: line((o && o.spindleOn) ?? base.spindleOn), spindleOff: line((o && o.spindleOff) ?? base.spindleOff),
    comment: ['paren', 'semi', 'none'].includes(o && o.comment) ? o.comment : base.comment,
    decimals: Number.isInteger(o && o.decimals) && o.decimals >= 1 && o.decimals <= 6 ? o.decimals : base.decimals,
    lineNumbers: !!(o && o.lineNumbers !== undefined ? o.lineNumbers : base.lineNumbers), modal: o && o.modal !== undefined ? !!o.modal : base.modal,
  };
}

/** MW.109: the bit-change settings of a job, cleaned: { on, park, parkX, parkY, pause, probe, plate (mm), probeFeed, probeDist, skipFirst }. `on` is false when no tick is on. */
export function cleanBitChange(o) {
  const b = o && typeof o === 'object' ? o : {}, n = (v, d, lo, hi) => (v !== '' && v !== null && v !== undefined && Number.isFinite(Number(v)) && Number(v) >= lo && Number(v) <= hi ? Number(v) : d);
  const plate = n(b.plate, 0, 0, 200), probe = !!b.probe && plate > 0;
  const r = { park: !!b.park, parkX: n(b.parkX, 0, -100000, 100000), parkY: n(b.parkY, 0, -100000, 100000), pause: !!b.pause, probe, plate, probeFeed: n(b.probeFeed, 100, 1, 1000), probeDist: n(b.probeDist, 25, 0.1, 100), skipFirst: b.skipFirst === undefined ? true : !!b.skipFirst };
  r.on = r.park || r.pause || r.probe;
  return r;
}

export function gcode(ops, job = {}, postIn = POSTS.grbl) {
  const post = cleanPost(postIn), bc = cleanBitChange(job.bitChange);
  const probeOn = bc.probe && post.probe.length > 0;
  const inch = job.unit === 'in', k = inch ? 1 / 25.4 : 1;
  const safe = Number(job.safeZ) > 0 ? Number(job.safeZ) : 10, clear = Number(job.clearZ) >= 0 ? Number(job.clearZ) : 2;
  const feedDef = Number(job.feed) > 0 ? Number(job.feed) : 1000, plungeDef = Number(job.plunge) > 0 ? Number(job.plunge) : 300, rpmDef = Number(job.rpm) > 0 ? Number(job.rpm) : 12000;
  const out = [];
  let no = 10;
  const fmt = (v) => { const t = (v * k).toFixed(post.decimals); return t.replace(/\.?0+$/, '') || '0'; };
  const emit = (s) => { if (!s) return; out.push(post.lineNumbers ? 'N' + (no += 10) + ' ' + s : s); };
  const note = (s) => { const t = line(s, 120).replace(/[()]/g, ''); if (post.comment === 'paren') emit('(' + t + ')'); else if (post.comment === 'semi') emit('; ' + t); };
  const num2 = (v) => { const t = (v * k).toFixed(inch ? 2 : 0); return inch ? t.replace(/\.?0+$/, '') || '0' : t; };   // the probe feed: whole mm/min, or inches/min with two places
  const sub = (tpl, v) => line(tpl).replace(/\{(rpm|tool|name|safe|feed|unit|dist|pfeed|plate)\}/g, (_, key) => (key === 'safe' ? fmt(safe) : key === 'unit' ? (inch ? 'in' : 'mm') : key === 'dist' ? fmt(bc.probeDist) : key === 'plate' ? fmt(bc.plate) : key === 'pfeed' ? num2(bc.probeFeed) : String(v[key] ?? '')));
  if (post.lineNumbers) out.push('%', 'O0001');
  note(job.name || 'Carving');
  for (const l of post.header) emit(sub(l, {}).replace(/\bG2[01]\b/g, inch ? 'G20' : 'G21'));
  let last = { g: null, x: null, y: null, z: null, f: null };
  const move = (g, x, y, z, f) => {
    const w = [];
    if (!post.modal || last.g !== g) w.push('G' + g);
    if (x !== null && (!post.modal || last.x !== fmt(x))) w.push('X' + fmt(x));
    if (y !== null && (!post.modal || last.y !== fmt(y))) w.push('Y' + fmt(y));
    if (z !== null && (!post.modal || last.z !== fmt(z))) w.push('Z' + fmt(z));
    if (g === 1 && f !== null && (!post.modal || last.f !== String(Math.round(f * k)))) w.push('F' + Math.round(f * k));
    if (w.length === (w[0] === 'G' + g ? 1 : 0)) return;
    emit(w.join(' '));
    last = { g, x: x !== null ? fmt(x) : last.x, y: y !== null ? fmt(y) : last.y, z: z !== null ? fmt(z) : last.z, f: g === 1 && f !== null ? String(Math.round(f * k)) : last.f };
  };
  let changes = 0, opsDone = 0;
  let length = 0, rapidLen = 0, cutLen = 0, time = 0, toolNo = 0, moves = 0;
  let pos = [0, 0, safe];
  const goto = (g, x, y, z, f) => { const d = Math.hypot(x - pos[0], y - pos[1], z - pos[2]); if (g === 0) { rapidLen += d; time += d / 5000; } else { cutLen += d; time += d / Math.max(1, f); } length += d; pos = [x, y, z]; moves++; move(g, x, y, z, f); };
  for (const op of ops) {
    if (!op.paths || !op.paths.length) continue;
    toolNo = Number.isInteger(op.number) && op.number > 0 ? op.number : toolNo + 1;
    const v = { rpm: op.rpm || rpmDef, tool: toolNo, name: line(op.name || (op.tool.type + ' ' + (op.tool.dia ? op.tool.dia + ' mm' : op.tool.angle + ' deg')), 60), feed: op.feed || feedDef };
    const feed = Number(op.feed) > 0 ? Number(op.feed) : feedDef, plunge = Number(op.plunge) > 0 ? Number(op.plunge) : plungeDef;
    note('Operation ' + op.id + ': ' + v.name);
    if ((bc.park || bc.pause || probeOn) && !(bc.skipFirst && opsDone === 0)) {
      // MW.109: spindle off, up, to the park place, the post's own tool-change lines (+ a pause if they hold none), the touch plate, up again, a second pause
      changes++;
      last = { g: null, x: fmt(pos[0]), y: fmt(pos[1]), z: null, f: null };   // the Z of the lift is written whatever it was; X and Y come with the park move
      emit(sub(post.spindleOff, v));
      // with a touch plate the lift is the safe Z plus the plate, so the plate fits under the bit; the new zero is made on top of it, the same height
      const lift = safe + (probeOn ? bc.plate : 0);
      goto(0, pos[0], pos[1], lift);
      if (bc.park) goto(0, bc.parkX, bc.parkY, lift);
      for (const l of post.toolChange) emit(sub(l, v));
      const pause = (text) => { if (post.comment === 'paren') emit('M0 (' + line(text, 120).replace(/[()]/g, '') + ')'); else { note(text); emit('M0'); } };
      // i18n-ignore: comment text written into the G-code file
      if (bc.pause && !post.toolChange.some((l) => /\bM0?[06]\b/i.test(l.replace(/\([^)]*\)/g, '')))) pause(sub('Change to {name}, then resume', v));
      if (probeOn) {
        for (const l of post.probe) emit(sub(l, v));
        pos = [pos[0], pos[1], bc.plate];   // the bit stands on the plate: Z is the plate thickness in the new zero
        last = { g: null, x: fmt(pos[0]), y: fmt(pos[1]), z: null, f: null };
        goto(0, pos[0], pos[1], lift);
        // i18n-ignore: comment text written into the G-code file
        pause('Take the touch plate away, then resume');
      }
    } else for (const l of post.toolChange) emit(sub(l, v));
    opsDone++;
    last = { g: null, x: null, y: null, z: null, f: null };
    emit(sub(post.spindleOn, v));
    goto(0, pos[0], pos[1], safe);
    for (const p of op.paths) {
      const a = p[0];
      goto(0, a[0], a[1], pos[2] < clear ? clear : pos[2] > safe ? safe : Math.max(pos[2], clear));   // across at the clearance height
      if (a[2] < clear) { goto(1, a[0], a[1], Math.min(0, clear), plunge); goto(1, a[0], a[1], a[2], plunge); }
      for (let i = 1; i < p.length; i++) goto(1, p[i][0], p[i][1], p[i][2], feed);
      goto(0, p[p.length - 1][0], p[p.length - 1][1], clear);
    }
    goto(0, pos[0], pos[1], safe);
    emit(sub(post.spindleOff, v));
  }
  const footer = post.footer.map((l) => sub(l, {}));
  // a probe line that sets an offset with G92 is undone at the end (G92.1), and only when a bit change wrote one
  if (changes && post.probe.some((l) => /\bG92(?![.\d])/i.test(l))) { const at = footer.length && /\bM0?2\b|\bM30\b/i.test(footer[footer.length - 1]) ? footer.length - 1 : footer.length; footer.splice(at, 0, 'G92.1'); }
  for (const l of footer) emit(l);
  if (post.lineNumbers) out.push('%');
  // PERF.26: the program as parts (slices of 50,000 lines, each ending in a line feed) next to `text`, which is their join and so only exists while the program
  // fits one string (V8: 512 MB); a program past that is written from `parts` (new Blob(parts), or one part at a time to a stream).
  const parts = [];
  for (let i = 0; i < out.length; i += 50000) parts.push(out.slice(i, i + 50000).join('\n') + '\n');
  if (!parts.length) parts.push('\n');
  return { get text() { return parts.length === 1 ? parts[0] : parts.join(''); }, lines: out.length, parts, stats: { length, rapid: rapidLen, cut: cutLen, minutes: time, moves, tools: toolNo, changes } };
}

/** G38.2-G38.5 / G31 (probe), G10 (set offsets), G92 (set an offset): their X Y Z words are not a place to go to. */
export const PROBE_LINE = /\bG(?:38\.[2-5]|31|10|92(?:\.\d)?)(?![\d])/i;
const WORD = /([A-Za-z])\s*(-?\d*\.?\d+)/g;
/** The lines of `text` one at a time, exactly String(text).split(/\r?\n/): `text` is a string, or the parts of a file too big for one string
 *  (PERF.20: textin.js TextParts, or an array of strings; a part may end anywhere, the line is joined across the cut). */
export function* gcodeLines(text) {
  const parts = typeof text === 'string' ? [text] : Array.isArray(text) ? text : (text && Array.isArray(text.parts) ? text.parts : [String(text)]);
  let carry = '';
  for (const part of parts) {
    if (!part) continue;
    const lines = (carry ? carry + part : part).split(/\r?\n/);
    carry = lines.pop();
    for (let i = 0; i < lines.length; i++) yield lines[i];
  }
  yield carry;
}

export function parseGcode(text) {
  const moves = [];
  let g = null, x = null, y = null, z = null, f = null, s = null, mm = true, idx = -1;
  for (const raw of gcodeLines(text)) {
    idx++;
    const code = raw.replace(/\([^)]*\)/g, '').replace(/;.*$/, '').replace(/^N\d+\s*/i, '').trim();
    if (!code || code === '%') continue;
    let moved = false, mg = null;
    if (PROBE_LINE.test(code)) continue;   // MW.109: a probe or a Z-zero line is not a cutting move (its Z is a distance to feel for, or a number to set)
    for (const m of code.matchAll(WORD)) {
      const c = m[1].toUpperCase(), v = parseFloat(m[2]);
      if (c === 'G') { if (v === 20) mm = false; else if (v === 21) mm = true; else if (v === 0 || v === 1) { g = v; mg = v; } }
      else if (c === 'X') { x = v; moved = true; } else if (c === 'Y') { y = v; moved = true; } else if (c === 'Z') { z = v; moved = true; }
      else if (c === 'F') f = v; else if (c === 'S') s = v;
    }
    if (moved && g !== null) moves.push({ line: idx + 1, g, x, y, z, f, s, mm, raw: raw.trim(), explicit: mg !== null });
  }
  return moves;
}
