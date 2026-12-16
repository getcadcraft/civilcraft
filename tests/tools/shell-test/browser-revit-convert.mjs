// SPDX-License-Identifier: Apache-2.0
// needs-args: <file.rvt> (bring your own Revit file, none is kept here)
// runs-as: root
// lane: browser
/**
 * browser-revit-convert.mjs: the Revit reader's Problems message and its fix, in the real /lab/bimcraft page (owner 2026-12-14).
 *   node tools/shell-test/browser-revit-convert.mjs <file.rvt>
 * Installs the add-on's own folder as a package, opens the file, reads the problems the add-on posts, runs "Convert to walls you can edit"
 * and checks that the wall message is gone (the fix reports done only when BimCraft's own wall reader returns the walls) and that the page has no errors.
 */
import fs from 'node:fs';
import path from 'node:path';
import { openLab, REPO } from './lab-page.mjs';
const [rvt] = process.argv.slice(2);
if (!rvt) { console.error('give a Revit file'); process.exit(2); }
const DIR = path.join(REPO, 'addons/revit-reader');
const walk = (d, pre = '') => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name), pre + e.name + '/') : [pre + e.name]));
const manifest = JSON.parse(fs.readFileSync(path.join(DIR, 'addon.json'), 'utf8'));
const files = Object.fromEntries(walk(DIR).map((p) => [p, fs.readFileSync(path.join(DIR, p)).toString('base64')]));
let fails = 0, passes = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (c) passes++; else fails++; };
const lab = await openLab(process.env.RVT_LABEL || 'revitreader');
try {
  const { page } = await lab.page('bimcraft', { viewport: { width: 1600, height: 1000 }, storage: { 'cc-addons-dev': '1' } });
  const errors = []; page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
  const inst = await page.evaluate(async ([manifest, b64, app]) => {
    const files = {};
    for (const [p, v] of Object.entries(b64)) { const bin = atob(v); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); files[p] = /\.(js|json|md|txt)$/.test(p) || p === 'LICENSE' ? new TextDecoder().decode(u) : u; }
    const build = JSON.parse(document.getElementById('cc-addons-account').textContent).build;
    const mod = await import(new URL('addons.js', new URL(build, location.href)).href);
    const loader = new mod.AddonLoader({ app, apiVersion: '1.5', appName: app, packages: mod.packageStore(), fetchJson: async () => null });
    return loader.installPackage({ manifest, files, signature: null, source: 'test:revit-reader' });
  }, [manifest, files, 'bimcraft']);
  ok(inst && inst.ok, 'the ' + manifest.version + ' package installs ' + JSON.stringify(inst));
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => { try { return (window.ccAddons.list() || []).some((a) => a.id === 'revit-reader' && a.state === 'active'); } catch (e) { return false; } }, null, { timeout: 70000 });
  await page.setInputFiles('#bc-file', rvt);
  page.waitForSelector('dialog[open] button[value="discard"]', { timeout: 60000 }).then((b) => b.click()).catch(() => {});
  await page.waitForFunction((n) => document.title.includes(n) && !/Layout check/.test(document.title), path.basename(rvt), { timeout: 240000 });
  await page.waitForTimeout(6000);
  const list = async () => page.evaluate(async () => { const P = window.ccProblems && window.ccProblems.store; if (!P) return null; return (P.list() || []).filter((p) => /^addon\.revit-reader/.test(String(p.source && p.source.name || p.id))).map((p) => ({ id: p.id, code: p.code, severity: p.severity, text: p.text, about: (p.about || []).length, fixes: (p.fixes || []).map((f) => f.id + ':' + f.text) })); });
  let probs = await list();
  if (probs && !probs.length) { await page.waitForTimeout(5000); probs = await list(); }
  console.log('problems:', JSON.stringify(probs));
  const wallP = (probs || []).find((p) => p.code === 'revit.walls.fixed');
  ok(!!wallP && wallP.fixes.length === 1, 'the Problems panel has the wall message with its Convert fix');
  const panel = await page.evaluate(() => { const t = document.querySelector('[data-revit-account]'); return t ? t.rows.length : 0; });
  ok(panel > 1, 'the side panel lists what was read (' + panel + ' rows)');
  const receipt = async () => page.evaluate(() => { const b = [...document.querySelectorAll('body *')].filter((e) => e.childElementCount === 0 && /^Can be edited as walls$/.test(e.textContent.trim()))[0]; const row = b && b.closest('tr, li, div'); return row ? row.textContent.replace(/\s+/g, ' ').trim().slice(0, 60) : null; });
  const before = await receipt();
  const fixed = wallP ? await page.evaluate(async ([id, fid]) => { try { return await window.ccProblems.store.fix(id, fid); } catch (e) { return 'threw ' + e.message; } }, [wallP.id, wallP.fixes[0].split(':')[0]]) : null;
  ok(fixed === true, 'the fix ran: ' + fixed);
  // the panel looks again 0.3 s after the fix; on a model with hundreds of walls on a busy machine the look itself takes seconds, so the test waits for
  // the message to go (up to 40 s) and says how long it took
  const tFix = Date.now(); let after = await list();
  while ((after || []).some((p) => p.code === 'revit.walls.fixed') && Date.now() - tFix < 40000) { await page.waitForTimeout(1000); after = await list(); }
  ok(!(after || []).some((p) => p.code === 'revit.walls.fixed'), 'after it the wall message is gone (' + Math.round((Date.now() - tFix) / 1000) + ' s): ' + JSON.stringify((after || []).map((p) => p.code)));
  // An EDIT of a converted wall (RVT.4): BimCraft's own change-wall operation makes the longest converted wall 500 mm longer, as one undo step.
  // Checked: same GlobalId, 500 mm longer, its body is BimCraft's own (an extrusion, no longer the shape Revit stored), it still has the Revit
  // identity set and its openings, and Undo puts the length back.
  const wallState = (guid) => page.evaluate(async (guid) => {
    const base = new URL(JSON.parse(document.getElementById('cc-addons-account').textContent).build, location.href);
    const MW = await import(new URL('model-walls.js', base).href), { ModelWriter } = await import(new URL('model-write.js', base).href), U = await import(new URL('ifc-util.js', base).href);
    const ed = window.bimcraftPicture.ext.ed(), w = new ModelWriter(ed.W, ed.api, ed.mid), walls = MW.readWalls(w);
    const x = guid ? walls.find((y) => y.guid === guid) : walls.slice().sort((p, q) => q.len - p.len)[0];
    if (!x) return { walls: walls.length, wall: null };
    const line = ed.api.GetLine(ed.mid, x.id, true), items = [];
    for (const r of (line.Representation && line.Representation.Representations) || []) for (const it of r.Items || []) items.push(it.constructor && it.constructor.name);
    let voids = 0; for (const id of U.ids(ed.api, ed.mid, 'IFCRELVOIDSELEMENT')) { const rl = ed.api.GetLine(ed.mid, id, false); if (rl.RelatingBuildingElement && rl.RelatingBuildingElement.value === x.id) voids++; }
    const idn = w.readPset(x.id, 'Revit_Identity');
    return { walls: walls.length, wall: { guid: x.guid, len: x.len, t: x.t, a: x.a, b: x.b, typeKey: x.typeKey }, items, voids, revit: idn ? Object.keys(idn).length : 0 };
  }, guid || null);
  // The Revit type's layers: a converted wall whose Revit type has layers that add up to its thickness carries a wall type of BimCraft's own, made from
  // those layers (key wall-rvt-<Revit type id>). Checked: BimCraft's own reader of wall types finds no faulty record, every such wall has its type with
  // layers that add up to the wall's thickness, and the longest layered wall is the one the edit below changes when there is one.
  const lay = await page.evaluate(async () => {
    const base = new URL(JSON.parse(document.getElementById('cc-addons-account').textContent).build, location.href);
    const MW = await import(new URL('model-walls.js', base).href), { ModelWriter } = await import(new URL('model-write.js', base).href), WA = await import(new URL('wall-assemblies.js', base).href);
    const ed = window.bimcraftPicture.ext.ed(), w = new ModelWriter(ed.W, ed.api, ed.mid), walls = MW.readWalls(w), recs = WA.readAssemblyRecords(w);
    const ours = walls.filter((x) => /^wall-rvt-/.test(x.typeKey || ''));
    const good = ours.filter((x) => x.assembly && x.assembly.layers && x.assembly.layers.length && Math.abs(x.assembly.layers.reduce((a, l) => a + l.t, 0) - x.t) < 1.5);
    const many = good.filter((x) => x.assembly.layers.length > 1).sort((p, q) => q.len - p.len)[0] || null;
    return { walls: walls.length, types: recs.filter((r) => /^wall-rvt-/.test(r.key || '')).length, faulty: recs.filter((r) => r.issue).map((r) => r.key + ': ' + r.issue), layered: ours.length, good: good.length,
      sample: many ? { guid: many.guid, name: many.assembly.name, side: many.extSide, layers: many.assembly.layers.map((l) => l.t + ' mm ' + l.mat + ' (' + l.function + (l.core ? ', core' : '') + ')') } : null };
  });
  console.log('wall types from the Revit file:', JSON.stringify(lay));
  ok(!lay.faulty.length, 'BimCraft finds no faulty wall type record (' + lay.types + ' made from Revit types)' + (lay.faulty.length ? ': ' + lay.faulty.join('; ') : ''));
  ok(lay.layered === lay.good, lay.layered + ' of ' + lay.walls + ' converted walls carry their Revit type\'s layers, and for ' + lay.good + ' of them the layers add up to the wall\'s thickness');
  if (process.env.CC_REVIT_LAYERS) ok(lay.layered >= Number(process.env.CC_REVIT_LAYERS), 'at least ' + process.env.CC_REVIT_LAYERS + ' walls are layered (' + lay.layered + ')');
  if (lay.sample) console.log('a layered wall: ' + lay.sample.name + ', exterior on the ' + lay.sample.side + ': ' + lay.sample.layers.join(' | '));
  const w0 = await wallState(lay.sample ? lay.sample.guid : null);
  console.log('before the edit:', JSON.stringify(w0));
  ok(w0.wall && w0.walls > 0, 'BimCraft reads ' + w0.walls + ' converted walls; the longest is ' + (w0.wall ? Math.round(w0.wall.len) + ' mm' : '-'));
  if (w0.wall) {
    const done = await page.evaluate(async (x) => {
      try {
        const base = new URL(JSON.parse(document.getElementById('cc-addons-account').textContent).build, location.href);
        const OPS = await import(new URL('model-ops.js', base).href);
        const ux = (x.b[0] - x.a[0]) / x.len, uy = (x.b[1] - x.a[1]) / x.len;
        window.bimcraftPicture.ext.commit(OPS.changeWall(x.guid, { b: [x.b[0] + ux * 500, x.b[1] + uy * 500] }), { label: 'Wall', verb: 'Changed' });
        return true;
      } catch (e) { return 'threw ' + (e.key || e.message); }
    }, w0.wall);
    ok(done === true, 'the change-wall operation ran: ' + done);
    await page.waitForTimeout(4000);
    const w1 = await wallState(w0.wall.guid);
    console.log('after the edit:', JSON.stringify(w1));
    ok(w1.wall && Math.abs(w1.wall.len - w0.wall.len - 500) < 1, 'the same wall is 500 mm longer (' + (w1.wall ? Math.round(w0.wall.len) + ' to ' + Math.round(w1.wall.len) + ' mm' : 'not found') + ')');
    ok(w1.items && w1.items.length > 0 && !w1.items.some((n) => /FaceSet|Brep|MappedItem/i.test(String(n))), 'its body is now BimCraft\'s own (' + (w1.items || []).join(', ') + '; was ' + (w0.items || []).join(', ') + ')');
    ok(w1.revit > 0, 'it still carries its Revit identity (' + w1.revit + ' values)');
    ok(w1.voids === w0.voids, 'it keeps its ' + w0.voids + ' openings (' + w1.voids + ' after)');
    ok(w1.walls === w0.walls, 'the other walls are still walls (' + w1.walls + ' of ' + w0.walls + ')');
    await page.evaluate(() => window.bimcraftPicture.ext.ed().undo());
    await page.waitForTimeout(3000);
    const w2 = await wallState(w0.wall.guid);
    ok(w2.wall && Math.abs(w2.wall.len - w0.wall.len) < 1, 'Undo puts the length back (' + (w2.wall ? Math.round(w2.wall.len) : '-') + ' mm)');
  }
  // Curved walls and walls whose top or base is not level (0.3.1): Convert gives them BimCraft's Bulge and Profile. Checked: BimCraft's own reader returns
  // them, and changing the height of one of each makes BimCraft write its own body for it (the proof that it can build that wall), then Undo.
  // Doors and windows are hung on their wall: a wall that has one is moved 300 mm sideways and its door must move by the same.
  const more = await page.evaluate(async () => {
    const base = new URL(JSON.parse(document.getElementById('cc-addons-account').textContent).build, location.href);
    const MW = await import(new URL('model-walls.js', base).href), { ModelWriter } = await import(new URL('model-write.js', base).href), U = await import(new URL('ifc-util.js', base).href), OPS = await import(new URL('model-ops.js', base).href);
    const X = window.bimcraftPicture.ext, ed = X.ed(); const fresh = () => new ModelWriter(ed.W, ed.api, ed.mid);
    // a change to a large model is written in the background: wait until the app says it is done before reading the model again
    const settle = async () => { for (let i = 0; i < 400; i++) { await new Promise((r) => setTimeout(r, 100)); if (!/Updating the model/.test((document.querySelector('[data-status]') || {}).textContent || '')) { await new Promise((r) => setTimeout(r, 300)); return; } } };
    let w = fresh(); const walls = MW.readWalls(w); const out = { walls: walls.length, curved: 0, profiled: 0, tried: [] };
    const psOf = (x) => { try { return w.readPset(x.id, 'CadCraft_Wall') || {}; } catch { return {}; } };
    const curved = walls.filter((x) => x.bulge), prof = walls.filter((x) => typeof psOf(x).Profile === 'string'); out.curved = curved.length; out.profiled = prof.length;
    const items = (id) => { const line = ed.api.GetLine(ed.mid, id, true), o = []; for (const r of (line.Representation && line.Representation.Representations) || []) for (const it of r.Items || []) o.push(it.constructor && it.constructor.name); return o; };
    for (const [kind, x] of [['curved', curved[0]], ['profiled', prof.sort((p, q) => q.len - p.len)[0]]]) { if (!x) continue; const t = { kind, guid: x.guid, was: items(x.id) };
      try { const L0 = Math.hypot(x.b[0] - x.a[0], x.b[1] - x.a[1]) || 1; t.ret = X.commit(OPS.changeWall(x.guid, kind === 'curved' ? { height: (x.fixedHeight || 3000) + 100 } : { b: [x.b[0] + (x.b[0] - x.a[0]) / L0 * 100, x.b[1] + (x.b[1] - x.a[1]) / L0 * 100] }), { label: 'Wall', verb: 'Changed', onError: (e, text) => { t.error = String((e && (e.key || e.message)) || text || e).slice(0, 200); } }); delete t.ret; await settle(); w = fresh(); const y = MW.readWalls(w).find((q) => q.guid === x.guid); t.now = y ? items(y.id) : null; t.h = y ? [x.fixedHeight, y.fixedHeight] : null; t.len = y ? [Math.round(x.len), Math.round(y.len)] : null; ed.undo(); await settle(); } catch (e) { t.error = String(e && e.message || e).slice(0, 200); }
      out.tried.push(t); w = fresh(); }
    // a wall with a door or window: move it sideways and see that what fills its openings moved too
    w = fresh(); const ws = MW.readWalls(w), byId = new Map(ws.map((x) => [x.id, x])); let hostId = null, doorId = null;
    for (const rid of U.ids(ed.api, ed.mid, 'IFCRELFILLSELEMENT')) { const rf = ed.api.GetLine(ed.mid, rid, false), op = rf.RelatingOpeningElement && rf.RelatingOpeningElement.value; if (!op) continue;
      for (const vid of U.ids(ed.api, ed.mid, 'IFCRELVOIDSELEMENT')) { const rv = ed.api.GetLine(ed.mid, vid, false); if (rv.RelatedOpeningElement && rv.RelatedOpeningElement.value === op && byId.has(rv.RelatingBuildingElement.value) && !byId.get(rv.RelatingBuildingElement.value).bulge) { hostId = rv.RelatingBuildingElement.value; doorId = rf.RelatedBuildingElement.value; break; } }
      if (hostId) break; }
    out.fills = U.ids(ed.api, ed.mid, 'IFCRELFILLSELEMENT').length; out.voids = U.ids(ed.api, ed.mid, 'IFCRELVOIDSELEMENT').length;
    if (hostId) { const x = byId.get(hostId), L = Math.hypot(x.b[0] - x.a[0], x.b[1] - x.a[1]) || 1, n = [-(x.b[1] - x.a[1]) / L * 300, (x.b[0] - x.a[0]) / L * 300];
      const place = (id) => { const wr = fresh(), line = ed.api.GetLine(ed.mid, id, false), M = wr.worldMatrix ? wr.worldMatrix(line.ObjectPlacement.value) : null; if (M) return [M[12], M[13]];
        let lp = line.ObjectPlacement.value, m = null; const mats = []; while (lp) { const l = ed.api.GetLine(ed.mid, lp, true), a = l.RelativePlacement, o = a.Location.Coordinates.map((c) => c.value), xd = a.RefDirection ? a.RefDirection.DirectionRatios.map((c) => c.value) : [1, 0, 0]; mats.push([o, xd]); lp = l.PlacementRelTo ? l.PlacementRelTo.expressID : null; }
        let p = [0, 0]; for (const [o, xd] of mats) { const c = xd[0], sn = xd[1], k = Math.hypot(c, sn) || 1; p = [o[0] + (p[0] * c - p[1] * sn) / k, o[1] + (p[0] * sn + p[1] * c) / k]; } return p; };
      const d0 = place(doorId); let err = null;
      try { X.commit(OPS.changeWall(x.guid, { a: [x.a[0] + n[0], x.a[1] + n[1]], b: [x.b[0] + n[0], x.b[1] + n[1]] }), { label: 'Wall', verb: 'Moved' }); } catch (e) { err = String(e && e.message || e).slice(0, 200); }
      await settle(); const d1 = place(doorId), u = fresh().unitMm || 1; out.door = { err, moved: [Math.round((d1[0] - d0[0]) * u), Math.round((d1[1] - d0[1]) * u)], want: [Math.round(n[0]), Math.round(n[1])] }; if (!err) { ed.undo(); await settle(); } }
    return out;
  });
  console.log('curved, profiled, doors:', JSON.stringify(more).slice(0, 900));
  for (const t of more.tried) ok(!t.error && t.now && t.now.length > 0 && !t.now.some((n) => /TriangulatedFaceSet|MappedItem/i.test(String(n))), 'a ' + t.kind + ' wall: after a change (height for the curved one, 100 mm longer for the other) BimCraft wrote its own body (' + (t.error || (t.now || []).join(', ')) + ')');
  if (process.env.CC_REVIT_CURVED) ok(more.curved >= Number(process.env.CC_REVIT_CURVED), more.curved + ' curved walls were converted');
  if (process.env.CC_REVIT_PROFILED) ok(more.profiled >= Number(process.env.CC_REVIT_PROFILED), more.profiled + ' walls with a top or base that is not level were converted');
  if (more.door) ok(!more.door.err && Math.abs(more.door.moved[0] - more.door.want[0]) <= 2 && Math.abs(more.door.moved[1] - more.door.want[1]) <= 2, 'a wall moved 300 mm sideways takes its door or window with it (moved ' + JSON.stringify(more.door.moved) + ', wanted ' + JSON.stringify(more.door.want) + (more.door.err ? ', ' + more.door.err : '') + ')');
  ok(!errors.length, 'no page errors ' + errors.join(' | '));
} catch (e) { ok(false, 'stopped: ' + (e.stack || e.message || e).slice(0, 400)); } finally { console.log(passes + ' passed, ' + fails + ' failed'); await Promise.race([lab.close?.(), new Promise((r) => setTimeout(r, 15000))]); process.exit(fails ? 1 : 0); }
