/* SPDX-License-Identifier: Apache-2.0 */
/**
 * spice.js — SPICE netlists in and out for the circuit solver (0.12 EC.7). Own code; the card syntax is the public SPICE2 / SPICE3 input
 * language (Nagel 1975; the SPICE3f user's manual, UC Berkeley, ch. 2-4, read as a file format). No simulator source was read.
 *
 * readSpice(text)  → { circuit, analyses, problems, params, subckts }   what parseDeck reads, plus: .param with {name} and bare-name use,
 *                    .subckt / .ends with X instances flattened (nested, any depth up to 20), .model cards anywhere, PWL sources.
 *                    Cards we do not act on are named in `problems` (never guessed): .include, .lib, .ic, .options, .temp, F, H, T, B … (K, mutual inductance, is read since 0.12 CL.2)
 * writeSpice(circuit, analyses, { title }) → text. Every element, one .model card per device, the analysis cards, .end.
 *                    readSpice(writeSpice(c)) gives the same circuit (the test checks it by solving both).
 */
import { Circuit, parseDeck, parseValue, problem, MODEL_KEYS } from './circuit.js';
import { msg } from './messages.js';

const NODE_COUNT = { R: 2, C: 2, L: 2, V: 2, I: 2, D: 2, Q: 3, M: 4, E: 4, G: 4, S: 4 };

/** Physical lines → logical cards: comments out, "+" continuation joined. The title line is kept as cards[0].title. */
function cards(text) {
  const raw = String(text).split(/\r?\n/), out = [];
  const hasTitle = !!raw.length && raw[0].trim()[0] !== '.';
  raw.forEach((l, i) => {
    if (i === 0 && hasTitle) return;
    const t = l.replace(/;.*$/, '').replace(/\s\$.*$/, '').trim();
    if (!t || t[0] === '*') return;
    if (t[0] === '+' && out.length) out[out.length - 1].text += ' ' + t.slice(1).trim(); else out.push({ text: t, line: i + 1 });
  });
  return { title: hasTitle ? raw[0].trim() : '', list: out };
}

/** Replace {name} and whole-token names by their .param values (numbers only: no arithmetic, said so in the problems when an expression appears). */
function substitute(text, params, problems, line) {
  let t = text.replace(/\{([^}]*)\}/g, (all, inner) => {
    const k = inner.trim().toLowerCase();
    if (k in params) return String(params[k]);
    if (!Number.isNaN(parseValue(k))) return k;
    problems.push(problem('deck.param', 'Line ' + line + ': {' + inner.trim() + '} is not a parameter this deck defines (expressions are not worked out).', { line }));
    return '0';
  });
  if (Object.keys(params).length) t = t.split(/(\s+|=|\(|\))/).map((tok, i) => (i > 0 && Object.hasOwn(params, tok.toLowerCase()) ? String(params[tok.toLowerCase()]) : tok)).join('');
  return t;
}

