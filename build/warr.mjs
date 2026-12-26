// упоминания гарантии в названиях товаров каталога; только чтение
import fs from 'node:fs'; import path from 'node:path'; import { ROOT, loadData, clean } from './lib.mjs';
const d = await loadData(), C = d.meta?.cats || [], R = (d.rows || []).filter(r => r && r.n), S = new Map();
for (const r of R) { const k = clean(r.n); if (!S.has(k)) S.set(k, { n: k, c: C[r.c] || '', p: r.p, st: r.st ? 1 : 0, keys: Object.keys(r).join() }); }
const out = [...S.values()].filter(x => /гарант|warrant|\d+\s*(мес|month|год|year|лет)(?![а-яё]*\s*назад)/i.test(x.n));
fs.mkdirSync(path.join(ROOT, 'research/warr'), { recursive: true }); fs.writeFileSync(path.join(ROOT, 'research/warr/list.json'), JSON.stringify({ all: S.size, meta: Object.keys(d.meta || {}), rowKeys: [...new Set(R.flatMap(r => Object.keys(r)))], out })); console.log('всего', S.size, 'с гарантией', out.length);
