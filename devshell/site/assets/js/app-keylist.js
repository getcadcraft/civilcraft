/* SPDX-License-Identifier: Apache-2.0 */
/**
 * app-keylist.js — a style's keys as a plain text list, one `key = command` a line (MW.1412). DOM-free; app-input-ui.js
 * draws the two buttons and the question, CadCraft's Shortcuts window (keys-ui.js) reaches both through window.ccInput.keyList.
 *
 *   parseKeyList(text, ctx) → { keys: [{ line, text, key, id }], macros: [{ line, text, key, type }], refused: [{ line, text, why }] }
 *     ctx = { registry, name(id), style (the resolved style in use), line(text) → is it a command line (absent: no text keys),
 *             textProblem(key) → why a key can't type text (null = it can), onlyText: every line is a text key (Shortcuts) }
 *   planKeys(style, parsed, registry) → { next, added, replaced, same, refused, changes }   the style after reading the list
 *   writeKeyList({ head: [two comment lines], rows: [{ key, command }] }) → text
 *   keyRows(style, ctx) → the rows of a style, sorted by command name
 *
 * A file is untrusted. Comments: a line that starts with # or ; , or " # " / " ; " after the command. `why`:
 * format | long | lines | key | reserved | twice | unknown | ambiguous | many | prefix.
 */
import { normCombo, normSeq, showSeq, conflicts, bindings, rebindable, PASS_KEYS, LIMITS } from './app-input.js';

export const MAX_LINES = 2000;
export const MAX_LINE = 200;
export const MAX_BYTES = 500000;

/** Keys the browser or the window keeps for itself: a page can't have them. */
export const BROWSER_KEYS = Object.freeze(['Ctrl+W', 'Ctrl+Shift+W', 'Ctrl+T', 'Ctrl+Shift+T', 'Ctrl+N', 'Ctrl+Shift+N', 'Ctrl+Q',
  'Ctrl+Tab', 'Ctrl+Shift+Tab', 'Ctrl+PageUp', 'Ctrl+PageDown', 'Alt+ArrowLeft', 'Alt+ArrowRight', 'Alt+F4', 'F11', 'F12']);

/** A key as a person writes it → the engine's form, or null. A named key wins over letters ("Tab" is the Tab key). */
export function readKey(s) {
  const t = String(s ?? '').trim().replace(/(^|\+)semicolon$/i, '$1;').replace(/\s*\+\s*/g, '+');
  return t ? (normCombo(t) || normSeq(t)) : null;
}
/** A key as the list writes it: the way the editor shows it, unless that would be read as something else. */
export function writeKey(seq) {
  const q = normSeq(seq) || String(seq);
  const shown = showSeq(q);
  const out = readKey(shown) === q ? shown : q;
  return out.startsWith(';') ? out.replace(';', 'Semicolon') : out;
}

const up = (s) => String(s || '').trim().replace(/\s+/g, ' ').toUpperCase();
// a command's name without the "…" a menu adds to say it asks for more
const bare = (s) => String(s || '').trim().replace(/\s*(…|\.\.\.)$/, '').replace(/\s+/g, ' ');
const low = (s) => bare(s).toLowerCase();

/** What a style holds: Map target → its keys. A target is a command id, or 'text:…' (the engine's conflicts() says the same). */
function holds(style) {
  const m = new Map();
  const put = (t, k) => { const q = normSeq(k); if (!q) return; if (!m.has(t)) m.set(t, []); if (!m.get(t).includes(q)) m.get(t).push(q); };
  for (const [id, list] of Object.entries((style && style.keys) || {})) for (const k of list || []) put(id, k);
  for (const [k, text] of Object.entries((style && style.macros) || {})) put('text:' + text, k);
  return m;
}
const textOn = (style, key) => Object.entries((style && style.macros) || {}).find(([k]) => normSeq(k) === key)?.[1];

