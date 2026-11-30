/* SPDX-License-Identifier: Apache-2.0 */
/**
 * roadstd-check.js: 0.12 FX.367 (civilcraft#3 part 2). The glue between an alignment (plan + design profile) and lib/roadstd (the cited national
 * tables). No DOM. The tables and rules live ONLY in ./roadstd/ (a synced copy of lib/roadstd); nothing here is a number from a standard.
 *
 *   roadStdFindings(a, unit, t) -> [problem]   a = a project alignment ({ pis, start, pvis, roadStd: { id, cat } }); unit 'm' | 'ft'.
 *     Each problem has the Problems system's shape (code rdstd.*, severity, msg, text, about, source, req, found, where) and its text names
 *     the value and the citation (document, edition, page, table or section).
 */
import { buildAlignment } from './alignment.js';
import { buildProfile } from './profile.js';
import { standardById, categoryOf, checkAlignment } from './roadstd/roadstd.js';

const M_PER = { ft: 1200 / 3937, m: 1 };

export function roadStdFindings(a, unit = 'm', t = (k) => k) {
  const rs = a?.roadStd, std = rs && standardById(rs.id), cat = std && categoryOf(std, rs.cat);
  if (!cat || std.status !== 'entered' || !Array.isArray(a.pis)) return [];
  const al = buildAlignment({ pis: a.pis, start: a.start || 0 });
  if (!al.elements.length) return [];
  const pr = a.pvis && a.pvis.length >= 2 ? buildProfile(a.pvis) : null;
  const toM = M_PER[unit] || 1;
  const about = [{ kind: 'alignment', id: a.id, label: a.name || a.id }];
  return checkAlignment({ std, cat, elements: al.elements, curves: pr ? pr.curves : [], grades: pr ? pr.grades : [], toM }).map((f) => {
    const vars = { ...f.msg.vars, cite: f.cite };
    const p = al.pointAt ? al.pointAt(f.at?.sta ?? 0) : null;
    return { code: 'rdstd.' + f.rule, part: f.part, severity: f.severity, msg: { key: f.msg.key, vars }, text: t(f.msg.key, vars), about, source: { name: 'civilcraft.roadstd' },
      ...(f.req ? { req: f.req } : {}), ...(f.found ? { found: f.found } : {}), cite: f.cite, ...(p ? { where: { space: '2d', at: [p.x, p.y] } } : {}) };
  });
}
