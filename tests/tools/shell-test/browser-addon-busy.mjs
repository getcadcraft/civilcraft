#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-addon-busy.mjs — FX.647: the add-on "working on it" interface in all eight lab apps.
 * In each /lab/<app>, that app's own dev/addons.js copy is imported and an add-on's shared API is built from it (sharedApi, the
 * call every app's add-on API starts from). Then:
 *   api.ui.busy: quick work (under the 300 ms delay) shows no card; slow work shows the card (title, stage, count, a bar that
 *   follows job.progress, the moving stripe for null, the turning ring) and closes when the work ends; Stop aborts job.signal
 *   and says "Stopping…"; two at once stack.
 *   api.jobs.run (jobsHost, the real module Worker = that app's dev/addon-job-worker.js): a module of the add-on (a blob: URL, as
 *   an installed add-on's linked files are) with a relative import runs off the page and returns; progress reaches the page; Stop
 *   from the busy card ends the job (code cancelled) and the worker; the page answers while a job keeps a worker busy for 1.5 s.
 *   MW.867: Hide (only when asked for), the background pill (count, newest title, progress), its list with Stop and Show, Esc,
 *   keyboard reach, the notes when a hidden job ends, is stopped or fails.
 *   The tone (MW.182), counted by wrapping AudioContext on the page: with the setting on at 5 s, a job over 5 s plays the two notes
 *   and a 2 s job none.
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 node tools/shell-test/browser-addon-busy.mjs [shots-dir]     (APPS=partcraft,modelcraft for some)
 */
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const APPS = process.env.APPS ? process.env.APPS.split(',') : ['cadcraft', 'bimcraft', 'modelcraft', 'markupcraft', 'takeoffcraft', 'civilcraft', 'detailcraft', 'partcraft'];
const SHOTS = process.argv[2] || null;
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };

const browser = await launch({ webgl: true });
try {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-fit', 'never'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); } catch { /* none */ } });   // the first-run offers sit where the pill does
  await ctx.addInitScript(() => {   // a test cannot hear: note each tone's frequencies as the page schedules them
    window.__zzTones = [];
    const AC = window.AudioContext;
    if (!AC) return;
    window.AudioContext = class extends AC {
      createOscillator() {
        const o = super.createOscillator(), hz = [], set = o.frequency.setValueAtTime.bind(o.frequency), start = o.start.bind(o);
        o.frequency.setValueAtTime = (v, t) => { hz.push(v); return set(v, t); };
        o.start = (t) => { window.__zzTones.push(hz.join('+')); return start(t); };
        return o;
      }
    };
  });
  for (const app of APPS) {
    console.log('\n' + app);
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message.slice(0, 200)));
    try {
    await page.goto(`${BASE}/lab/${app}`, { waitUntil: 'load', timeout: 120000 });
    await page.waitForTimeout(1500);
    // set up: the add-on's shared API from this app's own addons.js copy, and a job module of "its own" (blob: URLs)
    const setup = await page.evaluate(async (app) => {
      const A = await import(`/assets/apps/${app}/dev/addons.js`);
      const base = { onDeactivate() {}, log() {}, app: { slug: app }, version: '1.4' };
      const api = A.sharedApi(base, { id: 'zz-busy-test', manifest: { name: 'Busy test' } }, { importers: new Map(), exporters: new Map(), changed() {} });
      const helper = URL.createObjectURL(new Blob(['export const twice = (x) => x * 2;\n'], { type: 'text/javascript' }));
      const work = URL.createObjectURL(new Blob([
        `import { twice } from ${JSON.stringify(helper)};\n`,
        'export async function count({ n }, ctx) { let s = 0; for (let i = 1; i <= n; i++) { s += i; if (i % 50 === 0) { ctx.progress(i / n, i); await new Promise((r) => setTimeout(r, 2)); } } return { s, d: twice(s), inWorker: typeof document === "undefined" }; }\n',
        'export function spin({ ms }, ctx) { const t = Date.now(); while (Date.now() - t < ms) { if (ctx.cancelled()) return "stopped"; } return "spun"; }\n',
        'export async function forever(args, ctx) { while (!ctx.cancelled()) await new Promise((r) => setTimeout(r, 10)); return "stopped"; }\n',
      ], { type: 'text/javascript' }));
      const files = { 'lib/work.js': work };
      const workerUrl = new URL(`/assets/apps/${app}/dev/addon-job-worker.js`, location.origin).href;
      window.__zz = { api, jobs: A.jobsHost((p) => files[String(p).replace(/^\.\//, '')] || null, { workerUrl }) };
      return { busy: typeof api.ui.busy, jobs: typeof window.__zz.jobs.run };
    }, app);
    ok(setup.busy === 'function' && setup.jobs === 'function', 'this app’s addons.js gives api.ui.busy and api.jobs.run');

    // 1. quick work: no card
    const quick = await page.evaluate(async () => { const v = await window.__zz.api.ui.busy('Quick', async () => { await new Promise((r) => setTimeout(r, 80)); return 7; }); return { v, card: !!document.querySelector('[data-shell-busy]') }; });
    ok(quick.v === 7 && !quick.card, 'quick work (80 ms) returns its value and never shows the card');

    // 2. slow work: the card, its parts, the bar following progress, closing at the end
    await page.evaluate(() => {
      window.__zzDone = null;
      window.__zz.api.ui.busy('Checking the thing', async (job) => {
        job.stage('Reading…').count('1,234 items');
        await new Promise((r) => setTimeout(r, 700));
        job.progress(0.25); await new Promise((r) => setTimeout(r, 400));
        job.progress(0.75); await new Promise((r) => setTimeout(r, 400));
        return 'done';
      }).then((v) => { window.__zzDone = v; });
    });
    await page.waitForTimeout(450);
    const look = () => page.evaluate(() => { const c = document.querySelector('[data-shell-busy]'); if (!c) return null; const bar = c.querySelector('[role="progressbar"]');
      return { title: c.querySelector('.shell-busy-title').textContent, stage: c.querySelector('[data-shell-busy-stage]').textContent, count: c.querySelector('[data-shell-busy-count]').textContent,
        indet: bar.hasAttribute('data-indeterminate'), pct: bar.getAttribute('aria-valuenow'), spin: getComputedStyle(c.querySelector('.shell-busy-spin')).animationName,
        stop: !c.querySelector('[data-shell-busy-stop]').hidden, role: c.getAttribute('role'), fixed: getComputedStyle(c.parentElement).position }; });
    const a = await look();
    ok(a && a.title === 'Checking the thing' && a.stage === 'Reading…' && a.count === '1,234 items' && a.role === 'status', 'slow work: the card shows the title, stage and count (' + JSON.stringify(a && { t: a.title, s: a.stage, c: a.count }) + ')');
    ok(a && a.indet && /^(app-boot-spin|shell-busy-spin-burst)$/.test(a.spin) && a.stop && a.fixed === 'fixed', 'before any progress: the moving stripe, the turning ring, Stop, fixed on the window');
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `busy-${app}.png`) });
    const got25 = await page.waitForFunction(() => document.querySelector('[data-shell-busy] [role="progressbar"]')?.getAttribute('aria-valuenow') === '25', null, { timeout: 2000, polling: 20 }).then(() => true, () => false);
    const b = await look();
    ok(got25 && b && !b.indet, 'job.progress(0.25) fills the bar to 25%; then ' + (b && b.pct) + '%');
    await page.waitForFunction(() => window.__zzDone === 'done', null, { timeout: 5000 }).catch(() => {});
    ok(!(await look()) && (await page.evaluate(() => window.__zzDone)) === 'done', 'the card closes when the work ends; the value comes back');

    // 3. Stop + api.jobs.run in a real worker, stopped from the card
    await page.evaluate(() => {
      window.__zzStop = null;
      window.__zz.api.ui.busy('Long job', async (job) => {
        job.stage('Working in the background…');
        try { return await window.__zz.jobs.run('lib/work.js', 'forever', null, { signal: job.signal }); } catch (e) { return 'code:' + e.code; }
      }, { delayMs: 0 }).then((v) => { window.__zzStop = v; });
    });
    await page.waitForSelector('[data-shell-busy-stop]:not([hidden])', { timeout: 5000 });
    await page.click('[data-shell-busy-stop]');
    const stopping = await page.evaluate(() => document.querySelector('[data-shell-busy-stop]')?.textContent || '(gone)');
    await page.waitForFunction(() => window.__zzStop !== null, null, { timeout: 5000 }).catch(() => {});
    ok((await page.evaluate(() => window.__zzStop)) === 'code:cancelled' && /Stopping|gone/.test(stopping), `Stop: "${stopping}", the job ends with code cancelled, the card closes`);
    ok(!(await look()), 'no card left after Stop');

    // 4. a real worker job: value, relative import, progress, off the page
    const job = await page.evaluate(async () => { const seen = []; const v = await window.__zz.jobs.run('lib/work.js', 'count', { n: 1000 }, { onProgress: (f) => seen.push(f) }); return { v, n: seen.length, last: seen.at(-1) }; });
    ok(job.v && job.v.s === 500500 && job.v.d === 1001000 && job.v.inWorker === true, 'api.jobs.run: its own module (with an import) ran in a worker and returned ' + JSON.stringify(job.v));
    ok(job.n >= 3 && job.last === 1, `progress reaches the page (${job.n} calls, last ${job.last})`);
    const answers = await page.evaluate(async () => {
      const p = window.__zz.jobs.run('lib/work.js', 'spin', { ms: 1500 });
      const gaps = []; let t = performance.now();
      const end = performance.now() + 1200;
      while (performance.now() < end) { await new Promise((r) => setTimeout(r, 50)); const n = performance.now(); gaps.push(n - t); t = n; }
      return { v: await p, worst: Math.max(...gaps) };
    });
    ok(answers.v === 'spun' && answers.worst < 400, `the page keeps answering while a job holds its worker 1.5 s (worst gap ${Math.round(answers.worst)} ms)`);

    // 5. two at once stack
    const two = await page.evaluate(async () => {
      const w = (ms) => new Promise((r) => setTimeout(r, ms));
      const p1 = window.__zz.api.ui.busy('First', async () => { await w(600); }, { delayMs: 0 }), p2 = window.__zz.api.ui.busy('Second', async () => { await w(600); }, { delayMs: 0 });
      await w(100);
      const n = document.querySelectorAll('#shell-busy-stack > [data-shell-busy]').length;
      await Promise.all([p1, p2]);
      return { n, after: !!document.getElementById('shell-busy-stack') };
    });
    ok(two.n === 2 && !two.after, 'two at once stack in one place; the stack goes when both end');
    // 5b. MW.489: Esc does what Stop does (while the card is up)
    await page.evaluate(() => { window.__zzEsc = 0; window.__zzEscFn = () => { window.__zzEsc++; }; document.addEventListener('keydown', window.__zzEscFn); });
    const escSeen = () => page.evaluate(() => { const n = window.__zzEsc; window.__zzEsc = 0; return n; });
    // an app may keep the focus in a field of its own (CadCraft's command line): Esc there is the field's, so the person's focus is put on the page first
    const escKey = async () => { await page.evaluate(() => { const a = document.activeElement; const t = a && a.id === 'zz-esc-in' ? a : document.body; if (t !== a && a && a !== document.body) a.blur(); t.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); }); };
    await escKey();
    ok((await escSeen()) === 1, 'Esc with no card up reaches the page as before');
    // a card not yet shown (delay 800 ms) takes no Esc
    await page.evaluate(() => { window.__zzE0 = null; window.__zz.api.ui.busy('Late card', async (job) => { await new Promise((r) => { const t = setInterval(() => { if (job.stopped) { clearInterval(t); r(); } }, 20); setTimeout(() => { clearInterval(t); r(); }, 1500); }); return job.stopped ? 'stopped' : 'ran'; }, { delayMs: 800 }).then((v) => { window.__zzE0 = v; }); });
    await escKey();
    ok((await escSeen()) === 1, 'a card not yet shown leaves Esc to the app');
    await page.waitForFunction(() => window.__zzE0 !== null, null, { timeout: 5000 });
    ok((await page.evaluate(() => window.__zzE0)) === 'ran', 'the job was not stopped by that Esc');
    // a card with no Stop: Esc does nothing to it, the page still gets it
    await page.evaluate(() => { window.__zzE1 = null; window.__zz.api.ui.busy('No stop', async (job) => { await new Promise((r) => setTimeout(r, 700)); return job.stopped ? 'stopped' : 'ran'; }, { delayMs: 0, stop: false }).then((v) => { window.__zzE1 = v; }); });
    await page.waitForSelector('[data-shell-busy]');
    await escKey();
    await page.waitForFunction(() => window.__zzE1 !== null, null, { timeout: 5000 });
    ok((await escSeen()) === 1 && (await page.evaluate(() => window.__zzE1)) === 'ran', 'a card with no Stop: Esc does nothing to it and still reaches the app');
    // with Stop: the hint, aria-keyshortcuts, Esc stops it, the card says Stopping…, the key does not reach the app
    await page.evaluate(() => { window.__zzE2 = null; window.__zz.api.ui.busy('Esc job', async (job) => { await new Promise((r) => { const t = setInterval(() => { if (job.stopped) { clearInterval(t); r(); } }, 20); setTimeout(() => { clearInterval(t); r(); }, 4000); }); return job.stopped ? 'stopped' : 'ran'; }, { delayMs: 0 }).then((v) => { window.__zzE2 = v; }); });
    await page.waitForSelector('[data-shell-busy-stop]:not([hidden])');
    const hint = await page.evaluate(() => ({ ks: document.querySelector('[data-shell-busy-stop]').getAttribute('aria-keyshortcuts'), esc: document.querySelector('.shell-busy-esc')?.textContent }));
    ok(hint.ks === 'Escape' && hint.esc === 'Esc', 'Stop carries aria-keyshortcuts and an "Esc" hint');
    await escKey();
    await page.waitForFunction(() => window.__zzE2 !== null, null, { timeout: 5000 });
    ok((await page.evaluate(() => window.__zzE2)) === 'stopped' && (await escSeen()) === 0, 'Esc stops the job (job.signal aborted) and the app does not also get the key');
    // typing in a field outside the card keeps Esc; the newest card with Stop takes it when two are up
    await page.evaluate(() => { const i = document.createElement('input'); i.id = 'zz-esc-in'; i.style.cssText = 'position:fixed;left:0;top:0;z-index:2000'; document.body.append(i);
      window.__zzE3 = []; for (const n of ['A', 'B']) window.__zz.api.ui.busy('Card ' + n, async (job) => { await new Promise((r) => { const t = setInterval(() => { if (job.stopped) { clearInterval(t); r(); } }, 20); setTimeout(() => { clearInterval(t); r(); }, 3000); }); window.__zzE3.push(n + (job.stopped ? ':stopped' : ':ran')); }, { delayMs: 0 }); });
    await page.waitForFunction(() => document.querySelectorAll('[data-shell-busy]').length === 2);
    await page.focus('#zz-esc-in'); await escKey();
    ok((await escSeen()) === 1 && (await page.evaluate(() => window.__zzE3.length)) === 0, 'Esc in a text field outside the card is left to the field');
    await page.evaluate(() => document.getElementById('zz-esc-in').blur());
    await escKey();
    await page.waitForFunction(() => window.__zzE3.length >= 1, null, { timeout: 4000 });
    ok((await page.evaluate(() => window.__zzE3[0])) === 'B:stopped', 'two cards: Esc stops the newest one only');
    await escKey();
    await page.waitForFunction(() => window.__zzE3.length === 2, null, { timeout: 4000 });
    ok((await page.evaluate(() => window.__zzE3.join())) === 'B:stopped,A:stopped', 'a second Esc stops the next');
    await page.evaluate(() => { document.getElementById('zz-esc-in')?.remove(); document.removeEventListener('keydown', window.__zzEscFn); });
    await escKey();

    // 6. the tone: on, 5 s: a 6 s job ends with the two notes, a 2 s job is silent
    await page.mouse.click(700, 450);   // a browser allows sound only in a tab that was clicked in
    const tone = await page.evaluate(async () => {
      const w = (ms) => new Promise((r) => setTimeout(r, ms));
      localStorage.setItem('cc-job-sound', JSON.stringify({ on: true, min: 5 }));
      try {
        window.__zzTones.length = 0;
        const short = await window.__zz.api.ui.busy('Short', async () => { await w(2000); return 2; });
        await w(300); const afterShort = window.__zzTones.length;
        const long = await window.__zz.api.ui.busy('Long', async () => { await w(5400); return 6; });
        await w(300);
        return { short, long, afterShort, tones: [...window.__zzTones] };
      } finally { localStorage.removeItem('cc-job-sound'); }
    });
    ok(tone.short === 2 && tone.afterShort === 0, 'sound on at 5 s: a 2 s job is silent');
    ok(tone.long === 6 && tone.tones.join(' ') === '660+880', 'a job over 5 s ends with the two notes (' + JSON.stringify(tone.tones) + ')');
    await page.evaluate(() => window.cadcraftNewHere?.close?.());   // the first-run offer lies bottom right, where the pill goes
    // 7. MW.867: Hide, the background pill, its list, Stop, Show, keyboard reach, the end notes
    await page.evaluate(() => {
      const start = (name, opts) => {
        const h = { out: null, job: null, end: null, fail: null };
        window.__zz.api.ui.busy(name, (job) => { h.job = job; return new Promise((res, rej) => { h.end = () => res('ran'); h.fail = (m) => rej(new Error(m)); job.signal.addEventListener('abort', () => res('stopped')); }); }, { delayMs: 0, ...opts })
          .then((v) => { h.out = v; }, (e) => { h.out = 'threw ' + e.message; });
        return h;
      };
      window.__zzP = { start };
      window.__zzP.plain = start('Holds the window');
    });
    const vis = (sel) => page.evaluate((s) => { const n = document.querySelector(s); return !!n && !n.hidden && n.getClientRects().length > 0; }, sel);
    ok(!(await vis('[data-shell-busy-hide]')) && (await vis('[data-shell-busy-stop]')), 'a job that does not ask for Hide gets none (Stop as before)');
    await page.evaluate(() => { window.__zzP.plain.end(); window.__zzP.a = window.__zzP.start('Importing tower', { hide: true }); });
    // api.ui.busy loads the card's module first, so the job is handed to the work a moment later
    await page.waitForFunction(() => !!window.__zzP.a.job, null, { timeout: 10000 });
    await page.evaluate(() => window.__zzP.a.job.progress(0.4).stage('Reading'));
    ok((await vis('[data-shell-busy-hide]')) && !(await vis('[data-shell-busy-pill]')), 'hide: true gives the card a Hide button; no pill yet');
    await page.focus('[data-shell-busy-hide]');
    await page.keyboard.press('Enter');
    const pill = () => page.evaluate(() => { const b = document.querySelector('[data-shell-busy-pill]'); if (!b || b.hidden) return null; const r = b.getBoundingClientRect();
      return { n: b.querySelector('[data-shell-busy-running]').textContent, title: b.querySelector('[data-shell-busy-newest]').textContent, amount: b.querySelector('[data-shell-busy-amount]').textContent,
        focus: document.activeElement === b, expanded: b.getAttribute('aria-expanded'), right: innerWidth - r.right, bottom: innerHeight - r.bottom,
        live: !!b.closest('[aria-live]'), top: document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('[data-shell-busy-pill]') === b, over: (document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.outerHTML || '').slice(0, 140),
        say: document.querySelector('.shell-busy-say').textContent, cards: document.querySelectorAll('#shell-busy-stack [data-shell-busy]').length }; });
    let p = await pill();
    ok(p && p.n === '1 running' && p.title === 'Importing tower' && p.amount === '40%' && p.cards === 0, 'Enter on Hide: the card goes, the pill shows 1 running, the title and 40% ' + JSON.stringify(p));
    ok(p && p.focus && p.top && p.right < 30 && p.bottom < 80, 'focus is on the pill; it sits at the bottom right and nothing covers it ' + JSON.stringify(p));
    ok(p && !p.live && p.say === '1 running', 'the pill is not a live region; the screen reader line says the count only');
    await page.evaluate(() => window.__zzP.a.job.progress(0.55));
    p = await pill();
    ok(p.amount === '55%' && p.say === '1 running', 'progress moves in the pill (55%) without a new announcement');
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `pill-${app}.png`) });
    await page.evaluate(() => { window.__zzP.b = window.__zzP.start('Second job', { hide: true }); });
    await page.waitForFunction(() => !!window.__zzP.b.job, null, { timeout: 10000 });
    await page.click('[data-shell-busy-hide]');
    p = await pill();
    ok(p && p.n === '2 running' && p.title === 'Second job', 'a second job makes it 2; the newest title shows (' + (p && p.n + ', ' + p.title) + ')');
    await page.focus('[data-shell-busy-pill]');
    await page.keyboard.press('Enter');
    const rows = () => page.evaluate(() => [...document.querySelectorAll('[data-shell-busy-list]:not([hidden]) [data-shell-busy-row]')].map((r) => ({ title: r.querySelector('.shell-busy-title').textContent, stop: !r.querySelector('[data-shell-busy-stop]').hidden })));
    let r = await rows();
    ok(r.length === 2 && r.every((x) => x.stop) && r[0].title === 'Importing tower', 'Enter on the pill lists both, each with Stop ' + JSON.stringify(r));
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `pill-list-${app}.png`) });
    await page.keyboard.press('Tab');
    const tabbed = await page.evaluate(() => document.activeElement?.hasAttribute('data-shell-busy-stop'));
    ok(tabbed, 'Tab from the pill reaches the first Stop');
    await page.keyboard.press('Escape');
    ok((await rows()).length === 0 && (await pill()).focus, 'Esc closes the list and returns to the pill');
    await page.keyboard.press('Escape');
    await page.evaluate(() => document.activeElement.blur());
    await page.keyboard.press('Escape');
    ok(await page.evaluate(() => !window.__zzP.a.job.stopped && !window.__zzP.b.job.stopped && window.__zzP.a.out === null && window.__zzP.b.out === null), 'Esc (on the pill or on the page) stops no hidden job');
    await page.focus('[data-shell-busy-pill]');
    await page.keyboard.press(' ');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');   // the first row's Stop
    await page.waitForFunction(() => window.__zzP.a.out !== null, null, { timeout: 4000 }).catch(() => {});
    p = await pill();
    const note = () => page.evaluate(() => [...document.querySelectorAll('[data-shell-busy-note]')].map((n) => n.dataset.shellBusyNote + '|' + n.textContent));
    ok((await page.evaluate(() => window.__zzP.a.out)) === 'stopped' && p && p.n === '1 running' && (await note()).includes('stopped|Importing tower: stopped'), 'Stop in the list ends that job only and says so');
    await page.click('[data-shell-busy-list]:not([hidden]) [data-shell-busy-show]');
    ok((await vis('#shell-busy-stack [data-shell-busy]')) && !(await pill()), 'Show brings the card back and the pill goes');
    await page.click('[data-shell-busy-hide]');
    await page.evaluate(() => window.__zzP.b.job.canHide(false));
    ok((await vis('#shell-busy-stack [data-shell-busy]')) && !(await vis('[data-shell-busy-hide]')) && !(await pill()), 'job.canHide(false) (about to hold the page): the card comes back');
    await page.evaluate(() => window.__zzP.b.job.canHide(true));
    await page.click('[data-shell-busy-hide]');
    await page.evaluate(() => window.__zzP.b.fail('the file is damaged'));
    await page.waitForTimeout(200);
    ok(!(await pill()) && (await note()).some((n) => n === 'failed|Second job: did not finish. the file is damaged') && (await page.evaluate(() => window.__zzP.b.out)) === 'threw the file is damaged', 'a hidden job that fails: the pill goes, the note carries its message, the caller still gets the error');
    await page.evaluate(() => { window.__zzP.c = window.__zzP.start('Third', { hide: true }); });
    await page.waitForFunction(() => !!window.__zzP.c.job, null, { timeout: 10000 });
    await page.click('[data-shell-busy-hide]');
    await page.evaluate(() => window.__zzP.c.end());
    await page.waitForTimeout(100);
    ok(!(await pill()) && (await note()).includes('done|Third: done') && !(await vis('#shell-busy-stack')), 'when the last ends the pill goes, with a short done note');

    ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
    } catch (e) { ok(false, app + ': ' + String(e.message || e).split('\n').slice(0, 4).join(' / ')); }
    await page.close();
  }
} finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
