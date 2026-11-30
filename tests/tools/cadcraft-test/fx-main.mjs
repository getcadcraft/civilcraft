// the checks of browser-fx607-609.mjs (FX.607, FX.608, FX.609)
import fs from 'node:fs';
import path from 'node:path';
export default async ({ page, enter, cc, shot, ok, errors }, REPO) => {
  const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;
  const shotDir = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null;
  const png = path.join(shotDir || '/tmp', 'fx607-pic.png');
  fs.mkdirSync(path.dirname(png), { recursive: true });
  // a tiny 40 x 20 PNG, made here
  const { deflateSync } = await import('node:zlib');
  const crc = (b) => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } let x = 0xffffffff; for (const v of b) x = t[(x ^ v) & 255] ^ (x >>> 8); return (x ^ 0xffffffff) >>> 0; };
  const chunk = (ty, d) => { const b = Buffer.concat([Buffer.from(ty), d]); const o = Buffer.alloc(4); o.writeUInt32BE(d.length); const c = Buffer.alloc(4); c.writeUInt32BE(crc(b)); return Buffer.concat([o, b, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(40, 0); ihdr.writeUInt32BE(20, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.concat(Array.from({ length: 20 }, () => Buffer.concat([Buffer.from([0]), Buffer.alloc(120, 0x99)])));
  fs.writeFileSync(png, Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
  const lines = () => cc(() => [...document.querySelectorAll('[data-cmd-input]')][0].closest('body').innerText);
  const inserts = () => cc(() => window.cadcraft.doc.all().filter((e) => e.type === 'insert').length);
  const walls = () => cc(async () => { const W = await import('/assets/apps/cadcraft/dev/plan2d/walls.js'); return window.cadcraft.doc.all().filter(W.isWall).map((e) => { const m = W.model(e); return { a: m.a, b: m.b, t: m.t }; }); });

  // ---- FX.607
  let n0 = await inserts();
  let [fc] = await Promise.all([page.waitForEvent('filechooser', { timeout: 5000 }).catch(() => null), enter('IMAGEATTACH')]);
  ok(!!fc, 'FX.607: typed IMAGEATTACH with no path opens the file chooser');
  if (fc) await fc.setFiles(png);
  await page.waitForTimeout(600);
  ok(/lower-left corner of fx607-pic\.png/i.test(await lines()), 'FX.607: it then asks for the insertion point');
  await enter('10,10');
  await enter('80');   // width
  await enter('15');   // rotation
  const pic = await cc(() => window.cadcraft.doc.all().filter((e) => e.type === 'insert').pop());
  ok(await inserts() === n0 + 1 && pic && near(pic.x, 10) && near(pic.y, 10) && near(pic.rot, 15 * Math.PI / 180, 1e-9), 'FX.607: the picture is placed at the point, turned 15 degrees (stored in radians)', pic && [pic.x, pic.y, pic.rot]);
  await shot('fx607-attached');
  // the short alias and a cancelled chooser
  [fc] = await Promise.all([page.waitForEvent('filechooser', { timeout: 5000 }).catch(() => null), enter('IAT')]);
  ok(!!fc, 'FX.607: IAT also opens the chooser');
  if (fc) { await fc.setFiles([]); }
  await page.keyboard.press('Escape'); await enter('');

  // ---- FX.608
  await cc(() => { window.cadcraft.doc.meta.units = 'millimeters'; });
  const before = (await walls()).length;
  for (const s of ['WALLPOLY', '6', '0,0', 'I', '1200']) await enter(s);
  let w = (await walls()).slice(before);
  ok(w.length === 6, 'FX.608: WALLPOLY (6 sides, inscribed, radius 1200) makes 6 walls, not one line', w.length);
  const bottom = w.filter((x) => near(x.a.y, x.b.y, 1e-6) && x.a.y < -1000);
  ok(bottom.length === 1 && near(bottom[0].a.y, bottom[0].b.y), 'FX.608: the bottom edge is horizontal', bottom);
  const types0 = await cc(() => window.cadcraft.doc.all().map((e) => e.type).join());
  for (const s of ['WALLPOLY', '5', '5000,0', 'C', '5600,900']) await enter(s);   // radius point off to the side
  w = (await walls()).slice(before + 6);
  ok(w.length === 5 && w.filter((x) => near(x.a.y, x.b.y, 1e-6) && x.a.y < -1000).length === 1, 'FX.608: with the radius point picked off to one side the pentagon still stands level', w.length);
  const pre = await cc(() => window.cadcraft.doc.all().length);
  for (const s of ['POLYGON', '6', '10000,0', 'I', '1200']) await enter(s);
  ok(await cc(() => window.cadcraft.doc.all().length) === pre + 1, 'FX.608: POLYGON still draws one polyline, not walls');
  await cc(() => window.cadcraft.host.zoomWindow({ x: -2500, y: -2500 }, { x: 8000, y: 2500 }));
  await page.waitForTimeout(500); await shot('fx608-wallpoly');
  // the reporter's case: radius 12 in a drawing in metres. The walls are 0.1 m thick, so at that size they read as a thin double line
  await cc(() => { window.cadcraft.doc.meta.units = 'meters'; });
  const b2 = (await walls()).length;
  for (const s of ['WALLPOLY', '6', '30,0', 'I', '12']) await enter(s);
  w = (await walls()).slice(b2);
  ok(w.length === 6 && w.every((x) => near(x.t, 100, 1e-9)), 'FX.608: radius 12 in metres: 6 walls, each 100 mm thick (0.1 m: a thin double line at that size, not a polygon outline)', w.map((x) => x.t));
  ok(w.filter((x) => near(x.a.y, x.b.y, 1e-9) && x.a.y < 0).length === 1, 'FX.608: and its bottom edge is level');
  await cc(() => window.cadcraft.host.zoomWindow({ x: 12, y: -16 }, { x: 48, y: 16 }));
  await page.waitForTimeout(500); await shot('fx608-wallpoly-metres');

  // ---- FX.609: Save as asks for a name and a folder where the browser has the File System Access API
  const real = await cc(async () => { try { await window.showSaveFilePicker({ suggestedName: 'a.dwg', types: [{ description: 'DWG', accept: { 'application/octet-stream': ['.dwg'] } }] }); return 'opened'; } catch (e) { return e.name; } });
  ok(real !== 'TypeError' && real !== undefined, 'FX.609: this Chromium has showSaveFilePicker and accepts the options the app builds (headless: no window, so it refuses or cancels)', real);
  await cc(async () => {
    window.__picks = [];
    const root = await navigator.storage.getDirectory();
    window.showSaveFilePicker = async (o) => { window.__picks.push({ name: o.suggestedName, types: JSON.stringify(o.types) }); return root.getFileHandle('picked-' + o.suggestedName, { create: true }); };
  });
  await cc(() => { window.__dl = 0; document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('a[download]')) window.__dl++; }, true); });
  await enter('SAVEAS');
  await page.waitForSelector('dialog[open]', { timeout: 5000 });
  const dlg = await cc(() => document.querySelector('dialog[open]').innerText.slice(0, 200));
  await page.click('dialog[open] button.primary, dialog[open] [data-ok], dialog[open] button[type=submit]').catch(async () => { await page.keyboard.press('Enter'); });
  await page.waitForFunction(() => /Saved .*picked-|Not saved|failed/i.test(document.body.innerText), null, { timeout: 20000 }).catch(() => {});
  const picks = await cc(() => window.__picks);
  ok(picks.length === 1 && /\.dwg$/.test(picks[0].name), 'FX.609: Save as opened the name-and-folder window with a suggested name', { picks, dlg });
  const sz = await cc(async () => { const root = await navigator.storage.getDirectory(); const f = await (await root.getFileHandle('picked-' + window.__picks[0].name)).getFile(); return f.size; });
  ok(sz > 100, 'FX.609: the drawing was written to the chosen file', sz);
  ok(/Saved .*picked-/.test(await lines()), 'FX.609: the command line says where it saved');
  ok(await cc(() => window.__dl) === 0, 'FX.609: nothing was downloaded');
  // a closed window saves nothing
  await cc(() => { window.__picks.length = 0; window.showSaveFilePicker = async () => { throw new DOMException('closed', 'AbortError'); }; });
  await enter('SAVEAS'); await page.waitForSelector('dialog[open]'); await page.keyboard.press('Enter'); await page.waitForTimeout(1000);
  ok(/Not saved/.test(await lines()), 'FX.609: closing the name-and-folder window says Not saved');
  // a browser that refuses the window (a frame, an old version) still downloads
  await cc(() => { window.showSaveFilePicker = async () => { throw new DOMException('no', 'SecurityError'); }; });
  const dl = page.waitForEvent('download', { timeout: 8000 }).catch(() => null);
  await enter('SAVEAS'); await page.waitForSelector('dialog[open]'); await page.keyboard.press('Enter');
  const d = await dl;
  ok(!!d, 'FX.609: when the browser refuses its window, Save as still downloads the file');
  // and Firefox / Safari: no showSaveFilePicker at all
  await cc(() => { delete window.showSaveFilePicker; window.showSaveFilePicker = undefined; });
  const dl2 = page.waitForEvent('download', { timeout: 8000 }).catch(() => null);
  await enter('SAVEAS'); await page.waitForSelector('dialog[open]'); await page.keyboard.press('Enter');
  ok(!!(await dl2), 'FX.609: with no save window in the browser Save as downloads as before');
};
