#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-walk-doors.mjs — doors that open as you walk up to them in Walk (MW.70). Opens the sample house (AC20-FZK-Haus), walks at a
 * closed door with Stop at walls on (it swings open, you pass, it shuts behind you), unticks Doors open by themselves (the door stops you; F
 * opens it), sets a door Locked in the file (it stays shut and stops you), Stop at walls off (you pass, the door still opens), and
 * Esc puts every door back exactly (the batches' index buffers are the originals, nothing hidden, Undo has no new step).
 *    flock /var/lock/cadcraft-browser.lock node tools/bimcraft-test/browser-walk-doors.mjs [--shots <dir>] [--explore]
 * Run as root: a session minted for the shared test admin (tools/cadcraft-test/admin.php session bimmodel). SwiftShader draws on the CPU.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : path.join(REPO, 'tmp/shots/walk-doors');
fs.mkdirSync(SHOTS, { recursive: true });
const SAMPLE = '/var/www/CADCRAFT/testfiles/samples/AC20-FZK-Haus.ifc';
const explore = process.argv.includes('--explore');

let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m + (d ? ' (' + d + ')' : '')); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };
const shot = (page, name) => page.locator('[data-canvas]').screenshot({ path: path.join(SHOTS, name + '.png') });   // the 3D view only

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimmodel'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const [vw, vh] = (process.env.WALK_VIEW || '1280x800').split('x').map(Number);   // a smaller window draws more frames on a busy machine
const ctx = await browser.newContext({ viewport: { width: vw, height: vh } });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
const problems = [];

