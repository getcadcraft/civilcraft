/* SPDX-License-Identifier: Apache-2.0 */
/**
 * kernels.mjs — the kernels `partcraft` can be told to build on (--kernel, or a script's `kernel` line), through the one registry
 * of solid engines (lib/kernel): `mesh` is the default kernel (kernel.js on manifold-3d), `exact` is Exact Solids (krn-build.js on
 * the `nurbs` and `smlib` engines, what the add-on runs in the app).
 *
 *   openKernels(DEV, VENDOR) → Promise<{ names, open(name) → { kind, build(part, upTo), step(part, schema) | null, note } }>
 *     DEV: the app's build folder as a URL; VENDOR: assets/vendor as a path. kind is 'mesh' | 'exact'.
 */
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export async function openKernels(DEV, VENDOR) {
  const vendor = (p) => import(pathToFileURL(path.join(VENDOR, p)).href);
  const { default: Module } = await vendor('manifold-3d/current/manifold.js');
  const M = await Module(); M.setup();
  const K = await import(DEV + 'kernel.js');
  const KRN = await import(DEV + 'kernel/index.js');
  const { createMeshEngine } = await import(DEV + 'kernel/engine-mesh.js');
  const { createNurbsEngine } = await import(DEV + 'kernel/engine-nurbs.js');
  const { createSmlibEngine } = await import(DEV + 'kernel-smlib/index.js');
  const N = await import(DEV + 'nurbs/index.js');
  const reg = KRN.createRegistry();
  reg.register(createMeshEngine(M, { regenerate: K.regenerate }));
  reg.register(createNurbsEngine(N));
  reg.register(createSmlibEngine({ nurbs: N, load: () => vendor('smlib/current/smlib.mjs').then((m) => m.default()) }));

  const mesh = () => ({ kind: 'mesh', build: async (part, upTo = null) => reg.named('mesh').build(part, { upTo }), step: null,
    note: 'Built with the mesh kernel (manifold-3d), as asked: curves are faceted; STEP is faceted.' });

  async function exact() {
    const B = await import(DEV + 'krn-build.js');
    const { stepOfBuild } = await import(DEV + 'krn-step.js');
    const { solveSketch } = await import(DEV + 'solver.js');
    const ctx = { N, reg, manifold: async () => M,
      async smlib() { const e = reg.get('smlib'); if (!e.loaded) await e.ready(); return e; } };
    const out = { kind: 'exact', note: 'Built with Exact Solids.' };
    const prepare = (part) => { for (const f of part.features) if (f.type === 'sketch') solveSketch(f.sketch); };
    out.build = async (part, upTo = null) => {
      prepare(part);
      try {
        const r = await B.buildExact(part, ctx, { upTo, checkpoints: false });
        B.freeBuild(ctx, r);
        out.note = 'Built with Exact Solids.';
        return r;
      } catch (e) {
        if (!(e instanceof B.Fallback)) throw e;
        const f = part.features.find((x) => x.id === e.feature);
        out.note = `Exact Solids cannot build ${f ? f.name : e.feature} (${e.why}); the whole part was built with the mesh kernel.`;
        return reg.named('mesh').build(part, { upTo });
      }
    };
    /** → the STEP text, or null when the exact kernel cannot write this part (the caller then writes the mesh kernel's). */
    out.step = async (part) => {
      prepare(part);
      let built = null;
      try {
        built = await B.buildExact(part, ctx, { mesh: false, checkpoints: false });
        const s = await stepOfBuild(ctx, built, { name: part.name });
        return s.ok ? s.text : null;
      } catch (e) {
        if (e instanceof B.Fallback || (e && (e.why || e.code))) return null;
        throw e;
      } finally { B.freeBuild(ctx, built); }
    };
    return out;
  }

  const names = reg.names();
  return {
    names,
    async open(name) {
      if (!reg.named(name)) throw new Error(`There is no kernel "${name}". The registered kernels are: ${names.join(', ')}.`);
      return name === 'mesh' ? mesh() : exact();
    },
  };
}
