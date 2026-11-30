/* SPDX-License-Identifier: Apache-2.0 */
/**
 * models.js — a person's own SPICE model library files (.lib / .mod / .sub / .cir) read for the circuit solver (0.12 EC.7.2).
 * Nothing is bundled: the person opens the file their parts maker gave them. Own code written from the public SPICE card syntax
 * (Nagel 1975; SPICE3f user's manual ch. 2-3); no simulator source was read.
 *
 * readLibrary(text) → { models, subckts, sections, includes, problems }
 *    models:   { name: { name, kind: 'D'|'NPN'|'PNP'|'NMOS'|'PMOS'|…, params: {k: number}, used: [k…], ignored: [k…], unsupported: bool, line, section } }
 *    subckts:  { name: { name, ports: [...], lines: [text…], line, section, needs: { models: [...], subckts: [...] } } }
 *    sections: { name: [line numbers] }   the ".lib name … .endl" blocks (corner / option sections of a maker file)
 *    includes: [text]                     ".include file" and ".lib file name" cards: the page cannot open files by path; the person opens them too
 * Parameters we use are the ones lib/em/circuit.js solves with (Level 1 style: is n bf br vaf rb rc re cje cjc tf tr … kp vto lambda rd rs cgso cgdo cgs cgd cds,
 * diode rs bv ibv cjo vj m fc tt). Every other parameter on a card is listed in `ignored` and shown to the person, never dropped silently. A MOSFET
 * card with LEVEL above 1 is flagged "level": its parameters are read as Level 1 would read them, which is an approximation the panel says plainly.
 * A parameter given as an expression ({…} or '…') is not worked out: it is ignored and named.
 *
 * resolveDeck(deckText, libraryTexts[], { section }) → { text, added: { models, subckts }, missing: [...], ignored: [{model, params}], levels: [...] , problems }
 *    the deck with the library cards it refers to appended (and the cards those need), ready for readSpice().
 */
import { parseValue, MODEL_KEYS } from './circuit.js';
import { msg } from './messages.js';

const KIND = { d: 'D', npn: 'NPN', pnp: 'PNP', nmos: 'NMOS', pmos: 'PMOS' };
// aliases some files spell differently (SPICE accepts both)
const ALIAS = { cj0: 'cjo', vt0: 'vto', tt0: 'tt', isr: null };
const USED = new Set(['is', 'n', 'bf', 'br', 'kp', 'vto', 'lambda', 'w', 'l', ...MODEL_KEYS]);

/** Logical cards of a library: comments out, "+" continuations joined, line numbers kept. */
function cards(text) {
  const out = [];
  String(text).split(/\r?\n/).forEach((l, i) => {
    const t = l.replace(/;.*$/, '').replace(/\s\$.*$/, '').trim();
    if (!t || t[0] === '*') return;
    if (t[0] === '+' && out.length) out[out.length - 1].text += ' ' + t.slice(1).trim(); else out.push({ text: t, line: i + 1 });
  });
  return out;
}

