/* SPDX-License-Identifier: Apache-2.0 */
/**
 * bim-check.mjs — an IFC model checked against an IDS, and one query line answered, with no window (MW.1666). Both run BimCraft's
 * own modules: the property index the window builds (ifc-model.js IfcModel.load + ifc-props.js propertyIndex), query.js, the IDS
 * checker (ids/check.js) and the window's report writer (ids-results-ui.js buildReport), so the numbers and reports are the window's.
 *
 *   await runLine(session, 'select level, count from walls group by level', { limit })   → { ok, res } | { ok: false, message }
 *   await runLine(session, 'sum(walls.NetSideArea) / count(spaces)')                    the same shape: one column "value"
 *   await checkIdsText(session, idsText)                                                → { info, result }
 *   await idsReport(check, { model, file, format: 'html' | 'xlsx' })                    → Uint8Array
 *
 * The plain sum (a line that does not start with "select"):
 *   arithmetic (+ - * / % ^ and brackets, and the functions of expr.js) over aggregates:
 *     count(kind [where …])            sum|avg|min|max(kind.column [where …])
 *   kind and column are those of the query language; "spaces" (or "rooms") means the rooms. Quantities are in metres, m², m³,
 *   so numbers in the sum carry no unit.
 */
import { load } from './apps.mjs';

const cache = new WeakMap();

/** The window's query context for a session's model, built once and again after an edit. */
export async function queryContext(s) {
  const rev = s.ed ? (s.ed.changes?.length ?? 0) + ':' + (s.ed.undone?.length ?? 0) : '0';
  const hit = cache.get(s);
  if (hit && hit.rev === rev) return hit.c;
  const [{ IfcModel }, W, P, U, UT] = await Promise.all(['ifc-model.js', 'ifc/api.js', 'ifc-props.js', 'query-ui.js', 'ifc-util.js'].map((f) => load('bimcraft', f)));
  await load('bimcraft', 'load-bearing.js');   // adds its column to the index, as in the window
  const api = Object.create(s.ifc);
  api.OpenModel = () => s.mid;   // the model is open already: the loader reads this one, with the edits made to it
  api.AdoptModel = undefined;
  const model = await new IfcModel(W, api).load(new Uint8Array(0), () => {}, { worker: false });
  const ix = P.propertyIndex(W, s.ifc, s.mid, model);
  let unitMm = 1;
  try { unitMm = UT.lengthUnitMm(s.ifc, s.mid) || 1; } catch { unitMm = 1; }
  const spaces = P.propertyIndex(W, s.ifc, s.mid, model, { spaces: true });
  const c = { ix, unitMm, scales: U.unitScales(s.ifc, s.mid, unitMm), links: U.readLinks(s.ifc, s.mid), extra: U.readExtra(s.ifc, s.mid, new Set(ix.ids)), spaces };
  cache.set(s, { rev, c });
  return c;
}

const where = (text, at) => {
  const head = text.slice(0, at), line = head.split('\n').length;
  return { line, column: at - head.lastIndexOf('\n') };
};
class LineError extends Error {}
const at = (text, i, msg) => { const w = where(text, i); return new LineError('line ' + w.line + ', column ' + w.column + ': ' + msg); };

/** The index of the bracket closing the one at `open`, skipping quoted words. */
function closing(text, open) {
  for (let i = open, depth = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"' || c === "'") { const j = text.indexOf(c, i + 1); if (j < 0) throw at(text, i, 'a quote is not closed'); i = j; continue; }
    if (c === '(') depth++;
    else if (c === ')' && --depth === 0) return i;
  }
  throw at(text, open, "'(' is not closed");
}
const topComma = (inner) => {
  for (let i = 0, depth = 0; i < inner.length; i++) {
    const c = inner[i];
    if (c === '"' || c === "'") { const j = inner.indexOf(c, i + 1); if (j < 0) return false; i = j; continue; }
    if (c === '(') depth++; else if (c === ')') depth--; else if (c === ',' && !depth) return true;
  }
  return false;
};
const isSpaces = (w) => /^(ifcspaces?|spaces?|rooms?)$/i.test(w);

