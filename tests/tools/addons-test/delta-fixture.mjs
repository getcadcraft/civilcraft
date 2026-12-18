// SPDX-License-Identifier: Apache-2.0
/**
 * delta-fixture.mjs — a signed 40-file add-on in two versions for the "only changed files" tests (bin/test-addon-packages.mjs, browser-delta.mjs).
 * 1.1.0 differs from 1.0.0 in main.js, the one changed file of the forty (and in addon.json, the version, which the file list itself carries). Signed with a THROWAWAY key made here; the bytes on the wire are the server's own
 * (delta-fixture.php calls AddonPackages). Needs `php` on the path; `write(dir)` saves every answer so a machine without PHP can serve them.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { webcrypto } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ID = 'zz-test.delta';
export const CHANGED = 'main.js';
export const KEY_ID = 'zz-delta-test';
const php = (o) => JSON.parse(execFileSync('php', [path.join(HERE, 'delta-fixture.php')], { input: JSON.stringify(o), maxBuffer: 1 << 26 }).toString());
const te = new TextEncoder();
const b64 = (u) => Buffer.from(u).toString('base64');

export function filesOf(version, app) {
  const manifest = { id: ID, name: 'Delta test', version, apps: [app], api: '1.0', license: 'MIT', entry: 'main.js', description: 'Test add-on of forty files.' };
  const files = {
    'addon.json': te.encode(JSON.stringify(manifest)),
    'main.js': te.encode(`export function activate() { globalThis.ccDeltaRan = '${version}'; }\n`),
    'LICENSE': te.encode('MIT test licence\n'),
  };
  for (let i = 1; i <= 37; i++) files['data/part-' + String(i).padStart(2, '0') + '.txt'] = te.encode(('part ' + i + '\n').repeat(400));
  return { manifest, files };
}

export async function makeFixture(app = 'cadcraft') {
  const T = await import(pathToFileURL(path.resolve(HERE, '../../public_html/assets/scripts/addons-trust.js')).href);
  const kp = await webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const publicKey = b64(new Uint8Array(await webcrypto.subtle.exportKey('raw', kp.publicKey)));
  const versions = {};
  for (const version of ['1.0.0', '1.1.0']) {
    const { manifest, files } = filesOf(version, app);
    const sig = b64(new Uint8Array(await webcrypto.subtle.sign({ name: 'Ed25519' }, kp.privateKey, te.encode(await T.packageDigest({ manifest, files })))));
    const json = php({ files: Object.fromEntries(Object.entries(files).map(([p, v]) => [p, b64(v)])), signature: { alg: 'Ed25519', key: KEY_ID, sig } }).json;
    const sha256 = await T.sha256Hex(te.encode(json));
    versions[version] = { manifest, files, json, sha256 };
  }
  /** What the server answers for a version and a query: {type, body: Buffer} | null (404). */
  const answer = (version, format = '', names = null) => {
    const r = php({ json: versions[version].json, format, ...(names === null ? {} : { files: names }) });
    return r.refused ? null : { type: r.type, body: Buffer.from(r.body, 'base64') };
  };
  const item = (version) => ({ id: ID, kind: 'addon', class: 'code', name: 'Delta test', available: true, how: 'download', needs: [], size_bytes: versions[version].json.length,
    package: { url: '/addons/package/' + ID + '/' + version, version, sha256: versions[version].sha256, size: versions[version].json.length } });
  return { keys: { [KEY_ID]: publicKey }, publicKey, versions, answer, item };
}

/** Save the fixture for a machine with no PHP: <dir>/fixture.json + one file per answer the update test asks for. */
export function write(fx, dir) {
  fs.mkdirSync(dir, { recursive: true });
  const answers = {};
  let n = 0;
  for (const [version, names] of [['1.0.0', null], ['1.1.0', CHANGED]]) {
    const asks = [['', null], ['bin', null], ['list', null]].concat(names ? [['bin', names]] : []);
    for (const [format, files] of asks) {
      const a = fx.answer(version, format, files);
      const file = 'a' + (n++) + '.bin';
      fs.writeFileSync(path.join(dir, file), a.body);
      answers[version + '|' + format + '|' + (files || '')] = { type: a.type, file };
    }
  }
  fs.writeFileSync(path.join(dir, 'fixture.json'), JSON.stringify({ id: ID, changed: CHANGED, keyId: KEY_ID, publicKey: fx.publicKey, items: { '1.0.0': fx.item('1.0.0'), '1.1.0': fx.item('1.1.0') }, answers }));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [dir = 'tmp/addons-delta', app = 'cadcraft'] = process.argv.slice(2);
  write(await makeFixture(app), dir);
  console.log('wrote ' + dir);
}
