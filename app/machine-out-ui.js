/* SPDX-License-Identifier: Apache-2.0 */
/**
 * machine-out-ui.js: the "Machine control export" dialog (MW.1324): one choice of what goes in, saved as LandXML, DXF or 12da.
 *   createMachineOut(ctx) → { open() }      ctx = { root, el, project, eg, graded, download, fileStem, say, refocus }
 * Dialog (dialog[data-machine-dialog]): #cv-mc-format (12da | landxml | dxf), checkboxes [data-mc=surfaces|alignments|
 * breaklines|points], Save ([data-mc-go]).
 */
import { t } from './i18n.js';
import { write12da, collectMachine, machineDxfEntities } from './out-12da.js';
import { writeDxf } from './dxf.js';
import { writeLandXmlChunks } from './landxml.js';

const KINDS = ['surfaces', 'alignments', 'breaklines', 'points'];

export function createMachineOut(ctx) {
  const { el } = ctx;
  let uid = 0;
  const last = { format: '12da', surfaces: true, alignments: true, breaklines: true, points: true };

  function names() { return { eg: t('surface.eg'), proposed: t('cv.lx.proposed'), breakline: t('cv.machine.breakline'), survey: t('cv.machine.survey'), design: t('cv.machine.design') }; }
  function collect(what) { return collectMachine(ctx.project(), what, { eg: ctx.eg().surface, graded: ctx.graded().surface, names: names() }); }

  function save(format, what) {
    const data = collect(what), stem = ctx.fileStem();
    const counts = { surfaces: data.surfaces.filter((s) => s.faces.length).length, triangles: data.surfaces.reduce((a, s) => a + s.faces.length, 0),
      alignments: data.alignments.length, breaklines: data.breaklines.length, points: data.points.reduce((a, s) => a + s.pts.length, 0) };
    if (!counts.surfaces && !counts.alignments && !counts.breaklines && !counts.points) { ctx.say(t('cv.machine.none'), true); return false; }
    let file;
    if (format === '12da') {
      const r = write12da({ ...data, models: { surfaces: t('cv.machine.surfaces'), alignments: t('cv.machine.alignments'), breaklines: t('cv.machine.breaklines'), points: t('cv.machine.points') } });
      file = stem + '.12da';
      ctx.download(new Blob([r.text], { type: 'text/plain;charset=utf-8' }), file);
    } else if (format === 'dxf') {
      const layers = [{ name: 'C-TOPO-TINN', color: 8 }, { name: 'C-ROAD-CNTR', color: 1 }, { name: 'C-TOPO-BRKL', color: 30 }, { name: 'V-NODE', color: 7 }];
      file = stem + '.dxf';
      ctx.download(new Blob([writeDxf({ units: data.units, layers, entities: machineDxfEntities(data) }).text], { type: 'application/dxf' }), file);
    } else {
      const p = ctx.project(), s = p.state, eg = ctx.eg().surface, graded = ctx.graded().surface;
      const surfaces = [];
      if (what.surfaces) {
        if (eg) surfaces.push({ name: s.surface.name || t('surface.eg'), desc: t('surface.eg'), surface: eg, ...(what.breaklines ? { breaklines: p.egBreaklines() } : {}), boundary: s.surface.boundary, marked: s.surface.tin });
        for (const x of p.extraForExport()) surfaces.push({ name: x.name, desc: t('xs.h'), surface: x.surface, marked: x.marked });
        if (graded && graded !== eg) surfaces.push({ name: t('cv.lx.proposed'), desc: t('cv.lx.proposed.desc', { n: s.pads.length }), surface: graded });
      }
      const xml = writeLandXmlChunks({
        name: s.name, units: s.units, crs: s.crs, points: what.points ? p.points : [], surfaces,
        alignments: what.alignments ? s.alignments.map((a) => ({ name: a.name, alignment: p.alignment(a), eg: eg ? { name: s.surface.name || t('surface.eg'), pts: p.egProfile(a) } : null, profile: a.pvis.length >= 2 ? { name: p.designProfileName(a), profile: p.designProfile(a) } : null })) : [],
        features: what.breaklines ? (s.features || []).filter((f) => !f.construction) : [],
      });
      file = stem + '.xml';
      const out = xml.output('application/xml');
      ctx.download(out instanceof Blob ? out : new Blob([out], { type: 'application/xml' }), file);
    }
    const list = [];
    if (what.surfaces) list.push(t('cv.machine.n.surfaces', { n: counts.surfaces, triangles: counts.triangles }));
    if (what.alignments) list.push(t('cv.machine.n.alignments', { n: counts.alignments }));
    // LandXML holds the drawn breaklines inside the surface and the feature lines on their own; the counts are what was chosen
    if (what.breaklines) list.push(t('cv.machine.n.breaklines', { n: counts.breaklines }));
    if (what.points) list.push(t('cv.machine.n.points', { n: counts.points }));
    ctx.say(t('cv.machine.done', { file, list: list.join(', ') }) + (format === '12da' && data.units === 'ft' ? ' ' + t('cv.machine.metres') : ''));
    return true;
  }

  function open() {
    const p = ctx.project(), id = 'cv-machine-' + (++uid);
    const format = el('select', { className: 'cv-select', id: 'cv-mc-format' }, el('option', { value: '12da' }, t('cv.machine.f.12da')), el('option', { value: 'landxml' }, t('cv.machine.f.landxml')), el('option', { value: 'dxf' }, t('cv.machine.f.dxf')));
    format.value = last.format;
    const ticks = KINDS.map((k) => el('input', { type: 'checkbox', id: 'cv-mc-' + k, 'data-mc': k, checked: last[k] }));
    const note = el('p', { className: 'cv-note', 'data-mc-note': '' });
    const update = () => { note.textContent = format.value === '12da' ? (p.state.units === 'ft' ? t('cv.machine.note.ft') : t('cv.machine.note.12da')) : t('cv.machine.note.other'); };
    format.addEventListener('change', update);
    const go = el('button', { type: 'button', className: 'btn-plot btn-sm-cc', 'data-mc-go': '' }, t('cv.machine.save'));
    const closeBtn = el('button', { type: 'button', className: 'cv-x', 'aria-label': t('codes.close') }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' }));
    const dlg = el('dialog', { className: 'cv-dialog', 'aria-labelledby': id, 'data-machine-dialog': '' },
      el('div', { className: 'cv-dlg' },
        el('div', { className: 'cv-dlg-head' }, el('h2', { className: 'cv-h', id }, t('cv.machine.title')), closeBtn),
        el('div', { className: 'cv-dlg-body' },
          el('div', { className: 'cv-props' }, el('label', { for: 'cv-mc-format' }, t('cv.machine.format')), format),
          el('h3', { className: 'cv-h3' }, t('cv.machine.what')),
          ...KINDS.map((k, i) => el('label', { className: 'cv-check', for: 'cv-mc-' + k }, ticks[i], ' ', t('cv.machine.' + k))),
          note),
        el('div', { className: 'cv-dlg-foot' }, el('button', { type: 'button', className: 'btn-line btn-sm-cc', onclick: () => dlg.close() }, t('codes.cancel')), go)));
    closeBtn.onclick = () => dlg.close();
    go.onclick = () => {
      last.format = format.value;
      KINDS.forEach((k, i) => { last[k] = ticks[i].checked; });
      let ok = false;
      try { ok = save(format.value, { ...last }); } catch (e) { ctx.say(t('cv.machine.failed', { why: String(e?.message || e) }), true); }
      if (ok) dlg.close();
    };
    dlg.addEventListener('close', () => { dlg.remove(); ctx.refocus(); });
    ctx.root.append(dlg);
    update();
    dlg.showModal();
    format.focus();
  }
  return { open };
}
