/* SPDX-License-Identifier: Apache-2.0 */
// The browser tests pick a tool in the grouped column: the group button shows the tool used last, so a tool that is not the one shown is
// chosen the way a person does it, from the group's fly-out (right-click the group button, click the tool).
export async function pickTool(page, cmd) {
  const direct = page.locator('.ws-addon-tool[data-cmd="' + cmd + '"]').first();
  if (await direct.count()) { await direct.scrollIntoViewIfNeeded({ timeout: 2000 }).catch(() => {}); await direct.click({ timeout: 3000 }); return 'direct'; }
  const group = page.locator('.ws-addon-tool[data-cmds~="' + cmd + '"]').first();
  await group.scrollIntoViewIfNeeded({ timeout: 2000 }).catch(() => {});
  await group.click({ button: 'right', timeout: 3000 });
  await page.locator('.ws-addon-fly .ws-addon-row[data-cmd="' + cmd + '"]').first().click({ timeout: 3000 });
  return 'fly';
}
