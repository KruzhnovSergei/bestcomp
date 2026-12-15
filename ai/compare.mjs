// Сравнение моделей консультанта на одних и тех же диалогах: node ai/compare.mjs
// MODELS="a,b,c" — список моделей; результат — compare.json (ответы, время, токены, цена)
import { writeFileSync } from 'node:fs';
import { indexParts, indexLaptops, indexExtras, consult } from './core.mjs';

const MODELS = (process.env.MODELS || 'gemini-3.5-flash-lite,gemini-3.8-flash,gemini-4-hydrogen').split(',').map(s => s.trim()).filter(Boolean);
// $ за 1 млн токенов: ввод, вывод (вместе с «размышлениями»), ввод из кэша
const PRICE = {
  'gemini-3.5-flash-lite': [0.30, 2.50, 0.03], 'gemini-3.1-flash-lite': [0.25, 1.50, 0.025],
  'gemini-3.8-flash': [0.75, 3.75, 0.075], 'gemini-3.6-flash': [0.75, 3.75, 0.075],
  'gemini-4-hydrogen': [1.50, 7.50, 0.075], 'gemini-4-neon': [3, 15, 0.15], 'gemini-4-argon': [4, 20, 0.2],
};

// какие модели вообще доступны ключу
try {
  const j = await (await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': process.env.GEMINI_API_KEY } })).json();
  console.log('Доступные модели:', (j.models || []).map(m => m.name.replace('models/', '')).filter(n => /gemini-(3|4)/.test(n)).join(', '));
} catch (e) { console.log('список моделей не получен', e.message); }

// считаем токены каждого запроса к Gemini
let U = null; const f0 = globalThis.fetch;
globalThis.fetch = async (url, o) => {
  const r = await f0(url, o);
  if (U && String(url).includes(':generateContent')) {
    try { const j = await r.clone().json(); const u = j.usageMetadata || {}; U.calls++; U.prompt += u.promptTokenCount || 0; U.cached += u.cachedContentTokenCount || 0; U.out += (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0); U.thoughts += u.thoughtsTokenCount || 0; } catch {}
  }
  return r;
};

const cat = indexParts(await (await fetch('https://bestcomp.kg/data/parts.json')).json());
try { cat.nb = indexLaptops(await (await fetch('https://bestcomp.kg/data/laptops.json')).json()); cat.ex = indexExtras(await (await fetch('https://bestcomp.kg/data/extras.json')).json()); } catch (e) { console.log('ноутбуки/прочее не загружены', e.message); }
console.log('Каталог:', cat.items.length);

const DIALOGS = process.env.DIALOGS ? JSON.parse(process.env.DIALOGS) : [
  ['нужен компьютер для CS2 под 300fps на fhd за 70000 сом', 'а можно подешевле подобрать?'],
  ['нужен комп чтобы играть в CS2, Dota 2, Warzone и GTA V на высоких, и монитор 27" 200 Гц. бюджет 116 000 сом'],
  ['офисный компьютер для бухгалтерии, 1С и браузер, до 30 000'],
  ['для монтажа видео в Premiere Pro и немного игр, бюджет 150 тысяч'],
  ['хочу поиграть в Cyberpunk 2077 и GTA 5 на высоких, есть 100000 сом, монитор тоже нужен', 'а корпус белый можно?'],
  ['нужен комп'],
  ['соберите на i5-12400F и RTX 4060, что ещё нужно и сколько выйдет?'],
  ['игровой комп за 80 000 вместе с мышкой, клавиатурой и колонками', 'а наушники ещё добавьте'],
  ['можешь подобрать мне ноутбук?', 'для учёбы и офиса, до 40 000'],
  ['игровой ноутбук до 120000, в основном CS2 и GTA 5'],
];

const NF = new Intl.NumberFormat('ru-RU');
const res = { at: new Date().toISOString(), models: MODELS, price: PRICE, dialogs: DIALOGS, runs: {} };
for (const model of MODELS) {
  const env = { ...process.env, AI_PROVIDER: 'gemini', AI_MODEL: model, AI_THINKING: process.env.AI_THINKING || 'low' };
  const runs = res.runs[model] = [];
  console.log('\n################ ', model);
  for (const d of DIALOGS) {
    const msgs = []; let build = null; const turns = [];
    for (const q of d) {
      msgs.push({ role: 'user', text: q });
      U = { calls: 0, prompt: 0, cached: 0, out: 0, thoughts: 0 };
      const t0 = Date.now(); let out;
      try { out = await consult(env, cat, msgs, build); }
      catch (e) { turns.push({ q, error: String(e.message || e).slice(0, 300), sec: (Date.now() - t0) / 1000 }); console.log('ОШИБКА:', e.message); break; }
      const sec = (Date.now() - t0) / 1000;
      const p = PRICE[model] || [0, 0, 0];
      const usd = ((U.prompt - U.cached) * p[0] + U.cached * p[2] + U.out * p[1]) / 1e6;
      const t = { q, reply: out.reply, sec, usage: { ...U }, usd, log: out.log };
      if (out.build) { build = out.build; t.total = out.total; t.warns = out.warns;
        t.parts = Object.entries(out.build).filter(([id]) => id !== 'ram_qty').map(([id, k]) => { const x = cat.byK.get(k); return { id, n: x.n, p: x.p, q: id === 'ram' ? out.build.ram_qty || 1 : 1, st: !!x.st }; }); }
      if (out.items) t.items = out.items.map(x => ({ n: x.n, p: x.p }));
      if (out.laptops) t.laptops = out.laptops.map(x => ({ n: x.n, p: x.p, spec: x.spec }));
      turns.push(t);
      console.log(`\nКЛИЕНТ: ${q}\nИИ (${sec.toFixed(1)} с, $${usd.toFixed(4)}): ${out.reply}`);
      if (t.total) console.log('  ИТОГО', NF.format(t.total), '|', t.parts.map(x => x.n.slice(0, 40)).join(' / '));
      msgs.push({ role: 'assistant', text: out.reply });
    }
    runs.push(turns);
  }
}
U = null;
writeFileSync('compare.json', JSON.stringify(res, null, 1));
for (const m of MODELS) {
  const all = res.runs[m].flat(); const ok = all.filter(t => !t.error);
  console.log(`${m}: ответов ${ok.length}/${all.length}, среднее ${(ok.reduce((s, t) => s + t.sec, 0) / (ok.length || 1)).toFixed(1)} с, цена за 1000 ответов $${(ok.reduce((s, t) => s + t.usd, 0) / (ok.length || 1) * 1000).toFixed(2)}`);
}
