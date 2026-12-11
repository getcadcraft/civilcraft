import fs from 'node:fs'; import { readDwf } from '../dwf.js';
try { const r = await readDwf(fs.readFileSync(process.argv[2])); console.log(JSON.stringify(r.stats), r.notes, r.svg.length, r.empty); if (process.argv[3]) fs.writeFileSync(process.argv[3], r.svg); } catch (e) { console.log('ERR', e.message); }
