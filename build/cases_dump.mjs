import fs from 'node:fs'; import path from 'node:path';
import { ROOT, loadData, doc as loadDoc, clean, photoKey, markTwins } from './lib.mjs';
const data = await loadData(), CATS = data.meta?.cats || [];
const CLS = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'classes.json'), 'utf8')); const C = CLS.items || CLS;
const out = [];
for (const r of data.rows || []) { if (!r || !r.n) continue; const k = photoKey(r.n), v = C[k]; const code = v ? v[0] : '';
  if (CATS[r.c] !== 'Корпуса' && !/^case\./.test(code)) continue;
  let desc = ''; if (r.o) { try { const d = await loadDoc('optinfo/' + r.o, 'desc'); desc = d && d.desc || ''; } catch (e) {} }
  out.push({ k, raw: r.n, n: clean(r.n), p: r.p, st: r.st ? 1 : 0, cat: CATS[r.c], code, o: r.o || '', desc }); }
fs.mkdirSync(path.join(ROOT, 'research'), { recursive: true }); fs.writeFileSync(path.join(ROOT, 'research', 'list.json'), JSON.stringify(out, null, 1)); console.log('Корпусов:', out.length, 'с описанием:', out.filter(x => x.desc).length);
