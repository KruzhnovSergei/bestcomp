// все показанные на сайте товары без фото; только чтение
import fs from 'node:fs'; import path from 'node:path'; import vm from 'node:vm'; import { ROOT, loadData, doc as loadDoc, clean, photoKey } from './lib.mjs';
const raw = async f => (await fetch('https://raw.githubusercontent.com/KruzhnovSergei/bestcomp/main/' + f, { headers: process.env.GITHUB_TOKEN ? { Authorization: 'token ' + process.env.GITHUB_TOKEN } : {} })).text();
const C = JSON.parse(await raw('data/classes.json')).items, I = JSON.parse(await raw('img/index.json')).items, ctx = { window: {} }; vm.createContext(ctx); vm.runInContext(await raw('hide.js'), ctx); const W = ctx.window;
const data = await loadData(), CATS = data.meta?.cats || []; let fix = {}; try { fix = (await loadDoc('sitecat/clsfix'))?.f || {}; } catch (e) {} const S = new Set(), out = []; let all = 0, stk = 0, ph = 0;
for (const r of data.rows || []) { if (!r || !r.n) continue; const l = String(W.BC_NAME(r.n)).toLowerCase(); if (/уценк/.test(l) || W.BC_HIDDEN(l)) continue; const k = photoKey(r.n); if (S.has(k)) continue; S.add(k); all++; if (r.st) stk++; if (I[k]) { ph++; continue; }
  out.push({ k, n: clean(W.BC_NAME(r.n)), p: r.p, st: r.st ? 1 : 0, s: r.st, o: r.o ? 1 : 0, c: fix[k] || (C[k] || [''])[0], cat: CATS[r.c] || '' }); }
fs.mkdirSync(path.join(ROOT, 'research/nofoto'), { recursive: true }); fs.writeFileSync(path.join(ROOT, 'research/nofoto/list.json'), JSON.stringify(out)); console.log('всего', all, 'в наличии', stk, 'с фото', ph, 'без', out.length, 'без и в наличии', out.filter(x => x.st).length, JSON.stringify(data.rows[0]));
