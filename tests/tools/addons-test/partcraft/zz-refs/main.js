/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — a test add-on (0.13 MW.13); not listed in any Library or index.json. */
/**
 * zz Test references — the proof for API 1.5: faces, edges and vertices as inputs of an add-on feature.
 *   rod   an edge input: a round rod along the picked edge
 *   pad   a face input: a flat pad standing off the picked (flat) face along its normal
 *   dot   a vertex input: a small peg at the picked corner
 * build() is told, for each reference input, [{ ref, found, at, … }]: found is false when the reference has gone.
 * Loaded only by the tests (tools/partcraft-test/test-mw13-refs.mjs, browser-mw13-refs.mjs) in developer mode.
 */
export function activate(api) {
  const t = api.t;
  api.features.register({
    name: 'rod', label: t('rod'), icon: 'slash-lg',
    inputs: [
      { key: 'edge', label: t('rod.edge'), type: 'edge', max: 1 },
      { key: 'radius', label: t('rod.radius'), type: 'number', value: 1, min: 0.01, max: 1000 },
    ],
    build({ inputs }) {
      const e = inputs.edge[0];
      if (!e) return { error: t('rod.none') };
      if (!e.found) return { error: t('rod.missing') };
      const d = [e.b[0] - e.a[0], e.b[1] - e.a[1], e.b[2] - e.a[2]];
      return { tools: [{ op: 'add', solid: { type: 'cylinder', at: e.a, axis: d, r: inputs.radius, h: Math.hypot(...d) } }] };
    },
  });
  api.features.register({
    name: 'pad', label: t('pad'), icon: 'square',
    inputs: [
      { key: 'face', label: t('pad.face'), type: 'face', max: 1 },
      { key: 'height', label: t('pad.height'), type: 'number', value: 5, min: 0.1, max: 1000 },
    ],
    build({ inputs }) {
      const f = inputs.face[0];
      if (!f) return { error: t('pad.none') };
      if (!f.found || !f.n) return { error: t('pad.missing') };
      const n = f.n, h = inputs.height, r = 3;
      return { tools: [{ op: 'add', solid: { type: 'cylinder', at: f.at, axis: n, r, h } }] };
    },
  });
  api.features.register({
    name: 'dot', label: t('dot'), icon: 'record-circle',
    inputs: [{ key: 'corner', label: t('dot.corner'), type: 'vertex', max: 1 }],
    build({ inputs }) {
      const v = inputs.corner[0];
      if (!v) return { error: t('dot.none') };
      if (!v.found) return { error: t('dot.missing') };
      return { tools: [{ op: 'add', solid: { type: 'box', min: [v.at[0] - 1, v.at[1] - 1, v.at[2] - 1], max: [v.at[0] + 1, v.at[1] + 1, v.at[2] + 1] } }] };
    },
  });
  api.ui.toolbarGroup({ id: 'main', label: t('group'), tools: [
    { id: 'rod', label: t('rod'), icon: 'slash-lg', run: () => api.features.add('rod') },
    { id: 'pad', label: t('pad'), icon: 'square', run: () => api.features.add('pad') },
    { id: 'dot', label: t('dot'), icon: 'record-circle', run: () => api.features.add('dot') },
  ] });
}
