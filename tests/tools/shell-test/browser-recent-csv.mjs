#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-recent-csv.mjs — MW.1003: Save list under Recent files saves recent-files.csv. In /lab/modelcraft, /lab/partcraft
 * and /lab/bimcraft the recent entries are put into the app's own store with real private-storage file handles, the page is
 * reloaded, and the button is pressed: the download is read back through a CSV reader. Also: no button on an empty list,
 * more entries than are shown, Tab + Enter, a narrow card, a phone.
 *   tools/gpu-remote/run.sh --session mw1003 --lab -- tools/shell-test/browser-recent-csv.mjs
 */
import fs from 'node:fs';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const browser = await launch({ webgl: true });
const HEAD = 'Name,Folder,Size (bytes),Last changed,Last opened,Last saved here,Note';
const NOTE = 'He said "hi", twice';

function readCsv(text) {
  const rows = [[]];
  let cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c; }
    else if (c === '"') quoted = true;
    else if (c === ',') { rows.at(-1).push(cell); cell = ''; }
    else if (c === '\r' && text[i + 1] === '\n') { rows.at(-1).push(cell); cell = ''; rows.push([]); i++; }
    else cell += c;
  }
  if (!rows.at(-1).length) rows.pop();
  return rows;
}

/** Entries oldest first → the app's store, each with a private-storage handle. */
const seed = (page, app, names) => page.evaluate(async ({ app, names }) => {
  const dir = await navigator.storage.getDirectory(), made = [];
  for (const n of names) made.push(await dir.getFileHandle(n, { create: true }));
  await new Promise((res, rej) => {
    const q = indexedDB.open('cadcraft-host', 1);
    q.onupgradeneeded = () => q.result.createObjectStore('recent', { keyPath: 'id' }).createIndex('app', 'app');
    q.onsuccess = () => {
      const t = q.result.transaction('recent', 'readwrite'), s = t.objectStore('recent');
      s.clear();
      const t0 = new Date(2026, 2, 4, 9, 0).getTime();
      names.forEach((name, i) => s.put({ id: 'seed' + i, app, name, size: 100 + i, lastModified: t0, path: null, handle: made[i], openedAt: t0 + i * 60000, savedAt: null }));
      t.oncomplete = () => { q.result.close(); res(); };
      t.onerror = () => rej(t.error);
    };
  });
}, { app, names });

async function press(page, how) {
  const dl = page.waitForEvent('download', { timeout: 30000 });
  await how();
  const d = await dl, bytes = fs.readFileSync(await d.path());
  return { name: d.suggestedFilename(), bytes, rows: readCsv(bytes.toString('utf8').replace(/^\uFEFF/, '')) };
}

