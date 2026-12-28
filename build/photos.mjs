// Bestcomp — бот фото товаров.
// Для товаров без фото ищет картинки (Brave Search API), просит ИИ (Gemini) проверить, что на фото именно этот товар,
// приводит фото к одному виду (белый квадрат 800×800) и кладёт в img/. Сайт подхватывает их при следующей сборке.
// Запуск: BRAVE_API_KEY=… GEMINI_API_KEY=… node build/photos.mjs [--limit 30] [--data файл.json] [--dry]
// Учёт: img/index.json — { items: {ключ: {f, src, page, at, n}}, tried: {ключ: {at, why}} }
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, loadData, clean, used, brandOf, strongOf, modelToks, markTwins, shortName, photoKey, inheritPhotos } from './lib.mjs';
import { isLaptop, nbParse } from '../ai/laptop.mjs';
const isNB = x => x.cat === 'Ноутбуки' || (() => { try { return isLaptop(x.raw, nbParse(x.raw)); } catch (e) { return false; } })();

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const LIMIT = +arg('--limit', process.env.PHOTO_LIMIT || 30);         // товаров за один запуск
const GOAL = +(process.env.PHOTO_GOAL || 0), MAX_MIN = +(process.env.PHOTO_MINUTES || 70); // остановиться, когда найдено столько фото / прошло столько минут
const DRY = process.argv.includes('--dry');                            // только показать, что будет искать
const BRAVE = process.env.BRAVE_API_KEY, GEMINI = process.env.GEMINI_API_KEY;
const MODELS = (process.env.GEMINI_MODEL || 'gemini-flash-lite-latest,gemini-flash-latest').split(',');
const RETRY_DAYS = 30;                                                 // не нашли — повторим через месяц
// первый этап: эти категории + всё, что в наличии
const FIRST = new Set((process.env.PHOTO_CATS || 'Видеокарты,Процессоры,Материнские платы,Мониторы,Ноутбуки,Оперативная память,Накопители,Блоки питания,Корпуса,Охлаждение').split(','));

// чужие магазины и площадки — их фото не берём
const BLOCK = /(^|\.)(enter\.kg|kivano\.kg|ultra\.kg|intermedia\.kg|lalafo\.kg|max\.kg|2gis\.|instagram\.|facebook\.|pinterest\.|vk\.com|ok\.ru|youtube\.|tiktok\.|avito\.|olx\.|ebay\.|aliexpress\.|alibaba\.|1688\.com|taobao\.|wildberries\.|ozon\.|reddit\.|imgur\.|wikipedia\.|shutterstock\.|alamy\.|istockphoto\.|depositphotos\.|dreamstime\.|freepik\.)/i;
// обзоры и новости — это фото редакций, их не берём
const EDITORIAL = /(^|\.)(pcgamer|theverge|techradar|pcmag|club386|thinkcomputers|lesnumeriques|tomshardware|anandtech|guru3d|techpowerup|wccftech|notebookcheck|kitguru|hothardware|techspot|digitaltrends|cnet|engadget|gizmodo|ign|wired|arstechnica|3dnews|ixbt|overclockers|tweaktown|techgage|eteknix|bit-tech|hardwarecanucks|pcworld|zdnet|tomsguide|windowscentral|neowin|videocardz|igorslab|computerbase|hardwareluxx|pcgameshardware|chip|golem|heise|gamestar)\./i;
// сайты производителей — их фото в приоритете
const MAKER = { Intel: 'intel', AMD: 'amd', ASUS: 'asus', MSI: 'msi', Gigabyte: 'gigabyte', Palit: 'palit', Inno3D: 'inno3d', Zotac: 'zotac',
  Sapphire: 'sapphiretech', PowerColor: 'powercolor', XFX: 'xfxforce', Galax: 'galax', PNY: 'pny', Colorful: 'colorful', Maxsun: 'maxsun',
  ASRock: 'asrock', Kingston: 'kingston', Samsung: 'samsung', Crucial: 'crucial', Lenovo: 'lenovo', HP: 'hp', Acer: 'acer', Dell: 'dell',
  AOC: 'aoc', LG: 'lg', Philips: 'philips', Dahua: 'dahua', Hikvision: 'hikvision', HiWatch: 'hiwatch', DeepCool: 'deepcool', 'TP-Link': 'tp-link',
  Lexar: 'lexar', ADATA: 'adata', 'Western Digital': 'westerndigital', Seagate: 'seagate', Canon: 'canon', Epson: 'epson', Xiaomi: 'mi', BenQ: 'benq' };

