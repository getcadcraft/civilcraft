/* SPDX-License-Identifier: Apache-2.0 */
/**
 * save-keeps-undo-test.mjs — MW.531: saving keeps the change list (ifc-edit.js IfcEditor.markSaved / dirty / unsavedSteps).
 *   node bin/test-bimcraft.mjs --savekeep
 */
import path from 'node:path';

export async function saveKeepsUndoMode({ APP, IfcModel, WebIFC, quiet, fixtureBytes }) {
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  let bad = 0, good = 0;
  const ok = (cond, label) => { if (cond) good++; else bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label); };
  const engine = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((x) => engine.load(x))(await fixtureBytes());
  const ed = new IfcEditor(WebIFC, engine);
  const wall = [...Array.from({ length: 2000 }, (_, i) => i + 1)].find((id) => { try { return ed.api.GetLine(ed.mid, id, false)?.Name?.value === 'W-101'; } catch { return false; } });
  const tag = () => ed.api.GetLine(ed.mid, wall, false).Tag?.value ?? null;
  const tag0 = tag();
  ok(wall && !ed.dirty && ed.unsavedSteps === 0, 'a file just opened: nothing unsaved');
  ed.setAttribute(wall, 'Tag', 'mine');
  ed.setAttribute(wall, 'Tag', 'addon');
  ed.setAttribute(wall, 'Tag', 'assistant');
  ok(ed.dirty && ed.unsavedSteps === 3, 'three steps: unsaved, 3');
  ed.markSaved();
  ok(!ed.dirty && ed.unsavedSteps === 0 && ed.changes.length === 3, 'saved: the list is kept, nothing unsaved');
  ed.undo(); ed.undo(); ed.undo();
  ok(tag() === tag0 && ed.changes.length === 0 && ed.dirty && ed.unsavedSteps === 3, 'Undo three times after the save: all three undone, unsaved');
  ed.redo(); ed.redo();
  ok(ed.dirty && ed.unsavedSteps === 1, 'two redone: still one step from the saved file');
  ed.redo();
  ok(tag() === 'assistant' && !ed.dirty && ed.unsavedSteps === 0, 'redone to the saved step: saved again');
  ed.undo(); ed.setAttribute(wall, 'Tag', 'other');
  ok(ed.dirty && ed.unsavedSteps === 2, 'undone below the save, then a different change: unsaved (one undone, one new)');
  ed.markSaved();
  const mark = ed.changes.length;
  ed.setAttribute(wall, 'Tag', 'g1'); ed.setAttribute(wall, 'Tag', 'g2'); ed.group(mark, 'two at once');
  ok(ed.dirty && ed.unsavedSteps === 1, 'a grouped step after a save: 1 unsaved');
  ed.undo();
  ok(!ed.dirty && tag() === 'other', 'undoing the group returns to the saved state');
  ed.redo();
  ok(ed.dirty && ed.unsavedSteps === 1, 'and redoing it is unsaved again');
  const run = () => ({ journal: { created: [], before: new Map() }, id: null, ids: [] });
  const co = { key: 'field', merge: (a) => a };
  ed.modelChange(run, { label: 'a', coalesce: co });
  ed.markSaved();
  const n = ed.changes.length;
  ed.modelChange(run, { label: 'b', coalesce: co });
  ok(ed.changes.length === n + 1 && ed.dirty, 'a quick second edit of one field is not folded into the step a save holds');
  ed.modelChange(run, { label: 'c', coalesce: co });
  ok(ed.changes.length === n + 1, '…and folds into the newer step as before');
  console.log('\n' + good + ' passed, ' + bad + ' failed');
  return bad ? 1 : 0;
}
