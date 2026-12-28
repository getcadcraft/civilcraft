/* SPDX-License-Identifier: Apache-2.0 */
/**
 * fxl-read.js: a feature code library file (.fxl, XML) read into description keys and line codes (MW.1324). No DOM
 * (bin/test-civilcraft-codes.mjs drives it).
 *
 * The layout differs between versions, so everything is found by element and attribute NAME, case-blind, and what is not
 * known is left out and listed:
 *   feature definitions   <PointFeatureDefinition>, <LineFeatureDefinition>, <PolygonFeatureDefinition> (the "Definition"
 *                         may be missing), or <FeatureDefinition Type="Point|Line|Polygon">; anywhere in the file
 *                         Code · Name / Description · Layer / LayerName (attribute or child element)
 *   control codes         <ControlCodeDefinition Code="B" Action="Start"/> (or <ControlCode>; Action / Type / Function /
 *                         Name / Description says what it does), or <ControlCodes><Start>B</Start><End>E</End>…
 *
 *   readFxl(text) → { keys, lineCodes: { begin?, end?, close?, pc?, pt? }, skipped: [{ what, why, n? }] }
 *       why: 'nocode' | 'badcode' | 'twice' | 'attributes' | 'symbols' | 'style' | 'control' | 'unknown'
 *       throws FxlError(code) with code 'xml' (not well-formed; .message says where) | 'notfxl' | 'empty'
 *   mergeLibrary(oldKeys, oldLineCodes, lib, { take }) → { keys, lineCodes, added, replaced, kept, over }
 */

import { parseXml } from './xml.js';
import { cleanDescKeys, cleanLineCodes } from './desckeys.js';

export class FxlError extends Error { constructor(code, message) { super(message || code); this.code = code; } }

const MAX_TEXT = 20e6;
const FEATURE = /^(?:(point|line|polyline|polygon|area)feature(?:definition)?|featuredefinition)$/i;

const attr = (el, ...names) => {
  for (const n of names) for (const k of Object.keys(el.attrs)) if (k.toLowerCase() === n) return String(el.attrs[k]).trim();
  return '';
};
/** An attribute, else a child element's text (or its own Name / value attribute). */
const field = (el, ...names) => {
  const a = attr(el, ...names);
  if (a) return a;
  for (const n of names) {
    const c = el.children.find((x) => x.name.toLowerCase() === n);
    if (c) { const v = c.text.trim() || attr(c, 'name', 'value', 'code'); if (v) return v; }
  }
  return '';
};

const MEANING = [['pc', /(start|begin).*(arc|curve)|(arc|curve).*(start|begin)/], ['pt', /(end|stop).*(arc|curve)|(arc|curve).*(end|stop)/],
  ['begin', /^(start|begin|startline|beginline|startfigure|beginfigure|startjoin|beginning|startsequence|startjoinsequence)/], ['end', /^(end|stop|endline|stopline|endfigure|endjoin|endsequence|endjoinsequence)/], ['close', /^(close|closeline|closefigure|closeshape)/]];
const meaningOf = (s) => { const x = String(s).toLowerCase().replace(/[^a-z]/g, ''); if (!x) return ''; for (const [k, re] of MEANING) if (re.test(x)) return k; return ''; };

