/* SPDX-License-Identifier: Apache-2.0 */
/** title-block-test.mjs: MW.1029 title block words fitted to their cells, the logo, revision rows, the library. DOM-free: node tools/bimcraft-test/title-block-test.mjs */
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/bimcraft/dev');
const T = await import(path.join(APP, 'title-block.js'));
const F = await import(path.join(APP, 'sheet-formats.js'));
let good = 0, bad = 0;
const ok = (c, m, d = '') => { if (c) good++; else bad++; console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && d !== '' ? ' ' + JSON.stringify(d) : '')); };
const PNG = 'data:image/png;base64,iVBORw0KGgo' + 'A'.repeat(200), JPG = 'data:image/jpeg;base64,/9j/' + 'A'.repeat(200);
const logo = { image: PNG, w: 200, h: 100 };
const textOf = (items, s) => items.find((i) => i.t === 'text' && i.s.startsWith(s));
const col = (extra = {}) => ({ name: 'Col', place: 'right', size: 40, fields: [{ key: 'client', label: 'Client', size: 'normal' }, { key: 'drawn', label: 'Drawn', size: 'large' }], ...extra });
const base = { PW: 420, PH: 297, margin: 10, number: 'A-101', title: 'Plan', project: 'P', date: '2026-12-17' };

