// SPDX-License-Identifier: Apache-2.0
// lane: browser
/**
 * browser-steel-files.mjs: the Steel shop files add-on (addons/steel-files/, never in an app build) in the real /lab pages.
 *   node tools/shell-test/browser-steel-files.mjs [shots-dir]
 * Installs the add-on's own files as a package in the page (developer mode, unsigned), opens a synthetic .nc1 fixture in DetailCraft (through Open's file input,
 * so the app's own hook runs) and in CadCraft (the importer, as IMPORT calls it). 0.2.0: PartCraft opens synthetic STEP files (a plate, an assembly, a coloured plate,
 * a refused file) through its real Open path, then exports exact STEP and the written file is read back by the engine. The mesh kernel alone (no test-only OpenCascade
 * oracle, the same as PC_EXACT=0). Fixtures: tools/shell-test/fixtures-steel-files/ (no customer files).
 */
import fs from 'node:fs';
import path from 'node:path';
import { openLab, REPO } from './lab-page.mjs';
import { loadStep } from '../../addons/steel-files/step.js';

const shots = process.argv[2];
const DIR = path.join(REPO, 'addons/steel-files');
const FX = path.join(REPO, 'tools/shell-test/fixtures-steel-files');
const walk = (d, pre = '') => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name), pre + e.name + '/') : [pre + e.name]));
const manifest = JSON.parse(fs.readFileSync(path.join(DIR, 'addon.json'), 'utf8'));
const files = Object.fromEntries(walk(DIR).map((p) => [p, fs.readFileSync(path.join(DIR, p)).toString('base64')]));
let fails = 0; const ok = (c, m, extra) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c || !extra ? '' : '  ' + extra)); if (!c) fails++; };

const install = (page, slug) => page.evaluate(async ([manifest, b64, app]) => {
  const files = {};
  for (const [p, v] of Object.entries(b64)) { const bin = atob(v); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); files[p] = /\.(js|json|md|txt)$/.test(p) || p === 'LICENSE' ? new TextDecoder().decode(u) : new Blob([u]); }
  const build = JSON.parse(document.getElementById('cc-addons') ? document.getElementById('cc-addons').textContent : document.getElementById('cc-addons-account').textContent).build;
  const mod = await import(new URL('addons.js', new URL(build, location.href)).href);
  const loader = new mod.AddonLoader({ app, apiVersion: '1.5', appName: app, packages: mod.packageStore(), fetchJson: async () => null });
  return loader.installPackage({ manifest, files, signature: null, source: 'test:steel-files' });
}, [manifest, files, slug]);
const active = (page) => page.waitForFunction(() => { try { return (window.ccAddons.list() || []).some((a) => a.id === 'steel-files' && a.state === 'active'); } catch (e) { return false; } }, null, { timeout: 70000 }).then(() => true, () => false);

