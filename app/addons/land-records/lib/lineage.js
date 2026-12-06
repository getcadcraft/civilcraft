/* SPDX-License-Identifier: Apache-2.0 */
/**
 * lineage.js — where a parcel came from and what became of it (0.13 LR.14). DOM-free; Node-tested. It reads only the land book: an applied
 * proposal says which parcels it took (`parents`, with their names and areas) and which it made (`result`, in the order of `children`), and
 * each record it made says which proposal (`by`) and what it was made of (`parent`, the reference strings). Nothing is guessed: a parcel
 * with no applied proposal behind it is where the trail starts, and a parcel an older build applied (no `result` kept) is followed only as
 * far as its record's `parent` references go, which name the parents but cannot be followed further.
 *
 *   lineage(book, parcelId, { depth }) → node       the trail back: node = { id, name, ref, area (project units², when known), via: null | { proposal, kind, title, made },
 *                                                    parents: [node], refs: [string] (parents named only by reference), events: [{ proposal, kind, title, made, to }] }
 *   descendants(book, parcelId, { depth }) → node    what it became: node = { id, name, via, children: [node], draft: bool } (a kept proposal that is not applied yet
 *                                                    shows its lots as drafts, with no id)
 *   lineageRows(node, key) → [{ depth, id, name, ref, kind, title, made, area }]   the tree as table rows, the node itself first ('parents' or 'children')
 *   lineageText(node, key, words) → text            the tree as indented lines; words(kind) → the kind's name
 */
const LIMIT = { depth: 12, nodes: 400 };
const isDone = (p) => p && p.status === 'applied' && p.kind !== 'designation';
const madeBy = (book, id) => (book.proposals || []).find((p) => isDone(p) && Array.isArray(p.result) && p.result.includes(id)) || null;
const via = (p) => (p ? { proposal: p.id, kind: p.kind, title: p.title, made: p.made || 0 } : null);

export function lineage(book, parcelId, { depth = LIMIT.depth } = {}) {
  let count = 0;
  const seen = new Set();
  const walk = (id, hint, d) => {
    count++;
    const rec = (book.records || []).find((r) => r.parcel === id) || null, p = madeBy(book, id);
    const k = p ? p.result.indexOf(id) : -1;
    const node = { id, name: (k >= 0 && p.children[k] && p.children[k].name) || hint.name || '', ref: rec ? rec.ref : hint.ref || '', area: hint.area ?? null, via: via(p), parents: [], refs: [], events: [] };
    node.events = (book.proposals || []).filter((q) => q.status === 'applied' && q.kind === 'designation' && (q.parents || []).includes(id)).map((q) => ({ proposal: q.id, kind: q.kind, title: q.title, made: q.made || 0, to: q.to || {} }));
    if (!p || d >= depth || count >= LIMIT.nodes || seen.has(id)) { if (rec && rec.parent.length && !p) node.refs = rec.parent.slice(); return node; }
    seen.add(id);
    p.parents.forEach((pid, i) => { node.parents.push(walk(pid, { name: (p.parentNames || [])[i] || '', area: (p.parentAreas || [])[i] ?? null, ref: (rec && rec.parent[i]) || '' }, d + 1)); });
    seen.delete(id);
    return node;
  };
  return walk(parcelId, {}, 0);
}

export function descendants(book, parcelId, { depth = LIMIT.depth } = {}) {
  let count = 0;
  const walk = (id, name, d, stack) => {
    count++;
    const node = { id, name, via: null, children: [], draft: false };
    if (d >= depth || count >= LIMIT.nodes || stack.has(id)) return node;
    const next = (book.proposals || []).filter((p) => p.kind !== 'designation' && (p.parents || []).includes(id));
    for (const p of next) {
      const applied = isDone(p) && Array.isArray(p.result) && p.result.length === p.children.length;
      if (!node.via) node.via = via(p);
      stack.add(id);
      p.children.forEach((c, i) => { const child = applied ? walk(p.result[i], c.name, d + 1, stack) : { id: null, name: c.name, via: via(p), children: [], draft: p.status !== 'applied' }; child.via = child.via || via(p); node.children.push(child); });
      stack.delete(id);
    }
    return node;
  };
  const rec = (book.records || []).find((r) => r.parcel === parcelId);
  return walk(parcelId, (rec && rec.ref) || '', 0, new Set());
}

export function lineageRows(node, key = 'parents') {
  const out = [];
  const go = (n, depth) => {
    out.push({ depth, id: n.id, name: n.name, ref: n.ref || '', kind: n.via ? n.via.kind : '', title: n.via ? n.via.title : '', made: n.via ? n.via.made : 0, area: n.area ?? null });
    for (const c of n[key] || []) go(c, depth + 1);
    for (const r of key === 'parents' ? n.refs || [] : []) out.push({ depth: depth + 1, id: null, name: r, ref: r, kind: '', title: '', made: 0, area: null });
  };
  go(node, 0);
  return out;
}

export function lineageText(node, key = 'parents', words = (k) => k) {
  return lineageRows(node, key).map((r) => '  '.repeat(r.depth) + (r.name || r.ref || r.id || '?') + (r.kind ? ' (' + words(r.kind) + (r.title ? ': ' + r.title : '') + ')' : '')).join('\n');
}
