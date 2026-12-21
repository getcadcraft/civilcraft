#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * MW.1198: /lab/prerender by real clicks: pick a sample (the server renders it, the page says how long), the small picture first and the vector view after,
 * wheel and pinch zoom, Fit, the layer list, the layout tabs, Measure (two clicks on snap points, the distance in drawing units), the same sample again
 * ("kept from", the files come from the browser's cache), Open in CadCraft, the two byte figures, a 390 px window, and the SVG cleaning in the real DOMParser.
 * Before a run clear the kept views on the server (rm -rf storage/prerender) so the first pick renders.
 * Run: flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1198 --lab --timeout 600 -- tools/cadcraft-test/browser-prerender.mjs
 */
import path from 'node:path';
import { start, ok, finish, REPO } from './msg1206-harness.mjs';
// gpu-with: fixtures/cad fixtures/dwg
const H = await start('mw1198', 'prerender');
const URL = 'https://getcadcraft.com/lab/prerender';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  const T = await H.open({ lunits: 0 });   // the lab app page first: it carries the signed-in session for the new page
  const page = await T.ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {   // the order the viewer's states come in
    window.__states = [];
    const watch = () => { const b = document.querySelector('#pr-box'); if (!b) return setTimeout(watch, 5); new MutationObserver(() => { const s = b.dataset.state; if (s && window.__states[window.__states.length - 1] !== s) window.__states.push(s); }).observe(b, { attributes: true, attributeFilter: ['data-state'] }); const s = b.dataset.state; if (s) window.__states.push(s); };
    watch();
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  try { const cdp = await T.ctx.newCDPSession(page); await cdp.send('Network.enable'); await cdp.send('Network.setCacheDisabled', { cacheDisabled: false }); } catch (e) { console.log('   (could not ask the browser to keep its cache on: ' + e.message + ')'); }

  console.log('== 1: the list, then a pick');
  await page.goto(URL, { waitUntil: 'load' });
  const labels = await page.locator('[data-pr-sample]').allTextContents();
  ok(labels.length >= 3 && labels.some((l) => /Kitchen count/.test(l)), 'a list of sample drawings', labels.join(' | '));
  ok(await page.locator('#pr-box').count() === 0, 'nothing is shown before a pick');
  const t0 = Date.now();
  await Promise.all([page.waitForURL(/\?d=kitchen-count/), page.locator('[data-pr-sample]', { hasText: 'Kitchen count' }).click()]);
  await page.waitForSelector('#pr-box[data-state="vector"]', { timeout: 60000 });
  console.log('   pick to vector view: ' + (Date.now() - t0) + ' ms');
  const status = await page.locator('[data-pr-status]').textContent();
  ok(/Rendered by the server in [\d.]+ s\.|Kept from/.test(status), 'the page says how long the server took (or that it kept the view)', status);
  const states = await page.evaluate(() => window.__states);
  ok(states.includes('vector') && (!states.includes('png') || states.indexOf('png') < states.indexOf('vector')), 'the small picture comes before the vector view', states.join('>'));
  ok(await page.locator('#pr-box #cc-svg').count() === 1 && await page.locator('#pr-box .vp-pic').count() === 0, 'the vector view replaced the small picture');
  await page.screenshot({ path: path.join(H.SHOTS, '1-vector.png') });

  console.log('== 2: tabs, Fit, zoom, layers');
  const tabs = await page.locator('.vp-tab').allTextContents();
  ok(tabs.length === 2 && tabs[0] === 'Model' && tabs[1] === 'K-101', 'the layout names as tabs', tabs.join(','));
  const vb = () => page.evaluate(() => { const v = document.querySelector('#cc-svg').getAttribute('viewBox').split(/\s+/).map(Number); return { x: v[0], y: v[1], w: v[2], h: v[3] }; });
  const stageBox = () => page.locator('#cc-stage').boundingBox();
  const fit = await vb();
  const sb = await stageBox();
  await page.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2);
  await page.mouse.wheel(0, -300);
  await wait(200);
  const zoomed = await vb();
  ok(zoomed.w < fit.w * 0.9, 'wheel zoom: the view gets narrower', JSON.stringify([fit.w, zoomed.w]));
  await page.locator('#cc-bar button', { hasText: 'Zoom out' }).click(); await wait(100);
  await page.locator('#cc-bar button', { hasText: 'Fit' }).click(); await wait(100);
  const fit2 = await vb();
  ok(Math.abs(fit2.w - fit.w) < fit.w * 0.02 && Math.abs(fit2.x - fit.x) < fit.w * 0.02, 'Fit returns to the whole sheet', JSON.stringify([fit, fit2]));
  // drag pans
  await page.mouse.wheel(0, -300); await wait(150);
  const before = await vb();
  await page.mouse.move(sb.x + 200, sb.y + 200); await page.mouse.down(); await page.mouse.move(sb.x + 300, sb.y + 260, { steps: 6 }); await page.mouse.up(); await wait(100);
  const after = await vb();
  ok(Math.abs(after.x - before.x) > 0.5 && Math.abs(after.w - before.w) < 1e-6, 'a drag pans the view', JSON.stringify([before, after]));
  await page.locator('#cc-bar button', { hasText: 'Fit' }).click(); await wait(100);
  // pinch: two pointers moving apart
  const pinchBefore = await vb();
  await page.evaluate(() => {
    const st = document.querySelector('#cc-stage'), r = st.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const ev = (type, id, x, y) => st.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, isPrimary: id === 1 }));
    st.setPointerCapture = () => {};
    ev('pointerdown', 1, cx - 40, cy); ev('pointerdown', 2, cx + 40, cy);
    for (let i = 1; i <= 8; i++) { ev('pointermove', 1, cx - 40 - i * 15, cy); ev('pointermove', 2, cx + 40 + i * 15, cy); }
    ev('pointerup', 1, cx - 160, cy); ev('pointerup', 2, cx + 160, cy);
  });
  await wait(150);
  const pinched = await vb();
  ok(pinched.w < pinchBefore.w * 0.6, 'pinch zoom: two fingers apart zoom in', JSON.stringify([pinchBefore.w, pinched.w]));
  await page.locator('#cc-bar button', { hasText: 'Fit' }).click(); await wait(100);
  const layerNames = await page.locator('#cc-layers li span').allTextContents();
  ok(layerNames.length >= 3, 'a layer list', layerNames.join(','));
  const lname = layerNames[0];
  const shown = (n) => page.evaluate((nm) => { const g = [...document.querySelectorAll('#cc-svg g[data-layer]')].find((x) => x.getAttribute('data-layer') === nm); return g ? getComputedStyle(g).display : 'missing'; }, n);
  ok(await shown(lname) !== 'none', 'the first layer is on');
  await page.locator('#cc-layers li', { hasText: lname }).first().locator('input').uncheck(); await wait(100);
  ok(await shown(lname) === 'none', 'unticking a layer hides its group');
  await page.locator('#cc-layers button', { hasText: 'All' }).click(); await wait(100);
  ok(await shown(lname) !== 'none', 'All brings it back');
  // layout tab
  await page.locator('.vp-tab', { hasText: 'K-101' }).click();
  await page.waitForSelector('#pr-box[data-view="2"][data-state="vector"]', { timeout: 30000 });
  ok(await page.locator('.vp-tab[aria-selected="true"]').textContent() === 'K-101' && await page.locator('#cc-svg').count() === 1, 'the K-101 tab shows its own vector view');
  const lay = await vb();
  ok(lay.w > 800, 'the sheet is the 36 x 24 inch layout (about 914 mm wide)', JSON.stringify(lay));
  await page.screenshot({ path: path.join(H.SHOTS, '2-layout.png') });
  await page.locator('.vp-tab', { hasText: 'Model' }).click();
  await page.waitForSelector('#pr-box[data-view="1"][data-state="vector"]', { timeout: 30000 });

  console.log('== 3: Measure');
  const base = await page.locator('#pr-box').getAttribute('data-base');
  const snap = await page.evaluate(async (u) => (await fetch(u + '1.snap.json')).json(), base);
  const view = await page.evaluate(async (u) => (await fetch(u + 'view.json')).json(), base);
  const v1 = view.views[0];
  await page.locator('#cc-bar button', { hasText: 'Fit' }).click(); await wait(100);
  // two snap points far apart on the same layer, both well inside the stage
  const pts = []; for (let i = 0; i < snap.pts.length; i += 3) pts.push([snap.pts[i], snap.pts[i + 1]]);
  const toScreen = async ([x, y]) => { const v = await vb(), r = await stageBox(); return { x: r.x + (x - v.x) * r.width / v.w, y: r.y + (y - v.y) * r.height / v.h }; };
  let a = pts[0], b = pts[0];
  for (const p of pts) { if (p[0] < a[0]) a = p; if (p[0] > b[0] || (p[0] === b[0] && p[1] > b[1])) b = p; }
  const sa = await toScreen(a), sbb = await toScreen(b);
  await page.locator('#cc-bar button', { hasText: 'Measure' }).click();
  await page.mouse.move(sa.x - 6, sa.y); await page.mouse.move(sa.x, sa.y); await page.mouse.click(sa.x, sa.y); await wait(150);
  await page.mouse.move(sbb.x - 6, sbb.y); await page.mouse.move(sbb.x, sbb.y); await page.mouse.click(sbb.x, sbb.y); await wait(200);
  const read = await page.locator('#cc-read').textContent();
  const m = /Distance ([\d.]+) (\S+)\s+dx (-?[\d.]+)\s+dy (-?[\d.]+)/.exec(read || '');
  const expected = Math.hypot(b[0] - a[0], b[1] - a[1]) / v1.mmPerUnit;
  ok(!!m && Math.abs(+m[1] - expected) < Math.max(0.01, expected * 0.001), 'the distance between two snapped points, in drawing units', read + ' expected ' + expected.toFixed(4));
  ok(!!m && m[2] === view.units, 'the readout names the drawing units (' + view.units + ')', read);
  await page.screenshot({ path: path.join(H.SHOTS, '3-measure.png') });
  await page.locator('#cc-bar button', { hasText: 'Measure' }).click();

  console.log('== 4: the same drawing again: kept, from the browser cache');
  await page.evaluate(() => { window.__old = 1; });
  await page.locator('[data-pr-sample]', { hasText: 'Kitchen count' }).click();
  await page.waitForFunction(() => !window.__old && !!document.querySelector('#pr-box[data-state="vector"]'), null, { timeout: 60000 });
  const status2 = await page.locator('[data-pr-status]').textContent();
  ok(/^Kept from \d{4}-\d{2}-\d{2}T/.test(status2) && /no render ran/.test(status2), 'the page says "Kept from <time>": no render ran', status2);
  const entries = await page.evaluate((b) => performance.getEntriesByType('resource').filter((e) => e.name.includes(b)).map((e) => ({ n: e.name.split('/').pop(), t: e.transferSize, d: e.decodedBodySize })), base);
  const cacheProbe = await page.evaluate(async (urls) => {
    const out = {};
    for (const u of urls) { try { const r = await fetch(u, { cache: 'only-if-cached', mode: 'same-origin' }); out[u.split('/').pop()] = { ok: r.ok, cc: r.headers.get('cache-control'), exp: r.headers.get('expires'), pragma: r.headers.get('pragma') }; } catch (e) { out[u.split('/').pop()] = 'miss: ' + e.message; } }
    return out;
  }, [base + 'view.json', base + '1.png', base + '1.svg', base + '1.snap.json']);
  const staticProbe = await page.evaluate(async () => { const u = document.querySelector('link[href*="view-page.css"]').href; try { const r = await fetch(u, { cache: 'only-if-cached', mode: 'same-origin' }); return { css: r.ok, cc: r.headers.get('cache-control') }; } catch (e) { return 'miss: ' + e.message; } });
  console.log('   a static stylesheet, same probe: ' + JSON.stringify(staticProbe));
  console.log('   cache probe (only-if-cached): ' + JSON.stringify(cacheProbe));
  console.log('   resource entries: ' + JSON.stringify(entries));
  const sent = await page.evaluate(async (u) => { const r = await fetch(u); return { cc: r.headers.get('cache-control'), exp: r.headers.get('expires'), pragma: r.headers.get('pragma') }; }, base + '1.png');
  ok(/max-age=31536000/.test(sent.cc || '') && /immutable/.test(sent.cc || '') && !sent.pragma, 'the files are sent as unchanging (a year, immutable, no no-cache header); the fingerprint is in the address', JSON.stringify(sent));
  const browserKeeps = staticProbe && staticProbe.css === true;
  if (browserKeeps) ok(Object.values(cacheProbe).every((v) => v && v.ok === true), 'the view files come from the browser\'s cache (only-if-cached answers for each)', JSON.stringify(cacheProbe));
  else console.log('   NOTE: this test browser does not keep even a stylesheet in its cache (the same probe fails for it), so a cache hit cannot be seen here; the headers above are what a normal browser needs');
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('#pr-box[data-state="vector"]', { timeout: 60000 });
  ok(/^Kept from/.test(await page.locator('[data-pr-status]').textContent()), 'a reload is kept too');

  console.log('== 5: the byte figures');
  const lightBytes = +(await page.locator('[data-pr-light]').getAttribute('data-bytes'));
  ok(lightBytes >= 0, 'the page shows the bytes the light viewer loaded', String(lightBytes));
  await page.locator('[data-pr-measure]').click();
  await page.waitForFunction(() => document.querySelector('[data-pr-full]').dataset.bytes, null, { timeout: 90000 });
  const fullBytes = +(await page.locator('[data-pr-full]').getAttribute('data-bytes'));
  console.log('   light viewer: ' + lightBytes + ' bytes (loaded this visit; a repeat visit takes the files from the cache); full app: ' + fullBytes + ' bytes');
  ok(fullBytes > 100000, 'the full app\'s bytes for the same drawing were measured', String(fullBytes));
  // the first-visit figure for the light viewer: a fresh context
  const ctx2 = await H.browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  const ck = await T.ctx.cookies();
  await ctx2.addCookies(ck);
  const p2 = await ctx2.newPage();
  await p2.goto(URL + '?d=kitchen-count', { waitUntil: 'load' });
  await p2.waitForSelector('#pr-box[data-state="vector"]', { timeout: 60000 });
  const light1 = +(await p2.locator('[data-pr-light]').getAttribute('data-bytes'));
  console.log('   light viewer, first visit in a clean browser: ' + light1 + ' bytes; full app: ' + fullBytes + ' bytes');
  ok(light1 > 0 && light1 < fullBytes, 'the light viewer loads fewer bytes than the full app for the same drawing', light1 + ' vs ' + fullBytes);
  await ctx2.close();

  console.log('== 6: Open in CadCraft');
  const link = page.locator('[data-pr-open]');
  ok(await link.getAttribute('href') === '/lab/cadcraft', 'the link goes to /lab/cadcraft');
  await page.waitForFunction(() => document.querySelector('[data-pr-open]').dataset.ready === '1', null, { timeout: 20000 });
  const [app] = await Promise.all([T.ctx.waitForEvent('page', { timeout: 30000 }), link.click()]);
  let n = 0, nm = '';
  try {
    await app.waitForFunction(() => !!window.cadcraft && window.cadcraft.doc && window.cadcraft.doc.all().length > 20, null, { timeout: 60000 });
    n = await app.evaluate(() => window.cadcraft.doc.all().length);
    nm = await app.evaluate(() => window.cadcraft.doc.meta.name || '');
  } catch (e) { console.log('   editor state: ' + await app.evaluate(() => JSON.stringify({ url: location.href, has: !!window.cadcraft, n: window.cadcraft?.doc?.all?.().length })).catch(() => '?')); }
  ok(n > 20 && /\/lab\/cadcraft/.test(app.url()), 'the editor opened that drawing (' + n + ' objects, "' + nm + '")', app.url());
  await app.close();

  console.log('== 7: the SVG cleaning in the real parser');
  const bad = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" onload="window.__pwn=1"><script>window.__pwn=2</script><g onclick="window.__pwn=3"><foreignObject><div xmlns="http://www.w3.org/1999/xhtml">x</div></foreignObject><a href="javascript:window.__pwn=4"><text>t</text></a><path d="M0 0L5 5" style="fill:url(http://evil.example/x)"/><image href="http://evil.example/p.png"/></g></svg>';
  const res = await page.evaluate(async ({ src, vp }) => {
    const { svgFromText } = await import(vp);
    const el = svgFromText(src);
    document.body.appendChild(document.importNode(el, true));
    return { html: new XMLSerializer().serializeToString(el), pwn: window.__pwn || 0 };
  }, { src: bad, vp: '/assets/apps/cadcraft/dev/view-page.js' });
  ok(!/script|foreignObject|onload|onclick|javascript:|evil\.example|<image/i.test(res.html) && res.pwn === 0 && /<path/.test(res.html), 'script, foreignObject, on* handlers, links and images are removed; the path stays', res.html);
  const notSvg = await page.evaluate(async (vp) => { const { svgFromText } = await import(vp); try { svgFromText('<html xmlns="http://www.w3.org/1999/xhtml"><body/></html>'); return 'accepted'; } catch (e) { return e.message; } }, '/assets/apps/cadcraft/dev/view-page.js');
  ok(/not an SVG/.test(notSvg), 'a file whose root is not <svg> is refused', notSvg);

  console.log('== 8: a 390 px window');
  const small = await T.ctx.newPage();
  await small.setViewportSize({ width: 390, height: 800 });
  await small.goto(URL + '?d=kitchen-count', { waitUntil: 'load' });
  await small.waitForSelector('#pr-box[data-state="vector"]', { timeout: 60000 });
  const overflow = await small.evaluate(() => document.scrollingElement.scrollWidth - window.innerWidth);
  ok(overflow <= 1, 'no sideways scrolling at 390 px', String(overflow));
  const bb = await small.locator('#cc-bar button', { hasText: 'Measure' }).boundingBox();
  const st = await small.locator('#cc-stage').boundingBox();
  ok(bb && bb.x >= 0 && bb.x + bb.width <= 391 && st && st.width > 150 && st.height > 200, 'the toolbar fits and the drawing has room', JSON.stringify([bb, st]));
  await small.screenshot({ path: path.join(H.SHOTS, '8-phone.png') });
  await small.close();

  ok(errors.length === 0, 'no script errors on the page', errors.slice(0, 3).join(' | '));
  await H.done();
} catch (e) { console.log('  FAIL test crashed: ' + (e && e.stack || e)); process.exitCode = 1; }
finish();
