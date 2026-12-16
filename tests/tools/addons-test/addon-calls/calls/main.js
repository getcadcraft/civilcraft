/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — a test fixture (bin/test-cadcraft-addon-calls.mjs). */
/** Test calls: hands its API object to the test through globalThis.__testCalls and keeps a log of what the app tells it. */
export async function activate(api) {
  globalThis.__testCalls = api;
  globalThis.__testCallsLog = [];
  globalThis.__testJobs = [];
  await activateWorkspace(api);
  // VX.8: a reader that records job.at; with { placed } in the file text it puts its one point at job.at itself
  api.files.importer({ id: 'cct', label: api.t('cct.label'), extensions: ['.cct'], kind: 'vector',
    read: async (f, job) => { const txt = await f.text(); globalThis.__testJobs.push(job.at ? { x: job.at.x, y: job.at.y } : null);
      return txt.startsWith('placed') && job.at ? { placed: true, entities: [{ type: 'point', x: job.at.x + 5, y: job.at.y }] } : { entities: [{ type: 'point', x: 0, y: 0 }, { type: 'point', x: 10, y: 0 }] }; } });
}

/** In the page only (api.workspace exists there): a layout with a tool column and nested groups, for tools/addons-test/browser-addon-calls.mjs. */
export async function activateWorkspace(api) {
  if (!api.workspace || typeof document === 'undefined') return;
  const ran = (globalThis.__callsRan ||= []);
  for (const n of ['CALLA', 'CALLB', 'CALLC']) api.commands.add(n, [], async () => { ran.push(n); });
  const layout = await (await fetch(api.url('layout.json'))).text();
  const handle = api.workspace.register(layout, { keys: 'tools', commands: { CALLA: { label: 'Tool A', icon: 'bi-circle' }, CALLB: { label: 'Tool B', icon: 'bi-square' }, CALLC: { label: 'Tool C', icon: 'bi-triangle' } } });
  const wait = api.pointer ? api.pointer.tool({ id: 'wait', onDown() {}, onMove() {}, onUp() {} }) : null;   // VX.8c: a tool started "another way" (the test calls __callsWait.start())
  globalThis.__callsWait = wait;
  api.workspace.block('tools', { render(el, ctx) {
    globalThis.__callsCol = ctx.toolColumn([
      { id: 'shapes', label: 'Shapes', nested: true, tools: [{ id: 'a', command: 'CALLA', icon: 'circle', label: 'Tool A', key: 'A' }, { id: 'b', command: 'CALLB', icon: 'square', label: 'Tool B', key: 'B' }, { id: 'c', command: 'CALLC', icon: 'triangle', label: 'Tool C' },
        { id: 'wait', tool: 'wait', run: () => wait && wait.start(), icon: 'hourglass', label: 'Tool Wait', key: 'W' }] },
      { id: 'plain', label: 'Plain', tools: [{ run: () => ran.push('plain'), icon: 'star', label: 'Plain star' }] },
      ...[1, 2, 3, 4, 5].map((n) => ({ id: 'more' + n, label: 'More ' + n, tools: [1, 2, 3].map((k) => ({ run: () => ran.push('more'), icon: ['heart', 'moon', 'sun'][k - 1], label: 'More ' + n + '.' + k })) })),
    ], { note: 'Keys work over the drawing.' });
  } });
  globalThis.__callsHandle = handle;
}
