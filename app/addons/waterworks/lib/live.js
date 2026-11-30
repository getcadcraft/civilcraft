/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: DOM-free engine */
/**
 * live.js — the whole live-data pass in one call (0.12 WN.14): read, align, compare with the rule-stepped model, look for change, night flow per zone, and where.
 *
 *   analyseLive(water, units, text, setup, { step, start, hours, method, rules, valves, baselineHours, locate, window, dateOrder, timeUnit, ... }) →
 *     { setup, parsed, aligned, compare, anomalies, zones: [zoneNightFlow…], leak: locateLeak result | null, onset, problems }
 *   setup: the text parseSetup reads, or its result. Nothing here sends anything anywhere: the text is whatever the host read from a file or a URL the person chose.
 *
 * HOOK for a live feed from another add-on (the Digital twin work is a different app today; this is the contract if it ever shares a page): the host calls
 * window.ccWaterworks.live.feed(textOrRows) or dispatches the DOM event 'ccwaterworks:readings' with detail { text }.
 */
import { align, parseReadings, parseSetup } from './readings.js';
import { compareToModel, findAnomalies } from './anomaly.js';
import { locateLeak, zoneNightFlow } from './leaks.js';

export function analyseLive(water, units, text, setup, opts = {}) {
  const S = typeof setup === 'string' ? parseSetup(setup) : setup;
  const parsed = parseReadings(text, { tags: S.tags, units, dateOrder: opts.dateOrder, timeUnit: opts.timeUnit, useUncertain: opts.useUncertain, stuckRun: opts.stuckRun });
  const aligned = align(parsed, { step: opts.step, start: opts.start, hours: opts.hours, method: opts.method, gapBins: opts.gapBins });
  const compare = compareToModel(water, units, aligned, { rules: opts.rules, valves: opts.valves, pattern: opts.pattern, patternStep: opts.patternStep, levels: opts.levels, pin: opts.pin, pumpOnQ: opts.pumpOnQ });
  // a zone's total inflow is a sensor of its own (the most sensitive one for a leak): reading = Σ sign · inlet flows, model = the zone's demand × the pattern
  const zones = S.zones.map((z) => zoneNightFlow(water, units, aligned, compare, z, { window: opts.window, smoothBins: opts.smoothBins, meterAcc: opts.meterAcc, legitUncert: opts.legitUncert }));
  for (const z of zones) {
    if (!z.inflow) continue;
    const sg = Math.sqrt(z.inlets.reduce((s, tg) => s + (compare.sensors.get(tg)?.sigma ?? 0) ** 2, 0)) || 1;
    compare.sensors.set('zone:' + z.zone, { tag: 'zone:' + z.zone, kind: 'zone', id: z.zone, sigma: sg, t: aligned.times, obs: z.inflow, model: z.legit, resid: z.inflow.map((v, i) => (v == null ? null : v - z.legit[i])), stats: null });
  }
  const anomalies = findAnomalies(compare, { baselineHours: opts.baselineHours, k: opts.k, h: opts.h, spikeZ: opts.spikeZ, clip: opts.clip, groupHours: opts.groupHours, minSensors: opts.minSensors });
  const ev = anomalies.confirmed[0], onset = opts.from ?? (ev ? ev.since : null);
  let leak = null;
  if (opts.locate !== false && onset != null) {
    const mu0 = new Map([...anomalies.sensors].filter(([, v]) => v.mu0 != null).map(([k, v]) => [k, v.mu0]));
    leak = locateLeak(water, units, aligned, compare, { from: onset, to: opts.to, mu0, maxTimes: opts.maxTimes, probe: opts.probe, amplitude: opts.amplitude, skipTags: opts.skipTags, top: opts.top });
  }
  return { setup: S, parsed, aligned, compare, anomalies, zones, leak, onset, problems: [...S.errors.map((e) => ({ code: e.code, line: e.line })), ...parsed.problems, ...compare.problems] };
}
