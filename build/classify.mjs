// Бот-сортировщик: раскладывает товары каталога по дереву категорий сайта (build/taxonomy.json) с помощью Gemini.
// Результат — data/classes.json: { items: { ключ товара: [код, уверенность, кто, дата] } }.
//   ключ товара = photoKey(название) — тот же, что у фото; код = «cool.cpu» и т.п.
//   кто: "ai" — разложил ИИ, "hand" — поправил человек (ИИ такие не трогает).
// Сортирует только товары без разметки (новые из свежих прайсов) и позиции, чья разметка устарела после правки дерева.
// Запуск: GEMINI_API_KEY=… node build/classify.mjs [--limit 3000] [--data файл.json] [--dry]
import fs from 'fs';
import path from 'path';
import { ROOT, loadData, photoKey, doc as loadDoc } from './lib.mjs';

const GEMINI = process.env.GEMINI_API_KEY;
const MODELS = (process.env.GEMINI_MODEL || 'gemini-flash-lite-latest,gemini-2.5-flash-lite,gemini-flash-latest,gemini-2.5-flash').split(',');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const LIMIT = +arg('--limit', process.env.CLASSIFY_LIMIT || 3000);
const DRY = process.argv.includes('--dry');
const BATCH = 40;
const sleep = ms => new Promise(r => setTimeout(r, ms));

const TAX = JSON.parse(fs.readFileSync(path.join(ROOT, 'build', 'taxonomy.json'), 'utf8')).cats;
const CODES = new Map(); // «cool.cpu» → [категория, подкатегория]
for (const [ck, cn, subs] of TAX) for (const [sk, sn] of subs) CODES.set(ck + '.' + sk, [cn, sn]);
const TREE = TAX.map(([ck, cn, subs]) => `${cn}:\n` + subs.map(([sk, sn]) => `  ${ck}.${sk} — ${sn}`).join('\n')).join('\n');

const F = path.join(ROOT, 'data', 'classes.json');
const db = fs.existsSync(F) ? JSON.parse(fs.readFileSync(F, 'utf8')) : { items: {} };
const save = () => { fs.mkdirSync(path.dirname(F), { recursive: true }); fs.writeFileSync(F, JSON.stringify(db)); };

const data = await loadData();
const CATS = data.meta?.cats || [];
const all = (data.rows || []).filter(r => r && r.n && r.p > 0).map(r => ({ n: String(r.n).replace(/\s+/g, ' ').trim(), k: photoKey(r.n), cat: CATS[r.c] || '', st: !!r.st }));
// ручные правки из программы «Склад и касса» — запоминаем как «hand», ИИ их больше не трогает
if (!process.argv.includes('--data')) try { const fx = (await loadDoc('sitecat/clsfix'))?.f || {}; let n = 0; for (const [k, code] of Object.entries(fx)) if (CODES.has(code) && (db.items[k]?.[0] !== code || db.items[k]?.[2] !== 'hand')) { db.items[k] = [code, 1, 'hand', new Date().toISOString().slice(0, 10)]; n++; } if (n) console.log(`Ручных правок учтено: ${n}`); } catch (e) { console.log('Ручные правки не прочитаны:', e.message); }
// разметка с кодом, которого больше нет в дереве, — устарела
for (const [k, v] of Object.entries(db.items)) if (!CODES.has(v[0]) && v[2] !== 'hand') delete db.items[k];
const seen = new Set(); const queue = [];
for (const x of all) { if (seen.has(x.k)) continue; seen.add(x.k); if (!db.items[x.k]) queue.push(x); }
// сначала то, что в наличии, потом категории, где больше всего путаницы
const PRI = ['Охлаждение', 'Кабели и аксессуары', 'Накопители', 'Блоки питания', 'Видеокарты', 'Корпуса', 'Мониторы', 'Прочее'];
queue.sort((a, b) => (b.st - a.st) || ((PRI.indexOf(a.cat) + 1 || 99) - (PRI.indexOf(b.cat) + 1 || 99)));
console.log(`Товаров: ${all.length}, уже разложено: ${Object.keys(db.items).length}, в очереди: ${queue.length}, за этот запуск: ${Math.min(queue.length, LIMIT)}`);
if (DRY || !GEMINI) { if (!DRY) console.log('Нет GEMINI_API_KEY — сортировка пропущена.'); save(); process.exit(0); }

