// SPDX-License-Identifier: Apache-2.0
// gpu-with: tools/cadcraft-test/fixtures/mw958
/**
 * browser-textrecover-pdf.mjs — MW.958: three PDF pages whose lettering was turned into outlines (make-textrecover-pdfs.py),
 * imported with PDFIMPORT in the CadCraft lab build and read back with TXTRECOVER in a real browser. Counts the words that
 * come back at the right place, height and angle, checks that a font CadCraft does not carry is read by text recognition and
 * marked, and logs every request made while reading.
 *
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw958 --lab --timeout 600 -- tools/cadcraft-test/browser-textrecover-pdf.mjs
 */
import fs from 'node:fs';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra !== '' ? ' — ' + extra : '')); } };
fs.mkdirSync('tmp/mw958', { recursive: true });
const DIR = new URL('./fixtures/mw958/', import.meta.url);
const truth = JSON.parse(fs.readFileSync(new URL('truth.json', DIR), 'utf8'));

const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); } catch { /* none */ } });
const page = await ctx.newPage();
const problems = [], requests = [];
let logging = false;
ctx.on('request', (r) => { if (logging && !/^(blob|data):/.test(r.url())) requests.push({ url: r.url(), method: r.method(), body: (r.postData() || '').length, text: r.postData() || '' }); });
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
page.on('dialog', (d) => d.accept());
const wait = (n = 250) => page.waitForTimeout(n);
const cc = (fn, arg) => page.evaluate(fn, arg);
const typeCmd = async (s) => { await page.click('[data-cmd-input]'); if (s) await page.keyboard.type(s); await page.keyboard.press('Enter'); await wait(); };
const history = () => cc(() => document.querySelector('[data-history]').textContent);
const idle = async () => { for (let i = 0; i < 60 && await cc(() => window.cadcraft.engine.running); i++) { if (i % 8 === 7) await page.keyboard.press('Escape'); await wait(); } };
const fresh = () => cc(() => { const d = window.cadcraft.doc; window.cadcraft.host.setSelection(new Set()); if (d.all().length) d.change('clear', () => { for (const e of [...d.all()]) d.remove(e.id); }); d.undoStack.length = 0; d.redoStack.length = 0; });

/** Is the word of truth line `t` there, in a TEXT on its baseline with its height and angle? */
function found(t, word, index, texts) {
  const a = t.deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  return texts.some((e) => {
    if (!e.s.split(/\s+/).includes(word)) return false;
    const dx = e.x - t.x, dy = e.y - t.y, along = dx * c + dy * s, across = -dx * s + dy * c;
    if (Math.abs(across) > 0.3 * t.h || along < -0.5 * t.h || along > t.h * t.s.length * 1.2) return false;
    if (index === 0 && Math.abs(along) > 0.4 * t.h) return false;
    return Math.abs(e.h - t.h) <= 0.12 * t.h && Math.abs(Math.cos(e.rot - a) - 1) < 2e-4;
  });
}