/** Every aggregate of a plain sum: { start, end, fn, kind, column, columnAt, where, whereAt }. */
function aggregates(text, kindOf) {
  const out = [];
  const re = /\b(count|sum|avg|min|max)(\s*)\(/gi;
  for (let m; (m = re.exec(text));) {
    const fn = m[1].toLowerCase(), open = m.index + m[0].length - 1, end = closing(text, open);
    const inner = text.slice(open + 1, end);
    const p = /^(\s*)([A-Za-z_][A-Za-z0-9_]*)((?:\s*\.\s*)?)([\s\S]*)$/.exec(inner);
    const kind = p && p[2], isKind = !!kind && (!!kindOf(kind) || isSpaces(kind));
    const w = p && /(^|\s)where\s/i.exec(p[4]);
    const col = p ? (w ? p[4].slice(0, w.index) : p[4]).trim() : '';
    const dotted = !!p && p[3].includes('.');
    const good = isKind && !topComma(inner) && (fn === 'count' ? !dotted && !col : dotted && !!col);
    if (!good) {
      if (fn === 'min' || fn === 'max') continue;   // the functions of the sum: min(a, b), max(a, b)
      if (p && !isKind) throw at(text, open + 1 + p[1].length, "'" + kind + "' is not a kind of element, expected walls or doors or windows or slabs or spaces or elements");
      throw at(text, open + 1, fn === 'count' ? 'expected count(kind) or count(kind where …)' : 'expected ' + fn + '(kind.column) or ' + fn + '(kind.column where …)');
    }
    const columnAt = open + 1 + p[1].length + p[2].length + p[3].length + (p[4].length - p[4].trimStart().length);
    const whereAt = w ? open + 1 + inner.length - p[4].length + w.index + w[1].length : -1;
    out.push({ start: m.index, end: end + 1, fn, kind, kindAt: open + 1 + p[1].length, column: col, columnAt, where: w ? text.slice(whereAt, end).trimEnd() : '', whereAt });
    re.lastIndex = end + 1;
  }
  return out;
}

async function sumLine(text, ctx, Q) {
  const E = await load('bimcraft', 'expr.js');
  const aggs = aggregates(text, Q.kindOf);
  if (!aggs.length) throw at(text, text.length - text.trimStart().length, "a line starts with select, or is a sum over count(…), sum(…), avg(…), min(…) and max(…)");
  const values = {};
  let residue = '', last = 0;
  const marks = [];   // [start in the residue, start in the line] of each piece
  for (const [n, a] of aggs.entries()) {
    const name = 'agg' + n;
    marks.push([residue.length, last]);
    residue += text.slice(last, a.start);
    marks.push([residue.length, a.start]);
    residue += name;
    last = a.end;
    // the aggregate as a query of the same language; each piece remembers where it came from in the line
    const space = isSpaces(a.kind);
    const parts = [['select ', a.start]];
    if (a.fn === 'count') parts.push(['count(*)', a.start]);
    else parts.push([a.fn + ' ', a.start], [a.column, a.columnAt]);
    parts.push([' from ', a.start], [space ? 'elements' : a.kind, a.kindAt]);
    if (a.where) parts.push([' ', a.whereAt], [a.where, a.whereAt]);
    const q = parts.map((p) => p[0]).join('');
    const res = Q.run(q, space ? { ...ctx, ix: ctx.spaces, extra: {}, links: {} } : ctx);
    if (!res.ok) {
      let col = res.error.column - 1, pos = a.start, offset = 0;
      for (const [s, src] of parts) { if (col >= offset && col < offset + s.length) { pos = src + (s === 'count(*)' ? 0 : col - offset); break; } offset += s.length; }
      if (col >= q.length) pos = a.end - 1;
      const w = where(text, pos);
      throw new LineError(Q.describe({ ...res.error, ...w }));
    }
    let v = res.rows[0]?.[0];
    if (v === '' || v === undefined) {
      if (a.fn !== 'sum' && a.fn !== 'count') throw at(text, a.start, 'no element has a value to work out ' + a.fn + ' of ' + a.column);
      v = 0;
    }
    if (typeof v !== 'number') throw at(text, a.columnAt, "'" + a.column + "' is not a number column");
    values[name] = v;
  }
  marks.push([residue.length, last]);
  residue += text.slice(last);
  const origin = (pos) => { let m = marks[0]; for (const x of marks) if (x[0] <= pos) m = x; return m[1] + (pos - m[0]); };
  const unit = /(?<![A-Za-z_0-9.])\d+(?:\.\d*)?\s*(mm|cm|m|in|ft|deg|rad|°|"|')(?![A-Za-z0-9_])/.exec(residue);
  if (unit) throw at(text, origin(unit.index), "'" + unit[0] + "': a number in a sum has no unit (quantities are in metres, m2 and m3)");
  const parsed = E.parse(residue, Object.keys(values));
  if (!parsed.ok) throw at(text, origin(parsed.pos ?? residue.length), parsed.error.replace(/\bagg\d+\b/g, 'a result'));
  let value;
  try { value = E.evaluate(parsed.ast, values); } catch (e) { throw at(text, origin(e.pos ?? 0), e.message); }
  value = Math.round(value * 1e9) / 1e9;
  return { ok: true, columns: [{ label: 'value', kind: 'number', dim: '' }], rows: [[value]], keys: [[]], total: 1, truncated: false, ms: 0, grouped: true };
}

/** One line over the model. */
export async function runLine(s, line, { limit = null } = {}) {
  const text = String(line ?? '');
  const Q = await load('bimcraft', 'query.js');
  if (!text.trim()) return { ok: false, message: Q.describe(Q.parse(text).error) };
  const ctx = await queryContext(s);
  if (/^\s*select\b/i.test(text)) {
    const res = Q.run(text, ctx, { limit });
    return res.ok ? { ok: true, res } : { ok: false, message: Q.describe(res.error) };
  }
  try { return { ok: true, res: await sumLine(text, ctx, Q) }; } catch (e) { if (e instanceof LineError) return { ok: false, message: e.message }; throw e; }
}

/** The CSV of an answer, written as the window writes it. */
export async function lineCsv(res) { return (await load('bimcraft', 'query.js')).resultCsv(res); }

/** An IDS (text) against a session's model. Throws the IDS reader's error when the text is not an IDS. */
export async function checkIdsText(s, text) {
  const [I, C] = await Promise.all([load('bimcraft', 'ids/ids.js'), load('bimcraft', 'ids/check.js')]);
  const ids = I.readIds(String(text));
  const result = C.checkIds(ids, s.f, { keepPassed: true });
  return { info: result.info || {}, result };
}

/** The failing objects of a result, one row each per specification. */
export function failureRows(result) {
  const out = [];
  for (const sp of result.specs) {
    for (const f of sp.failures) {
      out.push({ spec: sp.name || '#' + (sp.index + 1), specIndex: sp.index, guid: f.guid || null, class: f.cls || f.type || null, name: f.name || null,
        failed: f.facets.map((x) => ({ requirement: x.text || '', kind: String(x.kind || ''), code: String(x.code || ''), found: (x.found || []).map(String) })) });
    }
  }
  return out;
}

/** The window's IDS report of a check: HTML or XLSX bytes. */
export async function idsReport({ result, info }, { model = '', file = '', format = 'html' } = {}) {
  const { buildReport } = await load('bimcraft', 'ids-results-ui.js');
  const made = await buildReport({ result, info, model, file, format });
  return typeof made.data === 'string' ? new TextEncoder().encode(made.data) : new Uint8Array(made.data);
}
