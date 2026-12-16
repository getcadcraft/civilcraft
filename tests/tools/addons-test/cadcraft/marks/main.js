/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — a test fixture (bin/test-cadcraft-addons.mjs). */
/**
 * Test end marks: two right-click menu entries and the grips API.
 *   "Mark ends" (lines only): prints each line's grips and moves its second end 10 units up.
 *   a command entry (LIST) that shows with nothing selected, its label carrying tags that must stay text.
 */
export function activate(api) {
  if (typeof api.menu?.context !== 'function') return;
  api.menu.context({
    id: 'ends', label: api.t('marks.ends'), icon: 'bi-bullseye',
    when: (ents) => ents.length > 0 && ents.every((e) => e.type === 'line'),
    run(ids) {
      for (const g of [api.grips.list(ids)]) api.print(api.t('marks.grips', { list: g.map((p) => p.key + ' ' + p.x + ',' + p.y).join('; ') }));
      for (const id of ids) {
        const end = api.grips.list([id]).find((g) => g.key === 'p2');
        api.grips.move(id, 'p2', { x: end.x, y: end.y + 10 });
      }
    },
  });
  api.menu.context({ id: 'all', label: api.t('marks.all'), command: 'LIST', when: (ents) => ents.length === 0 });
  globalThis.__testMarks = api;
}
