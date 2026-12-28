/* SPDX-License-Identifier: Apache-2.0 */
/**
 * verify.mjs (MW.1726) — `cadcraft verify <file…>`: is a saved file whole, by the content checksum it carries?
 * One result per file: 'match' | 'changed' | 'no-checksum' | 'unreadable'. A zipped IFC (.ifczip) and a project bundle
 * (.ccbundle) are answered for the IFC inside. Exit code: 2 when any file is unreadable, else 1 when any is changed, else 3 when
 * some carry no checksum (0 with allowMissing), else 0.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { load, libDir } from './headless/apps.mjs';

const { check } = await import(pathToFileURL(path.join(libDir('checksum'), 'checksum.js')).href);

export const WORDS = { match: 'match', changed: 'changed', 'no-checksum': 'no checksum', unreadable: 'not readable' };

async function one(file) {
  let bytes;
  try {
    if (!fs.statSync(file).isFile()) return { file, state: 'unreadable', why: 'not a file' };
    bytes = new Uint8Array(fs.readFileSync(file));
  } catch (e) { return { file, state: 'unreadable', why: e.code === 'ENOENT' ? 'there is no such file' : e.message }; }
  if (/\.(ifczip|ccbundle)$/i.test(file)) {
    try { bytes = (await (await load('bimcraft', 'ifc-pack.js')).unpackIfcZip(bytes)).data; } catch (e) { return { file, state: 'unreadable', why: 'no IFC could be read from it' }; }
  }
  const r = check(bytes);
  if (!r.kind) return { file, state: 'unreadable', why: 'not an IFC or a project file' };
  if (r.state !== 'none') return { file, state: r.state };
  // no checksum: still say when the file is visibly cut short or broken
  if (r.kind === 'ifc') { if (!/END-ISO-10303-21\s*;\s*$/.test(Buffer.from(bytes.subarray(Math.max(0, bytes.length - 200))).toString('latin1'))) return { file, state: 'unreadable', why: 'the file ends early' }; }
  else try { JSON.parse(Buffer.from(bytes).toString('utf8').replace(/^\uFEFF/, '')); } catch { return { file, state: 'unreadable', why: 'not valid JSON' }; }
  return { file, state: 'no-checksum' };
}

export async function verifyFiles(files, { allowMissing = false } = {}) {
  const results = [];
  for (const f of files) results.push(await one(f));
  const any = (s) => results.some((r) => r.state === s);
  const code = any('unreadable') ? 2 : any('changed') ? 1 : any('no-checksum') && !allowMissing ? 3 : 0;
  return { results, code };
}