async function run(app) {
  console.log(`== /lab/${app}`);
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, acceptDownloads: true, locale: 'en-US' });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 200)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  const root = '[data-recent-files]', button = root + ' [data-recent-csv]';
  const ready = async () => { await page.goto(`${BASE}/lab/${app}`, { waitUntil: 'load', timeout: 90000 }); await page.waitForSelector(root, { state: 'attached', timeout: 60000 }); await page.waitForTimeout(4000); };
  try {
    await ready();
    await seed(page, app, []);
    await ready();
    ok(await page.locator(button).count() === 0, `${app}: an empty list has no Save list button`);

    await seed(page, app, ['one.ccm', '=cmd.ccm', 'Žluť Ω чертёж.ccm']);
    await ready();
    ok(await page.locator(button).isVisible(), `${app}: the button is shown (${await page.locator(button).textContent().catch(() => '-')})`);
    await page.locator(root + ' [data-recent-note="seed0"]').click();
    await page.fill(root + ' [data-recent-note-input]', NOTE);
    await page.press(root + ' [data-recent-note-input]', 'Enter');
    await page.waitForTimeout(600);
    const a = await press(page, () => page.click(button));
    ok(a.name === 'recent-files.csv' && a.bytes.subarray(0, 3).toString('hex') === 'efbbbf', `${app}: ${a.name}, starts with the bytes ${a.bytes.subarray(0, 3).toString('hex')}`);
    ok(a.rows[0].join() === HEAD && a.rows.length === 4, `${app}: header and three lines: ${JSON.stringify(a.rows)}`);
    ok(a.rows.slice(1).map((r) => r[0]).join('|') === "Žluť Ω чертёж.ccm|'=cmd.ccm|one.ccm", `${app}: newest first, the formula name guarded, the accented and non-Latin name whole`);
    ok(a.rows[3][6] === NOTE && a.rows[3][1] === '' && a.rows[3][2] === '100' && a.rows[3][3] === '2026-03-04 09:00' && a.rows[3][5] === '', `${app}: note, size and times read back: ${JSON.stringify(a.rows[3])}`);
    ok((await page.locator(root + ' .shell-recent-said').textContent()) === 'Saved 3 files', `${app}: says "Saved 3 files"`);
    fs.mkdirSync('tmp/mw1003', { recursive: true });
    await page.locator(root).screenshot({ path: `tmp/mw1003/${app}-card.png` }).catch(() => {});

    // Tab from the last description button reaches Save list; Enter presses it
    await page.locator(root + ' [data-recent-note]').last().focus();
    await page.keyboard.press('Tab');
    const at = await page.evaluate(() => document.activeElement?.textContent);
    ok(at === 'Save list', `${app}: Tab reaches it (focus on "${at}")`);
    const k = await press(page, () => page.keyboard.press('Enter'));
    ok(k.rows.length === 4, `${app}: Enter saves (${k.rows.length - 1} lines)`);

    const names = Array.from({ length: 12 }, (_, i) => `file-${i + 1}.ccm`);
    await seed(page, app, names);
    await ready();
    const shown = await page.locator(root + ' .shell-recent-row').count();
    const b = await press(page, () => page.click(button));
    ok(shown < 12 && b.rows.length === 13 && b.rows[1][0] === 'file-12.ccm', `${app}: ${shown} shown, ${b.rows.length - 1} lines saved`);

    // a narrow card: both buttons stay inside it, apart from each other
    const boxes = await page.evaluate(() => {
      const r = document.querySelector('[data-recent-files]');
      r.style.width = '140px';
      const q = (s) => { const x = r.querySelector(s).getBoundingClientRect(); return [x.left, x.top, x.right, x.bottom].map(Math.round); };
      const out = { card: q('.shell-recent-foot'), save: q('[data-recent-csv]'), clear: q('[data-recent-clear]') };
      r.style.width = '';
      return out;
    });
    const inside = (x) => x[0] >= boxes.card[0] - 1 && x[2] <= boxes.card[2] + 1;
    const apart = boxes.save[2] <= boxes.clear[0] || boxes.save[3] <= boxes.clear[1];
    ok(inside(boxes.save) && inside(boxes.clear) && apart, `${app}: on a 140 px card Save list does not push Clear off (${JSON.stringify(boxes)})`);
  } catch (e) {
    ok(false, `${app}: stopped: ${e.message.slice(0, 300)}`);
    await page.screenshot({ path: `tmp/mw1003/${app}-stopped.png` }).catch(() => {});
  }
  ok(errors.length === 0, `${app}: no console or page errors` + (errors.length ? ': ' + errors.join(' | ') : ''));
  await ctx.close();
}

/** A phone: the short start card keeps only the title and three files; no sideways scroll. */
async function phone() {
  console.log('== phone, /lab/modelcraft');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  const ready = async () => { await page.goto(`${BASE}/lab/modelcraft`, { waitUntil: 'load', timeout: 90000 }); await page.waitForSelector('[data-recent-files]', { state: 'attached', timeout: 60000 }); await page.waitForTimeout(4000); };
  try {
    await ready();
    await seed(page, 'modelcraft', ['one.ccm', 'two.ccm']);
    await ready();
    const r = await page.evaluate(() => {
      const root = document.querySelector('[data-recent-files]'), foot = root.querySelector('.shell-recent-foot');
      return { phone: document.documentElement.classList.contains('cc-phone'), inHint: !!root.closest('[data-hint]'), foot: foot ? getComputedStyle(foot).display : null, wide: document.documentElement.scrollWidth };
    });
    ok(r.foot === (r.phone && r.inHint ? 'none' : 'flex') && r.wide <= 390, `phone: ${JSON.stringify(r)}`);
    await page.screenshot({ path: 'tmp/mw1003/phone.png' }).catch(() => {});
  } catch (e) { ok(false, `phone: stopped: ${e.message.slice(0, 300)}`); }
  await ctx.close();
}

try {
  for (const app of ['modelcraft', 'partcraft', 'bimcraft']) await run(app);
  await phone();
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
