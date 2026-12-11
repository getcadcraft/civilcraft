#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * gate.mjs: the plain-code gate on every staged item. A failed item is never published.
 *
 *   node tools/library/upgrade/gate.mjs <family> [--live=<live.json>] [--json]
 *
 * The truth is the LIVE item: from the database (read only), or from --live {"<id>": {id, slug, name, kind, category, item}} (publish.php
 * writes it from the service layer, because www-data has no mysql login). Nothing the builder or the agent wrote is trusted for that.
 * Checks: format (validateItem partial) · same name, kind, category, ifc and every other kept field, no new keys, no maker or model ·
 * the item belongs to this family · size params unchanged, body box matches them (or the live body) and sits where the live one sat ·
 * 500 to 10,000 triangles (a basic-object reason allows fewer; an over_cap reason allows up to 15,000; the numbers are in
 * detail/lib/level.mjs) · every connected part closed and facing outward · a plan with more than an outline · not over 600 KB (warns over
 * 350 KB) · nothing empty. Writes gate.json beside the manifest. Exit 0 = all pass, 1 = something fails.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { TRIANGLE_CAP, TRIANGLE_HARD, WARN_BYTES, MAX_BYTES } from '../detail/lib/level.mjs';
import { ROOT, FLOOR, familyOf, bbox, triangles, stagingDir, loadRows } from './queue.mjs';
import { SERVER_KEYS } from '../detail/lib/item.mjs';

export { TRIANGLE_CAP, TRIANGLE_HARD, WARN_BYTES, MAX_BYTES };
const L = await import(pathToFileURL(path.join(ROOT, 'public_html/assets/apps/bimcraft/dev/libitem.js')).href);
const MAY_CHANGE = new Set(['body', 'plan', 'clearances', 'description', 'params', 'source_attrs']);

/** Each connected part must be a closed surface facing outward. → [error] */
export function meshProblems(body) {
  const { positions: P, indices: I } = body;
  // weld by position first: closedness is a matter of geometry, not of how the vertices were numbered (two closed solids that touch stay balanced)
  const weld = new Map();
  const W = new Int32Array(P.length / 3).map((_, i) => { const k = `${Math.round(P[i * 3] * 100)},${Math.round(P[i * 3 + 1] * 100)},${Math.round(P[i * 3 + 2] * 100)}`; if (!weld.has(k)) weld.set(k, weld.size); return weld.get(k); });
  const up = new Int32Array(weld.size).map((_, i) => i);
  const find = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  for (let t = 0; t < I.length; t += 3) { up[find(W[I[t]])] = find(W[I[t + 1]]); up[find(W[I[t + 1]])] = find(W[I[t + 2]]); }
  const comps = new Map();
  for (let t = 0; t < I.length; t += 3) { const r = find(W[I[t]]); if (!comps.has(r)) comps.set(r, []); comps.get(r).push(t); }
  let open = 0, inward = 0;
  for (const tris of comps.values()) {
    const edges = new Map();
    let vol = 0, o = null;
    for (const t of tris) {
      const v = [I[t], I[t + 1], I[t + 2]], w = v.map((i) => W[i]);
      if (w[0] === w[1] || w[1] === w[2] || w[0] === w[2]) continue;
      for (let k = 0; k < 3; k++) { const key = w[k] + '>' + w[(k + 1) % 3]; edges.set(key, (edges.get(key) || 0) + 1); }
      o ||= [P[v[0] * 3], P[v[0] * 3 + 1], P[v[0] * 3 + 2]];
      const [a, b, c] = v.map((i) => [P[i * 3] - o[0], P[i * 3 + 1] - o[1], P[i * 3 + 2] - o[2]]);
      vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    }
    // closed: every directed edge is matched by the same number running back
    if (!edges.size || [...edges].some(([k, c]) => (edges.get(k.split('>').reverse().join('>')) || 0) !== c)) open++;
    else if (vol <= 0) inward++;
  }
  const out = [];
  if (open) out.push(`${open} of ${comps.size} connected part(s) are not closed (watertight)`);
  if (inward) out.push(`${inward} connected part(s) face inward or have no volume`);
  return out;
}

