/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — a test fixture (bin/test-cadcraft-addon-files.mjs, tools/addons-test/browser-addon-files.mjs). */
/**
 * Test file types (API 1.8, VX.7):
 *   .tpt            by extension: one "x,y" a line → points
 *   (no extension)  by content: a file that starts with "%TESTSIG" → a circle (sniff), kind 'vector'
 *   .tdr            { drawing } = opens as a new drawing; type application/x-test-drawing
 *   .tpic           kind 'image': returns { images: [...] } with the bytes after the first line
 *   exporter .tpo / .tpx: options (checkbox, select, number), scope 'selection'; the file says what it was given
 */
export function activate(api) {
  const text = async (f) => (await f.text());
  api.files.importer({ id: 'tpt', label: api.t('pts.label'), extensions: ['.tpt'], kind: 'vector',
    read: async (f) => ({ entities: (await text(f)).trim().split(/\r?\n/).map((l) => { const [x, y] = l.split(',').map(Number); return { type: 'point', x, y }; }) }) });
  api.files.importer({ id: 'sig', label: api.t('sig.label'), extensions: [], kind: 'vector',
    sniff: (b) => new TextDecoder().decode(b.subarray(0, 8)) === '%TESTSIG',
    read: async () => ({ entities: [{ type: 'circle', cx: 5, cy: 5, r: 2 }] }) });
  api.files.importer({ id: 'tdr', label: api.t('dr.label'), extensions: ['.tdr'], mime: ['application/x-test-drawing'], kind: 'drawing',
    read: async () => ({ drawing: { entities: [{ type: 'line', x1: 0, y1: 0, x2: 4, y2: 4 }] } }) });
  api.files.importer({ id: 'tpic', label: api.t('pic.label'), extensions: ['.tpic'], kind: 'image',
    read: async (f) => { const b = new Uint8Array(await f.arrayBuffer()); const nl = b.indexOf(10); return { images: [{ data: b.subarray(nl + 1), name: f.name, width: 40 }] }; } });
  api.files.exporter({ id: 'tpo', label: api.t('out.label'), extensions: ['.tpo', '.tpx'], mime: 'text/plain', scope: 'selection',
    options: [
      { id: 'scale', label: api.t('out.scale'), type: 'number', default: 2, min: 1, max: 4, step: 1 },
      { id: 'odd', label: api.t('out.sel'), type: 'checkbox', default: false },
      { id: 'mode', label: api.t('out.mode'), type: 'select', default: 'slow', choices: [{ value: 'fast', label: api.t('out.fast') }, { value: 'slow', label: api.t('out.slow') }] },
    ],
    write: (doc, options, info) => JSON.stringify({ options, selection: info?.selection || null, points: doc.all().filter((e) => e.type === 'point').length }) });
  globalThis.__testFiles = api;
}