export function readFxl(text) {
  const src = String(text ?? '').replace(/^\uFEFF/, '');
  if (src.length > MAX_TEXT || !src.trimStart().startsWith('<')) throw new FxlError('notfxl');
  let root;
  try { root = parseXml(src); } catch (e) { throw new FxlError('xml', String(e?.message || e)); }
  if (/^landxml$/i.test(root.name)) throw new FxlError('notfxl');

  const layers = new Map();   // a layer named once and pointed at by id
  const walk = (el, fn) => { const stack = [el]; while (stack.length) { const x = stack.pop(); if (fn(x) !== false) for (let i = x.children.length - 1; i >= 0; i--) stack.push(x.children[i]); } };
  walk(root, (x) => { if (/^layer(definition)?$/i.test(x.name)) { const id = attr(x, 'id', 'code'), name = attr(x, 'name') || x.text.trim(); if (id && name) layers.set(id, name); } });

  const keys = [], seen = new Set(), skipped = [], count = { attributes: 0, symbols: 0, style: 0 }, unknown = new Map(), lc = {};
  let found = 0;
  const control = (code, what) => {
    const word = String(code || '').trim().toUpperCase();
    if (!what || !/^[A-Z0-9_.\-]{1,12}$/.test(word)) { skipped.push({ what: word || String(code || ''), why: 'control' }); return; }
    (lc[what] ||= []).includes(word) || lc[what].push(word);
  };
  const tally = (x) => {   // what a feature holds that a description key does not
    walk(x, (c) => {
      if (c === x) return true;
      if (/attribute/i.test(c.name)) { if (/definition$|^attribute$/i.test(c.name)) { count.attributes++; return false; } return true; }
      if (/symbol|block/i.test(c.name)) { count.symbols++; return false; }
      if (/linestyle|linetype|colou?r|fill|hatch/i.test(c.name)) { count.style++; return false; }
      return true;
    });
    const names = Object.keys(x.attrs).map((k) => k.toLowerCase());
    if (names.some((k) => /symbol|block/.test(k))) count.symbols++;
    if (names.some((k) => /linestyle|linetype|colou?r|fill|hatch/.test(k))) count.style++;
  };

  walk(root, (x) => {
    const low = x.name.toLowerCase();
    const m = FEATURE.exec(x.name);
    if (m) {
      found++;
      let kind = (m[1] || attr(x, 'type', 'geometrytype', 'featuretype', 'kind')).toLowerCase();
      kind = /line/.test(kind) ? 'line' : /polygon|area/.test(kind) ? 'polygon' : /point/.test(kind) ? 'point' : '';
      const raw = field(x, 'code', 'featurecode'), label = field(x, 'name', 'description', 'desc');
      if (!raw) { skipped.push({ what: label || x.name, why: 'nocode' }); return false; }
      if (!kind) { skipped.push({ what: raw, why: 'unknown' }); return false; }
      const layerRef = field(x, 'layer', 'layername', 'layerid');
      const key = cleanDescKeys([{ code: raw, group: raw, use: kind === 'point' ? 'points' : 'breakline', label, layer: layers.get(layerRef) || layerRef }])[0];
      if (!key || key.code !== raw.toUpperCase()) { skipped.push({ what: raw, why: 'badcode' }); return false; }   // a space or a sign a key cannot hold
      if (seen.has(key.code)) { skipped.push({ what: raw, why: 'twice' }); return false; }
      seen.add(key.code);
      keys.push(key);
      tally(x);
      return false;
    }
    if (/^controlcode(definition)?$/i.test(x.name)) {
      found++;
      const code = field(x, 'code', 'controlcode', 'value') || x.text.trim();
      let what = '';
      for (const n of ['action', 'type', 'function', 'operation', 'controltype', 'meaning', 'name', 'description']) { what = meaningOf(field(x, n)); if (what) break; }
      control(code, what);
      return false;
    }
    if (low === 'controlcodes') {
      // the short form: an element per meaning
      let short = false;
      for (const c of x.children) if (!/^controlcode/i.test(c.name)) { short = true; found++; control(c.text.trim() || attr(c, 'code', 'value'), meaningOf(c.name)); }
      if (short) return false;
    }
    if (/symbol(definition)?s?$|^blocks?$/.test(low) && x !== root) { count.symbols += Math.max(1, x.children.length); return false; }
    if (/attributedefinitions?$/.test(low)) { count.attributes += Math.max(1, x.children.length); return false; }
    // an element that is neither a list around features nor a layer: listed, once per name
    if (x !== root && !x.children.length && !/^layer(definition)?$|^(name|description|version|comment|units?)$/.test(low)) unknown.set(x.name, (unknown.get(x.name) || 0) + 1);
    return true;
  });

  if (!found) throw new FxlError('notfxl');
  if (!keys.length && !Object.keys(lc).length) throw new FxlError('empty');
  for (const [why, n] of Object.entries(count)) if (n) skipped.push({ what: '', why, n });
  for (const [what, n] of [...unknown].slice(0, 20)) skipped.push({ what, why: 'unknown', n });
  return { keys, lineCodes: lc, skipped };
}

const same = (a, b) => a.group === b.group && a.use === b.use && a.label === b.label && (a.layer || '') === (b.layer || '');

/** The library's keys and control codes put over the project's. `take`: 'file' = a key of the same code is replaced
 *  (its element style and Existing choice stay: a library holds neither), 'mine' = it is kept. A new key goes ahead of the
 *  first wildcard key that would catch its code (the first match wins). Control codes are added; where the file gives a
 *  word another meaning, the file's meaning holds. */
export function mergeLibrary(oldKeys, oldLineCodes, lib, { take = 'file' } = {}) {
  const keys = cleanDescKeys(oldKeys || []).map((k) => ({ ...k }));
  const added = [], replaced = [], kept = [], over = [];
  for (const k of lib.keys) {
    const at = keys.findIndex((x) => x.code === k.code);
    if (at >= 0) {
      if (same(keys[at], { ...keys[at], ...k, layer: k.layer || keys[at].layer })) { kept.push(k.code); continue; }
      over.push(k.code);
      if (take === 'file') { keys[at] = { ...keys[at], ...k }; replaced.push(k.code); } else kept.push(k.code);
      continue;
    }
    const wild = keys.findIndex((x) => /[*?]/.test(x.code) && new RegExp('^' + x.code.replace(/[.+^${}()|[\]\\\/#-]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 'i').test(k.code));
    if (wild >= 0) keys.splice(wild, 0, { ...k, existing: true }); else keys.push({ ...k, existing: true });
    added.push(k.code);
  }
  const old = cleanLineCodes(oldLineCodes), got = lib.lineCodes || {}, names = ['begin', 'end', 'close', 'pc', 'pt'];
  const words = new Set(names.flatMap((n) => got[n] || []));
  const lc = { on: words.size ? true : old.on };
  for (const n of names) { const list = [...(got[n] || []), ...(old[n] || []).filter((w) => !words.has(w))]; if (list.length) lc[n] = list; }
  // a list emptied because the file gave its words another meaning stays empty of them
  for (const n of ['begin', 'end', 'close']) if (!lc[n]) lc[n] = [];
  return { keys, lineCodes: cleanLineCodes(lc), added, replaced, kept, over };
}
