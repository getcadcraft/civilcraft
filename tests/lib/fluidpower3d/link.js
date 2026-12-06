/* SPDX-License-Identifier: Apache-2.0 */
/**
 * link.js — FluidLink: what the diagram and the 3D model still owe each other (FX.766). Same idea as lib/schematic/plant.js (one graph under both
 * views, each element with a state per view), but small. NOTHING is changed in either view by this file: it only lists what each view still has to do.
 *
 *   const link = new FluidLink(saved?)         saved = what json() returned earlier (a plain object); the engine does no storage
 *   link.merge('diagram', circuit)             circuit from readCircuit().circuit
 *   link.merge('three', snapshot)              snapshot = { parts: [{ tag, type?, ports: [name], params?, guid }], segments: [{ guid, net, from, to, role, endsOk? }] }
 *   link.pending('three' | 'diagram')          rows: { id, kind: 'part'|'net'|'segment'|'rename', action: 'add'|'change'|'remove'|'rename', code, text, ... }
 *   link.acknowledge(view, id)                 the person pressed the button for that row (the host did the work); 'part' rows move the baseline
 *   link.states()                              { id: { diagram, three } } with 'ok' | 'add' | 'change' | 'remove' (what THAT view still has to do)
 *   link.json()                                plain object to keep in the model
 *
 * The diagram's part id (TAG) is the shared id, the net id the shared id of a connection. A part's "signature" = type, port names and params; when the 3D
 * side was last brought up to date (acknowledge) its signature is the baseline, a later difference is a `change`.
 */
import { say } from './words.js';

const sigOf = (p) => JSON.stringify([p.type || '', [...(p.ports || [])].sort(), p.params ? sortKeys(p.params) : {}]);
const sortKeys = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? Object.keys(o).sort().reduce((a, k) => { a[k] = sortKeys(o[k]); return a; }, {}) : o);
const portsKey = (p) => [...(p.ports || [])].sort().join(',');

export class FluidLink {
  constructor(saved = null) {
    this.diagram = null; this.three = null;
    this.baseline = (saved && saved.baseline) || {};        // part id -> signature the 3D side was last updated to
    this.seen = new Set((saved && saved.seen) || []);        // part ids the diagram has ever had (a vanished one is a `remove`)
    this.acked = (saved && saved.acked) || { three: {}, diagram: {} };   // row id -> row signature that was acknowledged
    this.hash = (saved && saved.hash) || null;
  }

  merge(view, data) {
    if (view === 'diagram') {
      this.diagram = data;
      if (data) { this.hash = data.hash; for (const p of data.parts) this.seen.add(p.id); }
    } else if (view === 'three') {
      this.three = data;
      // a part found in both views for the first time starts in step
      if (this.diagram && data) for (const t of data.parts || []) { const d = this.diagram.parts.find((p) => p.id === t.tag); if (d && !(t.tag in this.baseline)) this.baseline[t.tag] = sigOf(d); }
    } else throw new Error('view must be diagram or three') // i18n-ignore: developer assertion;
    return this;
  }

