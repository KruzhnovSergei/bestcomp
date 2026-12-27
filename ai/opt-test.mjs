// Проверка подбора без нейросети: node ai/opt-test.mjs
import { indexParts } from './core.mjs';
import { autoBuild, cpuGame } from './optimizer.mjs';
const NF = new Intl.NumberFormat('ru-RU');
const cat = indexParts(await (await fetch(process.env.PARTS_URL || 'https://bestcomp.kg/data/parts.json')).json());
const CASES = process.env.OPT_CASES ? JSON.parse(process.env.OPT_CASES) : [
  { profile: 'esports', budget: 70000 }, { profile: 'esports', budget: 55000 }, { profile: 'esports', budget: 45000 },
  { profile: 'office', budget: 30000 }, { profile: 'office', budget: 25000 },
  { profile: 'work', budget: 150000 }, { profile: 'aaa', budget: 100000, monitor: 'fhd144' }, { profile: 'aaa', budget: 100000, monitor: 'fhd144', case_color: 'white' },
  { profile: 'gaming', budget: 200000 }, { profile: 'aaa', budget: 350000 }, { profile: 'esports', budget: 20000 },
];
for (const o of CASES) {
  const t0 = performance.now(); const r = autoBuild(cat, o); const ms = (performance.now() - t0).toFixed(1);
  console.log(`\n=== ${JSON.stringify(o)} → ${r.ok ? NF.format(r.total) + ' сом' : 'не влезает, минимум ' + NF.format(r.min)} (${ms} мс)${r.ok ? ' fps: CS2~' + r.fps.esports + ', AAA~' + r.fps.aaa : ''}`);
  if (r.ok) for (const [id, k] of Object.entries(r.build)) if (!/_qty$/.test(id)) { const x = cat.byK.get(k); console.log(`  ${id}: ${x.n.slice(0, 85)} — ${NF.format(x.p)}${r.build[id + '_qty'] > 1 ? ' ×' + r.build[id + '_qty'] : ''}${x.st ? '' : ' (заказ)'}${id === 'cpu' ? ' [' + cpuGame(x.f, x.n) + ']' : id === 'gpu' ? ' [' + x.f.tier + ']' : ''}`); }
}
// временно: мониторы 2K/4K и видеокарты каталога
for (const x of cat.bySlot.mon || []) if (/3840|4k|uhd|2160|2560|1440|2k|qhd/i.test((x.f.res || '') + ' ' + x.n)) console.log('MON', x.p, x.st ? 'склад' : 'заказ', JSON.stringify(x.f), x.n.slice(0, 110));
for (const x of (cat.bySlot.gpu || []).filter(x => !x.f.hid).sort((a, b) => a.f.tier - b.f.tier)) console.log('GPU', x.f.tier, x.p, x.f.used ? 'бу' : '', x.n.slice(0, 70));
