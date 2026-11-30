/* SPDX-License-Identifier: Apache-2.0 */
/**
 * joinhost.js — what a host with a model needs to let separate domes join (0.12 DOME.18): which domes of the model must be written again after one is placed, moved or
 * removed, the rows each dome keeps of itself, and the words. Host-free (no app imports, no page): a host gives it its own reader of property sets and its own t().
 *
 * What a dome keeps of itself (property set OBJ_PSET on its shell): its name, the INPUT it was made from (every box, as stored: millimetres), the spec pack in force, where it
 * stands, the domes it is joined to, and the host's choices. The dome's geometry is never the source: design(input, spec) builds it again, exactly.
 */
import { design } from './index.js';
import { arrange, reach } from './join.js';
import { lengthText } from './units.js';

export const OBJ_PSET = 'CadCraft_DomeObject';
const parse = (s, dflt) => { try { const v = JSON.parse(String(s)); return v === undefined || v === null ? dflt : v; } catch { return dflt; } };

/**
 * The stored domes of a model. w = the host's reader (readPset, byGuid); rows = Map(job → [{ id, guid, group }]) of the dome's elements; levels = [{ guid, elevation }].
 * → [{ id (job), name, input, inputKey, spec, at, storey, z, joined: [jobs], options, ids: [express ids] }]. A dome placed before this was kept has none and is left alone.
 */
export function readStored(w, rows, jobPset, levels) {
  const out = [];
  for (const [job, list] of rows) {
    let own = null;
    for (const r of list) {
      if (r.group !== 'shell') continue;
      const id = r.id || w.byGuid(r.guid), ps = id ? w.readPset(id, OBJ_PSET) : null;
      if (ps && ps.Input) { own = ps; break; }
    }
    if (!own) continue;
    const input = parse(own.Input, null);
    if (!input) continue;
    const lv = levels.find((l) => l.guid === String(own.Storey)) || levels[0];
    const spec = own.Spec ? parse(own.Spec, null) : null;
    out.push({ id: job, name: String(own.Name || job.slice(5)), input, inputKey: String(own.Input) + '|' + String(own.Spec || ''), spec,
      at: [Number(own.AtX) || 0, Number(own.AtY) || 0], storey: lv ? lv.guid : String(own.Storey), z: lv ? lv.elevation || 0 : 0,
      joined: parse(own.Joined, []), options: parse(own.Options, {}), ids: list.map((r) => r.id || w.byGuid(r.guid)).filter(Boolean) });   // (the host's own ids: not every class is found by GlobalId)
  }
  return out.sort((a, b) => (a.id < b.id ? -1 : 1));
}

const designs = new Map();
/** The dome a stored record describes, built again (kept per input: designing is the slow part). */
export function designOf(x) {
  const k = x.inputKey || JSON.stringify(x.input) + '|' + JSON.stringify(x.spec || '');
  let r = designs.get(k);
  if (!r) { r = design(x.input, x.spec || null); designs.set(k, r); if (designs.size > 24) designs.delete(designs.keys().next().value); }
  return r;
}

/**
 * After the domes in `changed` were placed, moved or taken away: which are written again, and with what.
 * domes = every dome as it is to stand ([{ id, name, result, at, z, storey, joined (as stored), options, input, spec }]); changed = Set of ids; before = the changed dome as it was stored, or null.
 * → { ok: true, plan: [{ …dome, elements, joinedTo: [ids], joinedNames, cut, remarks, swallowed }] } or { ok: false, why }.
 */
export function planDomes(domes, changed, before) {
  const look = arrange(domes, { only: new Set(), changed });
  if (!look.ok) return look;
  const affected = new Set(changed);
  for (const id of changed) {
    for (const o of look.near.get(id) || []) affected.add(o);
    for (const o of (before && before.id === id ? before.joined : (domes.find((x) => x.id === id) || {}).joined) || []) affected.add(o);
  }
  // a dome that is only being removed is not in the list: its former neighbors are in `changed`
  const here = new Set([...affected].filter((id) => domes.some((x) => x.id === id)));
  const r = arrange(domes, { only: here, changed });
  if (!r.ok) return r;
  const plan = domes.filter((x) => here.has(x.id)).map((x) => {
    const t = r.domes.get(x.id);
    return { ...x, elements: t.elements, joinedTo: t.joined, joinedNames: t.joined.map((id) => domes.find((y) => y.id === id).name), cut: t.cut, remarks: t.remarks, swallowed: t.swallowed };
  });
  const walls = plan.find((x) => x.joinedTo.length && x.options && x.options.stemWalls);
  if (walls) return { ok: false, why: { code: 'stemwalls', vars: { name: walls.name } } };
  return { ok: true, plan };
}

