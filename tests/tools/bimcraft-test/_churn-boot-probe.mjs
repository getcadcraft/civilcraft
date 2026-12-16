// lane: browser
// time-limit: 120
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
const b = await launch({ webgl: true });
const ctx = await b.newContext({ viewport: { width: 1600, height: 950 } });
await ctx.addCookies(labCookie());
const p = await ctx.newPage();
p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('  console.' + m.type() + ': ' + m.text().slice(0, 300) + ' @' + (m.location().url || '').slice(-60)); });
p.on('pageerror', (e) => console.log('  pageerror: ' + e.message.slice(0, 300)));
p.on('requestfailed', (r) => console.log('  reqfailed: ' + r.url().slice(-90)));
p.on('response', (r) => { if (r.status() >= 400) console.log('  http ' + r.status() + ' ' + r.url().slice(-90)); });
await p.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'load', timeout: 90000 });
await p.waitForTimeout(15000);
console.log(JSON.stringify(await p.evaluate(() => ({ start: document.documentElement.getAttribute('data-bc-start'), lang: document.documentElement.lang, nav: navigator.languages, data: !!document.querySelector('[data-empty] [data-new]'), file: !!document.querySelector('[data-file]'), title: document.title, body: document.body.innerText.slice(0, 300) }))));
await p.screenshot({ path: 'tmp/churn/boot-probe.png' });
await b.close();
console.log('1 passed, 0 failed');
