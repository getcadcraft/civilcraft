/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: the source's name and licence line are registry data shown by the Address to site window. */
/** Roads, water and green areas (OpenStreetMap) — two open-data sources for "Address to site" (0.14 MW.585 roads, 0.15 MW.799 water and green), one button each. Off until switched on in Settings › Add-ons; they register with site-fetch.js. */
import { registerSource } from '../../site-fetch.js';
import { SOURCE } from './lib/source.js';
import { AREA_SOURCE } from './lib/areas.js';
export function activate() {
  const off = [registerSource(SOURCE), registerSource(AREA_SOURCE)];
  return () => off.forEach((f) => f());
}