/** The sample house, with `lockedIds` (IfcDoor express ids) given a custom property set Locked = true. */
function houseBytes(lockedIds = []) {
  let txt = fs.readFileSync(SAMPLE, 'latin1');
  if (lockedIds.length) {
    const top = Math.max(...[...txt.matchAll(/^#(\d+)=/gm)].map((m) => +m[1]));
    let n = top + 1, add = '';
    for (const id of lockedIds) {
      const p = n++, s = n++, r = n++;
      add += `#${p}=IFCPROPERTYSINGLEVALUE('Locked',$,IFCBOOLEAN(.T.),$);\n#${s}=IFCPROPERTYSET('3x1Ab0c0D1R8mVq9Zk1L${String(s).padStart(3, '0')}',$,'Doors_Custom',$,(#${p}));\n#${r}=IFCRELDEFINESBYPROPERTIES('2y2Bc1d1E2S9nWr0Al2M${String(r).padStart(3, '0')}',$,$,$,(#${id}),#${s});\n`;
    }
    txt = txt.replace(/ENDSEC;\s*END-ISO/, add + 'ENDSEC;\nEND-ISO');
  }
  return Buffer.from(txt, 'latin1');
}

async function open(bytes, name) {
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  for (let i = 0; ; i++) { try { await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' }); break; } catch (e) { if (i > 2) throw e; await page.waitForTimeout(1500); } }
  await page.setInputFiles('[data-file]', { name, mimeType: 'application/x-step', buffer: bytes });
  await page.waitForFunction(() => /^Opened /.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 120000 });
  return page;
}
const V = '(document.querySelector("[data-canvas]").viewer)';
/** Start Walk on the floor beside a door; give back the doors Walk measured. */
async function startWalk(page) {
  await page.click('[data-toolbar] [data-toggle="walk"]');
  await page.evaluate(`(() => { const v = ${V}, c = v.box.getCenter(v.camera.position.clone()); v.walkPick([c.x, v.box.min.y + 0.05, c.z]); })()`);
  await page.waitForFunction(`!!${V}.walk && !!${V}.walkDoors`, null, { timeout: 15000 });
  return page.evaluate(`${V}.walkDoors.doors.map((d) => ({ key: d.key, cx: d.cx, cz: d.cz, ux: d.ux, uz: d.uz, len: d.len, thick: d.thick, y0: d.y0, y1: d.y1, op: d.op, locked: d.locked, face: d.face }))`);
}
/** Stand `dist` metres in front of a door (on the side `side`), looking at it, on the floor under that point. */
const stand = (page, d, dist, side = 1) => page.evaluate(`(() => { const v = ${V}, w = v.walk, d = ${JSON.stringify(d)}, s = ${side}, nx = d.uz * s, nz = -d.ux * s;
  w.pos.set(d.cx + nx * ${dist}, d.y0 + 0.4 + w.o.height, d.cz + nz * ${dist}); w.yaw = Math.atan2(nx, nz); w.pitch = 0; w.vy = 0; v.settle(); v.applyWalk(); return w.pos.toArray(); })()`);
const eyeAt = (page, d) => page.evaluate(`(() => { const w = ${V}.walk, d = ${JSON.stringify(d)}; return { along: (w.pos.x - d.cx) * d.uz - (w.pos.z - d.cz) * d.ux, across: (w.pos.x - d.cx) * d.ux + (w.pos.z - d.cz) * d.uz }; })()`);
const openOf = (page, key) => page.evaluate(`(() => { const p = ${V}.walkDoors?.proxies.get(${key}); return p ? p.open : 0; })()`);
const walkFor = async (page, ms, key, keys = 'w') => {
  let max = 0;
  await page.keyboard.down(keys);
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { await page.waitForTimeout(80); max = Math.max(max, await openOf(page, key)); }
  await page.keyboard.up(keys);
  return max;
};

try {
  const page = await open(houseBytes(), 'house.ifc');
  const doors = await startWalk(page);
  ok(doors.length >= 3, 'Walk measures the house\'s doors', doors.length + ' doors; ops ' + [...new Set(doors.map((d) => d.op || '(none)'))].join(', '));
  if (explore) { console.log(JSON.stringify(doors, null, 1)); await browser.close(); process.exit(0); }
  const swing = doors.filter((d) => /^SINGLE_SWING/.test(d.op) && d.y0 < 3.2).sort((a, b) => a.y0 - b.y0)[0];
  ok(!!swing, 'a single swing door to walk through', swing && swing.op);
  const focus = () => page.focus('[data-canvas]').catch(() => {});

  // 1. Walk at a closed swing door: it opens, you pass, it shuts behind you
  await stand(page, swing, 2.6);
  await focus();
  ok(await openOf(page, swing.key) === 0, 'the door starts shut');
  let max1 = await walkFor(page, 3600, swing.key);
  let at = await eyeAt(page, swing);
  // a busy machine draws few frames and a step is capped per frame: hold W on (a door that stops you still fails after 15 s)
  for (let i = 0; i < 10 && at.along >= -0.15; i++) { max1 = Math.max(max1, await walkFor(page, 1200, swing.key)); at = await eyeAt(page, swing); }
  ok(max1 > 0.8, 'walking up to it, the door swings (opening reached ' + max1.toFixed(2) + ')');
  ok(at.along < -0.15, 'with Stop at walls on you passed through the doorway', 'along ' + at.along.toFixed(2) + ' m');
  await shot(page, '1-passed');
  await stand(page, swing, 1.3);   // a picture of the leaf part way open
  await page.evaluate(`${V}.walkDoors.manual.add(${swing.key}); ${V}.walkLoop()`);
  await page.waitForTimeout(260);
  await shot(page, '1-opening');
  await stand(page, swing, 4);
  await page.evaluate(`${V}.walkLoop()`);
  await page.waitForTimeout(1800);
  await stand(page, swing, -3.2, 1);   // behind it, well over 2 m away: it shuts
  await page.evaluate(`${V}.walkLoop()`);
  await page.waitForTimeout(2200);
  ok(await openOf(page, swing.key) === 0 && await page.evaluate(`${V}.walkDoors.proxies.size`) === 0, 'it shut behind you (no moving copy left)');

  // 3. Doors open by themselves off: the door stops you; F opens it
  await page.evaluate(`document.querySelector('[data-walk-doors]').click()`);
  ok(await page.evaluate(`${V}.walk.o.doors`) === false, 'untick Doors open by themselves: Walk has it off');
  await stand(page, swing, 2.6);
  await focus();
  const max3 = await walkFor(page, 3200, swing.key);
  const at3 = await eyeAt(page, swing);
  ok(max3 === 0 && at3.along > 0.05, 'with it off the door stays shut and stops you', 'along ' + at3.along.toFixed(2) + ' m');
  await stand(page, swing, 1.2);
  await focus();
  await page.keyboard.press('f');
  await page.waitForTimeout(900);
  ok(await openOf(page, swing.key) > 0.9, 'F opens the door in front of you');
  await page.evaluate(`document.querySelector('[data-walk-doors]').click()`);

  // 5. Esc: every door is where it was; nothing changed in the file; undo has no step
  const before = await page.evaluate(`(() => ({ saved: document.querySelector('[data-status]')?.textContent, undo: [...document.querySelectorAll('[data-undo], [data-toolbar] [data-act="undo"]')].map((b) => b.disabled) }))()`);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  const after = await page.evaluate(`(() => { const v = ${V}; return { walking: !!v.walk, doors: !!v.walkDoors, plain: v.vis.plain, proxied: v.vis.proxied.size, same: v.meshes.every((m) => m.geometry.index.array === m.userData.batch.indices), strays: v.scene.children.filter((c) => c.type === 'Group' && c.children.some((x) => x.userData.walkDoor)).length, undo: [...document.querySelectorAll('[data-undo], [data-toolbar] [data-act="undo"]')].map((b) => b.disabled) }; })()`);
  ok(!after.walking && !after.doors && after.plain && after.proxied === 0 && after.strays === 0, 'Esc: Walk is off, no moving copy, nothing hidden');
  ok(after.same, 'every batch draws from its original index buffer (each door is exactly where the file has it)');
  ok(JSON.stringify(before.undo) === JSON.stringify(after.undo), 'Undo has no new step', JSON.stringify(after.undo));
  await shot(page, '5-after-esc');

  // 7. Stop at walls off: you pass; the door still opens for the look
  await startWalk(page);
  await page.evaluate(`document.querySelector('[data-walk-collide]').click()`);
  await stand(page, swing, 2.6);
  await focus();
  const max7 = await walkFor(page, 3600, swing.key);
  const at7 = await eyeAt(page, swing);
  ok(max7 > 0.8 && at7.along < -0.15, 'Stop at walls off: you pass and the door still opens', 'opening ' + max7.toFixed(2) + ', along ' + at7.along.toFixed(2));
  await page.keyboard.press('Escape');
  await page.close();

  // 2. other kinds: a slider slides, a double door opens both leaves, a door with no operation type fades
  const p2 = await open(houseBytes(), 'house.ifc');
  const all = await startWalk(p2);
  for (const [kind, re] of [['slide', /^SLIDING|DOUBLE_DOOR_SLIDING/], ['double', /^DOUBLE_DOOR_(SINGLE|DOUBLE)_SWING/], ['fade', /^$|NOTDEFINED/]]) {
    const d = all.find((x) => re.test(x.op || ''));
    if (!d) { console.log('  note no ' + kind + ' door in the sample house: ' + [...new Set(all.map((x) => x.op || '(none)'))].join(', ')); continue; }
    await stand(p2, d, 1.0);
    await p2.evaluate(`${V}.walkDoors.manual.add(${d.key}); ${V}.walkLoop()`);
    await p2.waitForTimeout(1200);
    const info = await p2.evaluate(`(() => { const p = ${V}.walkDoors.proxies.get(${d.key}); return p && { open: p.open, kind: p.motion.kind, leaves: p.groups.length, pos: p.groups.map((g) => [g.group.position.x, g.group.position.z, g.group.rotation.y]), op: p.groups.map((g) => g.mesh.material.opacity) }; })()`);
    ok(info && info.open > 0.9 && info.kind === kind, kind + ': ' + d.op + ' → ' + (info && info.kind), JSON.stringify(info));
    if (kind === 'fade') ok(info.op[0] < 0.4, 'the fading door is see-through', String(info.op[0]));
    await shot(p2, '2-' + kind);
  }
  await p2.keyboard.press('Escape');
  await p2.close();

  // 4. a Locked door stays shut and stops you
  const lockId = swing.key;   // express id of the same door (first model, key base 0)
  const p4 = await open(houseBytes([lockId]), 'house-locked.ifc');
  const d4 = await startWalk(p4);
  const locked = d4.find((d) => d.key === lockId);
  ok(locked && locked.locked === true, 'the door with Locked = true is read as locked', JSON.stringify(locked && locked.locked));
  await stand(p4, locked, 2.6);
  await p4.focus('[data-canvas]').catch(() => {});
  let max4 = await walkFor(p4, 3600, lockId);
  let at4 = await eyeAt(p4, locked);
  // as above: on a busy machine the walker may not be at the door yet (F reaches 1.5 m)
  for (let i = 0; i < 10 && at4.along > 1; i++) { max4 = Math.max(max4, await walkFor(p4, 1200, lockId)); at4 = await eyeAt(p4, locked); }
  ok(max4 === 0 && at4.along > 0.05, 'a locked door stays shut and stops you', 'along ' + at4.along.toFixed(2) + ' m');
  await p4.keyboard.press('f');
  await p4.waitForTimeout(600);
  ok(await openOf(p4, lockId) === 0 && /locked/i.test(await p4.textContent('[data-status]')), 'F on it says it is locked and it stays shut', await p4.textContent('[data-status]'));
  await shot(p4, '4-locked');
  await p4.close();

  const real = problems.filter((m) => !/status of 429/.test(m));
  ok(!real.length, 'no console errors', real.join(' | '));
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
