/* SPDX-License-Identifier: Apache-2.0 */
/**
 * gbnf-match.mjs — TEST CODE ONLY (not shipped in the app): a matcher for the part of the grammar notation that
 * script-grammar.js uses: `rule ::= …` on one line, "literals", [classes] and [^classes] with ranges and \x \u escapes,
 * rule names, ( ), |, *, +, ? and "#" comment lines. Every possible end of a rule at a position is kept (memoised), so
 * it answers "is this text in the language" with no backtracking surprises. Left recursion is reported, not looped on.
 *
 *   compile(gbnf) → { rules, match(text) → { ok, at, line } }   at = how far any reading got
 */

export function compile(gbnf) {
  const rules = new Map();
  for (const [n, line] of gbnf.split('\n').entries()) {
    if (!line.trim() || line.startsWith('#')) continue;
    const m = /^([A-Za-z0-9-]+) ::= (.+)$/.exec(line);
    if (!m) throw new Error(`line ${n + 1}: not a rule: ${line.slice(0, 60)}`);
    if (rules.has(m[1])) throw new Error(`rule ${m[1]} is written twice`);
    rules.set(m[1], parseBody(m[1], m[2]));
  }
  if (!rules.has('root')) throw new Error('no root rule');
  // every name used is defined, and every rule is reachable from root
  const reached = new Set(['root']);
  const walk = (node) => {
    if (node.k === 'ref') {
      if (!rules.has(node.name)) throw new Error(`rule ${node.name} is used and not defined`);
      if (!reached.has(node.name)) { reached.add(node.name); walk(rules.get(node.name)); }
    } else for (const c of node.items || []) walk(c);
    if (node.item) walk(node.item);
  };
  walk(rules.get('root'));
  const unused = [...rules.keys()].filter((r) => !reached.has(r));
  return { rules, unused, match: (text) => match(rules, text) };
}

function parseBody(name, src) {
  let i = 0;
  const err = (why) => new Error(`rule ${name}: ${why} at ${i}: ${src.slice(i, i + 30)}`);
  const space = () => { while (src[i] === ' ') i++; };
  const escape = () => {   // i at the backslash
    const c = src[i + 1];
    i += 2;
    const hex = (n) => { const h = src.slice(i, i + n); if (!/^[0-9A-Fa-f]+$/.test(h) || h.length !== n) throw err('bad hex'); i += n; return String.fromCodePoint(parseInt(h, 16)); };
    if (c === 'x') return hex(2);
    if (c === 'u') return hex(4);
    if (c === 'n') return '\n';
    if (c === 'r') return '\r';
    if (c === 't') return '\t';
    if ('"\\[]'.includes(c)) return c;
    throw err('escape \\' + c + ' is not in the notation');
  };
  const char = () => (src[i] === '\\' ? escape() : src[i++]);
  const atom = () => {
    if (src[i] === '"') {
      i++;
      let s = '';
      while (i < src.length && src[i] !== '"') s += char();
      if (src[i++] !== '"') throw err('open literal');
      return { k: 'lit', s };
    }
    if (src[i] === '[') {
      i++;
      const not = src[i] === '^';
      if (not) i++;
      const ranges = [];
      while (i < src.length && src[i] !== ']') {
        const a = char();
        if (src[i] === '-' && src[i + 1] !== ']') { i++; const b = char(); ranges.push([a, b]); } else ranges.push([a, a]);
      }
      if (src[i++] !== ']') throw err('open class');
      return { k: 'class', not, ranges };
    }
    if (src[i] === '(') {
      i++;
      const inner = alternatives();
      if (src[i++] !== ')') throw err('open group');
      return inner;
    }
    const m = /^[A-Za-z0-9-]+/.exec(src.slice(i));
    if (!m) throw err('unexpected');
    i += m[0].length;
    return { k: 'ref', name: m[0] };
  };
  const sequence = () => {
    const items = [];
    space();
    while (i < src.length && src[i] !== '|' && src[i] !== ')') {
      let a = atom();
      while ('*+?'.includes(src[i]) && i < src.length) a = { k: src[i++], item: a };
      items.push(a);
      space();
    }
    return { k: 'seq', items };
  };
  const alternatives = () => {
    const items = [sequence()];
    while (src[i] === '|') { i++; items.push(sequence()); }
    return items.length === 1 ? items[0] : { k: 'alt', items };
  };
  const out = alternatives();
  if (i !== src.length) throw err('left over');
  return out;
}

function match(rules, text) {
  const memo = new Map();
  const active = new Set();
  let far = 0;
  const reach = (p) => { if (p > far) far = p; };
  const ends = (node, pos) => {   // → array of end positions
    switch (node.k) {
      case 'lit': if (text.startsWith(node.s, pos)) { reach(pos + node.s.length); return [pos + node.s.length]; } return [];
      case 'class': {
        if (pos >= text.length) return [];
        const c = text[pos];
        const hit = node.ranges.some(([a, b]) => c >= a && c <= b);
        if (hit === node.not) return [];
        reach(pos + 1);
        return [pos + 1];
      }
      case 'ref': {
        const key = node.name + '@' + pos;
        let r = memo.get(key);
        if (r) return r;
        if (active.has(key)) throw new Error('left recursion in ' + node.name);
        active.add(key);
        r = ends(rules.get(node.name), pos);
        active.delete(key);
        memo.set(key, r);
        return r;
      }
      case 'seq': {
        let at = [pos];
        for (const item of node.items) {
          const next = new Set();
          for (const p of at) for (const e of ends(item, p)) next.add(e);
          if (!next.size) return [];
          at = [...next];
        }
        return at;
      }
      case 'alt': { const out = new Set(); for (const item of node.items) for (const e of ends(item, pos)) out.add(e); return [...out]; }
      case '?': return [...new Set([pos, ...ends(node.item, pos)])];
      case '*': case '+': {   // breadth first, not by recursion: a script has thousands of repeats
        const seen = new Set(node.k === '*' ? [pos] : []);
        const todo = [pos];
        const walked = new Set([pos]);
        while (todo.length) {
          for (const e of ends(node.item, todo.pop())) {
            seen.add(e);
            if (!walked.has(e)) { walked.add(e); todo.push(e); }
          }
        }
        return [...seen];
      }
      default: throw new Error('unknown node ' + node.k);
    }
  };
  const ok = ends({ k: 'ref', name: 'root' }, 0).includes(text.length);
  return { ok, at: far, line: text.slice(0, far).split('\n').length };
}
