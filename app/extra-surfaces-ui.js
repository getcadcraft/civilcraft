/* SPDX-License-Identifier: Apache-2.0 */
/**
 * extra-surfaces-ui.js — the "Extra surfaces" block under the Surface section (civilcraft#6). The list of extra TIN surfaces a project holds:
 * per row its name, size, Show in 3D, Rename, Use as existing ground, Remove. Words come from lang/en.json (xs.*). Redrawn by the page's refresh.
 *
 *   renderExtraSurfaces(host, project, say)
 */
import { t } from './i18n.js';

export function renderExtraSurfaces(host, project, say) {
  const list = project.extraList(), doc = host.ownerDocument;
  if (!list.length) { host.replaceChildren(); host.hidden = true; return; }
  host.hidden = false;
  const el = (tag, props = {}, ...kids) => { const e = Object.assign(doc.createElement(tag), props); e.append(...kids); return e; };
  const link = (label, fn) => el('button', { type: 'button', className: 'cv-linkbtn', onclick: fn }, label);
  host.replaceChildren(
    el('h3', { className: 'cv-subh' }, t('xs.h')),
    el('p', { className: 'cv-note' }, t('xs.note')),
    ...list.map((m) => {
      const show = el('input', { type: 'checkbox', checked: m.show !== false, onchange: () => project.showExtraSurface(m.id, show.checked) });
      const row = el('div', { className: 'cv-xs-row' });
      row.setAttribute('data-xs', m.id);
      row.append(
        el('div', {}, el('strong', {}, m.name), ' ', el('span', { className: 'cv-unit' }, t('xs.row.info', { points: m.nPts.toLocaleString('en-US'), tris: m.nTris.toLocaleString('en-US') }))),
        el('label', { className: 'cv-check' }, show, ' ', t('xs.show')),
        el('div', { className: 'cv-links' },
          link(t('xs.ground'), () => { if (project.useExtraAsGround(m.id)) say(t('xs.say.ground', { name: m.name })); }),
          link(t('xs.rename'), () => { const v = doc.defaultView.prompt(t('xs.rename.prompt'), m.name); if (v) project.renameExtraSurface(m.id, v); }),
          link(t('xs.remove'), () => { if (project.removeExtraSurface(m.id)) say(t('xs.say.removed', { name: m.name })); })));
      return row;
    }));
}
