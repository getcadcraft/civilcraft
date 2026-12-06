// SPDX-License-Identifier: Apache-2.0
/**
 * browser-steel-real.mjs: the Steel shop files add-on in the real /lab pages, on real shop files (never in the repo: customer files).
 *   node tools/shell-test/browser-steel-real.mjs <dir-with-nc1-and-stp-folders> [stp-reference.tsv]
 * <dir>/nc1/*.nc1 (DSTV and FastCAM save files), <dir>/stp/*.stp; the optional tsv is `<file name>\t<OpenCascade volume>` per STEP file.
 * Per .nc1: the engine reads it (format named), writes it back byte for byte, writes it canonically and reads that again with the same model; DetailCraft opens it
 * through its own Open input (status, one part) and CadCraft's importer draws it. Per .stp: PartCraft opens it through Open and the volume is compared with the reference.
 * One page per app, like browser-steel-files.mjs (run under flock /var/lock/cmp-browser.lock).
 */
import fs from 'node:fs';
import path from 'node:path';
import { openLab, REPO } from './lab-page.mjs';
import { loadNc1 } from '../../addons/steel-files/nc1.js';

const root = process.argv[2];
const refs = new Map();
if (process.argv[3]) for (const l of fs.readFileSync(process.argv[3], 'utf8').split('\n')) { const [n, v] = l.split('\t'); if (n && v) refs.set(n, Number(v)); }
const list = (d, re) => (fs.existsSync(d) ? fs.readdirSync(d).filter((f) => re.test(f)).sort() : []);
const NC = list(path.join(root, 'nc1'), /\.nc1$/i), SP = list(path.join(root, 'stp'), /\.(stp|step)$/i);
const DIR = path.join(REPO, 'addons/steel-files');
const manifest = JSON.parse(fs.readFileSync(path.join(DIR, 'addon.json'), 'utf8'));
const walk = (d, pre = '') => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name), pre + e.name + '/') : [pre + e.name]));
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

const engine = await loadNc1(fs.readFileSync(path.join(DIR, 'engine/ccnc1.wasm')));
const truth = {};
for (const n of NC) {
  const bytes = new Uint8Array(fs.readFileSync(path.join(root, 'nc1', n)));
  const r = engine.read(bytes);
  const same = Buffer.from(engine.faithful(bytes)).equals(Buffer.from(bytes));
  const again = engine.read(new Uint8Array(engine.canonical(bytes)));
  truth[n] = { format: r.format, unaccounted: r.unaccounted };
  ok(r.unaccounted === 0, 'engine: ' + n + ' read (' + r.format + '), lines left unread ' + r.unaccounted);
  ok(same, 'engine: ' + n + ' written back byte for byte');
  ok(JSON.stringify(again.model) === JSON.stringify(r.model), 'engine: ' + n + ' canonical write reads as the same model');
}

const lab = await openLab(process.env.SF_LABEL || 'steelreal');
try {
  for (const slug of ['detailcraft', 'cadcraft', 'partcraft']) {
    if (slug === 'partcraft' && !SP.length) continue;
    const { ctx, page, errors } = await lab.page(slug, { viewport: { width: 1600, height: 1000 }, storage: { 'cc-addons-dev': '1' } });
    const r = await install(page, slug);
    ok(r && r.ok, slug + ': the package installs', JSON.stringify(r));
    await page.reload({ waitUntil: 'networkidle' });
    ok(await active(page), slug + ': the add-on is active after a reload');
    if (slug === 'detailcraft') {
      for (const n of NC) {
        page.waitForSelector('dialog[open] button[data-key="discard"]', { timeout: 8000 }).then((b) => b.click()).catch(() => {});
        await page.setInputFiles('[data-file]', path.join(root, 'nc1', n));
        await page.waitForTimeout(2500);
        const st = await page.evaluate(() => ({ status: document.querySelector('[data-status]')?.textContent || '', members: window.ccAddonModel ? window.ccAddonModel.read((m) => m.state.members.map((x) => x.profile + ' holes ' + x.holes.length)) : null }));
        ok(st.members && st.members.length === 1 && /^Opened /.test(st.status), 'detailcraft: ' + n + ' (' + truth[n].format + ') opens one part: ' + JSON.stringify(st.members), st.status);
      }
    } else if (slug === 'cadcraft') {
      for (const n of NC) {
        const out = await page.evaluate(async ([b64, name]) => {
          const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
          try { const d = await window.ccAddons.importerFor(name).read(new File([u], name)); return { entities: d.entities.length }; } catch (e) { return { error: String(e && e.message || e) }; }
        }, [fs.readFileSync(path.join(root, 'nc1', n)).toString('base64'), n]);
        ok(!out.error && out.entities > 0, 'cadcraft: ' + n + ' reads as a drawing: ' + JSON.stringify(out));
      }
    } else {
      const answer = async (key) => { try { const b = await page.waitForSelector('dialog[open] button[data-key="' + key + '"]', { timeout: 30000 }); await b.click(); return true; } catch { return false; } };
      const settle = async () => {
        for (let k = 0; k < 40; k++) {
          const d = await page.$('dialog[open] button[data-key="discard"]');
          if (d) { await d.click(); await page.waitForTimeout(300); continue; }
          if (!(await page.$('dialog[open]'))) { await page.waitForTimeout(400); if (!(await page.$('dialog[open]'))) return; }
          await page.waitForTimeout(250);
        }
      };
      for (const n of SP) {
        await page.evaluate(() => window.partcraft.built());
        await page.setInputFiles('[data-file]', path.join(root, 'stp', n));
        const opened = await answer('new'); await settle();
        const st = await page.evaluate(async () => { await window.partcraft.built(); return { features: window.partcraft.part.features.length, volume: window.partcraft.regen.volume || (window.partcraft.regen.mesh && window.partcraft.regen.mesh.volume) || 0, status: document.querySelector('[data-status]')?.textContent || '' }; });
        const ref = refs.get(n);
        const m = /([\d.]+) mm³/.exec(st.status);
        const vol = st.volume || (m ? Number(m[1]) : 0);
        ok(opened && st.features === 1, 'partcraft: ' + n + ' opens as one import feature', st.status.slice(0, 160));
        if (ref) ok(Math.abs(vol - ref) / ref < 1e-3, 'partcraft: ' + n + ' volume ' + vol.toFixed(1) + ' vs OpenCascade ' + ref.toFixed(1), 'diff ' + (((vol - ref) / ref) * 100).toFixed(4) + '%');
      }
    }
    ok(errors.length === 0, slug + ': no page errors', errors.join(' | ').slice(0, 600));
    await page.evaluate(async () => { try { await window.ccAddons.uninstall('steel-files'); } catch (e) { /* the context goes */ } });
    await ctx.close();
  }
} catch (e) { ok(false, 'stopped: ' + (e.stack || e.message || e)); } finally { await lab.close(); }
console.log(fails ? fails + ' failed' : 'all passed');
process.exit(fails ? 1 : 0);