const sleep = ms => new Promise(r => setTimeout(r, ms));
const IDX_F = path.join(ROOT, 'img', 'index.json');
const hostOf0 = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };
const EDITORIAL_OLD = /(^|\.)(pcgamer|theverge|techradar|pcmag|club386|thinkcomputers|lesnumeriques|tomshardware|anandtech|guru3d|techpowerup|wccftech|notebookcheck|kitguru|hothardware|techspot)\./i;
const idx = fs.existsSync(IDX_F) ? JSON.parse(fs.readFileSync(IDX_F, 'utf8')) : { items: {}, tried: {} };
for (const [k, v] of Object.entries(idx.items)) {          // фото с сайтов обзоров убираем — найдём заново у магазинов/производителей
  if (EDITORIAL_OLD.test(hostOf0(v.page)) || EDITORIAL_OLD.test(hostOf0(v.src))) { delete idx.items[k];
    if (!Object.values(idx.items).some(o => o.f === v.f)) try { fs.unlinkSync(path.join(ROOT, v.f)); } catch (e) {} } }
const save = () => { fs.mkdirSync(path.dirname(IDX_F), { recursive: true }); fs.writeFileSync(IDX_F, JSON.stringify(idx, null, 0)); };
save();

// ---------- что искать ----------
const data = await loadData();
const CATS = data.meta?.cats || [];
const items = (data.rows || []).filter(r => r && r.n && r.p > 0 && CATS[r.c]).map(r => ({ n: clean(r.n), raw: r.n, p: r.p, c: r.c, cat: CATS[r.c], st: !!r.st }));
markTwins(items);
// название в прайсе изменилось, а модель та же — фото уже есть, искать не нужно
{ const L = inheritPhotos(items, idx.items, idx.hold || {}); for (const [x, v] of L) { const k = photoKey(x.raw); idx.items[k] = { ...v, at: new Date().toISOString(), n: x.n.slice(0, 300) }; delete idx.tried[k]; }
  if (L.length) { console.log(`Фото той же модели отдано ещё ${L.length} товарам`); if (!DRY) save(); } }
