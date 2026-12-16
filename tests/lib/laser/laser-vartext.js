/* SPDX-License-Identifier: Apache-2.0 */
/**
 * laser-vartext.js — text that changes from piece to piece (MW.383): a serial number, the date and time, and the rows of a CSV
 * list, and the copies grid that repeats the job over one bed or several. DOM-free; imports laser-geom.js only (the planner is handed in,
 * because laser-model.js imports this file and the planner imports the model).
 *
 *   job.vtext (only when something differs from the start values; `cleanVtext` cleans an untrusted copy) =
 *     { marks: [{ layer, text, as: 'fixed' | 'skip' | 'serial' | 'date' | 'time' | 'column', column? }]   what a drawn text does, found again
 *           by its layer and its words (object numbers change when a file is opened again); no mark = sent only when it has {names},
 *       serial: { start (the next number), step, digits, before, after }, date, time (format names),
 *       copies: { cols, rows, gapX, gapY (mm) }, count (pieces without a list; 0 = one full grid), source (the host's own: where the texts come from) }
 *   fullVtext(v) → the same with every start value filled in
 *   parseCsv(text) → { headers, rows, sep, dropped } | { error: 'empty' | 'big' }
 *   makeBatch(vtext, texts, list, now) → null (the job is as drawn) | { sent: [{ t, as }], values: [{ serial, words: [string] }], pieces,
 *       cols, rows, gapX, gapY, beds, errors: [{ code, text, name, layer }], usesSerial, first, last, next }
 *     texts = [{ layer, words, … }] (anything else on an entry is the host's own); list = { headers, rows, off: Set of row numbers } | null
 *   planBatch(job, input, batch, shapesOf, makePlan) → { pending: true } | { plan, beds: [plan], cells: [box in drawing mm, by place on a bed] }
 *     shapesOf(t, words) → [{ layer, loops: [path…], closed }] in the same mm as input.shapes, or null while the letters are loading
 *
 * A list is untrusted: rows, columns and cell length are capped, and a cell is only ever letters to burn (never read again for {names}).
 * All arithmetic is in 64-bit doubles; serial numbers are whole numbers kept inside the exactly representable range.
 */
import { flatten, bounds as boxOf } from './laser-geom.js';

export const MARKS = ['auto', 'fixed', 'skip', 'serial', 'date', 'time', 'column'];
export const DATE_FORMATS = ['YYYY-MM-DD', 'DD.MM.YYYY', 'DD/MM/YYYY', 'MM/DD/YYYY', 'DD MMM YYYY', 'YYMMDD'];
export const TIME_FORMATS = ['HH:MM', 'HH:MM:SS', 'h:MM AM'];
export const CAPS = Object.freeze({ rows: 5000, cols: 60, cell: 500, bytes: 2_000_000, pieces: 5000, grid: 100, serial: 1e12 });
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const SERIAL0 = Object.freeze({ start: 1, step: 1, digits: 0, before: '', after: '' });
const COPIES0 = Object.freeze({ cols: 1, rows: 1, gapX: 2, gapY: 2 });