const close = (a, b) => Math.abs(a - b) <= Math.max(5, Math.abs(b) * 0.03);

/** staged = the item object, live = the current published item, entry = its manifest line. → {ok, errors, warnings, triangles, bytes} */
export function gateItem(staged, live, entry = {}, { bytes = Buffer.byteLength(JSON.stringify(staged)), family = null } = {}) {
  const errors = [], warnings = [], fail = (s) => errors.push(s);
  const tris = triangles(staged);
  const done = () => ({ ok: !errors.length, errors, warnings, triangles: tris, bytes });
  if (!staged || typeof staged !== 'object' || !staged.body || !staged.plan) { fail('empty item: no body or no plan'); return done(); }
  const v = L.validateItem(staged, { partial: true });
  if (!v.ok) { for (const e of v.errors.slice(0, 5)) fail('format: ' + e); return done(); }
  for (const k of ['name', 'kind', 'category']) if (staged[k] !== live[k]) fail(`${k} changed: "${live[k]}" → "${staged[k]}"`);
  if (entry.name !== undefined && entry.name !== live.name) fail('the manifest name is not the live name');
  if (family && familyOf(live.name, live.category).key !== family) fail('the item is not in this family');
  if (staged.maker || staged.model) fail('maker and model must stay empty');
  const keys = Object.keys(live).filter((k) => !SERVER_KEYS.includes(k));
  for (const k of keys) {
    if (!(k in staged)) fail(`field "${k}" was dropped`);
    else if (!MAY_CHANGE.has(k) && !['name', 'kind', 'category'].includes(k) && !isDeepStrictEqual(staged[k], live[k])) fail(`field "${k}" changed`);
  }
  for (const k of Object.keys(staged)) if (!keys.includes(k)) fail(`new field "${k}"`);
  for (const [k, x] of Object.entries(live.source_attrs || {})) if (!isDeepStrictEqual(staged.source_attrs?.[k], x)) fail(`source_attrs.${k} changed or dropped`);
  for (const k of ['width', 'depth', 'height', 'weight_kg', 'elec', 'plumb']) if (!isDeepStrictEqual(staged.params?.[k], live.params?.[k])) fail(`params.${k} changed`);
  if ((live.clearances?.length || 0) && !staged.clearances?.length) fail('the clearances were dropped');
  if (!entry.changelog || !String(entry.changelog).trim()) fail('no changelog in the manifest');
  if (bytes > MAX_BYTES) fail(`file is ${Math.round(bytes / 1024)} KB (limit ${Math.round(MAX_BYTES / 1024)} KB)`);
  else if (bytes > WARN_BYTES) warnings.push(`file is ${Math.round(bytes / 1024)} KB (over ${Math.round(WARN_BYTES / 1024)} KB)`);
  const over = String(entry.over_cap || '').trim();
  if (tris > TRIANGLE_HARD) fail(`${tris} triangles (hard limit ${TRIANGLE_HARD})`);
  else if (tris > TRIANGLE_CAP) {
    if (over.length < 20) fail(`${tris} triangles (cap ${TRIANGLE_CAP}) and no reasoned exception`);
    else warnings.push(`${tris} triangles, over the cap: ${over}`);
  }

  const bb = bbox(staged.body), was = bbox(live.body);
  if (!tris || !bb) { fail('empty body'); return done(); }
  const ext = [bb[3] - bb[0], bb[4] - bb[1], bb[5] - bb[2]];
  if (ext.some((x) => !(x > 0.5))) fail('the body has no width, depth or height');
  ['width', 'depth', 'height'].forEach((k, i) => {
    const p = live.params?.[k], l = was ? was[i + 3] - was[i] : null;
    if (!((p > 0 && close(ext[i], p)) || (l !== null && close(ext[i], l)))) fail(`body ${k} ${Math.round(ext[i])} mm does not match ${p > 0 ? Math.round(p) : '?'} mm`);
  });
  if (was) {
    if (!close(bb[2], was[2])) fail(`the bottom moved from z ${Math.round(was[2])} to ${Math.round(bb[2])} mm`);
    for (const [i, axis] of [[0, 'x'], [1, 'y']]) {
      const mid = (b) => (b[i] + b[i + 3]) / 2;
      if (Math.abs(mid(bb) - mid(was)) > Math.max(10, (was[i + 3] - was[i]) * 0.05)) fail(`the body moved in ${axis} (insertion point changed)`);
    }
  }
  const basic = String(entry.basic || '').trim();
  if (tris < FLOOR && basic.length < 20) fail(`${tris} triangles (floor ${FLOOR}) and no basic-object reason`);
  if (staged.body.type !== 'mesh') fail('the body is not a mesh');
  else for (const e of meshProblems(staged.body)) fail(e);

  const E = staged.plan.entities || [];
  if (E.length < 3 || (E.length <= 4 && E.every((e) => e.type === 'line'))) fail('the plan is only an outline');
  const xy = [];
  for (const e of E) {
    if (e.type === 'poly') for (const p of e.pts) xy.push(p);
    else if (e.type === 'line') xy.push([e.x1, e.y1], [e.x2, e.y2]);
    else if ('r' in e) xy.push([e.x - e.r, e.y - e.r], [e.x + e.r, e.y + e.r]);
  }
  if (xy.length && [0, 1].some((i) => Math.max(...xy.map((p) => p[i])) - Math.min(...xy.map((p) => p[i])) < 0.5)) fail('the plan has no size');
  return done();
}

