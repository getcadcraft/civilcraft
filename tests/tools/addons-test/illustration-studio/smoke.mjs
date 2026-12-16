import { load } from './stub.mjs';
const { api } = await load();
console.log([...api.handlers.keys()].length, 'commands', api.tools.length, 'tools', Object.keys(api.blocks || {}), api.menus.map((m) => m.id));
