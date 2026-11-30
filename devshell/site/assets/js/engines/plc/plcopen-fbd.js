/* SPDX-License-Identifier: Apache-2.0 */
/**
 * PLCopen XML with function block diagram bodies (0.12 EC.18). readPlcopenAll / writePlcopenAll do what readPlcopen / writePlcopen do and add
 * <FBD> bodies (inVariable, outVariable, block with inputVariables / outputVariables, negated pins, executionOrderId), leaving those two
 * functions exactly as they were for the add-ons that already use them. Written from the published TC6 v2.01 schema structure; like
 * plcopen.js, not validated against the XSD here: the round trip and the structure checks in bin/test-plcprog.mjs are what is covered.
 * Ladder rung comments written by writePlcopen are read back too (readPlcopen drops them).
 * Not read: inOutVariable, jumps, labels, returns, connectors and continuations (each is named as a problem).
 */
import { parseXml, esc, kids, kid } from './xml.js';
import { problem } from './st.js';
import { readPlcopen, writePlcopen } from './plcopen.js';
import { fbdLayout } from './fbd.js';
import { STD_FB } from './std.js';
import { makeMsg } from './words.js';
/* i18n-ignore-start: the English source of the keys below */
export const MESSAGES = {
  'ccplc.plcopenfbd.inout_pins_not_read': '{where}: in-out pins on {type} are not read',
};
/* i18n-ignore-end */
const msg = makeMsg(MESSAGES);

const CW = 140, RH = 30;
function fbdXml(body, ifaceOf) {
  const lay = fbdLayout(body), byId = new Map(body.nodes.map((n) => [n.id, n]));
  const pos = (n) => { const p = lay.pos.get(n.id); return '<position x="' + (40 + p.col * CW) + '" y="' + (20 + p.row * RH) + '"/>'; };
  const outOf = (n) => { const f = (ifaceOf && ifaceOf(n.type)) || STD_FB[n.type]; return n.inst ? (f ? Object.keys(f.out) : ['Q']) : ['OUT']; };
  const conn = (c, pin) => { const src = byId.get(c.ref); const fp = src && src.t === 'block' ? (pin || outOf(src)[0]) : null; return '<connection refLocalId="' + c.ref + '"' + (fp ? ' formalParameter="' + esc(fp) + '"' : '') + '/>'; };
  let out = '', order = 0;
  for (const n of body.nodes) {
    if (n.t === 'in') out += '      <inVariable localId="' + n.id + '">' + pos(n) + '<connectionPointOut/><expression>' + esc(n.expr) + '</expression></inVariable>\n';
    else if (n.t === 'out') out += '      <outVariable localId="' + n.id + '"' + (n.in && n.in.negated ? ' negated="true"' : '') + '>' + pos(n) + '<connectionPointIn>' + (n.in ? conn(n.in, n.in.pin) : '') + '</connectionPointIn><expression>' + esc(n.var) + '</expression></outVariable>\n';
    else {
      const used = new Set(); for (const m of body.nodes) { if (m.t === 'block') for (const c of m.inputs || []) if (c.ref === n.id) used.add(c.out || outOf(n)[0]); if (m.t === 'out' && m.in && m.in.ref === n.id) used.add(m.in.pin || outOf(n)[0]); }
      const outs = [...new Set([...outOf(n), ...used])];
      out += '      <block localId="' + n.id + '" typeName="' + esc(n.type) + '"' + (n.inst ? ' instanceName="' + esc(n.inst) + '"' : '') + ' executionOrderId="' + (++order) + '">' + pos(n) + '<inputVariables>'
        + (n.inputs || []).map((c) => '<variable formalParameter="' + esc(c.pin) + '"' + (c.negated ? ' negated="true"' : '') + '><connectionPointIn>' + conn(c, c.out) + '</connectionPointIn></variable>').join('')
        + '</inputVariables><inOutVariables/><outputVariables>' + outs.map((o) => '<variable formalParameter="' + esc(o) + '"><connectionPointOut/></variable>').join('') + '</outputVariables></block>\n';
    }
  }
  return '    <FBD>\n' + out + '    </FBD>\n';
}

/** As writePlcopen, and POUs whose body is {kind: 'FBD'} are written as <FBD>. opts.ifaceOf(type) → {in, out} names the outputs of non-standard function blocks. */
export function writePlcopenAll(project, opts = {}) {
  const pous = project.pous instanceof Map ? [...project.pous.values()] : project.pous;
  const stub = pous.map((p) => (p.body.kind === 'FBD' ? { ...p, body: { kind: 'ST', stmts: [] } } : p));
  let x = writePlcopen({ ...project, pous: stub }, opts);
  for (const p of pous) {
    if (p.body.kind !== 'FBD') continue;
    const at = x.indexOf('<pou name="' + esc(p.name) + '" pouType='), a = x.indexOf('    <ST>', at), b = x.indexOf('</ST>\n', a);
    if (at < 0 || a < 0 || b < 0) continue;
    x = x.slice(0, a) + fbdXml(p.body, opts.ifaceOf) + x.slice(b + 6);
  }
  return x;
}

