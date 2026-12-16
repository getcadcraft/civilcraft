// SPDX-License-Identifier: Apache-2.0
/**
 * browser-revit-reader.mjs: the Revit file reader add-on (addons/revit-reader/, never in an app build) in the real /lab pages.
 *   node tools/shell-test/browser-revit-reader.mjs <file.rvt> [shots-dir] [--account]
 *   --account: nothing is installed by the test and developer mode is off; the signed Library package must arrive through the test account's own add-on list
 *              (add it first: AccountAddons::add for cctest+cadcraft-<label>@projectz.xyz; label = env RVT_LABEL, default revitreader: the site allows an account only so many app sign-ins an hour).
 * Installs the add-on's own files as a package in the page, opens the given Revit file in BimCraft (as IFC) and CadCraft (as a drawing).
 * The Revit file is the caller's: none is kept in this repository.
 */
import fs from 'node:fs';
import path from 'node:path';
import { openLab, REPO } from './lab-page.mjs';

const ACCOUNT = process.argv.includes('--account');
const [rvt, shots] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
if (!rvt) { console.error('give a Revit file'); process.exit(2); }
const DIR = path.join(REPO, 'addons/revit-reader');
const walk = (d, pre = '') => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name), pre + e.name + '/') : [pre + e.name]));
const manifest = JSON.parse(fs.readFileSync(path.join(DIR, 'addon.json'), 'utf8'));
const files = Object.fromEntries(walk(DIR).map((p) => [p, fs.readFileSync(path.join(DIR, p)).toString('base64')]));
let fails = 0; const ok = (c, m, extra) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c || !extra ? '' : '  ' + extra)); if (!c) fails++; };

const install = (page, slug) => page.evaluate(async ([manifest, b64, app]) => {
  const files = {};
  for (const [p, v] of Object.entries(b64)) { const bin = atob(v); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); files[p] = /\.(js|json|md|txt)$/.test(p) || p === 'LICENSE' ? new TextDecoder().decode(u) : new Blob([u]); }
  const build = JSON.parse(document.getElementById('cc-addons-account').textContent).build;
  const mod = await import(new URL('addons.js', new URL(build, location.href)).href);
  const loader = new mod.AddonLoader({ app, apiVersion: '1.5', appName: app, packages: mod.packageStore(), fetchJson: async () => null });
  return loader.installPackage({ manifest, files, signature: null, source: 'test:revit-reader' });
}, [manifest, files, slug]);
const active = (page) => page.waitForFunction(() => { try { return (window.ccAddons.list() || []).some((a) => a.id === 'revit-reader' && a.state === 'active'); } catch (e) { return false; } }, null, { timeout: 70000 }).then(() => true, () => false);