const now = Date.now();
const has = x => idx.items[photoKey(x.raw)] || (x.twins || []).some(y => idx.items[photoKey(y.raw)]);
const triedRecently = x => { const t = idx.tried[photoKey(x.raw)]; return t && now - Date.parse(t.at) < RETRY_DAYS * 864e5; };
// «фото-группа»: та же категория, бренд и редкий код модели, без учёта памяти, SSD и цены —
// например, один ноутбук в разных конфигурациях. Ищем один раз, фото получает вся группа.
const DF = {}; for (const x of items) for (const t of new Set(modelToks(x))) DF[t] = (DF[t] || 0) + 1;
// ноутбук: одна модель в разных комплектациях (память, SSD, процессор, цвет) выглядит одинаково —
// ключ = бренд + код модели (15-fa2013dx, x1504va, 16irh10…) или, если кода нет, серия до упоминания процессора
const NB_RU = /(ноутбук|ультрабук|игровой|черный|чёрный|серый|серебристый|белый|синий)/g; // \b не работает с кириллицей
const NB_NOISE = /\b(laptop|notebook|gaming|copilot\+?pc|black|white|silver|grey|gray|blue|green|luna|arctic|abyss_blue|abyss|gentle|business|cosmic|mica|eclipse|shadow|mecha|graphite|platinum)\b/g;
const nbKey = x => {
  const br = brandOf(x.raw); if (!br) return '';
  let l = String(x.raw).toLowerCase().replace(/\[[^\]]*\]|\([^)]*\)/g, ' ');
  l = l.split(/\b(intel|amd|core|ryzen|celeron|pentium|athlon|ultra|snapdragon|apple|m[1-4]\b|i[3579]-\d|n\d{2,3}\b|\d+\s?(gb|гб|tb)\b)/)[0];
  l = l.replace(br.toLowerCase(), ' ').replace(NB_NOISE, ' ').replace(NB_RU, ' ').replace(/[,;:/|]+/g, ' ').replace(/\s+/g, ' ').trim();
  const code = l.split(' ').find(t => t.length >= 5 && /\d/.test(t) && /[a-z]/.test(t) && !/^\d+(hz|gb|tb)$/.test(t) && !/^\d-in-\d$/.test(t));
  if (code) return br.toLowerCase() + ' ' + code.replace(/^([a-z]{1,4}\d{3,4}[a-z]{0,4})-[a-z]{1,3}\d{2,5}[a-z]?$/, '$1');
  return l.split(' ').length >= 2 ? br.toLowerCase() + ' ' + l : '';
};
const groupOf = new Map(); {
  const par = items.map((_, i) => i); const f = i => par[i] === i ? i : (par[i] = f(par[i]));
  const by = new Map();
  items.forEach((x, i) => { for (const t of new Set(modelToks(x))) { if (DF[t] > 40) continue; const k = x.c + '|' + (brandOf(x.raw) || '') + '|' + t;
    if (by.has(k)) par[f(i)] = f(by.get(k)); else by.set(k, i); } });
  items.forEach((x, i) => { if (!isNB(x)) return; const k = 'NB|' + nbKey(x); if (k === 'NB|') return;
    if (by.has(k)) par[f(i)] = f(by.get(k)); else by.set(k, i); });
  const g = new Map(); items.forEach((x, i) => { const r = f(i); if (!g.has(r)) g.set(r, []); g.get(r).push(x); });
  for (const L of g.values()) for (const x of L) groupOf.set(x, L);
}
// чистка: фото, которое раньше раздали «группе» по ошибке (разные модели с одним процессором),
// оставляем только товарам из той же группы, что и товар, для которого фото искали (его ключ = имя файла)
{
  const byKey = new Map(items.map(x => [photoKey(x.raw), x])); let fixed = 0;
  for (const [k, v] of Object.entries(idx.items)) {
    const s = path.basename(v.f, '.jpg'); if (k === s) continue;
    const a = byKey.get(k), b = byKey.get(s); if (!a || !b) continue;
    if (groupOf.get(a) !== groupOf.get(b) && !(a.twins || []).includes(b)) { delete idx.items[k]; fixed++; }
  }
  if (fixed) { console.log(`Убрал ${fixed} фото, доставшихся другим моделям`); save(); }
}
// ноутбуки: фото, уже найденное для одной комплектации модели, отдаём остальным комплектациям той же модели
{
  const nb = new Map(); for (const x of items) { if (!isNB(x)) continue; const k = nbKey(x); if (!k) continue; if (!nb.has(k)) nb.set(k, []); nb.get(k).push(x); }
  let shared = 0;
  for (const L of nb.values()) { if (L.length < 2) continue; const src = L.map(y => idx.items[photoKey(y.raw)]).find(Boolean); if (!src) continue;
    for (const y of L) { const k = photoKey(y.raw); if (!idx.items[k]) { idx.items[k] = { ...src, at: new Date().toISOString(), n: y.n.slice(0, 120) }; delete idx.tried[k]; shared++; } } }
  if (shared) { console.log(`Ноутбуки: фото модели отдано ещё ${shared} комплектациям`); save(); }
}
const ORDER = ['Процессоры', 'Видеокарты', 'Материнские платы', 'Мониторы', 'Ноутбуки'];
const rankCat = x => { const i = ORDER.indexOf(x.cat); return i < 0 ? 99 : i; };
const seenG = new Set();
const queue = items.filter(x => (!x.main || x.main === x) && !used(x.raw) && (x.st || FIRST.has(x.cat)) && !has(x) && !triedRecently(x) && !(idx.hold || {})[photoKey(x.raw)])
  .sort((a, b) => (b.st - a.st) || rankCat(a) - rankCat(b) || b.p - a.p)
  .filter(x => { const g = groupOf.get(x); if (seenG.has(g)) return false; seenG.add(g); return !g.some(y => idx.items[photoKey(y.raw)]); })
  .slice(0, LIMIT);

