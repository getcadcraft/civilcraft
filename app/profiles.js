/* SPDX-License-Identifier: Apache-2.0 */
import { cleanName as styleName } from './element-styles.js';
/**
 * profiles.js — several named profiles on one alignment (0.13 FX.846, s-2488). No DOM; every function changes the alignment record in place
 * (call it inside project.change: one undo step).
 *
 * Why the file looks like this: everything that builds, reports or exports an alignment's vertical design reads `a.pvis`. So `a.pvis` stays
 * THE ACTIVE PROFILE (corridors, sections, reports, sheets, IFC and LandXML read it unchanged), and the other profiles sit beside it:
 *   a.pvis        the active profile's PVIs                      a.profId     its id (absent = 'p1')
 *   a.profName    its name (absent = the default name)           a.profColor  its color (absent = 'red', the design line's color before this)
 *   a.profiles    [{ id, name, color, pvis }] the OTHER profiles, absent while there is only one
 * Setting another profile active swaps it into a.pvis (the old active one goes to a.profiles). Exactly one is active, always; a single profile
 * is active by itself. Old files have none of the new keys: one profile, active, named the default ("Finished grade").
 *
 * Names are unique on an alignment (case ignored, they are LandXML's profile names); colors are keys of PROFILE_COLORS (the layer colors).
 */
export const PROFILE_COLORS = ['red', 'blue', 'green', 'orange', 'violet', 'cyan', 'magenta', 'ochre'];
export const MAX_PROFILES = 12;
export const NAME_MAX = 120;

const num = (id) => Number(String(id).slice(1));
const isId = (id) => typeof id === 'string' && /^p\d{1,4}$/.test(id);
const clone = (pvis) => (pvis || []).map((v) => ({ ...v }));
const cleanName = (s) => (typeof s === 'string' ? s.replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX) : '');
export const colorKey = (c) => (PROFILE_COLORS.includes(c) ? c : null);

export const activeId = (a) => (isId(a?.profId) ? a.profId : 'p1');
export const activeColor = (a) => colorKey(a?.profColor) || 'red';
export const activeName = (a, defaultName) => cleanName(a?.profName) || defaultName;

/** All the profiles, in the order they were made: [{ id, name, color, active, pvis }]. `a.pvis` is the active one's. */
export function profilesOf(a, defaultName) {
  const out = [{ id: activeId(a), name: activeName(a, defaultName), color: activeColor(a), active: true, pvis: a.pvis || [] }];
  for (const p of a?.profiles || []) out.push({ id: p.id, name: p.name, color: p.color, active: false, pvis: p.pvis });
  return out.sort((x, y) => num(x.id) - num(y.id));
}
export const countOf = (a) => 1 + (a?.profiles?.length || 0);

/** A name no other profile of the alignment has: `base`, else "base 2", "base 3" … */
export function uniqueName(a, base, defaultName, except = null) {
  const used = new Set(profilesOf(a, defaultName).filter((p) => p.id !== except).map((p) => p.name.toLowerCase()));
  const b = cleanName(base) || defaultName;
  if (!used.has(b.toLowerCase())) return b;
  for (let n = 2; n < 1000; n++) { const c = (b + ' ' + n).slice(0, NAME_MAX + 4); if (!used.has(c.toLowerCase())) return c; }
  return b;
}
const nextId = (a, defaultName) => 'p' + (Math.max(0, ...profilesOf(a, defaultName).map((p) => num(p.id))) + 1);
const freeColor = (a, defaultName) => { const used = new Set(profilesOf(a, defaultName).map((p) => p.color)); return PROFILE_COLORS.find((c) => !used.has(c)) || PROFILE_COLORS[profilesOf(a, defaultName).length % PROFILE_COLORS.length]; };

/** Add a profile: a copy of the active profile's PVIs (a ditch or a wall's bottom starts from the finished grade), its own name and color. It does not become active. → its id, or null at the limit. */
export function addProfile(a, { name = '', defaultName, base = null } = {}) {
  if (countOf(a) >= MAX_PROFILES) return null;
  const id = nextId(a, defaultName), color = freeColor(a, defaultName);
  const nm = uniqueName(a, name, defaultName);
  (a.profiles ||= []).push({ id, name: nm, color, pvis: clone(base || a.pvis) });
  return id;
}

/** Rename (names are unique, empty is refused). → { ok, name } or { ok: false, why: 'empty' | 'taken' | 'missing' }. */
export function renameProfile(a, id, name, defaultName) {
  const nm = cleanName(name);
  if (!nm) return { ok: false, why: 'empty' };
  const all = profilesOf(a, defaultName), me = all.find((p) => p.id === id);
  if (!me) return { ok: false, why: 'missing' };
  if (all.some((p) => p.id !== id && p.name.toLowerCase() === nm.toLowerCase())) return { ok: false, why: 'taken' };
  if (me.active) a.profName = nm; else a.profiles.find((p) => p.id === id).name = nm;
  return { ok: true, name: nm };
}