const lab = await openLab(process.env.RVT_LABEL || 'revitreader');
try {
  for (const slug of ['bimcraft', 'cadcraft']) {
    const { ctx, page, errors } = await lab.page(slug, { viewport: { width: 1600, height: 1000 }, storage: ACCOUNT ? {} : { 'cc-addons-dev': '1' } });   // the package is not signed here (signing is the Library's step)
    const logs = []; page.on('console', (m) => { if (m.type() === 'error') logs.push(m.text().slice(0, 300)); });
    if (ACCOUNT) {   // the page fetches and starts an added add-on by itself once the account's list is known (app-addons-account-mount.js fetchListed): no button, no second open
      const self = await active(page);
      ok(self, slug + ': the add-on on the account list starts by itself, no reload');
    }
    if (!ACCOUNT) { const r = await install(page, slug); ok(r && r.ok, slug + ': the package installs', JSON.stringify(r)); await page.reload({ waitUntil: 'networkidle' }); }
    const on = await active(page);
    await page.waitForTimeout(500);
    const listed = await page.evaluate(() => { try { return (window.ccAddons.list() || []).filter((a) => a.id === 'revit-reader').map((a) => ({ state: a.state, version: a.version, reason: a.reason, source: a.source })); } catch (e) { return String(e); } });
    ok(on, slug + ': the add-on is active' + (ACCOUNT ? ' from the account list' : ' after a reload') + ' ' + JSON.stringify(listed), JSON.stringify(listed));
    const has = await page.evaluate(() => (window.ccAddons.importers() || []).map((i) => i.id + ':' + i.extensions.join('')));
    ok(has.some((x) => x.includes('.rvt')), slug + ': the importer is registered: ' + has.join(' '));
    if (slug === 'bimcraft') {   // the real way in: the Open control's own file input (a large file never crosses the test bridge)
      const t0 = Date.now();
      // owner 2026-12-13: a read that takes seconds shows the busy card (app-busy.js); remember whether one appeared and its heading
      await page.evaluate(() => { window.__rvtBusy = null; new MutationObserver(() => { const c = document.querySelector('[data-shell-busy]'); if (c && !window.__rvtBusy) window.__rvtBusy = { at: performance.now(), text: c.textContent.slice(0, 120) }; }).observe(document.body, { childList: true, subtree: true }); window.__rvtT0 = performance.now(); window.__rvtGap = 0; let last = performance.now(); window.__rvtTick = setInterval(() => { const n = performance.now(); window.__rvtGap = Math.max(window.__rvtGap, n - last); last = n; }, 100); });
      if (process.env.RVT_BIG3D) await page.evaluate(() => localStorage.setItem('cc-revit-big3d', '1'));      // the person's own switch: load a very large file in full 3D
      await page.setInputFiles('#bc-file', rvt);
      // the page under test holds an unsaved new building: BimCraft asks before replacing it, and the test answers "do not save"
      page.waitForSelector('dialog[open] button[value="discard"]', { timeout: 60000 }).then((b) => b.click()).catch(() => {});
      if (shots) { await page.waitForTimeout(3000); await page.locator('[data-shell-busy]').first().screenshot({ path: path.join(shots, 'bimcraft-busy.png'), timeout: 2000 }).catch(() => {}); /* a small file is open before the card can be pictured: do not wait 30 s for it */ }
      const opened = await page.waitForFunction((n) => document.title.includes(n) && !/Layout check/.test(document.title), path.basename(rvt), { timeout: 180000 }).then(() => true, () => false);
      const ms = Date.now() - t0;
      await page.waitForTimeout(4000);
      const st = await page.evaluate(() => ({ title: document.title, status: document.querySelector('[data-status]')?.textContent || '', card: !!document.querySelector('[data-rvt]:not([hidden]) [data-rvt-preview-old]') }));
      ok(opened && !st.card, 'bimcraft: the file opens as a model in ' + ms + ' ms: ' + JSON.stringify(st));
      // The side panel says what was read. Two cases have their own words and are asked for by name (env RVT_EXPECT): `big` = a very large model opened as its
      // plan and the panel offers the switch for full 3D (before 0.3.0 the reason never reached the panel and the switch was not shown); `family-empty` = a
      // family file with nothing placed in it says so and names the families loaded into it.
      const panel = await page.evaluate(() => { const b = document.querySelector('[data-revit-big3d]'); const sec = (b && b.closest('section, div')) || (document.querySelector('[data-revit-account]') || {}).parentElement || null;
        const texts = [...document.querySelectorAll('p')].map((x) => x.textContent).filter((t) => /Revit|family file|very large model/.test(t)); return { big: !!b, rows: (document.querySelector('[data-revit-account]') || { rows: [] }).rows.length, texts: texts.slice(0, 3) }; });
      console.log('side panel:', JSON.stringify(panel).slice(0, 700));
      if (process.env.RVT_EXPECT === 'big') ok(panel.big && panel.texts.some((t) => /very large model/.test(t)), 'bimcraft: a very large model opened as its plan and the panel offers the switch for full 3D');
      else if (process.env.RVT_EXPECT === 'family-empty') ok(panel.texts.some((t) => /family file/.test(t) && /no solid of its own/.test(t)), 'bimcraft: the panel says the family file has no solid of its own: ' + (panel.texts[0] || '').slice(0, 200));
      else ok(panel.rows > 1 && !panel.big, 'bimcraft: the side panel lists what was read (' + panel.rows + ' rows)');
      // owner 2026-12-14: the document keeps the Revit file's own name; only Save as IFC makes it .ifc
      ok(st.title.includes(path.basename(rvt)) && !/\.ifc\b/.test(st.title), 'bimcraft: the document is named after the .rvt, not .ifc: ' + st.title);
      const seen = await page.evaluate(() => window.__rvtBusy && { after: Math.round(window.__rvtBusy.at - window.__rvtT0), text: window.__rvtBusy.text });
      ok(ms < 2000 || (seen && seen.after < 2000), 'bimcraft: the busy card showed while the file was read: ' + JSON.stringify(seen));
      // owner 2026-12-14: the card "doesn't progress" while the engine reads; the engine runs in a worker, so the page never stops for long
      const gap = await page.evaluate(() => { clearInterval(window.__rvtTick); return Math.round(window.__rvtGap); });
      ok(gap < 1500, 'bimcraft: the page kept moving while the file was read (longest pause ' + gap + ' ms)');
      // FX.1223: the storey stands where the walls do, so the plan's cut goes through them (a deep pit once put the floor 36 ft down and the plan was one dark box)
      await page.evaluate(() => document.querySelector('[data-model-layout="split"]')?.click());
      await page.waitForTimeout(6000);
      const floor = await page.evaluate(() => { for (const e of document.querySelectorAll('body *')) if (e.childElementCount === 0 && /\(floor at /.test(e.textContent)) return e.textContent.trim(); return null; });
      ok(!!floor, 'bimcraft: the plan names its floor: ' + floor);
      // owner 2026-12-14: Save as IFC is how it becomes an .ifc: allowed with no changes, offered as "<name>.ifc", and the document takes that name
      const dl = page.waitForEvent('download', { timeout: 60000 }).catch(() => null);
      const canSave = await page.evaluate(() => { const b = document.querySelector('[data-save]'); if (!b || b.disabled) return false; b.click(); return true; });
      const got = await dl;
      await page.waitForFunction((n) => document.title.includes(n), path.basename(rvt).replace(/\.(rvt|rfa|rte)$/i, '.ifc'), { timeout: 8000 }).catch(() => {});
      const after = await page.evaluate(() => document.title);
      const want = path.basename(rvt).replace(/\.(rvt|rfa|rte)$/i, '.ifc');
      ok(canSave && got && got.suggestedFilename() === want && after.includes(want), 'bimcraft: Save as IFC offers ' + (got && got.suggestedFilename()) + ' and the document is then ' + after.split(' — ')[0]);
      if (shots) await page.screenshot({ path: path.join(shots, 'bimcraft.png') });
    } else {
      // the file goes in through a file input of the page, as a person's would (2026-12-14: a 127 MB file sent through the test bridge as text closed the browser)
      await page.evaluate(() => { const i = document.createElement('input'); i.type = 'file'; i.id = 'rvt-test-file'; i.hidden = true; document.body.append(i); });
      await page.setInputFiles('#rvt-test-file', rvt);
      const out = await page.evaluate(async (name) => {
        const f = document.getElementById('rvt-test-file').files[0];
        const imp = window.ccAddons.importerFor(name);
        try { const d = await imp.read(f); const k = {}; for (const e of d.entities) k[e.type] = (k[e.type] || 0) + 1; return { entities: d.entities.length, kinds: k, layers: d.layers.map((l) => l.name) }; } catch (e) { return { error: String(e && e.stack || e) }; }
      }, path.basename(rvt));
      ok(!out.error && out.entities > 0, 'cadcraft: the importer reads the plan: ' + JSON.stringify(out));
    }
    ok(errors.length === 0, slug + ': no page errors', errors.join(' | ').slice(0, 600));
    if (logs.length) console.log('     console errors: ' + logs.slice(0, 5).join(' | '));
    if (!ACCOUNT) await page.evaluate(async () => { try { await window.ccAddons.uninstall('revit-reader'); } catch (e) { /* the context goes */ } });
    await ctx.close();
  }
} catch (e) { ok(false, 'stopped: ' + (e.stack || e.message || e)); } finally { await lab.close(); }
console.log(fails ? fails + ' failed' : 'all passed');
process.exit(fails ? 1 : 0);
