#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** LR.8: the land book in a Studio Live session. Land items made at the same moment all stay, the first ones too, each person's get
 *  numbers of their own, and undo takes away one's own item only. Three windows (CivilCraft's Project, its adapter and the real
 *  LiveClient) on a small stand-in for the session server that judges an edit by the server's rules (role, exists, deleted, changed).
 *  The Land records add-on is not in this repository: land() makes an item the way it does, in state.land with the book's counter.
 *  Run: node bin/test-civilcraft-live-land.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft/dev');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; if (m && spec !== 'three') return { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true }; return next(spec, ctx); } });
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
const { Project } = await mod('project.js');
const { createLive, ID_BLOCK } = await mod('live.js');
const { LiveClient, pack, unpack } = await mod('live-client.js');
const { emptyBook, newWalk } = await mod('landbook.js');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.log('FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

// ---- the session: one order for all edits, everyone gets every commit; edits wait while `hold` is on, so that they are made "at the same moment"
function session() {
  const S = { q: 0, next: 1, conns: [], keys: new Map(), props: new Map(), hold: false, queue: [], snapshot: null };
  const judge = (c, touched) => {
    for (const t of touched) {
      const k = S.keys.get(t.k);
      if (t.m === 'c' ? k && !k.gone : k?.gone) return { reason: t.m === 'c' ? 'exists' : 'deleted', by: k.by };
      if (t.m === 'p' && t.r !== undefined && t.f && (S.props.get(t.k + '\0' + t.f)?.[0] || 0) !== t.r) return { reason: 'changed', by: S.props.get(t.k + '\0' + t.f)?.[1] || 0 };
      if ((t.m === 's' || t.m === 'r') && t.r !== undefined && (k?.q || 0) !== t.r) return { reason: 'changed', by: k?.by || 0 };
    }
    return null;
  };
  const decide = (x, m) => {
    const no = judge(x.c, m.b.touched);
    if (no) return x.send({ t: 'refuse', n: m.n, b: { n: m.n, ...no } });
    S.q++;
    for (const t of m.b.touched) {
      if (t.m === 'r') continue;
      S.keys.set(t.k, { q: S.q, by: x.c, gone: t.m === 'd' });
      if (t.m === 'p' && t.f) S.props.set(t.k + '\0' + t.f, [S.q, x.c]);
      if (t.m === 'c') for (const k of [...S.props.keys()]) if (k.startsWith(t.k + '\0')) S.props.delete(k);
    }
    for (const y of S.conns) y.send({ t: 'commit', q: S.q, b: { c: x.c, n: m.n, label: m.b.label, ops: m.b.ops, touched: m.b.touched } });
  };
  S.release = () => { S.hold = false; for (const [x, m] of S.queue.splice(0)) decide(x, m); };
  S.transport = (h) => {
    const x = { c: 0, send: (env) => h.message(pack(env)) };
    Promise.resolve().then(h.open);
    return {
      close() { S.conns = S.conns.filter((y) => y !== x); },
      send(bytes) {
        const m = unpack(bytes);
        if (m.t === 'hello') {
          x.c = S.next++;
          const role = m.b.role === 'host' ? 'host' : 'editor';
          const data = role === 'host' ? null : S.snapshot();
          x.send({ t: 'welcome', q: S.q, b: { c: x.c, role, prefix: 'p' + x.c, token: '', session: 's', peers: [], catchup: data ? 'snapshot' : 'none' } });
          S.conns.push(x);
          if (data) x.send({ t: 'snap', q: S.q, b: { i: 0, of: 1, data } });
        } else if (m.t === 'edit') { if (S.hold) S.queue.push([x, m]); else decide(x, m); }
      },
    };
  };
  return S;
}
const tick = () => new Promise((r) => setTimeout(r, 15));
async function join(S, name, role, { p = new Project(), old = false } = {}) {
  const live = createLive(() => p), refused = [], skipped = [];
  const c = new LiveClient({ transport: S.transport, adapter: live, name, role, secure: false, schedule: (f) => setTimeout(f, 0) });
  c.on('refused', (r) => refused.push(r.reason)); c.on('undo-skipped', (r) => skipped.push(r.reason));
  live.bind(c);
  // a host of an older version sends the project without a book
  if (role === 'host') S.snapshot = () => { if (!old) return live.snapshot(); const s = unpack(live.snapshot()), st = JSON.parse(s.state); delete st.land; return pack({ ...s, state: JSON.stringify(st) }); };
  c.connect(); await tick(); await tick();
  return { p, live, c, refused, skipped };
}
/** An item made as the add-on makes it: the book when there is none, the number from the book's counter. */
const land = (w, list, prefix, item) => { let id; w.p.change('land', (s) => { s.land ||= emptyBook(); id = prefix + s.land.seq++; s.land[list].push({ id, ...item }); }); return id; };
const names = (w, list = 'records') => (w.p.state.land?.[list] || []).map((x) => x.ref || x.name).sort().join(',');
const same = (...ws) => ws.every((w) => w.live.hash() === ws[0].live.hash());
const stop = (...ws) => { for (const w of ws) { w.live.unbind(); w.c.leave(); } };

// 1. the first land items of a project, made at the same moment by three people
{
  const S = session();
  const a = await join(S, 'Ana', 'host'), b = await join(S, 'Ben'), c = await join(S, 'Cleo');
  ok(a.c.status === 'live' && b.c.status === 'live' && c.c.status === 'live', 'three windows in one session', [a.c.status, b.c.status, c.c.status]);
  ok(!a.p.dirty && !a.p.undoStack.length && !('land' in a.p.toJSON()), 'starting a session changes nothing in the host\'s file');
  S.hold = true;
  const ia = land(a, 'records', 'lr', { ref: 'office' }), ib = land(b, 'records', 'lr', { ref: 'phone' });
  const walk = land(c, 'walks', 'lw', { ...newWalk({ name: 'walk' }), points: [{ n: 1, lat: 1, lon: 2 }] });
  S.release(); await tick();
  for (const [w, who] of [[a, 'host'], [b, 'second'], [c, 'third']]) ok(names(w) === 'office,phone' && names(w, 'walks') === 'walk', 'both first records and the walk are in the ' + who + ' window', [names(w), names(w, 'walks')]);
  ok(same(a, b, c), 'the three windows hold the same project');
  ok(![a, b, c].some((w) => w.refused.length), 'nobody\'s item is refused', [a.refused, b.refused, c.refused]);
  ok(ia !== ib && ia === 'lr' + (ID_BLOCK + 1) && ib === 'lr' + (2 * ID_BLOCK + 1) && walk === 'lw' + (3 * ID_BLOCK + 1), 'each person\'s items are numbered in their own range', [ia, ib, walk]);
  ok(JSON.stringify(a.p.toJSON().land.records.map((r) => r.ref).sort()) === '["office","phone"]', 'and the host saves both');

  // 2. again, now that there are items: the same kind of item at the same moment
  S.hold = true;
  const i2 = land(a, 'records', 'lr', { ref: 'office 2' }), j2 = land(b, 'records', 'lr', { ref: 'phone 2' });
  S.release(); await tick();
  ok(i2 !== j2 && names(a) === 'office,office 2,phone,phone 2' && same(a, b, c), 'two more at the same moment both stay', [i2, j2, names(a), names(b), names(c)]);
  ok(![a, b, c].some((w) => w.refused.length), 'none refused', [a.refused, b.refused, c.refused]);

  // 3. the walk grows in one window while the office writes records in another
  S.hold = true;
  c.p.change('corner', (s) => { s.land.walks[0].points.push({ n: 2, lat: 1.1, lon: 2.1 }); });
  land(a, 'records', 'lr', { ref: 'office 3' });
  S.release(); await tick();
  ok(a.p.state.land.walks[0].points.length === 2 && names(c).includes('office 3') && same(a, b, c), 'a corner marked and a record written at the same moment both stay');

  // 4. the counter after the add-on's cleaning (it counts on from the highest number there is, somebody else's)
  a.p.change('cleaned', (s) => { s.land.seq = 3 * ID_BLOCK + 2; s.land.place = 'here'; });
  ok(land(a, 'records', 'lr', { ref: 'office 4' }) === 'lr' + (ID_BLOCK + 4), 'a counter that left the person\'s range comes back to it', a.p.state.land.seq);
  stop(a, b, c);
  ok(a.p.state.land.seq === 3 * ID_BLOCK + 2, 'after the session the counter is past every number', a.p.state.land.seq);
}

// 5. undo: one's own item, never the others'
{
  const S = session();
  const a = await join(S, 'Ana', 'host'), b = await join(S, 'Ben');
  land(a, 'records', 'lr', { ref: 'first' }); await tick();
  land(b, 'records', 'lr', { ref: 'second' }); await tick();
  a.p.undo(); await tick();
  ok(names(a) === 'second' && names(b) === 'second', 'undoing the first land item leaves the other person\'s', [names(a), names(b)]);
  ok(!a.skipped.length && same(a, b), 'and is not refused', a.skipped);
  a.p.redo(); await tick();
  ok(names(a) === 'first,second' && names(b) === 'first,second' && same(a, b), 'redo brings it back', [names(a), names(b)]);
  b.p.undo(); await tick();
  a.p.undo(); await tick();
  ok(names(a) === '' && names(b) === '' && same(a, b), 'both undone: no items', [names(a), names(b)]);
  stop(a, b);
  ok(!a.p.state.land && !b.p.state.land, 'and after the session no land book, as before it');
}

// 6. a project that has land items already: the numbers in the file stay, the others get them, new ones do not meet
{
  const S = session(), p = new Project();
  p.change('land', (s) => { s.land = { ...emptyBook(), seq: 3, records: [{ id: 'lr1', ref: 'one' }, { id: 'lr2', ref: 'two' }] }; });
  const a = await join(S, 'Ana', 'host', { p }), b = await join(S, 'Ben');
  ok(names(b) === 'one,two', 'the host\'s records come with the project', names(b));
  ok(JSON.parse(unpack(a.live.snapshot()).state).land.seq === 3, 'the project sent carries the counter of the file, not the host\'s own', JSON.parse(unpack(a.live.snapshot()).state).land.seq);
  const got = []; const send = b.c.localChange.bind(b.c); b.c.localChange = (st, ...r) => { got.push(...st.ops); return send(st, ...r); };
  land(b, 'records', 'lr', { ref: 'three' }); await tick();
  ok(names(a) === 'one,three,two' && !got.some((o) => o.path && o.path[2] === 'seq'), 'an item goes out without the counter', got);
  stop(a, b);
}

// 7. a host of an older version sends no book: the first item is the whole book, as it was, with a counter the older window can go on from
{
  const S = session();
  const a = await join(S, 'Ana', 'host', { old: true }), b = await join(S, 'Ben');
  ok(!b.p.state.land, 'no book came with the project');
  const got = []; const send = b.c.localChange.bind(b.c); b.c.localChange = (st, ...r) => { got.push(...st.ops); return send(st, ...r); };
  land(b, 'records', 'lr', { ref: 'one' }); await tick();
  const op = got.find((o) => o.path && o.path[1] === 'land');
  ok(op && op.o === 'put' && op.path.length === 2 && op.v.records.length === 1 && op.v.seq === 2, 'the first item goes as the whole book', op);
  ok(names(a) === 'one' && names(b) === 'one' && same(a, b), 'and arrives', [names(a), names(b)]);
  stop(a, b);
}
console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
