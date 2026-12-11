#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** test-picture-kind.mjs: 0.14 MW.546: the picture kind by first bytes (each format, a wrong name, a short file, text). No browser. */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const DEV = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');
const { pictureKind } = await import(DEV + 'picture-kind.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const A = (s) => [...s].map((c) => c.charCodeAt(0));
const pad = (a, n = 64) => Uint8Array.from([...a, ...new Array(Math.max(0, n - a.length)).fill(0)]);
const ftyp = (major, compat = []) => { const body = [...A('ftyp'), ...A(major), 0, 0, 0, 0, ...compat.flatMap(A)]; const n = body.length + 4; return pad([0, 0, 0, n, ...body]); };
ok(pictureKind(pad([0x89, ...A('PNG'), 13, 10, 26, 10])) === 'png', 'png');
ok(pictureKind(pad([0xff, 0xd8, 0xff, 0xe0])) === 'jpeg', 'jpeg');
ok(pictureKind(pad(A('GIF89a'))) === 'gif' && pictureKind(pad(A('GIF87a'))) === 'gif', 'gif');
ok(pictureKind(pad([...A('RIFF'), 1, 2, 3, 4, ...A('WEBP')])) === 'webp', 'webp');
ok(pictureKind(pad([...A('RIFF'), 1, 2, 3, 4, ...A('WAVE')])) === null, 'RIFF wav is not webp');
ok(pictureKind(pad([...A('BM'), 0, 0, 0, 0, 0, 0, 0, 0, 54, 0, 0, 0, 40, 0, 0, 0])) === 'bmp', 'bmp');
ok(pictureKind(pad([...A('BM'), 0, 0, 0, 0, 0, 0, 0, 0, 54, 0, 0, 0, 41, 0, 0, 0])) === null, 'BM text with a bad header size');
ok(pictureKind(ftyp('avif', ['mif1', 'miaf'])) === 'avif', 'avif');
ok(pictureKind(ftyp('mif1', ['avif'])) === 'avif', 'avif with mif1 major');
ok(pictureKind(ftyp('heic', ['mif1', 'heic'])) === 'heic', 'heic');
ok(pictureKind(ftyp('mif1', ['mif1'])) === 'heif', 'heif');
ok(pictureKind(ftyp('mp42', ['isom'])) === null, 'mp4 is not a picture');
ok(pictureKind(new TextEncoder().encode('this is only text renamed to .png, long enough to pass the length check')) === null, 'text renamed .png');
ok(pictureKind(Uint8Array.from([0x89, 0x50, 0x4e])) === null && pictureKind(new Uint8Array(0)) === null && pictureKind(null) === null, 'short / empty / none');
console.log(`picture-kind: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
