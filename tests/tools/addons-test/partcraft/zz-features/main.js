/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — a test add-on (0.12 ORS4.18); not listed in any Library or index.json. */
/**
 * zz Test features — the proof for api.features (docs/ADDONS-SPEC.md § 5.7.1). Two feature types:
 *   pegs   reads a sketch's points: a round peg, or a hole, at each one
 *   block  no sketch: a box standing on the world's top plane, with a panel of its own
 * Loaded only by the tests (bin/test-partcraft.mjs, tools/partcraft-test/browser-ors4-addonfeat.mjs) in developer mode.
 */
export function activate(api) {
  const t = api.t;
  api.features.register({
    name: 'pegs', label: t('pegs'), icon: 'record-circle', sketch: 'points',
    inputs: [
      { key: 'diameter', label: t('pegs.diameter'), type: 'number', value: 6, min: 0.1, max: 1000 },
      { key: 'height', label: t('pegs.height'), type: 'number', value: 8, min: 0.1, max: 10000 },
      { key: 'mode', label: t('pegs.mode'), type: 'select', value: 'add', options: [['add', t('pegs.mode.add')], ['cut', t('pegs.mode.cut')]] },
    ],
    build({ inputs, sketch }) {
      if (!sketch.points.length) return { error: 'The sketch has no points.' };
      const cut = inputs.mode === 'cut';
      // a hole goes down into the face the sketch is on, a little past it so that the two never meet face to face
      return { tools: sketch.points.map(([u, v]) => ({ op: inputs.mode, solid: { type: 'cylinder', at: [u, v, cut ? -inputs.height : 0], r: inputs.diameter / 2, h: cut ? inputs.height + 0.01 : inputs.height } })) };
    },
  });
  api.features.register({
    name: 'block', label: t('block'), icon: 'box',
    inputs: [
      { key: 'width', label: t('block.width'), type: 'number', value: 40, min: 0.1, max: 10000 },
      { key: 'depth', label: t('block.depth'), type: 'number', value: 20, min: 0.1, max: 10000 },
      { key: 'height', label: t('block.height'), type: 'number', value: 10, min: 0.1, max: 10000 },
    ],
    build({ inputs }) {
      if (inputs.height < 1) return { error: t('block.too_flat') };
      return { tools: [{ op: 'add', solid: { type: 'box', min: [0, 0, 0], max: [inputs.width, inputs.height, inputs.depth] } }] };
    },
    panel(box, ctx) {
      const b = box.ownerDocument.createElement('button');
      Object.assign(b, { type: 'button', className: 'pc-btn', textContent: t('block.double') });
      b.dataset.zzDouble = '1';
      b.addEventListener('click', () => ctx.set('width', ctx.values.width * 2, t('block.double')));
      box.append(b);
    },
  });
  api.commands.add('pegs', () => api.features.add('pegs'));
  api.commands.add('block', () => api.features.add('block'));
  api.ui.toolbarGroup({ id: 'main', label: t('group'), tools: [
    { id: 'pegs', label: t('pegs'), icon: 'record-circle', run: () => api.commands.run('pegs') },
    { id: 'block', label: t('block'), icon: 'box', run: () => api.commands.run('block') },
  ] });
}