export function readSpice(text) {
  const { title, list } = cards(text), problems = [], params = {}, subckts = {}, top = [];
  // pass 1: parameters and subcircuit bodies
  let open = null;
  for (const c of list) {
    const head = c.text.split(/\s+/)[0].toLowerCase();
    if (head === '.param') { for (const m of c.text.slice(6).matchAll(/([A-Za-z_][\w.]*)\s*=\s*\{?\s*([^\s}]+)\s*\}?/g)) { const v = parseValue(m[2]); if (Number.isNaN(v)) problems.push(problem('deck.param', msg('ccem.spice.param', { line: c.line, name: m[1] }), { line: c.line })); else params[m[1].toLowerCase()] = v; } continue; }
    if (head === '.subckt') { const tk = c.text.split(/\s+/); if (open) problems.push(problem('deck.subckt', msg('ccem.models.nested_subckt', { line: c.line }), { line: c.line })); open = { name: (tk[1] || '').toLowerCase(), ports: tk.slice(2).filter((x) => !/=/.test(x)), body: [], line: c.line }; continue; }
    if (head === '.ends') { if (open) subckts[open.name] = open; open = null; continue; }
    if (head === '.end') break;
    (open ? open.body : top).push(c);
  }
  if (open) problems.push(problem('deck.subckt', msg('ccem.models.no_ends', { line: open.line, name: open.name }), { line: open.line }));
  // pass 2: flatten X instances
  const flat = [];
  const emit = (c, path, map, depth) => {
    const text = substitute(c.text, params, problems, c.line), tk = text.split(/\s+/), K = tk[0][0].toUpperCase();
    if (tk[0][0] === '.') { if (!path || /^\.model$/i.test(tk[0])) flat.push({ text, line: c.line }); return; }
    const node = (n) => (!path ? n : n === '0' || /^gnd$/i.test(n) ? n : map.has(n.toLowerCase()) ? map.get(n.toLowerCase()) : path + '.' + n);
    const name = path ? tk[0] + '.' + path : tk[0];
    if (K === 'X') {
      const args = tk.slice(1).filter((x) => !/=/.test(x)), sub = subckts[(args[args.length - 1] || '').toLowerCase()], actual = args.slice(0, -1).map(node);
      if (!sub) { problems.push(problem('deck.subckt', msg('ccem.spice.undefined_subckt', { line: c.line, name: tk[0], sub: args[args.length - 1] || '' }), { line: c.line })); return; }
      if (actual.length !== sub.ports.length) { problems.push(problem('deck.subckt', 'Line ' + c.line + ': ' + tk[0] + ' gives ' + actual.length + ' nodes; ' + sub.name + ' has ' + sub.ports.length + '.', { line: c.line })); return; }
      if (depth >= 20) { problems.push(problem('deck.subckt', msg('ccem.spice.deep', { line: c.line }), { line: c.line })); return; }
      const m2 = new Map(sub.ports.map((p, i) => [p.toLowerCase(), actual[i]]));
      for (const b of sub.body) emit(b, path ? tk[0] + '.' + path : tk[0], m2, depth + 1);
      return;
    }
    const nn = NODE_COUNT[K];
    if (!nn || !path) { flat.push({ text: path ? [name, ...tk.slice(1)].join(' ') : text, line: c.line }); return; }
    flat.push({ text: [name, ...tk.slice(1, 1 + nn).map(node), ...tk.slice(1 + nn)].join(' '), line: c.line });
  };
  for (const c of top) emit(c, '', null, 0);
  // the solver's own card reader does the rest; line numbers are mapped back
  const deck = parseDeck([title || 'deck', ...flat.map((f) => f.text)].join('\n'));
  for (const p of deck.problems) { const src = flat[(p.line || 0) - 2]; if (src) { p.message = p.message.replace(/^Line \d+/, 'Line ' + src.line); p.line = src.line; } }
  deck.circuit.title = title;
  return { circuit: deck.circuit, analyses: deck.analyses, problems: [...problems, ...deck.problems], params, subckts: Object.keys(subckts) };
}

const num = (v) => { const s = String(Number(v)); return s; };
function waveText(w = {}) {
  const parts = [];
  if (w.dc !== undefined || !(w.sin || w.pulse || w.pwl)) parts.push('DC ' + num(w.dc || 0));
  if (w.ac) parts.push('AC ' + num(w.ac.mag) + (w.ac.phase ? ' ' + num(w.ac.phase) : ''));
  if (w.sin) parts.push('SIN(' + [w.sin.off || 0, w.sin.amp || 0, w.sin.freq || 0, w.sin.delay || 0, w.sin.damp || 0, w.sin.phase || 0].map(num).join(' ') + ')');
  if (w.pulse) { const p = w.pulse, a = [p.v1 || 0, p.v2 || 0, p.td || 0, p.tr || 0, p.tf || 0]; if (p.pw !== undefined) { a.push(p.pw); if (p.per !== undefined && Number.isFinite(p.per)) a.push(p.per); } parts.push('PULSE(' + a.map(num).join(' ') + ')'); }
  if (w.pwl) parts.push('PWL(' + w.pwl.map((p) => num(p[0]) + ' ' + num(p[1])).join(' ') + ')');
  return parts.join(' ');
}
const MODEL_OUT = { Is: 'is', n: 'n', bf: 'bf', br: 'br', kp: 'kp', vto: 'vto', lambda: 'lambda', w: 'w', l: 'l', ...Object.fromEntries(MODEL_KEYS.map((k) => [k, k])) };

