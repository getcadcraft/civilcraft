/* SPDX-License-Identifier: Apache-2.0 */
/**
 * ai-card.js — MW.1402: the card a tool can answer with in the Ask box. ONE pure check, DOM-free, no imports (tested in Node, bin/test-ask.mjs).
 *
 *   card = { title, rows?: [[name, value]…], table?: { head: […], body: [[…]…] }, picture?: { mime, data } }
 *   checkCard(raw, { from }) → the clean card { title, rows, table, picture, from, cut } or null (no card: not an object, or no title)
 *
 * Text only: a value that is not a string is left out, nothing is ever read as markup, and every other field (links, buttons, HTML) is dropped.
 * A card over a cap is cut, not refused, and says so with cut: true. A picture cannot be cut: one that is too large is left out.
 * from = the name of the add-on that made the tool (the tool hub writes it), or null for one of the app's own tools.
 */
export const CARD_LIMITS = Object.freeze({ title: 80, rows: 12, cols: 6, lines: 20, cell: 60, picture: 300 * 1024 });
const PICTURE_MIMES = ['image/png', 'image/jpeg'];
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

export function checkCard(raw, { from = null } = {}) {
  if (!isObject(raw)) return null;
  let cut = raw.cut === true;
  /** One line of plain text, or null for anything that is not a string. */
  const text = (v, n) => {
    if (typeof v !== 'string') return null;
    const s = Array.from(v.slice(0, n * 4).replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2066-\u2069]+/g, ' ').trim());
    if (s.length > n || v.length > n * 4) cut = true;
    return s.slice(0, n).join('');
  };
  const list = (v, n) => { if (!Array.isArray(v)) return []; if (v.length > n) cut = true; return v.slice(0, n); };
  const title = text(raw.title, CARD_LIMITS.title);
  if (!title) return null;
  const rows = [];
  for (const r of list(raw.rows, CARD_LIMITS.rows)) {
    if (!Array.isArray(r)) continue;
    const name = text(r[0], CARD_LIMITS.cell), value = text(r[1], CARD_LIMITS.cell);
    if (name !== null || value !== null) rows.push([name || '', value || '']);
  }
  let table = null;
  if (isObject(raw.table)) {
    const line = (l) => list(l, CARD_LIMITS.cols).map((c) => text(c, CARD_LIMITS.cell) || '');
    const head = line(raw.table.head);
    const body = list(raw.table.body, CARD_LIMITS.lines).filter(Array.isArray).map(line);
    if (head.length || body.length) table = { head, body };
  }
  let picture = null;
  const p = raw.picture;
  if (isObject(p) && PICTURE_MIMES.includes(p.mime) && typeof p.data === 'string') {
    if (p.data.length > CARD_LIMITS.picture) cut = true;
    else if (BASE64.test(p.data)) picture = { mime: p.mime, data: p.data };
  }
  return { title, rows, table, picture, from: typeof from === 'string' ? text(from, CARD_LIMITS.title) || null : null, cut };
}
