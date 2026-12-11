import fs from 'node:fs'; const [mod, fn, f, out] = process.argv.slice(2);
const m = await import('../' + mod + '.js');
try { const r = await m[fn](fs.readFileSync(f), f.split('/').pop()); console.log(JSON.stringify(r.stats), r.empty, r.notes); if (out) fs.writeFileSync(out, r.svg); } catch (e) { console.log('ERR', e.message); }
