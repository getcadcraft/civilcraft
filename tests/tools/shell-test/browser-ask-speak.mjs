#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
/**
 * browser-ask-speak.mjs: MW.580, speak the question into the Ask box, in the real /lab pages. A fake SpeechRecognition is put on the page
 * (the test cannot speak); the shell's box, app-ai-dictate.js and Voice / voiceMode are real. Run on the workstation:
 *   tools/gpu-remote/run.sh --session ask-speak --lab -- tools/shell-test/browser-ask-speak.mjs [--apps partcraft,bimcraft]
 */
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const APPS = arg('--apps', 'partcraft,bimcraft').split(',').filter(Boolean);
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + d + ')' : '')); } };

// mode comes from sessionStorage 'fake-sr': local | online | none. The fake keeps what the page did in window.__sr.
const fake = () => {
  const mode = sessionStorage.getItem('fake-sr') || 'none';
  if (mode === 'none') { try { delete window.SpeechRecognition; delete window.webkitSpeechRecognition; } catch (e) { /* */ } window.SpeechRecognition = undefined; window.webkitSpeechRecognition = undefined; return; }
  window.__sr = [];
  class SR { constructor() { window.__sr.push(this); } start() { this.started = true; } stop() { this.stopped = true; if (this.onend) this.onend(); } }
  if (mode === 'local') SR.available = async () => 'available';
  window.SpeechRecognition = SR; window.webkitSpeechRecognition = SR;
};
const say = (text) => window.__sr[window.__sr.length - 1].onresult({ resultIndex: 0, results: [Object.assign([{ transcript: text }], { isFinal: true })] });

