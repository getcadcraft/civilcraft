/* SPDX-License-Identifier: Apache-2.0 */
/**
 * sculpt-brushes.mjs — MW.287: the Sculpt brushes Drag, Spike, Attract, Shrink, Bubble and Color, mirror on any of X, Y, Z,
 * and Reduce (mesh/sculpt.js). Run by bin/test-modelcraft.mjs, or alone: node tools/modelcraft-test/sculpt-brushes.mjs [dev]
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function run({ ok, close, section, APP }) {
  section('sculpt brushes (MW.287): drag, spike, attract, shrink, bubble, color, mirror on three axes, reduce');
  const SC = await import(path.join(APP, 'mesh/sculpt.js'));
  const PR = await import(path.join(APP, 'mesh/primitives.js'));
  const valid = (m) => { for (let h = 0; h < m.nh; h++) { if (m.heDead(h)) continue; const t2 = m.hTw[h]; if (t2 >= 0 && (m.hTw[t2] !== h || m.hV[t2] !== m.head(h))) return false; if (m.hV[m.hNx[h]] !== m.head(h) || m.hPv[m.hNx[h]] !== h) return false; } return true; };
    {
      const sph = () => { const m = PR.makePrimitive('icosphere', { r: 1, subdiv: 3 }); for (let v = 0; v < m.nv; v++) m.setPos(v, m.P[v * 3], m.P[v * 3 + 1], m.P[v * 3 + 2] - 1); return m; };   // the sphere about the origin
      const rad = (m, v) => Math.hypot(m.P[v * 3], m.P[v * 3 + 1], m.P[v * 3 + 2]);
      const top = (m) => { let b = 0; for (let v = 0; v < m.nv; v++) if (!m.vertDead(v) && m.P[v * 3 + 2] > m.P[b * 3 + 2]) b = v; return b; };
      const at = { p: [0, 0, 1], r: 0.5, strength: 1, pressure: 1 };
      { const m = sph(), S = new SC.Sculptor(m), v = top(m), r0 = rad(m, v); S.dab('spike', at); ok(rad(m, v) > r0 + 0.04, 'spike: the top moves out along its normal'); }
      { const m = sph(), S = new SC.Sculptor(m), v = top(m), r0 = rad(m, v); S.dab('draw', at); const dDraw = rad(m, v) - r0; const m2 = sph(), S2 = new SC.Sculptor(m2); S2.dab('spike', at); ok(rad(m2, top(m2)) - r0 > 0 && dDraw > 0, 'spike and draw both raise the middle'); }
      { const m = sph(), S = new SC.Sculptor(m), v = top(m); S.grabStart([0.3, 0.4, 0.5], 0.3, 'xz'); ok(S.grab.sets.length === 4, 'grab with mirror X and Z: four sets'); void v; }
      { const m = sph(), S = new SC.Sculptor(m), v = top(m), z0 = m.P[v * 3 + 2]; S.dab('drag', { p: [0, 0, 1], r: 0.5, strength: 1, delta: [0, 0, 0.3] });
        const z1 = m.P[v * 3 + 2]; ok(close(z1 - z0, 0.3 * SC.falloff(Math.hypot(m.P[v * 3], m.P[v * 3 + 1]) / 0.5), 0.35) && z1 > z0, 'drag: the vertices under the brush move by the step');
        S.dab('drag', { p: [0, 0, 1.3], r: 0.5, strength: 1, delta: [0, 0, 0.3] }); ok(m.P[v * 3 + 2] > z1 + 0.2, 'drag: taken again from the brush\'s new place, the limb follows'); }
      { const m = sph(), S = new SC.Sculptor(m), tg = new SC.Target(new Float64Array([0.7, -3, -3, 0.7, 3, -3, 0.7, 3, 3, 0.7, -3, 3]), new Uint32Array([0, 1, 2, 0, 2, 3]));
        const q = tg.nearest([2, 0.1, 0.1]); ok(q && close(q[0], 0.7, 1e-9) && close(q[1], 0.1, 1e-9), 'target: the nearest point lies on the face');
        const xs = () => { let mx = 0; for (let v = 0; v < m.nv; v++) mx = Math.max(mx, m.P[v * 3]); return mx; };
        const x0 = xs(); for (let i = 0; i < 12; i++) S.dab('attract', { p: [1, 0, 0], r: 0.6, strength: 1, target: tg }); ok(x0 > 0.99 && xs() < 0.85, `attract: the side is pulled flat onto the face (${x0.toFixed(3)} → ${xs().toFixed(3)})`); }
      { const m = sph(), S = new SC.Sculptor(m), v = top(m), c0 = rad(m, v); S.dab('attract', at); ok(rad(m, v) <= c0 + 1e-12, 'attract with no target: towards the brush centre'); }
      {
        // noise from Draw, then Shrink (smaller) and Bubble (volume kept within 1 percent)
        const noisy = () => { const m = sph(), S = new SC.Sculptor(m); for (let i = 0; i < 6; i++) { S.dab('draw', { p: [Math.sin(i), Math.cos(i), 0.8].map((x, k) => (k < 2 ? x * 0.6 : x)), r: 0.35, strength: 1 }); } return m; };
        const m1 = noisy(), v0 = m1.info().volume, S1 = new SC.Sculptor(m1);
        for (let i = 0; i < 4; i++) S1.dab('shrink', { p: [0, 0, 1], r: 0.9, strength: 1 });
        const vShrink = m1.info().volume;
        const m2 = noisy(), w0 = m2.info().volume, S2 = new SC.Sculptor(m2);
        for (let i = 0; i < 4; i++) S2.dab('bubble', { p: [0, 0, 1], r: 0.9, strength: 1 });
        const vBub = m2.info().volume;
        ok(vShrink < v0 * 0.999, `shrink: the volume falls (${v0.toFixed(4)} → ${vShrink.toFixed(4)})`);
        ok(Math.abs(vBub - w0) / w0 < 0.01, `bubble: the volume stays within 1 percent (${w0.toFixed(4)} → ${vBub.toFixed(4)})`);
      }
      { const mc = SC.mirrorCenters([0.5, 0.4, 0.3], 'xyz', 0.2); ok(mc.length === 8 && new Set(mc.map((c) => c.p.join())).size === 8, 'mirror X, Y, Z: eight dab centres');
        ok(SC.mirrorCenters([0.5, 0.4, 0.3], 'x', 0.2).length === 2 && SC.mirrorCenters([0.5, 0.4, 0.3], true, 0.2).length === 2 && SC.mirrorCenters([0, 0.4, 0.3], 'x', 0.2).length === 1 && SC.mirrorCenters([0.5, 0.4, 0.3], '', 0.2).length === 1, 'mirror: x alone and true still work, on the plane one dab, off: one'); }
      { const m = sph(), S = new SC.Sculptor(m); S.dab('color', { p: [0, 0, 1], r: 0.4, strength: 1, color: [1, 0, 0, 1] }); const col = m.attrArray('color'); let red = 0; for (let h = 0; h < m.nh; h++) if (!m.heDead(h) && col[h * 4] === 1 && col[h * 4 + 1] === 0) red++; ok(m.hasAttr('color') && red > 3, `color brush: corners under the brush are red in the mesh's color layer (${red})`); }
      { const m = sph(), S = new SC.Sculptor(m), f0 = m.faceCount; const n = S.dab('smooth', { p: [0, 0, 1], r: 0.6, strength: 0.2, reduce: 0.2 });
        ok(n > 0 && m.faceCount < f0 && valid(m) && m.info().closed && m.info().boundary === 0, `reduce: short edges under the brush collapse (${f0} → ${m.faceCount}), still closed and linked`);
        const ed = new Map(); let nm = true; for (let h = 0; h < m.nh; h++) if (!m.heDead(h)) { const k = m.hV[h] + ',' + m.head(h); ed.set(k, (ed.get(k) || 0) + 1); } for (const c of ed.values()) if (c > 1) nm = false; ok(nm, 'reduce: no edge run twice the same way (no non-manifold edge)'); }
      { const m = sph(), S = new SC.Sculptor(m); S.maskAll(1); const f0 = m.faceCount; const n = S.dab('smooth', { p: [0, 0, 1], r: 0.6, strength: 0.2, reduce: 0.5 }); ok(n === 0 && m.faceCount === f0, 'reduce respects the mask: nothing collapses where it is full'); }
      { const m = sph(), S = new SC.Sculptor(m); const f0 = m.faceCount; S.dab('draw', { p: [0, 0, 1], r: 0.5, strength: 1, detail: 0.12 }); const f1 = m.faceCount; S.dab('smooth', { p: [0, 0, 1], r: 0.5, strength: 0.3, detail: 0.12, reduce: 0.1 }); ok(f1 > f0 && m.faceCount < f1 && m.info().closed, `detail then reduce: the count rises (${f0} → ${f1}) and falls again (${m.faceCount}), mesh closed`); }
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const APP = path.join(ROOT, 'public_html/assets/apps/modelcraft', process.argv[2] || 'dev');
  let bad = 0, n = 0;
  const ok = (c, msg) => { n++; if (!c) bad++; console.log((c ? 'ok   ' : 'FAIL ') + msg); };
  await run({ ok, close: (a, b, e = 1e-9) => Math.abs(a - b) <= e, section: (t) => console.log('# ' + t), APP });
  console.log(`${n - bad}/${n} passed`);
  process.exit(bad ? 1 : 0);
}
