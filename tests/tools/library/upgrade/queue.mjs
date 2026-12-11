#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * queue.mjs: what the library upgrade job should work on next (docs/LIBRARY-UPGRADE.md). READ ONLY on the database.
 *
 *   node tools/library/upgrade/queue.mjs --list [--limit N]     the queue and the totals
 *   node tools/library/upgrade/queue.mjs --brief=<family>       write the staging brief for one family (to run the agent by hand)
 *
 * Items: published, public, system-author "Generic ..." items with a 3D body (annotation symbols left out). Detail is measured from the
 * CURRENT version's item.json in storage/library/<sha[0:2]>/<sha> (the file the site serves): mesh = indices / 3, box = 12 triangles.
 * Below the bar = fewer than 500 triangles (the owner's floor). Families: category + the first comma part of the name with sizes and counts
 * stripped. Order: real use (library_uses, adds) first, then app installs, then page views and downloads, then family size.
 * Families already staged, published or parked (storage/library-upgrade/state.json) are skipped.
 * Test hooks: LIBUP_STORE (state folder), LIBUP_ROWS (a JSON file of rows instead of the database), LIBUP_FAMILIES (builder folder).
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { TRIANGLE_FLOOR } from '../detail/lib/level.mjs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
export const STORE = process.env.LIBUP_STORE || path.join(ROOT, 'storage/library-upgrade');
export const FAMILIES = process.env.LIBUP_FAMILIES || path.join(ROOT, 'tools/library/detail/families');
export const STATE_FILE = path.join(STORE, 'state.json');
export const FLOOR = TRIANGLE_FLOOR;
const KINDS = new Set(['equipment', 'furniture', 'fixture', 'door', 'window', 'symbol', 'plant', 'component']);

const NUMBER_WORDS = 'one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve';
const UNITS = 'in|inch|ft|foot|mm|cm|m|m2|m3|km|yd|lb|lbs|kg|g|ton|tonne|gal|gallon|qt|quart|oz|l|liter|cf|cu|sq|hp|kw|w|v|amp|a|kva|cfm|gpm|psi|btu|degree|deg';

export const slug = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

/** "Generic base cabinet, 36 in" + casework/base → {key: 'casework-base--base-cabinet', title: 'base cabinet'} */
export function familyOf(name, category) {
  let t = String(name).replace(/(\d),(\d{3})\b/g, '$1$2').split(',')[0].toLowerCase().replace(/^generic\s+/, '');
  t = t.replace(new RegExp(`\\b(\\d+[\\d./:]*)([\\s-]*)(${UNITS})\\b`, 'g'), ' ');
  t = t.replace(new RegExp(`\\b(${NUMBER_WORDS})([\\s-]+)(${UNITS})\\b`, 'g'), ' ');
  t = t.replace(new RegExp(`\\b(${NUMBER_WORDS})\\b[\\s-]*`, 'g'), ' ');
  t = t.replace(/\b(single|double|triple|twin)[\s-]+(?=(door|drawer|bowl|compartment|seat|tier|shelf|section|deck|basket|head)s?\b)/g, ' ');
  t = t.replace(/\b(?!2d\b|3d\b)[a-z]*\d[a-z0-9./:]*/g, ' ');
  t = t.replace(/\b(by|x)\b(?=\s*$)/g, ' ').replace(/[\s-]+$/g, '').replace(/^[\s-]+/g, '').replace(/\s+/g, ' ').trim();
  if (!t) t = 'item';
  return { key: `${slug(category)}--${slug(t)}`.slice(0, 100), title: t };
}

export function triangles(item) {
  const b = item?.body;
  return b?.type === 'mesh' ? Math.floor((b.indices?.length || 0) / 3) : b?.type === 'box' ? 12 : 0;
}
export function bbox(body) {
  if (body?.type === 'box') return [body.x, body.y, body.z, body.x + body.w, body.y + body.d, body.z + body.h];
  const P = body?.positions, o = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  if (!P?.length) return null;
  for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { o[k] = Math.min(o[k], P[i + k]); o[k + 3] = Math.max(o[k + 3], P[i + k]); }
  return o;
}

export function readState(file = STATE_FILE) {
  try { const s = JSON.parse(fs.readFileSync(file, 'utf8')); return s && s.families ? s : { families: {} }; }
  catch (e) { if (e.code === 'ENOENT') return { families: {} }; throw new Error(`unreadable state file ${file}: ${e.message}`); }
}
export function writeState(state, file = STATE_FILE) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file + '.tmp', JSON.stringify(state, null, 1));
  fs.renameSync(file + '.tmp', file);
}

const sql = (q) => execFileSync('timeout', ['60', 'mysql', 'cadcraft_db', '-N', '-B', '--default-character-set=utf8mb4', '-e', q], { maxBuffer: 128 << 20 })
  .toString().split('\n').filter(Boolean).map((l) => l.split('\t'));
export const filePath = (sha) => path.join(ROOT, 'storage/library', sha.slice(0, 2), sha);