/** Write a circuit (and its analyses) as a SPICE deck. Names keep their first letter as the element kind; a name that does not gets the letter in front. */
export function writeSpice(circuit, analyses = [], { title } = {}) {
  const L = [String(title ?? circuit.title ?? '').replace(/[\r\n]+/g, ' ') || 'CadCraft circuit'], models = [], seen = new Map();
  const nm = (e) => (e.name[0].toUpperCase() === e.kind ? e.name : e.kind + e.name).replace(/\s+/g, '_');
  const model = (e) => {
    const md = typeof e.p.model === 'string' ? (circuit.models[e.p.model] || {}) : (e.p.model || {});
    const kind = e.kind === 'D' ? 'D' : e.kind === 'Q' ? (md.type === 'pnp' ? 'PNP' : 'NPN') : (md.type === 'pmos' ? 'PMOS' : 'NMOS');
    const body = Object.entries(md).filter(([k, v]) => MODEL_OUT[k] && Number.isFinite(v)).map(([k, v]) => MODEL_OUT[k] + '=' + num(v)).join(' '), key = kind + '|' + body;
    if (!seen.has(key)) { const name = (typeof e.p.model === 'string' && ![...seen.values()].includes(e.p.model) ? e.p.model : 'm' + (seen.size + 1) + kind.toLowerCase()).replace(/\s+/g, '_'); seen.set(key, name); models.push('.model ' + name + ' ' + kind + '(' + body + ')'); }
    return seen.get(key);
  };
  let noted = false;
  for (const e of circuit.elements) {
    const n = e.nodes.join(' ');
    if (e.p.synth && !noted) { noted = true; L.push(/* i18n-ignore: a comment written into the SPICE deck */ '* CL.2: the sources and resistors named like U1.o, U1.r, U1.ia are the pins of logic parts; their event-driven behavior (thresholds, delay, state) is NOT in this deck, the sources are written at their start level only'); }
    if (e.kind === 'R' || e.kind === 'C' || e.kind === 'L') L.push(nm(e) + ' ' + n + ' ' + num(e.p.value) + (e.p.ic !== undefined ? ' ic=' + num(e.p.ic) : ''));
    else if (e.kind === 'V' || e.kind === 'I') L.push(nm(e) + ' ' + n + ' ' + waveText(e.p.wave));
    else if (e.kind === 'E') L.push(nm(e) + ' ' + n + ' ' + num(e.p.gain));
    else if (e.kind === 'G') L.push(nm(e) + ' ' + n + ' ' + num(e.p.gm));
    else if (e.kind === 'S') L.push(nm(e) + ' ' + n + ['vt', 'vh', 'ron', 'roff'].filter((k) => e.p[k] !== undefined).map((k) => ' ' + k + '=' + num(e.p[k])).join(''));
    else if (e.kind === 'D') L.push(nm(e) + ' ' + n + ' ' + model(e));
    else if (e.kind === 'Q') L.push(nm(e) + ' ' + n + ' ' + model(e));
    else if (e.kind === 'M') L.push(nm(e) + ' ' + n + ' ' + e.nodes[2] + ' ' + model(e)); // the bulk is written on the source: the model has three pins
  }
  for (const e of circuit.elements) if (e.kind === 'L') for (const mu of e.p.mutual || []) if (e.name < mu.with) { const o = circuit.elements.find((q) => q.name === mu.with); L.push('K' + nm(e).replace(/\./g, '_') + ' ' + nm(e) + ' ' + nm(o) + ' ' + num(mu.m / Math.sqrt(e.p.value * o.p.value))); }   // CL.2: coupled inductors
  L.push(...models);
  for (const a of analyses) {
    if (a.type === 'op') L.push('.op');
    else if (a.type === 'dc') L.push('.dc ' + a.source + ' ' + num(a.start) + ' ' + num(a.stop) + ' ' + num(a.step));
    else if (a.type === 'ac') L.push('.ac ' + (a.mode || 'dec') + ' ' + num(a.points) + ' ' + num(a.fstart) + ' ' + num(a.fstop));
    else if (a.type === 'tran') L.push('.tran ' + num(a.tstep) + ' ' + num(a.tstop) + (a.uic ? ' uic' : ''));
  }
  L.push('.end', '');
  return L.join('\n');
}

export { Circuit };
