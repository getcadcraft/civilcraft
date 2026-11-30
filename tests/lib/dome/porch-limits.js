/* SPDX-License-Identifier: Apache-2.0 */
/** porch-limits.js — what may be typed for a covered porch (0.12 DOME.16). No imports, so model.js stays free of the geometry. The limits are ours, not from a standard. */
export const PORCH_LIMITS = { porchDepth: [500, 30000], porchWall: [60, 400], porchArchWidth: [600, 20000], porchArchHeight: [1500, 20000] };
export const END_KINDS = ['interior', 'exterior'];