/** The eligible items with their triangle count and use. */
export function loadRows({ usage = true } = {}) {
  if (process.env.LIBUP_ROWS) return JSON.parse(fs.readFileSync(process.env.LIBUP_ROWS, 'utf8'));
  const raw = sql(`SELECT i.id, i.uuid, i.slug, i.name, i.category, i.kind, f.sha256 FROM library_items i
    JOIN users u ON u.id = i.owner_user_id AND u.email = 'library+cadcraft@projectz.xyz'
    JOIN library_versions v ON v.id = i.current_version_id JOIN library_files f ON f.id = v.item_file_id
    WHERE i.status = 'published' AND i.visibility = 'public' AND i.name LIKE 'Generic %' ORDER BY i.id`);
  const uses = new Map(), metrics = new Map();
  if (usage) {
    for (const [id, n] of sql('SELECT item_id, COUNT(*) FROM library_uses WHERE active = 1 GROUP BY item_id')) uses.set(Number(id), Number(n));
    for (const [ref, action, n] of sql("SELECT ref, action, COUNT(*) FROM library_metrics WHERE kind = 'item' GROUP BY ref, action")) {
      const m = metrics.get(ref) || {}; m[action] = Number(n); metrics.set(ref, m);
    }
  }
  const rows = [];
  for (const [id, uuid, sl, name, category, kind, sha] of raw) {
    let item; try { item = JSON.parse(fs.readFileSync(filePath(sha), 'utf8')); } catch { continue; }
    const m = metrics.get(uuid) || {};
    rows.push({ id: Number(id), slug: sl, name, category, kind, sha, file: filePath(sha), tris: triangles(item), body: item.body?.type || null,
      annotation: item.ifc?.class === 'IfcAnnotation', params: item.params || {}, bbox: bbox(item.body),
      used: (uses.get(Number(id)) || 0) + (m.add || 0), installs: m.install || 0, seen: (m.view || 0) + (m.download || 0) });
  }
  return rows;
}

export const eligible = (r) => KINDS.has(r.kind) && !r.annotation && (r.body === 'mesh' || r.body === 'box');
export const score = (f) => f.used * 1000 + f.installs * 3 + f.seen / 10;

/** → {totals, families: [{key, title, category, items: [rows below the bar], total, used, installs, seen}]} in work order */
export function buildQueue(rows, state = { families: {} }) {
  const ok = rows.filter(eligible), all = new Map();
  for (const r of ok) {
    const { key, title } = familyOf(r.name, r.category);
    let f = all.get(key);
    if (!f) all.set(key, f = { key, title, category: r.category, items: [], total: 0, used: 0, installs: 0, seen: 0 });
    f.total++;
    if (r.tris < FLOOR) { f.items.push(r); f.used += r.used || 0; f.installs += r.installs || 0; f.seen += r.seen || 0; }
  }
  const below = [...all.values()].filter((f) => f.items.length);
  const open = below.filter((f) => !['staged', 'published', 'parked'].includes(state.families[f.key]?.status));
  open.sort((a, b) => score(b) - score(a) || b.items.length - a.items.length || a.key.localeCompare(b.key));
  return {
    totals: { items: rows.length, eligible: ok.length, families: all.size, belowItems: ok.filter((r) => r.tris < FLOOR).length,
      belowFamilies: below.length, queuedFamilies: open.length, queuedItems: open.reduce((n, f) => n + f.items.length, 0), skipped: below.length - open.length },
    families: open,
  };
}

const volume = (r) => (r.params.width || 1) * (r.params.depth || 1) * (r.params.height || 1);
/** Smallest, middle and largest, by size. */
export function samples(items) {
  const s = [...items].sort((a, b) => volume(a) - volume(b) || a.id - b.id);
  return [...new Set([s[0], s[Math.floor(s.length / 2)], s[s.length - 1]])];
}

export const stagingDir = (key) => {
  if (!/^[a-z0-9]+(-+[a-z0-9]+)*$/.test(key)) throw new Error('not a family key: ' + key);
  return path.join(STORE, 'staging', key);
};
/** A clean staging folder with brief.json and a copy of every variant's current item. */
export function writeBrief(family) {
  const dir = stagingDir(family.key);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(path.join(dir, 'current'), { recursive: true });
  const variants = family.items.map((r) => {
    const current = path.join(dir, 'current', r.slug + '.item.json');
    fs.copyFileSync(r.file, current);
    return { id: r.id, sha: r.sha, slug: r.slug, name: r.name, kind: r.kind, category: r.category, params: r.params, bbox: r.bbox, triangles: r.tris, current };
  });
  const brief = { family: family.key, title: family.title, category: family.category, builder: path.join(FAMILIES, family.key + '.mjs'), staging: dir,
    samples: samples(family.items).map((r) => r.slug), variants };
  fs.writeFileSync(path.join(dir, 'brief.json'), JSON.stringify(brief, null, 1));
  return brief;
}

export function describe(q, limit = 20) {
  const t = q.totals;
  return [`generic items (published, system author): ${t.items}; with a 3D body to judge: ${t.eligible}, in ${t.families} families`,
    `below ${FLOOR} triangles: ${t.belowItems} items in ${t.belowFamilies} families`,
    `queued: ${t.queuedItems} items in ${t.queuedFamilies} families (${t.skipped} staged, published or parked)`,
    '', ' #  items/of  used installs   seen  family',
    ...q.families.slice(0, limit).map((f, i) => `${String(i + 1).padStart(2)}  ${String(f.items.length).padStart(4)}/${String(f.total).padEnd(4)} ${String(f.used).padStart(4)} ${String(f.installs).padStart(8)} ${String(f.seen).padStart(6)}  ${f.key}`)];
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const val = (n) => { const i = args.findIndex((a) => a === `--${n}` || a.startsWith(`--${n}=`)); return i < 0 ? null : args[i].includes('=') ? args[i].split('=').slice(1).join('=') : args[i + 1]; };
  const q = buildQueue(loadRows(), readState());
  const want = val('brief');
  if (want) {
    const f = q.families.find((x) => x.key === want);
    if (!f) { console.error('no such family in the queue: ' + want); process.exit(1); }
    console.log(path.join(writeBrief(f).staging, 'brief.json'));
  } else console.log(describe(q, Number(val('limit') || 20)).join('\n'));
}
