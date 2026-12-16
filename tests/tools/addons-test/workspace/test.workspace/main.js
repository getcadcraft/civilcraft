/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — a test add-on: its words are the test's. */
// The smallest add-on that brings its own workspace through api.workspace (VX.3): commands, a layout, the content of its blocks, a menu and File entries.
export async function activate(api) {
  const ran = (globalThis.__wsRan ||= []);
  api.commands.add('WSPEN', [], async () => { ran.push('WSPEN'); });
  api.commands.add('WSBOX', [], async () => { ran.push('WSBOX'); });
  api.commands.add('WSIMPORT', [], async () => { ran.push('WSIMPORT'); });

  const layout = await (await fetch(api.url('layout.json'))).text();
  const ws = api.workspace;
  if (!ws) throw new Error('no api.workspace');
  const handle = ws.register(layout, { commands: { WSPEN: { label: 'Pen', icon: 'bi-vector-pen', key: 'P' }, WSBOX: { label: 'Box', icon: 'bi-square' }, WSIMPORT: { label: 'Import…' } } });
  ws.block('tools', { render(el, ctx) {
    ctx.toolColumn([
      { id: 'draw', label: 'Draw', tools: [{ command: 'WSPEN', icon: 'vector-pen', label: 'Pen' }, { command: 'WSBOX', icon: 'square', label: 'Box' }] },
      { id: 'misc', label: 'More', tools: [{ run: () => ran.push('run-tool'), icon: 'star', label: 'Star' }] },
    ]);
  } });
  ws.block('bar', { render(el, ctx) {
    const bar = ctx.controlBar();
    const label = document.createElement('label'); label.className = 'ws-addon-field'; label.textContent = 'Width ';
    const input = document.createElement('input'); input.type = 'number'; input.value = '1'; input.className = 'field-cc'; input.setAttribute('aria-label', 'Width');
    label.append(input); bar.append(label);
    const note = document.createElement('span'); bar.append(note);
    ctx.onRefresh((s) => { note.textContent = ' ' + (s.selection ? s.selection.length : 0) + ' selected'; });
  } });
  ws.menu({ id: 'object', label: 'Object', after: 'edit', items: [{ command: 'WSPEN' }, { command: 'WSBOX', label: 'Box' }, null, { run: () => ran.push('menu-run'), label: 'Run a function' }] });
  ws.menuItems('file', [{ command: 'WSIMPORT' }, null], { at: 'start' });
  // a second layout: the add-on's own block above the palettes in the right panel (the shape the spec example shows), for the layout-engine checks
  const panelLayout = { format: 'cadcraft-workspace', version: 2, id: 'panel-workspace', name: 'Panel workspace', blocks: [
    { block: 'menubar', place: 'top', order: 0, shell: true, menus: [{ id: 'file', name: 'File', items: ['file.new', 'file.open', 'file.save'] }] },
    { block: 'addon', slot: 'panel', place: 'right-panel', order: 0, label: 'Add-on panel' },
    { block: 'palettes', place: 'right-panel', order: 1, lower: ['layers'] },
    { block: 'toolbar', place: 'none' }] };
  globalThis.__wsHandle2 = ws.register(panelLayout);
  ws.block('panel', { render(el) { const p = document.createElement('div'); p.className = 'ws-test-panel'; p.style.minHeight = '80px'; p.textContent = 'Add-on panel content'; el.append(p); } });
  api.__handle = handle;
  globalThis.__wsHandle = handle;
}
