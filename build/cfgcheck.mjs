// Проверка конфигуратора на реальном каталоге: сколько товаров распознано по каждому шагу и что не распознано.
// Запуск: node build/cfgcheck.mjs  (в GitHub Actions — workflow «Проверка конфигуратора»)
import { loadData } from './lib.mjs';
await import('../cfg-lib.js');
const C = globalThis.CFG;
const data = await loadData();
const cats = data.meta?.cats || [];
const items = (data.rows || []).filter(r => r && r.n && r.p > 0).map(r => ({ n: String(r.n), cat: cats[r.c], p: r.p, st: !!r.st }));
const want = [...new Set(C.SLOTS.map(s => s.cat))];
const tally = (arr, k) => { const o = {}; for (const f of arr) { const v = typeof k === 'function' ? k(f) : f[k]; const kk = v == null || v === '' ? '?' : String(v); o[kk] = (o[kk] || 0) + 1; } return Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([a, b]) => `${a}:${b}`).join('  '); };
for (const cat of want) {
  const L = items.filter(x => x.cat === cat); const ok = [], bad = [];
  for (const x of L) { const f = C.parse(x); (f ? ok : bad).push(f ? { ...f, _n: x.n, st: x.st } : x); }
  console.log(`\n=== ${cat}: всего ${L.length}, распознано ${ok.length}, в наличии распознано ${ok.filter(f => f.st).length}/${L.filter(x => x.st).length}`);
  const keys = { 'Процессоры': ['socket', f => f.igpu, f => f.needCooler], 'Материнские платы': ['socket', 'ddr', 'ff', 'chipset'], 'Оперативная память': ['ddr', 'gb'], 'Видеокарты': ['chip'], 'Накопители': ['type'], 'Блоки питания': [f => Math.floor(f.w / 100) * 100], 'Корпуса': ['ff', 'psuW'], 'Охлаждение': [f => f.aio ? 'aio' : 'air', f => f.socks.join('/')], 'Мониторы': ['res', 'hz'] }[cat] || [];
  for (const k of keys) console.log('  ', tally(ok, k));
  if (cat === 'Материнские платы') { console.log('   без формата:'); for (const f of ok.filter(f => !f.ff).slice(0, 15)) console.log('     ', f._n.slice(0, 110)); }
  if (cat === 'Процессоры') { console.log('   без модели:'); for (const f of ok.filter(f => !f.md).slice(0, 12)) console.log('     ', f._n.slice(0, 110)); }
  console.log('   не распознано (пример):');
  const sample = bad.filter(x => x.st).concat(bad.filter(x => !x.st)).slice(0, 30);
  for (const x of sample) console.log('     ', (x.st ? '* ' : '  ') + x.n.slice(0, 110));
}