const clip = (s, max) => String(s ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').slice(0, max);
const int = (v, lo, hi, d) => { const n = Math.round(Number(v)); return v !== null && v !== '' && typeof v !== 'boolean' && Number.isFinite(n) && n >= lo && n <= hi ? n : d; };
const fin = (v, lo, hi, d) => { const n = Number(v); return v !== null && v !== '' && typeof v !== 'boolean' && Number.isFinite(n) && n >= lo && n <= hi ? n : d; };

export function cleanVtext(v) {
  if (!v || typeof v !== 'object') return null;
  const out = {};
  const marks = [], seen = new Set();
  for (const m of (Array.isArray(v.marks) ? v.marks : []).slice(0, 500)) {
    const layer = clip(m?.layer, 80), text = clip(m?.text, 2000), key = layer + '\n' + text;
    if (!layer || seen.has(key) || !MARKS.includes(m?.as) || m.as === 'auto') continue;
    seen.add(key);
    marks.push({ layer, text, as: m.as, ...(m.as === 'column' ? { column: clip(m.column, CAPS.cell) } : {}) });
  }
  if (marks.length) out.marks = marks;
  const s = v.serial && typeof v.serial === 'object' ? v.serial : null;
  if (s) {
    const serial = { start: int(s.start, -CAPS.serial, CAPS.serial, 1), step: int(s.step, -1e6, 1e6, 1) || 1, digits: int(s.digits, 0, 20, 0), before: clip(s.before, 40), after: clip(s.after, 40) };
    if (Object.keys(SERIAL0).some((k) => serial[k] !== SERIAL0[k])) out.serial = serial;
  }
  if (DATE_FORMATS.includes(v.date) && v.date !== DATE_FORMATS[0]) out.date = v.date;
  if (TIME_FORMATS.includes(v.time) && v.time !== TIME_FORMATS[0]) out.time = v.time;
  const c = v.copies && typeof v.copies === 'object' ? v.copies : null;
  if (c) {
    const copies = { cols: int(c.cols, 1, CAPS.grid, 1), rows: int(c.rows, 1, CAPS.grid, 1), gapX: fin(c.gapX, 0, 10000, 2), gapY: fin(c.gapY, 0, 10000, 2) };
    if (Object.keys(COPIES0).some((k) => copies[k] !== COPIES0[k])) out.copies = copies;
  }
  const count = int(v.count, 0, CAPS.pieces, 0);
  if (count) out.count = count;
  const source = clip(v.source, 120);
  if (source) out.source = source;
  return Object.keys(out).length ? out : null;
}

export function fullVtext(v) {
  const c = cleanVtext(v) || {};
  return { marks: c.marks || [], serial: { ...SERIAL0, ...c.serial }, date: c.date || DATE_FORMATS[0], time: c.time || TIME_FORMATS[0], copies: { ...COPIES0, ...c.copies }, count: c.count || 0, source: c.source || '' };
}

export function serialText(serial, k) {
  const n = serial.start + serial.step * k;
  return serial.before + (n < 0 ? '-' : '') + String(Math.abs(n)).padStart(serial.digits, '0') + serial.after;
}

const two = (n) => String(n).padStart(2, '0');
export function formatDate(d, format) {
  const y = String(d.getFullYear()).padStart(4, '0'), m = two(d.getMonth() + 1), day = two(d.getDate());
  if (format === 'DD.MM.YYYY') return day + '.' + m + '.' + y;
  if (format === 'DD/MM/YYYY') return day + '/' + m + '/' + y;
  if (format === 'MM/DD/YYYY') return m + '/' + day + '/' + y;
  if (format === 'DD MMM YYYY') return day + ' ' + MONTHS[d.getMonth()] + ' ' + y;
  if (format === 'YYMMDD') return y.slice(2) + m + day;
  return y + '-' + m + '-' + day;
}
export function formatTime(d, format) {
  const h = d.getHours(), m = two(d.getMinutes());
  if (format === 'HH:MM:SS') return two(h) + ':' + m + ':' + two(d.getSeconds());
  if (format === 'h:MM AM') return (h % 12 || 12) + ':' + m + (h < 12 ? ' AM' : ' PM');
  return two(h) + ':' + m;
}

/** The separator of the first line: the one of , ; and tab seen most often outside quotes (a comma when none). */
function separatorOf(text) {
  const n = { ',': 0, ';': 0, '\t': 0 };
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') quoted = !quoted;
    else if (!quoted && (c === '\n' || c === '\r')) { if (Object.values(n).some(Boolean) || text.slice(0, i).trim()) break; }
    else if (!quoted && c in n) n[c]++;
  }
  return n[';'] > n[','] && n[';'] >= n['\t'] ? ';' : n['\t'] > n[','] ? '\t' : ',';
}

export function parseCsv(input) {
  let text = String(input ?? '');
  if (text.length > CAPS.bytes) return { error: 'big' };
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const sep = separatorOf(text);
  const records = [];
  let row = [], cell = '', quoted = false, dropped = 0;
  const endCell = () => { if (row.length < CAPS.cols) row.push(clip(cell, CAPS.cell).trim()); cell = ''; };
  const endRow = () => {
    endCell();
    if (row.some((v) => v !== '')) { if (records.length <= CAPS.rows) records.push(row); else dropped++; }
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
      else if (c !== '\r') cell += c;
    } else if (c === '"' && cell.trim() === '') { quoted = true; cell = ''; }
    else if (c === sep) endCell();
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; endRow(); }
    else cell += c;
  }
  if (cell !== '' || row.length) endRow();
  if (!records.length) return { error: 'empty' };
  const used = new Set();
  const headers = records[0].map((h, i) => {
    const base = h || String(i + 1);
    let name = base;
    for (let n = 2; used.has(name.toLowerCase()); n++) name = base + ' ' + n;
    used.add(name.toLowerCase());
    return name;
  });
  const rows = records.slice(1).map((r) => headers.map((_, i) => r[i] ?? ''));
  return { headers, rows, sep, dropped };
}

const NAME = /\{([^{}\n]{1,100})\}/g;
export const namesIn = (words) => [...String(words).matchAll(NAME)].map((m) => m[1]);
const columnOf = (list, name) => (list ? list.headers.findIndex((h) => h.trim().toLowerCase() === String(name).trim().toLowerCase()) : -1);

