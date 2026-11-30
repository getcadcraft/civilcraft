/* SPDX-License-Identifier: Apache-2.0 */
/**
 * scl.js — IEC 61850-6 SCL files (.scd .ssd .icd .cid .iid .sed) read, written and checked against the structure of the schema (0.12 EC.11).
 * DOM-free. The structure table is scl-structure.js, made from the schema by tools/gridstudy/make-scl-structure.mjs (edition 2007B4).
 *
 *   readScl(text)            → { ok, doc: { root, prolog }, edition, summary, problems }        problems = [{ code, severity, key, vars, path, line }]
 *   checkScl(root)           → problems: unknown or misplaced elements, children out of order, too few / too many, required attributes, values
 *                              outside a fixed list, and the schema's key / unique / keyref rules (names that must be unique, references that
 *                              must resolve: logical node types, data types, IED names, connected access points, terminals)
 *   writeScl(root, prolog)   → text
 *   sclFromNetwork(net)      → root        a system specification (Substation section) of the single-line network: one voltage level per
 *                                           voltage, one bay per bus with its connectivity node, lines, generators, feeders and transformers
 *                                           with terminals. Each row's own numbers ride in a Private element (type "CadCraft-GridStudy").
 *   networkFromScl(root)     → { net, notes }   the topology back as a network; numbers only where our Private element carries them
 * What is NOT checked: simple-type patterns (name shapes, number formats), the data model of IEC 61850-7 (which data objects a logical node
 * class must have), and anything in other namespaces. It says "structure", not "valid".
 */
import { parseXml, writeXml, attr, elems, textOf, local, prefixOf, walk, nsOf, E } from './xml.js';
import { SCL_STRUCTURE as S } from './scl-structure.js';

export const SCL_NS = S.namespace;
export const PRIVATE_TYPE = 'CadCraft-GridStudy';
const P = (code, severity, vars, path, line) => ({ code, severity, key: 'gridstudy.' + code, vars, path, line });

export function editionOf(root) {
  const v = attr(root, 'version'), r = attr(root, 'revision'), l = attr(root, 'release');
  if (v === undefined) return '2003';
  return String(v) + (r || '') + (l || '');
}

