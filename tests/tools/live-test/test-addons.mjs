#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-addons.mjs — add-ons over TeamWork (FX.1331; docs/LIVE-PROTOCOL.md § 4.9): api.live (addons.js liveHost) on real
 * LiveClients against the Rust session server: shared state, messages (to all and to one), the session table, the host's
 * switch, viewers, size and rate caps, and the same-version rule.
 *
 *   (cd server && cargo build --release) && node tools/live-test/test-addons.mjs
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import readline from 'node:readline';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { LiveClient, webSocketTransport } from '../../public_html/assets/scripts/live-client.js';
import { liveHost } from '../../public_html/assets/scripts/addons.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const TOKEN = 'ad-' + Math.random().toString(36).slice(2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(cond, what, ms = 4000) { const t0 = Date.now(); while (!cond()) { if (Date.now() - t0 > ms) throw new Error('timed out: ' + what); await sleep(5); } }
let pass = 0;
const ok = (c, what) => { assert.ok(c, what); pass++; };

const adapter = () => ({ app: 'cadcraft', schema: 1, onLocalChange() {}, invert: () => [], apply() {}, touched: () => [], load() {}, snapshot: () => new Uint8Array(0) });
const p = spawn(path.join(here, 'server/target/release/live-server'), ['--bind', '127.0.0.1:0', '--app', 'cadcraft', '--auto-approve', '--plain', '--token', TOKEN], { stdio: ['pipe', 'pipe', 'inherit'] });
const clients = [];
try {
  const { addr } = JSON.parse(await new Promise((r) => readline.createInterface({ input: p.stdout }).once('line', r)));
  /** One "window": its client and an api.live for an add-on of this version. */
  const open = async (name, version = '1.0.0') => {
    const c = new LiveClient(Object.assign({ transport: webSocketTransport(`ws://${addr}/live`), adapter: adapter(), name, secure: false }, name === 'H' ? { role: 'host', token: TOKEN } : {}));
    const host = { client: c, on: () => () => {} };
    const e = { id: 'game-x', manifest: { version }, cleanups: [] };
    const api = liveHost(e, () => host);
    const got = [], data = [], refused = [];
    api.on('message', (m) => got.push(m)); api.on('data', (d) => data.push(d)); api.on('refused', (r) => refused.push(r));
    clients.push(c);
    c.connect();
    await until(() => c.status === 'live', name + ' live');
    return { c, api, got, data, refused, e };
  };
  const H = await open('H'), A = await open('A'), B = await open('B'), OLD = await open('OLD', '0.9.0');

  ok(A.api.status().session && A.api.status().canSend && A.api.status().messages, 'status in a session');
  // shared state: newest wins, seen by the same version only
  ok(A.api.state.set({ x: 1 }), 'set'); A.api.state.set({ x: 2 }); OLD.api.state.set({ x: 9 });
  await until(() => B.api.players().some((q) => q.name === 'A' && q.state && q.state.x === 2), 'B sees A');
  await until(() => B.api.players().some((q) => q.name === 'OLD' && q.version === '0.9.0'), 'B sees OLD');
  const old = B.api.players().find((q) => q.name === 'OLD');
  ok(old.same === false && old.state === null, 'another version: listed, its state withheld');
  // messages: everyone (sender too), in one order; to one person
  A.api.send('one'); B.api.send('two');
  await until(() => H.got.length === 2 && A.got.length === 2 && B.got.length === 2, 'broadcast');
  ok(JSON.stringify(H.got.map((m) => m.data)) === JSON.stringify(A.got.map((m) => m.data)) && JSON.stringify(A.got.map((m) => m.data)) === JSON.stringify(B.got.map((m) => m.data)), 'same order everywhere');
  H.api.send({ hand: ['QS'] }, { to: A.c.c });
  await until(() => A.got.length === 3 && H.got.length === 3, 'private');
  await sleep(150);
  ok(B.got.length === 2 && A.got[2].private && A.got[2].data.hand[0] === 'QS', 'a private message reaches one person');
  ok(OLD.got.length === 0, 'another version hears nothing');
  // the table: written, seen by a late joiner, compare-and-set
  ok(H.api.data.set('turn', 1), 'data set');
  await until(() => B.api.data.get('turn'), 'B reads');
  const late = await open('C');
  ok(late.api.data.get('turn') && late.api.data.get('turn').value === 1, 'a late joiner gets the table');
  const rev = B.api.data.get('turn').rev;
  A.api.data.set('turn', 2, { rev }); await until(() => B.api.data.get('turn').value === 2, 'A wrote');
  B.api.data.set('turn', 3, { rev }); await until(() => B.refused.length === 1, 'stale write');
  ok(B.refused[0].reason === 'rev' && B.api.data.get('turn').value === 2, 'a stale write is refused');
  OLD.api.data.set('turn', 7); await until(() => OLD.refused.length === 1, 'old version write');
  ok(OLD.refused[0].reason === 'version', 'another version cannot write the table');
  // size caps
  ok(!A.api.state.set({ big: 'x'.repeat(3000) }), 'state over 2 KB refused');
  ok(!A.api.send('x'.repeat(9000)), 'message over 8 KB refused');
  A.c.send({ t: 'addon', b: { id: 'game-x', v: '1.0.0', d: 'x'.repeat(9000) } });
  await until(() => A.refused.some((r) => r.reason === 'size'), 'server size cap');
  ok(true, 'the server refuses an oversize message itself');
  // rate cap
  for (let i = 0; i < 90; i++) B.api.send(i);
  await until(() => B.refused.some((r) => r.reason === 'rate'), 'rate');
  ok(H.got.length < 2 + 1 + 70, 'the rate cap holds');
  // a viewer watches only
  H.c.send({ t: 'role', b: { c: late.c.c, role: 'viewer' } });
  await until(() => late.c.role === 'viewer', 'viewer');
  ok(!late.api.send('no') && !late.api.state.set({ x: 1 }) && !late.api.status().canSend, 'a viewer cannot send');
  // the host's switch
  A.c.setAddons(false); await sleep(100);
  ok(B.api.status().on, 'only the host can switch add-ons off');
  H.c.setAddons(false);
  await until(() => !B.api.status().on && !A.api.status().on, 'off');
  ok(!A.api.send('no') && !A.api.state.set({ x: 3 }), 'off: nothing sends');
  await until(() => B.api.players().every((q) => q.state === null), 'state withdrawn');
  ok(true, 'off: shared state is withdrawn from everyone');
  const heard = H.got.length;
  A.c.send({ t: 'addon', b: { id: 'game-x', v: '1.0.0', d: 'forced' } });
  await until(() => A.refused.some((r) => r.reason === 'off'), 'server holds the switch');
  ok(H.got.length === heard, 'off: the server delivers nothing');
  H.c.setAddons(true);
  await until(() => A.api.status().on, 'on again');
  A.api.state.set({ x: 4 });
  await until(() => B.api.players().some((q) => q.name === 'A' && q.state && q.state.x === 4), 'on again: state flows');
  ok(true, 'on again');
  // switching the add-on off takes its state away
  for (const fn of A.e.cleanups) fn();
  await until(() => B.api.players().find((q) => q.name === 'A').state === null, 'cleanup');
  ok(true, 'cleanup removes my state');
  console.log(`add-ons over TeamWork: ${pass} passed`);
} finally {
  for (const c of clients) c.leave();
  p.kill();
}
process.exit(0);
