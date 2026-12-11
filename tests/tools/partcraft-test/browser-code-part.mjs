#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-code-part.mjs: 0.14 MW.454 in the lab page (https://getcadcraft.com/lab/partcraft, headless Chromium): File > Part from a code. A code is typed,
 * its fields are shown with meaning and value, a wrong size and a length not in the table say what they allow, a field changed in the window writes
 * the code again, Make part opens the bolt (a real solid) with the code as its Part number, the file keeps the code, and a bolt changed by hand says
 * the code no longer matches.
 *   PC_EXACT=0 node tools/partcraft-test/browser-code-part.mjs [--state <file>] [--out <dir>]
 */
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, built, shot } = h;
const typeCode = async (v) => { await page.fill('[data-code-input]', v); await page.waitForTimeout(150); };
const errCode = () => page.evaluate(() => document.querySelector('[data-code-error]')?.dataset.codeError || '');
const errText = () => page.evaluate(() => document.querySelector('[data-code-error]')?.textContent || '');
try {
  await h.open(); await built(); await page.waitForTimeout(800);
  await pc(() => document.querySelector('[data-autosave-dialog]')?.close());
  await page.click('.pc-tools [data-cmd="code-part"]');
  const ask = page.locator('.pc-dialog button[data-key="discard"]');
  if (await ask.count()) await ask.click();
  await page.waitForSelector('[data-code-window]');
  ok((await errCode()) === 'hint', '1: the empty window says what to type');
  await typeCode('ISO 4017 M8x30');
  const rows = await page.evaluate(() => [...document.querySelectorAll('[data-code-row]')].map((r) => r.dataset.codeRow + '=' + (r.querySelector('select')?.selectedOptions[0]?.textContent || r.querySelector('input').value)));
  ok(rows.join() === 'size=M8,length=30' && (await errCode()) === '', '2: the fields show: ' + rows.join(', '));
  await shot('mw454-1-fields');
  await typeCode('ISO 4017 M7x30');
  ok((await errCode()) === 'bad_choice' && /Allowed: .*M8/.test(await errText()), '3: a size the template lacks names the allowed sizes: ' + (await errText()).slice(0, 100));
  await typeCode('ISO 4017 M8x31');
  ok((await errCode()) === 'not_in_table' && /Allowed: .*30/.test(await errText()), '4: a length not in the table names the lengths: ' + (await errText()).slice(0, 100));
  await typeCode('ISO 4017 M8x30');
  await page.fill('[data-code-field="length"]', '40'); await page.dispatchEvent('[data-code-field="length"]', 'change'); await page.waitForTimeout(150);
  const line = await page.inputValue('[data-code-input]');
  ok(line === 'ISO 4017 M8x40', '5: a field changed in the window writes the code again: ' + line);
  await page.click('.pc-dialog button[data-key="make"]');
  await page.waitForFunction(() => window.partcraft.part?.codePart?.code === 'ISO 4017 M8x40', null, { timeout: 60000 });
  await built();
  const made = await pc(() => { const w = window.partcraft, p = w.part, f = (p.props?.fields || p.props || []); return { code: p.codePart.code, vol: w.regen?.stats?.volume || 0, number: JSON.stringify(p.props).includes('ISO 4017 M8x40'), dirty: !!w.dirty }; });
  ok(made.code === 'ISO 4017 M8x40' && made.vol > 1000 && made.number, '6: the bolt is made, a solid of ' + Math.round(made.vol) + ' mm3, with the code as its Part number');
  const text = await pc(() => { const w = window.partcraft, j = w.P.toJSON(w.part); return typeof j === 'string' ? j : JSON.stringify(j); });
  await pc((t) => window.partcraft.openText(t, 'Bolt.partcraft.json'), text); await built();
  const back = await pc(() => window.partcraft.part.codePart?.code);
  ok(back === 'ISO 4017 M8x40' && /"codePart"/.test(text), '7: the saved file keeps the code: ' + back);
  const same = await pc(async () => { const C = await import('/assets/apps/partcraft/dev/code-part.js'); return C.codeStatus(window.partcraft.part); });
  ok(same === 'ok', '8: the code matches the part: ' + same);
  await pc(async () => { const w = window.partcraft; w.commit('by hand', () => { const v = w.part.params.vars.find((x) => x.name === 'l'); v.expr = '77'; }); });
  await built();
  const off = await pc(async () => { const C = await import('/assets/apps/partcraft/dev/code-part.js'); return C.codeStatus(window.partcraft.part); });
  ok(off === 'mismatch', '9: a part changed by hand says the code no longer matches: ' + off);
  // a nut, from the window again, over the open part
  await page.click('.pc-tools [data-cmd="code-part"]');
  const ask2 = page.locator('.pc-dialog button[data-key="discard"]');
  if (await ask2.count()) await ask2.click();
  await page.waitForSelector('[data-code-window]');
  ok((await page.inputValue('[data-code-input]')) === 'ISO 4017 M8x40', '10: the window opens with the code of the open part');
  await typeCode('ISO 4032 M10');
  ok((await errCode()) === '', '11: a nut code reads: ' + (await errText()));
  await page.click('.pc-dialog button[data-key="make"]');
  await page.waitForFunction(() => window.partcraft.part?.codePart?.code === 'ISO 4032 M10', null, { timeout: 60000 });
  await built();
  ok((await pc(() => window.partcraft.regen?.stats?.volume || 0)) > 500, '12: the nut is a solid');
  // 13-15: the parts list of an assembly shows the code as the part number; a part changed by hand says so
  const boltText = await (async () => { await page.click('.pc-tools [data-cmd="code-part"]'); const a = page.locator('.pc-dialog button[data-key="discard"]'); if (await a.count()) await a.click(); await page.waitForSelector('[data-code-window]'); await typeCode('ISO 4017 M8x30'); await page.click('.pc-dialog button[data-key="make"]'); await page.waitForFunction(() => window.partcraft.part?.codePart?.code === 'ISO 4017 M8x30', null, { timeout: 60000 }); await built(); return pc(() => window.partcraft.P.toJSON(window.partcraft.part)); })();
  const asmText = (name, handLength) => page.evaluate(async ([text, nm, hand]) => {
    const A = await import('/assets/apps/partcraft/dev/assembly.js'), P = await import('/assets/apps/partcraft/dev/part.js');
    const part = P.readPart(JSON.parse(text));
    if (hand) part.params.vars.find((v) => v.name === 'l').expr = String(hand);
    const asm = A.newAssembly(nm); A.insertPart(asm, part); return A.toJSON(asm);
  }, [boltText, name, handLength]);
  const numberCell = async () => { await page.waitForSelector('table[data-bom] tbody tr[data-bom-row] [data-bom-cell="number"]', { timeout: 30000 }); return page.locator('table[data-bom] tbody tr[data-bom-row] [data-bom-cell="number"]').first(); };
  await pc(([t, n]) => window.partcraft.openText(t, n), [await asmText('Frame', 0), 'Frame.partcraft-asm.json']); await built(); await page.waitForTimeout(600);
  const cell1 = await numberCell();
  ok(((await cell1.textContent()) || '').trim() === 'ISO 4017 M8x30' && (await cell1.getAttribute('data-code-off')) === null, '13: in an assembly the parts list shows the code as the part number: ' + (await cell1.textContent()));
  await shot('mw454-2-parts-list');
  await pc(([t, n]) => window.partcraft.openText(t, n), [await asmText('Frame2', 77), 'Frame2.partcraft-asm.json']); await built(); await page.waitForTimeout(600);
  const cell2 = await numberCell();
  ok((await cell2.getAttribute('data-code-off')) !== null && /no longer matches/.test((await cell2.getAttribute('title')) || ''), '14: a part changed by hand: the parts list says the code no longer matches: ' + (await cell2.getAttribute('title')));
  // 15-22: the template editor: a spacer from a generator script, saved, exported, imported, kept in the file
  await page.click('.pc-tools [data-cmd="code-part"]');
  for (const k of ['discard']) { const a = page.locator('.pc-dialog button[data-key="' + k + '"]'); if (await a.count()) await a.click(); }
  await page.waitForSelector('[data-code-window]');
  await page.click('.pc-dialog button[data-key="templates"]');
  await page.waitForSelector('[data-tpl-window]');
  const trows = () => page.evaluate(() => [...document.querySelectorAll('[data-tpl-row]')].map((r) => r.dataset.tplRow + '=' + r.querySelector('td').textContent));
  const msgKind = () => page.evaluate(() => document.querySelector('[data-tpl-message]')?.dataset.tplMessage || '');
  ok((await msgKind()) === 'reads' && (await trows()).join() === 'od=12 mm,bore=6 mm,len=20 mm,mat=A = alu', '15: the editor reads SP-12-6-20-A: ' + (await trows()).join(', '));
  await shot('mw454-3-editor');
  await page.fill('[data-tpl-test]', 'SP-12-6-20.5'); await page.waitForTimeout(100);
  ok((await msgKind()).startsWith('read:'), '16: a wrong test code names the problem: ' + (await msgKind()) + ' ' + (await page.textContent('[data-tpl-message]')).slice(0, 80));
  await page.fill('[data-tpl-test]', 'SP-12-6-20-A'); await page.waitForTimeout(100);
  await page.click('[data-tpl-save]'); await page.waitForTimeout(150);
  const saved = await pc(() => (window.partcraft.part.codeTemplates || []).map((x) => x.name));
  ok(saved.join() === 'Spacer', '17: Save keeps the template in the open file: ' + saved.join());
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-tpl-export]')]);
  const expPath = '/tmp/claude-0/mw454-spacer.code-template.json'; await dl.saveAs(expPath);
  const fs = await import('node:fs'); const exported = JSON.parse(fs.readFileSync(expPath, 'utf8'));
  ok(exported.cadcraft === 'part-code-template' && exported.name === 'Spacer' && exported.target.script.text.includes('@generator Spacer'), '18: Export writes the template as a file: ' + dl.suggestedFilename());
  exported.name = 'Spacer B'; fs.writeFileSync(expPath, JSON.stringify(exported));
  await page.setInputFiles('[data-tpl-file]', expPath); await page.waitForTimeout(400);
  ok(JSON.parse(await page.inputValue('[data-tpl-text]')).name === 'Spacer B', '19: Import reads a template file into the editor');
  await page.click('.pc-dialog button[data-key="make"]');
  await page.waitForFunction(() => window.partcraft.part?.codePart?.code === 'SP-12-6-20-A', null, { timeout: 90000 });
  await page.waitForFunction(() => { const g = window.partcraft.part.features.find((f) => f.type === 'generated'); return g && g.mesh; }, null, { timeout: 120000 });
  await built();
  const sp = await pc(() => { const w = window.partcraft, p = w.part, g = p.features.find((f) => f.type === 'generated'); const bb = w.regen?.stats?.bbox || w.regen?.stats?.size || null; return { g: g ? g.inputs : null, vol: w.regen?.stats?.volume || 0, bb, number: JSON.stringify(p.props).includes('SP-12-6-20-A'), tpl: (p.codeTemplates || []).map((x) => x.name) }; });
  const want = Math.PI / 4 * (144 - 36) * 20;
  ok(sp.g && sp.g.od === 12 && sp.g.bore === 6 && sp.g.len === 20 && sp.g.mat === 'alu' && sp.number, '20: the spacer is made from the generator script with od 12, bore 6, length 20, material alu');
  ok(Math.abs(sp.vol - want) / want < 0.08, '21: the spacer solid is ' + Math.round(sp.vol) + ' mm3 (a tube 12/6 x 20 is ' + Math.round(want) + ')' + (sp.bb ? ' ' + JSON.stringify(sp.bb) : ''));
  const stext = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  await pc((t) => window.partcraft.openText(t, 'Spacer.partcraft.json'), stext); await built();
  const again = await pc(() => ({ code: window.partcraft.part.codePart?.code, tpl: window.partcraft.part.codePart?.template?.name, saved: (window.partcraft.part.codeTemplates || []).map((x) => x.name) }));
  ok(again.code === 'SP-12-6-20-A' && again.tpl === 'Spacer B' && again.saved.includes('Spacer'), '22: reopened, the file keeps the code and the template: ' + JSON.stringify(again));
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join('; ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();
