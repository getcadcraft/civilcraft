/* SPDX-License-Identifier: Apache-2.0 */
/**
 * main.js — demo-junction: a switchable-by-default add-on built entirely on the existing api.civil (1.6).
 *
 * It asks for no special model permission and never sees the Project object or raw project state.
 * "Create demo junction" passes a pure builder to api.civil.change(), which runs api.civil.trial() on a
 * scratch project first and then commits ONE attributed undo step; "Clear demo junction" uses
 * api.civil.erase() on the corridors this add-on owns (def.by === add-on id). A mass edit needs explicit
 * confirmation in the panel (check box or a second click).
 */

export const ADDON_ID = 'demo-junction';
const HALF = 40;

/** A pure builder over api.civil's tx: no DOM, no Project, no direct state mutation. */
export function buildDemo(api) {
  return (tx) => {
    const als = api.civil.alignments().filter((a) => a.ok);
    if (als.length < 2) tx.fail('Need at least two alignments with a solvable geometry.');
    const crossings = tx.crossings(als[0].id, als[1].id);
    const first = api.civil.line(als[0].id), last = api.civil.line(als[1].id);
    const mid = (ln) => ln ? ln.pointAt((ln.start + ln.end) / 2) : null;
    const at = crossings[0] || mid(first) || mid(last);
    if (!at) tx.fail('No crossing or midpoint found on the first two alignments.');
    const x = at.x, y = at.y, r = HALF;
    const ring = [[x - r, y - r], [x + r, y - r], [x + r, y + r], [x - r, y + r], [x - r, y - r]]
      .map(([px, py]) => ({ x: px, y: py, z: 0 }));
    const id = tx.featureLine('demo-ring', { name: 'Demo junction boundary', pts: ring, closed: true });
    tx.corridor({ name: 'Demo junction', members: [als[0].id, als[1].id], about: 'Demo junction', plan: true, boundary: id });
    tx.define({ site: 'demo-junction' }, [als[0].id, als[1].id]);
    tx.note('Demo junction built on api.civil');
  };
}

export function demoCorridors(api) {
  // api.civil.corridors() already lists only this add-on's corridors (def.by === addon.id);
  // def is the plain data passed to tx.define(), so use our own site marker here.
  return api.civil.corridors().filter((c) => c.def?.site === ADDON_ID);
}

export function demoStats(api) {
  const own = demoCorridors(api);
  const undo = api.model.read((p) => (p.undoStack.length ? p.undoStack[p.undoStack.length - 1].label : ''));
  return { corridors: own.length, parts: own.reduce((n, c) => n + (c.parts?.length || 0), 0), undo };
}

/** Dry-run first; actual change is one undo step attributed to this add-on. `confirm: true` is required. */
export function createDemo(api, { confirm = false } = {}) {
  if (!confirm) return { ok: false, errors: ['Confirmation required'] };
  if (demoCorridors(api).length) return { ok: false, errors: ['Demo junction already exists'] };
  return api.civil.change('addon.' + ADDON_ID + ': create demo junction', buildDemo(api));
}

/** Erase only corridors owned by this add-on; user lines and other add-ons' corridors stay. */
export function clearDemo(api) {
  const own = demoCorridors(api);
  if (!own.length) return false;
  for (const c of own) api.civil.erase(c.id, 'addon.' + ADDON_ID + ': clear demo junction');
  return true;
}

export function activate(api) {
  if (typeof api.civil?.change !== 'function' || typeof api.civil?.erase !== 'function') {
    throw new Error('demo-junction needs api.civil (add-on API 1.6)');
  }
  let body = null, armed = false, alive = true;
  const nodes = {};
  const refresh = () => {
    if (!body || !alive) return;
    const st = demoStats(api);
    if (nodes.corridors) nodes.corridors.textContent = String(st.corridors);
    if (nodes.parts) nodes.parts.textContent = String(st.parts);
    if (nodes.undo) nodes.undo.textContent = st.undo || '—';
    if (nodes.confirm) nodes.confirm.textContent = armed ? 'Click "Create demo junction" again to confirm.' : '';
  };
  const create = () => {
    if (!alive) return;
    if (!(nodes.box && nodes.box.checked) && !armed) { armed = true; refresh(); return; }
    armed = false;
    const r = createDemo(api, { confirm: true });
    if (r && r.errors?.length && nodes.confirm) nodes.confirm.textContent = r.errors.join(' ');
    refresh();
  };
  const clear = () => { if (alive) { clearDemo(api); refresh(); } };

  api.ui.toolbarGroup({
    id: 'demo-junction', label: 'Demo junction',
    tools: [
      { id: 'create', label: 'Create demo junction', icon: 'bi-plus-square', run: create },
      { id: 'clear', label: 'Clear demo junction', icon: 'bi-trash', run: clear },
    ],
  });
  body = api.ui.panelSection({
    id: 'demo-junction', title: 'Demo junction', side: 'right',
    render(el) {
      const d = el.ownerDocument;
      const p = (text) => { const x = d.createElement('p'); x.textContent = text; return x; };
      const row = (name, key) => {
        const div = d.createElement('div');
        div.textContent = name + ': ';
        nodes[key] = d.createElement('span');
        div.append(nodes[key]);
        return div;
      };
      nodes.box = d.createElement('input');
      nodes.box.type = 'checkbox';
      const lab = d.createElement('label');
      lab.append(nodes.box, d.createTextNode(' Confirm creating a demo junction corridor'));
      const actions = d.createElement('div');
      actions.className = 'demo-actions';
      const btn = (text, run) => {
        const b = d.createElement('button');
        b.type = 'button';
        b.className = 'btn btn-sm-cc';
        b.textContent = text;
        b.addEventListener('click', run);
        return b;
      };
      actions.append(btn('Create demo junction', create), btn('Clear demo junction', clear));
      nodes.confirm = p('');
      el.append(lab, actions, nodes.confirm, row('Demo corridors', 'corridors'), row('Demo parts', 'parts'), row('Last undo step', 'undo'));
      refresh();
    },
  });
  const offModel = api.model.onChange(refresh);
  const offCivil = api.civil.onChange(refresh);
  const deactivate = () => { alive = false; offModel(); offCivil(); body = null; };
  api.onDeactivate(deactivate);
  refresh();
  return deactivate;
}