function select(el, selector, scope) {
  const out = [];
  for (const path of selector.split('|').map((s) => s.trim())) {
    let cur = [el], steps = path.replace(/^\.\//, '');
    let deep = false;
    if (steps.startsWith('/')) { deep = true; steps = steps.slice(1); }
    if (path.startsWith('.//')) { deep = true; steps = path.slice(3); }
    for (const step of steps.split('/')) {
      const next = [], want = step === '*' ? null : local(step);
      const visit = (node, all) => { for (const k of node.kids) if (k.type === 'el') { if (want === null || (local(k.name) === want && (nsOf(k.name, k._ns || scope) === SCL_NS))) next.push(k); if (all) visit(k, true); } };
      for (const c of cur) visit(c, deep);
      deep = false; cur = next;
    }
    out.push(...cur);
  }
  return out;
}
const fieldOf = (el, f) => (f === '.' ? textOf(el).trim() : attr(el, f.replace(/^@/, '')));

export function checkScl(root) {
  const problems = [], edition = editionOf(root), exact = edition === S.edition, sev = exact ? 'error' : 'warning';
  const add = (code, severity, vars, path, el) => { if (problems.length < 500) problems.push(P(code, severity, vars, path, el && el.line)); };
  walk(root, (el, scope) => { el._ns = scope; });
  if (local(root.name) !== 'SCL' || nsOf(root.name, root._ns) !== SCL_NS) { add('scl.root', 'error', { name: root.name }, '/', root); return problems; }
  if (!exact) add('scl.edition', 'info', { edition, checked: S.edition }, '/SCL', root);

  function check(el, typeName, path, ckey) {
    const T = S.types[typeName], keys = new Map();
    if (T) {
      // attributes
      const anyAttr = !!T.attrs['*'];
      for (const [k, v] of el.attrs) {
        if (k === 'xmlns' || k.startsWith('xmlns:')) continue;
        if (prefixOf(k)) { if (!anyAttr && prefixOf(k) !== 'xml' && prefixOf(k) !== 'xsi') add('scl.attr.foreign', 'warning', { attr: k, el: local(el.name) }, path, el); continue; }
        const d = T.attrs[k];
        if (!d) { add('scl.attr.unknown', sev, { attr: k, el: local(el.name) }, path, el); continue; }
        if (d.fixed !== undefined && v !== d.fixed) { if (!(el === root)) add('scl.attr.fixed', sev, { attr: k, el: local(el.name), value: v, want: d.fixed }, path, el); }
        else if (d.enum && !d.enum.includes(v)) add('scl.attr.value', sev, { attr: k, el: local(el.name), value: v, n: d.enum.length, list: d.enum.slice(0, 12).join(', ') }, path, el);
      }
      for (const [k, d] of Object.entries(T.attrs)) if (d.req && attr(el, k) === undefined && !(el === root && !exact)) add('scl.attr.missing', sev, { attr: k, el: local(el.name) }, path, el);
      // children
      const counts = new Map(), slotHits = T.slots.map(() => 0), slotNames = T.slots.map(() => new Set());
      let pos = 0; const nth = new Map();
      for (const k of el.kids) {
        if (k.type !== 'el') continue;
        const nm = local(k.name), mine = nsOf(k.name, k._ns) === SCL_NS;
        nth.set(nm, (nth.get(nm) || 0) + 1);
        const kp = path + '/' + nm + '[' + nth.get(nm) + ']';
        if (!mine) { if (!T.slots.some((s) => s.any)) add('scl.child.foreign', 'warning', { child: k.name, el: local(el.name) }, kp, k); continue; }
        let at = -1;
        for (let s = pos; s < T.slots.length; s++) if (T.slots[s].names[nm]) { at = s; break; }
        if (at < 0) {
          const before = T.slots.findIndex((s) => s.names[nm]);
          if (before < 0) { add('scl.child.unknown', sev, { child: nm, el: local(el.name) }, kp, k); continue; }
          add('scl.child.order', sev, { child: nm, el: local(el.name), after: [...slotNames[pos]].pop() || '' }, kp, k); at = before;
        } else pos = at;
        slotHits[at]++; slotNames[at].add(nm); counts.set(nm, (counts.get(nm) || 0) + 1);
        const def = T.slots[at].names[nm];
        const sub = def[0] === '#simple' ? null : check(k, def[0], kp, def[3]);
        if (def[0] === '#simple' && elems(k).some((x) => nsOf(x.name, x._ns) === SCL_NS)) add('scl.child.unknown', sev, { child: local(elems(k)[0].name), el: nm }, kp, k);
        if (def[0] === '#simple' && def[3]) evalConstraints(k, def[3], kp, new Map());
        if (sub) for (const [name, set] of sub) if (!keys.has(name)) keys.set(name, set);
      }
      T.slots.forEach((s, i) => {
        if (s.any && !Object.keys(s.names).length) return;
        const names = Object.keys(s.names);
        if (names.length === 1) { const [, mn, mx] = s.names[names[0]], c = counts.get(names[0]) || 0; if (c < mn) add('scl.child.missing', sev, { child: names[0], el: local(el.name), min: mn }, path, el); if (mx >= 0 && c > mx) add('scl.child.many', sev, { child: names[0], el: local(el.name), max: mx, n: c }, path, el); return; }
        if (s.min >= 1 && !slotHits[i]) add('scl.child.missing', sev, { child: names.slice(0, 6).join(' / '), el: local(el.name), min: s.min }, path, el);
        if (s.one && slotNames[i].size > 1) add('scl.child.choice', sev, { el: local(el.name), list: [...slotNames[i]].join(', ') }, path, el);
        for (const nm of names) { const [, mn, mx] = s.names[nm], c = counts.get(nm) || 0; if (mx >= 0 && c > mx) add('scl.child.many', sev, { child: nm, el: local(el.name), max: mx, n: c }, path, el); if (!s.one && s.max !== -1 && mn > 0 && c < mn) add('scl.child.missing', sev, { child: nm, el: local(el.name), min: mn }, path, el); }
      });
      if (!T.text && el.kids.some((k) => (k.type === 'text' && k.text.trim()) || k.type === 'cdata')) add('scl.text', 'warning', { el: local(el.name) }, path, el);
    }
    if (ckey) evalConstraints(el, ckey, path, keys);
    return keys;
  }
  function evalConstraints(el, ckey, path, keys) {
    const list = S.constraints[ckey] || [];
    for (const c of list) {
      if (c.kind === 'keyref') continue;
      const seen = new Map();
      for (const node of select(el, c.selector, el._ns)) {
        const vals = c.fields.map((f) => fieldOf(node, f));
        if (vals.some((v) => v === undefined)) { if (c.kind === 'key') add('scl.key.missing', sev, { rule: c.name, el: local(node.name), field: c.fields[vals.findIndex((v) => v === undefined)] }, path, node); continue; }
        const tuple = vals.join('\u0001');
        if (seen.has(tuple)) add('scl.key.duplicate', sev, { rule: c.name, el: local(node.name), value: vals.join(' / ') }, path, node); else seen.set(tuple, node);
      }
      if (c.kind === 'key') keys.set(c.name, seen);
    }
    for (const c of list) {
      if (c.kind !== 'keyref') continue;
      const target = keys.get(c.refer); if (!target) continue;
      for (const node of select(el, c.selector, el._ns)) {
        const vals = c.fields.map((f) => fieldOf(node, f));
        if (vals.some((v) => v === undefined)) continue;
        if (!target.has(vals.join('\u0001'))) add('scl.ref.broken', sev, { rule: c.name, el: local(node.name), value: vals.join(' / '), fields: c.fields.join(' ') }, path, node);
      }
    }
  }
  check(root, S.root.type, '/SCL', '/SCL');
  crossChecks(root, add, sev);
  return problems;
}

/** References the schema leaves to the application (IEC 61850-6 clause 9: the data type templates and the terminals), checked by hand. */
function crossChecks(root, add, sev) {
  const dtt = elems(root, 'DataTypeTemplates')[0];
  if (dtt) {
    const ids = (name) => new Set(elems(dtt, name).map((e) => attr(e, 'id')));
    const doT = ids('DOType'), daT = ids('DAType'), enT = ids('EnumType');
    for (const lnt of elems(dtt, 'LNodeType')) for (const d of elems(lnt, 'DO')) if (!doT.has(attr(d, 'type'))) add('scl.type.missing', sev, { el: 'DO', name: attr(d, 'name'), type: attr(d, 'type'), want: 'DOType' }, '/SCL/DataTypeTemplates', d);
    const leaf = (owner, d) => { const b = attr(d, 'bType'), t = attr(d, 'type'); if (b === 'Struct' && !daT.has(t)) add('scl.type.missing', sev, { el: local(d.name), name: attr(d, 'name'), type: t, want: 'DAType' }, '/SCL/DataTypeTemplates', d); if (b === 'Enum' && !enT.has(t)) add('scl.type.missing', sev, { el: local(d.name), name: attr(d, 'name'), type: t, want: 'EnumType' }, '/SCL/DataTypeTemplates', d); };
    for (const t of elems(dtt, 'DOType')) { for (const d of elems(t, 'SDO')) if (!doT.has(attr(d, 'type'))) add('scl.type.missing', sev, { el: 'SDO', name: attr(d, 'name'), type: attr(d, 'type'), want: 'DOType' }, '/SCL/DataTypeTemplates', d); for (const d of elems(t, 'DA')) leaf(t, d); }
    for (const t of elems(dtt, 'DAType')) for (const d of elems(t, 'BDA')) leaf(t, d);
  }
  // terminals must name a connectivity node that exists (pathName), or the fixed node "grounded"
  const nodes = new Set();
  walk(root, (el) => { if (local(el.name) === 'ConnectivityNode' && attr(el, 'pathName')) nodes.add(attr(el, 'pathName')); });
  walk(root, (el) => { if (local(el.name) !== 'Terminal' && local(el.name) !== 'NeutralPoint') return; const cn = attr(el, 'connectivityNode'); if (cn && attr(el, 'cNodeName') !== 'grounded' && !nodes.has(cn)) add('scl.terminal.node', sev, { node: cn, name: attr(el, 'name') || '' }, '/SCL/Substation', el); });
  // an access point on the network must exist in its IED
  const aps = new Set(); for (const ied of elems(root, 'IED')) for (const ap of elems(ied, 'AccessPoint')) aps.add(attr(ied, 'name') + '\u0001' + attr(ap, 'name'));
  const com = elems(root, 'Communication')[0];
  if (com) for (const sn of elems(com, 'SubNetwork')) for (const c of elems(sn, 'ConnectedAP')) if (elems(root, 'IED').some((i) => attr(i, 'name') === attr(c, 'iedName')) && !aps.has(attr(c, 'iedName') + '\u0001' + attr(c, 'apName'))) add('scl.ap.missing', sev, { ied: attr(c, 'iedName'), ap: attr(c, 'apName') }, '/SCL/Communication', c);
}

const MULT = { '': 1, m: 1e-3, k: 1e3, M: 1e6, G: 1e9, c: 1e-2, d: 1e-1, 'µ': 1e-6, u: 1e-6 };
export function summarize(root) {
  const out = { edition: editionOf(root), header: null, substations: [], ieds: [], subnetworks: [], templates: { LNodeType: 0, DOType: 0, DAType: 0, EnumType: 0 } };
  const h = elems(root, 'Header')[0]; if (h) out.header = { id: attr(h, 'id') || '', version: attr(h, 'version') || '', revision: attr(h, 'revision') || '', toolID: attr(h, 'toolID') || '' };
  for (const s of elems(root, 'Substation')) {
    const sub = { name: attr(s, 'name') || '', levels: [], transformers: elems(s, 'PowerTransformer').length };
    for (const vl of elems(s, 'VoltageLevel')) {
      const v = elems(vl, 'Voltage')[0], kV = v ? Number(textOf(v)) * (MULT[attr(v, 'multiplier') || ''] ?? 1) / 1000 : null;
      const bays = elems(vl, 'Bay').map((b) => ({ name: attr(b, 'name') || '', nodes: elems(b, 'ConnectivityNode').length, equipment: elems(b, 'ConductingEquipment').map((c) => ({ name: attr(c, 'name') || '', type: attr(c, 'type') || '', terminals: elems(c, 'Terminal').length })), transformers: elems(b, 'PowerTransformer').length }));
      sub.transformers += elems(vl, 'PowerTransformer').length + bays.reduce((a, b) => a + b.transformers, 0);
      sub.levels.push({ name: attr(vl, 'name') || '', kV: Number.isFinite(kV) ? kV : null, bays });
    }
    out.substations.push(sub);
  }
  for (const i of elems(root, 'IED')) {
    let ld = 0, ln = 0; walk(i, (el) => { const n = local(el.name); if (n === 'LDevice') ld++; if (n === 'LN' || n === 'LN0') ln++; });
    out.ieds.push({ name: attr(i, 'name') || '', manufacturer: attr(i, 'manufacturer') || '', type: attr(i, 'type') || '', accessPoints: elems(i, 'AccessPoint').map((a) => attr(a, 'name') || ''), devices: ld, nodes: ln });
  }
  const com = elems(root, 'Communication')[0];
  if (com) for (const sn of elems(com, 'SubNetwork')) out.subnetworks.push({ name: attr(sn, 'name') || '', type: attr(sn, 'type') || '', aps: elems(sn, 'ConnectedAP').map((c) => { const a = elems(c, 'Address')[0], ip = a ? elems(a, 'P').find((p) => attr(p, 'type') === 'IP') : null; return { ied: attr(c, 'iedName') || '', ap: attr(c, 'apName') || '', ip: ip ? textOf(ip).trim() : '' }; }) });
  const d = elems(root, 'DataTypeTemplates')[0]; if (d) for (const k of Object.keys(out.templates)) out.templates[k] = elems(d, k).length;
  return out;
}

export function readScl(text) {
  const doc = parseXml(text);
  if (!doc.ok) return { ok: false, problems: [P('scl.xml', 'error', { message: doc.error.message, line: doc.error.line, col: doc.error.col }, '/', doc.error.line)] };
  const problems = checkScl(doc.root);
  if (problems.some((p) => p.code === 'scl.root')) return { ok: false, problems, doc };
  return { ok: true, doc, edition: editionOf(doc.root), summary: summarize(doc.root), problems };
}
export const writeScl = (root, prolog) => writeXml(root, prolog ? { prolog } : {});

// ------------------------------------------------------------------ the single-line network as a system specification
const clean = (s, dflt) => (String(s ?? '').replace(/[^A-Za-z0-9_]/g, '_').replace(/^(?=\d)/, 'N') || dflt).slice(0, 60);
const priv = (row) => E('Private', { type: PRIVATE_TYPE }, JSON.stringify(row));

export function sclFromNetwork(net, { id = clean(net.name, 'GridStudy'), toolID = 'CadCraft Grid study' } = {}) {
  const levels = new Map(), busPath = new Map(), sub = clean(net.name, 'S1');
  const kVOf = (b) => (Number(b.kV) > 0 ? Number(b.kV) : 0);
  for (const b of net.buses) { const k = kVOf(b); if (!levels.has(k)) levels.set(k, { name: k ? 'V' + String(k).replace('.', '_') : 'V0', kV: k, bays: new Map() }); }
  const used = new Set();
  const uniq = (base) => { let n = base, i = 2; while (used.has(n)) n = base + '_' + i++; used.add(n); return n; };
  for (const b of net.buses) { const lv = levels.get(kVOf(b)), bay = uniq('B' + clean(b.id, 'x')); lv.bays.set(b.id, { name: bay, bus: b, eq: [] }); busPath.set(b.id, { vl: lv.name, bay, path: `${sub}/${lv.name}/${bay}/N1` }); }
  const term = (bus, n) => { const p = busPath.get(bus); return p ? E('Terminal', { name: 'T' + n, connectivityNode: p.path, substationName: sub, voltageLevelName: p.vl, bayName: p.bay, cNodeName: 'N1' }) : null; };
  const home = (bus) => { const b = net.buses.find((x) => x.id === bus); return b ? levels.get(kVOf(b)).bays.get(bus) : null; };
  const names = new Set(), nm = (p, idv) => { let n = clean(p + idv, p), i = 2; while (names.has(n)) n = clean(p + idv, p) + '_' + i++; names.add(n); return n; };
  for (const l of net.branches || []) {
    const h = home(l.from); if (!h || !busPath.has(l.to)) continue;
    if (l.kind === 'transformer') h.eq.push(E('PowerTransformer', { name: nm('T', l.id), type: 'PTR' }, priv({ ...l, row: 'branch' }), E('TransformerWinding', { name: 'W1', type: 'PTW' }, term(l.from, 1)), E('TransformerWinding', { name: 'W2', type: 'PTW' }, term(l.to, 1))));
    else h.eq.push(E('ConductingEquipment', { name: nm('L', l.id), type: 'LIN' }, priv({ ...l, row: 'branch' }), term(l.from, 1), term(l.to, 2)));
  }
  for (const g of net.gens || []) { const h = home(g.bus); if (h) h.eq.push(E('ConductingEquipment', { name: nm('G', g.id), type: g.kind === 'feeder' ? 'IFL' : 'GEN' }, priv({ ...g, row: 'gen' }), term(g.bus, 1))); }
  const order = (kids) => { const rank = (k) => (k.name === 'Private' ? 0 : k.name === 'PowerTransformer' ? 1 : k.name === 'ConductingEquipment' ? 2 : 3); return [...kids].sort((a, b) => rank(a) - rank(b)); };
  const vls = [...levels.values()].sort((a, b) => b.kV - a.kV).map((lv) => E('VoltageLevel', { name: lv.name }, lv.kV ? E('Voltage', { unit: 'V', multiplier: 'k' }, String(lv.kV)) : null,
    [...lv.bays.values()].map((bay) => E('Bay', { name: bay.name, desc: bay.bus.name || String(bay.bus.id) }, order([priv({ ...bay.bus, row: 'bus' }), ...bay.eq]), E('ConnectivityNode', { name: 'N1', pathName: `${sub}/${lv.name}/${bay.name}/N1` })))));
  const meta = { row: 'net', format: net.format, version: net.version, name: net.name, baseMVA: net.baseMVA, hz: net.hz };
  return E('SCL', { xmlns: SCL_NS, version: '2007', revision: 'B', release: '4' }, E('Header', { id, toolID }), E('Substation', { name: sub, desc: net.name || '' }, priv(meta), vls));
}

export function networkFromScl(root) {
  const net = { format: 'cadcraft-grid-study', version: 1, name: '', baseMVA: 100, hz: 50, buses: [], branches: [], gens: [] }, notes = { ours: 0, bare: 0, switches: 0, skipped: 0 };
  const mine = (el) => { for (const p of elems(el, 'Private')) if (attr(p, 'type') === PRIVATE_TYPE) { try { return JSON.parse(textOf(p)); } catch { return null; } } return null; };
  const sub = elems(root, 'Substation')[0]; if (!sub) return { net, notes };
  const meta = mine(sub); net.name = (meta && meta.name) || attr(sub, 'name') || '';
  if (meta) { if (meta.baseMVA > 0) net.baseMVA = meta.baseMVA; if (meta.hz > 0) net.hz = meta.hz; }
  // union-find over connectivity nodes: closed switchgear (CBR, DIS) joins nodes into one bus
  const parent = new Map(), find = (x) => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
  const info = new Map(), two = [];
  for (const vl of elems(sub, 'VoltageLevel')) {
    const v = elems(vl, 'Voltage')[0], kV = v ? Number(textOf(v)) * (MULT[attr(v, 'multiplier') || ''] ?? 1) / 1000 : 0;
    for (const bay of elems(vl, 'Bay')) for (const cn of elems(bay, 'ConnectivityNode')) { const p = attr(cn, 'pathName'); parent.set(p, p); info.set(p, { kV: Number.isFinite(kV) ? kV : 0, row: mine(bay), name: attr(bay, 'desc') || attr(bay, 'name') || p }); }
  }
  const terms = (el) => elems(el, 'Terminal').map((t) => attr(t, 'connectivityNode')).filter((p) => parent.has(p));
  walk(sub, (el) => {
    const n = local(el.name);
    if (n === 'ConductingEquipment') { const t = terms(el), type = attr(el, 'type'); if ((type === 'CBR' || type === 'DIS') && t.length === 2) { parent.set(find(t[0]), find(t[1])); notes.switches++; } else two.push({ el, t, type }); }
    if (n === 'PowerTransformer') { const t = elems(el, 'TransformerWinding').flatMap(terms); two.push({ el, t, type: 'PTR' }); }
  });
  const busId = new Map();
  for (const p of parent.keys()) { const r = find(p); if (!busId.has(r)) { const i = info.get(r), row = i.row && i.row.row === 'bus' ? i.row : null; const b = row ? { ...row } : { id: 'N' + (busId.size + 1), name: i.name, kV: i.kV, type: 'pq', Pd: 0, Qd: 0 }; delete b.row; busId.set(r, b.id); net.buses.push(b); } }
  const bus = (p) => busId.get(find(p));
  for (const { el, t, type } of two) {
    const row = mine(el);
    if (row && row.row === 'branch') { const r = { ...row }; delete r.row; net.branches.push(r); notes.ours++; continue; }
    if (row && row.row === 'gen') { const r = { ...row }; delete r.row; net.gens.push(r); notes.ours++; continue; }
    if (type === 'PTR' && t.length >= 2) { net.branches.push({ id: attr(el, 'name'), kind: 'transformer', from: bus(t[0]), to: bus(t[1]), r: 0, x: 0, b: 0, tap: 1 }); notes.bare++; }
    else if (['LIN', 'CAB', 'GIL'].includes(type) && t.length === 2 && bus(t[0]) !== bus(t[1])) { net.branches.push({ id: attr(el, 'name'), kind: 'line', from: bus(t[0]), to: bus(t[1]), r: 0, x: 0, b: 0 }); notes.bare++; }
    else if ((type === 'GEN' || type === 'IFL') && t.length >= 1) { net.gens.push({ id: attr(el, 'name'), bus: bus(t[0]), kind: type === 'IFL' ? 'feeder' : 'gen', P: 0 }); notes.bare++; }
    else notes.skipped++;
  }
  if (!net.buses.some((b) => b.type === 'slack') && net.buses.length) { const g = net.gens[0]; (net.buses.find((b) => g && b.id === g.bus) || net.buses[0]).type = 'slack'; }
  return { net, notes };
}
