import test from 'node:test';
import assert from 'node:assert/strict';
import { ALLOWED_HOSTS, NETWORK_SOURCES, allowedUrl, fetchSource } from '../src/network-sources.js';
import { ADDON_CATALOG, allActions } from '../src/addon-catalog.js';
import { createAddonToolsHub } from '../src/addon-tools-hub.js';

test('all network actions point to a known, allowlisted source', () => {
  const netActions = allActions().filter((a) => a.needsNetwork);
  assert.ok(netActions.length >= 9);
  for (const a of netActions) {
    assert.ok(a.networkSource && NETWORK_SOURCES[a.networkSource], `missing networkSource for ${a.addon}.${a.key}`);
  }
  assert.equal(ADDON_CATALOG.find((a) => a.id === 'climate-futures').actions[0].needsNetwork, false);
  for (const host of ALLOWED_HOSTS) assert.equal(allowedUrl('https://' + host + '/x'), true);
  assert.equal(allowedUrl('https://evil.example/x'), false);
});

test('fetchSource calls the live endpoint shape and parses JSON', async () => {
  const reqs = [];
  const fakeFetch = async (url, init) => {
    reqs.push({ url, init });
    if (url.includes('altimetrie')) return { ok: true, text: async () => '{"elevations":[{"lon":2.3522,"lat":48.8566,"z":34.83}]}' };
    if (url.includes('overpass')) return { ok: true, text: async () => '{"elements":[{"type":"way","id":1,"tags":{"building":"yes"},"geometry":[{"lon":2.35,"lat":48.85}]}]}' };
    return { ok: true, text: async () => '{"features":[{"properties":{"label":"10 Rue de la Paix"}}]}' };
  };
  const alti = await fetchSource('fr-rgealti', { lat: 48.8566, lon: 2.3522 }, { fetchImpl: fakeFetch });
  assert.equal(alti.ok, true);
  assert.equal(alti.values.z, 34.83);
  const overpass = await fetchSource('osm-overpass', { bbox: [2.35, 48.85, 2.36, 48.86] }, { fetchImpl: fakeFetch });
  assert.equal(overpass.ok, true);
  assert.equal(overpass.values.count, 1);
  assert.equal(reqs[1].init.method, 'POST');
  assert.equal(await fetchSource('unknown', {}, { fetchImpl: fakeFetch }).then((x) => x.status), 'unsupported');
});

test('Germany elevation source and live site_context compose terrain + buildings + roads', async () => {
  const urls = [];
  const fakeFetch = async (url) => {
    urls.push(url);
    if (url.includes('api.open-meteo.com/v1/elevation')) {
      const lats = new URL(url).searchParams.get('latitude').split(',');
      return { ok: true, text: async () => JSON.stringify({ elevation: lats.map(() => 520) }) };
    }
    return { ok: true, text: async () => JSON.stringify({ elements: [{ type: 'way', id: 1, tags: { building: 'yes', 'building:levels': '4' }, geometry: [{ lon: 11.58, lat: 48.13 }] }] }) };
  };
  const elev = await fetchSource('elevation', { points: [{ lat: 48.1351, lon: 11.5820 }, { lat: 48.1361, lon: 11.5830 }] }, { fetchImpl: fakeFetch });
  assert.equal(elev.ok, true);
  assert.equal(elev.values.count, 2);
  assert.equal(elev.values.points[0].z, 520);
  assert.equal(allowedUrl('https://s3.amazonaws.com/elevation-tiles-prod/terrarium/12/1/1.png'), true);

  const hub = createAddonToolsHub({ httpFetch: fakeFetch });
  const ctxDef = hub.toolDefinitions().find((d) => d.name === 'civil_addon_site_context');
  const ctx = await ctxDef.run({ lat: 48.1351, lon: 11.5820, grid: 2, radius: 200 });
  assert.equal(ctx.ok, true);
  assert.equal(ctx.elevation.values.count, 4);
  assert.equal(ctx.buildings.count, 1);
  assert.equal(ctx.roads.count, 1);
  assert.equal(urls.some((u) => u.includes('api.open-meteo.com/v1/elevation')), true);
});

test('hub network_get and universal uiPress/uiType/command invoke', async () => {
  const uiCalls = [];
  const hub = createAddonToolsHub({
    httpFetch: async () => ({ ok: true, text: async () => '{"elevations":[{"lon":2.3522,"lat":48.8566,"z":34.83}]}' }),
    uiAdapter: {
      press: async (ref) => { uiCalls.push('press:' + ref); return { ok: true, ref }; },
      type: async (ref, text) => { uiCalls.push('type:' + ref + ':' + text); return { ok: true, ref, text }; },
    },
    callTool: async (name, args) => { uiCalls.push('call:' + name + ':' + JSON.stringify(args)); return { ok: true }; },
  });
  const defs = hub.toolDefinitions();
  const netDef = defs.find((d) => d.name === 'civil_addon_network_get');
  assert.ok(netDef);
  const live = await netDef.run({ source: 'fr-rgealti', lat: 48.8566, lon: 2.3522 });
  assert.equal(live.ok, true);
  assert.equal(live.values.z, 34.83);

  const invokeDef = defs.find((d) => d.name === 'civil_addon_invoke');
  await invokeDef.run({ id: 'lightdesign', action: 'custom', uiPress: 'button:Calculate' });
  await invokeDef.run({ id: 'lightdesign', action: 'custom', uiType: 'textbox:Mean lux wanted', text: '400' });
  await invokeDef.run({ id: 'lightdesign', action: 'custom', command: 'ls-check' });
  assert.deepEqual(uiCalls, [
    'press:button:Calculate', 'type:textbox:Mean lux wanted:400', 'call:ui_run:{"command":"ls-check"}',
  ]);
});

test('UI adapter pages through ui_list to reach controls past the first page', async () => {
  globalThis.window = {};
  const { registerHubTools } = await import('../src/browser-hub.js');
  const calls = [];
  const control = {
    tool: () => {},
    handle: async (m) => {
      const p = m.params;
      if (p.name === 'ui_list') {
        const off = p.arguments.offset || 0;
        return { result: { content: [{ type: 'text', text: JSON.stringify({
          controls: off === 0 ? [{ id: 'button:First', key: 'button:first' }] : [{ id: 'button:Load example~11', key: 'button:load-example' }],
          next_offset: off === 0 ? 300 : undefined,
        }) }] } };
      }
      calls.push(p.name + ':' + JSON.stringify(p.arguments));
      return { result: { content: [{ type: 'text', text: JSON.stringify({ ok: true }) }] } };
    },
  };
  const h = registerHubTools(control);
  const def = h.toolDefinitions().find((d) => d.name === 'civil_addon_invoke');
  const r = await def.run({ id: 'gridstudy', action: 'load_example', uiPress: 'button:load-example' });
  assert.equal(r.ok, true);
  assert.equal(calls[0], 'ui_press:{"id":"button:Load example~11"}');
  delete globalThis.window;
});
