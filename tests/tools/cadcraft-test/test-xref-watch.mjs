#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** MW.584: change check of linked files and the lock reading. Node only: node tools/cadcraft-test/test-xref-watch.mjs [--build dev] */
import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const bi = process.argv.indexOf('--build');
const APP = path.join(ROOT, 'public_html/assets/apps/cadcraft', bi > 0 ? process.argv[bi + 1] : 'dev');
const { XrefWatch } = await import(pathToFileURL(path.join(APP, 'xref-watch.js')).href);
const { encodeLock, makeLock } = await import(pathToFileURL(path.join(APP, 'drawing-lock.js')).href);
const { encodeDwl2 } = await import(pathToFileURL(path.join(APP, 'foreign-lock.js')).href);
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };

const NOW = Date.parse('2026-12-10T09:30:00Z');
const files = new Map(), writes = [];   // fake file host: path → { mtime, size } or text
const statOf = async (r) => { if (r.broken) throw new Error('denied'); return files.get(r.path || r.handle) || null; };
const lockIo = { read: async (p) => (files.has('T:' + p) ? files.get('T:' + p) : null), write: () => { writes.push('write'); }, create: () => { writes.push('create'); }, remove: () => { writes.push('remove'); } };
const me = { id: 'me-copy', session: 's1', who: 'Me', computer: 'X' };
const w = new XrefWatch({ statOf, lockIo, me, now: () => NOW });

files.set('/p/B.dwg', { mtime: 1000, size: 50 }); files.set('/p/C.dwg', { mtime: 1000, size: 50 });
w.track('B', { base: { mtime: 1000, size: 50 }, path: '/p/B.dwg' });
w.track('C', { base: { mtime: 1000, size: 50 }, handle: '/p/C.dwg' });
w.track('D', { base: { mtime: 1000, size: 50 } });   // picked without a handle
w.track('E', { base: { mtime: 1000, size: 50 }, path: '/p/E.dwg' });
let res = Object.fromEntries((await w.check()).map((x) => [x.name, x.state]));
ok(res.B === 'same' && res.C === 'same', 'not changed');
ok(res.D === 'cannot', 'no handle: cannot check');
ok(res.E === 'gone', 'file gone');
ok(w.canCheck('B') && !w.canCheck('D'), 'canCheck');
files.set('/p/B.dwg', { mtime: 2000, size: 50 });   // by time
files.set('/p/C.dwg', { mtime: 1000, size: 60 });   // by size
res = Object.fromEntries((await w.check()).map((x) => [x.name, x.state]));
ok(res.B === 'changed' && res.C === 'changed', 'changed by time and by size');
let r1 = await w.check();
ok(w.fresh(r1).join() === 'B,C', 'note names both once');
ok(w.fresh(await w.check()).length === 0, 'note not repeated for the same change');
w.later('B');
res = Object.fromEntries((await w.check()).map((x) => [x.name, x.state]));
ok(res.B === 'quiet' && res.C === 'changed', 'Later quiets that file only');
files.set('/p/B.dwg', { mtime: 3000, size: 50 });
res = Object.fromEntries((await w.check()).map((x) => [x.name, x.state]));
ok(res.B === 'changed', 'Later ends when it changes again');
ok(w.fresh(await w.check()).join() === 'B', 'told again after a new change');
w.rebase('B', { mtime: 3000, size: 50 });
res = Object.fromEntries((await w.check()).map((x) => [x.name, x.state]));
ok(res.B === 'same', 'reload clears Changed');
w.track('F', { base: { mtime: 1, size: 1 }, path: '/p/F.dwg' }); w.recs.get('F').broken = true;
ok((await w.check()).find((x) => x.name === 'F').state === 'error', 'a file that cannot be asked is an error, not a change');

// locks
const lp = '/p/B.dwg.cclock';
ok((await w.lockOf('B')).state === 'none', 'no lock');
files.set('T:' + lp, encodeLock(makeLock('/p/B.dwg', { id: 'other', who: 'Ada Park', computer: 'DRAFT-07' }, NOW - 60000, null)));
let l = await w.lockOf('B');
ok(l.state === 'other' && l.who === 'Ada Park' && l.computer === 'DRAFT-07', 'open by someone: ' + JSON.stringify(l));
files.set('T:' + lp, encodeLock(makeLock('/p/B.dwg', { id: 'other', who: 'Ada Park', computer: 'DRAFT-07' }, NOW - 3600000, null)));
ok((await w.lockOf('B')).state === 'stale', 'stale lock');
files.set('T:' + lp, encodeLock(makeLock('/p/B.dwg', me, NOW - 1000, null)));
ok((await w.lockOf('B')).state === 'mine', 'mine');
files.set('T:' + lp, '{not json');
ok((await w.lockOf('B')).state === 'unreadable', 'unreadable');
files.delete('T:' + lp);
files.set('T:/p/B.dwl2', encodeDwl2({ user: 'Bo', computer: 'PC-2', when: NOW - 1000, app: 'Other' }));
l = await w.lockOf('B');
ok(l.state === 'foreign' && l.who === 'Bo' && l.computer === 'PC-2', 'foreign .dwl2: ' + JSON.stringify(l));
files.set('T:/p/B.dwl2', encodeDwl2({ user: 'Me', computer: 'X', when: NOW, app: 'CadCraft' }));
ok((await w.lockOf('B')).state === 'none', 'our own pair is not "someone else"');
ok(writes.length === 0, 'no lock was written, created or removed');
const w2 = new XrefWatch({ statOf, me });
w2.track('B', { base: { mtime: 1, size: 1 }, path: '/p/B.dwg' });
ok((await w2.lockOf('B')).state === 'unknown', 'no way to read locks: unknown');
console.log(`xref-watch: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
