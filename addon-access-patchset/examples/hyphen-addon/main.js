/* SPDX-License-Identifier: Apache-2.0 */
/** Minimal add-on with a hyphenated id that registers an API 1.6 assistant tool. */
export function activate(api) {
  if (api.tools) {
    api.tools.add({
      name: 'ping',
      title: 'Ping hyphen ID add-on',
      group: 'read',
      description: 'Returns the add-on id to verify hyphenated tool naming.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      run: () => ({ ok: true, id: 'hyphen-addon' }),
    });
  }
  return { deactivate() {} };
}