/** The texts that are burned: those with {names}, and those marked to be, less those marked to be left out. */
export function sentTexts(vtext, texts) {
  const marks = new Map(fullVtext(vtext).marks.map((m) => [m.layer + '\n' + m.text, m]));
  const sent = [];
  for (const t of texts || []) {
    const m = marks.get(t.layer + '\n' + t.words), as = m?.as || 'auto';
    if (as === 'skip' || (as === 'auto' && !namesIn(t.words).length)) continue;
    const serial = as === 'serial' || ((as === 'auto' || as === 'fixed') && namesIn(t.words).some((n) => n.trim().toLowerCase() === 'serial'));
    sent.push({ t, as, column: m?.column, serial });
  }
  return sent;
}

export function makeBatch(vtext, texts, list, now) {
  const v = fullVtext(vtext);
  const sent = sentTexts(v, texts);
  const { cols, rows, gapX, gapY } = v.copies;
  if (!sent.length && cols * rows === 1 && v.count <= 1 && !list) return null;
  const rowsUsed = list ? list.rows.filter((_, i) => !list.off?.has(i)) : null;
  const pieces = Math.min(CAPS.pieces, rowsUsed ? rowsUsed.length : v.count || cols * rows);
  const errors = [];
  const bad = (code, q, name = '') => errors.push({ code, text: q.t.words.slice(0, 80), name, layer: q.t.layer });
  let usesSerial = false, usesDate = false, usesTime = false;
  for (const q of sent) {
    if (q.as === 'serial') usesSerial = true;
    else if (q.as === 'date') usesDate = true;
    else if (q.as === 'time') usesTime = true;
    else if (q.as === 'column') { if (!list) bad('vt-nolist', q, q.column || ''); else if (columnOf(list, q.column) < 0) bad('vt-column', q, q.column || ''); }
    else for (const name of namesIn(q.t.words)) {
      const low = name.trim().toLowerCase();
      if (low === 'serial') usesSerial = true;
      else if (low === 'date') usesDate = true;
      else if (low === 'time') usesTime = true;
      else if (columnOf(list, name) < 0) bad(list ? 'vt-unknown' : 'vt-nolist', q, name);
    }
  }
  if (!pieces) errors.push({ code: 'vt-norows', text: '', name: '', layer: '' });
  const date = formatDate(now, v.date), time = formatTime(now, v.time);
  const values = [];
  for (let k = 0; k < pieces; k++) {
    const serial = serialText(v.serial, k), row = rowsUsed ? rowsUsed[k] : null;
    const cellOf = (name, else_) => { const i = columnOf(list, name); return i >= 0 && row ? row[i] : else_; };
    const words = sent.map((q) => {
      if (q.as === 'serial') return serial;
      if (q.as === 'date') return date;
      if (q.as === 'time') return time;
      if (q.as === 'column') return cellOf(q.column, q.t.words);
      // one pass only: what a cell holds is never looked into again
      return q.t.words.replace(NAME, (all, name) => { const low = name.trim().toLowerCase(); return low === 'serial' ? serial : low === 'date' ? date : low === 'time' ? time : cellOf(name, all); });
    });
    values.push({ serial, words });
  }
  return {
    sent, values, pieces, cols, rows, gapX, gapY, beds: Math.max(1, Math.ceil(pieces / (cols * rows))), errors, usesSerial,
    first: usesSerial && pieces ? values[0].serial : '', last: usesSerial && pieces ? values[pieces - 1].serial : '',
    next: v.serial.start + v.serial.step * pieces, date: usesDate ? date : '', time: usesTime ? time : '',
  };
}

const moved = (path, dx, dy) => path.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy }));

