/* SPDX-License-Identifier: Apache-2.0 */
/**
 * render-mitsuba — the worked example of a render-engine add-on (0.8 RE.7, docs/ADDONS-SPEC.md § 16). It adds one engine to the
 * Render dialog of ModelCraft and BimCraft: Mitsuba 3 (BSD-3-Clause, `pip install mitsuba`), which Studio runs with this add-on's own
 * script, `engine/cc_mitsuba_render.py`. The add-on has no other code: Studio finds Python (or the person picks it once), asks "may this
 * add-on run Python with its own script?" in its own dialog the first time, and runs the script on the hand-off package (the scene as
 * glTF + the manifest) in a temporary folder. The picture comes back to the dialog, labelled "Drawn by Mitsuba 3".
 */
export function activate(api) {
  api.renderEngines.register({
    id: 'render-mitsuba.mitsuba3',
    name: 'Mitsuba 3',
    where: ['studio'],
    needs: ['glb'],   // the scene reaches Mitsuba as glTF (it has no USD reader); the manifest carries the sun, sky, lamps, camera
    run: { programs: ['python', 'python3'], script: 'engine/cc_mitsuba_render.py', args: ['{script}', '{manifest}', '{out}', '{width}', '{height}', '{samples}'] },
    settings: [{ key: 'samples', type: 'number', default: 64, min: 1, max: 4096, step: 1, label: 'Samples per pixel' }],
  });
}
