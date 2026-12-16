/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — a test fixture. */
export function activate(api) {
  api.files.importer({ id: 'tpt2', label: api.t('t2.label'), extensions: ['.tpt'],
    read: async () => ({ entities: [{ type: 'circle', cx: 0, cy: 0, r: 1 }] }) });
}
