import fs from 'node:fs'; import { readEps } from '../eps.js';
const t0 = Date.now(); const r = readEps(fs.readFileSync(process.argv[2])); console.log(JSON.stringify(r.stats), r.notes, r.svg.length, r.empty, Date.now() - t0, 'ms');
if (process.argv[3]) fs.writeFileSync(process.argv[3], r.svg);
