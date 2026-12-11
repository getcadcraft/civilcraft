/* SPDX-License-Identifier: Apache-2.0 */
/**
 * level.mjs: THE one detail setting of the library upgrade job. Shared shape helpers, builders (v.detail), the gate and the agent's
 * instructions all read it. Owner 2026-12-06: about 10,000 triangles per item now; a 20,000 "improved library blocks" round may come later
 * in 2027. To do that round, change TRIANGLE_CAP here and run generate.mjs again for the families already built (docs/LIBRARY-UPGRADE.md).
 */
export const TRIANGLE_CAP = 10000;                    // the gate fails above this unless the manifest states a reasoned exception
export const TRIANGLE_FLOOR = 500;                    // below this only a truly basic object, with a reason
export const TRIANGLE_HARD = TRIANGLE_CAP * 1.5;      // never above this, reason or not
export const WARN_BYTES = (TRIANGLE_CAP / 1000) * 35 * 1024;   // 350 KB at 10,000
export const MAX_BYTES = (TRIANGLE_CAP / 1000) * 60 * 1024;    // 600 KB at 10,000

/** A segment count written for the 10,000 level, scaled to the current cap: seg(16) = 16 now, 23 at 20,000. */
export const seg = (n, min = 3) => Math.max(Math.min(min, n), Math.round(n * Math.sqrt(TRIANGLE_CAP / 10000)));
export const detail = () => ({ cap: TRIANGLE_CAP, level: TRIANGLE_CAP / 10000, seg });