const PROMPT = `Ты товаровед компьютерного магазина в Бишкеке. Разложи товары по дереву категорий сайта.
Дерево (код — подкатегория):
${TREE}

Правила:
- Выбирай по тому, ЧТО это за товар, а не по тому, в какой категории он лежит сейчас (текущая категория из прайса поставщика часто неверная).
- Кулер/вентилятор для корпуса или БП — cool.fan; кулер процессора (башня, боксовый) — cool.cpu; кулер для видеокарты — cool.gpu; подставка или кулер для ноутбука — cool.nb.
- Оперативная память SO-DIMM / «для ноутбука» — ram.nb; серверная ECC/REG — ram.srv.
- Блок питания для ПК (ATX, SFX, 80+) — psu.pc; адаптер для ноутбука — psu.nb; маленькие адаптеры 5–24 В, блоки для мониторов и источники питания — psu.adp; серверные (Hot Plug) и для майнинга — psu.srv.
- Сокет процессора и платы определяй по модели (i5-14400 → LGA1700, Ryzen 5 7600 → AM5, Core Ultra → LGA1851, Xeon E5 → серверные).
- Монитор по диагонали; кронштейн/подставка/стойка для монитора — mon.arm, для телевизора — acc.arm.
- Ноутбук по бренду; аксессуары для ноутбуков (сумки, батареи, зарядки) — в «Кабели и аксессуары».
- Если товар явно не подходит ни к чему — misc.oth.
Верни JSON-массив [{"i": номер, "k": "код", "q": уверенность 0..1}] — по одному элементу на каждый товар, в том же порядке.`;

let calls = 0, stop = '', fails = 0; const DEAD = new Set();
async function ask(batch) {
  const list = batch.map((x, i) => `${i}. ${x.n.slice(0, 220)}  [сейчас: ${x.cat}]`).join('\n');
  // бесплатный Gemini часто отвечает 503 «перегружен» — перебираем модели по кругу и терпеливо ждём
  for (let t = 0; t < 14; t++) {
    const model = MODELS[t % MODELS.length]; if (DEAD.has(model)) { if (DEAD.size >= MODELS.length) break; continue; }
    calls++;
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${GEMINI}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ parts: [{ text: PROMPT + '\n\nТовары:\n' + list }] }],
        generationConfig: { temperature: 0, responseMimeType: 'application/json' } }) }).catch(e => ({ status: 0, text: async () => String(e) }));
    if (r.status === 404) { console.log(`Модель ${model} недоступна`); DEAD.add(model); continue; }
    if (r.status === 429) {
      const tx = await r.text();
      if (/per.?day|daily|PerDay/i.test(tx)) { console.log(`Дневной лимит ${model}`); DEAD.add(model); if (DEAD.size >= MODELS.length) { stop = 'дневной лимит бесплатного Gemini исчерпан'; return null; } continue; }
      await sleep(61000); continue;
    }
    if (!r.status || r.status >= 500) { fails++; await sleep(Math.min(90000, 15000 * (1 + (t >> 1)))); continue; }
    if (!r.ok) { stop = `Gemini ${r.status}: ${(await r.text()).slice(0, 300)}`; return null; }
    const j = await r.json(); const tx = j.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '[]';
    try { const a = JSON.parse(tx.replace(/^```json|```$/g, '')); if (Array.isArray(a)) return a; } catch (e) {}
    await sleep(3000);
  }
  return []; // эту пачку пропускаем — её разложим в следующий раз
}

const now = () => new Date().toISOString().slice(0, 10);
let done = 0, low = 0, bad = 0; const t0 = Date.now();
const work = queue.slice(0, LIMIT);
for (let b = 0; b < work.length && !stop; b += BATCH) {
  if (Date.now() - t0 > 80 * 60e3) { console.log('Время вышло, остальное — в следующий раз'); break; }
  const batch = work.slice(b, b + BATCH);
  const ans = await ask(batch); if (!ans) break;
  for (const a of ans) {
    const x = batch[+a.i]; if (!x) continue;
    if (!CODES.has(a.k)) { bad++; continue; }
    const q = Math.round(Math.max(0, Math.min(1, +a.q || 0)) * 100) / 100;
    db.items[x.k] = [a.k, q, 'ai', now()]; done++; if (q < 0.7) low++;
  }
  if ((b / BATCH) % 10 === 9) { save(); console.log(`… разложено ${done}`); }
  await sleep(4500); // не чаще ~13 запросов в минуту (бесплатный лимит)
}
save();
// сводка: сколько товаров меняют категорию
const moved = {}; for (const x of all) { const v = db.items[x.k]; if (!v) continue; const [cn] = CODES.get(v[0]) || []; if (cn && cn !== x.cat) { const key = `${x.cat} → ${cn}`; moved[key] = (moved[key] || 0) + 1; } }
console.log('Переезды между категориями:'); for (const [k, v] of Object.entries(moved).sort((a, b) => b[1] - a[1]).slice(0, 40)) console.log(`  ${k}: ${v}`);
if (process.argv.includes('--show') || process.env.CLASSIFY_SHOW) { console.log('Примеры переездов:'); let n = 0; for (const x of all) { const v = db.items[x.k]; if (!v || v[3] !== now()) continue; const [cn, sn] = CODES.get(v[0]) || []; if (cn !== x.cat || v[1] < 0.7) { console.log(`  ${x.cat} → ${cn} / ${sn} (${v[1]}) | ${x.n.slice(0, 100)}`); if (++n >= 120) break; } } }
console.log(`Готово: разложено ${done}, неуверенно ${low}, неверный код ${bad}, запросов ${calls}, отказов «перегружен» ${fails}${stop ? ', остановка: ' + stop : ''}. Всего с разметкой: ${Object.keys(db.items).length} из ${seen.size}`);