/** The rows a dome keeps of itself. */
export function objectRows(x, t) {
  const rows = [['Name', 'IFCLABEL', x.name], ['Input', 'IFCTEXT', JSON.stringify(x.input || {})], ['Spec', 'IFCTEXT', x.spec ? JSON.stringify(x.spec) : ''],
    ['AtX', 'IFCREAL', x.at[0]], ['AtY', 'IFCREAL', x.at[1]], ['Storey', 'IFCIDENTIFIER', x.storey], ['Joined', 'IFCTEXT', JSON.stringify(x.joinedTo || [])],
    ['JoinedWith', 'IFCTEXT', (x.joinedNames || []).join(', ')], ['Options', 'IFCTEXT', JSON.stringify(x.options || {})],
    ['StructuralNote', 'IFCTEXT', x.joinedTo && x.joinedTo.length ? t('dome.join18.notanalysed') : '']];
  return rows;
}

/** A refusal in the person's words. */
export function wordWhy(t, why) {
  const v = { ...why.vars };
  if (v.kind) v.kind = t('dome.opt.kind.' + v.kind);
  return t('dome.join18.no.' + why.code, v);
}

/** What to say about a dome after it was written: whom it is joined to, what the seam took, the remarks, and that the join is not analysed. '' when it stands alone. */
export function joinedWords(t, mine, plan, amount) {
  if (!mine.joinedTo || !mine.joinedTo.length) return '';
  const sum = (keys) => keys.reduce((s, k) => s + (mine.cut[k] || 0), 0);
  const parts = [t('dome.join18.joined', { name: mine.name, list: mine.joinedNames.join(', '), concrete: amount(sum(['shell', 'stem'])), foam: amount(sum(['foam'])) })];
  for (const r of mine.remarks || []) {
    const v = { ...r.vars };
    if (r.code === 'seam') { v.clear = lengthText(v.clear, mine.result.design.units); v.headroom = lengthText(v.headroom, mine.result.design.units); }
    parts.push(t('dome.join18.r.' + r.code, v));
  }
  parts.push(t('dome.join18.notanalysed'));
  return parts.join(' ');
}
/** A volume (mm³) as text in the design's units. */
export const spare = (units) => (mm3) => (units === 'imperial' ? (mm3 / 764554857.984).toFixed(2) + ' yd³' : (mm3 / 1e9).toFixed(2) + ' m³');

/** A name no dome of the model has: the one asked, else its stem with the next number. */
export function freeName(want, taken) {
  const name = String(want || 'Dome').slice(0, 52), have = new Set(taken.map((x) => x.toLowerCase()));
  if (!have.has(name.toLowerCase())) return name;
  const stem = name.replace(/\s+\d+$/, '');
  for (let n = 2; ; n++) if (!have.has((stem + ' ' + n).toLowerCase())) return stem + ' ' + n;
}
/** Where a new dome stands clear of the ones there: its own place when it meets none, else to the right of them all (a metre of room, a figure of ours) → [x, y] or null (leave it). */
export function roomBeside(result, domes, gap = 1000) {
  if (!domes.length) return null;
  const at = result.at || [0, 0], r = reach(result);
  if (domes.every((o) => Math.hypot(o.at[0] - at[0], o.at[1] - at[1]) >= r + reach(o.result) + gap)) return null;
  const right = Math.max(...domes.map((o) => o.at[0] + reach(o.result)));
  return [Math.round((right + r + gap) / 100) * 100, Math.round(domes[0].at[1] / 100) * 100];
}