// запрос: бренд + серия/модель + коды, без русских слов, характеристик и сокета
const SPECW = /^(\d+([.,]\d+)?(gb|tb|mb|mhz|ghz|bit|hz|mm|cm|ms|rpm)|(ddr|gddr|lpddr)\d+x?|pcie|gen\d|\dx\w*|lga\s?\d+|am[45]|hdmi|vga|dp|usb|fan|oc|tray|box|bulk|oem|new|edition|black|white|wh|bk|card|cpu|сpu|mb|m\/b|led|lcd|fhd|ips|.*\+.*)$/i;
function queryOf(x) {
  const brand = brandOf(x.raw) || '';
  let t = x.n.replace(/[\[(].*$/, ' ').split(/[,\/]/)[0];
  if (t.length < 10) t = x.n.split(/[\[(]/)[0];
  const words = t.replace(/[а-яё]+[\w-]*/gi, ' ').split(/\s+/).map(w => w.replace(/["”'']+/g, '').replace(/^[-–.:]+|[-–.:]+$/g, '')).filter(w => w && !SPECW.test(w));
  let q = words.slice(0, 7).join(' ');
  for (const c of strongOf(x.raw).slice(0, 2)) if (!q.toLowerCase().includes(c)) q += ' ' + c;
  if (brand && !q.toLowerCase().includes(brand.toLowerCase())) q = brand + ' ' + q;
  const hint = { 'Мониторы': 'monitor', 'Ноутбуки': 'laptop', 'Видеокарты': 'graphics card', 'Материнские платы': 'motherboard', 'Блоки питания': 'power supply', 'Процессоры': 'processor', 'Корпуса': 'pc case' }[x.cat];
  if (hint) q += ' ' + hint;
  return q.replace(/\s+/g, ' ').trim().slice(0, 100);
}

if (DRY || !BRAVE || !GEMINI) {
  console.log(`В очереди: ${queue.length} (всего без фото: ${items.filter(x => !has(x)).length})`);
  for (const x of queue.slice(0, 40)) console.log(`${x.st ? '[в наличии] ' : ''}${x.cat} | ${queryOf(x)}   ←  ${x.n.slice(0, 80)}`);
  if (!DRY) console.log('Нет ключей BRAVE_API_KEY / GEMINI_API_KEY — поиск фото пропущен.');
  process.exit(0);
}

const sharp = (await import('sharp')).default;

// ---------- поиск картинок ----------
async function search(q) {
  const u = 'https://api.search.brave.com/res/v1/images/search?count=20&safesearch=strict&q=' + encodeURIComponent(q);
  for (let i = 0; i < 3; i++) {
    const r = await fetch(u, { headers: { 'X-Subscription-Token': BRAVE, Accept: 'application/json' } });
    if (r.status === 429) { await sleep(2000 * (i + 1)); continue; }
    if (!r.ok) throw new Error('Brave ' + r.status + ' ' + (await r.text()).slice(0, 200));
    const j = await r.json();
    return (j.results || []).map(it => ({ img: it.properties?.url || it.thumbnail?.src, page: it.url || '', host: (it.source || hostOf(it.url) || '').toLowerCase(),
      w: +(it.properties?.width || it.width || 0), h: +(it.properties?.height || it.height || 0), title: it.title || '' })).filter(c => c.img);
  }
  return [];
}
const hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };
function rank(list, brand) {
  const mk = MAKER[brand];
  return list.filter(c => !BLOCK.test(c.host) && !BLOCK.test(hostOf(c.img)) && !EDITORIAL.test(c.host) && !EDITORIAL.test(hostOf(c.img)) && (!c.w || (c.w >= 400 && c.h >= 300)))
    .map(c => ({ ...c, score: (mk && (c.host.includes(mk) || hostOf(c.img).includes(mk)) ? 10 : 0) + (c.w >= 800 ? 2 : 0) }))
    .sort((a, b) => b.score - a.score);
}

// ---------- скачать и проверить ----------
async function download(u) {
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), 15000);
  try {
    const r = await fetch(u, { signal: ac.signal, headers: { 'User-Agent': 'Mozilla/5.0 (compatible; BestcompPhotoBot/1.0; +https://bestcomp.kg)' } });
    if (!r.ok || !/^image\//.test(r.headers.get('content-type') || '')) return null;
    const b = Buffer.from(await r.arrayBuffer()); if (b.length > 8e6 || b.length < 5e3) return null;
    const m = await sharp(b).metadata(); if (!m.width || m.width < 400 || m.height < 300) return null;
    return b;
  } catch (e) { return null; } finally { clearTimeout(t); }
}
let geminiCalls = 0, stopAll = '';
async function ask(x, jpeg) {
  const prompt = `Ты проверяешь фото для карточки товара в интернет-магазине компьютерной техники.
Товар: «${x.n}» (категория: ${x.cat}).
Ответь JSON: {"match": "yes"|"no"|"unsure", "confidence": 0..1, "kind": "plain"|"scene"|"banner"|"other", "reason": "кратко по-русски"}.
${x.cat === 'Корпуса' ? 'Для корпуса обязательно сверь цвет (WH/White — белый, без пометки — чёрный), версию (Digital, Mesh, 4F, V2) и форму передней панели: другой цвет или версия — match=no.\n' : ''}match=yes — только если на фото именно этот товар: тот же тип, бренд и модель (серия/вариант исполнения, цвет), а не похожая модель.
kind: plain — товар на однотонном/белом фоне (можно с коробкой); scene — один товар на красивом фоне без текста; banner — реклама, коллаж, несколько ракурсов, крупный текст, люди, скриншот сайта; other — всё остальное.
Если есть водяной знак или логотип магазина — kind=banner.\nКоробка или её отсутствие (Box/Tray/OEM) — НЕ причина для match=no, если сам товар тот же. Но индексы модели (K, KF, F, X3D, Ti, Super и т.п.) должны совпадать.`;
  for (const model of MODELS) {
    for (let i = 0; i < 4; i++) {
      geminiCalls++;
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${GEMINI}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: 'image/jpeg', data: jpeg.toString('base64') } }] }],
          generationConfig: { temperature: 0, responseMimeType: 'application/json' } }) });
      if (r.status === 404) { console.log(`Модель ${model} недоступна, пробую следующую`); break; }
      if (r.status === 429) {
        const t = await r.text();
        if (/per.?day|daily|PerDay/i.test(t)) { stopAll = 'дневной лимит бесплатного Gemini исчерпан'; console.log('Gemini 429:', t.slice(0, 300)); return null; }
        console.log(`Gemini 429 (${model}), жду минуту`); await sleep(61000); continue;
      }
      if (r.status >= 500) { await sleep(10000); continue; }
      if (!r.ok) { const t = (await r.text()).slice(0, 300); stopAll = `Gemini ${r.status}: ${t}`; return null; }
      const j = await r.json(); const t = j.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '{}';
      try { return JSON.parse(t.replace(/^```json|```$/g, '')); } catch (e) { return { match: 'unsure', confidence: 0, reason: 'не разобрал ответ' }; }
    }
  }
  stopAll = 'Gemini не отвечает'; return null;
}
// белый квадрат 800×800, товар по центру
const normalize = b => sharp(b).rotate().flatten({ background: '#ffffff' }).trim({ threshold: 12 })
  .resize(760, 760, { fit: 'inside', withoutEnlargement: false })
  .extend({ top: 20, bottom: 20, left: 20, right: 20, background: '#ffffff' })
  .resize(800, 800, { fit: 'contain', background: '#ffffff' }).jpeg({ quality: 82, mozjpeg: true }).toBuffer();