let total = 0, right = 0;
const marked = [];
try {
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft?.doc && !!window.cadcraft?.view, null, { timeout: 90000 });
  await cc(() => { try { localStorage.removeItem('cadcraft.txtrecover.letters'); } catch { /* none */ } document.querySelectorAll('.cc-hint, .nh-offer').forEach((n) => n.remove()); });
  await wait(1000);
  console.log(await machine(page));
  for (const name of ['rooms', 'angles', 'mixed']) {
    console.log('== ' + name + '.pdf');
    await idle(); await fresh();
    const b64 = fs.readFileSync(new URL(name + '.pdf', DIR)).toString('base64');
    await cc(([n, d]) => { const b = Uint8Array.from(atob(d), (c) => c.charCodeAt(0)); window.cadcraft.host.pickPdfs = async () => [{ name: n, bytes: b }]; }, [name + '.pdf', b64]);
    await typeCmd('PDFIMPORT'); await wait(2500); await typeCmd('0,0'); await typeCmd('1'); await wait(3000);
    await idle();
    const n = await cc(() => window.cadcraft.doc.all().length);
    ok(n > 20, 'imported as shapes: ' + n + ' objects, no text', await cc(() => window.cadcraft.doc.all().filter((e) => e.type === 'text').length));
    ok(/small outlines look like lettering/.test((await history()).split('Imported ' + name).pop() || ''), 'the import summary offers TXTRECOVER');
    await typeCmd('ZOOM'); await typeCmd('E');
    await page.screenshot({ path: 'tmp/mw958/' + name + '-1-imported.png' });
    logging = true;
    await cc(() => window.cadcraft.host.setSelection(new Set(window.cadcraft.doc.all().map((e) => e.id))));
    const t0 = Date.now();
    await typeCmd('TXTRECOVER');
    await page.waitForSelector('[data-text-recover]', { timeout: 180000 });
    console.log('  read in ' + (Date.now() - t0) + ' ms');
    logging = false;
    const rows = await page.$$eval('[data-tr-item]', (l) => l.map((r) => ({ s: r.querySelector('[data-tr-text]').value, ocr: r.querySelector('[data-tr-ocr]')?.textContent || '' })));
    console.log('  list: ' + rows.map((r) => r.s + (r.ocr ? ' [' + r.ocr + ']' : '')).join(' | '));
    marked.push(...rows.filter((r) => r.ocr));
    await page.screenshot({ path: 'tmp/mw958/' + name + '-2-review.png' });
    await page.click('[data-tr-ok]'); await wait(600);
    const rest = await cc(() => window.cadcraft.doc.all().filter((e) => e.type !== 'text').map((e) => e.type));
    ok(rest.length >= 2, 'the frame and the long line stay: ' + rest.join(','));
    const texts = await cc(() => window.cadcraft.doc.all().filter((e) => e.type === 'text').map((e) => ({ s: e.s, x: e.x, y: e.y, h: e.h, rot: e.rot })));
    await page.screenshot({ path: 'tmp/mw958/' + name + '-3-text.png' });
    let t = 0, r = 0;
    const missed = [];
    for (const line of truth[name]) line.s.split(' ').forEach((w, i) => { t++; if (found(line, w, i, texts)) r++; else missed.push(w + ' (' + line.font + ')'); });
    total += t; right += r;
    console.log('  words right (place, height, angle): ' + r + ' of ' + t + (missed.length ? '; missed: ' + missed.join(', ') : ''));
    if (missed.length) console.log('  texts: ' + JSON.stringify(texts.map((e) => [e.s, +e.x.toFixed(1), +e.y.toFixed(1), +e.h.toFixed(1), +(e.rot * 180 / Math.PI).toFixed(1)])));
  }
  console.log('== totals');
  ok(right >= 0.9 * total, 'at least 90 percent of the words: ' + right + ' of ' + total);
  const other = truth.mixed.filter((l) => !l.bundled).map((l) => l.s);
  const hit = other.filter((s) => marked.some((m) => m.s === s));
  ok(hit.length > 0, 'a font CadCraft does not carry is read by text recognition and marked: ' + hit.join(', '), JSON.stringify(marked));
  const paths = [...new Set(requests.map((q) => q.method + ' ' + new URL(q.url).host + new URL(q.url).pathname))];
  console.log('  requests while reading (' + requests.length + '):\n    ' + paths.join('\n    '));
  const away = requests.filter((q) => new URL(q.url).host !== new URL(BASE).host);
  // the app's own monthly anonymous hardware report (Settings can turn it off) may fall due at any time: it must hold nothing of the drawing
  const report = requests.filter((q) => new URL(q.url).pathname === '/api/v1/hardware');
  const words = Object.values(truth).flat().flatMap((l) => l.s.split(' ')).filter((w) => w.length > 3);
  ok(report.every((q) => !words.some((w) => q.text.includes(w)) && /"facts"/.test(q.text)), 'the hardware report, if one fell due (' + report.length + '), holds nothing from the drawing');
  const sent = requests.filter((q) => (q.method !== 'GET' || q.body) && !report.includes(q));
  ok(!away.length, 'no request to any other host', JSON.stringify(away).slice(0, 400));
  ok(!sent.length, 'nothing else is sent: only GET requests without a body', JSON.stringify(sent).slice(0, 400));
  // a second reading once the engine is here makes no request at all
  await idle(); await fresh();
  const b64 = fs.readFileSync(new URL('mixed.pdf', DIR)).toString('base64');
  await cc((d) => { const b = Uint8Array.from(atob(d), (c) => c.charCodeAt(0)); window.cadcraft.host.pickPdfs = async () => [{ name: 'again.pdf', bytes: b }]; }, b64);
  await typeCmd('PDFIMPORT'); await wait(2500); await typeCmd('0,0'); await typeCmd('1'); await wait(3000); await idle();
  requests.length = 0; logging = true;
  await cc(() => window.cadcraft.host.setSelection(new Set(window.cadcraft.doc.all().map((e) => e.id))));
  await typeCmd('TXTRECOVER');
  await page.waitForSelector('[data-text-recover]', { timeout: 180000 });
  logging = false;
  console.log('  second reading, requests: ' + requests.length + ' ' + [...new Set(requests.map((q) => new URL(q.url).pathname))].join(' '));
  ok(requests.every((q) => q.method === 'GET' && new URL(q.url).host === new URL(BASE).host && /\/assets\/vendor\/(tesseract|tessdata)\//.test(q.url)), 'the second reading asks for nothing but (at most) the engine files');
  await page.click('[data-tr-cancel]');
  ok(!problems.length, 'no console or page errors', problems.slice(0, 3).join(' | '));
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e.message).slice(0, 900));
  console.log('  page problems: ' + problems.slice(0, 5).join(' | '));
  console.log('  history: ' + (await history()).slice(-900));
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
