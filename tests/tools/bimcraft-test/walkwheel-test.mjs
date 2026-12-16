/* SPDX-License-Identifier: Apache-2.0 */
// module: run by bin/test-bimcraft.mjs
/** walkwheel-test.mjs: the mouse wheel and trackpad in Walk (GH.3):  node bin/test-bimcraft.mjs --walkwheel */
import fs from 'node:fs';
import path from 'node:path';

export async function walkWheelMode({ APP }) {
  let pass = 0, bad = 0;
  const ok = (c, m, d = '') => { if (c) pass++; else bad++; console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && d !== '' ? ' (' + d + ')' : '')); };
  const near = (a, b, e = 1e-9) => Math.abs(a - b) < e;
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) };
  const W = await import(path.join(APP, 'walk-wheel.js'));
  const px = (deltaY, more = {}) => W.wheelPixels({ deltaY, deltaX: 0, deltaMode: 0, ...more });

  ok(px(100) === 100 && px(-100) === -100, 'a mouse notch in pixels');
  ok(px(3, { deltaMode: 1 }) === 99, 'three lines are about a notch', px(3, { deltaMode: 1 }));
  ok(px(1, { deltaMode: 2 }) === 100, 'a page');
  ok(px(2.5) === 2.5, 'a trackpad delta stays small');
  ok(px(5000) === 150 && px(-5000) === -150, 'one event is limited');
  ok(px(4, { ctrlKey: true }) === 40, 'a pinch is weighed ×10');
  ok(px(0, { deltaX: 100 }) === 0 && px(0, { deltaX: 100, shiftKey: true }) === 100, 'sideways counts only as Shift+wheel');

  ok(near(W.rollFor(-100), 0.5) && near(W.rollFor(100), -0.5), 'away from you walks forward, half a metre a notch');
  ok(near(W.rollFor(-100, 2), 1), 'the input profile speed applies');
  let swipe = 0;
  for (let i = 0; i < 50; i++) swipe = W.addRoll(swipe, W.rollFor(px(-8)));
  ok(near(swipe, 2, 1e-6), '50 small trackpad events = 2 m', swipe);
  ok(W.addRoll(2.9, 0.5) === 3 && W.addRoll(-2.9, -0.5) === -3, 'the distance waiting is limited');
  ok(near(W.addRoll(2, -0.5), -0.5), 'turning back drops what was left');

  for (const dt of [1 / 60, 0.05]) {
    let left = -3, walked = 0, frames = 0, most = 0;
    while (left && frames < 1000) { const d = W.rollTake(left, dt); left -= d; walked += d; frames++; most = Math.max(most, Math.abs(d)); }
    ok(left === 0 && near(walked, -3, 1e-6), 'the glide walks the whole distance and ends (dt ' + dt.toFixed(3) + ', ' + frames + ' frames)');
    ok(most <= 0.3 + 1e-9, 'never more than 0.3 m in a frame', most);
  }

  const inFov = W.zoomedFov(45, -100), outFov = W.zoomedFov(45, 100);
  ok(inFov < 45 && outFov > 45, 'wheel away narrows the view, toward widens it');
  ok(near(W.zoomedFov(inFov, 100), 45, 1e-9), 'back again is exactly the start');
  let f = 45; for (let i = 0; i < 200; i++) f = W.zoomedFov(f, -150);
  ok(near(f, 10), 'zoom in stops at 10°', f);
  for (let i = 0; i < 400; i++) f = W.zoomedFov(f, 150);
  ok(near(f, 90), 'zoom out stops at 90°', f);
  ok(W.zoomedFov(110, -10) < 110 && W.zoomedFov(110, 100) === 110, 'a wider saved view is not snapped');

  ok(W.wheelMode() === 'move', 'Move to start');
  W.setWheelMode('zoom');
  ok(W.wheelMode() === 'zoom' && store.get(W.KEY) === 'zoom', 'Zoom is stored');
  const again = await import(path.join(APP, 'walk-wheel.js') + '?reload');
  ok(again.wheelMode() === 'zoom', 'and read back by a fresh page');
  ok(W.setWheelMode('nonsense') === 'move', 'anything else is Move');

  const en = JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8'));
  const flat = JSON.stringify(en);
  for (const k of ['walk.wheel', 'walk.wheel.move', 'walk.wheel.zoom', 'walk.wheel.move.title', 'walk.wheel.zoom.title', 'walk.wheel.move.said', 'walk.wheel.zoom.said']) ok(flat.split('"' + k + '":').length === 3, 'en.json has ' + k + ' with its note');

  console.log(pass + ' passed, ' + bad + ' failed');
  return bad ? 1 : 0;
}