// ---- fitText
let f = T.fitText('abc', 50, 8);
ok(!f.cut && f.s === 'abc' && f.size === 8, 'short words as they were');
const n10 = T.fitText('x'.repeat(10), 36, 8), n30 = T.fitText('x'.repeat(30), 36, 8), n200 = T.fitText('x'.repeat(200), 36, 8);
ok(n10.size === 8 && n30.size < 8 && n30.size >= 4.8 && !n30.cut, '30 characters: smaller, not cut', n30);
ok(n200.cut && n200.size === 4.8 && n200.s.endsWith('…') && n200.s.length * 4.8 * 25.4 / 72 * 0.52 <= 36 + 0.01, '200 characters: 60 % and cut with an ellipsis', n200);
// ---- values that fit draw as before
// the title block as it was before this row (fixtures/title-block-before.js is a copy of the file as it was)
let OLD = null;
try {
  const before = path.join(ROOT, 'tools/bimcraft-test/fixtures/title-block-before.js');
  const src = fs.readFileSync(before, 'utf8').replace("'./title-svg.js'", JSON.stringify(path.join(APP, 'title-svg.js')));
  const tmp = path.join(os.tmpdir(), 'mw1029', 'title-block-old-abs.mjs'); fs.writeFileSync(tmp, src); OLD = await import('file://' + tmp);
} catch (e) { OLD = null; }
if (OLD) {
  const a = { ...base, fields: { client: 'ACME', drawn: 'JD' } };
  for (const tb of [null, { name: 's', place: 'bottom', size: 18, fields: [{ key: 'client', label: 'Client' }] }, col({ size: 70 })])
    ok(JSON.stringify(OLD.titleBlockItems(tb, a)) === JSON.stringify({ items: T.titleBlockItems(tb, a).items, room: T.titleBlockItems(tb, a).room }), 'short values: same items and room as before for ' + (tb?.place || 'built-in'));
} else ok(false, 'old copy of title-block.js missing in /tmp/mw1029 (git show HEAD:...)');
// ---- cut keys
let r = T.titleBlockItems(col(), { ...base, fields: { client: 'ACME', drawn: 'JD' } });
ok(r.cut.length === 0, 'nothing cut for short values', r.cut);
const s10 = textOf(T.titleBlockItems(col(), { ...base, fields: { client: 'x'.repeat(10) } }).items, 'xxxx'), s30 = textOf(T.titleBlockItems(col(), { ...base, fields: { client: 'x'.repeat(30) } }).items, 'xxxx');
ok(s10.size === 8 && s30.size < s10.size && s30.s.length === 30, '30-character client is drawn smaller than 10', [s10.size, s30.size]);
r = T.titleBlockItems(col(), { ...base, fields: { client: 'y'.repeat(200) }, title: 'T'.repeat(100) });
ok(r.cut.includes('client') && r.cut.includes('title') && textOf(r.items, 'yyy').s.endsWith('…'), 'cut names client and title', r.cut);
r = T.titleBlockItems(null, { ...base, title: 'T'.repeat(300) });
ok(r.cut.includes('title') && textOf(r.items, 'TTT').s.endsWith('…'), 'strip: long title fitted and cut');
r = T.titleBlockItems({ name: 's', place: 'bottom', size: 18, fields: [{ key: 'client', label: 'Client' }] }, { ...base, fields: { client: 'z'.repeat(900) } });
ok(r.cut.includes('info'), 'strip: the small line is cut', r.cut);
// ---- logo
r = T.titleBlockItems(col({ logo }), { ...base, fields: { client: 'ACME' } });
const img = r.items.find((i) => i.t === 'image');
ok(img && img.logo && img.href === PNG && img.image === null, 'column: logo item with the address, no decoding');
const x0 = 420 - 10 - 40, ml = img.m;
ok(Math.abs(ml[0] * 200 - 36) < 1e-9 && Math.abs(-ml[3] * 100 - 18) < 1e-9 && ml[4] >= x0 && ml[5] <= 297 - 10, 'column: fitted to the inside width, shape kept, at the head', ml);
const tall = T.titleBlockItems(col({ logo: { image: PNG, w: 10, h: 100 } }), base).items.find((i) => i.t === 'image');
ok(-tall.m[3] * 100 <= 40 + 1e-9, 'column: at most 40 mm high');
const first = r.items.find((i) => i.t === 'text' && i.s === 'Client');
ok(first.y < ml[5] - 18 + 11, 'fields sit below the logo');
r = T.titleBlockItems({ name: 's', place: 'bottom', size: 18, fields: [], logo }, base);
const si = r.items.find((i) => i.t === 'image'), st = textOf(r.items, 'Plan');
ok(si && si.m[4] < 15 && -si.m[3] * 100 <= 14 + 1e-9 && st.x > si.m[4] + si.m[0] * 200 - 1e-6, 'strip: logo at the left inside the strip, title right of it', [si?.m, st?.x]);
ok(r.room.join() === T.titleBlockItems({ name: 's', place: 'bottom', size: 18, fields: [] }, base).room.join(), 'logo does not change the room');
// ---- revision rows
const revs = [{ letter: 'D', date: '2026-04', note: 'Fourth' }, { letter: 'C', date: '2026-03', note: 'Third' }, { letter: 'B', date: '2026-02', note: 'Second' }, { letter: 'A', date: '2026-01', note: 'First' }];
r = T.titleBlockItems(col({ revisions: 3 }), { ...base, revisions: revs, labels: { revisions: 'Revisions' } });
const ys = ['D', 'C', 'B', 'A'].map((l) => r.items.find((i) => i.t === 'text' && i.s === l)?.y);
ok(ys[0] > ys[1] && ys[1] > ys[2] && ys[3] === undefined, 'rows newest first, three of four', ys);
ok(r.items.some((i) => i.s === 'Revisions') && r.items.some((i) => i.s === 'Third') && r.items.some((i) => i.s === '2026-02'), 'heading, notes and dates');
r = T.titleBlockItems(col({ revisions: 3 }), { ...base, revisions: [] });
ok(!r.items.some((i) => i.s === 'Revisions') && r.items.length === T.titleBlockItems(col(), base).items.length, 'no revisions: no heading, no rows');
r = T.titleBlockItems(col({ revisions: 10, logo }), { ...base, PH: 150, revisions: Array.from({ length: 10 }, (_, i) => ({ letter: 'R' + i, date: 'd', note: 'n' })) });
const shown = r.items.filter((i) => /^R\d$/.test(i.s)).length;
ok(shown < 10 && r.cut.includes('revisions') && r.items.find((i) => i.logo), 'column full: rows cut first, cut names revisions', [shown, r.cut]);
r = T.titleBlockItems(col({ revisions: 3 }), { ...base, revisions: [{ letter: 'A', date: 'd', note: 'n'.repeat(120) }] });
ok(r.cut.includes('revisions'), 'a long note is cut by the same rule');
r = T.titleBlockItems({ name: 's', place: 'bottom', size: 18, fields: [], revisions: 3 }, { ...base, revisions: revs });
ok(!r.items.some((i) => i.s === 'D'), 'a strip draws no revision rows');
// ---- cleanTitleBlock
const clean = (o) => F.cleanTitleBlock({ name: 'T', place: 'right', size: 60, fields: [], ...o });
let c = clean({});
ok(c.ok && !('logo' in c.value) && !('revisions' in c.value) && !c.logoError, 'no logo, no rows: as before');
c = clean({ logo, revisions: 3 });
ok(c.value.logo.image === PNG && c.value.logo.w === 200 && c.value.revisions === 3, 'logo and rows kept');
ok(clean({ logo: { image: JPG, w: 10, h: 10 } }).value.logo, 'JPEG kept');
for (const [m, o] of [['javascript:', { image: 'javascript:alert(1)', w: 5, h: 5 }], ['svg data url', { image: 'data:image/svg+xml;base64,PHN2Zz4=', w: 5, h: 5 }],
  ['5 MB', { image: 'data:image/png;base64,iVBORw0KGgo' + 'A'.repeat(5_000_000), w: 5, h: 5 }], ['too wide', { image: PNG, w: 4001, h: 5 }], ['zero', { image: PNG, w: 0, h: 5 }], ['fraction', { image: PNG, w: 5.5, h: 5 }],
  ['png header lies', { image: 'data:image/png;base64,AAAA', w: 5, h: 5 }], ['plain text', 'x']]) {
  c = clean({ logo: o });
  ok(c.ok && !c.value.logo && c.logoError, 'bad logo dropped with an error key: ' + m, c.logoError);
}
ok(clean({ logo: { image: 'data:image/png;base64,iVBORw0KGgo' + 'A'.repeat(200_000), w: 5, h: 5 } }).logoError === 'model.err.sf.logosize', 'over the limit: the size key');
ok(clean({ revisions: 11 }).value.revisions === undefined && clean({ revisions: 0 }).value.revisions === undefined && clean({ revisions: 10 }).value.revisions === 10, 'rows 0 to 10');
ok(F.cleanTitleBlock({ name: 'T', place: 'bottom', size: 18, fields: [], revisions: 3 }).value.revisions === undefined, 'rows only for a column');
// ---- library round trip
const text = F.libraryText({ formats: [], titleBlocks: [{ id: 'titleblock-1', ...clean({ logo, revisions: 2 }).value }, { id: 'titleblock-2', ...clean({ name: 'Old' }).value }] });
let lib = F.readLibrary(text);
ok(lib.ok && lib.titleBlocks[0].logo.image === PNG && lib.titleBlocks[0].revisions === 2 && !('logo' in lib.titleBlocks[1]), 'library round trip');
const hand = JSON.parse(text); hand.titleBlocks[0].logo.image = 'javascript:alert(1)'; hand.titleBlocks[1].logo = { image: 'data:image/svg+xml;utf8,<svg/>', w: 1, h: 1 };
lib = F.readLibrary(JSON.stringify(hand));
ok(lib.ok && lib.titleBlocks.length === 2 && !lib.titleBlocks[0].logo && !lib.titleBlocks[1].logo && lib.titleBlocks[0].revisions === 2, 'hand-edited library: block comes in without a logo');
const old = { format: 'cadcraft-sheet-formats', version: 1, formats: [], titleBlocks: [{ name: 'Old', place: 'bottom', size: 18, fields: [] }] };
console.log(good + ' ok, ' + bad + ' failed');
process.exit(bad ? 1 : 0);
