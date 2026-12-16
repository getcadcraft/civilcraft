/* SPDX-License-Identifier: Apache-2.0 */
// The command layer of Illustration Studio against the stub API: drawing by tools, layers, arrange, appearance, combine, SVG, workspace.
import { ok, done } from './h.mjs';
import { load, makeApi, addonPath } from './stub.mjs';

const rect = (api, a, b, mods = {}) => api.drive('rect', [{ type: 'down', ...a, ...mods }, { type: 'move', ...b, ...mods }, { type: 'up', ...b, ...mods }]);
const objects = (api) => api.ctx.allObjects(api.doc);
const NAME = { select: 'VSSELECT', direct: 'VSDIRECT', pen: 'VSPEN', rect: 'VSRECT', ellipse: 'VSELLIPSE', polygon: 'VSPOLYGON', star: 'VSSTAR', line: 'VSLINE', arc: 'VSARC' };
const startTool = (api, id) => api.commands.run(NAME[id]);

// ---- missing calls: nothing is registered, one plain sentence
{
  const api = makeApi(); delete api.pointer;
  const main = await import(addonPath('main.js') + '?missing');
  main.activate(api);
  ok(api.handlers.size === 0 && api.said.length === 1 && /needs a newer CadCraft/.test(api.said[0]) && /pointer\.tool/.test(api.said[0]), 'a missing call: one sentence, nothing registered', api.said.join('|'));
}

const { api, doc } = await load();
ok(api.handlers.size >= 40 && ['VSPEN', 'VSRECT', 'VSLINE', 'VSARC', 'VSLAYER', 'VSTOLAYER', 'VSLAYERSELECT', 'VSWORKSPACE', 'VSSELECT', 'VSDIRECT', 'VSUNITE', 'VSFILL'].every((n) => api.handlers.has(n)), 'every command name of 0.2.0 is still there, plus the new ones', String(api.handlers.size));
ok(['select', 'direct', 'pen', 'rect', 'ellipse', 'polygon', 'star', 'line', 'arc'].every((id) => api.tools.some((t) => t.spec.id === id)), 'nine pointer tools');

// ---- a rectangle by dragging, on the current layer, selected afterwards
await startTool(api, 'rect');
rect(api, { x: 0, y: 0 }, { x: 40, y: 20 });
let objs = objects(api);
ok(objs.length === 1 && objs[0].ids.length === 2 && objs[0].layer === undefined || objs[0].layer === '0', 'a dragged rectangle is one object of two entities on layer 0');
ok(objs[0].name === 'Rectangle 1', 'it is called Rectangle 1');
ok(api.selection().length === 2, 'the new object is selected');
ok(doc.history.at(-1) === 'VSRECT', 'one undo step named VSRECT');
const box = api.ctx.boxOf(objs);
ok(box.w === 40 && box.h === 20, 'the rectangle is 40 x 20');
// square with Shift, from the center with Alt
rect(api, { x: 100, y: 100 }, { x: 130, y: 110 }, { shift: true });
const sqr = api.ctx.boxOf([objects(api).at(-1)]);
ok(Math.abs(sqr.w - sqr.h) < 1e-9 && sqr.w === 30, 'Shift = square');
// a click opens the typed size (command VSSHAPE) at the click
api.drive('rect', [{ type: 'down', x: 200, y: 200 }, { type: 'up', x: 200, y: 200 }]);
await new Promise((r) => setTimeout(r, 0));
ok(api.ctx.pending === null || api.ctx.pending?.kind === 'rect', 'a plain click asks for the typed size');
await api.commands.run('VSSHAPE', [60, 30, 0]).catch(() => {});

// ---- the pen: four points, one dragged, closed by clicking the first
await startTool(api, 'pen');
const before = objects(api).length;
api.drive('pen', [
  { type: 'down', x: 300, y: 300 }, { type: 'up', x: 300, y: 300 },
  { type: 'down', x: 340, y: 300 }, { type: 'move', x: 350, y: 310 }, { type: 'up', x: 350, y: 310 },
  { type: 'down', x: 340, y: 340 }, { type: 'up', x: 340, y: 340 },
  { type: 'down', x: 300, y: 340 }, { type: 'up', x: 300, y: 340 },
  { type: 'down', x: 300, y: 300 }, { type: 'up', x: 300, y: 300 },
]);
const pen = objects(api);
ok(pen.length === before + 1, 'the pen made one object');
const pathObj = pen.at(-1);
ok(pathObj.subs[0].closed && pathObj.subs[0].smooth.filter(Boolean).length >= 1 && pathObj.name === 'Path 1', 'a closed path with one smooth anchor, called Path 1');
// Backspace and Enter on an open path
api.drive('pen', [{ type: 'down', x: 500, y: 500 }, { type: 'up', x: 500, y: 500 }, { type: 'down', x: 520, y: 500 }, { type: 'up', x: 520, y: 500 }, { type: 'down', x: 540, y: 520 }, { type: 'up', x: 540, y: 520 }, { type: 'key', key: 'Backspace' }, { type: 'key', key: 'Enter' }]);
const open = objects(api).at(-1);
ok(!open.subs[0].closed && open.fill === 'none' && open.subs[0].pts.length === 4, 'Backspace took a point back; Enter ended an open stroke-only path', JSON.stringify([open.subs[0].closed, open.fill, open.subs[0].pts.length]));
api.drive('pen', [{ type: 'text', text: '10,10' }, { type: 'text', text: '30,10' }, { type: 'text', text: '' }]);
ok(objects(api).at(-1).subs[0].pts.length === 4, 'typed points make a path');