export function planBatch(job, input, batch, shapesOf, makePlan) {
  const texts = [];                                      // by piece: the shapes of its letters
  let pending = false;
  for (const value of batch.values) {
    const mine = [];
    batch.sent.forEach((q, i) => { const s = shapesOf(q.t, value.words[i]); if (s) mine.push(...s); else pending = true; });
    texts.push(mine);
  }
  const active = new Set(job.layers.filter((l) => l.mode !== 'off').map((l) => l.name));
  const off = [...new Set(batch.sent.filter((q) => !active.has(q.t.layer)).map((q) => q.t.layer))].map((layer) => ({ code: 'vt-layeroff', layer }));
  // texts on layers that are not sent change nothing: a job of one piece stays exactly the drawn job
  if (batch.pieces === 1 && batch.cols * batch.rows === 1 && !batch.sent.some((q) => active.has(q.t.layer))) { const p = makePlan(job, input); p.warnings.push(...off); return { plan: p, beds: [p], cells: [] }; }
  if (pending) return { pending: true };
  const still = (input.shapes || []).filter((s) => s && Array.isArray(s.loops));
  const pictures = input.pictures || [];
  let box = null;
  const grow = (b) => { box = box ? { x0: Math.min(box.x0, b.x0), y0: Math.min(box.y0, b.y0), x1: Math.max(box.x1, b.x1), y1: Math.max(box.y1, b.y1) } : { ...b }; };
  for (const list of [still, ...texts]) for (const s of list) if (active.has(s.layer)) for (const p of s.loops) if (Array.isArray(p) && p.length >= 2) grow(boxOf(flatten(p, s.closed !== false, job.machine.tol)));
  for (const p of pictures) if (active.has(p.layer)) grow({ x0: p.x, y0: p.y, x1: p.x + p.w, y1: p.y + p.h });
  if (!box) { const p = makePlan(job, { ...input, shapes: [...still, ...texts.flat()] }); p.warnings.push(...off); return { plan: p, beds: [p], cells: [] }; }
  const W = box.x1 - box.x0, H = box.y1 - box.y0, per = batch.cols * batch.rows;
  const offsets = Array.from({ length: per }, (_, k) => ({ dx: (k % batch.cols) * (W + batch.gapX), dy: -Math.floor(k / batch.cols) * (H + batch.gapY) }));
  const gw = batch.cols * W + (batch.cols - 1) * batch.gapX, gh = batch.rows * H + (batch.rows - 1) * batch.gapY;
  const frame = { x0: box.x0, y0: box.y1 - gh, x1: box.x0 + gw, y1: box.y1 };      // the whole grid: the same zero on every bed
  const beds = [];
  for (let b = 0; b < batch.beds; b++) {
    const shapes = [], pics = [], starts = [], tabAt = [];
    for (let k = 0; k < per && b * per + k < batch.pieces; k++) {
      const { dx, dy } = offsets[k];
      for (const list of [still, texts[b * per + k]]) for (const s of list) shapes.push({ ...s, loops: s.loops.map((p) => moved(p, dx, dy)) });
      for (const p of pictures) pics.push({ ...p, x: p.x + dx, y: p.y + dy });
      for (const s of job.starts || []) starts.push({ ...s, at: [s.at[0] + dx, s.at[1] + dy] });
      for (const s of job.tabAt || []) tabAt.push({ ...s, at: [s.at[0] + dx, s.at[1] + dy] });
    }
    beds.push(makePlan({ ...job, ...(job.starts ? { starts } : {}), ...(job.tabAt ? { tabAt } : {}) }, { ...input, shapes, pictures: pics, frame }));
  }
  const warnings = [], seen = new Set();
  for (const w of [...off, ...beds.flatMap((p) => p.warnings)]) { const key = [w.code, w.layer, w.name, w.pass].join('|'); if (!seen.has(key)) { seen.add(key); warnings.push(w); } }
  const m = job.machine, turn = m.rotary ? m.rotary.axis : null;
  if (per > 1 && ((turn !== 'x' && m.bedW > 0 && gw > m.bedW + 1e-6) || (turn !== 'y' && m.bedH > 0 && gh > m.bedH + 1e-6))) warnings.push({ code: 'copies-bed', w: gw, h: gh, stop: true });
  const ops = [];
  beds.forEach((p, b) => p.ops.forEach((op, i) => ops.push(b && !i ? { ...op, pause: true, bed: b + 1, beds: batch.beds } : op)));
  const stats = { ...beds[0].stats };
  for (const p of beds.slice(1)) {
    for (const k of ['burn', 'travel', 'time', 'paths', 'moves', 'passes']) stats[k] += p.stats[k];
    if (p.stats.zLow !== undefined) { stats.zLow = Math.min(stats.zLow, p.stats.zLow); stats.zHigh = Math.max(stats.zHigh, p.stats.zHigh); }
  }
  const comments = ['pieces ' + batch.pieces + ' on ' + batch.beds + ' bed(s), ' + batch.cols + ' x ' + batch.rows + ' per bed'];   // i18n-ignore (G-code comment lines are always English)
  const numbered = batch.pieces > 0 && batch.sent.some((q) => q.serial && active.has(q.t.layer));   // a number that is not burned is not used up
  if (numbered) comments.push('serial ' + batch.first + ' to ' + batch.last);
  if (batch.date) comments.push('date ' + batch.date);
  if (batch.time) comments.push('time ' + batch.time);
  const plan = { ...beds[0], ops, stats, warnings, batch: { pieces: batch.pieces, beds: batch.beds, ...(numbered ? { first: batch.first, last: batch.last, next: batch.next } : {}), comments } };
  const cells = offsets.map(({ dx, dy }) => ({ x0: box.x0 + dx, y0: box.y0 + dy, x1: box.x1 + dx, y1: box.y1 + dy }));
  return { plan, beds, cells };
}
