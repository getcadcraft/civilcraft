/* SPDX-License-Identifier: Apache-2.0 */
// CivilCraft's copy of the shared DWG codec: XRECORD groups 160-169 keep signed 64-bit values (civilcraft#21; the same check as
// test-cadcraft-xrecord-i64.mjs, getcadcraft/cadcraft#77). Synthetic, entity-owned records; no external fixtures.
import assert from 'node:assert/strict';
import { readDwg } from '../public_html/assets/apps/civilcraft/dev/dwg/read.js';
import { writeDwg } from '../public_html/assets/apps/civilcraft/dev/dwg/write.js';
import { xrecordBytes } from '../public_html/assets/apps/civilcraft/dev/dwg/objects-write.js';

const values = [-1, 42, 0, -4294967297, Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER,
  -9007199254740992n, 9007199254740993n, '-9223372036854775808', '9223372036854775807'];
const data = values.map((v, i) => [160 + i, v]);
// Repeated group codes and the exact boundary between numeric and decimal output.
data.push([160, 42], [160, '9007199254740991'], [160, 9007199254740992n], [169, '-9007199254740993']);
const expected = data.map(([code, value]) => {
  const n = BigInt(value);
  return [code, n >= -9007199254740991n && n <= 9007199254740991n ? Number(n) : String(n)];
});

// Check the writer independently so symmetric reader/writer mistakes cannot cancel out.
const bytes = Buffer.alloc(data.length * 10);
data.forEach(([code, value], i) => {
  bytes.writeInt16LE(code, i * 10);
  bytes.writeBigInt64LE(BigInt(value), i * 10 + 2);
});
assert.deepEqual(Buffer.from(xrecordBytes(data, true)), bytes);

for (const version of ['AC1015', 'AC1018', 'AC1021', 'AC1024', 'AC1027', 'AC1032']) {
  const point = { type: 'POINT', handle: 'A01', layer: '0', extDict: 'A02', position: { x: 1, y: 2, z: 0 } };
  let model = {
    version, header: { INSUNITS: 6 }, tables: { layers: [{ name: '0', color: { index: 7 } }] },
    blocks: [{ name: '*Model_Space', entities: [point] }, { name: '*Paper_Space', entities: [] }],
    objects: [
      { type: 'DICTIONARY', handle: 'A02', owner: 'A01', hardOwner: true, entries: { TEST: 'A03' } },
      { type: 'XRECORD', handle: 'A03', owner: 'A02', data: structuredClone(data) },
    ],
  };
  for (let cycle = 1; cycle <= 2; cycle++) {
    const { bytes } = writeDwg(model, { version });
    assert.equal(Buffer.from(bytes).subarray(0, 6).toString(), version);
    model = readDwg(bytes);
    const p = model.blocks.find(b => b.name === '*Model_Space').entities[0];
    const dict = model.objects.find(o => o.handle === p.extDict);
    const record = model.objects.find(o => o.handle === dict.entries.TEST);
    assert.deepEqual(record.data, expected, version + ' pass ' + cycle);
    // Values also travel through JSON when a drawing crosses process boundaries.
    record.data = JSON.parse(JSON.stringify(record.data));
  }
  console.log(version, 'XRECORD 160–169 OK');
}