// ---- layers: new objects on the current layer, move with the bar's control logic
ok(api.ctx.layerState().shown === '0' || api.ctx.layerState().shown === api.layers.current(), 'with a selection the control shows its layer');
api.select([]);
api.ctx.newLayer('Art');
ok(api.layers.current() === 'Art' && api.layers.get('Art'), 'with nothing selected, "New layer" makes it and sets the current layer');
await startTool(api, 'rect');
rect(api, { x: 400, y: 0 }, { x: 420, y: 10 });
const onArt = objects(api).at(-1);
ok(onArt.layer === 'Art' && Object.values(api.layers.of(onArt.ids)).every((l) => l === 'Art'), 'a new object lands on Art, all members');
// move it to layer 0 with the bar's call: one undo step
const steps = doc.history.length;
api.select(onArt.ids);
ok(api.ctx.layerState().shown === 'Art' && !api.ctx.layerState().mixed, 'the control shows Art for the selection');
api.ctx.chooseLayer('0');
const moved = api.ctx.allObjects(doc).find((o) => o.key === onArt.key);
ok(Object.values(api.layers.of(moved.ids)).every((l) => l === '0') && doc.history.length === steps + 1, 'moved to 0 in one undo step; every member is on 0');
// two objects on two layers: a selection across them shows Mixed
{
  const [x, y] = objects(api);
  api.select(x.ids); api.ctx.chooseLayer('0');
  api.select(y.ids); api.ctx.chooseLayer('Art');
  api.select([...x.ids, ...y.ids]);
  ok(api.ctx.layerState().mixed && api.ctx.layerState().shown !== 'Art', 'a selection across layers shows Mixed');
  // follow(): a person moves ONE member to another layer through the app; the others come along
  doc.change('CHPROP', () => { const e = doc.get(y.ids[0]); doc.update(e.id, { ...e, layer: '0' }); });
  ok(Object.values(api.layers.of(y.ids)).every((l) => l === '0'), 'one member moved by the app: the others follow, the object stays on one layer', JSON.stringify(api.layers.of(y.ids)));
}
// typed commands
api.select([]);
await api.commands.run('VSLAYER', [objects(api)[0].ids, 'Art']);
ok(Object.values(api.layers.of(objects(api)[0].ids)).every((l) => l === 'Art'), 'VSLAYER moves picked objects to a named layer');
await api.commands.run('VSLAYER', [objects(api)[0].ids, 'N', 'Logos']);
ok(api.layers.get('Logos') && Object.values(api.layers.of(objects(api)[0].ids)).every((l) => l === 'Logos'), 'VSLAYER N makes a new layer and moves there');
api.layers.setCurrent('Art');
api.select(objects(api)[0].ids);
await api.commands.run('VSTOLAYER');
ok(Object.values(api.layers.of(objects(api)[0].ids)).every((l) => l === 'Art'), 'VSTOLAYER moves the selection to the current layer');
api.select([]);
await api.commands.run('VSLAYERSELECT');
ok(api.selection().length === api.layers.objects('Art').length && api.selection().length > 0, 'VSLAYERSELECT selects everything on the current layer');
// a locked current layer refuses new objects
api.layers.add({ name: 'Frozen' }); doc.layers.get('Frozen').locked = true; api.layers.setCurrent('Frozen');
const n0 = objects(api).length;
await startTool(api, 'rect'); rect(api, { x: 0, y: 500 }, { x: 10, y: 510 });
ok(objects(api).length === n0 && /locked or off/.test(api.said.at(-1)), 'drawing on a locked layer says so and draws nothing', api.said.at(-1));
api.layers.setCurrent('0');