export function setColor(a, id, color, defaultName) {
  const c = colorKey(color); if (!c) return false;
  if (id === activeId(a)) { if (c === 'red') delete a.profColor; else a.profColor = c; return true; }
  const p = (a.profiles || []).find((q) => q.id === id); if (!p) return false;
  p.color = c; return true;
}

/** Make profile `id` the active one: its PVIs, name and color move into a.pvis / profName / profColor, the old active one into a.profiles. */
export function setActive(a, id, defaultName) {
  if (id === activeId(a)) return true;
  const i = (a.profiles || []).findIndex((p) => p.id === id);
  if (i < 0) return false;
  const next = a.profiles[i], old = { id: activeId(a), name: activeName(a, defaultName), color: activeColor(a), pvis: a.pvis || [], ...(a.profEs ? { es: a.profEs } : {}) };
  a.profiles.splice(i, 1, old);
  a.pvis = next.pvis; a.profId = next.id; a.profName = next.name;
  if (next.color === 'red') delete a.profColor; else a.profColor = next.color;
  if (a.profId === 'p1') delete a.profId;
  if (next.es) a.profEs = next.es; else delete a.profEs;
  return true;
}

/** Delete a profile (never the last one). Deleting the active one makes the earliest other profile active. → true | false. */
export function deleteProfile(a, id, defaultName) {
  if (countOf(a) < 2) return false;
  if (id === activeId(a)) {
    const first = [...a.profiles].sort((x, y) => num(x.id) - num(y.id))[0];
    setActive(a, first.id, defaultName);   // the old active one is now in a.profiles: drop it below
    a.profiles = a.profiles.filter((p) => p.id !== id);
  } else {
    if (!a.profiles.some((p) => p.id === id)) return false;
    a.profiles = a.profiles.filter((p) => p.id !== id);
  }
  if (!a.profiles.length) delete a.profiles;
  return true;
}

/** Read the profile keys of a raw alignment from a file (untrusted): the other profiles' ids, names, colors and PVIs cleaned with `cleanPvi` (the active profile's own cleaner), at most MAX_PROFILES.
 *  → { profId?, profColor?, profiles? } to spread into the cleaned alignment. `defaultName` is the name a profile with none gets. */
export function cleanProfileKeys(raw, cleanPvi, defaultName, limit = 1e4) {
  const out = {};
  const used = new Set(), names = new Set();
  let pid = isId(raw?.profId) ? raw.profId : 'p1';
  used.add(pid);
  const activeNm = cleanName(raw?.profName) || defaultName;
  names.add(activeNm.toLowerCase());
  const col = colorKey(raw?.profColor);
  if (pid !== 'p1') out.profId = pid;
  if (col && col !== 'red') out.profColor = col;
  const activeEs = styleName(raw?.profEs);   // element styles: each profile's own
  if (activeEs) out.profEs = activeEs;
  const list = [];
  for (const p of Array.isArray(raw?.profiles) ? raw.profiles.slice(0, MAX_PROFILES - 1) : []) {
    if (!p || typeof p !== 'object') continue;
    const pvis = (Array.isArray(p.pvis) ? p.pvis.slice(0, limit) : []).map(cleanPvi).filter(Boolean);
    let id = isId(p.id) && !used.has(p.id) ? p.id : null;
    if (!id) { let n = 1; while (used.has('p' + n)) n++; id = 'p' + n; }
    used.add(id);
    let nm = cleanName(p.name) || defaultName + ' ' + (list.length + 2);
    if (names.has(nm.toLowerCase())) { let n = 2; while (names.has((nm + ' ' + n).toLowerCase())) n++; nm = nm + ' ' + n; }
    names.add(nm.toLowerCase());
    const es = styleName(p.es);
    list.push({ id, name: nm, color: colorKey(p.color) || PROFILE_COLORS[(list.length + 1) % PROFILE_COLORS.length], pvis, ...(es ? { es } : {}) });
  }
  if (list.length) out.profiles = list;
  return out;
}

/** LandXML import: the file's profiles of one alignment ([{ name, pvis }], at least the first is used) as the alignment's keys: the first one is the active profile,
 *  the others follow by name (unique, at most MAX_PROFILES). → { pvis, profName?, profiles? }. */
export function importProfiles(list, defaultName) {
  const src = (list || []).slice(0, MAX_PROFILES);
  if (!src.length) return { pvis: [] };
  const names = new Set(), out = { pvis: src[0].pvis };
  const uniq = (raw, fallback) => { let nm = cleanName(raw) || fallback; if (names.has(nm.toLowerCase())) { let n = 2; while (names.has((nm + ' ' + n).toLowerCase())) n++; nm += ' ' + n; } names.add(nm.toLowerCase()); return nm; };
  const first = uniq(src[0].name, defaultName);
  if (cleanName(src[0].name)) out.profName = first;
  if (src.length > 1) out.profiles = src.slice(1).map((p, i) => ({ id: 'p' + (i + 2), name: uniq(p.name, defaultName + ' ' + (i + 2)), color: PROFILE_COLORS[(i + 1) % PROFILE_COLORS.length], pvis: p.pvis }));
  return out;
}