const browser = await launch();
for (const slug of APPS) {
  console.log('== ' + slug);
  const open = async (mode, ctx) => {
    const page = await ctx.newPage(); const errs = [];
    page.on('pageerror', (e) => { errs.push(e.message); console.log('  [pageerror] ' + e.message.slice(0, 200)); });
    await page.addInitScript((m) => { try { if (!sessionStorage.getItem('fake-sr-set')) { sessionStorage.setItem('fake-sr', m); sessionStorage.setItem('fake-sr-set', '1'); localStorage.setItem('cc-fit', 'never'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); } } catch (e) { /* */ } }, mode);
    await page.addInitScript(fake);
    page.on('console', (m) => { if (m.type() === 'error') console.log('  [console] ' + m.text().slice(0, 200)); }); page.on('requestfailed', (r) => console.log('  [failed] ' + r.url().slice(-80)));
    page.on('response', (r) => { if (r.status() >= 400) console.log('  [' + r.status() + '] ' + r.url().slice(-80)); });
    await page.goto(BASE + '/lab/' + slug, { waitUntil: 'networkidle' });
    page.on('console', (m) => { if (m.type() === 'error') console.log('  [console] ' + m.text().slice(0, 200)); });
    await page.waitForFunction(() => window.ccAsk && window.ccAsk.state().attached, null, { timeout: 30000 }).catch(async () => { console.log('  state: ' + JSON.stringify(await page.evaluate(() => ({ ask: typeof window.ccAsk, cfg: !!document.getElementById('cc-ai-ask'), url: location.href, errs: [] })))); throw new Error('Ask box not attached'); });
    await page.evaluate(() => window.ccAsk.open());
    await page.waitForSelector('#cct-ask textarea', { timeout: 10000 });
    return { page, errs };
  };
  const mk = async () => { const c = await browser.newContext({ viewport: { width: 1600, height: 1000 }, serviceWorkers: 'block' }); await c.addCookies(labCookie()); return c; };
  const q = (page, k) => page.locator('#cct-ask [data-k="' + k + '"]');

  // 1, 2, 4: local
  { const ctx = await mk(); const { page, errs } = await open('local', ctx); console.log('  ' + await machine(page));
    await page.waitForSelector('#cct-ask [data-k="mic"]', { timeout: 10000 }).catch(() => {});
    ok(await q(page, 'mic').count() === 1, 'the Ask box has a microphone button');
    await page.fill('#cct-ask textarea', 'make the hole'); await page.evaluate(() => { const t = document.querySelector('#cct-ask textarea'); t.setSelectionRange(t.value.length, t.value.length); });
    await q(page, 'mic').click(); await page.waitForTimeout(300);
    ok(await page.evaluate(() => window.__sr.length === 1 && window.__sr[0].started && window.__sr[0].processLocally === true), 'local: listening started at once, on this computer');
    ok(await q(page, 'mic-note').isHidden(), 'no ask-first line in local mode');
    ok((await q(page, 'mic-live').textContent()).trim() !== '' && await q(page, 'mic').getAttribute('aria-pressed') === 'true', 'the live mark shows while listening');
    await page.evaluate(say, 'ten millimetres'); await page.waitForTimeout(100);
    ok(await page.inputValue('#cct-ask textarea') === 'make the hole ten millimetres', 'the words are in the box', await page.inputValue('#cct-ask textarea'));
    ok(await page.evaluate(() => window.ccAsk.state().questions) === 0, 'nothing is sent');
    await page.fill('#cct-ask textarea', 'make the hole ten millimetres.'.replace('ten', '10'));
    await page.evaluate(say, 'long'); await page.waitForTimeout(100);
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    ok(await page.evaluate(() => window.__sr[0].stopped === true), 'Escape stops listening');
    ok((await q(page, 'mic-live').textContent()).trim() === '' && await q(page, 'mic').getAttribute('aria-pressed') === 'false', 'the live mark goes');
    await q(page, 'mic').click(); await page.waitForTimeout(200);
    await q(page, 'send').click(); await page.waitForTimeout(500);
    ok(await page.evaluate(() => window.ccAsk.state().questions) === 1, 'Send sends the question as typed text would (it waits for a connected assistant)');
    ok(await page.evaluate(() => window.__sr[window.__sr.length - 1].stopped === true), 'Send stopped listening');
    await q(page, 'mic').click(); await page.waitForTimeout(200); await page.evaluate(() => window.ccAsk.close()); await page.waitForTimeout(200);
    ok(await page.evaluate(() => window.__sr[window.__sr.length - 1].stopped === true), 'closing the box stops listening');
    ok(errs.length === 0, 'no page errors', errs.join(' | ')); await ctx.close(); }
  // 3a: none
  { const ctx = await mk(); const { page } = await open('none', ctx); await page.waitForTimeout(500);
    ok(await q(page, 'mic').count() === 0, 'no speech recognition: no button'); await ctx.close(); }
  // 3b: online, asked once
  { const ctx = await mk(); const { page } = await open('online', ctx); await page.waitForSelector('#cct-ask [data-k="mic"]');
    await q(page, 'mic').click(); await page.waitForTimeout(300);
    ok(await page.evaluate(() => window.__sr.length === 0) && await q(page, 'mic-allow').count() === 1, 'online only: the ask-first line appears and nothing listens');
    await q(page, 'mic-allow').click(); await page.waitForTimeout(300);
    ok(await page.evaluate(() => window.__sr.length === 1 && !window.__sr[0].processLocally), 'after Allow it listens (online)');
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    await q(page, 'mic').click(); await page.waitForTimeout(300);
    ok(await q(page, 'mic-allow').count() === 0 && await page.evaluate(() => window.__sr.length === 2), 'not asked again');
    await page.reload({ waitUntil: 'networkidle' }); await page.waitForFunction(() => window.ccAsk && window.ccAsk.state().attached); await page.evaluate(() => window.ccAsk.open()); await page.waitForSelector('#cct-ask [data-k="mic"]');
    await q(page, 'mic').click(); await page.waitForTimeout(300);
    ok(await q(page, 'mic-allow').count() === 0 && await page.evaluate(() => window.__sr.length === 1), 'still not asked after a reload (the answer is kept)');
    await page.evaluate(() => { window.__sr[0].onerror({ error: 'not-allowed' }); }); await page.waitForTimeout(200);
    ok(/microphone/i.test(await q(page, 'mic-note').textContent()) && await q(page, 'mic-note').getAttribute('role') === 'alert', 'not-allowed shows one line under the box');
    await ctx.close(); }
}
await browser.close();
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