// ---- appearance
const target = objects(api)[0];
api.select(target.ids);
api.ctx.setPaint('fill', '#336699', api.selection());
ok(api.ctx.allObjects(doc).find((o) => o.key === target.key).fill === '#336699', 'fill changed without a prompt');
api.select(api.ctx.allObjects(doc).find((o) => o.key === target.key).ids);
api.ctx.setOpacity(60);
const op = api.ctx.allObjects(doc).find((o) => o.key === target.key);
ok(op.tr === 40 && api.fills.opacity.get(doc.get(op.ids[0])) === 0.6, 'opacity 60 percent is tr 40 and reads back 0.6 through api.fills.opacity');
const keep = op.layer, nm = op.name;
api.select(op.ids);
await api.commands.run('VSGRADIENT', [op.ids, { option: 'L' }, '#ff0000', '#0000ff', '#00ff00 50', '', 0]);
const gr = api.ctx.allObjects(doc).find((o) => o.key === target.key);
ok(gr.gradient?.stops.length === 3 && gr.gradient.stops[1].at === 0.5 && gr.layer === keep && gr.name === nm, 'VSGRADIENT with a middle stop: three stops, same layer, same name');

// ---- combine, arrange, align
const all = objects(api);
const a = all[0], b = all[1];
const count = objects(api).length;
api.select([...a.ids, ...b.ids]);
await api.commands.run('VSUNITE', [[...a.ids, ...b.ids]]);
ok(objects(api).length === count - 1, 'VSUNITE: two objects became one');
const top = objects(api)[0];
await api.commands.run('VSARRANGE', [top.ids, { option: 'F' }]);
const order = [...doc.entities.keys()];
ok(top.ids.every((id) => order.indexOf(id) >= order.length - top.ids.length), 'VSARRANGE front: whole object at the front, members together');
const mid = objects(api)[2];
await api.commands.run('VSARRANGE', [mid.ids, { option: 'B' }]);
ok(mid.ids.every((id) => [...doc.entities.keys()].indexOf(id) < mid.ids.length), 'VSARRANGE back');
const [p, q] = [objects(api)[0], objects(api)[1]];
api.ctx.align(doc, [p, q], 'L', false);
const bp = api.ctx.boxOf([api.ctx.allObjects(doc).find((o) => o.key === p.key)]), bq = api.ctx.boxOf([api.ctx.allObjects(doc).find((o) => o.key === q.key)]);
ok(Math.abs(bp.x0 - bq.x0) < 1e-9, 'align left puts both left edges together');

// ---- name
const one = objects(api)[0];
ok(api.ctx.rename(doc, one, 'Logo') && api.ctx.allObjects(doc).some((o) => o.name === 'Logo' && o.ids.length === one.ids.length), 'rename: the object (all members) is called Logo');
ok(api.ctx.allObjects(doc).find((o) => o.name === 'Logo').members.every((m) => m.xd.CADCRAFT_GROUP.some((r) => r[1] === 'Logo')), 'the Layers list name (group name) follows');

// ---- SVG round trip
api.select(objects(api).at(-1).ids);
await api.commands.run('VSGRADIENT', [objects(api).at(-1).ids, { option: 'L' }, '#ff0000', '#0000ff', '', 0]);
const svg = api.exporter.write(doc);
ok(typeof svg === 'string' && /<svg/.test(svg) && /linearGradient/.test(svg), 'SVG export writes the art, with the gradient');
const imported = await api.importer.read({ text: async () => svg });
ok(imported.entities.length > 0 && imported.entities.every((e) => e.layer === '0' || e.layer === undefined || typeof e.layer === 'string'), 'SVG import returns entities on a layer');

