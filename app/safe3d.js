/* SPDX-License-Identifier: Apache-2.0 */
// MW.1278: this app's safe graphics switch (safe-gfx.js is the copy of lib/safegfx). Imported once, so the page reads it once.
import { createSafeGfx } from './safe-gfx.js';

export const safe3d = createSafeGfx({ key: 'civilcraft.safeGraphics' });
