import fs from 'node:fs'; import { readGerber } from '../gerber.js';
for (const f of process.argv.slice(2)) { try { const r = readGerber(fs.readFileSync(f), f); console.log(f.split('/').pop(), JSON.stringify(r.stats), r.empty, r.notes.slice(-1)[0]?.slice(0, 100)); fs.writeFileSync(f + '.svg', r.svg); } catch (e) { console.log(f, 'ERR', e.message); } }