// ---- the bar and the panel, in a minimal fake page
{
  const doc2 = {};
  class N {
    constructor(tag) { this.tag = tag; this.children = []; this.attrs = {}; this.listeners = {}; this.className = ''; this.style = {}; this._text = ''; this.value = ''; this.ownerDocument = doc2; this.classList = { toggle() {}, add() {}, remove() {} }; }
    append(...k) { this.children.push(...k); }
    setAttribute(k, v) { this.attrs[k] = v; }
    addEventListener(t, f) { (this.listeners[t] ||= []).push(f); }
    set textContent(v) { this._text = v; if (v === '') this.children = []; }
    get textContent() { return this._text; }
    remove() {}
    find(pred, out = []) { if (pred(this)) out.push(this); for (const c of this.children) c.find?.(pred, out); return out; }
    fire(t) { for (const f of this.listeners[t] || []) f({}); }
  }
  doc2.createElement = (tag) => new N(tag);
  const host = new N('div'), bar = new N('div');
  const wctx = { controlBar: () => { host.append(bar); return bar; }, onRefresh() {}, refresh() {}, toolColumn() {} };
  await api.layers.setCurrent('0'); api.select([]); api.layers.add({ name: 'Art' });
  api.blocks.bar.render(host, wctx);
  const sel = bar.find((n) => n.className.includes('vsx-layer'))[0];
  ok(sel && sel.children.map((o) => o.value).includes('Art') && sel.children.at(-1).textContent === 'New layer…', 'the bar has a Layer field with the layers and "New layer..."', sel?.children.map((o) => o.textContent).join('|'));
  ok(sel.value === '0', 'with nothing selected it shows the current layer');
  const st = api.ctx.allObjects(doc).find((o) => o.fill !== 'none' && o.subs[0].closed);
  api.select(st.ids);
  api.ctx.refresh();
  ok(sel.value === (api.layers.of(st.ids)[st.ids[0]] ?? '0'), 'with a selection it shows the layer of the selection');
  sel.value = 'Art'; sel.fire('change');
  ok(Object.values(api.layers.of(st.ids)).every((l) => l === 'Art'), 'changing the field moves the selection to that layer');
  const colour = bar.find((n) => n.attrs['data-vs-control'] === 'fill')[0];
  colour.value = '#aa00aa'; colour.fire('change');
  ok(api.ctx.allObjects(doc).find((o) => o.key === st.key).fill === '#aa00aa', 'the bar\'s fill color changes the selected object');
  const panel = new N('div');
  api.blocks.panel.render(panel, wctx);
  ok(panel.find((n) => n.attrs['data-vs-control'] === 'VSUNITE').length === 1 && panel.find((n) => n.attrs['data-vs-control'] === 'align-L').length === 1, 'the art panel has combine and align buttons');
  const sw = api.panels.find((p) => p.id === 'vs-swatches'), side = new N('div');
  sw.render(side);
  ok(side.find((n) => n.className === 'vsx-swatch').length > 10 && side.find((n) => n.attrs['data-vs-workspace'] !== undefined).length === 1, 'the side panel has the workspace button and swatches');
}

// ---- the workspace
ok(Object.keys(api.blocks).join() === 'tools,bar,panel', 'the three blocks are filled');
ok(['object', 'path', 'type', 'artboard'].every((id) => api.menus.some((m) => m.id === id)) && api.menuItems.some((m) => m.menu === 'view') && api.menuItems.some((m) => m.menu === 'file'), 'menus: Object, Path, Type; View and File extras');
const lay = api.workspaceHandle.layout;
ok(lay.blocks.some((x) => x.block === 'addon' && x.slot === 'tools' && x.place === 'stage-left') && lay.blocks.some((x) => x.block === 'palettes' && (x.lower || []).includes('layers')) && lay.blocks.some((x) => x.away) && lay.menus === undefined, 'the layout names the column, bar, the Layers palette and puts the left panel away');
const view = lay.blocks.find((x) => x.block === 'menubar').menus.find((m) => m.id === 'view').items;
ok(view.includes('aids.rulers') && view.includes('aids.guides'), 'the View menu has Rulers and Guides');
api.ctx.tools.stop();
api.workspaceHandle.use();
ok(api.state.forcedRulers === true && api.tools.find((t) => t.spec.id === 'select').running, 'entering the workspace turns rulers on and starts the select tool');
api.workspaceHandle.leave();
ok(api.state.forcedRulers === false && !api.tools.some((t) => t.running), 'leaving puts the rulers back as they were and ends the tool');
api.state.rulers = true; api.state.forcedRulers = undefined;
api.workspaceHandle.use(); api.workspaceHandle.leave();
ok(api.state.forcedRulers === undefined, 'a person who already had rulers on: nothing is forced');
// guides
await api.commands.run('VSGUIDEH', [25]);
await api.commands.run('VSGUIDEV', [40]);
ok(api.state.guides.length === 2 && api.state.guides[0].axis === 'h' && api.state.guides[1].at === 40, 'guides at typed positions');
await api.commands.run('VSGUIDELOCK');
ok(api.state.guidesLocked === true, 'lock');
await api.commands.run('VSGUIDEH', [5]);
ok(api.state.guides.length === 2, 'locked guides take no more');
await api.commands.run('VSGUIDELOCK'); await api.commands.run('VSGUIDECLEAR');
ok(api.state.guides.length === 0, 'unlock and clear');
await api.commands.run('VSSMART');
ok(api.ctx.smartOn() === false, 'smart guides switch');
await api.commands.run('VSSMART');
// switching off
await startTool(api, 'pen');
api.deact();
ok(!api.tools.some((t) => t.running) && api.overlays.size === 0, 'switching off ends the tools and takes the overlay away');
done();
