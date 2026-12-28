/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file */
/**
 * civilcraft-grade.js — tx.grade(field) of add-on API 1.6: writes new elevations into the offset alignments and curve returns a build just made.
 * field(x, y, z) → the elevation that place should have (drawing units). Every line is read FIRST and written after, so no line is graded twice
 * through another. The elevations are the lines' own vertical data (offset alignment `vt` elevations, curve return `vt`), so profile views show
 * them and they stay without the add-on. Ruled lines follow the lines they are ruled to (syncRuled). DOM-free.
 */
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const MOVED = 1e-6;

export function gradeLines(p, records, field) {
  p.syncRuled();   // limits first: a line is graded over the part it is drawn
  const feet = p.state.units !== 'm', step = feet ? 2 : 0.6, plan = [];
  for (const rec of records) {
    const ref = p.lineRef(rec.id);
    if (!ref?.ok) continue;
    const len = ref.end - ref.start;
    if (!(len > 1e-6)) continue;
    const oa = /^oa/.test(rec.id), n = Math.min(oa ? 600 : 48, Math.max(2, Math.ceil(len / step)));
    const own = new Set();
    for (let i = 0; i <= n; i++) own.add(ref.start + (len * i) / n);
    if (oa) for (const q of rec.hz) { const s = ref.ofParent(q.sta); if (s > ref.start && s < ref.end) own.add(s); }
    const rows = [];
    let moved = 0;
    for (const s of [...own].sort((a, b) => a - b)) {
      const q = ref.al.pointAt(s), z = ref.z(s), sta = oa ? ref.toParent(s) : s;
      if (!fin(z) || (rows.length && sta - rows[rows.length - 1].sta < 1e-3)) continue;
      const to = field(q.x, q.y, z);
      if (!fin(to)) continue;
      moved = Math.max(moved, Math.abs(to - z));
      rows.push({ sta, z: to });
    }
    if (moved > MOVED && rows.length > 1) plan.push({ rec, rows: oa ? rows : rows.slice(1, -1) });
  }
  return plan.map(({ rec, rows }) => ({ id: rec.id, vt: [...(rec.vt || []).filter((q) => fin(q.slope)), ...rows] }));
}