function readFbd(el, problems, where) {
  const raw = [], xy = (e) => { const p = kid(e, 'position'); return p ? [Number(p.attrs.x) || 0, Number(p.attrs.y) || 0] : [0, 0]; };
  const one = (cp) => { const c = cp && kids(cp, 'connection')[0]; return c ? { ref: c.attrs.refLocalId, fp: c.attrs.formalParameter } : null; };
  for (const e of el.children) {
    const base = { lid: e.attrs.localId, order: Number(e.attrs.executionOrderId) || 0, xy: xy(e) };
    if (e.name === 'inVariable') raw.push({ ...base, t: 'in', expr: (kid(e, 'expression') || { text: '' }).text.trim() });
    else if (e.name === 'outVariable') raw.push({ ...base, t: 'out', var: (kid(e, 'expression') || { text: '' }).text.trim(), c: one(kid(e, 'connectionPointIn')), negated: e.attrs.negated === 'true' });
    else if (e.name === 'block') {
      const iv = kid(e, 'inputVariables');
      raw.push({ ...base, t: 'block', type: String(e.attrs.typeName || '').toUpperCase(), inst: e.attrs.instanceName || null,
        inputs: (iv ? kids(iv, 'variable') : []).map((v) => ({ pin: String(v.attrs.formalParameter || '').toUpperCase(), negated: v.attrs.negated === 'true', c: one(kid(v, 'connectionPointIn')) })).filter((i) => i.c) });
      if ((kid(e, 'inOutVariables') || { children: [] }).children.length) problems.push(problem('plcopen-fbd-inout', 'error', msg('ccplc.plcopenfbd.inout_pins_not_read', { where, type: e.attrs.typeName })));
    } else if (e.name !== 'comment') problems.push(problem('plcopen-fbd-element', 'error', where + ': the diagram element <' + e.name + '> is not supported yet'));
  }
  // the file's own ids are kept when they are distinct whole numbers (so our files round-trip exactly); otherwise the elements are numbered in file order
  const own = raw.every((r) => /^[1-9]\d*$/.test(String(r.lid))) && new Set(raw.map((r) => r.lid)).size === raw.length;
  const id = new Map(raw.map((r, i) => [r.lid, own ? Number(r.lid) : i + 1]));
  const link = (c, negated) => { const o = { ref: id.get(c.ref) ?? 0 }; if (c.fp) o.out = String(c.fp).toUpperCase(); if (negated) o.negated = true; return o; };
  const nodes = raw.map((r) => {
    if (r.t === 'in') return { id: id.get(r.lid), t: 'in', expr: r.expr };
    if (r.t === 'out') { const o = { id: id.get(r.lid), t: 'out', var: r.var }; if (r.c) { const l = link(r.c, r.negated); o.in = { ref: l.ref }; if (l.out) o.in.pin = l.out; if (l.negated) o.in.negated = true; } return o; }
    const n = { id: id.get(r.lid), t: 'block', type: r.type, inputs: r.inputs.map((i) => ({ pin: i.pin, ...link(i.c, i.negated) })) };
    if (r.inst) n.inst = r.inst;
    return n;
  });
  // an output pin name on a wire from a function (not a function block) carries nothing: drop it so the graph is canonical
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const isFb = (c) => { const s = byId.get(c.ref); return !!(s && s.t === 'block' && s.inst); };
  for (const n of nodes) { if (n.t === 'block') for (const c of n.inputs) { if (!isFb(c)) delete c.out; } if (n.t === 'out' && n.in && !isFb(n.in)) delete n.in.pin; }
  return { kind: 'FBD', nodes };
}

/** As readPlcopen, and <FBD> bodies are read. */
export function readPlcopenAll(text) {
  const project = readPlcopen(text);
  let root; try { root = parseXml(text); } catch { return project; }
  const types = kid(root, 'types'), pl = types && kid(types, 'pous');
  for (const p of pl ? kids(pl, 'pou') : []) {
    const body = kid(p, 'body'), b = body && body.children[0], name = p.attrs.name;
    if (b && b.name === 'LD' && name && project.pous.has(name.toUpperCase())) {   // rung comments as writePlcopen places them (25 above a rung, rungs 80 apart); readPlcopen drops them
      const rungs = project.pous.get(name.toUpperCase()).body.rungs || [];
      for (const cm of kids(b, 'comment')) { const pp = kid(cm, 'position'), y = pp ? Number(pp.attrs.y) : NaN, ri = (y + 25) / 80, x = kid(kid(cm, 'content') || { children: [] }, 'xhtml'); if (Number.isInteger(ri) && rungs[ri] && x) rungs[ri].comment = x.text.trim(); }
      continue;
    }
    if (!b || b.name !== 'FBD' || !name || !project.pous.has(name.toUpperCase())) continue;
    const where = 'POU ' + name, i = project.problems.findIndex((q) => q.id === 'plc:plcopen-body' && q.message.startsWith(where + ':'));
    if (i >= 0) project.problems.splice(i, 1);
    project.pous.get(name.toUpperCase()).body = readFbd(b, project.problems, where);
  }
  return project;
}
