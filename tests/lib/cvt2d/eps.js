/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — file-format reader. */
/**
 * eps.js — Encapsulated PostScript (.eps, and the PostScript inside an old Illustrator .ai) drawn as lines, Bezier curves and fills.
 * A small PostScript interpreter written from the public PostScript Language Reference structure (operand stack, dictionary stack, procedures,
 * the path and graphics-state operators). It runs the file's own prolog, so the abbreviations an exporter defines (/m {moveto} def …) work.
 * Drawn: newpath / moveto / lineto / curveto / rmoveto / rlineto / rcurveto / arc / arcn / closepath, stroke, fill, eofill, rectfill / rectstroke,
 * ufill / ustroke, gsave / grestore, the matrix operators, setrgbcolor / setgray / setcmykcolor / setcolor with DeviceRGB, DeviceGray, DeviceCMYK,
 * control (if, ifelse, for, repeat, loop, forall, stopped), dictionaries, arrays and the arithmetic an exporter's prolog uses.
 * Skipped (and counted): text (show), images (image, colorimage, imagemask, shfill gradients), clipping (clip), patterns, embedded fonts (eexec),
 * line width and dash (drawn as plain lines), anything that needs a device (setpagedevice).
 * Safety: capped steps and path size; no file or system operator is run.
 *   readEps(bytes) → { svg, notes, stats, empty }
 */
import { Canvas } from './svg.js';

const MM = 25.4 / 72;
const latin = (u8) => { let s = ''; const C = 0x8000; for (let i = 0; i < u8.length; i += C) s += String.fromCharCode.apply(null, u8.subarray(i, i + C)); return s; };
const R = (v) => Math.round(v * 1e4) / 1e4;
const mmul = (m, n) => [m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3], m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3], m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5]];
const tp = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const hex2 = (v) => Math.max(0, Math.min(255, Math.round(v * 255))).toString(16).padStart(2, '0');
const rgb = (r, g, b) => '#' + hex2(r) + hex2(g) + hex2(b);
const clamp01 = (v) => Math.max(0, Math.min(1, +v || 0));

class Mark { }
const MARK = new Mark();
class PSName { constructor(n, lit) { this.n = n; this.lit = lit; } }
class Proc { constructor(items) { this.items = items; } }
class Str { constructor(s) { this.s = s; } }

function tokenize(src, from, onSkipData) {
  // returns an iterator-like object: next() → token | undefined
  let i = from;
  const n = src.length;
  const isWs = (c) => c === 32 || c === 10 || c === 13 || c === 9 || c === 12 || c === 0;
  const isDelim = (c) => c === 40 || c === 41 || c === 60 || c === 62 || c === 91 || c === 93 || c === 123 || c === 125 || c === 47 || c === 37;
  const next = () => {
    for (;;) {
      while (i < n && isWs(src.charCodeAt(i))) i++;
      if (i >= n) return undefined;
      const c = src.charCodeAt(i);
      if (c === 37) {   // comment: handle %%BeginBinary / %%BeginData byte counts
        let e = src.indexOf('\n', i), e2 = src.indexOf('\r', i); if (e < 0 || (e2 >= 0 && e2 < e)) e = e2; if (e < 0) e = n;
        const line = src.slice(i, e);
        const m = /^%%Begin(?:Binary|Data):\s*(\d+)(?:\s+\w+)?(?:\s+(?:Bytes|Lines))?/.exec(line);
        i = e;
        if (m && !/Lines/.test(line)) { i = Math.min(n, e + 1 + +m[1]); }
        continue;
      }
      if (c === 40) {   // string
        let depth = 1, j = i + 1, out = '';
        while (j < n && depth > 0) {
          const d = src[j];
          if (d === '\\') { const x = src[j + 1]; j += 2; if (x === 'n') out += '\n'; else if (x === 'r') out += '\r'; else if (x === 't') out += '\t'; else if (x >= '0' && x <= '7') { let o = x; while (o.length < 3 && src[j] >= '0' && src[j] <= '7') o += src[j++]; out += String.fromCharCode(parseInt(o, 8) & 255); } else if (x === '\n') { /* line continuation */ } else out += x; continue; }
          if (d === '(') depth++; else if (d === ')') { depth--; if (!depth) break; }
          out += d; j++;
        }
        i = j + 1; return new Str(out);
      }
      if (c === 60) {
        if (src[i + 1] === '<') { i += 2; return new PSName('<<', false); }
        if (src[i + 1] === '~') { const e = src.indexOf('~>', i); i = e < 0 ? n : e + 2; return new Str(''); }
        const e = src.indexOf('>', i); const h = src.slice(i + 1, e < 0 ? n : e).replace(/\s+/g, ''); i = e < 0 ? n : e + 1;
        let out = ''; for (let k = 0; k < h.length; k += 2) out += String.fromCharCode(parseInt(h.substr(k, 2).padEnd(2, '0'), 16) || 0);
        return new Str(out);
      }
      if (c === 62) { if (src[i + 1] === '>') { i += 2; return new PSName('>>', false); } i++; continue; }
      if (c === 91) { i++; return new PSName('[', false); }
      if (c === 93) { i++; return new PSName(']', false); }
      if (c === 123) { i++; return new PSName('{', false); }
      if (c === 125) { i++; return new PSName('}', false); }
      if (c === 41) { i++; continue; }
      let lit = false, j = i;
      if (c === 47) { lit = true; j++; if (src[j] === '/') j++; }
      const s0 = j;
      while (j < n && !isWs(src.charCodeAt(j)) && !isDelim(src.charCodeAt(j))) j++;
      const w = src.slice(s0, j); i = j;
      if (!lit) {
        if (/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(w)) return parseFloat(w);
        const r = /^(\d+)#([0-9A-Za-z]+)$/.exec(w); if (r) return parseInt(r[2], +r[1]);
      }
      return new PSName(w, lit);
    }
  };
  return { next, pos: () => i, seek: (k) => { i = k; }, src };
}