const lab = await openLab(process.env.SF_LABEL || 'steelfiles');
try {
  for (const slug of ['detailcraft', 'cadcraft', 'partcraft']) {
    const { ctx, page, errors } = await lab.page(slug, { viewport: { width: 1600, height: 1000 }, storage: { 'cc-addons-dev': '1' } });
    const r = await install(page, slug);
    ok(r && r.ok, slug + ': the package installs', JSON.stringify(r));
    await page.reload({ waitUntil: 'networkidle' });
    ok(await active(page), slug + ': the add-on is active after a reload');
    const has = await page.evaluate(() => (window.ccAddons.importers() || []).map((i) => i.id + ':' + i.extensions.join('')));
    ok(has.some((x) => x.includes(slug === 'partcraft' ? '.stp' : '.nc1')), slug + ': the importer is registered: ' + has.join(' '));
    const b64 = (n) => fs.readFileSync(path.join(FX, n)).toString('base64');
    if (slug === 'partcraft') {
      const SX = path.join(FX, 'step');
      const engine = await loadStep(fs.readFileSync(path.join(REPO, 'addons/steel-files/engine/ccstep.wasm')));
      const answer = async (key) => { try { const b = await page.waitForSelector('dialog[open] button[data-key="' + key + '"]', { timeout: 20000 }); await b.click(); return true; } catch { return false; } };
      const discard = () => {};
      const settle = async () => {   // the unsaved-changes question, when it is asked, then until no dialog is open
        for (let k = 0; k < 40; k++) {
          const d = await page.$('dialog[open] button[data-key="discard"]');
          if (d) { await d.click(); await page.waitForTimeout(300); continue; }
          if (!(await page.$('dialog[open]'))) { await page.waitForTimeout(400); if (!(await page.$('dialog[open]'))) return; }
          await page.waitForTimeout(250);
        }
      };
      const openStep = async (name, key) => {
        await page.evaluate(() => window.partcraft.built());
        discard();
        await page.setInputFiles('[data-file]', path.join(SX, name));
        const r = await answer(key); await settle(); return r;
      };
      const state = () => page.evaluate(async () => { await window.partcraft.built(); const r = window.partcraft.regen; return { features: window.partcraft.part.features.map((f) => f.type + (f.mesh ? ':' + f.mesh.nt + 'tris' + (f.mesh.s ? ',' + f.mesh.s.length + 'surfaces' : '') : '')), volume: r.stats && r.stats.volume, status: document.querySelector('[data-status]')?.textContent || '', faces: (r.faces || []).length }; });
      // a plate: the add-on's importer is asked, the dialog shows the closed mesh and nothing repaired
      ok(await openStep('plate_ap214_mm.stp', 'new'), 'partcraft: the import dialog opens for plate_ap214_mm.stp (the add-on read it)');
      let st = await state();
      ok(st.features.length === 1 && /^import:\d+tris,\d+surfaces$/.test(st.features[0]), 'partcraft: plate: one import feature with its exact surfaces: ' + st.features.join(' '));
      ok(Math.abs(st.volume - 73157.96) < 80, 'partcraft: plate volume ' + (st.volume || 0).toFixed(1) + ' (analytic 73157.96)');
      ok(/plate_ap214_mm/.test(st.status), 'partcraft: status says it opened: ' + st.status.slice(0, 120));
      // exact STEP out: the written file read back by the engine, faces keep their kinds
      const dl = page.waitForEvent('download', { timeout: 60000 });
      await page.evaluate(() => window.partcraft.exportSet.run('step'));
      const down = await dl; const wrote = fs.readFileSync(await down.path());
      const m = engine.measures(new Uint8Array(wrote));
      const kinds = m.face_kinds || {};
      ok(m.solids === 1 && Math.abs(m.volume - 73157.96) < 80, 'partcraft: exact STEP written and read back: ' + m.solids + ' solid, volume ' + m.volume.toFixed(1));
      ok((kinds.plane || 0) >= 6 && (kinds.cylinder || 0) >= 4, 'partcraft: the written faces keep their kinds: ' + JSON.stringify(kinds));
      // an assembly (two plates, one turned): opened as a new part, both placed
      ok(await openStep('assembly.stp', 'new'), 'partcraft: assembly: the import dialog opens');
      st = await state();
      ok(st.features.length === 1 && Math.abs(st.volume - 5685.84) < 8, 'partcraft: assembly volume ' + (st.volume || 0).toFixed(1) + ' (analytic 5685.84)');
      // a coloured assembly (A red; B with two coloured faces): the dialog says names and colours are kept, the part keeps them
      const dlgText = (async () => { await page.waitForSelector('dialog[open] [data-mesh-import]', { timeout: 20000 }); return page.textContent('dialog[open] [data-mesh-report]'); });
      discard();
      await page.setInputFiles('[data-file]', path.join(SX, 'assembly_coloured.stp'));
      const rep = await dlgText();
      ok(/names are kept/.test(rep) && /colou?rs/.test(rep) && /kept/.test(rep) && !/not keep/.test(rep), 'partcraft: coloured assembly: the dialog says names and colours are kept: ' + rep.slice(0, 200));
      await answer('new'); await settle();
      const sc = () => page.evaluate(async () => {
        await window.partcraft.built();
        const pc = window.partcraft, f = pc.part.features[0], r = pc.regen, v = pc.view;
        const col = v.mesh && v.mesh.geometry.getAttribute('color');
        const cls = { red: 0, green: 0, blue: 0, grey: 0 };
        if (col) for (let t = 0; t < col.count; t += 3) { const R = col.getX(t), G = col.getY(t), B = col.getZ(t); cls[R > 2 * G && R > 2 * B ? 'red' : G > 2 * R && G > 2 * B ? 'green' : B > 2 * R && B > 2 * G ? 'blue' : 'grey']++; }
        const block = pc.bodiesBlock && pc.bodiesBlock();
        return { solids: f && f.solids ? f.solids.map((x) => [x.name, x.colour || '']) : null, fcol: !!(f && f.fcol), bodies: (r.bodies || []).map((b) => b.id + ':' + b.name), styles: r.mesh && r.mesh.styles ? r.mesh.styles.length : 0, vertexColors: !!(v.mesh && v.mesh.material.vertexColors), cls,
          rows: block ? [...block.querySelectorAll('[data-body-list] li')].map((li) => [li.querySelector('[data-body-name]').value, li.querySelector('[data-body-colour]') ? li.querySelector('[data-body-colour]').dataset.colour : '', !!li.querySelector('[data-body-hide]')]) : null, info: pc.part.bodyInfo || null };
      });
      st = await sc();
      ok(JSON.stringify(st.solids) === '[["A","#cc1a1a"],["B",""]]' && st.fcol, 'partcraft: the part keeps the names, the body colour and the face colours: ' + JSON.stringify(st.solids) + ' fcol ' + st.fcol);
      ok(st.bodies.join() === 'f1:A,f1:2:B' && st.styles === 4, 'partcraft: the mesh kernel (worker) answers with the bodies list and four styles: ' + st.bodies.join() + ' / ' + st.styles);
      ok(st.vertexColors && st.cls.red > 0 && st.cls.green > 0 && st.cls.blue > 0 && st.cls.grey > 0, 'partcraft: the 3D view shows them (triangles by colour): ' + JSON.stringify(st.cls));
      ok(st.rows && st.rows.length === 2 && st.rows[0][0] === 'A' && st.rows[0][1] === '#cc1a1a' && st.rows[1][0] === 'B' && !st.rows[0][2], 'partcraft: the part panel lists the bodies by name with their colour, no Hide: ' + JSON.stringify(st.rows));
      // rename a body in the list: one undo step, kept in bodyInfo
      await page.evaluate(() => { const inp = window.partcraft.bodiesBlock().querySelector('[data-body-name="f1:2"]'); inp.value = 'Bracket'; inp.dispatchEvent(new Event('change', { bubbles: true })); });
      st = await sc();
      ok(st.info && st.info['f1:2'] && st.info['f1:2'].name === 'Bracket' && st.rows[1][0] === 'Bracket', 'partcraft: a renamed body: ' + JSON.stringify(st.info));
      // undo the rename, undo the import (the part is empty), redo both: names and colours come back
      await page.evaluate(() => window.partcraft.undoRedo(true)); st = await sc();
      ok(!st.info && st.rows[1][0] === 'B', 'partcraft: undo takes the rename back');
      await page.evaluate(() => window.partcraft.undoRedo(true)); await page.waitForTimeout(500);
      const gone = await page.evaluate(() => window.partcraft.part.features.length);
      ok(gone === 0, 'partcraft: undo takes the import back: ' + gone + ' features');
      await page.evaluate(() => window.partcraft.undoRedo(false)); await page.waitForTimeout(500); st = await sc();
      ok(st.solids && st.solids.length === 2 && st.vertexColors && st.cls.red > 0 && st.cls.green > 0 && st.bodies.length === 2, 'partcraft: redo brings the import back with its names and colours: ' + JSON.stringify(st.cls));
      await page.evaluate(() => window.partcraft.undoRedo(false)); st = await sc();
      ok(st.info && st.info['f1:2'].name === 'Bracket', 'partcraft: redo brings the rename back');
      // save and reopen the PartCraft file
      await page.evaluate(async () => { const pc = window.partcraft; const text = pc.P.toJSON(pc.part); await pc.openText(text, 'reopened.partcraft.json'); });
      await settle(); st = await sc();
      ok(st.solids && st.solids[0][1] === '#cc1a1a' && st.fcol && st.vertexColors && st.cls.red > 0 && st.cls.green > 0 && st.cls.blue > 0 && st.rows[1][0] === 'Bracket' && st.bodies.length === 2, 'partcraft: save and reopen: names, rename, colours and face colours all back: ' + JSON.stringify(st.cls));
      // an older saved part (no names, no colours) opens as before
      await page.evaluate(async (text) => { await window.partcraft.openText(text, 'old.partcraft.json'); }, fs.readFileSync(path.join(FX, 'part_import_old.partcraft.json'), 'utf8'));
      await settle(); st = await sc();
      ok(!st.solids && !st.vertexColors && st.styles === 0 && st.bodies.length === 0 && !st.rows, 'partcraft: an older saved part opens with no names or colours, a plain grey body');
      // a plain plate again (no colour in the file): nothing coloured
      ok(await openStep('plate_ap214_mm.stp', 'new'), 'partcraft: plate again');
      st = await sc();
      ok(!st.vertexColors && st.cls.red === 0, 'partcraft: a file with no colour: the body keeps the plain grey (' + JSON.stringify(st.solids) + ')');
      if (shots) { await openStep('assembly_coloured.stp', 'new'); await page.screenshot({ path: path.join(shots, 'partcraft-step-colours.png') }); }
      // several STEP files at once through the add-on: a coloured assembly, a bad file, a plate
      const bad3 = path.join(process.env.TMPDIR || '/tmp', 'steel-files-batch-bad.stp');
      fs.writeFileSync(bad3, 'this is not a STEP file');
      const runBatch = async (files, stopAtFirst) => {
        page.evaluate(() => window.partcraft.run('open-many-step')).catch(() => {});
        await settle();   // the unsaved-changes question, when it is asked
        await page.waitForSelector('dialog[data-step-batch][open]', { timeout: 20000 });
        await page.setInputFiles('[data-sb-files]', files);
        await page.waitForFunction((n) => document.querySelectorAll('[data-sb-row]').length === n, files.length);
        await page.click('[data-sb-run]');
        if (stopAtFirst) { await page.waitForSelector('[data-sb-row][data-status="reading"]', { timeout: 20000 }); await page.click('[data-sb-stop]'); }
        await page.waitForFunction(() => /files:/.test(document.querySelector('[data-sb-summary]')?.textContent || ''), null, { timeout: 120000 });
        return page.evaluate(() => ({ rows: [...document.querySelectorAll('[data-sb-row]')].map((x) => [x.dataset.sbRow, x.dataset.status, (x.querySelector('[data-sb-why]') || {}).textContent || '']), summary: document.querySelector('[data-sb-summary]').textContent.trim() }));
      };
      let bt = await runBatch([path.join(SX, 'assembly_coloured.stp'), bad3, path.join(SX, 'plate_ap214_mm.stp')], false);
      ok(bt.rows.length === 3 && bt.rows[0][1] !== 'failed' && bt.rows[1][1] === 'failed' && bt.rows[2][1] !== 'failed', 'partcraft: batch of three through the add-on: ' + JSON.stringify(bt.rows.map((r) => r[1])));
      ok(/not a STEP file/.test(bt.rows[1][2]) && /^[A-Z]/.test(bt.rows[1][2]), 'partcraft: the bad file has its plain sentence in the batch result: "' + bt.rows[1][2] + '"');
      ok(/3 files: 2 opened/.test(bt.summary) && /1 failed/.test(bt.summary) && /2 parts/.test(bt.summary), 'partcraft: batch summary: ' + bt.summary);
      const busyBefore = await page.evaluate(() => document.querySelectorAll('[data-shell-busy]').length);
      ok(busyBefore === 0, 'partcraft: no busy card left behind');
      await page.click('[data-sb-open]'); await settle(); await page.waitForTimeout(800);
      const asmParts = await page.evaluate(() => { const a = window.partcraft.asm; return a ? Object.values(a.parts).map((p) => [p.name, (p.part.features[0].solids || []).map((x) => x.name + ':' + (x.colour || '')).join('|')]) : null; });
      ok(asmParts && asmParts.length === 2 && /A:#cc1a1a\|B:/.test(asmParts[0][1]), 'partcraft: the opened project holds a part per file with the names and colours: ' + JSON.stringify(asmParts));
      // Stop: pressed while the first file is read, the rest are left
      bt = await runBatch([path.join(SX, 'assembly_coloured.stp'), path.join(SX, 'plate_ap214_mm.stp'), path.join(SX, 'plate_rounded.stp')], true);
      ok(bt.rows.length < 3 && /Stopped/.test(bt.summary), 'partcraft: Stop leaves the files after the one being read: ' + bt.rows.length + ' rows, "' + bt.summary + '"');
      await page.click('[data-sb-close]'); await settle();
      // the shell's busy card is made inside the open (modal) batch dialog, so it shows above it: the card the importer opens for a long file
      page.evaluate(() => window.partcraft.run('open-many-step')).catch(() => {}); await settle();
      await page.waitForSelector('dialog[data-step-batch][open]', { timeout: 20000 });
      const vis = await page.evaluate(async () => {
        const dlg = document.querySelector('dialog[data-step-batch][open]');
        const stack = document.createElement('div'); stack.id = 'shell-busy-stack'; stack.className = 'shell-busy-stack'; dlg.append(stack);   // as step-batch-ui.js does before an importer call
        const build = JSON.parse((document.getElementById('cc-addons') || document.getElementById('cc-addons-account')).textContent).build;
        const B = await import(new URL('app-busy.js', new URL(build, location.href)).href);
        let res = null;
        await B.busy({ title: 'Opening a STEP file', delayMs: 0 }, async () => {
          await new Promise((r) => setTimeout(r, 250));
          const card = document.querySelector('[data-shell-busy]'), r = card.getBoundingClientRect();
          const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
          res = { inDialog: dlg.contains(card), topIsCard: !!top && card.contains(top), stop: !!card.querySelector('[data-shell-busy-stop]') };
        });
        stack.remove();
        return res;
      });
      ok(vis && vis.inDialog && vis.topIsCard && vis.stop, 'partcraft: a busy card made in the open batch dialog is on top, with its Stop button: ' + JSON.stringify(vis));
      await page.click('[data-sb-close]'); await settle();
      fs.rmSync(bad3, { force: true });
      // refusals: a plain sentence in the app's file-error dialog, no page error, nothing opened
      const bad = path.join(process.env.TMPDIR || '/tmp', 'steel-files-selfref.stp');
      fs.writeFileSync(bad, ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('t'),'2;1');", "FILE_NAME('t','2026-12-01T00:00:00',(''),(''),'','','');", "FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 3 1 1 }'));", 'ENDSEC;', 'DATA;', "#1=MANIFOLD_SOLID_BREP('',#1);", 'ENDSEC;', 'END-ISO-10303-21;', ''].join('\n'));
      const before = (await state()).features.join();
      await page.setInputFiles('[data-file]', bad);
      const dtext = await page.waitForSelector('dialog[open]', { timeout: 20000 }).then(() => page.textContent('dialog[open]'));
      ok(/no solid body/.test(dtext) && !/TypeError|undefined/.test(dtext), 'partcraft: self-referencing file: plain refusal: ' + dtext.replace(/\s+/g, ' ').slice(0, 160));
      await answer('cancel'); await settle();
      ok((await state()).features.join() === before, 'partcraft: the refused file changed nothing');
      fs.rmSync(bad, { force: true });
      if (shots) await page.screenshot({ path: path.join(shots, 'partcraft-step.png') });
    } else if (slug === 'detailcraft') {
      for (const [name, want] of [['beam_i.nc1', /Opened beam_i\.nc1/], ['plate_basic.nc1', /Opened plate_basic\.nc1/], ['fastcam_small.nc1', /Opened fastcam_small\.nc1/]]) {
        page.waitForSelector('dialog[open] button[data-key="discard"]', { timeout: 8000 }).then((b) => b.click()).catch(() => {});
        await page.setInputFiles('[data-file]', path.join(FX, name));
        await page.waitForTimeout(2500);
        const st = await page.evaluate(() => ({ status: document.querySelector('[data-status]')?.textContent || '', members: window.ccAddonModel ? window.ccAddonModel.read((m) => m.state.members.map((x) => x.profile + ' holes ' + x.holes.length + ' cuts ' + x.cuts.length)) : null }));
        ok(st.members && st.members.length === 1 && want.test(st.status), slug + ': ' + name + ' opens one part: ' + JSON.stringify(st.members), st.status);
        console.log('     status: ' + st.status.slice(0, 200));
        if (shots) await page.screenshot({ path: path.join(shots, 'detailcraft-' + name + '.png') });
      }
    } else {
      for (const name of ['beam_i.nc1', 'fastcam_small.nc1', 'arcs_notches.nc1']) {
        const out = await page.evaluate(async ([b64, name]) => {
          const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
          const imp = window.ccAddons.importerFor(name);
          try { const d = await imp.read(new File([u], name)); const k = {}; for (const e of d.entities) k[e.type] = (k[e.type] || 0) + 1; return { entities: d.entities.length, kinds: k, layers: d.layers.map((l) => l.name) }; } catch (e) { return { error: String(e && e.stack || e) }; }
        }, [b64(name), name]);
        ok(!out.error && out.entities > 0, slug + ': ' + name + ' reads as a drawing: ' + JSON.stringify(out));
      }
    }
    ok(errors.length === 0, slug + ': no page errors', errors.join(' | ').slice(0, 600));
    await page.evaluate(async () => { try { await window.ccAddons.uninstall('steel-files'); } catch (e) { /* the context goes */ } });
    await ctx.close();
  }
} catch (e) { ok(false, 'stopped: ' + (e.stack || e.message || e)); } finally { await lab.close(); }
console.log(fails ? fails + ' failed' : 'all passed');
process.exit(fails ? 1 : 0);