export function parseParams(body) {
  const params = {}, ignored = [], expr = [];
  const s = body.replace(/[()]/g, ' ').replace(/\s*=\s*/g, '=');
  for (const kv of s.split(/\s+/).filter(Boolean)) {
    const eq = kv.indexOf('='); if (eq < 0) continue;
    let k = kv.slice(0, eq).toLowerCase(), v = kv.slice(eq + 1);
    if (k in ALIAS) k = ALIAS[k] || k;
    if (/^[{'"]/.test(v)) { expr.push(k); continue; }
    const x = parseValue(v);
    if (Number.isNaN(x)) { expr.push(k); continue; }
    if (USED.has(k)) params[k] = x; else if (k !== 'level') ignored.push(k);
  }
  return { params, ignored, expr };
}

export function readLibrary(text) {
  const models = {}, subckts = {}, sections = {}, includes = [], problems = [];
  let section = null, open = null;
  for (const c of cards(text)) {
    const tk = c.text.split(/\s+/), head = tk[0].toLowerCase();
    if (head === '.lib') {
      if (tk.length >= 3) includes.push(tk.slice(1).join(' ')); else if (tk[1]) { section = tk[1].toLowerCase(); sections[section] = sections[section] || []; sections[section].push(c.line); }
      continue;
    }
    if (head === '.endl') { section = null; continue; }
    if (head === '.include' || head === '.inc') { includes.push(tk.slice(1).join(' ').replace(/^["']|["']$/g, '')); continue; }
    if (head === '.subckt') {
      if (open) problems.push({ line: c.line, message: msg('ccem.models.nested_subckt', { line: c.line }) });
      open = { name: (tk[1] || '').toLowerCase(), ports: tk.slice(2).filter((x) => !/=/.test(x) && x.toLowerCase() !== 'params:'), lines: [], line: c.line, section, needs: { models: new Set(), subckts: new Set() } };
      continue;
    }
    if (head === '.ends') { if (open) { subckts[open.name] = { ...open, needs: { models: [...open.needs.models], subckts: [...open.needs.subckts] } }; open = null; } continue; }
    if (head === '.model') {
      const name = tk[1], kind = (tk[2] || '').replace(/\(.*$/, '').toLowerCase(), body = c.text.split(/\s+/).slice(3).join(' ') + ' ' + (/\(/.test(tk[2] || '') ? tk[2].replace(/^[^(]*/, '') : '');
      const k = KIND[kind] || kind.toUpperCase(), { params, ignored, expr } = parseParams(c.text.replace(/^\S+\s+\S+\s+\S+/, '') + ' ' + (tk[2] || '').replace(/^[^(]*/, ''));
      void body;
      const lvl = params.level !== undefined ? params.level : undefined;
      const lv = /level\s*=\s*(\d+)/i.exec(c.text); const level = lv ? Number(lv[1]) : 1;
      const m = { name, kind: k, params, used: Object.keys(params), ignored: [...new Set([...ignored, ...expr.map((e) => e + ' (expression)')])], unsupported: !KIND[kind], level, line: c.line, section };
      void lvl;
      (open ? open.lines : []).push(c.text);
      models[(name || '').toLowerCase()] = m;
      continue;
    }
    if (c.text[0] === '.') { if (open) open.lines.push(c.text); continue; }
    if (open) {
      open.lines.push(c.text);
      const K = tk[0][0].toUpperCase();
      if (K === 'X') { const args = tk.slice(1).filter((x) => !/=/.test(x)); if (args.length) open.needs.subckts.add(args[args.length - 1].toLowerCase()); }
      else if (K === 'D' && tk[3]) open.needs.models.add(tk[3].toLowerCase());
      else if (K === 'Q' && tk[4]) open.needs.models.add(tk[4].toLowerCase());
      else if (K === 'M' && tk[5]) open.needs.models.add(tk[5].toLowerCase());
    }
  }
  if (open) problems.push({ line: open.line, message: msg('ccem.models.no_ends', { line: open.line, name: open.name }) });
  return { models, subckts, sections, includes, problems };
}

/** One normalized .model card holding only the parameters the solver uses. */
export function modelCard(m) {
  const kind = m.kind;
  return '.model ' + m.name + ' ' + kind + '(' + Object.entries(m.params).filter(([k]) => k !== 'level').map(([k, v]) => k + '=' + String(v)).join(' ') + ')';
}

/** Names a deck refers to: D / Q / M models and X subcircuits (lower case). */
export function deckRefs(text) {
  const models = new Set(), subs = new Set(), defined = new Set(), definedSub = new Set();
  for (const c of cards(text)) {
    const tk = c.text.split(/\s+/), K = tk[0][0].toUpperCase(), head = tk[0].toLowerCase();
    if (head === '.model') { defined.add((tk[1] || '').toLowerCase()); continue; }
    if (head === '.subckt') { definedSub.add((tk[1] || '').toLowerCase()); continue; }
    if (tk[0][0] === '.' || tk[0][0] === '+') continue;
    if (K === 'X') { const a = tk.slice(1).filter((x) => !/=/.test(x)); if (a.length) subs.add(a[a.length - 1].toLowerCase()); }
    else if (K === 'D' && tk[3]) models.add(tk[3].toLowerCase());
    else if (K === 'Q' && tk[4]) models.add(tk[4].toLowerCase());
    else if (K === 'M' && tk[5]) models.add(tk[5].toLowerCase());
  }
  return { models, subs, defined, definedSub };
}

export function resolveDeck(deckText, libraryTexts, { section = null } = {}) {
  const libs = libraryTexts.map((t) => readLibrary(t)), problems = [];
  for (const l of libs) problems.push(...l.problems);
  const refs = deckRefs(deckText), addModels = new Map(), addSubs = new Map(), missing = [], levels = [], ignored = [];
  const inScope = (x) => !x.section || !section || x.section === String(section).toLowerCase() || false;
  const findModel = (n) => { for (const l of libs) { const m = l.models[n]; if (m && (inScope(m) || !section)) return m; } for (const l of libs) if (l.models[n]) return l.models[n]; return null; };
  const findSub = (n) => { for (const l of libs) { const s = l.subckts[n]; if (s) return s; } return null; };
  const needModel = (n) => {
    if (refs.defined.has(n) || addModels.has(n)) return;
    const m = findModel(n); if (!m) { missing.push(n); return; }
    addModels.set(n, m); if (m.ignored.length) ignored.push({ model: m.name, params: m.ignored }); if (m.kind.endsWith('MOS') && m.level > 1) levels.push({ model: m.name, level: m.level });
    if (m.unsupported) problems.push({ message: msg('ccem.models.unsupported', { name: m.name, kind: m.kind }) });
  };
  const needSub = (n, depth = 0) => {
    if (refs.definedSub.has(n) || addSubs.has(n)) return;
    const s = findSub(n); if (!s) { missing.push(n); return; }
    if (depth > 20) { problems.push({ message: msg('ccem.models.deep', { name: n }) }); return; }
    addSubs.set(n, s);
    for (const x of s.needs.models) needModel(x);
    for (const x of s.needs.subckts) needSub(x, depth + 1);
  };
  for (const n of refs.models) needModel(n);
  for (const n of refs.subs) needSub(n);
  const body = String(deckText).replace(/\r?\n\s*\.end\s*$/i, '').replace(/\s+$/, '');
  const parts = [body];
  for (const [, m] of addModels) if (!m.unsupported) parts.push(modelCard(m));
  for (const [, s] of addSubs) {
    // models written inside the subcircuit are carried by the .subckt body itself; keep the body as the maker wrote it
    parts.push('.subckt ' + s.name + ' ' + s.ports.join(' '), ...s.lines, '.ends ' + s.name);
  }
  parts.push('.end', '');
  return { text: parts.join('\n'), added: { models: [...addModels.keys()], subckts: [...addSubs.keys()] }, missing: [...new Set(missing)], ignored, levels, problems, includes: libs.flatMap((l) => l.includes) };
}

/** A small invented library for the page's "example" button and for tests: not a real part, not any maker's data. */
export const EXAMPLE_LIBRARY = [
  '* Example library (made up for illustration, not any maker\'s part)',   // i18n-ignore: example SPICE library text
  '.model DEXAMPLE D(is=2e-14 n=1.05 rs=0.08 cjo=15p vj=0.7 m=0.4 tt=5n bv=100 ibv=1e-5 xti=3 eg=1.11)',
  '.model QEXAMPLE NPN(is=1e-14 bf=150 vaf=80 cje=8p cjc=4p tf=0.4n ikf=0.3 nk=0.6)',
  '.model MEXAMPLE NMOS(level=3 vto=2.8 kp=1.2 lambda=0.01 rd=0.02 rs=0.01 cgso=2n cgdo=0.4n gamma=0.4 theta=0.08)',
  '.subckt AMPEXAMPLE inp inn out',
  'Rin inp inn 10meg',   // i18n-ignore: example SPICE library text
  'E1 mid 0 inp inn 100000',
  'Rp mid out 100',
  'Cp out 0 1p',   // i18n-ignore: example SPICE library text
  '.ends AMPEXAMPLE',
  '',
].join('\n');
