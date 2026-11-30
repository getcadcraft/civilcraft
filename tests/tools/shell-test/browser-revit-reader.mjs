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
      await page.setInputFiles('#bc-file', rvt);
      // the page under test holds an unsaved new building: BimCraft asks before replacing it, and the test answers "do not save"
      page.waitForSelector('dialog[open] button[value="discard"]', { timeout: 60000 }).then((b) => b.click()).catch(() => {});
      const opened = await page.waitForFunction(() => /\.ifc\b/.test(document.title) && !/Layout check/.test(document.title), null, { timeout: 180000 }).then(() => true, () => false);
      const ms = Date.now() - t0;
      await page.waitForTimeout(4000);
      const st = await page.evaluate(() => ({ title: document.title, status: document.querySelector('[data-status]')?.textContent || '', card: !!document.querySelector('[data-rvt]:not([hidden]) [data-rvt-preview-old]') }));
      ok(opened && !st.card, 'bimcraft: the file opens as a model in ' + ms + ' ms: ' + JSON.stringify(st));
      if (shots) await page.screenshot({ path: path.join(shots, 'bimcraft.png') });
    } else {
      const bytes = fs.readFileSync(rvt).toString('base64');
      const out = await page.evaluate(async ([b64, name]) => {
        const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
        const imp = window.ccAddons.importerFor(name);
        try { const d = await imp.read(new File([u], name)); const k = {}; for (const e of d.entities) k[e.type] = (k[e.type] || 0) + 1; return { entities: d.entities.length, kinds: k, layers: d.layers.map((l) => l.name) }; } catch (e) { return { error: String(e && e.stack || e) }; }
      }, [bytes, path.basename(rvt)]);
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
