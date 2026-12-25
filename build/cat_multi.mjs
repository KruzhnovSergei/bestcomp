import { spawnSync } from 'node:child_process';
for (const a of (process.argv[2] || '').split('+')) { console.log('==', a); const r = spawnSync('node', ['build/cat_dump.mjs', a], { encoding: 'utf8' }); console.log(r.stdout, r.stderr.slice(0, 400)); }