  _rows(view) {
    const D = this.diagram, T = this.three, rows = [];
    if (!D || !T) { if (view === 'three' && D && !T) for (const p of D.parts) if (this._hasFluid(p)) rows.push(this._row('part', p.id, 'add', 'toPlace', say('fp3d.link.row-toplace', { id: p.id, type: p.type }), { part: p.id })); return rows; }
    const dById = new Map(D.parts.map((p) => [p.id, p])), tByTag = new Map((T.parts || []).map((p) => [p.tag, p]));
    const missing = [], extra = [];
    for (const p of D.parts) if (this._hasFluid(p) && !tByTag.has(p.id)) missing.push(p);
    for (const t of T.parts || []) if (!dById.has(t.tag)) extra.push(t);
    // renames: one removed (diagram had it) and one added with the same type and ports
    const gone = extra.filter((t) => this.seen.has(t.tag));
    const used = new Set();
    for (const g of gone) {
      const m = missing.find((p) => !used.has(p.id) && (!g.type || p.type === g.type) && portsKey(p) === portsKey(g));
      if (m && gone.filter((x) => portsKey(x) === portsKey(g)).length === 1 && missing.filter((p) => portsKey(p) === portsKey(m)).length === 1) { used.add(m.id); used.add(g.tag); rows.push(this._row('rename', g.tag + '>' + m.id, 'rename', 'rename', say('fp3d.link.row-rename', { from: g.tag, to: m.id }), { from: g.tag, to: m.id, guid: g.guid })); }
    }
    const R3 = [], RD = [];
    for (const p of missing) if (!used.has(p.id)) R3.push(this._row('part', p.id, 'add', 'toPlace', say('fp3d.link.row-toplace', { id: p.id, type: p.type }), { part: p.id }));
    for (const t of extra) {
      if (used.has(t.tag)) continue;
      if (this.seen.has(t.tag)) R3.push(this._row('part', t.tag, 'remove', 'removed', say('fp3d.link.row-removed', { tag: t.tag }), { part: t.tag, guid: t.guid }));
      else RD.push(this._row('part', t.tag, 'add', 'notInDiagram', say('fp3d.link.row-notindiagram', { tag: t.tag }), { part: t.tag, guid: t.guid }));
    }
    for (const t of T.parts || []) {
      const d = dById.get(t.tag);
      if (!d) continue;
      const sig = sigOf(d);
      if (this.baseline[t.tag] !== undefined && this.baseline[t.tag] !== sig) R3.push(this._row('part', t.tag, 'change', 'changed', say('fp3d.link.row-changed', { tag: t.tag }), { part: t.tag, guid: t.guid }));
    }
    // segments
    const portNet = D.portNet, netIds = new Set(D.nets.map((n) => n.id));
    for (const s of T.segments || []) {
      const id = s.guid || `${s.net}|${s.from}|${s.to}`;
      const nf = portNet[s.from], nt = portNet[s.to];
      if (!nf || !nt) R3.push(this._row('segment', id, 'remove', 'portGone', say('fp3d.link.row-portgone', { id }), { segment: id, guid: s.guid }));
      else if (nf !== nt) R3.push(this._row('segment', id, 'change', 'wrongNet', say('fp3d.link.wrongNet', { id, from: s.from, to: s.to }), { segment: id, guid: s.guid, nets: [nf, nt] }));
      else if (s.net && netIds.has(s.net) && s.net !== nf) R3.push(this._row('segment', id, 'change', 'netChanged', say('fp3d.link.row-netchanged', { id, net: s.net, on: nf }), { segment: id, guid: s.guid, net: nf }));
      else if (s.endsOk === false) R3.push(this._row('segment', id, 'change', 'endMoved', say('fp3d.link.endMoved', { id }), { segment: id, guid: s.guid }));
    }
    // net complete: placed ports of one net all in one component of the 3D segments
    const placed = new Set((T.parts || []).map((p) => p.tag));
    for (const nid of D.fluidNets) {
      const n = D.nets.find((x) => x.id === nid);
      const ports = n.ports.filter((r) => placed.has(r.split('.')[0]));
      if (ports.length < 2) continue;
      const parent = new Map(ports.map((p) => [p, p])), find = (x) => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
      for (const s of T.segments || []) if (parent.has(s.from) && parent.has(s.to)) parent.set(find(s.from), find(s.to));
      const groups = new Map(); for (const p of ports) { const r = find(p); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(p); }
      if (groups.size > 1) {
        const sorted = [...groups.values()].sort((a, b) => b.length - a.length), loose = sorted.slice(1).flat();
        R3.push(this._row('net', nid, 'change', 'netIncomplete', say('fp3d.link.netIncomplete', { net: nid, ports: loose.join(', ') }), { net: nid, loose }));
      }
    }
    return view === 'three' ? [...rows, ...R3] : [...RD];
  }

  _hasFluid(p) { return (p.ports || []).some((port) => this.diagram.portNet[p.id + '.' + port] && this.diagram.fluidNets.includes(this.diagram.portNet[p.id + '.' + port])); }

  _row(kind, id, action, code, text, extra) { const row = { id: kind + ':' + id, kind, action, code, text, ...extra }; row.sig = JSON.stringify([kind, id, action, code, extra && extra.loose, extra && extra.nets]); return row; }

  pending(view) {
    const ack = this.acked[view] || {};
    return this._rows(view).filter((r) => ack[r.id] !== r.sig).map((r) => { const { sig, ...rest } = r; return rest; });
  }

  acknowledge(view, id) {
    const row = this._rows(view).find((r) => r.id === id);
    if (!row) return false;
    if (view === 'three') {
      if (row.kind === 'part' && (row.action === 'add' || row.action === 'change')) { const d = this.diagram.parts.find((p) => p.id === row.part); if (d) this.baseline[d.id] = sigOf(d); return true; }
      if (row.kind === 'rename') { const sig = this.baseline[row.from]; delete this.baseline[row.from]; this.seen.delete(row.from); const d = this.diagram.parts.find((p) => p.id === row.to); this.baseline[row.to] = d ? sigOf(d) : sig; return true; }
    }
    (this.acked[view] = this.acked[view] || {})[row.id] = row.sig;
    return true;
  }

  states() {
    const out = {};
    const set = (id, view, v) => { (out[id] = out[id] || { diagram: 'ok', three: 'ok' })[view] = v; };
    for (const view of ['three', 'diagram']) for (const r of this.pending(view)) set(r.id, view, r.action === 'rename' ? 'change' : r.action);
    return out;
  }

  json() { return { version: 1, baseline: { ...this.baseline }, seen: [...this.seen], acked: JSON.parse(JSON.stringify(this.acked)), hash: this.hash }; }
}
