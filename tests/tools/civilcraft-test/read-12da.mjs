/* SPDX-License-Identifier: Apache-2.0 */
// A small reader for the 12da files CivilCraft writes (MW.1324 tests only): bin/test-civilcraft-12da.mjs, browser-mw1324.mjs.

/** A reader for what 12da holds here: models, tins (points, triangles), strings (data rows). */
export function read12da(text) {
  const toks = [];
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*\/\//.test(line)) continue;
    for (const m of line.matchAll(/"([^"]*)"|([{}])|([^\s{}"]+)/g)) toks.push(m[1] !== undefined ? { s: m[1] } : m[2] ? { b: m[2] } : { w: m[3] });
  }
  let i = 0, model = '';
  const out = { tins: [], strings: [] };
  const val = (t) => t.s ?? t.w;
  const block = () => { if (toks[i++]?.b !== '{') throw new Error('{ expected'); const a = []; while (toks[i] && toks[i].b !== '}') a.push(toks[i++]); if (!toks[i++]) throw new Error('unclosed'); return a; };
  const num = (t) => (t.w === 'null' ? null : /^-?\d+(\.\d+)?$/.test(t.w) ? Number(t.w) : NaN);
  while (i < toks.length) {
    const w = toks[i++].w;
    if (w === 'model') model = val(toks[i++]);
    else if (w === 'tin' || w === 'string') {
      const o = { model, type: w === 'string' ? toks[i++].w : 'tin' };
      if (toks[i++]?.b !== '{') throw new Error('{ expected');
      while (toks[i] && toks[i].b !== '}') {
        const k = toks[i++].w;
        if (k === 'points') { const a = block().map(num); o.points = []; for (let j = 0; j < a.length; j += 3) o.points.push(a.slice(j, j + 3)); }
        else if (k === 'triangles') { const a = block().map(num); o.triangles = []; for (let j = 0; j < a.length; j += 3) o.triangles.push(a.slice(j, j + 3)); }
        else if (k === 'data') { const a = block(), n = o.type === '4d' ? 4 : 3; o.data = []; for (let j = 0; j < a.length; j += n) o.data.push([num(a[j]), num(a[j + 1]), num(a[j + 2]), ...(n === 4 ? [val(a[j + 3])] : [])]); }
        else o[k] = val(toks[i++]);
      }
      if (!toks[i++]) throw new Error('unclosed');
      (w === 'tin' ? out.tins : out.strings).push(o);
    } else throw new Error('unknown ' + w);
  }
  return out;
}
/** The level on a 3d string at a chainage. */
export function levelAt(str, ch) {
  let c = Number(str.chainage);
  for (let i = 0; i + 1 < str.data.length; i++) {
    const a = str.data[i], b = str.data[i + 1], d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (ch <= c + d + 1e-6) return a[2] + (b[2] - a[2]) * Math.max(0, Math.min(1, (ch - c) / d));
    c += d;
  }
  return null;
}