// ---------- основной цикл ----------
let ok = 0, miss = 0;
{ const c = {}; for (const x of queue) c[x.cat] = (c[x.cat] || 0) + 1; console.log(`В очереди ${queue.length}:`, JSON.stringify(c)); }
const t0 = Date.now();
for (const x of queue) {
  if (stopAll) break;
  if (GOAL && ok >= GOAL) { console.log(`Цель ${GOAL} фото достигнута`); break; }
  if (Date.now() - t0 > MAX_MIN * 60e3) { console.log('Время вышло, остальное — в следующий раз'); break; }
  const key = photoKey(x.raw), q = queryOf(x);
  let found = null, fallback = null, why = 'не нашли подходящего фото';
  try {
    const codes = strongOf(x.raw);
    let cands = rank(await search(q), brandOf(x.raw));
    // сначала те, где в названии картинки есть код модели
    if (codes.length) cands = [...cands.filter(c => codes.some(k => (c.title + ' ' + c.page + ' ' + c.img).toLowerCase().includes(k))), ...cands.filter(c => !codes.some(k => (c.title + ' ' + c.page + ' ' + c.img).toLowerCase().includes(k)))];
    await sleep(1100);
    let checked = 0;
    for (const c of cands) {
      if (checked >= 3 || stopAll) break;
      const b = await download(c.img); if (!b) continue;
      checked++;
      const small = await sharp(b).rotate().flatten({ background: '#ffffff' }).resize(768, 768, { fit: 'inside' }).jpeg({ quality: 80 }).toBuffer();
      const v = await ask(x, small); if (!v) break; await sleep(4500);
      const good = v.match === 'yes' && (+v.confidence || 0) >= 0.85;
      if (good && v.kind === 'plain') { found = { b, c, v }; break; }
      if (good && v.kind === 'scene' && !fallback) fallback = { b, c, v };
      why = `ИИ: ${v.match}/${v.kind} (${v.reason || ''})`;
    }
  } catch (e) { console.log('Ошибка:', e.message); why = 'ошибка: ' + e.message.slice(0, 80); if (/Brave 4(01|02|03)/.test(e.message)) { stopAll = e.message; } }
  found ||= fallback;
  if (stopAll && !found) break;                  // не записываем «не нашли», если просто кончился лимит
  const group = groupOf.get(x) || [x];
  if (found) {
    const f = `img/${key.slice(0, 2)}/${key}.jpg`;
    fs.mkdirSync(path.join(ROOT, path.dirname(f)), { recursive: true });
    fs.writeFileSync(path.join(ROOT, f), await normalize(found.b));
    for (const y of group) { const k = photoKey(y.raw); idx.items[k] = { f, src: found.c.img, page: found.c.page, at: new Date().toISOString(), n: y.n.slice(0, 120) }; delete idx.tried[k]; }
    ok++;
    console.log(`✓ ${x.n.slice(0, 70)}  ←  ${found.c.host}${group.length > 1 ? `  (+${group.length - 1} похожих)` : ''}`);
  } else {
    for (const y of group) idx.tried[photoKey(y.raw)] = { at: new Date().toISOString(), why: why.slice(0, 160) };
    miss++;
    console.log(`✗ ${x.n.slice(0, 70)}  —  ${why.slice(0, 120)}`);
  }
  save();
}
if (stopAll) console.log('Остановлено: ' + stopAll);
console.log(`Готово: найдено ${ok}, не найдено ${miss}, проверок ИИ ${geminiCalls}. Всего фото: ${Object.keys(idx.items).length}`);
