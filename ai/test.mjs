// Проверка консультанта на живом каталоге: node ai/test.mjs  (нужен GEMINI_API_KEY)
import { indexParts, indexLaptops, indexExtras, consult } from './core.mjs';

const env = { ...process.env, AI_MODEL: process.env.AI_MODEL || 'gemini-3.1-flash-lite' };
const NF = new Intl.NumberFormat('ru-RU');
const r = await fetch(process.env.PARTS_URL || 'https://bestcomp.kg/data/parts.json');
const cat = indexParts(await r.json());
try { cat.nb = indexLaptops(await (await fetch(process.env.LAPTOPS_URL || 'https://bestcomp.kg/data/laptops.json')).json()); console.log('Ноутбуков:', cat.nb.items.length); cat.ex = indexExtras(await (await fetch(process.env.PARTS_URL ? process.env.PARTS_URL.replace(/parts\.json$/, 'extras.json') : 'https://bestcomp.kg/data/extras.json')).json()); console.log('Прочих:', cat.ex.items.length); } catch (e) { console.log('ноутбуки не загружены', e.message); }
console.log('Каталог:', cat.items.length, 'комплектующих, модель', env.AI_MODEL);

const DIALOGS = (process.env.DIALOGS ? JSON.parse(process.env.DIALOGS) : [
  ['нужен компьютер для CS2 под 300fps на fhd за 70000 сом', 'а можно подешевле подобрать?'],
  ['офисный компьютер для бухгалтерии, 1С и браузер, до 30 000'],
  ['для монтажа видео в Premiere Pro и немного игр, бюджет 150 тысяч'],
  ['хочу поиграть в Cyberpunk 2077 и GTA 5 на высоких, есть 100000 сом, монитор тоже нужен', 'а корпус белый можно?'],
  ['нужен комп'],
  ['можешь подобрать мне ноутбук?', 'для учёбы и офиса, до 40 000'],
  ['игровой ноутбук до 120000, в основном CS2 и GTA 5'],
]);
for (const d of DIALOGS) {
  console.log('\n==================================================');
  const msgs = []; let build = null;
  for (const q of d) {
    msgs.push({ role: 'user', text: q });
    console.log('\nКЛИЕНТ:', q);
    const t0 = Date.now();
    let out; try { out = await consult(env, cat, msgs, build); } catch (e) { console.log('ОШИБКА:', e.message); break; }
    console.log(`ИИ (${((Date.now() - t0) / 1000).toFixed(1)} с, ${out.tokens} токенов, из кэша ${out.cached || 0}): ${out.reply}`);
    console.log('  ход:', out.log.join(' → '));
    if (out.items) for (const x of out.items) console.log(`  товар: ${x.n.slice(0, 80)} — ${NF.format(x.p)} | ${x.spec}`);
    if (out.laptops) for (const x of out.laptops) console.log(`  ноутбук: ${x.n.slice(0, 80)} — ${NF.format(x.p)} | ${x.spec}`);
    if (out.build) {
      build = out.build;
      for (const [id, k] of Object.entries(out.build)) if (!/_qty$/.test(id)) { const x = cat.byK.get(k); console.log(`  ${id}: ${x.n.slice(0, 80)} — ${NF.format(x.p)}${out.build[id + '_qty'] > 1 ? ' ×' + out.build[id + '_qty'] : ''}${x.st ? '' : ' (под заказ)'}`); }
      console.log('  ИТОГО:', NF.format(out.total), 'сом', out.warns.length ? '| ' + out.warns.join(' / ') : '');
    }
    msgs.push({ role: 'assistant', text: out.reply, ...(out.build ? { ex: (out.items || []).map(x => x.k) } : {}) });
  }
}