export function readEps(bytes) {
  let u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const notes = [];
  // DOS EPS binary header: C5 D0 D3 C6, then offsets of the PostScript section
  if (u[0] === 0xc5 && u[1] === 0xd0 && u[2] === 0xd3 && u[3] === 0xc6) { const o = u[4] | u[5] << 8 | u[6] << 16 | u[7] << 24, l = u[8] | u[9] << 8 | u[10] << 16 | u[11] << 24; u = u.subarray(o, o + l); notes.push('A preview picture in the file is ignored; the PostScript is drawn.'); }
  let src = latin(u);
  if (!/^%!/.test(src.slice(0, 4)) && !/%!PS/.test(src.slice(0, 1024))) throw new Error('Not a PostScript / EPS file');
  const bb = /%%BoundingBox:\s*([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)/.exec(src);
  const cv = new Canvas({ mm: MM });
  const stats = { strokes: 0, fills: 0, text: 0, images: 0, clips: 0, errors: 0, steps: 0 };
  const MAX_STEPS = 6e6, MAX_ITEMS = 120000;
  const stack = [];
  const systemdict = new Map(), userdict = new Map(); const dstack = [systemdict, userdict];
  const gsStack = [];
  let gs = { ctm: [1, 0, 0, 1, 0, 0], color: '#000000', fc: '#000000', sc: '#000000', cur: null };
  const setBoth = (c) => { gs.color = c; gs.fc = c; gs.sc = c; };
  let path = [], start = null, cp = null;   // path segments in device space: ['M',x,y] ['L',x,y] ['C',x1,y1,x2,y2,x3,y3] ['Z']
  const newPath = () => { path = []; start = null; cp = null; };
  const popN = (k) => { if (stack.length < k) throw new Error('stackunderflow'); return stack.splice(stack.length - k, k); };
  const num = (v) => { if (typeof v !== 'number') throw new Error('typecheck'); return v; };
  const pushPt = (kind, x, y) => { const [dx, dy] = tp(gs.ctm, x, y); path.push([kind, dx, dy]); cp = [dx, dy]; if (kind === 'M') start = [dx, dy]; };
  const dpath = () => { let d = ''; for (const s of path) { if (s[0] === 'M') d += 'M' + R(s[1] * MM) + ' ' + R(-s[2] * MM); else if (s[0] === 'L') d += 'L' + R(s[1] * MM) + ' ' + R(-s[2] * MM); else if (s[0] === 'C') d += 'C' + [1, 3, 5].map((k) => R(s[k] * MM) + ' ' + R(-s[k + 1] * MM)).join(' '); else d += 'Z'; } return d; };
  let items = 0;
  const paint = (kind, rule) => {
    if (!path.length || items > MAX_ITEMS) return;
    const d = dpath(); items++;
    if (kind === 'fill') { cv.rawPath('Fills', d, { fill: gs.fc, stroke: null, rule }); stats.fills++; } else { cv.rawPath('Lines', d, { stroke: gs.sc, fill: null }); stats.strokes++; }
  };
  const arcSegs = (cx, cy, r, a0, a1, ccw) => {
    let sweep = a1 - a0; if (ccw) { while (sweep < 0) sweep += 360; if (sweep === 0 && a1 !== a0) sweep = 360; } else { while (sweep > 0) sweep -= 360; }
    const n = Math.max(1, Math.ceil(Math.abs(sweep) / 90)), da = sweep / n * Math.PI / 180, k = 4 / 3 * Math.tan(da / 4), out = [];
    for (let i = 0; i < n; i++) {
      const A = a0 * Math.PI / 180 + i * da, B = A + da;
      const p0 = [cx + r * Math.cos(A), cy + r * Math.sin(A)], p3 = [cx + r * Math.cos(B), cy + r * Math.sin(B)];
      const p1 = [p0[0] - k * r * Math.sin(A), p0[1] + k * r * Math.cos(A)], p2 = [p3[0] + k * r * Math.sin(B), p3[1] - k * r * Math.cos(B)];
      out.push([p0, p1, p2, p3]);
    }
    return out;
  };
  const doArc = (x, y, r, a0, a1, ccw) => {
    const segs = arcSegs(x, y, r, a0, a1, ccw);
    if (!segs.length) return;
    if (cp) pushPt('L', segs[0][0][0], segs[0][0][1]); else pushPt('M', segs[0][0][0], segs[0][0][1]);
    for (const [, p1, p2, p3] of segs) { const a = tp(gs.ctm, p1[0], p1[1]), b = tp(gs.ctm, p2[0], p2[1]), c = tp(gs.ctm, p3[0], p3[1]); path.push(['C', a[0], a[1], b[0], b[1], c[0], c[1]]); cp = c; }
  };
  const lookup = (name) => { for (let k = dstack.length - 1; k >= 0; k--) if (dstack[k].has(name)) return dstack[k].get(name); return undefined; };
  const truthy = (v) => v === true;
  let exiting = false, stopping = false;
  const runItems = (items) => { for (let k = 0; k < items.length; k++) { run(items[k]); if (exiting || stopping) return; } };
  const exec = (v) => { if (v instanceof Proc) runItems(v.items); else if (v instanceof PSName && !v.lit) run(v); else if (typeof v === 'function') v(); else stack.push(v); };
  const op = (name, fn) => systemdict.set(name, fn);
  const m6 = (a) => (Array.isArray(a) && a.length === 6 ? a : [1, 0, 0, 1, 0, 0]);
  const cmyk = (c, m, y, k) => rgb((1 - clamp01(c)) * (1 - clamp01(k)), (1 - clamp01(m)) * (1 - clamp01(k)), (1 - clamp01(y)) * (1 - clamp01(k)));
  // ----- operators
  op('pop', () => { popN(1); }); op('exch', () => { const [a, b] = popN(2); stack.push(b, a); }); op('dup', () => { const a = popN(1)[0]; stack.push(a, a); });
  op('copy', () => { const n = num(popN(1)[0]); if (n > 0) { const s = stack.slice(stack.length - n); stack.push(...s); } });
  op('index', () => { const n = num(popN(1)[0]); stack.push(stack[stack.length - 1 - n]); });
  op('roll', () => { const [n, j0] = popN(2); if (n <= 0 || n > stack.length) return; const part = stack.splice(stack.length - n, n); const j = ((j0 % n) + n) % n; stack.push(...part.slice(n - j), ...part.slice(0, n - j)); });
  op('clear', () => { stack.length = 0; }); op('count', () => { stack.push(stack.length); });
  op('mark', () => { stack.push(MARK); }); op('[', () => { stack.push(MARK); }); op('<<', () => { stack.push(MARK); });
  op('cleartomark', () => { while (stack.length && stack.pop() !== MARK); });
  const toMark = () => { const i = stack.lastIndexOf(MARK); if (i < 0) throw new Error('unmatchedmark'); return stack.splice(i, stack.length - i).slice(1); };
  op(']', () => { stack.push(toMark()); });
  op('>>', () => { const a = toMark(), m = new Map(); for (let k = 0; k + 1 < a.length; k += 2) m.set(a[k] instanceof PSName ? a[k].n : String(a[k]), a[k + 1]); stack.push(m); });
  op('counttomark', () => { const i = stack.lastIndexOf(MARK); stack.push(i < 0 ? 0 : stack.length - i - 1); });
  op('add', () => { const [a, b] = popN(2); stack.push(num(a) + num(b)); }); op('sub', () => { const [a, b] = popN(2); stack.push(num(a) - num(b)); });
  op('mul', () => { const [a, b] = popN(2); stack.push(num(a) * num(b)); }); op('div', () => { const [a, b] = popN(2); stack.push(num(a) / num(b)); });
  op('idiv', () => { const [a, b] = popN(2); stack.push(Math.trunc(num(a) / num(b))); }); op('mod', () => { const [a, b] = popN(2); stack.push(num(a) % num(b)); });
  op('neg', () => { stack.push(-num(popN(1)[0])); }); op('abs', () => { stack.push(Math.abs(num(popN(1)[0]))); });
  op('sqrt', () => { stack.push(Math.sqrt(num(popN(1)[0]))); }); op('floor', () => { stack.push(Math.floor(num(popN(1)[0]))); }); op('ceiling', () => { stack.push(Math.ceil(num(popN(1)[0]))); });
  op('round', () => { stack.push(Math.round(num(popN(1)[0]))); }); op('truncate', () => { stack.push(Math.trunc(num(popN(1)[0]))); });
  op('cvi', () => { const v = popN(1)[0]; stack.push(typeof v === 'number' ? Math.trunc(v) : Math.trunc(parseFloat(v?.s ?? 0)) || 0); }); op('cvr', () => { const v = popN(1)[0]; stack.push(typeof v === 'number' ? v : parseFloat(v?.s ?? 0) || 0); });
  op('sin', () => { stack.push(Math.sin(num(popN(1)[0]) * Math.PI / 180)); }); op('cos', () => { stack.push(Math.cos(num(popN(1)[0]) * Math.PI / 180)); });
  op('atan', () => { const [a, b] = popN(2); let d = Math.atan2(num(a), num(b)) * 180 / Math.PI; if (d < 0) d += 360; stack.push(d); });
  op('exp', () => { const [a, b] = popN(2); stack.push(Math.pow(num(a), num(b))); }); op('ln', () => { stack.push(Math.log(num(popN(1)[0]))); }); op('log', () => { stack.push(Math.log10(num(popN(1)[0]))); });
  op('max', () => { const [a, b] = popN(2); stack.push(Math.max(a, b)); }); op('min', () => { const [a, b] = popN(2); stack.push(Math.min(a, b)); });
  op('true', () => { stack.push(true); }); op('false', () => { stack.push(false); }); op('null', () => { stack.push(null); });
  const cmp = (f) => () => { const [a, b] = popN(2); const x = a instanceof Str ? a.s : a instanceof PSName ? a.n : a, y = b instanceof Str ? b.s : b instanceof PSName ? b.n : b; stack.push(f(x, y)); };
  op('eq', cmp((a, b) => a === b)); op('ne', cmp((a, b) => a !== b)); op('gt', cmp((a, b) => a > b)); op('ge', cmp((a, b) => a >= b)); op('lt', cmp((a, b) => a < b)); op('le', cmp((a, b) => a <= b));
  op('and', () => { const [a, b] = popN(2); stack.push(typeof a === 'boolean' ? a && b : a & b); }); op('or', () => { const [a, b] = popN(2); stack.push(typeof a === 'boolean' ? a || b : a | b); });
  op('not', () => { const a = popN(1)[0]; stack.push(typeof a === 'boolean' ? !a : ~a); }); op('xor', () => { const [a, b] = popN(2); stack.push(typeof a === 'boolean' ? a !== b : a ^ b); });
  op('bitshift', () => { const [a, b] = popN(2); stack.push(b >= 0 ? a << b : a >> -b); });
  op('if', () => { const [c, p] = popN(2); if (truthy(c)) exec(p); }); op('ifelse', () => { const [c, p, q] = popN(3); exec(truthy(c) ? p : q); });
  op('repeat', () => { const [n, p] = popN(2); for (let k = 0; k < n; k++) { exec(p); if (exiting) { exiting = false; break; } if (stopping) break; } });
  op('loop', () => { const [p] = popN(1); for (let k = 0; k < 1e6; k++) { exec(p); if (exiting) { exiting = false; break; } if (stopping) break; } });
  op('for', () => { const [a, b, c, p] = popN(4); if (!b) return; for (let v = a; b > 0 ? v <= c : v >= c; v += b) { stack.push(v); exec(p); if (exiting) { exiting = false; break; } if (stopping) break; } });
  op('exit', () => { exiting = true; });
  op('forall', () => { const [o, p] = popN(2); const arr = Array.isArray(o) ? o : o instanceof Str ? [...o.s].map((c) => c.charCodeAt(0)) : o instanceof Map ? null : []; if (o instanceof Map) { for (const [k, v] of o) { stack.push(new PSName(k, true), v); exec(p); if (exiting) { exiting = false; break; } } return; } for (const v of arr) { stack.push(v); exec(p); if (exiting) { exiting = false; break; } if (stopping) break; } });
  op('exec', () => { exec(popN(1)[0]); }); op('stopped', () => { const p = popN(1)[0]; const sl = stack.length; let bad = false; try { exec(p); } catch { bad = true; } if (stopping) { stopping = false; bad = true; } stack.push(bad); });
  op('stop', () => { stopping = true; }); op('quit', () => { stopping = true; });
  op('def', () => { const [k, v] = popN(2); dstack[dstack.length - 1].set(k instanceof PSName ? k.n : String(k?.s ?? k), v); });
  op('store', () => { const [k, v] = popN(2); const n = k instanceof PSName ? k.n : String(k); for (let q = dstack.length - 1; q >= 0; q--) if (dstack[q].has(n)) { dstack[q].set(n, v); return; } dstack[dstack.length - 1].set(n, v); });
  op('load', () => { const k = popN(1)[0]; stack.push(lookup(k instanceof PSName ? k.n : k)); });
  op('known', () => { const [d, k] = popN(2); stack.push(d instanceof Map && d.has(k instanceof PSName ? k.n : String(k))); });
  op('where', () => { const k = popN(1)[0]; const n = k instanceof PSName ? k.n : String(k); for (let q = dstack.length - 1; q >= 0; q--) if (dstack[q].has(n)) { stack.push(dstack[q], true); return; } stack.push(false); });
  op('dict', () => { popN(1); stack.push(new Map()); }); op('begin', () => { const d = popN(1)[0]; dstack.push(d instanceof Map ? d : new Map()); });
  op('end', () => { if (dstack.length > 2) dstack.pop(); }); op('currentdict', () => { stack.push(dstack[dstack.length - 1]); });
  op('userdict', () => { stack.push(userdict); }); op('systemdict', () => { stack.push(systemdict); }); op('globaldict', () => { stack.push(userdict); }); op('statusdict', () => { stack.push(new Map()); });
  op('bind', () => { /* the procedure stays */ }); op('readonly', () => {}); op('executeonly', () => {}); op('noaccess', () => {}); op('setglobal', () => { popN(1); }); op('currentglobal', () => { stack.push(false); });
  op('array', () => { const n = num(popN(1)[0]); stack.push(new Array(n).fill(null)); });
  op('length', () => { const a = popN(1)[0]; stack.push(Array.isArray(a) ? a.length : a instanceof Str ? a.s.length : a instanceof Map ? a.size : 0); });
  op('aload', () => { const a = popN(1)[0]; if (Array.isArray(a)) stack.push(...a, a); }); op('astore', () => { const a = popN(1)[0]; const v = popN(a.length); for (let k = 0; k < a.length; k++) a[k] = v[k]; stack.push(a); });
  op('get', () => { const [a, i] = popN(2); if (a instanceof Map) stack.push(a.get(i instanceof PSName ? i.n : String(i))); else if (Array.isArray(a)) stack.push(a[i]); else if (a instanceof Str) stack.push(a.s.charCodeAt(i)); else stack.push(null); });
  op('put', () => { const [a, i, v] = popN(3); if (a instanceof Map) a.set(i instanceof PSName ? i.n : String(i), v); else if (Array.isArray(a)) a[i] = v; });
  op('getinterval', () => { const [a, i, n] = popN(3); stack.push(Array.isArray(a) ? a.slice(i, i + n) : a instanceof Str ? new Str(a.s.substr(i, n)) : a); });
  op('string', () => { stack.push(new Str(' '.repeat(Math.min(num(popN(1)[0]), 65536)))); });
  op('cvx', () => { const a = popN(1)[0]; stack.push(Array.isArray(a) ? new Proc(a) : a instanceof PSName ? new PSName(a.n, false) : a); }); op('cvlit', () => {});
  op('cvn', () => { const a = popN(1)[0]; stack.push(new PSName(a?.s ?? String(a), true)); }); op('cvs', () => { const [, s] = popN(2); stack.push(new Str(String(s instanceof Str ? s.s : s))); }); op('type', () => { const a = popN(1)[0]; stack.push(new PSName(typeof a === 'number' ? (Number.isInteger(a) ? 'integertype' : 'realtype') : typeof a === 'boolean' ? 'booleantype' : a instanceof Proc || Array.isArray(a) ? 'arraytype' : a instanceof Str ? 'stringtype' : a instanceof Map ? 'dicttype' : 'nametype', false)); });
  op('integertype', () => {}); 
  op('currentfile', () => { stack.push('FILE'); }); op('readstring', () => { popN(2); stack.push(new Str(''), false); }); op('readhexstring', () => { popN(2); stack.push(new Str(''), false); }); op('closefile', () => { popN(1); }); op('flush', () => {}); op('print', () => { popN(1); }); op('=', () => { popN(1); }); op('==', () => { popN(1); }); op('pstack', () => {});
  // graphics state and path
  op('gsave', () => { gsStack.push({ ctm: gs.ctm.slice(), color: gs.color, fc: gs.fc, sc: gs.sc, cur: cp && cp.slice() }); }); op('grestore', () => { const g = gsStack.pop(); if (g) { gs.ctm = g.ctm; gs.color = g.color; gs.fc = g.fc; gs.sc = g.sc; } });
  op('save', () => { gsStack.push({ ctm: gs.ctm.slice(), color: gs.color, fc: gs.fc, sc: gs.sc }); stack.push('SAVE'); }); op('restore', () => { popN(1); const g = gsStack.pop(); if (g) { gs.ctm = g.ctm; gs.color = g.color; gs.fc = g.fc; gs.sc = g.sc; } });
  op('grestoreall', () => { while (gsStack.length > 1) gsStack.pop(); const g = gsStack[0]; if (g) { gs.ctm = g.ctm; gs.color = g.color; } });
  op('initgraphics', () => { gs.ctm = [1, 0, 0, 1, 0, 0]; setBoth('#000000'); });
  op('newpath', () => { newPath(); });
  op('moveto', () => { const [x, y] = popN(2); pushPt('M', num(x), num(y)); }); op('lineto', () => { const [x, y] = popN(2); pushPt('L', num(x), num(y)); });
  const inv = (m) => { const d = m[0] * m[3] - m[1] * m[2] || 1; return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d]; };
  const userCp = () => { if (!cp) throw new Error('nocurrentpoint'); return tp(inv(gs.ctm), cp[0], cp[1]); };
  op('rmoveto', () => { const [x, y] = popN(2); const [ux, uy] = userCp(); pushPt('M', ux + num(x), uy + num(y)); }); op('rlineto', () => { const [x, y] = popN(2); const [ux, uy] = userCp(); pushPt('L', ux + num(x), uy + num(y)); });
  op('curveto', () => { const v = popN(6).map(num); if (!cp) throw new Error('nocurrentpoint'); const a = tp(gs.ctm, v[0], v[1]), b = tp(gs.ctm, v[2], v[3]), c = tp(gs.ctm, v[4], v[5]); path.push(['C', a[0], a[1], b[0], b[1], c[0], c[1]]); cp = c; });
  op('rcurveto', () => { const v = popN(6).map(num); const [ux, uy] = userCp(); const a = tp(gs.ctm, ux + v[0], uy + v[1]), b = tp(gs.ctm, ux + v[2], uy + v[3]), c = tp(gs.ctm, ux + v[4], uy + v[5]); path.push(['C', a[0], a[1], b[0], b[1], c[0], c[1]]); cp = c; });
  op('closepath', () => { if (path.length) { path.push(['Z']); if (start) cp = start.slice(); } });
  op('arc', () => { const v = popN(5).map(num); doArc(v[0], v[1], v[2], v[3], v[4], true); }); op('arcn', () => { const v = popN(5).map(num); doArc(v[0], v[1], v[2], v[3], v[4], false); });
  op('arct', () => { const v = popN(5).map(num); pushPt('L', v[0], v[1]); }); op('arcto', () => { const v = popN(5).map(num); pushPt('L', v[0], v[1]); for (let k = 0; k < 4; k++) stack.push(0); });
  op('currentpoint', () => { const [x, y] = userCp(); stack.push(x, y); }); op('flattenpath', () => {}); op('reversepath', () => {}); op('strokepath', () => {});
  op('stroke', () => { paint('stroke'); newPath(); }); op('fill', () => { paint('fill', 'nonzero'); newPath(); }); op('eofill', () => { paint('fill', 'evenodd'); newPath(); });
  op('clip', () => { stats.clips++; }); op('eoclip', () => { stats.clips++; }); op('initclip', () => {}); op('clippath', () => { newPath(); const [a, b] = [bb ? +bb[1] : 0, bb ? +bb[2] : 0], [c, d] = [bb ? +bb[3] : 612, bb ? +bb[4] : 792]; pushPt('M', a, b); pushPt('L', c, b); pushPt('L', c, d); pushPt('L', a, d); path.push(['Z']); });
  op('pathbbox', () => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const s of path) for (let k = 1; k + 1 < s.length; k += 2) { x0 = Math.min(x0, s[k]); x1 = Math.max(x1, s[k]); y0 = Math.min(y0, s[k + 1]); y1 = Math.max(y1, s[k + 1]); } if (!Number.isFinite(x0)) { x0 = y0 = x1 = y1 = 0; } stack.push(x0, y0, x1, y1); });
  const rectPath = (x, y, w, h) => { newPath(); pushPt('M', x, y); pushPt('L', x + w, y); pushPt('L', x + w, y + h); pushPt('L', x, y + h); path.push(['Z']); };
  op('rectfill', () => { const v = popN(4).map(num); rectPath(...v); paint('fill', 'nonzero'); newPath(); }); op('rectstroke', () => { const v = popN(4).map(num); rectPath(...v); paint('stroke'); newPath(); });
  op('rectclip', () => { popN(4); stats.clips++; });
  op('translate', () => { const [x, y] = popN(2); gs.ctm = mmul([1, 0, 0, 1, num(x), num(y)], gs.ctm); }); op('scale', () => { const [x, y] = popN(2); gs.ctm = mmul([num(x), 0, 0, num(y), 0, 0], gs.ctm); });
  op('rotate', () => { const a = num(popN(1)[0]) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); gs.ctm = mmul([c, s, -s, c, 0, 0], gs.ctm); });
  op('concat', () => { const m = popN(1)[0]; gs.ctm = mmul(m6(m), gs.ctm); }); op('matrix', () => { stack.push([1, 0, 0, 1, 0, 0]); });
  op('currentmatrix', () => { const m = popN(1)[0]; if (Array.isArray(m)) for (let k = 0; k < 6; k++) m[k] = gs.ctm[k]; stack.push(m); }); op('setmatrix', () => { gs.ctm = m6(popN(1)[0]).slice(); });
  op('defaultmatrix', () => { const m = popN(1)[0]; if (Array.isArray(m)) { m[0] = 1; m[1] = 0; m[2] = 0; m[3] = 1; m[4] = 0; m[5] = 0; } stack.push(m); }); op('initmatrix', () => { gs.ctm = [1, 0, 0, 1, 0, 0]; });
  op('transform', () => { const [x, y] = popN(2); stack.push(...tp(gs.ctm, x, y)); }); op('itransform', () => { const [x, y] = popN(2); stack.push(...tp(inv(gs.ctm), x, y)); });
  op('dtransform', () => { const [x, y] = popN(2); stack.push(gs.ctm[0] * x + gs.ctm[2] * y, gs.ctm[1] * x + gs.ctm[3] * y); });
  op('setrgbcolor', () => { const v = popN(3); setBoth(rgb(clamp01(v[0]), clamp01(v[1]), clamp01(v[2]))); }); op('setgray', () => { const g = clamp01(popN(1)[0]); setBoth(rgb(g, g, g)); });
  op('setcmykcolor', () => { const v = popN(4); setBoth(cmyk(...v)); }); op('sethsbcolor', () => { popN(3); });
  op('setcolorspace', () => { popN(1); }); op('setcolor', () => { const v = popN(1)[0]; if (typeof v === 'number') { const g = clamp01(v); setBoth(rgb(g, g, g)); } });
  op('setlinewidth', () => { popN(1); }); op('setlinecap', () => { popN(1); }); op('setlinejoin', () => { popN(1); }); op('setmiterlimit', () => { popN(1); }); op('setdash', () => { popN(2); }); op('setflat', () => { popN(1); }); op('setoverprint', () => { popN(1); });
  op('currentlinewidth', () => { stack.push(1); }); op('setstrokeadjust', () => { popN(1); }); op('settransfer', () => { popN(1); }); op('setscreen', () => { popN(3); }); op('setcolortransfer', () => { popN(4); }); op('setpagedevice', () => { popN(1); });
  op('findfont', () => { popN(1); stack.push(new Map()); }); op('scalefont', () => { popN(2); stack.push(new Map()); }); op('setfont', () => { popN(1); }); op('selectfont', () => { popN(2); }); op('makefont', () => { popN(2); stack.push(new Map()); }); op('definefont', () => { const [, f] = popN(2); stack.push(f); });
  op('show', () => { popN(1); stats.text++; }); op('ashow', () => { popN(3); stats.text++; }); op('widthshow', () => { popN(4); stats.text++; }); op('awidthshow', () => { popN(6); stats.text++; }); op('kshow', () => { popN(2); stats.text++; }); op('xshow', () => { popN(2); stats.text++; }); op('yshow', () => { popN(2); stats.text++; }); op('xyshow', () => { popN(2); stats.text++; }); op('charpath', () => { popN(2); stats.text++; });
  op('stringwidth', () => { popN(1); stack.push(0, 0); }); op('image', () => { stack.pop(); stats.images++; }); op('imagemask', () => { stack.pop(); stats.images++; }); op('colorimage', () => { stack.pop(); stats.images++; });
  op('shfill', () => { popN(1); stats.images++; }); op('showpage', () => {}); op('copypage', () => {}); op('erasepage', () => {}); op('showpage', () => {}); op('showpage', () => {});
  op('usertime', () => { stack.push(0); }); op('realtime', () => { stack.push(0); }); op('rand', () => { stack.push(1); }); op('srand', () => { popN(1); }); op('product', () => { stack.push(new Str('')); }); op('version', () => { stack.push(new Str('3010')); }); op('languagelevel', () => { stack.push(2); }); op('flushfile', () => { popN(1); });
  op('vmstatus', () => { stack.push(0, 1e9, 1e9); }); op('setuserparams', () => { popN(1); }); op('currentpagedevice', () => { stack.push(new Map()); }); op('currentcolorspace', () => { stack.push([new PSName('DeviceRGB', true)]); });
  op('defineresource', () => { const [, i] = popN(3 - 1); stack.push(i); }); op('findresource', () => { popN(2); stack.push(new Map()); }); op('resourcestatus', () => { popN(2); stack.push(false); }); op('undef', () => { const [d, k] = popN(2); if (d instanceof Map) d.delete(k instanceof PSName ? k.n : String(k)); }); op('countdictstack', () => { stack.push(dstack.length); }); op('cleardictstack', () => { while (dstack.length > 2) dstack.pop(); }); op('eexec', () => {});

  // Adobe Illustrator's own operator names (AI3 .. AI8 files rely on the program's prolog, which is not in the file); a file's own definitions win
  const doneClose = () => { if (path.length) { path.push(['Z']); if (start) cp = start.slice(); } };
  op('m', () => { const [x, y] = popN(2); pushPt('M', num(x), num(y)); }); op('l', () => { const [x, y] = popN(2); pushPt('L', num(x), num(y)); }); op('L', () => { const [x, y] = popN(2); pushPt('L', num(x), num(y)); });
  const cur6 = (v, kind) => { if (!cp) throw new Error('nocurrentpoint'); const a = kind === 'v' ? [cp[0], cp[1]] : tp(gs.ctm, v[0], v[1]); const e = kind === 'y' ? tp(gs.ctm, v[2], v[3]) : tp(gs.ctm, kind === 'v' ? v[2] : v[4], kind === 'v' ? v[3] : v[5]); const b = kind === 'y' ? e : tp(gs.ctm, kind === 'v' ? v[0] : v[2], kind === 'v' ? v[1] : v[3]); path.push(['C', a[0], a[1], b[0], b[1], e[0], e[1]]); cp = e; };
  for (const n of ['c', 'C']) op(n, () => { cur6(popN(6).map(num), 'c'); });
  for (const n of ['v', 'V']) op(n, () => { cur6(popN(4).map(num), 'v'); });
  for (const n of ['y', 'Y']) op(n, () => { cur6(popN(4).map(num), 'y'); });
  op('h', doneClose); op('H', () => {});
  op('f', () => { paint('fill', 'nonzero'); newPath(); }); op('F', () => { paint('fill', 'nonzero'); newPath(); });
  op('S', () => { paint('stroke'); newPath(); }); op('s', () => { doneClose(); paint('stroke'); newPath(); });
  op('B', () => { paint('fill', 'nonzero'); paint('stroke'); newPath(); }); op('b', () => { doneClose(); paint('fill', 'nonzero'); paint('stroke'); newPath(); });
  op('n', () => { newPath(); }); op('N', () => { newPath(); });
  op('q', () => { stats.clips++; }); op('Q', () => { stats.clips++; }); op('W', () => {});
  op('w', () => { popN(1); }); op('j', () => { popN(1); }); op('J', () => { popN(1); }); op('M', () => { popN(1); }); op('d', () => { popN(2); });
  op('k', () => { const v = popN(4); gs.fc = cmyk(...v); }); op('K', () => { const v = popN(4); gs.sc = cmyk(...v); });
  op('g', () => { const g = clamp01(popN(1)[0]); gs.fc = rgb(g, g, g); }); op('G', () => { const g = clamp01(popN(1)[0]); gs.sc = rgb(g, g, g); });
  op('Xa', () => { const v = popN(3); gs.fc = rgb(clamp01(v[0]), clamp01(v[1]), clamp01(v[2])); }); op('XA', () => { const v = popN(3); gs.sc = rgb(clamp01(v[0]), clamp01(v[1]), clamp01(v[2])); });
  op('Xk', () => { popN(5); }); op('XK', () => { popN(5); });
  op('Lb', () => { popN(11); }); op('Ln', () => { popN(1); }); op('LB', () => {}); op('Ap', () => {}); op('u', () => {}); op('U', () => {}); op('*u', () => {}); op('*U', () => {}); op('Xu', () => {}); op('XU', () => {}); op('Z', () => {}); op('O', () => { popN(1); }); op('R', () => { popN(1); });
  op('XR', () => { popN(1); });
  // ----- the program
  const run = (tok) => {
    if (++stats.steps > MAX_STEPS) throw new Error('limit');
    if (tok instanceof PSName) {
      if (tok.lit) { stack.push(tok); return; }
      const v = lookup(tok.n);
      if (v === undefined) { stats.errors++; return; }
      if (typeof v === 'function') { try { v(); } catch (e) { if (e.message === 'limit') throw e; stats.errors++; } }
      else if (v instanceof Proc) runItems(v.items);
      else stack.push(v);
      return;
    }
    stack.push(tok);
  };
  const T = tokenize(src, Math.max(0, src.indexOf('%!')), null);
  // procedures are collected while reading
  const readProc = () => { const items = []; for (;;) { const t = T.next(); if (t === undefined) return new Proc(items); if (t instanceof PSName && !t.lit && t.n === '}') return new Proc(items); if (t instanceof PSName && !t.lit && t.n === '{') items.push(readProc()); else items.push(t); } };
  try {
    for (let t = T.next(); t !== undefined; t = T.next()) {
      if (t instanceof PSName && !t.lit && t.n === '{') { stack.push(readProc()); continue; }
      if (t instanceof PSName && !t.lit && t.n === 'eexec') { const k = src.indexOf('cleartomark', T.pos()); T.seek(k < 0 ? src.length : k); stats.text++; continue; }
      if (t instanceof PSName && !t.lit && (t.n === 'image' || t.n === 'colorimage' || t.n === 'imagemask')) {
        run(t);
        // inline sample data follows: lines of hex (or ASCII85) up to the next line that is not data
        let p = T.pos(); const re = /^[ \t]*[0-9A-Fa-f \t]{16,}\r?\n/; for (;;) { const m = re.exec(src.slice(p, p + 400)); if (!m) break; p += m[0].length; }
        T.seek(p); continue;
      }
      try { run(t); } catch (e) { if (e.message === 'limit') throw e; stats.errors++; stopping = false; exiting = false; }
      if (stopping) break;
    }
  } catch (e) { if (e.message === 'limit') notes.push('The program ran longer than the safety limit; what was drawn so far is shown.'); else throw e; }
  const sk = [];
  if (stats.text) sk.push('text ' + stats.text);
  if (stats.images) sk.push('images ' + stats.images);
  if (stats.clips) sk.push('clipping paths ' + stats.clips);
  if (sk.length) notes.push('Not drawn: ' + sk.join(', ') + '.');
  notes.push('PostScript is read by a small interpreter: line widths and dashes, text, images, gradients and clipping are not carried over.');
  return { svg: cv.toSvg(), notes, stats, empty: cv.empty };
}