export function parseKeyList(text, ctx) {
  const { registry = [], style = {}, name = (id) => id, line: isLine = null, textProblem = null, onlyText = false } = ctx;
  const keys = [], macros = [], refused = [];
  const byId = new Map(), byName = new Map();
  for (const c of registry) {
    byId.set(c.id.toLowerCase(), c);
    const n = low(name(c.id));
    if (!byName.has(n)) byName.set(n, []);
    byName.get(n).push(c);
  }
  const fixedKeys = new Set(registry.filter((c) => c.fixed).flatMap((c) => c.defKeys || []).map(normSeq));
  const may = rebindable(registry);
  const taken = (seq) => fixedKeys.has(seq) || seq.split(' ').some((k) => BROWSER_KEYS.includes(k) || (PASS_KEYS.includes(k) && !may.has(k)));
  const match = (s) => { const c = byId.get(s.toLowerCase()); return c ? [c] : (byName.get(low(s)) || []); };
  const seen = new Map();
  const src = String(text ?? '').replace(/^﻿/, '').split(/\r\n|\r|\n/);
  for (let i = 0; i < src.length; i++) {
    const line = i + 1, raw = src[i].trim();
    const no = (why) => refused.push({ line, text: raw.slice(0, MAX_LINE), why });
    if (i >= MAX_LINES) { if (src.slice(i).some((s) => s.trim())) no('lines'); break; }
    if (!raw || raw[0] === '#' || raw[0] === ';') continue;
    if (src[i].length > MAX_LINE) { no('long'); continue; }
    // the = between key and command: not the first character and not the one of "Ctrl+="
    let at = -1;
    for (let j = 1; j < raw.length; j++) if (raw[j] === '=' && !/\+\s*$/.test(raw.slice(0, j))) { at = j; break; }
    if (at < 0) { no('format'); continue; }
    const key = readKey(raw.slice(0, at));
    const rhs = raw.slice(at + 1).replace(/\s[#;](\s.*)?$/, '').trim().replace(/\s+/g, ' ');
    if (!key) { no('key'); continue; }
    if (!rhs) { no('format'); continue; }
    if (seen.has(key)) { no('twice'); continue; }
    seen.set(key, line);
    const held = textOn(style, key);
    let type = held !== undefined && up(held) === up(rhs) ? held : null;
    if (type === null && !onlyText) {
      const hit = match(rhs);
      if (hit.length > 1) {
        const mine = hit.filter((c) => (style.keys?.[c.id] || []).some((k) => normSeq(k) === key));
        if (mine.length !== 1) { no('ambiguous'); continue; }
        hit.splice(0, hit.length, mine[0]);
      }
      if (hit.length) {
        const c = hit[0];
        if (!(style.keys?.[c.id] || []).some((k) => normSeq(k) === key)) {   // a key it already has is never refused
          if (c.fixed || taken(key)) { no('reserved'); continue; }
        }
        keys.push({ line, text: raw, key, id: c.id });
        continue;
      }
    }
    if (type === null) {
      if (!isLine || rhs.length > LIMITS.macro || !isLine(rhs)) { no('unknown'); continue; }
      if (taken(key)) { no('reserved'); continue; }
      const why = textProblem ? textProblem(key) : null;
      if (why) { no(why === 'reserved' || why === 'taken' ? 'reserved' : 'key'); continue; }
      type = rhs;
    }
    macros.push({ line, text: raw, key, type });
  }
  return { keys, macros, refused };
}

/**
 * The style after reading a parsed list. For every command (and typed text) the file names, its keys become those the file
 * lists; what the file does not name keeps its keys, unless the file gives one of them to something else.
 */
export function planKeys(style, parsed, registry = []) {
  const before = holds(style), bound = bindings(style);
  const textTargets = new Map([...before.keys()].filter((t) => t.startsWith('text:')).map((t) => [up(t.slice(5)), t]));
  const lines = [...parsed.keys.map((e) => ({ ...e, target: e.id })), ...parsed.macros.map((e) => ({ ...e, target: textTargets.get(up(e.type)) || 'text:' + e.type }))]
    .sort((a, b) => a.line - b.line);
  const refused = parsed.refused.slice(), accepted = [], want = new Map();
  for (const e of lines) {
    const had = (before.get(e.target) || []).includes(e.key);
    const w = want.get(e.target) || [];
    if (!e.target.startsWith('text:') && w.length >= LIMITS.keysPerCommand) { refused.push({ line: e.line, text: e.text, why: 'many' }); continue; }
    if (!had) {
      // a key that starts (or continues) one an earlier line set: the first of the two could never be typed
      const trial = { keys: {}, macros: {} };
      for (const a of accepted) (trial.keys[a.target] ||= []).push(a.key);
      (trial.keys[e.target] ||= []).push(e.key);
      if (conflicts(trial).some((c) => c.kind === 'prefix')) { refused.push({ line: e.line, text: e.text, why: 'prefix' }); continue; }
    }
    accepted.push({ ...e, had });
    want.set(e.target, [...w, e.key]);
  }
  const after = new Map([...before].map(([t, k]) => [t, k.slice()]));
  const dropped = new Map();   // target → the keys it loses because the file lists others for it
  for (const [t, list] of want) {
    const lost = (before.get(t) || []).filter((k) => !list.includes(k) && (t.startsWith('text:') || bound.get(k) === t));
    if (lost.length) dropped.set(t, lost);
    after.set(t, (after.get(t) || []).filter((k) => !lost.includes(k)));
  }
  const added = [], replaced = [], same = [];
  for (const e of accepted) {
    if (e.had) { same.push(e); continue; }
    // who holds it (or a key it would hide) now: the engine's own clash check
    const trial = { keys: {} };
    for (const [t, k] of after) if (t !== e.target && k.length) trial.keys[t] = k;
    trial.keys[e.target] = [e.key];
    const from = [];
    for (const c of conflicts(trial)) {
      const other = c.kind === 'prefix' ? (c.seq === e.key ? c.longer : c.longer === e.key ? c.seq : null) : (c.seq === e.key ? e.key : null);
      if (!other) continue;
      for (const t of c.ids) {
        if (t === e.target || !(after.get(t) || []).includes(other)) continue;
        from.push({ target: t, key: other });
        after.set(t, after.get(t).filter((k) => k !== other));
      }
    }
    after.set(e.target, [...(after.get(e.target) || []), e.key]);
    const old = dropped.get(e.target) || [];
    if (from.length || old.length) { replaced.push({ ...e, from, old: old.slice() }); dropped.delete(e.target); } else added.push(e);
  }
  // a command listed with fewer keys than it had, and no new one: the keys left out go, and that is said too
  for (const [t, lost] of dropped) {
    if (accepted.some((e) => e.target === t && !e.had)) continue;
    const e = accepted.find((x) => x.target === t);
    same.splice(same.indexOf(e), 1);
    replaced.push({ ...e, from: [], old: lost });
  }
  const next = { ...style, keys: {}, macros: {} };
  for (const [t, list] of after) {
    if (!list.length) continue;
    if (t.startsWith('text:')) for (const k of list) next.macros[k] = t.slice(5);
    else next.keys[t] = list.slice(0, LIMITS.keysPerCommand);
  }
  if (!Object.keys(next.macros).length) delete next.macros;
  refused.sort((a, b) => a.line - b.line);
  return { next, added, replaced, same, refused, changes: added.length + replaced.length };
}

/** The rows of a style, sorted by command name: one per key that does something. */
export function keyRows(style, { registry = [], name = (id) => id, onlyText = false } = {}) {
  const rows = [], bound = bindings(style);
  const fixed = new Set(registry.filter((c) => c.fixed).map((c) => c.id));
  const count = new Map();
  for (const c of registry) count.set(low(name(c.id)), (count.get(low(name(c.id))) || 0) + 1);
  const known = new Set(registry.map((c) => c.id));
  const texts = new Set();
  for (const [k, text] of Object.entries((style && style.macros) || {})) {
    const q = normSeq(k);
    if (!q) continue;
    texts.add(q);
    rows.push({ key: writeKey(q), command: text, sort: text });
  }
  if (!onlyText) {
    for (const [seq, id] of bound) {
      if (fixed.has(id) || !known.has(id) || texts.has(seq)) continue;
      const n = bare(name(id));
      // the shown name when it leads back to this command, else the id
      const plain = count.get(low(n)) === 1 && !/[\r\n=]|\s[#;](\s|$)/.test(n) && !registry.some((c) => c.id !== id && c.id.toLowerCase() === n.toLowerCase());
      rows.push({ key: writeKey(seq), command: plain ? n : id, sort: n });
    }
  }
  return rows.sort((a, b) => a.sort.localeCompare(b.sort) || a.key.localeCompare(b.key));
}

export function writeKeyList({ head = [], rows = [] }) {
  return [...head.map((h) => '# ' + String(h).replace(/[\r\n]+/g, ' ')), ...rows.map((r) => r.key + ' = ' + r.command)].join('\n') + '\n';
}
