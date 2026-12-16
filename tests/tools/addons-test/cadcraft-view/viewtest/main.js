/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — a test fixture. */
/**
 * Test view API (VX.4): the example of docs/ADDONS-SPEC.md §5.4 — a press-drag rectangle tool with a rubber band on the overlay —
 * plus what the browser check drives: the view's change events, draw order and a gradient with four stops.
 */
export function activate(api) {
  globalThis.__vx = { api, changes: 0, cursors: 0, cancels: 0, events: [] };
  const rubber = { a: null, b: null };
  api.overlay.add({
    id: 'rubber',
    draw(ctx, v) {
      if (!rubber.a || !rubber.b) return;
      const a = v.toScreen(rubber.a), b = v.toScreen(rubber.b);
      ctx.strokeStyle = '#e0245e'; ctx.lineWidth = 2; ctx.setLineDash([6, 4]);
      ctx.strokeRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
      ctx.fillStyle = 'rgba(224, 36, 94, 0.12)';
      ctx.fillRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
    },
  });
  const tool = api.pointer.tool({
    id: 'rect', snap: true, cursor: 'crosshair',
    onDown(ev) { globalThis.__vx.events.push('down'); rubber.a = { x: ev.x, y: ev.y }; rubber.b = { x: ev.x, y: ev.y }; api.overlay.redraw(); },
    onMove(ev) { if (ev.down && rubber.a) { rubber.b = { x: ev.x, y: ev.y }; api.overlay.redraw(); } },
    onUp(ev) {
      globalThis.__vx.events.push('up');
      const a = rubber.a; rubber.a = rubber.b = null; api.overlay.redraw();
      if (!a || ev.cancelled || !ev.dragged) return;
      api.doc.change('VXRECT', () => api.doc.add({ type: 'poly', closed: true, layer: api.doc.current?.layer || '0', pts: [{ x: a.x, y: a.y, b: 0 }, { x: ev.x, y: a.y, b: 0 }, { x: ev.x, y: ev.y, b: 0 }, { x: a.x, y: ev.y, b: 0 }] }));
    },
    onCancel() { globalThis.__vx.cancels++; rubber.a = rubber.b = null; api.overlay.redraw(); },
  });
  globalThis.__vx.tool = tool;
  api.commands.add('VXRECT', [], async () => { tool.start(); }, { help: 'Press-drag rectangle (test).' });
  api.view.onChange(() => { globalThis.__vx.changes++; });
  api.view.onCursor(() => { globalThis.__vx.cursors++; });
}