/** Gate a whole staged family. live = {"<id>": {name, kind, category, item}} */
export function gateFamily(family, live, dir = stagingDir(family)) {
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  const seen = new Set();
  const items = (Array.isArray(manifest) ? manifest : []).map((m) => {
    const base = { id: m.id, name: m.name, file: path.basename(String(m.file || '')), basic: m.basic || null, over_cap: m.over_cap || null };
    const l = live[String(m.id)];
    if (!l) return { ...base, ok: false, errors: ['no such live item'] };
    if (seen.has(m.id)) return { ...base, ok: false, errors: ['listed twice'] };
    seen.add(m.id);
    let text, staged;
    try { text = fs.readFileSync(path.join(dir, base.file)); staged = JSON.parse(text); }
    catch { return { ...base, ok: false, errors: ['the file is missing or not JSON'] }; }
    return { ...base, sha256: crypto.createHash('sha256').update(text).digest('hex'),
      ...gateItem(staged, { ...l.item, name: l.name, kind: l.kind, category: l.category }, m, { bytes: text.length, family }) };
  });
  const result = { family, warned: items.filter((i) => i.warnings?.length).length, at: new Date().toISOString(), total: items.length, passed: items.filter((i) => i.ok).length, items };
  fs.writeFileSync(path.join(dir, 'gate.json'), JSON.stringify(result, null, 1));
  return result;
}

export function liveFromRows(ids) {
  const want = new Set(ids), out = {};
  for (const r of loadRows({ usage: false })) if (want.has(r.id)) out[r.id] = { id: r.id, slug: r.slug, name: r.name, kind: r.kind, category: r.category, item: JSON.parse(fs.readFileSync(r.file, 'utf8')) };
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const family = process.argv[2];
  if (!family) { console.error('usage: gate.mjs <family> [--live=live.json] [--json]'); process.exit(2); }
  const lf = process.argv.find((a) => a.startsWith('--live='));
  const live = lf ? JSON.parse(fs.readFileSync(lf.slice(7), 'utf8')) : liveFromRows(JSON.parse(fs.readFileSync(path.join(stagingDir(family), 'manifest.json'), 'utf8')).map((m) => m.id));
  const r = gateFamily(family, live);
  if (process.argv.includes('--json')) console.log(JSON.stringify(r));
  else {
    for (const i of r.items) console.log(`${i.ok ? 'pass' : 'FAIL'}  ${i.name}  ${i.triangles ?? '-'} tris${i.basic ? '  [basic: ' + i.basic + ']' : ''}${i.ok ? '' : '\n      ' + i.errors.join('\n      ')}${i.warnings?.length ? '\n      warning: ' + i.warnings.join('; ') : ''}`);
    console.log(`gate: ${r.passed} of ${r.total} passed`);
  }
  process.exit(r.total && r.passed === r.total ? 0 : 1);
}
