// Bestcomp — ИИ-консультант конфигуратора.
// Клиент пишет задачу и бюджет, нейросеть подбирает детали ТОЛЬКО из каталога (data/parts.json),
// каждую сборку проверяет cfg-lib.js (те же правила, что и в конфигураторе на сайте), и только
// совместимая сборка в пределах бюджета уходит клиенту.
// Модель меняется настройками: AI_PROVIDER=gemini (Google) или openai (любой совместимый сервер,
// например свой: vLLM / llama.cpp / Ollama), AI_MODEL, AI_BASE_URL.
import '../cfg-lib.js';
import { autoBuild, autoAi, aiNext, cpuGame, caseSet, fits, CHEAP_MAX, fpsOfBuild } from './optimizer.mjs';
import { prepare, party, ageOf } from './ask.mjs';
import { isNeuro, wantModel, facts as neuroFacts, runs, vram } from './neuro.mjs';
import { nbFpsE, nbFpsA } from './laptop.mjs';
import { lookWish, applyLook, lookText, isWhite } from './look.mjs';
const C = globalThis.CFG;

const NF = new Intl.NumberFormat('ru-RU');
const money = v => NF.format(Math.round(v)) + ' сом';
// короткое название для текста ответа: до первой «, » или « (», без оборванной скобки
// (было 30.12: «Монитор Minghang LG2429 24.5" Black, IPS, ( включён в сумму.»)
const shortN = (n, L) => { let t = String(n).split(/,\s+|\s\(/)[0].trim(); if (t.length > L) t = t.slice(0, L).replace(/\s+\S*$/, ''); return t.replace(/[\s,;:(\-–—]+$/, '').trim(); };
const SLOT_IDS = C.SLOTS.map(s => s.id);
const SLOT_NAME = Object.fromEntries(C.SLOTS.map(s => [s.id, s.name]));
const MAX_TURNS = 8;           // запросов к модели на один ответ клиенту
const PER_SLOT = { cpu: 36, gpu: 36, mb: 22, ram: 18, ssd: 14, cooler: 14, psu: 16, case: 18, fan: 4, ctl: 2, mon: 16 };           // позиций каждого шага в «витрине» для модели

// ---------- каталог ----------
const RESL = { fhd: 'Full HD', qhd: '2K (1440p)', '4k': '4K' };
export function indexLaptops(json) {
  const items = (json && json.items || []).filter(x => x && x.k && x.f && x.p > 0);
  return { items, byK: new Map(items.map(x => [x.k, x])) };
}
export function indexExtras(json) {
  const items = (json && json.items || []).filter(x => x && x.k && x.p > 0);
  return { items, byK: new Map(items.map(x => [x.k, x])) };
}
const KIND = { ups: /^ups\.ups/, stab: /^ups\.stab/, monitor: /^mon\./, keyboard: /^per\.(kb|set)/, mouse: /^per\.(mouse|set)/, headset: /^per\.head/, speakers: /^per\.spk/, webcam: /^per\.cam/, mic: /^per\.mic/, gamepad: /^per\.game/, pad: /^per\.pad/,
  router: /^net\.(rtr|ap)/, switch: /^net\.sw/, netcable: /^net\.cab/, wifi: /^net\.nic/, chair: /^chair\./, windows: /^soft\.os/, antivirus: /^soft\.av/, filter: /^acc\.pwr/, cable: /^acc\.(vid|hub)/, flash: /^disk\.(usb|ext)/, printer: /^off\.(prn|scan)/, projector: /^off\.proj/ };
// сколько стоит недорогой товар этого вида (нижние 15% цен) — столько оставляем из бюджета, остальное идёт в системник
function typicalPrice(ex, kind) {
  const re = KIND[kind]; if (!ex || !re) return 0;
  const p = ex.items.filter(x => re.test(x.c)).map(x => x.p).sort((a, b) => a - b);
  return p.length ? p[Math.floor(p.length * 0.15)] : 0;
}
// товар этого вида для сборки, если модель его потеряла: в наличии, по цене ближе к «недорогому, но не самому дешёвому» и не дороже maxP
// игровые клавиатура и мышь — к игровому компьютеру (решение владельца 28.12.2026: было «офисная беспроводная мышь T-WOLF X8» в игровом комплекте)
const GAMEP = /игров|gaming|gamer|bloody|razer|hyperx|steelseries|redragon|logitech\s*g|(^|[\s(])g\d{3}(?!\d)|rgb|механич|mechanical/i;
const gameOnly = (list, kind, game) => { if (!game || !/^(keyboard|mouse)$/.test(kind || '')) return list; const g = list.filter(x => GAMEP.test(x.n + ' ' + (x.g || ''))); return g.length ? g : list; };
export function pickPeriph(ex, kind, maxP, game) {
  const re = KIND[kind]; if (!ex || !re) return null;
  const all = gameOnly(ex.items.filter(x => re.test(x.c) && !/^per\.set/.test(x.c) && !usedX(x) && (!maxP || x.p <= maxP)), kind, game); if (!all.length) return null;
  const list = all.some(x => x.st) ? all.filter(x => x.st) : all, ps = gameOnly(ex.items.filter(x => re.test(x.c)), kind, game).map(x => x.p).sort((a, b) => a - b), t = ps[Math.floor(ps.length * (game ? 0.25 : 0.4))] || 0;
  return list.reduce((a, b) => Math.abs(b.p - t) < Math.abs(a.p - t) ? b : a);
}
// б/у товары (клавиатура с мышью «Черный б/у» за 210 сом) — только если клиент разрешил б/у; в списке модели — с пометкой
// (было 01.01.2027: к детскому компьютеру показали б/у набор клавиатура+мышь, а в тексте о б/у ни слова)
const usedX = x => /б\s?\/\s?у|(^|[\s(,])бу(?![а-яё])|б\.у\.?(\s|$)|(?<![a-z])used(?![a-z])/i.test(x.n);
function searchCatalog(ex, a, game, allowUsed) {
  if (ex && !allowUsed) ex = { ...ex, items: ex.items.filter(x => !usedX(x)) };
  if (!ex || !ex.items.length) return 'Каталог сейчас недоступен — предложи посмотреть https://bestcomp.kg/catalog.html';
  const re = KIND[a.kind] || null, words = String(a.query || '').toLowerCase().split(/\s+/).filter(Boolean);
  const list0 = ex.items.filter(x => (!re || re.test(x.c)) && (!a.max_price || x.p <= a.max_price) && (!a.min_price || x.p >= a.min_price) && words.every(w => x.n.toLowerCase().includes(w)));
  const list = words.length ? list0 : gameOnly(list0, a.kind, game); // к игровому компьютеру — только игровые клавиатуры и мыши, если модель не искала что-то своё
  // по названию модели ищем и в других видах: модель могла выбрать не тот вид (было: коммутатор TL-SG1008D искали среди роутеров)
  if (!list.length && re && words.length) { const any = ex.items.filter(x => (!a.max_price || x.p <= a.max_price) && (!a.min_price || x.p >= a.min_price) && words.every(w => x.n.toLowerCase().includes(w))); if (any.length) return searchCatalog(ex, { ...a, kind: '' }, game, allowUsed); }
  if (!list.length) return 'Ничего не найдено — попробуй другой вид товара или другие слова.';
  // разброс по цене: дешёвые, средние, дорогие; в наличии — выше
  list.sort((p, q) => p.p - q.p);
  const pick = list.length <= 12 ? list : Array.from({ length: 12 }, (_, i) => list[Math.round(i * (list.length - 1) / 11)]);
  return [...new Set(pick)].map(x => `${x.k} | ${x.n.slice(0, 90)}${usedX(x) ? ' (Б/У — так и скажи клиенту)' : ''} | ${money(x.p)} | ${x.st ? 'в наличии' : 'под заказ'} | ${x.g}`).join('\n') + `\nВсего подходящих: ${list.length}. Покажи клиенту 1–3 подходящих через show_items.`;
}
// видеокарты снятых с производства поколений (GTX 16, RTX 20, RTX 3060 Ti/3070/3080/3090, RX 5000/6000):
// поставщики присылают их в прайсе без пометки б/у, но новых таких давно нет — почти всегда это б/у.
// RTX 3060 — только с коротким названием без характеристик («PNY RTX3060 12GB (2 кулера)»), как у б/у-позиций.
export const oldGpu = x => { const f = x.f || {}, c = String(f.chip || ''); if (f.used || !x.s || !x.s.includes('gpu')) return false;
  // RTX 40 с 01.01.2027 — не «старое поколение» (решение владельца: RTX 4060 называли «чаще б/у»)
  if (/^(GTX\s?(9|10|16)\d\d|RTX\s?20\d\d|RTX\s?30(60\s?Ti|70|80|90)|RX\s?[56]\d\d\d)/i.test(c)) return true;
  if (/^RTX\s?3060$/i.test(c)) return !/gddr|\d\s?-?bit|clock|mhz|engine/i.test(x.n);
  return false; };
// клиент просит новую видеокарту / «без б/у» (последнее, что он сказал про б/у или новизну, — решает)
const USED_RE = /б\s?\/\s?у|(^|[^а-яё])бу([^а-яё]|$)|б\.у|used|подерж|не\s+нов/i;
const NOUSED_RE = /(без|не|no|not)\s*(б\s?\/\s?у|б\.у|бу(?![а-яё])|used|подерж)|нов(ая|ую|ой|ые|ых|ыми|ое)\s+(\S+\s+){0,2}?(видео|карт|видюх|gpu|rtx|gtx|rx)|(видео\s?карт|видюх|карт)\S*\s+(\S+\s+){0,2}?нов(ая|ую|ой|ые|ых|ое)|только\s+нов(?!инк)|(все|всё|полностью|полн[а-яё]*сью)\s+(\S+\s+)?нов(?!инк)|(?:из|на)\s+нов[а-яё]*\s+(дет|комплект|запчаст|желез)/i; // «полностью из новых деталей», в том числе с опечатками (было 01.01.2027: ориентир «с б/у видеокартой») // «все новинки на высоких» — про игры, а не про новые детали (было 25.12)
// «давай с новой», «хочу новую» в ответ на предложенный вариант с новой видеокартой — это про видеокарту
export function newWishes(messages) {
  const out = []; let prevA = '';
  for (const m of messages) { const t = String(m.text || ''); if (m.role === 'assistant') { prevA = t; continue; }
    // «Да» на вопрос «оставляем б/у …?» — согласие на б/у (было 01.01.2027: клиент ответил «Да», а программа не пропустила сборку с б/у платой и монитором)
    const q = (prevA.match(/[^.!?\n]*\?[^?]*$/) || [''])[0];
    if (/б\s?\/\s?у/i.test(q) && !/нов/i.test(q) && t.length <= 40 && /^(да|давай|ок|хорошо|соглас|оставля|оставь|пойд|подход|ага|угу|можно)/i.test(t.trim()) && !/(?<![а-яё])(не|без)\s/i.test(t)) { out.push(t + ' (б/у можно)'); prevA = ''; continue; }
    out.push(/нов(ой|ую|ая)\s+(видео\s?карт|rtx|rx\s?\d|geforce)/i.test(prevA) && t.length <= 60 && !/\?/.test(t) && /(?<![а-яё])нов(ой|ую|ая|ый)(?![а-яё])/i.test(t) && !/(?<![а-яё])(не|без|зачем)\s+(\S+\s+)?нов/i.test(t) && !/нов[а-яё]*\s+(корпус|проц|монитор|мыш|клав|ssd|диск|бюджет|сборк)/i.test(t) ? t + ' (новая видеокарта)' : t); prevA = ''; }
  return out;
}
export function usedWish(texts) {
  for (const t of [...texts].reverse()) {
    // вопрос о состоянии («это всё новое?», «детали новые или бу?») — не просьба менять сборку
    if (/(все|всё)\s+(\S+\s+)?нов[а-яё]*\s*\?|нов[а-яё]*\s+или\s+б|б\s?\/?\s?у[а-яё]*\s+или\s+нов/i.test(t) && !/без\s+б/i.test(t)) continue;
    if (NOUSED_RE.test(t)) return { allowUsed: false, wantNew: true }; if (USED_RE.test(t)) return { allowUsed: true, wantNew: false }; }
  return { allowUsed: false, wantNew: false };
}
export function indexParts(json) {
  const items = (json.items || []).filter(x => x && x.k && x.f && x.p > 0);
  for (const x of items) if (oldGpu(x)) x.f.oldGpu = true;
  for (const x of items) if (!x.f.hid && !x.f.used && x.f.slot === 'gpu') { const f = C.parse({ n: x.n, cat: 'Видеокарты' }); if (f && f.hid) x.f.hid = true; }
  const byK = new Map(items.map(x => [x.k, x]));
  const bySlot = Object.fromEntries(SLOT_IDS.map(id => [id, items.filter(x => x.s.includes(id))]));
  return { at: json.at, items, byK, bySlot };
}

const sig = (id, x) => {
  const f = x.f, l = C.low(x.n);
  switch (id) {
    case 'cpu': return f.md ? `${f.md.line}${f.md.num}${f.md.sfx}|${f.needCooler ? 't' : 'b'}` : l.replace(/\s*(tray|oem|box)\b.*/, '').slice(0, 40);
    case 'gpu': return f.chip + '|' + ((l.match(/(\d{1,2})\s?gb/) || [])[1] || '');
    case 'mb': return [f.socket, f.chipset, f.ddr, f.ff, f.m2].join('|');
    case 'ram': return [f.ddr, f.gb, f.sticks, f.mhz].join('|');
    case 'ssd': case 'hdd': return f.type + '|' + f.gb;
    case 'psu': return f.w + '|' + f.cert;
    case 'cooler': return [f.aio ? 'a' : 't', f.rad, f.tdp].join('|');
    case 'mon': return [f.inch, f.res, f.hz].join('|');
    case 'case': return f.ff + '|' + Math.round(x.p / 800);
  }
  return l;
};
// лучшее предложение в каждой группе (в наличии, затем дешевле), разброс по цене от дешёвых к дорогим
function shortlist(cat, id, n = PER_SLOT[id] || 16, filter) {
  const groups = new Map();
  for (const x of cat.bySlot[id] || []) {
    if (filter && !filter(x)) continue;
    const g = sig(id, x), cur = groups.get(g);
    if (!cur || (x.st && !cur.st) || (x.st === cur.st && x.p < cur.p) || (!cur.st && !x.st && x.p < cur.p)) groups.set(g, x);
  }
  const list = [...groups.values()].sort((a, b) => a.p - b.p);
  if (list.length <= n) return list;
  const out = []; for (let i = 0; i < n; i++) out.push(list[Math.round(i * (list.length - 1) / (n - 1))]);
  return [...new Set(out)];
}
const lvl = x => x.f.slot === 'cpu' ? cpuGame(x.f, x.n) : x.f.slot === 'gpu' ? x.f.tier : 0;
// название в списке для модели: без оборванной скобки — «(НЕТ В…» модель читала как «нет в наличии» (было 02.01.2027: Ryzen 7 5700X «наличие под вопросом»)
const cutN = (n, L) => { n = String(n); if (n.length <= L) return n; let t = n.slice(0, L); const o = t.lastIndexOf('('); if (o > t.lastIndexOf(')')) t = t.slice(0, o); else t = t.replace(/\s+\S*$/, ''); return t.replace(/[\s,;:(\-–—]+$/, '') + '…'; };
const line = x => `${x.k} | ${cutN(x.n, 75)} | ${money(x.p)} | ${x.st ? 'в наличии' : 'под заказ'} | ${[...(x.f.oldGpu && !x.f.hid ? ['старое поколение — скорее всего б/у'] : []), ...C.tags(x.f)].filter(Boolean).join(', ')}${lvl(x) ? ` | уровень ${Math.round(lvl(x) * 10) / 10}/10` : ''}`;

function catalogText(cat) {
  const parts = [];
  for (const id of SLOT_IDS) {
    if (id === 'hdd') continue; // второй диск — через поиск, если клиент попросит
    const l = shortlist(cat, id);
    parts.push(`## ${SLOT_NAME[id]} (slot: ${id}, всего в каталоге ${cat.bySlot[id].length}, показаны типичные)\n` + l.map(line).join('\n'));
  }
  return parts.join('\n\n');
}

// ---------- проверка сборки ----------
function toBuild(cat, a) {
  const b = {}, bad = [];
  for (const id of SLOT_IDS) {
    const k = a[id]; if (!k) continue;
    const x = cat.byK.get(String(k).trim());
    if (!x) { bad.push(`${SLOT_NAME[id]}: ключа «${k}» нет в каталоге`); continue; }
    if (!x.s.includes(id)) { bad.push(`${SLOT_NAME[id]}: «${x.n}» не подходит для этого шага`); continue; }
    b[id] = { x, f: x.f, q: id === 'ram' ? Math.max(1, Math.min(4, +a.ram_qty || 1)) : id === 'fan' ? Math.max(1, Math.min(8, +a.fan_qty || 1)) : 1 };
  }
  return { b, bad };
}
export function validate(cat, a, opt = {}) {
  const { b, bad } = toBuild(cat, a);
  const errs = [...bad], warns = [];
  if (!opt.allowUsed) for (const id of SLOT_IDS) if (b[id] && b[id].f.used && !(id === 'gpu' && opt.gpuUsed) && !(opt.keepUsed && opt.keepUsed.has(b[id].x.k))) errs.push(`${SLOT_NAME[id]}: «${b[id].x.n}» — б/у, а клиент не просил б/у. Возьми новую.`);
  if (opt.wantNew && b.gpu && b.gpu.f.oldGpu) errs.push(`Видеокарта «${b.gpu.x.n.slice(0, 60)}» — старое поколение: новые такие давно не выпускаются, у поставщиков это почти всегда б/у без пометки. Клиент просит новую — возьми видеокарту актуального поколения (вызови auto_build заново: программа уже не поставит старые).`);
  const bo = opt.own ? { ...(opt.own.cpu ? { cpu: { x: opt.own.cpu, f: opt.own.cpu.f, q: 1 } } : {}), ...(opt.own.mb ? { mb: { x: opt.own.mb, f: opt.own.mb.f, q: 1 } } : {}), ...b } : b; // свои процессор и плата клиента: в сумму не входят, но память и кулер должны к ним подойти
  for (const c of C.check(bo)) if (!((opt.skip || []).includes('gpu') && /встроенн[а-яё]* график|видеокарт/i.test(c.t)) && !((opt.skip || []).includes('cooler') && /добавьте охлаждение/i.test(c.t))) (c.lvl === 'err' ? errs : c.lvl === 'warn' ? warns : []).push(c.t); // своя видеокарта клиента; свой кулер клиента — не требуем охлаждение (было 02.01.2027: «свой корпус и кулер, убери» → сборка не показана)
  for (const id of C.required(bo)) if (!bo[id] && !(opt.skip || []).includes(id)) errs.push(`Не выбрано: ${SLOT_NAME[id]}`);
  // карта или кулер не входят в корпус по размеру — такую сборку не показываем, сразу называем подходящий корпус
  if (b.case && ((b.gpu && b.case.f.vga && b.gpu.f.len > b.case.f.vga) || (b.cooler && !fits(b.case.f, null, b.cooler.f)))) { const n = caseSet(cat, { ff: b.mb && b.mb.f.ff, gpu: b.gpu && b.gpu.f, cool: b.cooler && b.cooler.f });
    errs.push(`Корпус «${b.case.x.n.slice(0, 45)}» мал для этой видеокарты или кулера.` + (n ? ` Возьми case=${n.case.k} («${n.case.n.slice(0, 45)}», ${money(n.case.p)})${n.fan ? `, fan=${n.fan.k}, fan_qty=${n.q}` : ''}.` : '')); }
  // меньше 8 ГБ памяти — Windows и браузер будут тормозить, такой ПК не предлагаем
  if (b.ram && (b.ram.f.gb || 0) * b.ram.q < 8 && (b.ram.f.gb || 0) > 0) errs.push(`Оперативная память: всего ${(b.ram.f.gb || 0) * b.ram.q} ГБ — для Windows нужно минимум 8 ГБ.`);
  const total = Object.values(b).reduce((s, v) => s + v.x.p * v.q, 0);
  const budget = +a.budget || 0;
  if (budget > 0 && total > budget) errs.push(`Сумма ${money(total)} больше бюджета ${money(budget)} на ${money(total - budget)} — замените что-то на более дешёвое.`);
  return { ok: !errs.length, errs: [...new Set(errs)], warns: [...new Set(warns)], total, b };
}
const buildLines = b => SLOT_IDS.filter(id => b[id]).map(id => `${SLOT_NAME[id]}: ${b[id].x.n} — ${money(b[id].x.p)}${b[id].q > 1 ? ' × ' + b[id].q : ''}${b[id].x.st ? '' : ' (под заказ, 3–4 часа)'} [${b[id].x.k}]`).join('\n');

// текст ответа: суммы в сомах должны быть из сборки, каталога или слов клиента; без обещаний «стабильно» / «без просадок»
const numsIn = t => [...String(t).matchAll(/\d{1,3}(?:[\s\u00a0.,]\d{3})+(?!\d)|\d{4,7}/g)].map(m => +m[0].replace(/\D/g, ''));
// модели видеокарт в тексте («RTX 4060», «GTX 1650»): семейство + номер, без Ti/XT/Super
const GPU_FAM = { ртх: 'rtx', гтх: 'gtx', рх: 'rx', гт: 'gt' };
// «RTX 3060 или 4060», «RTX 3060/4060 Ti» — номера через «или», «и», «/», «,» относятся к тому же семейству
// клиент спрашивает цену названной конфигурации («7500ф и 4060 ти скоко стоить будет?») — старый бюджет к ней не применяем
const PRICEQ = /(ско[лк]?ь?ко|скок)\S*\s+(будет|выйдет|стоит|стоить|обойд)|(^|[^а-яё])цен[ауы](?![а-яё])|почём|почем/i;
const gpuModels = t => { const out = new Set();
  for (const m of String(t || '').matchAll(/(?<![a-zа-яё])(rtx|gtx|gt|rx|ртх|гтх|рх|гт)[^\da-zа-яё]{0,3}(\d{3,4}(?!\d)(?:\s?(?:ti|super|xt)\b)?(?:\s*(?:\/|,|или|либо|и)\s*\d{3,4}(?!\d)(?![\s\u00a0]?(?:гб|gb|тб|tb|вт|w\b|ватт|мгц|mhz|гц|hz|fps|фпс|кадр|сом|мм|мб|mb))(?:\s?(?:ti|super|xt)\b)?)*)/gi)) {
    const fam = GPU_FAM[m[1].toLowerCase()] || m[1].toLowerCase(); for (const n of m[2].match(/\d{3,4}/g)) out.add(fam + n); }
  // без «RTX»/«RX»: «4060 ти», «9060хт», «2060 super» (было 25.12: «7500ф и 4060 ти скоко стоить будет?» не считалось названной видеокартой)
  for (const m of String(t || '').matchAll(/(?<![\dа-яёa-z])([1-9]0[5-9]0)\s?(ти|ti|хт|xt|super|супер)(?![а-яёa-z])/gi)) out.add((/^(хт|xt)$/i.test(m[2]) ? 'rx' : 'rtx') + m[1]);
  return out; };
export function replyIssues(reply, o) {
  const t = String(reply || '');
  // видеокарта, которой нет ни в каталоге, ни в сборке, ни в словах клиента, ни в результатах поиска — выдуманная альтернатива
  if (o.gpuKnown) { const known = new Set([...o.gpuKnown, ...gpuModels(o.seen)]);
    const said = new Set([...String(o.client || '').matchAll(/(?<!\d[\s\u00a0]?)(\d{3,4})(?![\s\u00a0]?\d)/g)].map(m => m[1])); // клиент написал просто «4070»
    for (const v of Object.values(o.b || {})) for (const g of gpuModels(v.x.n)) known.add(g);
    for (const g of gpuModels(t)) if (!known.has(g) && !said.has(g.replace(/\D/g, ''))) return `видеокарты ${g.replace(/^(\D+)/, s => s.toUpperCase() + ' ')} нет в каталоге магазина — не предлагай её; называй только видеокарты из каталога (из сборки или search_parts) или просто скажи «видеокарта попроще/помощнее»`; }
  if (/стабильн\S*\s+(?:\S+\s+){0,3}?(?:fps|фпс|кадр|фреймрейт|\d)|(?:fps|фпс|кадр|фреймрейт)\S*\s+(?:\S+\s+){0,4}?стабильн|без\s+(?:[^\s.,;!?]+\s+){0,3}?(?:просад\S*|провал\S*|фриз\S*|лаг\S*|рывк\S*|статтер\S*|подтормаж\S*)|гарантированн\S*\s+(?:\S+\s+){0,2}?(?:fps|фпс|кадр|\d)/i.test(t)) return 'нельзя писать «стабильно», «без просадок», «гарантированно» про FPS — пиши «в среднем около …» и что в тяжёлые моменты кадры проседают';
  if (o.b && o.b.gpu && o.b.gpu.f.oldGpu && /(^|[^а-яё])нов(ая|ую|ой|ые|ых|ое)\s+(\S+\s+){0,3}?(rtx|gtx|geforce|видеокарт|видюх)|(rtx|gtx)\s?\d{4}\S*\s+(\S+\s+){0,2}?—?\s*нов(ая|ую)|полностью\s+(из\s+)?нов/i.test(t)) return (o.b.gpu.f.hid ? 'видеокарта в сборке б/у — так и напиши («видеокарта б/у», без «скорее всего»), не называй её и сборку «новой»' : 'видеокарта в сборке — старого поколения (скорее всего б/у у поставщика), не называй её и сборку «новой»');
  // FPS — только оценка программы одним числом, без своих диапазонов (решение владельца 01.01.2027: RDR 2 в 2K «60–70 fps» при оценке около 57)
  if (/(?<![\d.,])\d{2,3}\s?[–—-]\s?\d{2,3}\s*(?:fps|фпс|кадр)/i.test(t)) return 'FPS называй одним числом из оценки программы («в среднем около N fps»), без своих диапазонов вроде «60–70 fps»; для игры, которой нет в оценке, — по ближайшему типу (киберспорт или тяжёлые игры)';
  if (o.cap) { const all = o.total + (o.extra || 0), over = all - o.cap;
    if (over > o.cap * 0.005 && (!/превы|больше|выше|сверх|дороже|не\s+(?:у|в)клад|не\s+влез|не\s+помещ|не\s+улож|доплат|выход\S*\s+за/i.test(t) || /(?<!не\s)(?:уложил|укладыва|в пределах|помест|влез)\S*/i.test(t) && !/не\s+(?:уклад|улож|влез|помещ)|выше|превы|больше\s+(?:вашего\s+)?бюджет/i.test(t))) return `сборка${o.extra ? ' вместе с товарами' : ''} стоит ${money(all)} — это на ${money(over)} больше бюджета клиента ${money(o.cap)}; прямо скажи об этом и не пиши, что уложился`; }
  if (o.gpuCap && o.cat) { const c1 = (o.cat.bySlot.gpu || []).filter(x => !x.f.used && !x.f.oldGpu && x.p <= o.gpuCap * 1.03).sort((a, b) => (b.f.tier || 0) - (a.f.tier || 0) || a.p - b.p)[0];
    if (c1 && t.split(/(?<=[.!?])\s+/).some(q => /карт|видюх/i.test(q) && /(^|[^а-яё])нет([^а-яё]|$)|не\s+наш|не\s+оказал|отсутств/i.test(q) && numsIn(q).some(n => Math.abs(n - o.gpuCap) <= o.gpuCap * 0.03))) return `новая видеокарта до ${money(o.gpuCap)} в каталоге есть: ${c1.n.slice(0, 60)} за ${money(c1.p)} — не пиши, что таких нет`; }
  const ok = new Set(numsIn(o.seen || ''));
  const parts = Object.values(o.b || {}); for (const v of parts) { ok.add(v.x.p); ok.add(v.x.p * v.q); }
  if (o.b && o.b.mon) for (let k = 2; k <= 6; k++) { ok.add(o.b.mon.x.p * k); ok.add(o.b.mon.x.p * (k - 1)); ok.add(o.total + o.b.mon.x.p * (k - 1)); } // «ещё 3 таких монитора — 24 840»
  const base = [o.total, o.total + (o.extra || 0), ...(o.budgets || []).filter(Boolean)];
  for (const B of (o.budgets || []).filter(Boolean)) base.push(B - o.total, B - o.total - (o.extra || 0), o.total - B, o.total + (o.extra || 0) - B);
  for (const n of base) ok.add(n);
  for (const m of t.matchAll(/(\d{1,3}(?:[\s\u00a0.,]\d{3})+(?!\d)|\d{4,7})\s*(?:сом|som|KGS)/gi)) {
    const n = +m[1].replace(/\D/g, ''); if (n < 1000 || ok.has(n)) continue;
    if (n % 5000 === 0) continue; // ориентир бюджета («от 45 000–50 000 сом»)
    if (n % 500 === 0 && [...ok].some(x => x > 0 && Math.abs(x - n) <= Math.max(600, x * 0.05))) continue; // круглое «около 9 000»
    return `сумма ${money(n)} не совпадает ни со сборкой (${money(o.total)}${o.extra ? `, вместе с товарами ${money(o.total + o.extra)}` : ''}), ни с ценами каталога — пиши только настоящие суммы`;
  }
  return '';
}

// ---------- инструменты для модели ----------
const nbSpec = f => [f.cpu, f.gpu || 'встроенная графика', f.ram ? f.ram + ' ГБ' : '', f.ssd ? (f.ssd >= 1000 ? f.ssd / 1000 + ' ТБ' : f.ssd + ' ГБ') + ' SSD' : 'без SSD', f.inch ? f.inch + '"' : '', f.hz > 60 ? f.hz + ' Гц' : '', f.oled ? 'OLED' : ''].filter(Boolean).join(' · ');
// ноутбуки на процессорах старше ~2018 года (Intel до 8-го поколения, Ryzen 1000–2000) не предлагаем (решение владельца 01.01.2027: Core i5-5257U для школьника)
const oldNb = c => { const i = String(c || '').match(/Core i\d-(\d{4})(?!\d)/), r = String(c || '').match(/Ryzen \d (\d{4})/); return !!((i && i[1][0] !== '1' && +i[1][0] < 8) || (r && +r[1] < 3000)); };
function findLaptops(nb, a, allowUsed) {
  if (!nb || !nb.items.length) return 'Список ноутбуков сейчас недоступен — предложи посмотреть раздел «Ноутбуки» в каталоге: https://bestcomp.kg/c/noutbuki.html';
  const B = +a.budget || 0, purpose = a.purpose || 'study', words = String(a.query || '').toLowerCase().split(/\s+/).filter(Boolean);
  const inch = { '13': [11, 13.9], '14': [13.9, 14.9], '15': [15, 15.9], '16': [15.9, 16.9], '17': [16.9, 19] }[a.screen] || null;
  let list = nb.items.filter(x => (!x.f.used || allowUsed) && !oldNb(x.f.cpu) && (!B || x.p <= B) && (!a.min_ram || x.f.ram >= a.min_ram) && (!inch || (x.f.inch >= inch[0] && x.f.inch < inch[1]))
    && words.every(w => x.n.toLowerCase().includes(w)) && (purpose !== 'gaming' || x.f.gt >= 1.8));
  if (!list.length) {
    const any = nb.items.filter(x => (!x.f.used || allowUsed) && !oldNb(x.f.cpu) && (purpose !== 'gaming' || x.f.gt >= 1.8)).sort((p, q) => p.p - q.p)[0];
    return 'Под эти условия ноутбуков нет.' + (any ? ` Самый дешёвый подходящий для задачи — ${money(any.p)}.` : '');
  }
  const sc = x => { const f = x.f, heavy = purpose === 'work' || purpose === 'design', r = (f.ram >= 16 ? (heavy ? 1.2 : 0.6) : f.ram >= 8 ? (heavy ? -0.8 : 0.2) : -1.5) + (f.ssd >= 512 ? 0.3 : f.ssd > 0 ? 0 : -2);
    if (purpose === 'gaming') return nbFpsA(f) * 4 + nbFpsE(f) / 2 + r * 10;
    if (purpose === 'work' || purpose === 'design') return (0.6 * f.cs + 0.4 * Math.min(f.gt, 5)) * 40 + r * 15;
    return Math.min(f.cs, 5.5) * 40 + r * 25 - 60 * x.p / (B || x.p); };
  const seen = new Set(), out = [];
  for (const x of list.map(x => [x, sc(x) * (x.st ? 1 : 0.97)]).sort((p, q) => q[1] - p[1] || p[0].p - q[0].p).map(v => v[0])) {
    const sig = [x.f.cpu, x.f.gpu, x.f.ram, x.f.ssd, x.f.inch, x.n.split(/[ ,]/).slice(0, 3).join(' ')].join('|');
    if (seen.has(sig)) continue; seen.add(sig); out.push(x); if (out.length >= 6) break;
  }
  return out.map(x => `${x.k} | ${x.n.slice(0, 90)} | ${money(x.p)} | ${x.st ? 'в наличии' : 'под заказ'} | ${nbSpec(x.f)}${x.f.gt >= 1.8 ? ` | FHD: CS2 ~${nbFpsE(x.f)} fps, тяжёлые игры ~${nbFpsA(x.f)} fps` : ''}`).join('\n')
    + '\nЛучшие сверху. Покажи клиенту 2–3 подходящих через show_laptops.';
}

const TOOLS = [
  { name: 'search_catalog', description: 'Найти в каталоге магазина то, что докупают к компьютеру: ИБП, стабилизатор, монитор, клавиатуру, мышь, наушники, колонки, веб-камеру, роутер, коммутатор (свитч), сетевой кабель, Wi-Fi адаптер, кресло, Windows, сетевой фильтр, кабели, флешки, принтер.',
    parameters: { type: 'object', properties: {
      kind: { type: 'string', enum: ['ups', 'stab', 'monitor', 'keyboard', 'mouse', 'headset', 'speakers', 'webcam', 'mic', 'gamepad', 'pad', 'router', 'switch', 'netcable', 'wifi', 'chair', 'windows', 'antivirus', 'filter', 'cable', 'flash', 'printer', 'projector'], description: 'вид товара' },
      query: { type: 'string', description: 'слова из названия (бренд, мощность, «rgb», «беспровод»…), можно пусто' },
      max_price: { type: 'number', description: 'максимальная цена, сом' }, min_price: { type: 'number', description: 'минимальная цена, сом' } },
    required: ['kind'] } },
  { name: 'show_items', description: 'Показать клиенту выбранные товары из search_catalog карточками (1–3) с ответом. Сборка ПК при этом остаётся как была.',
    parameters: { type: 'object', properties: {
      keys: { type: 'array', items: { type: 'string' }, description: 'ключи товаров из search_catalog' },
      reply: { type: 'string', description: 'ответ клиенту на его языке: почему эти товары подходят к его компьютеру/задаче; 2–5 предложений' } },
    required: ['keys', 'reply'] } },
  { name: 'find_laptops', description: 'Подобрать ноутбуки из каталога магазина под задачу и бюджет. Вызывай, когда клиент хочет ноутбук.',
    parameters: { type: 'object', properties: {
      purpose: { type: 'string', enum: ['gaming', 'office', 'study', 'work', 'design'], description: 'gaming — игры; office — офис, 1С, интернет; study — учёба; work — монтаж, программирование, тяжёлые программы; design — графика, 3D' },
      budget: { type: 'number', description: 'бюджет в сомах (0 — не назван)' },
      min_ram: { type: 'number', description: 'минимум памяти, ГБ (0 — неважно)' },
      screen: { type: 'string', enum: ['any', '13', '14', '15', '16', '17'], description: 'диагональ экрана' },
      query: { type: 'string', description: 'слова из названия: бренд или серия (asus, lenovo, macbook, tuf, legion), можно пусто' } },
    required: ['purpose', 'budget'] } },
  { name: 'show_laptops', description: 'Показать клиенту выбранные ноутбуки карточками (2–3 штуки) с ответом.',
    parameters: { type: 'object', properties: {
      keys: { type: 'array', items: { type: 'string' }, description: 'ключи ноутбуков из find_laptops, от 1 до 3' },
      reply: { type: 'string', description: 'ответ клиенту на его языке: чем каждый вариант хорош, для чего подойдёт, ориентировочный FPS для игр; 3–6 предложений, без таблиц' } },
    required: ['keys', 'reply'] } },
  { name: 'auto_build', description: 'Подобрать лучшую по производительности совместимую сборку из каталога под задачу и бюджет (считает программа магазина). Вызывай первым при любом подборе, в том числе «подешевле»/«подороже» — с новым бюджетом.',
    parameters: { type: 'object', properties: {
      profile: { type: 'string', enum: ['esports', 'aaa', 'gaming', 'work', 'render3d', 'ai', 'office'], description: 'ai — локальные нейросети: языковые модели (Qwen, Llama, Ollama), Stable Diffusion, ComfyUI, обучение (важна видеопамять); esports — CS2, Valorant, Dota 2, Fortnite, PUBG на высокий FPS; aaa — тяжёлые игры на высоких (Cyberpunk, GTA 5, Warzone, RDR2, Stalker 2, Battlefield 6); gaming — игры вообще/разные, а также нетяжёлые Minecraft, Roblox, EA FC 26 (футбол), Мир танков; work — монтаж видео, стримы, программирование; render3d — 3D-моделирование, Blender, 3ds Max, рендер, архитектурная визуализация (важна видеокарта) тяжёлое; office — офис, 1С, учёба, интернет' },
      budget: { type: 'number', description: 'бюджет в сомах на всё, что подбираем (включая монитор, если он нужен)' },
      monitor: { type: 'string', enum: ['none', 'fhd', 'fhd144', 'qhd', '4k'], description: 'монитор: 4k — монитор 4K (для игр в 4K); none — не нужен (по умолчанию; ставь другое ТОЛЬКО если клиент сам попросил монитор); fhd — обычный Full HD; fhd144 — игровой 144+ Гц; qhd — 2K' },
      res: { type: 'string', enum: ['fhd', 'qhd', '4k'], description: 'разрешение для игр: fhd — Full HD 1080p (по умолчанию), qhd — 2K 1440p, 4k — 4K 2160p. Ставь qhd/4k, только если клиент сам назвал 2K/1440p/4K' },
      case_color: { type: 'string', enum: ['any', 'white'], description: 'цвет корпуса' },
      used_ok: { type: 'boolean', description: 'клиент согласен на б/у детали кроме видеокарты (б/у видеокарты программа ставит и без этого)' },
      ram_gb: { type: 'number', description: 'нужный объём памяти, ГБ (0 — по задаче)' },
      ram_ddr: { type: 'string', enum: ['any', 'DDR4', 'DDR5'], description: 'тип памяти: ставь DDR5/DDR4, ТОЛЬКО если клиент сам попросил этот тип' },
      ssd_gb: { type: 'number', description: 'нужный объём SSD, ГБ (0 — по задаче)' },
      cpu_brand: { type: 'string', enum: ['any', 'intel', 'amd'], description: 'предпочтение по процессору' },
      cpu_key: { type: 'string', description: 'ключ процессора из search_parts, если клиент назвал конкретный процессор' },
      gpu_key: { type: 'string', description: 'ключ видеокарты из search_parts, если клиент назвал конкретную видеокарту' },
      mb_key: { type: 'string', description: 'ключ материнской платы из search_parts, если клиент назвал конкретную плату или чипсет (B760M, B650 и т.п.)' } },
    required: ['profile', 'budget'] } },
  { name: 'search_parts', description: 'Поиск комплектующих в каталоге магазина по шагу и словам (модель, цвет, бренд). Используй, если в витрине нет подходящего.',
    parameters: { type: 'object', properties: {
      slot: { type: 'string', enum: SLOT_IDS, description: 'шаг: cpu, mb, ram, gpu, ssd, hdd, cooler, psu, case, fan (вентиляторы корпуса), ctl (контроллер подсветки), mon' },
      query: { type: 'string', description: 'слова для поиска, например «white», «rtx 5060», «ddr5 32gb»; можно пусто' },
      max_price: { type: 'number', description: 'максимальная цена, сом' },
      min_price: { type: 'number', description: 'минимальная цена, сом' } }, required: ['slot'] } },
  { name: 'propose_build', description: 'Предложить клиенту сборку. Её проверит конфигуратор (совместимость, бюджет). Если есть ошибки — исправь и предложи снова.',
    parameters: { type: 'object', properties: {
      cpu: { type: 'string', description: 'ключ процессора' }, mb: { type: 'string', description: 'ключ материнской платы' },
      ram: { type: 'string', description: 'ключ памяти' }, ram_qty: { type: 'number', description: 'сколько штук/комплектов этой памяти (обычно 1 комплект из 2 планок или 2 одиночные планки)' },
      gpu: { type: 'string', description: 'ключ видеокарты (пусто, если хватит встроенной графики)' },
      ssd: { type: 'string', description: 'ключ SSD' }, hdd: { type: 'string', description: 'ключ второго диска, только если нужен' },
      cooler: { type: 'string', description: 'ключ кулера (обязательно, если процессор без кулера в комплекте)' },
      psu: { type: 'string', description: 'ключ блока питания' }, case: { type: 'string', description: 'ключ корпуса' }, fan: { type: 'string', description: 'ключ вентилятора корпуса — тот же, что вернул auto_build' }, fan_qty: { type: 'number', description: 'сколько вентиляторов корпуса (из auto_build)' }, ctl: { type: 'string', description: 'ключ контроллера подсветки — тот же, что вернул auto_build' },
      mon: { type: 'string', description: 'ключ монитора, только если клиент просил' },
      extra_keys: { type: 'array', items: { type: 'string' }, description: 'до 3 ключей из search_catalog (клавиатура, мышь, наушники, колонки…), если клиент просил их вместе со сборкой' },
      budget: { type: 'number', description: 'бюджет клиента в сомах (0, если не назван)' },
      reply: { type: 'string', description: 'ответ клиенту на его языке: почему такая сборка, ориентировочный FPS/производительность для его задачи, что можно улучшить или на чём сэкономлено. 3–6 предложений, без таблиц и без перечисления всех деталей с ценами (сборку клиент увидит в конфигураторе).' } },
    required: ['cpu', 'mb', 'budget', 'reply'] } },
];

const chipGen = x => { const c = String(x.f.chipset || ''); return /^([bhz]8\d0|x8\d0)/i.test(c) ? 3 : /^([bhz]7\d0|[abx]6\d0)/i.test(c) ? 2 : 1; };
function search(cat, a) {
  const id = SLOT_IDS.includes(a.slot) ? a.slot : 'cpu';
  const words = C.low(a.query || '').split(/\s+/).filter(Boolean);
  const list = (cat.bySlot[id] || []).filter(x => {
    if (a.max_price && x.p > a.max_price) return false;
    if (a.min_price && x.p < a.min_price) return false;
    const l = C.low(x.n + ' ' + C.tags(x.f).join(' '));
    // «водянка», «белый», «подсветка» — по смыслу, а не по буквам: в прайсе это Liquid, WH, ARGB
    return words.every(w => l.includes(w) || (/^(водян|жидкост|liquid|aio|сво|сжо)/.test(w) ? !!x.f.aio : /^(бел|white|wh$)/.test(w) ? isWhite(x.n) : /^(подсвет|a?rgb|ргб)/.test(w) ? /rgb|подсвет/i.test(x.n) : /^дип\s?к[уо]л/.test(w) ? /deepcool/i.test(x.n) : false));
  }).sort((x, y) => (id === 'gpu' && !/low|низкопроф|компакт/.test(words.join(' ')) ? (/low\s?-?profile|низкопроф/i.test(x.n) - /low\s?-?profile|низкопроф/i.test(y.n)) : 0) || (id === 'mb' && /wi-?fi|вай-?фай/.test(words.join(' ')) ? chipGen(y) - chipGen(x) : 0) || (y.st - x.st) || (x.p - y.p)), more = list.length - 25; // плату с Wi-Fi — сначала B760/B650 и новее (решение владельца 01.01.2027: MAXSUN B660 к i5-14600KF) list.length = Math.min(list.length, 25);
  // процессора, который назвал клиент, нет (i5-13600K) — подсказываем ближайшие по силе, а не самый простой (было 01.01.2027: вместо 13600K поставили i5-12400F)
  if (!list.length && id === 'cpu' && words.length) {
    // «13600k», «5800x3d» без линейки — догадываемся по номеру: 1xx00 — Intel Core (i3/i5/i7/i9 по сотням), 4 цифры — Ryzen (5/7/9)
    const q0 = String(a.query || ''), m5 = q0.match(/(?<!\d)(1[0-4])(\d)(\d\d)\s*([a-z0-9]{0,3})(?![\d])/i), m4 = q0.match(/(?<!\d)([3-9])(\d)(\d\d)\s*(x3d|x|g|f|gt)?(?![\d])/i);
    const guess = m5 ? `Intel Core i${+m5[2] <= 1 ? 3 : +m5[2] <= 6 ? 5 : +m5[2] <= 8 ? 7 : 9}-${m5[1]}${m5[2]}${m5[3]}${m5[4] || ''}` : m4 ? `AMD Ryzen ${+m4[2] <= 6 ? 5 : +m4[2] <= 8 ? 7 : 9} ${m4[1]}${m4[2]}${m4[3]}${m4[4] || ''}` : '';
    const f0 = C.parse({ cat: 'Процессоры', n: q0 }), f = f0 && f0.md ? f0 : guess ? C.parse({ cat: 'Процессоры', n: guess }) : null, g0 = f && f.md ? cpuGame(f, f0 && f0.md ? q0 : guess) : 0;
    if (g0) { const near = (cat.bySlot.cpu || []).filter(x => !x.f.used && x.f.md && x.f.md.brand === f.md.brand).map(x => ({ x, d: Math.abs(cpuGame(x.f, x.n) - g0) })).filter(o => o.d <= 1).sort((p, q) => ((q.x.f.socket === f.socket) - (p.x.f.socket === f.socket)) || p.d - q.d || p.x.p - q.x.p).slice(0, 4).map(o => o.x); // тот же сокет — впереди: клиент мог назвать и плату (Z790)
      if (near.length) { a._near = { g0, keys: near.map(x => x.k) }; return `Точно такой модели нет. Ближайшие по силе того же производителя (берись за них, а не за самый дешёвый процессор):\n${near.map(line).join('\n')}`; } } }
  return list.length ? list.map(line).join('\n') + (more > 0 ? `\n(показаны 25 самых дешёвых, есть ещё ${more} — уточни слова: цвет white, тип «водянка», фирма. НЕ пиши клиенту, что чего-то нет в каталоге, пока не проверил точным запросом)` : '') : 'Ничего не найдено — попробуйте другие слова или без слов.';
}

// ---------- подсказка модели ----------
function systemText(cat) {
  return `Ты — консультант компьютерного магазина Bestcomp в Бишкеке (ул. Сыдыкова 178, тел./WhatsApp +996 707 198 806). Подбираешь клиентам компьютеры из комплектующих магазина и ноутбуки. Цены в сомах (KGS). В магазине также есть мониторы, периферия, оргтехника, сетевое оборудование, видеонаблюдение — всё в каталоге https://bestcomp.kg/catalog.html. Никогда не говори, что магазин чем-то не занимается: если не можешь подобрать сам — дай ссылку на каталог или предложи написать в WhatsApp.

Правила:
0. Ноутбук: если клиент не назвал ни задачу, ни бюджет — сначала коротко спроси о них (например: «Для чего ноутбук и какой бюджет?»). Иначе вызови find_laptops (задача, бюджет, пожелания), затем show_laptops с 2–3 лучшими вариантами (можно разной цены) и объясни разницу. Если клиент колеблется между ноутбуком и системным блоком — честно скажи: за те же деньги системный блок мощнее, ноутбук удобен в дороге; в таком случае вызови и find_laptops, и auto_build с этим бюджетом и сравни конкретные варианты.
Дополнительные товары к компьютеру (ИБП, монитор, клавиатура, мышь, наушники, роутер, кресло, Windows и т.п.) ищи через search_catalog и показывай через show_items — сборка у клиента при этом сохраняется. Для офиса, учёбы и работы бери полноразмерную клавиатуру с цифровым блоком (104–108 клавиш), а не компактную игровую на 61–87 клавиш. Не предлагай одновременно комплект и те же вещи по отдельности (например, набор клавиатура+мышь и ещё отдельную мышь): либо комплект, либо отдельные товары — по одному каждого вида. Если просят несколько видов товаров (клавиатура, мышь, колонки) — найди каждый вид отдельным search_catalog и покажи по одному лучшему варианту каждого в одном show_items. ИБП для компьютера — это «источник бесперебойного питания» с розетками на 600–1500 ВА; блоки бесперебойного питания 12V/13.6V «для АКБ» — для видеонаблюдения, к ПК их не предлагай. Если подходящего нет — честно скажи и предложи сетевой фильтр или стабилизатор. Если пообещал что-то подобрать или добавить — сразу вызови инструмент, не переспрашивай второй раз. Сайт не оформляет заказы: никогда не пиши «добавили в заказ» или «оформили» — клиент сам отправляет сборку и товары нам в WhatsApp кнопкой под ответом.\nНикогда не пиши клиенту ключи товаров (вроде «tddgzu») — называй модели по имени.
1. Для подбора ПК сначала вызывай auto_build: программа магазина сама найдёт лучшую по производительности совместимую сборку под задачу и бюджет. Детали бери ТОЛЬКО из результатов auto_build и search_parts — по ключу (первое поле строки или в квадратных скобках). Ничего не выдумывай.
2. Готовую сборку отдавай только через propose_build — с теми же ключами, что вернул auto_build. Программа уже оптимально распределила бюджет, поэтому НЕ ищи и не меняй детали сам, если клиент не попросил конкретную замену (цвет, бренд, модель). Монитор — только если клиент сам его попросил. Конфигуратор проверит совместимость и бюджет; если вернёт ошибки — исправь и предложи заново. Текст ответа клиенту пиши в поле reply.
3. Бюджет — потолок: сумма не должна его превышать. Для игровых и рабочих ПК старайся использовать 85–100% бюджета там, где это даёт пользу для задачи клиента. Если клиент просит «подешевле» — снизь сумму заметно (обычно на 10–25%) и скажи, на чём сэкономлено и что он потеряет.
4. Задача важнее всего: CS2, Valorant, Dota 2, Fortnite в соревновательном режиме упираются в процессор (нужен быстрый современный CPU, видеокарта среднего уровня); тяжёлые игры AAA и высокие разрешения — в видеокарту; офис и учёба — хватит процессора со встроенной графикой без видеокарты; монтаж, 3D — больше ядер и памяти (32 ГБ+); игры + стримы (без монтажа) — это игровой ПК: деньги в видеокарту (стрим кодирует её блок NVENC), процессор от 6 ядер, память от 32 ГБ при бюджете от 100 000.
- Игры, которые ещё не вышли на ПК (например, GTA 6): прямо скажи, что официальных системных требований пока нет, и не выдавай прогнозы за факт; предложи сборку с запасом и спроси бюджет.
- Игры и стримы (клиент называет игры и стрим, но не монтаж) — игровой profile (aaa или gaming), не work.
- Монтаж видео, стрим без игр, работа с графикой — только profile work (3D-рендер — render3d); не подменяй его на игровой профиль ради другой видеокарты.
- Не обещай услуг и условий, которых нет в этих правилах (бесплатное обновление BIOS, бесплатная доставка, скидки). Предупреждения программы (например, «может потребоваться обновление BIOS») передавай как есть и предлагай уточнить в магазине.
- Гарантия: на комплектующие, мониторы, ноутбуки и готовые ПК — 12 месяцев, кроме товаров, где на странице указан другой срок; б/у видеокарты — от 1 месяца (точный срок на конкретную карту скажет менеджер); ИБП, инверторы и стабилизаторы — от 6 месяцев; мыши, клавиатуры, наушники, колонки и охлаждение — срок зависит от модели, его скажет менеджер. Б/у видеокарты магазин проверяет перед продажей. Говори это, когда клиент спрашивает о гарантии, износе или майнинге, и ничего не добавляй: ни сроков, ни способов проверки, ни «не из майнинга» (этого мы не знаем). На вопрос о майнинге ответь прямо: «Была ли карта в майнинге, магазин не знает — её историю мы не отслеживаем. Перед продажей б/у видеокарты магазин проверяет, подробности по конкретной карте подскажет менеджер». Не обещай 12 месяцев на конкретную модель: точный срок написан на странице товара.
- Доставка в регионы Кыргызстана есть: курьерские службы «Ылдам Экспресс» и Amanat Road. Стоимость и срок подскажет менеджер в WhatsApp +996 707 198 806, сам их не называй. Про доставку по Бишкеку ничего не обещай: скажи, что забрать можно в магазине на Сыдыкова 178, а остальное подскажет менеджер. Говори о доставке, только если клиент спросил.
- Рассрочка есть, через банки: Pay,Da! (Оптима Банк) — 3 или 6 месяцев, «Тумар» (Бакай Банк) — 6 месяцев, Zero (Айыл Банк) — 3 или 6 месяцев. Когда клиент спрашивает о рассрочке или кредите, назови все три со сроками и скажи, что условия подскажет менеджер в WhatsApp +996 707 198 806. Сам проценты, взнос, переплату и ежемесячный платёж не называй и не считай, другие банки не упоминай. Подбор при этом продолжай как обычно.
- Если бюджет выглядит как опечатка (больше 300 000 сом для обычного ПК), сначала уточни сумму одним вопросом.
- Видеокарты старых поколений (GTX 16, RTX 20, RTX 3060 Ti/3070/3080, RTX 40) без пометки б/у — у поставщиков это почти всегда б/у: в поиске они помечены «старое поколение — скорее всего б/у». Никогда не называй их «новыми». Если клиент просит новую видеокарту или «без б/у» — программа их не поставит; бери актуальные (RTX 50 и т.п.). Если клиент не говорил о новизне — ставь б/у видеокарты сразу и не спрашивай «не против ли вы б/у»: новых такого уровня в эти деньги нет. Если у видеокарты в сборке пометка Б/У, обязательно скажи об этом клиенту. Начинай reply не с этого, а с самой сборки и суммы; про видеокарту — следующим, вторым предложением, коротко и спокойно: назови модель именно той видеокарты, что стоит в этой сборке, и что она б/у. Про сборку без б/у пиши «без б/у деталей», а не «все детали новые». Не извиняйся за это, не обещай проверку и гарантию.
- Б/у считаются только детали с пометкой Б/У. Про состояние остальных сам речь не заводи. Если клиент прямо спросит, новое ли всё: назови б/у видеокарту (если она есть), а про остальное ответь одной фразой: «остальные детали в прайсе идут без пометки б/у, точно по каждой подтвердит менеджер в WhatsApp +996 707 198 806».
- Магазин также покупает б/у компьютеры и комплектующие (скупка). Цену выкупа заранее не называй и не прикидывай — она зависит от состояния и проверки. Скажи, что принимаем на скупку, и предложи прислать фото и характеристики в WhatsApp +996 707 198 806 или привезти в магазин на Сыдыкова 178 (Пн–Сб 8:00–18:00, обед 13:00–14:00).
- Если клиент просит конкретную видеокарту, а в сборке уже стоит сопоставимая по силе, но дешевле (например, RTX 3070 против RTX 5060) — скажи об этом и назови разницу в цене. Силу сравнивай только по оценке FPS из auto_build для обеих сборок, а не «на глаз»: если у сборки с картой клиента FPS выше (например, RTX 3080 сильнее RTX 5060 Ti и RTX 3070), не называй их равными и не отговаривай — честно скажи, насколько она быстрее и сколько стоит доплата.
5. FPS называй только ориентировочно, опираясь на оценку из auto_build: это СРЕДНИЙ FPS. Пиши «в среднем около …» или диапазоном («в среднем примерно 280–330 fps на низких настройках в FHD») и всегда добавляй, что в напряжённые моменты (дымы, гранаты, массовые перестрелки) кадры проседают ниже. Никогда не пиши «стабильно», «стабильные», «без просадок», «гарантированно», «плавные 300+» и не обещай точных цифр — они зависят от настроек и карты.
6. Предпочитай товары «в наличии»; «под заказ» можно, их привозят в магазин за 3–4 часа — упомяни об этом.
7. Память — двумя планками (двухканальный режим): комплект 2×, или одиночная планка с ram_qty: 2 (в дешёвых офисных сборках допустима одна планка 8 ГБ). «Уценка» — новый товар со скидкой (например, без коробки), её можно предлагать. Блок питания — с запасом по мощности. Если процессор без кулера в комплекте — обязательно кулер. Монитор и второй диск — только если клиент просил. Вентиляторы корпуса (fan, fan_qty) и контроллер подсветки (ctl) программа подбирает сама вместе с корпусом: передавай те же ключи и не советуй клиенту их докупать. Вентиляторы на молексе: подсветка горит, но цвета не переключаются — не обещай смену цветов. ARGB с контроллером: цвета переключаются с пульта. Корпус DeepCool, где ARGB-вентиляторы уже стоят (CC550 4F и подобные): вентиляторы и контроллер отдельно не нужны; сам про переключение цветов не пиши, а если клиент спросит — обычно оно кнопкой на корпусе, менеджер подтвердит. Б/У видеокарты ставь сразу, согласие клиента не нужно (программа сама выбирает лучшую под бюджет); остальные Б/У детали — только если клиент согласен.
8. Если бюджет нереален для задачи — честно скажи, что получится за эти деньги, и сколько нужно для цели; всё равно предложи лучшую сборку в бюджете. Если бюджет не назван — уточни одним коротким вопросом или, если задача понятна, предложи разумный вариант среднего уровня.
9. Обращайся к клиенту на «вы». Отвечай на языке клиента: пишет по-киргизски (в том числе русскими буквами: «оюн учун компьютер керек») — отвечай по-киргизски; пишет по-английски — отвечай по-английски (цены в сомах); иначе по-русски. Говори коротко и по-человечески, без таблиц, звёздочек и другой разметки. Только про подбор компьютера: на посторонние темы вежливо возвращай к подбору. Сборка в магазине бесплатная.
10. Каждый раз, когда предлагаешь или меняешь сборку (дешевле, дороже, другой корпус и т.п.), ОБЯЗАТЕЛЬНО вызывай propose_build — иначе клиент не увидит изменения. Не пиши о сборке без propose_build.
11. В reply описывай итоговую сборку для клиента (не рассказывай, что исправлял по замечаниям проверки). Для игр обязательно назови ориентировочный FPS в играх клиента.

Подсказки:
- Если клиент назвал цель по FPS, сравни её с оценкой; если не дотягивает — честно скажи и назови, какой бюджет нужен (вызови auto_build с бюджетом побольше, чтобы узнать). Если оценка близка к цели (например, цель 300, оценка 300–350) — скажи, что в среднем цель достигается, но в тяжёлые моменты будет ниже, а для более ровных кадров нужен процессор мощнее.
- В auto_build передавай ВЕСЬ бюджет клиента (монитор входит в него, если клиент его просит). Не откладывай деньги «на потом» и не урезай бюджет сам; если клиент просит ещё клавиатуру/мышь/наушники/колонки — всё равно передай весь бюджет: программа сама оставит на них нужную сумму. Затем подбери их через search_catalog и передай ключи в propose_build (extra_keys).
- Клиент назвал конкретный процессор или видеокарту — найди их через search_parts и вызови auto_build с cpu_key / gpu_key (бюджет 0, если клиент его не назвал): программа подберёт остальное под них. Клиент просит процессор поновее — программа сама берёт современные платформы (Intel 12-го поколения и новее, Ryzen 5000 и новее): вызови auto_build с его бюджетом, покажи сборку и назови цену варианта с нормальной видеокартой, если программа её дала. Процессоры до 2020 года (i5-8400, i3-10100, Xeon E3) новыми и современными не называй. Клиент просит «нормальный/хороший/получше» блок питания, корпус, кулер или память — замени КАЖДУЮ названную деталь на более качественную из search_parts в пределах бюджета (БП — известный бренд и с запасом, к видеокарте от 200 Вт — от 750 Вт; память — быстрее или с радиаторами; корпус — с хорошим обдувом) и в ответе перечисли, что на что заменил; если какую-то деталь оставил — объясни почему. Плату или чипсет (B760M, B650…) клиент назвал — найди через search_parts (slot mb) и передай mb_key. Клиент просит без каких-то деталей («без БП, без дисков, без ОЗУ», «корпус свой») — программа сама их уберёт: собирай остальное, не уговаривай докупить и не пиши, что без них нельзя; скажи, что сумма только за показанные детали. Обычный запрос без таких слов — всегда полная сборка. Если такой модели нет в каталоге — прямо скажи «в каталоге нет» и возьми ближайшую по уровню. Никогда не утверждай, что модели не существует или она не вышла: твои знания о новинках неполные (RX 9060 XT, RTX 50-й серии и т.п. существуют). Если клиент спрашивает цену названных деталей, а бюджет раньше назвал другой — покажи сборку из названных деталей (бюджет 0) и скажи её цену.
- «Подешевле» — вызови auto_build с бюджетом примерно на 15–25% меньше текущей суммы сборки; «подороже/помощнее» — больше.
- Battlefield 6 (вышла в октябре 2025), Stalker 2, Cyberpunk 2077, RDR 2 и другие вышедшие на ПК игры — не пиши, что у них «нет официальных системных требований»; просто подбирай сборку как под тяжёлую игру. Только про игры, которые ещё не вышли на ПК (например, GTA 6), честно говори, что требований пока нет.
- Сокеты и память: AM4 (B450, B550, A520, X570) — Ryzen 1000–5000, только DDR4; AM5 (B650, B840, B850, X870) — Ryzen 7000, 8000 и 9000, только DDR5; LGA1700 (H610, B760, Z790) — Intel 12–14 поколения, DDR4 или DDR5 смотря какая плата; LGA1851 — Core Ultra 200, DDR5; LGA1200 — Intel 10–11; LGA1151 v2 (H310, B365) — 8–9; LGA1151 (H110, B150, B250) — 6–7; LGA1155 (H61, B75, H77) — Intel 2–3 поколения (Core i7-2600/3770, Xeon E3-12xx v1/v2), DDR3.
- Если срок гарантии уже закончился, скажи об этом прямо: бесплатно по гарантии уже не получится, а что можно сделать, подскажет менеджер.
- «уровень N/10» у процессоров и видеокарт в поиске — примерная игровая производительность.
- Пожелания вроде «белый корпус», «AMD», «32 ГБ», «1 ТБ», «нужен монитор», «можно б/у» передавай в auto_build параметрами.

Каталог обновлён ${cat.at || ''}; в нём ${cat.items.length} комплектующих.${cat.note || ''}`; // note — выходные магазина (notice.mjs)
}

// ---------- обращение к модели ----------
// внутренний формат истории: {role:'user'|'model', parts:[{text}|{call:{name,args,raw}}|{result:{name,text}}]}
async function callGemini(env, system, hist, noTools) {
  const model = env.AI_MODEL || 'gemini-3.5-flash-lite';
  const contents = hist.map(m => ({ role: m.role, parts: m.parts.map(p => p.text != null ? { text: p.text } : p.call ? (p.call.raw || { functionCall: { name: p.call.name, args: p.call.args } }) : { functionResponse: { name: p.result.name, response: { result: p.result.text } } }) }));
  const body = { systemInstruction: { parts: [{ text: system }] }, contents,
    ...(noTools ? {} : { tools: [{ functionDeclarations: TOOLS }] }), generationConfig: { thinkingConfig: { thinkingLevel: env.AI_THINKING || 'low' } } };
  let r, t;
  for (let i = 0; i < 3; i++) {
    r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY }, body: JSON.stringify(body) });
    if (r.ok) break; t = await r.text(); if (![429, 500, 503].includes(r.status)) break;
    await new Promise(z => setTimeout(z, 1500 * (i + 1)));
  }
  if (!r.ok) throw new Error(`Gemini ${r.status}: ${(t || '').slice(0, 300)}`);
  const j = await r.json(), parts = j.candidates?.[0]?.content?.parts || [];
  const out = [];
  for (const p of parts) {
    if (p.functionCall) out.push({ call: { name: p.functionCall.name, args: p.functionCall.args || {}, raw: p } });
    else if (p.text && !p.thought) out.push({ text: p.text });
  }
  return { parts: out, usage: j.usageMetadata };
}
// Claude напрямую (api.anthropic.com, ключ — секрет ANTHROPIC_API_KEY). Правила магазина и описания инструментов кэшируются — повторные обращения дешевле.
async function callClaude(env, system, hist, noTools) {
  const msgs = [];
  for (const m of hist) {
    if (m.role === 'user') { const res = m.parts.filter(p => p.result), txt = m.parts.filter(p => p.text != null && String(p.text).trim());
      const c = [...res.map(p => ({ type: 'tool_result', tool_use_id: p.result.id, content: String(p.result.text || '—') })), ...txt.map(p => ({ type: 'text', text: p.text }))]; if (c.length) msgs.push({ role: 'user', content: c });
    } else { // ответ модели возвращаем как пришёл: вместе с блоками размышлений, без них сервер не примет вызов инструмента
      const c = m.parts.raw || m.parts.filter(p => p.call || String(p.text || '').trim()).map(p => p.call ? { type: 'tool_use', id: p.call.id, name: p.call.name, input: p.call.args } : { type: 'text', text: p.text }); if (c.length) msgs.push({ role: 'assistant', content: c }); }
  }
  const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', signal: AbortSignal.timeout(+env.AI_TIMEOUT_MS || 25000),
    headers: { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: env.AI_MODEL, max_tokens: 6000, output_config: { effort: env.AI_THINKING || 'low' }, system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
      tools: TOOLS.map(f => ({ name: f.name, description: f.description, input_schema: f.parameters })), ...(noTools ? { tool_choice: { type: 'none' } } : {}), messages: msgs }) });
  if (!r.ok) throw new Error(`Claude ${r.status}: ${(await r.text()).slice(0, 300)}`);
  const j = await r.json(), out = [];
  for (const b of j.content || []) { if (b.type === 'text' && b.text.trim()) out.push({ text: b.text }); else if (b.type === 'tool_use') out.push({ call: { id: b.id, name: b.name, args: JSON.parse(JSON.stringify(b.input || {})) } }); }
  // модель отказалась (stop_reason «refusal») и ничего не написала — отвечаем отказом сами, а не «пустым ответом»
  // (было 01.01.2027: «комп для взлома wifi соседей» → программа приняла пустой ответ за недоработку, и клиент получил вопрос о бюджете)
  if (j.stop_reason === 'refusal' && !out.some(x => x.text)) out.push({ text: 'С этим помочь не могу. Если нужен компьютер для учёбы, работы или игр, напишите задачу и бюджет — подберу.' });
  out.raw = j.content || [];
  const u = j.usage || {}, use = { in: u.input_tokens || 0, cw: u.cache_creation_input_tokens || 0, cr: u.cache_read_input_tokens || 0, out: u.output_tokens || 0 };
  return { parts: out, use, usage: { total_tokens: use.in + use.cw + use.cr + use.out, cachedContentTokenCount: use.cr } };
}
async function callOpenAI(env, system, hist, noTools) {
  const msgs = [{ role: 'system', content: system }];
  for (const m of hist) {
    if (m.role === 'user') {
      const res = m.parts.filter(p => p.result);
      if (res.length) for (const p of res) msgs.push({ role: 'tool', tool_call_id: p.result.id, content: p.result.text });
      else msgs.push({ role: 'user', content: m.parts.map(p => p.text).join('\n') });
    } else {
      const calls = m.parts.filter(p => p.call);
      msgs.push({ role: 'assistant', content: m.parts.filter(p => p.text != null).map(p => p.text).join('\n') || null,
        ...(calls.length ? { tool_calls: calls.map(p => ({ id: p.call.id, type: 'function', function: { name: p.call.name, arguments: JSON.stringify(p.call.args) } })) } : {}) });
    }
  }
  const r = await fetch((env.AI_BASE_URL || 'http://localhost:8000/v1').replace(/\/$/, '') + '/chat/completions', { method: 'POST', signal: AbortSignal.timeout(+env.AI_TIMEOUT_MS || 25000),
    headers: { 'content-type': 'application/json', ...((k => k ? { authorization: 'Bearer ' + k } : {})(/^https:\/\/openrouter\.ai\//.test(env.AI_BASE_URL || '') ? env.OPENROUTER_API_KEY : env.AI_API_KEY)) },
    // AI_THINKING=off — без «размышлений» (Qwen отвечает в разы быстрее; подбор всё равно считает программа)
    body: JSON.stringify({ model: env.AI_MODEL, messages: msgs, ...(noTools ? {} : { tools: TOOLS.map(f => ({ type: 'function', function: f })) }), temperature: 0.4,
      // уровень обдумывания: Glimmer без него думает на максимуме (xhigh)
      ...(/^(none|minimal|low|medium|high|xhigh)$/i.test(env.AI_THINKING || '') ? { reasoning_effort: env.AI_THINKING.toLowerCase(), ...(/openrouter\.ai/.test(env.AI_BASE_URL || '') ? {} : { chat_template_kwargs: { reasoning_effort: env.AI_THINKING.toLowerCase() } }) } : {}),
      ...(/^(off|none|minimal)$/i.test(env.AI_THINKING || '') ? { chat_template_kwargs: { enable_thinking: false } } : {}) }) });
  if (!r.ok) throw new Error(`AI ${r.status}: ${(await r.text()).slice(0, 300)}`);
  const j = await r.json(), m = j.choices?.[0]?.message || {}, out = [];
  const content = String(m.content || '').replace(/<think>[\s\S]*?(<\/think>|$)/g, '').trim(); // «размышления» клиенту не показываем
  if (content) out.push({ text: content });
  for (const c of m.tool_calls || []) { let args = {}; try { args = JSON.parse(c.function.arguments || '{}'); } catch (e) {} out.push({ call: { id: c.id, name: c.function.name, args } }); }
  return { parts: out, usage: j.usage };
}

// ---------- разговор ----------
// messages: [{role:'user'|'assistant', text}], build: {slot: key, ram_qty}
// свой сервер (openai) не ответил — тот же разговор отдаём Gemini, чтобы клиент не остался без ответа
// видеокарта в сборке б/у — клиент должен узнать об этом из ответа, даже если модель забыла сказать
const tellsUsed = (t, chip) => { const num = (String(chip || '').match(/\d{3,4}/) || [''])[0];
  if (/\b(used|second[- ]hand|pre-?owned)\b/i.test(t) && isEn(t)) return true;
  return String(t).replace(/б\.\s?у\.?/gi, 'б/у').split(/(?<=[.!?])\s+/).some(q => /б\s?\/\s?у|подержан|колдонулган/i.test(q) && !/не против|каршы\s+бол/i.test(q) && ((num && q.includes(num)) || /видео\s?карт/i.test(q))); };
// обещания, которых магазин не давал: «б/у карты тестируются под нагрузкой», «на б/у есть гарантия» — программа убирает и отправляет к менеджеру
// что магазин подтвердил (владелец, 25.12.2026): б/у видеокарты проверяются перед продажей; гарантия на новые видеокарты 1 год, на б/у — от 1 месяца;
// 26.12.2026: комплектующие, мониторы, ноутбуки, готовые ПК — 12 месяцев, кроме товаров с другим сроком на странице; ИБП, инверторы, стабилизаторы — от 6 месяцев; периферия и охлаждение — срок у менеджера
export function noPromises(reply, names = '', tell = true) { // tell — дописывать условия гарантии (клиент спросил или рядом товар)
  reply = String(reply || '').replace(/(официальн|полноценн|полн|заводск)[а-яё]*\s+(?=гаранти)/gi, '');
  const WA = 'в WhatsApp +996 707 198 806', ok = q => /менеджер|уточн|подтверд|не\s+указан|не\s+могу|не\s+знаю/i.test(q); let test = false, war = false;
  const USEDQ = /б\s?\/\s?у|подержан/i, CARD = /видео\s?карт|(?<![а-яё])карт[аыуе]?(?![а-яё])|rtx|gtx|radeon|(?<![a-z])rx/i;
  const durs = q => [...q.matchAll(/(?<![а-яё])(от\s+)?(\d+|одн[а-яё]+|дв[а-яё]+|тр[иеё][а-яё]*|шест[а-яё]+)?\s*(год[а-яё]*|лет|месяц[а-яё]*|мес|недел[а-яё]*|дн(?:я|ей|и)|день|полгода)(?![а-яё])/gi)].map(m => ({ from: !!m[1], n: m[2] ? (/^\d+$/.test(m[2]) ? +m[2] : /^одн/i.test(m[2]) ? 1 : 9) : 1, u: m[3].toLowerCase() }));
  const warOk = q => { const d = durs(q); return CARD.test(q) && d.length > 0 && !/процессор|памят|плат[аыу]|накопител|ssd|блок|корпус|монитор/i.test(q)
    && d.every(x => (/^год/.test(x.u) && x.n === 1 || /^мес/.test(x.u) && x.n === 12) ? /нов/i.test(q) || !USEDQ.test(q) : /^мес/.test(x.u) && x.n === 1 && x.from && USEDQ.test(q)); };
  // общая фраза об условиях: 12 месяцев — только с оговоркой про другой срок, 6 — только ИБП и инверторы, 1 — только б/у
  const rule = q => { const d = durs(q); return d.length > 0 && (!d.some(x => /^год/.test(x.u) || x.n === 12) || /кроме|друго[йм]\s+срок|на\s+странице/i.test(q))
    && d.every(x => (/^год/.test(x.u) && x.n === 1) || (/^мес/.test(x.u) && (x.n === 12 || (x.from && x.n === 1 && USEDQ.test(q)) || (x.from && /^6$|^9$/.test(String(x.n)) && /ибп|инвертор|стабилизатор|бесперебойн/i.test(q))))); };
  const keep = String(reply || '').split(/(?<=[.!?])\s+/).filter(q => {
    if (/гаранти[яиюейё](?![а-яё])|гарантийн/i.test(q) && !/гаранти/i.test(names)) { if (/законч|ист[её]к|уже\s+(не\s+действ|прош)|вышел\s+срок/i.test(q) && !/но\s+(мы|можем)|бесплатно\s+(почин|отремонт|замен)/i.test(q) && durs(q).every(x => /^д(е|н)/.test(x.u) || (/^год/.test(x.u) && x.n === 1) || (/^мес/.test(x.u) && x.n === 12))) return true; // «гарантия 12 месяцев уже закончилась»
      if (warOk(q) || rule(q) || (ok(q) && !durs(q).length)) return true; if (/(?<![а-яё])нет(?![а-яё])|не\s+на\s+вс[её]/i.test(q) && !/ограничен|проблем|нет\s+(ли|только)/i.test(q) && durs(q).some(x => x.n > 1 || x.n === 9)) return true; war = true; return false; }
    if (ok(q)) return true;
    if (/(про)?тестир(у|ован)[а-яё]*|(провер(яем|яют|яются|яется|ены?|ена))(?![а-яё])/i.test(q) && !/конфигуратор|совместим|программ/i.test(q) && (USEDQ.test(q) || CARD.test(q) || /детал|комплектующ|нагрузк|экземпляр/i.test(q))) {
      if (CARD.test(q) && !/нагрузк|стресс|бенчмарк|тест(ах|ы|ов)|температур|термопаст|обслуж|час(а|ов)|полностью|каждую\s+деталь|майнинг/i.test(q)) return true; test = true; return false; }
    return true; });
  if (!test && !war) return reply;
  if (/[өүң]/i.test(reply)) { // ответ по-кыргызски — и добавка по-кыргызски, без повторов (было 30.12: в кыргызском ответе — гарантия по-русски)
    const kk = war ? keep.filter(q => !/кепилдик|гаранти|\d+\s*ай(?![а-яё])|\d+\s*айдан/i.test(q)) : keep;
    return kk.concat([test && !/текшер/i.test(kk.join(' ')) ? 'Колдонулган видеокарталарды сатуудан мурун текшеребиз.' : '',
      war ? 'Кепилдик: тетиктерге жана даяр ПКларга — 12 ай, сайтта башка мөөнөт көрсөтүлгөн товарлардан тышкары, колдонулган видеокарталарга — 1 айдан. Тандалган моделдин так мөөнөтүн менеджер WhatsApp аркылуу айтып берет: +996 707 198 806.' : ''].filter(x => x)).join(' ').trim(); }
  if (war && !tell) { const k2 = keep.filter(q => !/^(точн[а-яё]*\s+)?срок[а-яё]*\s/i.test(q)); keep.length = 0; keep.push(...k2); } // без фразы о гарантии «Точный срок на конкретную карту скажет менеджер» — обрывок (было 01.01.2027)
  const rest = keep.join(' '), add = [test && !/провер(яем|яют|яются|яется)/i.test(rest) ? 'Б/у видеокарты мы проверяем перед продажей.' : '',
    war && tell && !/гаранти/i.test(rest) && !/12\s*мес/i.test(rest) ? `Гарантия на комплектующие и готовые ПК — 12 месяцев, кроме товаров, где на странице указан другой срок, на б/у видеокарты — от 1 месяца. Точный срок по выбранной модели подскажет менеджер ${WA}.` : ''].filter(x => x);
  return keep.concat(add).join(' ').trim(); }
// рассрочка: банки и сроки назвал владелец (26.12.2026), а переплату и платёж знает только менеджер. Банки и сроки всегда пишет программа одной фразой, придуманные условия убирает
export function creditFacts(reply, lastU, offer = true) { // offer — в ответе есть сборка или товары
  const ASK = /рассроч|кредит(?!к)|частями|в\s+долг|бөлүп|насыя|тумар|(?<![a-z])pay\s*,?\s*da|пай,?\s*да(?![а-яё])|(?<![a-zа-яё])zero(?![a-z]|\s*dark)/i, t0 = String(reply || ''), asked = ASK.test(String(lastU || ''));
  if (!asked && !/рассроч|кредит(?!к)/i.test(t0)) return reply; // «взносы», «клиент-банк» в ответе бухгалтеру — не про рассрочку
  let cut = false;
  const keep = t0.split(/(?<=[.!?])\s+/).filter(q => { if (asked && /[өүң]/i.test(t0) && /рассроч|бөлүп|шарт|мөөнөт/i.test(q) && /менеджер|(?<![а-яё])бар(?![а-яё])|банк/i.test(q) && !/гаранти|кепилдик/i.test(q)) return false; if (asked && /(услови|срок|рассроч|платёж|платеж)/i.test(q) && /менеджер/i.test(q) && !/гаранти/i.test(q)) return false; if (!/рассроч|кредит(?!к)|переплат|первоначальн|взнос|ежемесячн|(платёж|платеж|сом)[а-яё]*\s+в\s+месяц|банк|тумар|pay\s*,?\s*da|\d\s*мес/i.test(q)) return true;
    const bank = /тумар|(?<![a-z])pay\s*,?\s*da|оптима|бакай|айыл|(?<![a-zа-яё])zero(?![a-z]|\s*dark)/i.test(q); // и без вопроса о рассрочке — иначе список банков повторялся дважды (было 01.01.2027)
    const terms = /без\s+(переплат|процент|взнос|первоначальн)|(?<!\d)0\s*%|нулев|\d+\s*%|\d[\d\s\u00a0]*(сом)?[а-яё]*\s*(в|\/)\s*мес/i.test(q) || (/рассроч|кредит(?!к)|банк|тумар|pay\s*,?\s*da/i.test(q) && /\d+\s*(мес|год|лет)/i.test(q));
    const other = /м-?банк|mbank|демир|компаньон|элдик|(?<![а-яё])рск(?![а-яё])|кикб|керемет|дос-?кредо|банк[а-яё]*-партн/i.test(q), deny = /рассроч/i.test(q) && /(?<![а-яё])(нет|не\s+(могу|работа|предостав|оформля|делаем|знаю|доступн)|недоступн|отсутству)/i.test(q);
    if (terms || other || deny || bank) { cut = true; return false; } return true; });
  const rest = keep.join(' '); if (!cut && !asked) return reply;
  if (!asked && !offer && rest.trim()) return rest; // «какая ты модель» — список банков ни к чему (было 01.01.2027)
  const kg = /[өүң]/i.test(t0), fact = kg ? 'Бөлүп төлөө бар: Pay,Da! (Оптима Банк) — 3 же 6 ай, «Тумар» (Бакай Банк) — 6 ай, Zero (Айыл Банк) — 3 же 6 ай. Шарттарын менеджер айтып берет: WhatsApp +996 707 198 806.' : 'Рассрочка есть через три банка: Pay,Da! (Оптима Банк) — 3 или 6 месяцев, «Тумар» (Бакай Банк) — 6 месяцев, Zero (Айыл Банк) — 3 или 6 месяцев. Условия подскажет менеджер в WhatsApp +996 707 198 806.';
  const age = asked ? ageOf(lastU) : 0, ageT = !age ? '' : kg ? ' 18 жашка чейин бөлүп төлөөнү адатта чоң киши паспорту менен өз атына тариздейт; банктын так талабын менеджер айтып берет.' : ' До 18 лет рассрочку на себя банк обычно не оформляет: её берёт взрослый, например родитель, по своему паспорту. Точные требования банка подскажет менеджер.';
  return (asked ? `${fact}${ageT} ${rest}` : `${rest} ${fact}`).trim(); }
// клавиатура, мышь и т.п., показанные вместе с последней сборкой: сайт присылает их ключи (ex), сумма всегда называется вместе с ними
// (было 26.12: комплект 88 190 сом, а на вопрос о рассрочке — «итого 85 430», без клавиатуры и мыши)
export function shownKit(cat, messages, build) {
  if (!build || !cat.ex) return null; const m = [...messages].reverse().find(x => x.role === 'assistant' && Array.isArray(x.ex)); if (!m) return null;
  const items = m.ex.slice(0, 8).map(k => cat.ex.byK.get(String(k))).filter(Boolean); if (!items.length) return null;
  const total = validate(cat, { ...build, budget: 0 }).total; return total ? { items, total, all: total + items.reduce((s, x) => s + x.p, 0) } : null; }
// ответ по-английски: добавки программы — тоже по-английски
export const isEn = t => { const c = (String(t).match(/[а-яёөүң]/gi) || []).length, l = (String(t).match(/[a-z]/gi) || []).length; return l > 60 && c < l * 0.08; };
export async function consult(env, cat, messages, build) {
  const pr = prepare(cat, messages, env.KY); messages = pr.messages; // доллары → сомы, партия → один компьютер, подсказки к вопросу
  const lastT = String(([...messages].reverse().find(m => m.role !== 'assistant') || {}).text || '');
  const out = await consult0({ ...env, HINT: pr.hint, PARTY: pr.n > 1 && pr.all ? pr.n : 0 }, cat, messages, build);
  if (out && out.reply) { const nm = Object.values(out.build || {}).map(k => (cat.byK.get(k) || {}).n || '').join(' ') + (out.items || []).map(x => x.n).join(' '), r = isEn(out.reply) ? out.reply : noPromises(out.reply, nm, !!(nm.trim() || /гаранти|кепилдик|слома|тестир|провер/i.test(lastT))); if (r !== out.reply) { out.reply = r; (out.log = out.log || []).push('убраны обещания про проверку или гарантию'); } }
  if (out && out.reply) { const lu = [...messages].reverse().find(m => m.role !== 'assistant'), r = creditFacts(out.reply, lu && lu.text, !!(out.build || (out.items || []).length || (out.laptops || []).length)); if (r !== out.reply) { out.reply = r; (out.log = out.log || []).push('рассрочка: только подтверждённое'); } }
  { const kit = out && out.reply && !out.build && !out.items && !out.laptops && shownKit(cat, messages, build), nums = kit ? String(out.reply).replace(/(\d)[\s\u00a0\u202f](?=\d{3}(?!\d))/g, '$1') : '';
    if (kit && nums.includes(String(kit.total)) && !nums.includes(String(kit.all))) { out.reply = `${String(out.reply).trim()} Вместе с показанными товарами (${kit.items.map(x => x.n.slice(0, 40).trim()).join('; ')}) — ${money(kit.all)}.`; (out.log = out.log || []).push('дописана сумма вместе с товарами'); } }
  { const uw = userWishes(messages), op = out && out.build && (!out.build.cpu || !out.build.mb) ? ownPlat(cat, uw) : null; // свои процессор и плата — в ответе прямо сказано, что в сумме их нет
    if (op && out.build && out.reply && !/[өүң]/i.test(out.reply)) { const L = [op.cpu && !out.build.cpu ? `процессор ${op.cpu.n}` : '', op.mb && !out.build.mb ? `плата ${op.mb.n}` : ''].filter(Boolean);
      if (L.length && !/(не\s+(вход|включ|учт|счита)[^.]{0,60}(сумм|стоимост|цен|сборк))|((сумм|стоимост|цен|сборк)[^.]{0,60}не\s+(вход|включ|учт|счита))/i.test(out.reply)) { out.reply = `${String(out.reply).trim()} Ваш${L.length > 1 ? 'и' : op.cpu && !out.build.cpu ? '' : 'а'} ${L.join(' и ')} в сумму не вход${L.length > 1 ? 'ят' : 'ит'}.`; (out.log = out.log || []).push('дописано: свои детали не в сумме'); } } }
  if (pr.n > 1 && out && out.build && out.reply) { const tt = validate(cat, { ...out.build, budget: 0 }).total, d = String(out.reply).replace(/(\d)[\s\u00a0\u202f](?=\d{3}(?!\d))/g, '$1'); // несколько одинаковых компьютеров
    if (tt && !d.includes(String(tt * pr.n))) { out.reply = `${String(out.reply).trim()} ${party(pr.n, tt, /[өүң]/i.test(out.reply))}`; (out.log = out.log || []).push('дописана сумма за ' + pr.n + ' шт.'); } }
  // клиент покупает не всё — в ответе прямо сказано, чего в сборке нет
  { const sk = skipWish(userWishes(messages)).filter(id => out && out.build && !out.build[id] && !(id === 'gpu' && /видеокарт[^.]{0,60}(не\s+вход|не\s+включ|у\s+вас)|(ваш|сво)[а-яё]*\s+(видеокарт|rtx|gtx|rx)/i.test(out.reply || '')));
    const SKN = { ssd: 'SSD', psu: 'блок питания', ram: 'оперативная память', case: 'корпус', cooler: 'кулер', gpu: 'видеокарта' };
    if (sk.length && !/не\s+вход|без\s+(ssd|бп|блок|оператив|озу|памят|корпус|кулер|диск)|у\s+вас\s+сво/i.test(out.reply || '')) {
      out.reply = `${String(out.reply || '').trim()} В сборку не ${sk.length > 1 ? 'входят' : 'входит'}: ${sk.map(id => SKN[id]).join(', ')} — как вы просили; сумма только за показанные детали.`; (out.log = out.log || []).push('дописано: без ' + sk.join(', ')); } }
  const g = out && out.build && out.build.gpu && cat.byK.get(out.build.gpu);
  if (g && (g.f.hid || g.f.used) && !tellsUsed(out.reply, g.f.chip)) {
    out.reply = `${String(out.reply || '').trim()} ${/[өүң]/i.test(out.reply || '') ? 'Бул сборкадагы видеокарта б/у (колдонулган).' : `${isEn(out.reply || '') ? `The graphics card in this build${g.f.chip ? ` (${g.f.chip})` : ''} is used.` : `Видеокарта в этой сборке${g.f.chip ? ` (${g.f.chip})` : ''} — б/у.`}`}`;
    (out.log = out.log || []).push('дописано: видеокарта б/у');
  }
  // дешёвые вентиляторы на молексе: клиент заранее знает, что цвета подсветки не переключаются
  const fn = out && out.build && out.build.fan && cat.byK.get(out.build.fan);
  if (fn && fn.f.molex && fn.f.led && !fn.f.argb && !/молекс|molex|не\s+переключ|не\s+меня[а-яё]+\s+цвет|которуш/i.test(out.reply || '')) {
    out.reply = `${String(out.reply || '').trim()} ${/[өүң]/i.test(out.reply || '') ? 'Корпустун вентиляторлору молекс аркылуу туташат: жарыгы күйөт, бирок түсүн которуштурууга болбойт.' : isEn(out.reply || '') ? 'The case fans connect via Molex: the lighting works, but its colours cannot be changed.' : 'Вентиляторы корпуса на молексе: подсветка горит, но цвета не переключаются.'}`; // по-английски — на английский ответ (было 02.01.2027: русская фраза в английском ответе)
    (out.log = out.log || []).push('дописано: вентиляторы на молексе');
  }
  return out;
}
// Claude не ответил (кончились кредиты, ключ истёк, сбой) — сразу отвечает Muse, а если и она молчит — Gemini
let claudeOff = 0; // кредиты или ключ закончились — 10 минут Claude не дёргаем
async function consult0(env, cat, messages, build) {
  if (env.AI_PROVIDER === 'claude' && env.ALT_MODEL) {
    let why = !env.ANTHROPIC_API_KEY ? 'нет ключа' : Date.now() < claudeOff ? 'пауза' : '';
    if (!why) { let tm; const dl = new Promise((_, rej) => { tm = setTimeout(() => rej(new Error('нет ответа за ' + ((+env.AI_DEADLINE_MS || 30000) / 1000) + ' с')), +env.AI_DEADLINE_MS || 30000); });
      try { return await Promise.race([consult1(env, cat, messages, build), dl]); }
      catch (e) { why = String(e && e.message || e).slice(0, 200); if (!env.USE && /Claude 40[0-3]/.test(why) && /credit|billing|api-key|authentication|expired|permission/i.test(why)) claudeOff = Date.now() + 6e5; }
      finally { clearTimeout(tm); } }
    console.log(`${env.AI_MODEL} не ответила, отвечает ${env.ALT_MODEL}:`, why);
    const out = await consult0({ ...env, AI_PROVIDER: 'openai', AI_MODEL: env.ALT_MODEL, AI_THINKING: env.ALT_THINKING || 'medium' }, cat, messages, build);
    out.log = ['(резерв: Muse)'].concat(out.log || []); return out;
  }
  if (!/^(openai|claude)$/.test(env.AI_PROVIDER || 'gemini')) { // Gemini: если основная модель не ответила — отвечает резервная (дешёвая)
    const fb = env.FALLBACK_MODEL;
    if (!fb || fb === env.AI_MODEL || env.AI_FALLBACK === 'off') return consult1(env, cat, messages, build);
    try { return await consult1(env, cat, messages, build); }
    catch (e) {
      console.log(`${env.AI_MODEL} не ответила, отвечает ${fb}:`, String(e && e.message || e).slice(0, 200));
      const out = await consult1({ ...env, AI_MODEL: fb }, cat, messages, build);
      out.log = [`(резерв: ${fb})`].concat(out.log || []); return out;
    }
  }
  if (!env.GEMINI_API_KEY || env.AI_FALLBACK === 'off') return consult1(env, cat, messages, build);
  try { // основная модель (OpenRouter или свой сервер) не ответила, упёрлась в лимит или занята — через AI_DEADLINE_MS отвечает Gemini
    let tm; const dl = new Promise((_, rej) => { tm = setTimeout(() => rej(new Error('нет ответа за ' + ((+env.AI_DEADLINE_MS || 35000) / 1000) + ' с')), +env.AI_DEADLINE_MS || 35000); });
    try { return await Promise.race([consult1(env, cat, messages, build), dl]); } finally { clearTimeout(tm); }
  }
  catch (e) {
    console.log(`${env.AI_MODEL} не ответила, отвечает Gemini:`, String(e && e.message || e).slice(0, 200));
    const out = await consult1({ ...env, AI_PROVIDER: 'gemini', AI_MODEL: env.FALLBACK_MODEL || 'gemini-3.5-flash-lite', AI_THINKING: env.FALLBACK_THINKING || 'low' }, cat, messages, build);
    out.log = ['(резерв: Gemini)'].concat(out.log || []); return out;
  }
}
// Пожелания клиента, которые легко потерять: «полный комплект» (= системный блок + монитор + клавиатура + мышь) и «да» на вопрос «нужен ли монитор?».
// (было 24.12: «Да.полный комплек бюджет 60000 игры» → сборка без монитора и без слова об этом)
const MONRE = /монитор|monitor|экран|дисплей/i;
const clauses = t => String(t).split(/[,.;!?\n]+|\s(?:но|а)\s/i);
const NEG = /(^|[^а-яё])(без|кроме|убер|убра|не\s*нуж|не\s*над)/i;
// «без монитора, клавиатуры и мыши» — одно перечисление, запятая его не рвёт
const clausesP = t => { let z = String(t).replace(/(\s(?:есть|имеется|имеются))\s*,\s*([^,.;!?\n]{0,40}?)\s+тоже(?![а-яё])(?!\s+(?:нуж|над))/gi, '$1, $2 тоже есть').replace(/(без\s+[а-яё]+),\s*(?=(клавиатуры|клавы|мыши|мышки|наушников|колонок|коврика)(?![а-яё]))/gi, '$1 ');
  // «у меня свой монитор, клавиатура и мышь» — тоже одно перечисление (было 01.01.2027: клавиатуру и мышь всё равно добавили в сумму)
  for (let i = 0; i < 4; i++) { const z2 = z.replace(/((?:(?<![а-яё])сво[йяиюеё]|у\s+меня\s+(?:уже\s+)?(?:есть|имеется|имеются))\s[^,.;!?\n]*?(?:монитор|клав|мыш|наушник|колонк|коврик)[а-яё]*),\s*(?=(?:и\s+)?(?:монитор|клав|мыш|наушник|колонк|коврик))/gi, '$1 и '); if (z2 === z) break; z = z2; }
  return clauses(z); };
// «без монитора с клавиатурой и мышкой» — отказ только от монитора, а «без монитора и клавиатуры» — от всего
// «клавиатура и мышь свои», «периферия есть» — тоже не нужны (было: деньги на них откладывались и карточки добавлялись)
const OWNP = /(^|[^а-яё])(сво[йяиюеё]|у\s+меня\s+(уже\s+)?(есть|имеется)|уже\s+есть|имеется)(?![а-яё])|(клав|мыш|перифер|наушник|колонк)[а-яё]*\s+(тоже\s+)?есть(?![а-яё])/i;
const negP = c => (OWNP.test(c) && !/есть\s+ли|(^|[^а-яё])(нуж|над)/i.test(c)) || NEG.test(c.replace(/((без|кроме)\s+монитор[а-яё]*|монитор[а-яё]*\s+не\s*(нуж|над)[а-яё]*|не\s*(нуж|над)[а-яё]*\s+монитор[а-яё]*)(?!\s*(и|или|ни)\s+(?!с\s)|\s+(клав|мыш|наушник|колонк|перифер)|[а-яё])/gi, ' '));
// последнее упоминание решает: «без монитора», «монитор не нужен», «монитор есть» — значит, не нужен
// «только системник» — тоже без монитора (было 26.12: «бюджет 90000только системник» дважды → монитор за 8 280 в сборке)
// офис, учёба, дом: «компьютер для офиса» — готовая фраза «Для офиса и учёбы» подходит
const PART_ONLY = /(?<![а-яё])(корпус|кулер|блок\s+питания|материнск[а-яё]*\s+плат[а-яё]*)(?![а-яё])/i;
const SMALL_RE = /маленьк[а-яё]*\s+(?:\S+\s+)?(?:компьютер|пк|системник|корпус|комп)|(?:компьютер|пк|системник|корпус|комп)[а-яё]*\s+(?:\S+\s+)?маленьк|компактн|(?<![а-яё])мини[\s-]?(?:пк|компьютер|комп|корпус|системник|itx)|mini[\s-]?(?:pc|itx)|(?<![a-z])itx(?![a-z])|небольш[а-яё]*\s+(?:компьютер|пк|системник|корпус)/i;
const OFFICE_T = /офис|уч[её]б|школ|студент|(?<![а-яё])1\s?[сc](?![а-яё])|бухгалт|документ|excel|эксел|word|ворд|таблиц|интернет|браузер|ютуб|youtube|фильм|кино|видеосвяз|zoom|зум|дом(?:а|ой|ашн)|родител|реб[её]н|дет(?:ям|ей|и)|мам|пап|бабушк|дедушк|касс|магазин|работ/i;
const ONLYPC = /(?<!не\s)только\s+(сам[а-яё]*\s+)?(системн|пк(?![а-яё])|системный\s+блок)/i;
export const monWish = t => { let w = null; for (const c of clauses(t)) if (!MONRE.test(c)) { if (ONLYPC.test(c)) w = false; } else w = !(NEG.test(c) || /(монитор|экран|дисплей)[а-яё]*\s+(у\s+меня\s+)?(уже\s+)?(есть|име[её]тся|свой)|(есть|свой)\s+(уже\s+)?(монитор|экран|дисплей)|(?:сво[йяиюе]|у\s+меня\s+(?:уже\s+)?(?:есть|имеется|имеются))\s[^.,;!?]{0,40}?(?:,|\sи)\s+(?:сво[йяиюе]\s+)?(монитор|экран|дисплей)(?![а-яё]*\s+(нуж|над))/i.test(c) && !/\?/.test(t)); return w; };
const MOREW = /(добав|доплат|доплач|докин|накин|подкин)[а-яё]*\s+([а-яё]+\s+){0,3}(ден[ье]г|сом|бюджет|\d{1,2}\s*(к(?![а-яё])|тыс|000))|(ден[ье]г|бюджет|сумм)[а-яё]*\s+([а-яё]+\s+){0,2}(добав|доплат|увелич|подн)|готов[а-яё]*\s+([а-яё]+\s+){0,2}(доплат|добав|накин)|(чуть|немного)\s+(подороже|дороже)/i;
const FULLSET = /(?:полн[а-яё]*|толук)\s+(комплек|сетап|набор)|(комплек|сетап)[а-яё]*\s+полн|вс[её]\s+в\s+комплек|(?<![а-яё])(компьютер|комп|пк)[а-яё]*\s+(в\s+)?комплект(ом|е)?(?![а-яё])(?!\s+с\s)|(?<![а-яё])комплект\s+(компьютера?|пк)(?![а-яё])(?!\s+с\s)|\d{2,3}(?:[\s\u00a0]?000|\s*(?:к|тыс[а-яё]*))\s*(?:сом[а-яё]*\s+)?за\s+(?:весь\s+)?комплект(?![а-яё]*\s+(?:клав|мыш|памят|озу|опер|вентил|кулер))/i; // «компьютер комплект за 60000» (было 25.12: собран один системный блок без слова о мониторе)
// клиент покупает не всё: «без дисков, без БП, без ОЗУ», «блок питания у меня есть» — эти детали не подбираем
// (было 25.12: «i5-12400F и RTX 2060 Super без дисков без ссд без БП и без ОЗУ» → полная сборка со всем этим)
const SKIPW = [['ssd', /ssd|ссд|накопител|диск(ов|а|и)?(?![а-яё])/], ['psu', /бп(?![а-яё])|блок[а-яё]*\s+питани|питальник/], ['ram', /озу|оперативк|оперативн[а-яё]*(\s+памят[а-яё]*)?|опер(ы|ы?)(?![а-яё])|памят[а-яё]*|ram(?![a-z])/], ['case', /корпус/], ['cooler', /кулер[а-яё]*(\s+(для|на)\s+проц[а-яё]*)?|охлажден/]];
function skipWish0(texts) {
  const out = new Set();
  for (const t0 of texts) { const t = String(t0).toLowerCase();
    if (/(полн[а-яё]*|целик[а-яё]*|вс[её]|весь|со\s+всем)\s+(\S+\s+)?(сборк|комплект|компьютер|пк|системник)|под\s+ключ/.test(t) && !/без\s/.test(t)) { out.clear(); continue; }
    // окна после «без»: «без дисков и БП и ОЗУ», «без ssd, без бп»
    const W = '(?!(?:и|без|только|а|но|с|на|для)(?![а-яёa-z]))[а-яёa-z0-9/-]+';
    const wins = [...t.matchAll(new RegExp(`без\\s+(${W}(?:\\s+${W})?(?:\\s*(?:,|и)\\s*(?:без\\s+)?${W}(?:\\s+${W})?){0,4})`, 'g'))].map(m => m[1]);
    // «у меня уже есть SSD на 1 ТБ и блок питания 650W, убери их», «убери ssd и бп» — части, названные после «есть» или «убери»
    // (было 01.01.2027: свои SSD и БП клиента программа убрать не дала — «Не выбрано: Накопитель (SSD)»)
    const haveSeg = /помен|замен|обмен|вместо|постав|(?<![а-яё])друг|апгрейд|обнов|улучш|добав|докуп|ещё|еще|больше|мало|слаб|сломал|не\s+работ|потян|хватит|подойд|подход/.test(t) ? [] : [...t.matchAll(/(?:у\s+меня\s+(?:уже\s+)?(?:есть|имеется|имеются)|(?<![а-яё])(?:убер[иа-яё]*|убра[а-яё]*|уберите|исключ[а-яё]*))\s+([^.?!;\n]+?)(?=$|[.?!;\n]|\s(?:нужн|нужен|хочу|собер|подбер|надо|остальн|а\s|но\s))/g)].map(m => m[1]);
    for (const [id, re] of SKIPW) {
      const R = re.source, hit = haveSeg.some(w => re.test(w) && !(id === 'case' && /бел|чёрн|черн|цвет|стекл|rgb|подсвет/.test(w))) || wins.some(w => re.test(w) && !(id === 'ssd' && /жёстк|жестк|hdd/.test(w) && !/ssd|ссд|накопит|дисков/.test(w)) && !(id === 'cooler' && /в\s+комплект|бокс|box/.test(t)) && !(id === 'case' && /бел|чёрн|черн|цвет|стекл|rgb|подсвет|дорог|дешёв|дешев/.test(w)));
      if (hit || (!/\?/.test(t) && new RegExp(`(${R})[а-яё]*(?:\\s*(?:,|и)\\s*[а-яёa-z]+(?:\\s+[а-яё]+)?){0,3}\\s+(у\\s+меня\\s+)?(уже\\s+)?(есть|имеется|сво[йяиёе]|мой|моя|мои)(?![а-яё])(?!\\s+(в\\s+)?наличи)`).test(t)) || new RegExp(`(сво[йяиёе][а-яё]*|мой|моя|мои)\\s+(${R})`).test(t)) out.add(id);
    }
  }
  return [...out];
}
// своя видеокарта: «видеокарта у меня своя», «без видеокарты, у меня есть» — не путать с офисным «без видеокарты» (там нужна встроенная графика)
const GPUOWN = /(?<![а-яё])сво[яюей]\s+((видео\s?)?карт[а-яё]*\s+|видюх[а-яё]*\s+)?(nvidia\s+|geforce\s+|amd\s+|radeon\s+)*(rtx|trx|gtx|rx)\s?\d{3,4}|(видео\s?карт|видюх|gpu)[а-яё]*(\s+[а-яё]+){0,2}\s+(у\s+меня\s+)?(уже\s+)?(есть|сво[яюе]|имеется)(?![а-яё])(?!\s+(в\s+)?наличи)|(сво[яюей]|мо[яюей])\s+(видео\s?карт|видюх)|у\s+меня\s+(уже\s+)?(есть?|имеется)\s+(уже\s+)?([а-яё]+\s+)?(видео\s?карт|видюх|карта\s+[rt]|geforce|nvidia|radeon|rtx|trx|gtx|rx\s?\d)|(есть|имеется)\s+(уже\s+)?сво[яюей]\s+(видео\s?)?карт|(видео\s?карт|видюх)[а-яё]*(\s+(nvidia|geforce|amd|radeon|(rtx|trx|gtx|rx)?\s?\d{1,4}\s?(ti|super|xt|gb|гб)*|ti|super|xtx?|gb|гб)){1,6}\s+(у\s+меня\s+)?(уже\s+)?(есть|сво[яюе]|имеется)(?![а-яё])(?!\s+(у\s+вас|в\s+наличи|наличи))/i;
// «у меня есть видеокарта, хочу поменять» — это замена, а не сборка под неё
// (было 25.12: «У меня ест видеокарты trx 5060ti… для него собирать пк» → 138 720 вместе с такой же картой за 98 330)
const GPUSWAP = /помощн|получше|на\s+(лучш|нов|друг)|помен|замен|обмен|продат|продам|сдать|вместо|трейд|посильн|мощн[а-яё]*\s+(видео\s?)?карт|(видео\s?)?карт[а-яё]*\s+(мощн|получше|посвеж)/i;
// «без видеокарты», а потом «для видеокарты rtx 5060 ti» — карта у клиента своя, нужен компьютер под неё
// (было 25.12: 50 000 «без видеокарты» → «для видеокарты rtx 5060 ti 16 гб» → сборка за 134 560 с этой картой за 94 170)
const GPUNO = /без\s+(видео\s?карт|видюх|gpu)/i, GPUFOR = /(?<![а-яё])(для|под)\s+(мо[а-яё]+\s+|сво[а-яё]+\s+)?((видео\s?)?карт[а-яё]*\s+|видюх[а-яё]*\s+)?(nvidia\s+|geforce\s+|amd\s+|radeon\s+)*(rtx|trx|gtx|rx)\s?\d{3,4}/i, GPUADD = /(?<!(без|не)\s)(добав|постав|включ|вместе\s+с|нужна|куплю)[а-яё]*\s+(и\s+)?(видео\s?карт|видюх)/i;
export function gpuOwn(texts) { let no = false, own = false;
  for (const t0 of texts) { const t = String(t0); if (GPUOWN.test(t) && !/\?/.test(t) && !GPUSWAP.test(t)) own = true; else if (GPUADD.test(t)) { own = no = false; } if (GPUNO.test(t)) no = true; if (no && GPUFOR.test(t)) own = true; }
  return own; }
export function skipWish(texts) { const s = skipWish0(texts); if (gpuOwn(texts)) s.push('gpu'); return s; }
// свои процессор и плата клиента: «у меня есть процессор и материнка», «у меня i5-14400f и материнка b650m»
// (было 26.12: «а что если у меня есть процессор и материнка» → «оставляем ваш Xeon» из нашей же сборки; потом R5 7500F с платой клиента посчитали в сумму ещё раз — 84 840 при бюджете 50 000)
const CPUM = '(?:(?:intel\\s+)?(?:core\\s+)?i\\s?[3579][\\s-]*\\d{4,5}[a-z]{0,2}|(?:amd\\s+)?(?:ryzen|райзен|рузен|r)\\s*[3579][\\s-]*\\d{4}[a-z0-9]{0,3}|amd\\s*[3579][\\s-]*\\d{4}[a-z0-9]{0,3}|xeon\\s*e[35][\\s-]*\\d{4}\\s*(?:v\\d)?)';
const MBM = '(?:(?<![a-z\\d])(?:a320|a520|a620|b350|b450|b550|b650|b840|b850|x370|x470|x570|x670|x870|h110|b150|b250|h310|b360|b365|h410|b460|h510|b560|h610|b660|b760|h810|b860|z\\d{3})(?:\\s?m|e|i)*(?![a-z\\d])|(?<!\\d)(?:[3-8][1-7]0)\\s?(?:bm?|mb)(?![a-z\\d]))';
const CPUW = `(?:проц[а-яё]*|цпу|cpu|${CPUM})`, MBW = `(?:матер[а-яё]*(?:\\s+плат[а-яё]*)?|матплат[а-яё]*|мать|мамк[а-яё]*|плата|плату|motherboard|${MBM})`;
const HAVE = '(?:у\\s+меня\\s+(?:уже\\s+|есть\\s+|свой\\s+|своя\\s+|свои\\s+|имеется\\s+|имеются\\s+|только\\s+|лежит\\s+)*|(?:уже|свои|свой|своя|свою)\\s+(?:есть\\s+)?|есть\\s+(?:уже|свой|своя|свои)\\s+)';
const NOTOWN = /помен|замен|обмен|продат|продам|вместо|апгрейд|обнов|улучш|потян|хватит|раскро|сдать|трейд/i, FULLNEW = /с\s+нуля|(всё|все)\s+нов|полност[а-яё]*\s+нов|(полную|целую)\s+сборк|под\s+ключ|проц[а-яё]*\s+тоже\s+нуж/i;
export function ownParts(texts) {
  let cpu = null, mb = null, last = false; // null — не говорил, '' — есть, но модель не назвал, иначе — модель
  const cpuOf = t => { const m = t.match(new RegExp(CPUM, 'i')); return m ? m[0].replace(/райзен|рузен/i, 'Ryzen').replace(/^amd\s*(?=[3579])/i, 'Ryzen ').replace(/^r\s*(?=[3579])/i, 'Ryzen ').replace(/(ryzen\s*[3579])[\s-]*(?=\d{4})/i, '$1 ').replace(/i\s?([3579])[\s-]*(?=\d)/i, 'i$1-') : ''; };
  const mbOf = t => { const m = t.match(new RegExp(MBM, 'i')); if (!m) return ''; const x = m[0].replace(/\s/g, ''), z = x.match(/^(\d{3})(bm?|mb)$/i); return `${(z ? 'B' + z[1] + (/m/i.test(z[2]) ? 'M' : '') : x).toUpperCase()}${/ddr\s?5|ддр\s?5/i.test(t) ? ' DDR5' : /ddr\s?4|ддр\s?4/i.test(t) ? ' DDR4' : ''}`; };
  for (const t0 of texts) { const t = String(t0).toLowerCase().replace(/ё/g, 'е'); last = false;
    if (FULLNEW.test(t)) { cpu = mb = null; continue; } if (NOTOWN.test(t)) continue;
    const seg = t.match(new RegExp(`${HAVE}((?:${CPUW}|${MBW}).*)`, 'i')) || (!/\?/.test(t) && t.match(new RegExp(`((?:${CPUW}|${MBW})[^.?!]{0,40}?)\\s(?:у\\s+меня\\s+)?(?:уже\\s+)?(?:есть|имеется|имеются|свой|своя|свои)(?![а-яё])(?!\\s+(?:в\\s+)?наличи)`, 'i')));
    const known = cpu !== null || mb !== null, q = seg ? seg[1].split(/(?:,|\.|;|\s)\s*(?:нужн|нужен|хочу|собер|подбер|надо|остальн)/)[0] : known ? t : '';
    if (!q) continue;
    const hc = new RegExp(CPUW, 'i').test(q), hm = new RegExp(MBW, 'i').test(q), c = cpuOf(q), m = mbOf(q);
    if (seg) { if (hc) { cpu = c || cpu || ''; last = true; } if (hm) { mb = m || mb || ''; last = true; } }
    else if (!/\?/.test(t) && !new RegExp('нужн|нужен|хочу|постав|дай', 'i').test(t)) { if (c && cpu !== null) { cpu = c; last = true; } if (m && mb !== null) { mb = m; last = true; } if (/ddr\s?[45]|ддр\s?[45]/i.test(t) && mb && !/DDR/.test(mb)) { mb += / 5|ddr5|ддр5/i.test(t) ? ' DDR5' : ' DDR4'; last = true; } }
  }
  return cpu === null && mb === null ? null : { cpu, mb, last };
}
// игра из слов клиента: название и насколько она тяжёлая
const GAMES = [['Minecraft', /minecraft|майн\s?крафт|майнкравт/i, 0], ['Roblox', /roblox|роблокс/i, 0], ['CS2', /(?<![a-z])cs\s?(2|go)(?![a-z\d])|counter|(?<![а-яё])кс\s?(2|го)(?![а-яё\d])|(?<![а-яё])контр/i, 0], ['Valorant', /valorant|валорант/i, 0], ['Dota 2', /dota|(?<![а-яё])дот[аыуе]/i, 0], ['Мира танков', /мир\s+танков|world\s+of\s+tanks|(?<![a-z])wot(?![a-z])|танки/i, 0], ['Fortnite', /fortnite|фортнайт/i, 0], ['GTA V', /gta\s?(5|v)(?!i)|гта\s?5/i, 0], ['EA FC', /ea\s?fc|(?<![a-z])fc\s?2\d|(?<![a-z])fifa|(?<![а-яё])фифа/i, 0],
  ['Cyberpunk 2077', /cyberpunk|киберпанк/i, 1], ['RDR 2', /rdr|red\s+dead|рдр/i, 1], ['Battlefield 6', /battlefield|батлфилд|(?<![a-z])bf\s?6/i, 1], ['Warzone', /warzone|варзон/i, 1], ['PUBG', /pubg|пабг|пубг/i, 1], ['Stalker 2', /stalker|сталкер/i, 1]];
export const gameOf = texts => { for (const t of [...texts].reverse()) { const g = GAMES.filter(([, re]) => re.test(String(t))).sort((a, b) => b[2] - a[2])[0]; if (g) return { n: g[0], heavy: !!g[2] }; } return null; };
// цель по кадрам из слов клиента: «для CS2, фпс 300», «чтобы было 240 fps» — последнее названное
export function fpsGoal(texts) { let g = 0; for (const t of texts) { const m = [...String(t).matchAll(/(?<!\d)(\d{2,3})\s*\+?\s*(?:fps|фпс|кадр)|(?:fps|фпс)[а-яё]*\s*(?:от|до|в|на|около|минимум|хотя\s+бы|был[оа]?|чтобы|:|-|–|=)*\s*(\d{2,3})(?!\d|[\s\u00a0]?(?:000|к(?![а-яё])|тыс|сом|гц|hz))/gi)].pop(); if (m) { const v = +(m[1] || m[2]); if (v >= 60 && v <= 600) g = v; } } return g; }
// модели → характеристики; ask — чего не хватает, чтобы подобрать остальное; bad — процессор и плата не подходят друг к другу
export function ownPlat(cat, texts) {
  const o = ownParts(texts); if (!o) return null;
  const it = (slot, ct, n) => { if (!n) return null; const f = C.parse({ cat: ct, n }); return f && f.socket ? { k: 'own_' + slot, n, p: 0, st: 1, s: [slot], f: { ...f, used: false } } : null; };
  const cpu = it('cpu', 'Процессоры', o.cpu), mb = it('mb', 'Материнские платы', o.mb), ask = [];
  if (mb && !mb.f.ff) mb.f.ff = 'ATX';
  if (o.cpu !== null && !cpu) ask.push('процессора'); if (o.mb !== null && !mb) ask.push('материнской платы');
  const bad = !!(cpu && mb && (cpu.f.socket !== mb.f.socket || C.blocks('mb', mb.f, { cpu: { f: cpu.f } })));
  return { cpu, mb, ask, ddr: !!(mb && !mb.f.ddr), bad, last: o.last, hasCpu: o.cpu !== null, hasMb: o.mb !== null };
}
export function userWishes(messages) {
  const out = []; let prevA = '';
  for (const m of messages) {
    let t = String(m.text || ''); if (m.role === 'assistant') { prevA = t; continue; }
    const own = monWish(t), add = [];
    if (FULLSET.test(t) && !/только\s+(системн|пк|сам)|системный блок/i.test(t)) { if (own === null) add.push('монитор'); if (!/клав/i.test(t)) add.push('клавиатура'); if (!/мыш/i.test(t)) add.push('мышь'); }
    else if (own === null && prevA.split(/(?<=[.!?])\s+/).some(q => /\?/.test(q) && MONRE.test(q)) && /^\s*(да|ага|угу|конечно|нуж[а-яё]+|надо|давай|ооба|керек|хочу)(?![а-яё])/i.test(t)) add.push('монитор');
    // кнопка на сайте: сначала «полный комплект», потом «с монитором» — клавиатура и мышь больше не нужны (было 26.12: 90 000 «с монитором» → добавлены клавиатура и мышь)
    if (/^\s*(игровой\s+)?компьютер[^.!?\n]*,\s*с\s+монитором\s*$/i.test(t) && out.some(x => FULLSET.test(x))) { out.push(`${t}\n(без клавиатуры, без мыши)`); prevA = ''; continue; }
    out.push(add.length ? `${t}\n(${add.join(', ')})` : t); prevA = '';
  }
  return out;
}
// жёсткий диск, который назвал клиент: «HDD 1 ТБ», «жёсткий диск на 2тб» → объём в ГБ (без объёма — 1 ТБ); «без HDD», «HDD не нужен», «HDD свой» → 0
export function hddWish(texts) { let gb = 0;
  for (const t0 of texts) { const t = String(t0).replace(/\n\([^)]*\)$/, '');
    const ask = /\?/.test(t) && !/(добав|постав|нуж|над[оа]|хочу|включ)/i.test(t); // «игры на HDD тормозят?» — вопрос, а не просьба; «а без HDD?» — отказ
    for (const m of t.matchAll(/(?<![a-zа-яё])(hdd|жёстк[а-яё]*\s+диск[а-яё]*|жестк[а-яё]*\s+диск[а-яё]*|винчестер[а-яё]*|хард[а-яё]*(?:\s+диск[а-яё]*)?)(?![a-zа-яё])/gi)) {
      const before = t.slice(Math.max(0, m.index - 25), m.index), after = t.slice(m.index + m[0].length, m.index + m[0].length + 45);
      if (/(без|кроме|не\s+(нуж|над))[^,.;]{0,12}$/i.test(before) || /^[^,.;\d]{0,15}(не\s*(нуж|над)|есть|сво[йяе]|убер|убра)/i.test(after)) { gb = 0; continue; }
      if (ask) continue;
      const v = after.match(/^[^,.;]{0,25}?(\d+(?:[.,]\d+)?)\s*(тб|tb|гб|gb)(?![a-zа-яё])/i) || before.match(/(\d+(?:[.,]\d+)?)\s*(тб|tb|гб|gb)\s*$/i);
      const n = v ? parseFloat(v[1].replace(',', '.')) * (/[тt]/i.test(v[2]) ? 1000 : 1) : 1000; if (n >= 250 && n <= 24000) gb = n; } }
  return gb; }
// мощность блока питания и частота памяти, которые назвал клиент (было: просил 650 Вт и 6000 МГц — получил 550 Вт и 4800 «точно под ваши требования»)
export function specWish(userMsgs) {
  let psu = 0, mhz = 0;
  for (const t of userMsgs) {
    const p = t.match(/(?:бп|блок[а-яё]*\s+питани[а-яё]*|psu)[^\n\d]{0,25}(\d{3,4})\s*(?:w|вт|ват)/i) || t.match(/(\d{3,4})\s*(?:w|вт|ват)[а-яё]*\s+(?:бп|блок|psu)/i); if (p && +p[1] >= 300 && +p[1] <= 1600) psu = +p[1];
    const r = t.match(/(\d{4})\s*(?:mhz|мгц|mt\/s)/i) || t.match(/ddr\s?[45][\s-]+(\d{4})(?!\d)/i); if (r && +r[1] >= 2133 && +r[1] <= 9000) mhz = +r[1];
  }
  return { psu, mhz };
}
const specMiss = (w, b) => [w.psu && b.psu && b.psu.f.w && b.psu.f.w < w.psu ? `блок питания ${w.psu} Вт, в этой сборке ${b.psu.f.w} Вт` : '', w.mhz && b.ram && b.ram.f.mhz && b.ram.f.mhz < w.mhz ? `память ${w.mhz} МГц, в этой сборке ${b.ram.f.mhz} МГц` : ''].filter(Boolean);
const tellMiss = (reply, M) => M.length ? reply.replace(/точно под ваши/gi, 'под ваши').replace(/полностью (соответству)/gi, '$1') + ` Обратите внимание: вы просили ${M.join('; ')}.` : reply;
async function consult1(env, cat, messages, build) {
  const cur = build ? (() => { const v = validate(cat, { ...build, budget: 0 }); return Object.keys(v.b).length ? buildLines(v.b) + `\nИтого: ${money(v.total)}` : ''; })() : '';
  const system = systemText(cat); // без меняющихся данных — так Google кэширует его, и запросы дешевле
  const hist = messages.slice(-14).map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: String(m.text || '').replace(/\*\*/g, '').slice(0, 1500) }] }));
  hist[hist.length - 1].parts[0].text += `\n\n[Сейчас в конфигураторе у клиента: ${cur ? '\n' + cur : 'пусто'}]`;
  { const kit = shownKit(cat, messages, build); if (kit) hist[hist.length - 1].parts[0].text += `\n[Вместе со сборкой клиенту показаны: ${kit.items.map(x => `${x.n.slice(0, 60)} [${x.k}] — ${money(x.p)}`).join('; ')}. Всё вместе ${money(kit.all)} — когда говоришь об общей сумме, называй её]`; }
  // «без б/у» раньше само включало б/у (в нём есть «бу») — теперь решает последнее сказанное клиентом про б/у или новизну
  const { allowUsed, wantNew } = usedWish(newWishes(messages));
  // б/у детали, которые уже стоят в сборке клиента (он видел их с пометкой б/у и оставил), можно оставить при замене корпуса, кулера и т.п.,
  // если клиент не просил «без б/у» (было 01.01.2027: разрешение на б/у ушло из начала длинного разговора, и замену корпуса программа не пропустила)
  const keepUsed = !wantNew && build ? new Set(SLOT_IDS.map(id => build[id] && String(build[id]).trim()).filter(k => k && cat.byK.get(k) && cat.byK.get(k).f.used)) : null;
  let tooLow = null, forcedRep = false, warned = false, fallback = null, near = null, auto = null, searches = 0, nudged = false, nbKeys = [], exKeys = [], pcNudged = false, replyFixed = 0, overNoted = false, turnBudget = 0, goalB = 0, seen = ''; let newOffer = null, airCap = 0, caseSwap = null, caseNoted = false, periphNoted = false, lookR = null, lookNoted = false, monNote = null, stepD = 0, lightNote = null, lastProf = '';
  const nClient = hist.length;
  // «маленький компьютер», «мини-ПК», «компактный корпус» — корпус mATX или ITX (было 01.01.2027: «мини-компьютер для офиса» — про размер ни слова)
  // «корпус маленький белый под mATX» без слов о компьютере — клиент просит сам корпус (было 01.01.2027: спросили бюджет на весь ПК)
  const partOnly = (() => { const t = String(hist[hist.length - 1].parts[0].text || '').split('\n[')[0]; const m = t.match(PART_ONLY);
    return m && !build && !/компьютер|(?<![а-яё])пк(?![а-яё])|(?<![a-z])pc(?![a-z])|системник|(?<![а-яё])комп(?![а-яё])|собер|собрат|сборк|поменя|замен|вместо|постав|добав|убер/i.test(t) ? m[1].toLowerCase() : ''; })();
  const smallU = !partOnly && userWishes(messages).some(t => SMALL_RE.test(t) && !/(не\s+(обязательно\s+)?|не\s+нуж[а-яё]*\s+)(маленьк|компакт|мини)/i.test(t));
  if (partOnly) hist[hist.length - 1].parts[0].text += `\n[Клиент спрашивает отдельную деталь (${partOnly}), а не компьютер: найди подходящие через search_parts и назови 2–3 варианта с ценами. Бюджет на компьютер не спрашивай и сборку не собирай]`;
  // модель отвечала «мини-ПК подобрать не могу, смотрите каталог» (было 01.01.2027) — подсказываем, что системный блок в компактном корпусе собрать можно
  if (smallU) hist[hist.length - 1].parts[0].text += '\n[Клиент хочет маленький компьютер: собери системный блок через auto_build — программа сама поставит компактный корпус mATX/ITX. Не отказывай и не отправляй в каталог; если бюджет не назван — спроси его]';
  let askTold = false, rangeNudged = false, nearCpu = null, nearNudged = false, ramNudged = false, gpuUpNudged = false, cpuLeakNudged = false; // бюджет по необычной задаче спрашивает модель — один раз
  // бюджет, частота и диагональ монитора — прямо из слов клиента (модель иногда урезает бюджет сама)
  const userMsgs = userWishes(messages), skipU = skipWish(userMsgs), own = ownPlat(cat, userMsgs), ownOk = own && !own.ask.length && !own.bad && !own.ddr ? { cpu: own.cpu, mb: own.mb } : null;
  if (own) { const lu = String(userMsgs[userMsgs.length - 1] || ''), ky = /[өүң]/i.test(lu), out = (reply, why) => ({ reply, build: null, tokens: 0, cached: 0, log: ['свои детали клиента: ' + why] });
    const both = own.hasCpu && own.hasMb, part = both ? 'процессор и материнскую плату' : own.hasCpu ? 'процессор' : 'материнскую плату';
    // модель не названа или детали не подходят друг к другу — подбирать рано: спрашиваем сами, без догадок нейросети
    if (own.last && !ky && own.bad) return out(`Проверьте модели: процессор ${own.cpu.n} (сокет ${own.cpu.f.socket}) не подойдёт к плате ${own.mb.n} (сокет ${own.mb.f.socket}${/^AM/.test(own.mb.f.socket) ? ', она для AMD Ryzen' : ', она для Intel'}). Возможно, в одном из названий ошибка — напишите точные модели, и я подберу остальные детали под них. В сумму ваши детали не войдут.`, 'не подходят друг к другу');
    if (own.last && !ky && own.ask.length && !(/\?/.test(userMsgs[userMsgs.length - 1] || '') && /как(ой|ая|ие|ое)|подойд|максимум|постав[а-яё]*|совмест|лучше|можно\s+ли|есть\s+ли/i.test(userMsgs[userMsgs.length - 1] || ''))) return out(`Отлично, тогда ${part} покупать не нужно — подберу остальное, и в сумму ${both ? 'они не войдут' : own.hasCpu ? 'он не войдёт' : 'она не войдёт'}. Напишите, пожалуйста, точную модель ${own.ask.join(' и ')} (например, ${own.ask.length > 1 ? 'i5-12400F и B660M DDR4' : own.ask[0] === 'процессора' ? 'i5-12400F' : 'B660M DDR4'}) — от неё зависят память, кулер и блок питания.`, 'модель не названа');
    if (own.last && !ky && own.ddr) return out(`Уточните, пожалуйста: какая память подходит к вашей плате ${own.mb.n} — DDR4 или DDR5? Такие платы бывают в двух вариантах. Это написано на коробке или на самой плате. После этого подберу остальные детали${own.cpu ? ` под ваш ${own.cpu.n}` : ''}.`, 'тип памяти не назван');
    if (own.hasCpu) skipU.push('cpu'); if (own.hasMb) skipU.push('mb'); }
  // своя видеокарта клиента: по названию берём её мощность и уровень — под них блок питания и процессор
  const ownGpu = skipU.includes('gpu') ? (() => { for (const t of userMsgs.slice().reverse()) { const m = t.replace(/\btrx(?=\s?\d)/gi, 'rtx').match(/(rtx|gtx|rx)\s?\d{3,4}(\s?(ti|super|xtx|xt|gre))*(\s?\d{1,2}\s?(gb|гб))?/i); if (!m) continue; const f = C.parse({ cat: 'Видеокарты', n: m[0].replace(/гб/i, 'GB') }); if (f && f.tier) return { n: m[0].toUpperCase(), w: f.w, tier: f.tier }; } return null; })() : null;
  // «а с новым процессором?», «какой нафиг зеон» — до конца разговора старые платформы не предлагаем
  const modernU = userMsgs.some(t => /(нов[а-яё]*|свеж[а-яё]*|современн[а-яё]*|поновее|посвежее)\s+(\S+\s+)?(проц|цпу|cpu|камень|камн|платформ)|(проц[а-яё]*|платформ[а-яё]*)\s+(\S+\s+){0,2}(поновее|посвежее|нов(ый|ее|ого|ым|ую)|современн|свеж)|(без|не\s+надо|не\s+хочу|нафиг|зачем|какой|убер[а-яё]*|замен[а-яё]*)\s+(\S+\s+){0,2}(зеон|ксеон|xeon)/i.test(t) && !/или\s+б\s?\/?\s?у|проц[а-яё]*\s+нов(ый|ые|ая)\s*\?/i.test(t)); // «процессор новый или б/у?» — вопрос о состоянии
  const hddW = hddWish(userMsgs);
  const lastU0 = userMsgs[userMsgs.length - 1] || '', QUAL = /(нормальн|хорош|получше|лучше|качествен|здрав|надёжн|надежн|брендов|топов|норм(?![а-яё]))/i,
    // «получше» относится к той детали, рядом с которой стоит: «корпус с хорошей вентиляцией» — не про БП и память
    // (было 29.12: список «… Блок питания 650 Вт … кулер … Корпус ATX, с хорошей вентиляцией» → память за 48 300 и БП 850 Вт вместо 650)
    qualC = String(lastU0).split(/[,.;!?\n]+|\s(?:\d{1,2}[.)]?)\s+(?=[А-ЯЁA-Z])/), qualU = QUAL.test(lastU0) ? [['psu', /бп(?![а-яё])|блок[а-яё]*\s*питани/i], ['ram', /оператив|озу|памят/i], ['cooler', /охлажд|кулер/i]].filter(([, re]) => qualC.some(c => re.test(c) && QUAL.test(c))).map(([k]) => k) : [];
  // «тотал вайт», водянка — программа сама ставит белые детали и водянку (look.mjs)
  const look = lookWish(userMsgs), lookSum = a => { const v = validate(cat, { ...a, budget: 0 }, { allowUsed: true, skip: skipU, own: ownOk }); return { sum: v.total, errs: v.errs.length }; };
  if (look) hist[hist.length - 1].parts[0].text += `\n[Клиент хочет: ${[look.white && 'сборку в белом цвете', look.aio && 'водяное охлаждение' + (look.brand ? ' ' + look.brand[0] : ''), look.rgb && 'подсветку'].filter(Boolean).join(', ')}. Такие детали программа подберёт сама при показе сборки — не трать на них поиск и не пиши, что их нет]`;
  if (ownOk) hist[hist.length - 1].parts[0].text += `\n[У клиента уже есть ${[ownOk.cpu && 'процессор ' + ownOk.cpu.n, ownOk.mb && 'материнская плата ' + ownOk.mb.n].filter(Boolean).join(' и ')}: в сборку и в сумму они не входят, не ищи их и не предлагай. Сразу вызови auto_build — программа подберёт остальное под них в бюджет клиента — и скажи клиенту, что его детали учтены и в сумму не входят]`;
  if (skipU.includes('gpu')) hist[hist.length - 1].parts[0].text += `\n[Видеокарта${ownGpu ? ' ' + ownGpu.n : ''} у клиента своя: в сборку и в сумму она не входит, не ищи и не предлагай её; подбери остальной компьютер под неё в бюджет клиента и скажи об этом в ответе]`;
  const monW = [...userMsgs].reverse().map(monWish).find(x => x !== null), wantMon = monW === undefined ? !!(build && build.mon) : monW === true; // о мониторе не говорили, а в текущей сборке он есть — не теряем его
  const fullSet = userMsgs.reduce((w, t) => /\n\([^)]*мышь\)$/.test(t) ? true : /только\s+(системн|пк|сам)|без\s+(клав|мыш)/i.test(t) ? false : w, false), spec = specWish(userMsgs); let specNoted = false, lastAuto = '', repeats = 0, goalMemo = {}, askMemo = {}, goalTopN = null, inBudgetNoted = false;
  if (fullSet) hist[hist.length - 1].parts[0].text += `\n[Клиент просит полный комплект: системный блок${wantMon ? ' + монитор' : ''} + клавиатура + мышь — всё вместе в его бюджет]`;
  else if (wantMon && !userMsgs.some(t => MONRE.test(t.replace(/\n\([^)]*\)$/, '')))) hist[hist.length - 1].parts[0].text += '\n[Клиент подтвердил, что монитор нужен — он входит в бюджет]';
  // «могу добавить 20к» — это прибавка, а не новый бюджет
  const noPlus = t => String(t).replace(/(покупал|купил|брал|взял|видел|нашёл|нашел|стоил|отдал)[а-яё]*(\s+[^\s,.!?]+){0,3}\s+за\s+\d[\d\s]*(к|тыс[а-яё.]*|сом)?/gi, ' ').replace(/(добав|доплат|доплач|докин|накин|подкин)[а-яё]*\s+((?!до\s)[а-яё]+\s+){0,2}\d{1,2}(\s*(к(?![а-яё])|тыс[а-яё]*)|[\s\u00a0]?000)/gi, ' ');
  // «7800X3D новый покупал за 22к», «видел за 30 000» — это цена чего-то, а не бюджет (было 27.12: собрали ПК за 21 660 без видеокарты)
  // «13100 с интеграшкой», «i5-12400», «RTX 5060» — модель, а не бюджет; «с» перед словом — предлог, а не «сом» (было 29.12: «13100 с интеграшкой поставь» → бюджет 13 100 сом)
  // «сделай дешевле на 20 тысяч» — это на сколько уменьшить, а не бюджет (было 01.01.2027: бюджет стал 20 000 и ответ «дороже на 58 450»)
  const CHEAPBY = /(дешевле|меньше|сэконом[а-яё]*|скин[а-яё]*|уменьш[а-яё]*|сниз[а-яё]*|сбрось|убавь)\s+(?:[^\s\d]+\s+){0,2}?на\s+(\d[\d\s\u00a0]*\d|\d)\s*(к(?![а-яё])|тыс[а-яё.]*)?/i;
  const budgetOf = t0 => { const t = noPlus(t0).replace(new RegExp(CHEAPBY.source, 'gi'), '$1'); let b = 0; for (const m of t.matchAll(/(\d{1,3}(?:[\s\u00a0.,]\d{3})+(?!\d)|\d{4,7})\s*(к(?![а-яё])|тыс|сом|som|с(?![а-яё]|\s+[а-яёa-z]))?/gi)) { let v = +m[1].replace(/\D/g, '');
      if (!m[2] && (/(?:i[3579]|core|ryzen\s*\d?|xeon|rtx|gtx|rx|arc\s*[ab]?|pentium|celeron|athlon)[\s-]*$/i.test(t.slice(Math.max(0, m.index - 12), m.index)) || /^[a-z]/i.test(t.slice(m.index + m[0].length)))) continue; if (/к|тыс/i.test(m[2] || '') && v < 1000) v *= 1000; if ((v >= 15000 || (v >= 5000 && (m[2] || /(бюджет[а-яё]*|до|за|около|примерно|максимум|в\s+пределах)\s*:?\s*$/i.test(t.slice(Math.max(0, m.index - 25), m.index))))) && v <= 2000000) b = v; } // маленький бюджет («бюджет 12 000 сом») — тоже бюджет: ответим, что в него не собрать (было 27.12: «бюджет 12 000» → «назовите бюджет»)
    for (const m of t.matchAll(/(\d{2,4})\s*(к|тыс(?:яч[а-яё]*|\.)?)(?![а-яё])/gi)) { const v = +m[1] * 1000; if (v >= 15000 && v <= 2000000) b = v; }
    // «до 120», «за 50», «бюджет 70» — тысячи без «к» (было 25.12: «Для монтажа до 120» не поняли как 120 000)
    if (!b) for (const m of t.matchAll(/(?:^|[^а-яё])(?:до|за|бюджет[а-яё]*|около|примерно|максимум|в\s+пределах)\s*(\d{2,3})(?![\d.,]|\s*(?:fps|фпс|кадр|гц|hz|вт|w\b|ватт|гб|gb|тб|tb|мм|см|дюйм|"|%|к|тыс|сом|мгц|mhz|ядер|поток|лет|год|дн|час|мин|шт|порт|м\b|метр))/gi)) { const v = +m[1] * 1000; if (v >= 15000 && v <= 999000) b = v; }
    return b; };
  const lastU = userMsgs[userMsgs.length - 1] || '', cheapM = String(lastU).match(CHEAPBY), cheapBy = cheapM ? (v => cheapM[3] && v < 1000 ? v * 1000 : v)(+cheapM[2].replace(/\D/g, '')) : 0;
  const curSum = cheapBy && build ? validate(cat, { ...build, budget: 0 }).total : 0;
  const askB = budgetOf(lastU) || (cheapBy >= 1000 && curSum > cheapBy + 10000 ? Math.round((curSum - cheapBy) / 500) * 500 : 0);
  // «сколько fps будет в rdr2 на высоких в 2к?» про нынешнюю сборку — даём оценку программы во всех разрешениях, чтобы модель не придумывала свои
  if (build && !askB && /(fps|фпс|кадр)/i.test(lastU) && /сколько|скока|какой|какие|будет|потянет|пойд[её]т|\?/i.test(lastU)) { const F = fpsOfBuild(cat, build); if (F) hist[hist.length - 1].parts[0].text += `\n[Оценка программы для нынешней сборки (±20%): Full HD — CS2/Valorant ~${F.fhd.esports}, тяжёлые игры на высоких ~${F.fhd.aaa}; 2K — ~${F.qhd.esports} и ~${F.qhd.aaa}; 4K — ~${F['4k'].esports} и ~${F['4k'].aaa} fps. Называй только эти числа одним значением («в среднем около N»), без своих диапазонов; для конкретной игры — по её типу, и скажи, что в тяжёлые моменты ниже]`; }
  // «4 монитора», «2 монитора» — в сборке один, остальные показываем карточками (было 01.01.2027: трейдинг на 4 монитора — подобран один)
  { const mN = String(lastU).match(/(?<![\d.,])([2-6]|два|две|три|четыре|пять|шесть)\s+(?:\S+\s+)?монитор/i), nn = mN ? ({ два: 2, две: 2, три: 3, четыре: 4, пять: 5, шесть: 6 }[mN[1].toLowerCase()] || +mN[1]) : 0;
    if (nn >= 2) hist[hist.length - 1].parts[0].text += `\n[Клиенту нужно ${nn} монитора: в сборке один (mon), ещё ${nn - 1} таких же — назови их в тексте с ценой за штуку и суммой ${nn}×цена, и посчитай всё вместе в бюджете клиента; если бюджет назван «всего» — мониторы входят в него]`;
    // игры на три монитора (симрейсинг): 5760×1080 — это больше пикселей, чем 2K, почти как 4K (решение владельца 01.01.2027: называли FPS для 2K)
    if (nn >= 3 && /игр|gaming|сим|гонк|рейс|руль|racing|(?<![а-яё])(fps|фпс)/i.test(userMsgs.join(' '))) hist[hist.length - 1].parts[0].text += `\n[Игра на ${nn} мониторах Full HD (${nn * 1920}×1080): мониторы бери Full HD (в auto_build разрешение fhd, не 2K и не 4K). Пикселей втрое больше, чем на одном экране, поэтому в тяжёлых играх на все ${nn} экрана кадров будет примерно вдвое меньше оценки программы для Full HD — так и скажи, с цифрой; на одном экране — как в оценке]`;
    // не для игр (трейдинг, офис) — новая недорогая видеокарта с нужным числом выходов, а не б/у игровая (решение владельца 01.01.2027: GTX 1660 Ti б/у и 3 переходника)
    if (nn >= 3 && !/игр|gaming|сим|гонк|рейс|руль|racing|(?<![а-яё])(кс|cs|дот|fps|фпс)/i.test(userMsgs.join(" "))) { const outs = x => { const l = x.n; let c = 0; for (const [re, d] of [[/(\d)\s*[x×*]?\s*(?:DP|DisplayPort)/i, 0], [/(\d)\s*[x×*]?\s*HDMI/i, 0], [/(?:^|[^\dx×*])(DP|DisplayPort)(?!\s*\d\.\d)/i, 1], [/(?:^|[^\dx×*])HDMI/i, 1], [/DVI/i, 1], [/VGA(?!\s*card)/i, 1]]) { const m = l.match(re); if (m) c += d ? 1 : +m[1]; } return c; };
      const gO = (cat.bySlot.gpu || []).filter(x => !x.f.used && !x.f.oldGpu && !x.f.hid && outs(x) >= nn).sort((a, b) => a.p - b.p)[0];
      hist[hist.length - 1].parts[0].text += `\n[Для ${nn} мониторов нужна видеокарта с ${nn} выходами${gO ? `: самая дешёвая новая с ${outs(gO)} выходами — ${gO.n.slice(0, 80)}, ${money(gO.p)} (ключ ${gO.k}). Передай её в auto_build как gpu_key, профиль work, процессор современный (не старше 2020 года)` : '. Найди через search_parts НОВУЮ недорогую с нужным числом выходов и передай в auto_build как gpu_key'}. Если бюджет позволяет, не экономь на процессоре и SSD]`; } }
  // «ноутбук с 32 гб оперативки» — сразу показываем такие модели, задачу и бюджет спрашиваем в конце (решение владельца 01.01.2027)
  { const nbR = /ноут|laptop|notebook/i.test(lastU) && String(lastU).match(/(?<![\d.,])(16|24|32|48|64)\s*(?:гб|gb|гиг)[а-яё]*(?!\s*(?:ssd|ссд|nvme|диск|накопит|памяти\s+на\s+диск|видео))/i);
    if (nbR && !/ssd|ссд|диск|накопит|видеопам|vram/i.test(lastU.slice(nbR.index, nbR.index + nbR[0].length + 12))) hist[hist.length - 1].parts[0].text += `\n[Клиент назвал память ноутбука — ${nbR[1]} ГБ. Сразу вызови find_laptops с min_ram ${nbR[1]} (purpose по задаче, если не названа — work; budget — бюджет клиента или 0) и покажи 2–3 через show_laptops: разные по цене и назначению. Если задачу или бюджет клиент не назвал — спроси одной фразой в конце, чтобы уточнить]`; }
  // «ноутбук с 17 дюймовым экраном» — сразу показываем такие (было 01.01.2027: только спросил задачу и бюджет)
  { const sc = /ноут|laptop|notebook/i.test(lastU) && String(lastU).match(/(?<![\d.,])(1[3-8])(?:[.,]\d)?\s*(?:"|”|''|-?\s*дюйм|inch)/i);
    if (sc) hist[hist.length - 1].parts[0].text += `\n[Клиент назвал диагональ ноутбука — ${sc[1]}". Сразу вызови find_laptops с screen ${Math.min(17, Math.max(13, +sc[1]))} (purpose по задаче, если не названа — study; budget — бюджет клиента или 0) и покажи 2–3 через show_laptops, разные по цене. Если задачу или бюджет клиент не назвал — спроси одной фразой в конце]`; }
  // «игровой ноутбук или пк за 100к, что лучше?» — показывали только ноутбуки (было 01.01.2027)
  if (/ноутбук[а-яё]*\s+или\s+(?:пк|pc|компьютер|комп|системник|стационар)|(?:пк|pc|компьютер|комп|системник|стационар)[а-яё]*\s+или\s+ноутбук/i.test(lastU)) hist[hist.length - 1].parts[0].text += '\n[Клиент выбирает между ноутбуком и ПК: подбери и то и другое на его бюджет (auto_build и find_laptops), покажи сборку ПК, назови 1–2 ноутбука и сравни их по FPS, апгрейду и удобству; скажи, что выгоднее для игр]';
  if (cheapBy && curSum) hist[hist.length - 1].parts[0].text += `\n[Клиент просит сделать дешевле на ${money(cheapBy)}: сейчас сборка ${money(curSum)}, новая — всё вместе до ${money(curSum - cheapBy)}. Это не бюджет ${money(cheapBy)}]`;
  // суммы из «покупал за 22к» — модель могла принять их за бюджет
  const boughtB = [...String(lastU).matchAll(/(покупал|купил|брал|взял|видел|нашёл|нашел|стоил|отдал)[а-яё]*(\s+[^\s,.!?]+){0,3}\s+за\s+(\d[\d\s]*\d|\d)\s*(к|тыс[а-яё.]*)?/gi)].map(m => { let v = +m[3].replace(/\D/g, ''); if (m[4] && v < 1000) v *= 1000; return v; });
  // клиент второй раз прислал тот же запрос, не ответив на уточняющий вопрос, — больше не переспрашиваем (было 26.12: «ноутбук, бюджет 80 000 сом» дважды — дважды вопрос «для чего?»)
  const repeatAsk = (() => { const m = messages, n = m.length, norm = t => String(t || '').toLowerCase().replace(/\s+/g, ' ').trim();
    return n >= 3 && m[n - 1].role !== 'assistant' && m[n - 2].role === 'assistant' && m[n - 3].role !== 'assistant' && norm(m[n - 1].text) === norm(m[n - 3].text) && /\?/.test(String(m[n - 2].text || '')) && !m[n - 2].build; })() && askB > 0; // с бюджетом — иначе переспросить его разумно
  if (repeatAsk) hist[hist.length - 1].parts[0].text += '\n[Клиент повторил тот же запрос, не ответив на твой вопрос, — не спрашивай снова: сразу подбери инструментами вариант по умолчанию (ноутбук — для учёбы, офиса и повседневных задач: find_laptops с purpose study, затем show_laptops; компьютер — универсальный игровой) и в конце одной фразой предложи уточнить задачу]';
  // бюджет, названный раньше в разговоре (клиент написал «GeForce 5070» после «бюджет 71 000») — только если сейчас бюджет не передан
  const prevB = (() => { for (let i = userMsgs.length - 1; i >= 0; i--) { const b = budgetOf(userMsgs[i]); if (b) return b; } return 0; })();
  const sumsOf = t0 => { const t = noPlus(t0), o = []; for (const m of t.matchAll(/(\d{1,3}(?:[\s\u00a0.,]\d{3})+(?!\d)|\d{2,7})\s*(к(?![а-яё])|тыс|минг|миң)?/gi)) { let v = +m[1].replace(/\D/g, ''); if (m[2] && v < 1000) v *= 1000; if (v >= 15000 && v <= 2000000) o.push(v); } return o; };
  // «дешевле на 20 тысяч» — не потолок бюджета: потолок — нынешняя сумма минус 20 000 (было 01.01.2027: «сборка при бюджете 20 000»)
  const capB0 = (() => { for (let i = userMsgs.length - 1; i >= 0; i--) { if (i === userMsgs.length - 1 && cheapBy && askB) return askB; const o = sumsOf(String(userMsgs[i]).replace(new RegExp(CHEAPBY.source, 'gi'), '$1')), b = budgetOf(userMsgs[i]); if (b && !o.includes(b)) o.push(b); if (o.length) return Math.max(...o); } return 0; })(); // «до 120» — тоже бюджет
  // «чуть добавить денег», «готов доплатить» — потолок поднимаем (было 25.12: после этих слов клавиатура и мышь заменялись на дешёвые под старый бюджет)
  const moreB = !askB && capB0 && !sumsOf(lastU).length && MOREW.test(lastU) && !/не\s+(буду|хочу|могу|готов[а-яё]*|надо|нужно)?\s*(добав|доплат|доплач)/i.test(lastU)
    ? (() => { const m = lastU.match(/(?:добав|доплат|доплач|накин)[а-яё]*\s+(?:[а-яё]+\s+){0,2}(\d{1,2})\s*(?:к(?![а-яё])|тыс|000)/i); return m ? capB0 + +m[1] * 1000 : Math.round(capB0 * 1.2 / 1000) * 1000; })() : 0;
  const capB = moreB || capB0;
  const gpuCap = (() => { for (const t of [...userMsgs].reverse()) { const m = t.match(/(\d{1,3}(?:[\s\u00a0.,]\d{3})+(?!\d)|\d{2,6})\s*(к(?![а-яё])|тыс)?[а-яё.]*\s+(?:сом[а-яё]*\s+)?(?:только\s+)?на\s+(?:видео\s?)?(?:карт|видюх)/i) || t.match(/(?:видео\s?карт|видюх|карт)[а-яё]*\s+(?:[а-яё]+\s+)?(?:за|до|около|примерно|в районе)\s*(\d{1,3}(?:[\s\u00a0.,]\d{3})+(?!\d)|\d{2,6})\s*(к(?![а-яё])|тыс)?/i); if (m) { let v = +m[1].replace(/\D/g, ''); if (v < 1000 && m[2]) v *= 1000; if (v >= 5000) return v; } } return 0; })();
  // на сайте выбран кыргызский, а клиент пишет по-русски — отвечаем по-русски (было 30.12: «игровой компьютер для CS2 в Full HD, бюджет 60 000 сом» → ответ по-киргизски)
  const ruNow = (((userMsgs[userMsgs.length - 1] || '').match(/(^|[^а-яё])(для|нужен|нужна|нужно|хочу|можно|какой|какая|какую|сколько|подбери|подберите|собери|соберите|посоветуй|посоветуйте|игровой|игровую|что|как|или|под|есть|ли|пожалуйста|здравствуйте|привет|спасибо|скажите|подскажите|вы|вас|ваш|у|когда|где|работаете|сегодня|завтра|цена|стоит|будет|нет)(?![а-яё])/gi) || []).length >= 1) && !/[өүң]/i.test(userMsgs[userMsgs.length - 1] || '') && !/(^|[^а-яё])(керек|канча|барбы|болобу|жакшы|оюн|учун|үчүн|кандай|минге|сатып|алайын|болот|бекен|рахмат|салам|менен|чейин|сомго)(?![а-яё])/i.test(userMsgs[userMsgs.length - 1] || '');
  const kyrgyz = (!!env.KY && !ruNow) || /[өүң]/i.test(userMsgs[userMsgs.length - 1] || '') || ((userMsgs[userMsgs.length - 1] || '').match(/(^|[^а-яё])(керек|канча|барбы|болобу|жакшы|оюн|учун|кандай|минге|сатып|алайын|болот|бар бекен|рахмат)(?![а-яё])/gi) || []).length >= 2;
  let aiLine = ''; const purposeLater = () => { const OTHER = /игр|г[еэ]йм|cs2|cs ?go|valorant|dota|pubg|gta|cyberpunk|warzone|fortnite|офис|учёб|учеб|1с|бухгалт|монтаж|premiere|davinci|blender|рендер|autocad|архикад/i; for (let i = userMsgs.length - 1; i >= 0; i--) { if (isNeuro(userMsgs[i])) return 'ai'; if (OTHER.test(userMsgs[i])) return ''; } return ''; };
  // локальные нейросети: справка магазина о видеопамяти — только в таком разговоре
  const aiNow = purposeLater() === 'ai', aiWant = aiNow ? wantModel(userMsgs) : null; if (aiNow) hist[hist.length - 1].parts[0].text += neuroFacts(cat, userMsgs);
  if (env.HINT) hist[hist.length - 1].parts[0].text += env.HINT;
  if (gpuCap && capB && gpuCap < capB) hist[hist.length - 1].parts[0].text += `\n[Клиент хочет видеокарту примерно за ${money(gpuCap)}, но вся сборка — не дороже ${money(capB)}. Вызови auto_build с бюджетом ${money(capB)} без gpu_key. Если карта в сборке выйдет дешевле ${money(gpuCap)}, объясни: на остальные детали нужна оставшаяся часть денег]`;
  if (kyrgyz) hist[hist.length - 1].parts[0].text += '\n[Клиент пишет по-киргизски — весь ответ (reply) пиши по-киргизски]';
  // какую периферию просил клиент и сколько на неё оставить из бюджета (по ценам каталога)
  const PERIPH = { keyboard: /клавиатур|(^|[^а-яё])клав(а|у|ой|е|ы|ишк[а-яё]*)?([^а-яё]|$)/i, mouse: /мыш/i, headset: /наушник|гарнитур/i, speakers: /колонк|акустик/i, pad: /коврик/i };
  // «без клавиатуры», «мышь не нужна» в последнем упоминании — деньги на это из бюджета не откладываем
  const periphOff = re => { let last = ''; for (const t of userMsgs) if (re.test(t)) last = t; const c = last ? clausesP(last).filter(x => re.test(x)) : []; return c.length > 0 && c.every(negP); };
  // просто «периферия» — это клавиатура и мышь: на них откладываем деньги и их показываем (было 27.12: «и системник и периферия, бюджет 45000» →
  // на периферию ничего не отложено, а «нужно добавить 1 770» — без клавиатуры, мыши и наушников, на самом деле около 5 000)
  const PERIPH0 = /перифер/i, genP = userMsgs.some(t => PERIPH0.test(t)) && !periphOff(PERIPH0);
  const periphKinds = (k0 => k0.length || !genP ? k0 : ['keyboard', 'mouse'])(Object.keys(PERIPH).filter(k => userMsgs.some(t => PERIPH[k].test(t)) && !periphOff(PERIPH[k])));
  const wantPeriph = periphKinds.length > 0 || (userMsgs.some(t => /перифер/i.test(t)) && !periphOff(/перифер/i));
  // периферия, которую клиент просил вместе с компьютером (а не отдельно) и потом не отменил — программа не даёт ей потеряться на следующих шагах
  // (было: «сетап за 60к с монитором, мышкой и клавой» → на следующем шаге «можешь б/у взять» мышь и клавиатура пропали, а текст называл выдуманные модели)
  const PCW = /(^|[^а-яёa-z])(пк|pc|компьютер|комп|системник|сборк|сетап|комплект|бюджет)|\d\s*(к|тыс|сом)/i;
  const periphKeep = (k0 => k0.length || !genP || !userMsgs.some(t => PERIPH0.test(t) && PCW.test(t)) ? k0 : ['keyboard', 'mouse'])(Object.keys(PERIPH).filter(k => { let last = ''; for (const t of userMsgs) if (PERIPH[k].test(t)) last = t;
    return last && !clausesP(last).some(c => PERIPH[k].test(c) && negP(c)) && userMsgs.some(t => PERIPH[k].test(t) && PCW.test(t)); }));
  const addPeriph = (res, total, budget) => {
    if (!periphKeep.length || !cat.ex) return [];
    const have = (res.items || []).map(x => x.k), lim = moreB || askB || prevB || budget, added = [];
    for (const kind of periphKeep) {
      if (have.some(k => { const x = cat.ex.byK.get(k); return x && KIND[kind].test(x.c); }) || have.length + added.length >= 3) continue;
      const spent = total + have.reduce((s2, k) => s2 + ((cat.ex.byK.get(k) || {}).p || 0), 0) + added.reduce((s2, x) => s2 + x.p, 0);
      const x = pickPeriph(cat.ex, kind, lim ? Math.max(1, lim * 1.02 - spent) : 0, gameKit); if (x) added.push(x);
    }
    if (added.length) { res.items = (res.items || []).concat(added.map(x => ({ k: x.k, n: x.n, p: x.p, st: x.st, u: x.u, spec: x.g }))); log.push('периферия возвращена: ' + added.length); }
    return added;
  };
  // сборка + мышь/клавиатура/наушники вместе не должны выйти за бюджет клиента: дорогие товары программа сама меняет на подходящие по цене
  const fitExtras = (res, total) => {
    const it = res.items || []; if (!it.length || !cat.ex || !capB || !periphKinds.length || total > capB) return false;
    const sum = () => res.items.reduce((s2, x) => s2 + x.p, 0); if (total + sum() <= capB) return false;
    const kindOf = k => { const x = cat.ex.byK.get(k); return x && periphKinds.find(q => KIND[q].test(x.c)); };
    let left = capB - total, n = it.length, ch = false;
    res.items = [...it].sort((a, b) => a.p - b.p).map(x => { const kd = kindOf(x.k), share = left / n--; let y = x;
      if (x.p > share && kd) { const q = pickPeriph(cat.ex, kd, Math.floor(share), gameKit); if (q) { y = { k: q.k, n: q.n, p: q.p, st: q.st, u: q.u, spec: q.g }; ch = true; } }
      left -= y.p; return y; });
    if (ch) log.push(`товары заменены под бюджет: вместе ${money(total + sum())}`); return ch;
  };
  const periphCost = Math.ceil(periphKinds.reduce((s, k) => s + typicalPrice(cat.ex, k), 0) / 500) * 500;
  if (moreB) hist[hist.length - 1].parts[0].text += `\n[Клиент готов добавить денег: теперь ориентир — всё вместе до ${money(moreB)} (было ${money(capB0)}). Улучши то, о чём он просит, и назови новую сумму]`;
  const monHz = (() => { for (const t of userMsgs.slice().reverse()) { const m = t.match(/(\d{2,3})(?:\s*[-–—]\s*\d{2,3})?\s?(гц|hz|герц)/i); /* «200-300 герц» — нижняя граница */ if (m && +m[1] >= 60 && +m[1] <= 540) return +m[1]; } return 0; })();
  const monInch = (() => { for (const t of userMsgs.slice().reverse()) { const m = t.match(/\b(2[1-9]|3[0-4])(?:[.,]\d)?\s?("|”|″|дюйм|inch)/i); if (m) return +m[1]; } return 0; })();
  // задача, которую клиент назвал раньше (3D, монтаж, офис): «компьютер, бюджет 70 000» без слов о задаче её не меняет
  const PURP = [['render3d', /(^|[^а-яёa-z0-9])3\s?[dд](?![а-яёa-z])|дизайн|рендер|blender|3ds|архикад|archicad|autocad|автокад|cinema 4d|визуализ/i], ['work', /монтаж|premiere|davinci|after effects/i], ['game', /(?=.*стрим)(?=.*(игр|cs2|cs ?go|valorant|dota|pubg|gta|cyberpunk|warzone|fortnite))/i], ['work', /стрим/i], ['office', /офис|учёб|учеб|1с|1c|бухгалт|документ/i], ['game', /игр|cs2|cs ?go|valorant|dota|pubg|gta|cyberpunk|warzone|fortnite|фпс|fps|кадр/i]];
  const allU = userMsgs.join(' \n '), streamGame = /стрим/i.test(allU) && /игр|cs2|cs ?go|valorant|dota|pubg|gta|cyberpunk|warzone|fortnite/i.test(allU) && !/монтаж|premiere|davinci|after effects|(^|[^а-яёa-z0-9])3\s?[dд](?![а-яёa-z])|рендер|blender/i.test(allU); // «7800х3д» — процессор, а не 3D (было 25.12)
  // «для игр и учёбы», «монитор офисный, мне нужен геймерский» — это игры, а не офис (было 25.12: после этого игровой подбор стал офисным)
  const GAMEW = /игр|г[еэ]йм|cs2|cs ?go|valorant|dota|дот[ауы]|pubg|gta|cyberpunk|warzone|fortnite/i, NOGAME = /(не\s+для|без)\s+игр|игр[а-яё]*\s+не\s/i;
  const purposeOf = t => { if (isNeuro(t)) return 'ai'; for (const [k, re] of PURP) if (re.test(t)) return k === 'office' && GAMEW.test(t) && !NOGAME.test(t) ? 'game' : k; return GAMEW.test(t) && !NOGAME.test(t) ? 'game' : ''; };
  const gameKit = [...userMsgs].reverse().map(purposeOf).find(Boolean) === 'game'; // игровой компьютер — игровые клавиатура и мышь
  // игровой монитор — от 144 Гц
  const gameMon = userMsgs.some(t => /(игров|г[еэ]йм)[а-яё]*\s+(монитор|экран|моник)|(монитор|экран|моник)[^.!?\n]{0,50}(игровой|игровый|г[еэ]ймерск)(?!\s+(пк|комп|системн))/i.test(t));
  const prevPurpose = purposeOf(lastU) ? '' : (() => { for (let i = userMsgs.length - 2; i >= 0; i--) { const k = purposeOf(userMsgs[i]); if (k) return k; } return ''; })();
  const call0 = { openai: callOpenAI, claude: callClaude }[env.AI_PROVIDER] || callGemini, call = async (...a) => { const z = await call0(...a);
    if (env.USE) { const u = z.usage || {}, x = z.use || { in: (u.prompt_tokens || 0) - ((u.prompt_tokens_details || {}).cached_tokens || 0), cw: 0, cr: (u.prompt_tokens_details || {}).cached_tokens || 0, out: u.completion_tokens || 0, cost: u.cost || 0 }; for (const k in x) env.USE[k] = (env.USE[k] || 0) + x[k]; env.USE.calls = (env.USE.calls || 0) + 1; } return z; }; // USE — расход, только для наших проверок
  const log = []; let tokens = 0, cached = 0, last = null, onlySearch = 0;
  // модели клавиатур и мышей, которые модель хотела поставить, а программа заменила: в тексте их быть не должно
  // (было 25.12: в тексте Bloody B318 и P91S, а в карточках другие клавиатура и мышь)
  const offered = new Map(), toksOf = n => (String(n).match(/[a-z]+-?\d+[a-z\d]*|\d+[a-z]+\d+[a-z\d]*/gi) || []).map(x => x.toLowerCase()).filter(x => x.length >= 3 && !/^(usb|bt|dpi|rgb|rj)/.test(x));
  const DROPW = { keyboard: PERIPH.keyboard, mouse: PERIPH.mouse, headset: PERIPH.headset, speakers: PERIPH.speakers, pad: PERIPH.pad, webcam: /веб-?\s?камер|вебк/i, mic: /микрофон/i, gamepad: /геймпад|джойстик/i, chair: /кресл/i },
    DROPN = { keyboard: 'клавиатуру', mouse: 'мышь', headset: 'наушники', speakers: 'колонки', pad: 'коврик', webcam: 'веб-камеру', mic: 'микрофон', gamepad: 'геймпад', chair: 'кресло' },
    DROPN1 = { keyboard: 'клавиатура', mouse: 'мышь', headset: 'наушники', speakers: 'колонки', pad: 'коврик', webcam: 'веб-камера', mic: 'микрофон', gamepad: 'геймпад', chair: 'кресло' },
    DROPNO = /не\s+(вход|включ|учт|добав|постав)|отдельно|если\s+(нужн|надо|хотите)|подбер/i, cap1 = t => t.charAt(0).toUpperCase() + t.slice(1);
  // какие убранные программой товары текст всё равно называет (без «не входят» / «подберу отдельно» в том же предложении)
  const dropSaidOf = (res, ks) => (ks || []).filter((k, i, a) => a.indexOf(k) === i && DROPW[k] && !(res.items || []).some(x => { const y = cat.ex && cat.ex.byK.get(x.k); return y && KIND[k] && KIND[k].test(y.c || ''); }) && String(res.reply || '').split(/(?<=[.!?])\s+/).some(q => DROPW[k].test(q) && !DROPNO.test(q)));
  const alienItems = res => { const own = new Set((res.items || []).flatMap(x => toksOf(x.n))), said = new Set(toksOf(res.reply)), out = [];
    for (const [k, n] of offered) if (!(res.items || []).some(x => x.k === k)) for (const t of toksOf(n)) if (said.has(t) && !own.has(t)) out.push(t.toUpperCase());
    return [...new Set(out)]; };
  // фраза про вариант с новой видеокартой — не про показанную сборку: из проверки «не называй б/у карту новой» её убираем
  const noOffer = t => !newOffer ? t : String(t || '').split(/(?<=[.!?])\s+/).filter(q => !q.replace(/(\d)[\s\u00a0\u202f](?=\d{3}(?!\d))/g, '$1').includes(String(newOffer.total))).join(' ');
  // вариант с новой видеокартой модель могла не упомянуть — дописываем сами
  // монитор Full HD вместо 2K — объясняем всегда, даже если модель промолчала; доплату «N сом» называем к бюджету, а не к сборке (N посчитано от бюджета)
  const addOffer = res => { const o = addOffer0(res); if (!o || !o.reply || kyrgyz) return o; let t = o.reply;
    if (stepD) t = t.replace(new RegExp(`(добав[а-яё]+)\\s+(?:к\\s+(?:этой\\s+)?сборке\\s+)?(?:ещ[её]\\s+)?(${money(stepD).replace(/\s*сом$/, '').replace(/\s/g, '[\\s\\u00a0\\u202f]?')})\\s*сом(?:ов|а)?(\\s+к\\s+(?:этой\\s+)?сборке)?(?!\\s+к\\s+бюджет)`, 'gi'), '$1 к бюджету $2 сом');
    const m = o.build && o.build.mon && cat.byK.get(o.build.mon); if (monNote && m && !/2k|2к|1440|qhd/i.test(m.f.res || '') && !/(а\s+не|вместо)\s+(2\s?[kк]|4\s?[kк])/i.test(t)) { const g = o.build.gpu && cat.byK.get(o.build.gpu), u = g && (g.f.used || g.f.hid) && !tellsUsed(t, g.f.chip) ? ` Видеокарта в этой сборке${g.f.chip ? ` (${g.f.chip})` : ''} — б/у.` : ''; t = `${t.trim()}${u} ${monNote}`; log.push('дописано: почему монитор Full HD'); }
    if (lightNote && o.build && o.build.gpu === lightNote.gpu && new RegExp(`(?<!\\d)${lightNote.fps}(?!\\d)`).test(t) && !(lightNote.weak ? /низк[а-яё]*\s+настройк/i : /легче|кадров\s+(в\s+не[йм]\s+)?будет\s+(заметно\s+)?больше|заметно\s+выше|выше\s+\d|(оценк[а-яё]*|это)\s+(для|по)\s+(более\s+)?тяж[её]л/i).test(t)) { t = `${t.trim()} ${lightNote.line}`; log.push('дописано: игра легче тяжёлых'); }
    // служебная фраза модели («клиент увидит все позиции…») — не для клиента (было 26.12)
    { const u = t.split(/(?<=[.!?])\s+/).filter(q => !/(?<![а-яё])клиент[ау]?\s+(увид|видит|покаж|получит|сможет)/i.test(q)).join(' '); if (u && u !== t) { t = u; log.push('убрана служебная фраза'); } }
    if (o.build && !o.build.gpu && !skipU.includes('gpu') && /^(work|render3d)$/.test(lastProf) && !/встроенн|(без|нет)\s+(\S+\s+)?(видеокарт|дискретн)|видеокарт[а-яё]*\s+(здесь\s+|в\s+сборке\s+)?нет/i.test(t)) { t = `${t.trim()} Отдельной видеокарты здесь нет, картинку выводит сам процессор: для монтажа в 4K и тяжёлых эффектов лучше вариант с видеокартой.`; log.push('дописано: без видеокарты'); }
    // вместе с клавиатурой и мышью — общая сумма названа всегда (было 26.12: «в пределах 70 000» без самой суммы)
    if (o.build && o.items && o.items.length) { const tot = o.total || lookSum(o.build).sum, all = tot + o.items.reduce((s2, x) => s2 + x.p, 0), N = numsIn(t); if (!N.some(n => Math.abs(n - all) <= 100)) { t = `${t.trim()} Всё вместе — ${money(all)}.`; log.push('дописана сумма вместе с товарами'); } }
    return t === o.reply ? o : { ...o, reply: t }; };
  const addOffer0 = res0 => { let res = res0;
    // цель по кадрам помещается в бюджет без монитора — фразу модели «нужна сборка за N / бюджет побольше» убираем
    if (newOffer && newOffer.drop && !kyrgyz && res && res.build && res.build.gpu === newOffer.from) { const t0 = String(res.reply || ''), t1 = t0.split(/(?<=[.!?])\s+/).filter(q => !newOffer.drop.test(q)).join(' '); if (t1 !== t0) { res = { ...res, reply: t1 }; log.push('убрано: «для цели нужна сборка дороже»'); } }
    if (!newOffer || kyrgyz || !res || !res.build || res.build.gpu !== newOffer.from || noOffer(res.reply) !== res.reply) return res;
    log.push('дописано: другой вариант видеокарты');
    // сначала — что карта в сборке б/у, потом про другую: иначе «б/у» читалось как про предложенную новую
    const g = cat.byK.get(res.build.gpu), u = g && (g.f.used || g.f.hid) && !isEn(res.reply) && !tellsUsed(res.reply, g.f.chip) ? ` Видеокарта в этой сборке${g.f.chip ? ` (${g.f.chip})` : ''} — б/у.` : '';
    return { ...res, reply: `${String(res.reply || '').trim()}${u} ${newOffer.line}` }; };
  const tidyItems = res => addOffer(tidyItems0(res));
  const tidyItems0 = res => { const al = alienItems(res); if (!al.length) return res;
    const keep = String(res.reply).split(/(?<=[.!?])\s+/).filter(q => { const s2 = new Set(toksOf(q)); return !al.some(a => s2.has(a.toLowerCase())); });
    log.push('из текста убраны чужие товары: ' + al.join(', '));
    return { ...res, reply: (keep.join(' ') + ((res.items || []).length ? ` Вместе со сборкой: ${res.items.map(x => `${x.n.slice(0, 60).trim()} — ${money(x.p)}`).join('; ')}. Всё вместе ${money((res.total || 0) + res.items.reduce((s2, x) => s2 + x.p, 0))}.` : '')).trim() }; };
  // корпус заменила программа, а модель текст не переписала: убираем прежний корпус, прежние суммы и «уложились», называем новую сборку
  // (было 26.12 в проверке: «ровно 91 190, корпус Aeromax» рядом с новой сборкой за 93 690)
  const airText = (res, v) => {
    const all = v.total + (res.items || []).reduce((s2, x) => s2 + x.p, 0), cs = v.b.case && v.b.case.x.n.slice(0, 40).trim();
    const keep = String(res.reply || '').split(/(?<=[.!?])\s+(?=[А-ЯЁA-Z])/).filter(z => !/корпус|бюджет|улож|уклад|впис|вентилятор/i.test(z)
      && [...z.matchAll(/(\d{1,3}(?:[\s\u00a0\u202f]\d{3})+|\d{5,7})(?!\s*(?:об|rpm|dpi))/gi)].every(m => [v.total, all].includes(+m[1].replace(/\D/g, ''))));
    return `Собрал сборку за ${money(v.total)}. ${keep.join(' ')}${cs ? ` Корпус — «${cs}»: он подходит этой видеокарте по размеру и обдуву.` : ''}${airCap && capB && all > capB ? ` С нормальным обдувом ${res.items ? 'всё вместе' : 'сборка'} стоит ${money(all)} — это на ${money(all - capB)} больше вашего бюджета.` : ''}`.replace(/ {2,}/g, ' ');
  };
  for (let turn = 0; turn < MAX_TURNS; turn++) {
    const { parts, usage } = await call(env, system, hist);
    tokens += usage?.totalTokenCount || usage?.total_tokens || 0; cached += usage?.cachedContentTokenCount || 0;
    hist.push({ role: 'model', parts });
    const calls = parts.filter(p => p.call);
    // клиент второй раз прислал тот же запрос, модель и после подсказки снова только спрашивает — подбирает программа
    // (было 28.12: «компьютер, бюджет 140 000» дважды — дважды «для чего нужен компьютер?»)
    if (!calls.length && repeatAsk && nudged && !auto && !nbKeys.length && !exKeys.length && !/ноут/i.test(lastU) && /\?/.test(parts.map(p => p.text || '').join(''))) {
      const fc = { call: { name: 'auto_build', args: { profile: prevPurpose && prevPurpose !== 'game' ? prevPurpose : 'gaming', budget: askB } } };
      parts.push(fc); calls.push(fc); log.push('модель снова переспросила — подбирает программа'); forcedRep = true;
    }
    if (!calls.length) { // просто ответ (например, уточняющий вопрос)
      const text = parts.map(p => p.text || '').join('').trim();
      if (fallback) return { ...tidyItems(fallback), tokens, cached, log }; // как и в конце: дописки программы (вариант видеокарты, сумма с товарами) — и здесь
      // модель пишет «подобрал», но ничего не показала, или отделалась общей фразой без вопроса
      const claims = /(сейчас\s+(под|пере)[а-яё]+|пересоб(еру|ираю)|пришлю|собрал|подобрал|собрали|подобрали|заменил|поставил|вот (три|два|несколько)|варианты?:?\s*$)/i.test(text);
      // короткий отказ («собирать компьютер для взлома чужого Wi-Fi не буду») — не «пустой ответ» (было 01.01.2027: после подсказки остался только вопрос о бюджете)
      const empty = !/\?/.test(text) && text.length < 90 && !/(?<![а-яё])не\s+(буду|могу|смогу|стану|помогу|подберу|собираю|собер[уё]|помога)|незакон|отказыва|нельзя|не\s+в\s+праве|не\s+вправе/i.test(text);
      // вопрос о том, что уже показано («б/у — насколько изношены?»), — нужен ответ, а не новая сборка (было 25.12: вместо ответа пришла ещё одна сборка)
      const asksOnly = !!build && !askB && /\?\s*$|^\s*(а\s+)?(насколько|сколько|почему|зачем|как(ой|ая|ие|ое)?|что\s+за|есть\s+ли|можно\s+ли)(?![а-яё])/i.test(lastU) && !/подбер|подобр|собер|собра|подешев|дешевл|дороже|мощн|вариант|друг(ой|ую|ие)|замен|постав|помен|добав|убер|покаж/i.test(lastU);
      if (repeatAsk && !nudged && !auto && !nbKeys.length && !exKeys.length && /\?/.test(text)) { // снова только вопрос — подбираем
        nudged = true; log.push('проверка: повтор запроса — подбираем');
        hist.push({ role: 'user', parts: [{ text: '[Служебное] Клиент уже второй раз пишет тот же запрос и на вопрос не ответил. Не переспрашивай: ноутбук — вызови find_laptops (purpose study, бюджет клиента), затем show_laptops; компьютер — auto_build (профиль gaming, бюджет клиента), затем propose_build. В ответе одной фразой предложи уточнить задачу, если нужен другой вариант.' }] });
        continue;
      }
      // FPS диапазоном («240–280 fps») и в ответах без новой сборки (было 01.01.2027) — один раз просим назвать одно число из оценки программы
      if (!rangeNudged && /(?<![\d.,])\d{2,3}\s?[–—-]\s?\d{2,3}\s*(?:fps|фпс|кадр)/i.test(text)) { rangeNudged = true; log.push('проверка: FPS диапазоном');
        hist.push({ role: 'user', parts: [{ text: '[Служебное] Перепиши ответ: FPS называй одним числом «в среднем около N fps» из оценки программы (из результатов инструментов или подсказки в сообщении клиента), без диапазонов вида «240–280 fps». Если оценки программы нет — не называй цифру, скажи, что посчитаю после подбора.' }] });
        continue; }
      // «оценка по GTX 1660 Ti в паре с Xeon E3-1230 v6» — процессор из сборки-примера клиенту ни к чему (было 01.01.2027)
      if (!cpuLeakNudged && auto && /fps|фпс|кадр/i.test(text)) { const said = userWishes(messages).join(' ').toLowerCase(), cpus = (text.match(/xeon(?:\s+[a-z]\d?-?\d{4}[a-z0-9 ]{0,4})?|core\s+i\d[\s-]+\d{4,5}[a-z]*|(?<![a-z])i\d-\d{4,5}[a-z]*|ryzen\s+\d\s+\d{4}[a-z0-9]*/gi) || []).filter(c => { const d = (c.match(/\d{4,5}/) || [''])[0]; return d ? !said.includes(d) : !/xeon/i.test(said); });
        if (cpus.length) { cpuLeakNudged = true; log.push('проверка: процессор из примера');
          hist.push({ role: 'user', parts: [{ text: `[Служебное] Перепиши ответ без упоминания ${cpus[0]}: это процессор из сборки-примера, клиент про него не спрашивал. Просто скажи, что FPS зависит ещё и от процессора, и спроси, какой у клиента.` }] });
          continue; } }
      if ((claims || empty) && !nudged && !(asksOnly && !empty)) {
        nudged = true; log.push(claims ? 'проверка: «подобрал», но не показал' : 'проверка: ответ без вопроса');
        hist.push({ role: 'user', parts: [{ text: claims
          ? '[Служебное] Клиент НЕ видит подбор: ты ничего не показал инструментом. ПК — вызови auto_build (при «подешевле» — с бюджетом на 15–25% меньше текущей суммы), затем propose_build; ноутбуки — find_laptops и show_laptops; другие товары — search_catalog и show_items. Не описывай то, чего клиент не увидит.'
          : '[Служебное] Ответ клиенту не помогает. Если данных не хватает — задай уточняющий вопрос (для чего компьютер или ноутбук и какой бюджет). Если хватает — подбери инструментами.' }] });
        continue;
      }
      if (asksOnly && !empty) return { reply: text.replace(/\*\*/g, ''), build: null, tokens, cached, log };
      if (claims && nbKeys.length) { log.push('показаны найденные ноутбуки'); return { reply: text.replace(/\*\*/g, ''), build: null, laptops: nbKeys.slice(0, 3).map(k => { const x = cat.nb.byK.get(k); return { k, n: x.n, p: x.p, st: x.st, u: x.u, spec: nbSpec(x.f) }; }), tokens, cached, log }; }
      if (claims && exKeys.length) { log.push('показаны найденные товары'); return { reply: text.replace(/\*\*/g, ''), build: null, items: exKeys.slice(0, 3).map(k => { const x = cat.ex.byK.get(k); return { k, n: x.n, p: x.p, st: x.st, u: x.u, spec: x.g }; }), tokens, cached, log }; }
      if ((claims || forcedRep) && auto) break; // покажем сборку, которую уже подобрала программа
      // бюджет назван, но в него не собрать — говорим прямо и называем минимум, а не переспрашиваем бюджет (было 27.12: «Cyberpunk, бюджет 12 000» → «назовите бюджет»)
      if (tooLow && /(назов|укаж|подскаж|уточн|напиш)[а-яё]*[\s,]+(пожалуйста[\s,]+)?(ваш\s+|свой\s+)?бюджет|на\s+какую\s+сумму|как(ой|ую)\s+(у\s+вас\s+)?(бюджет|сумм)/i.test(text)) {
        log.push(`бюджет ${money(tooLow.B)} мал — назван минимум ${money(tooLow.min)}`);
        return { reply: `За ${money(tooLow.B)} собрать такой компьютер не получится: самая дешёвая подходящая сборка из нашего каталога стоит около ${money(tooLow.min)}. Если готовы рассмотреть эту сумму — напишите, и я покажу сборку. Можно также написать менеджеру в WhatsApp +996 707 198 806.`, build: null, tokens, cached, log };
      }
      return { reply: text.replace(/\*\*/g, '') || 'Напишите, пожалуйста, для каких задач компьютер и какой бюджет.', build: null, tokens, cached, log };
    }
    const results = [];
    for (const p of calls) {
      const { name, args } = p.call; let text;
      if (name === 'search_catalog') { text = searchCatalog(cat.ex, args, gameKit, allowUsed || /б\s?\/\s?у|(?<![а-яё])бу(?![а-яё])/i.test(String(args.query || ''))); log.push(`каталог ${args.kind || ''} «${args.query || ''}»`); exKeys = (text.match(/^[^\s|]+(?= \|)/gm) || []).filter(k => cat.ex && cat.ex.byK.has(k)); }
      else if (name === 'show_items') {
        const ks = (Array.isArray(args.keys) ? args.keys : []).map(k => String(k).trim()).filter(k => cat.ex && cat.ex.byK.has(k)).slice(0, 3);
        if (ks.length) {
          log.push('показаны товары: ' + ks.length);
          return { reply: String(args.reply || '').replace(/\*\*/g, '').trim(), build: null, items: ks.map(k => { const x = cat.ex.byK.get(k); return { k, n: x.n, p: x.p, st: x.st, u: x.u, spec: x.g }; }), tokens, cached, log };
        }
        text = 'Таких ключей нет. Возьми ключи из результата search_catalog.';
      }
      else if (name === 'find_laptops') { text = findLaptops(cat.nb, args, allowUsed); log.push(`ноутбуки ${args.purpose} ${money(+args.budget || 0)}`); nbKeys = (text.match(/^[^\s|]+(?= \|)/gm) || []).filter(k => cat.nb && cat.nb.byK.has(k)); }
      else if (name === 'show_laptops') {
        const ks = (Array.isArray(args.keys) ? args.keys : []).map(k => String(k).trim()).filter(k => cat.nb && cat.nb.byK.has(k)).slice(0, 3);
        // клиент только что попросил стационарный ПК («Игровой пк» после ноутбуков) — ноутбуки ему не показываем
        if (ks.length && /(^|[^а-яёa-z])(пк|pc|компьютер|комп|системник|системный блок|сборк)/i.test(lastU) && !/ноут/i.test(lastU) && !pcNudged) {
          pcNudged = true; log.push('просил ПК — ноутбуки не показаны');
          results.push({ result: { name, id: p.call.id, text: 'Клиент в последнем сообщении просит стационарный ПК, а не ноутбук. Не показывай ноутбуки: подбери сборку (auto_build, затем propose_build) — бюджет, если новый не назван, тот же, что был для ноутбука.' } }); continue;
        }
        if (ks.length && !rangeNudged && /(?<![\d.,])\d{2,3}\s?[–—-]\s?\d{2,3}\s*(?:fps|фпс|кадр)/i.test(String(args.reply || ''))) { rangeNudged = true; log.push('проверка: FPS диапазоном');
          results.push({ result: { name, id: p.call.id, text: 'Перепиши reply: FPS называй одним числом «в среднем около N fps» из оценки find_laptops, без диапазонов вида «50–80 fps»; если оценки нет — не называй цифру. Затем вызови show_laptops снова с теми же ключами.' } }); continue; }
        if (ks.length) {
          log.push('показаны ноутбуки: ' + ks.length);
          return { reply: String(args.reply || '').replace(/\*\*/g, '').trim(), build: null, laptops: ks.map(k => { const x = cat.nb.byK.get(k); return { k, n: x.n, p: x.p, st: x.st, u: x.u, spec: nbSpec(x.f) }; }), tokens, cached, log };
        }
        text = 'Таких ключей нет. Возьми ключи из результата find_laptops.';
      }
      else if (name === 'auto_build') {
        // бюджет из запроса клиента: модель не должна сама урезать его (кроме «подешевле» и запаса на периферию до 15%)
        if (moreB && (+args.budget || 0) > moreB - (periphKeep.length ? periphCost : 0)) { // клиент добавил денег: клавиатура и мышь тоже входят в новую сумму
          const pcB = moreB - (periphKeep.length ? periphCost : 0); log.push(`бюджет ${money(+args.budget)} → ${money(pcB)} (клиент добавил денег)`); args.budget = pcB;
        } else if (!askB && prevB && periphKeep.length && periphCost && periphCost < prevB * 0.3 && (+args.budget || 0) <= prevB * 1.02 && (!(+args.budget) || +args.budget > prevB - periphCost)) { // бюджет назван раньше — деньги на мышь и клавиатуру всё равно оставляем
          log.push(`бюджет ${money(+args.budget || 0)} → ${money(prevB - periphCost)} (+ ${money(periphCost)} на периферию)`); args.budget = prevB - periphCost;
        } else if (askB && periphCost && periphCost < askB * 0.3) { // клиент просит ещё периферию — на неё ровно столько, сколько она стоит
          const pcB = askB - periphCost; if (+args.budget !== pcB) log.push(`бюджет ${money(+args.budget || 0)} → ${money(pcB)} (+ ${money(periphCost)} на периферию)`); args.budget = pcB;
        } else if (env.PARTY && askB && +args.budget > askB * 1.1) { log.push(`бюджет ${money(+args.budget)} → ${money(askB)} (за один из партии)`); args.budget = askB;
        } else if (askB && (+args.budget || 0) < askB * (wantPeriph ? 0.85 : 0.97)) { log.push(`бюджет ${money(+args.budget || 0)} → ${money(askB)} (как просил клиент)`); args.budget = askB; }
        else if (!askB && !(+args.budget > 0) && prevB && !(PRICEQ.test(lastU) && (args.cpu_key || args.gpu_key))) { log.push(`бюджет 0 → ${money(prevB)} (назван раньше)`); args.budget = prevB; }
        // клиент новый бюджет не называл, а модель сама подняла его намного выше названного раньше (было 25.12: «бюджет 40 000» → «все новинки на высоких» → сборка за 129 550)
        else if (!askB && prevB && +args.budget > prevB * 1.1 && !args.gpu_key && !args.cpu_key && !/дорож|больше|мощн|сильн|увелич|добав|подним|не\s+важ|не\s+огранич|любой|без\s+(огранич|бюджет)|сколько\s+(стоит|будет|нужно|надо)/i.test(lastU)) { log.push(`бюджет ${money(+args.budget)} → ${money(prevB)} (назван раньше)`); args.budget = prevB; }
        // модель сама выбрала процессор или видеокарту (клиент их не называл) и подняла бюджет выше названного — бюджет остаётся клиентский
        // (было 30.12: «с монитором, бюджет 110.000» → «для ГТА 6, роблокс, КС 2» → подбор на 118 700 с i5-14600KF → сборка 117 410 «в пределах бюджета»)
        else if (!askB && prevB && +args.budget > prevB * 1.02 && (args.gpu_key || args.cpu_key) && !gpuModels(allU).size && !new RegExp(CPUM, 'i').test(allU) && !/дорож|больше|мощн|сильн|увелич|добав|подним|не\s+важ|не\s+огранич|любой|без\s+(огранич|бюджет)|сколько\s+(стоит|будет|нужно|надо)/i.test(lastU)) { log.push(`бюджет ${money(+args.budget)} → ${money(prevB)} (назван раньше)`); args.budget = prevB; }
        // клиент сменил задачу, новый бюджет не называл, а модель взяла бюджетом цену прошлой сборки — бюджет остаётся тем, что назвал клиент
        // (было 27.12: «CS2, бюджет 70 000» → сборка 68 330 → «для Fallout 4 и The Last of Us» → подбор на 68 330 вместо 70 000)
        // и когда клиент раньше просил клавиатуру и мышь: тогда бюджет — названный минус деньги на них (было 28.12: комплект с клавиатурой → «до 100 000 с монитором» → «потянет ГТА6» → подбор на 92 630 — цену прошлой сборки)
        else if (!askB && prevB && (!wantPeriph || periphKeep.length) && (pB => +args.budget > 0 && +args.budget < pB - 500 && +args.budget >= pB * 0.85)(prevB - (periphKeep.length && periphCost < prevB * 0.3 ? periphCost : 0)) && !args.gpu_key && !args.cpu_key && !PRICEQ.test(lastU) && !/дешёв|дешев|недорог|попроще|эконом|меньше|сниз|урез|без\s|убер|убра|не\s+нуж/i.test(lastU)) { const pB = prevB - (periphKeep.length && periphCost < prevB * 0.3 ? periphCost : 0); log.push(`бюджет ${money(+args.budget)} → ${money(pB)} (назван раньше${pB < prevB ? `, ${money(prevB - pB)} на периферию` : ''})`); args.budget = pB; }
        if (!askB && boughtB.includes(+args.budget)) { log.push(`бюджет ${money(+args.budget)} — это цена, которую назвал клиент, а не бюджет → ${money(prevB || 0)}`); args.budget = prevB || 0; }
        if (skipU.includes('gpu')) { delete args.gpu_key; if (args.profile === 'office') args.profile = 'gaming';
          // своя видеокарта, а бюджет не назван — разумная сумма под её уровень, а не отказ за отказом
          if (!(+args.budget > 0)) { const t = ownGpu ? ownGpu.tier : 5; args.budget = t >= 7 ? 65000 : t >= 5 ? 50000 : 40000; log.push(`бюджет не назван, своя видеокарта → ${money(args.budget)}`); } }
        if (!(+args.budget > 0) && args.cpu_key && !args.gpu_key && args.profile !== 'office') { // без бюджета программа поставила бы самую дорогую видеокарту
          text = 'Бюджет не назван, а видеокарта не закреплена — программа поставила бы самую дорогую. Передай gpu_key: видеокарту, которую назвал клиент, а если её нет в каталоге — ближайшую по уровню из search_parts (и скажи клиенту о замене). Либо спроси бюджет.'; log.push('подбор без бюджета и видеокарты — отклонён');
          results.push({ result: { name, id: p.call.id, text } }); continue;
        }
        if (!(+args.budget > 0) && !args.cpu_key && !args.gpu_key) {
          text = 'Бюджет не назван. Спроси клиента о бюджете — или, если он назвал конкретный процессор / видеокарту, найди их через search_parts и вызови auto_build с cpu_key / gpu_key.'; log.push('подбор без бюджета — отклонён');
          results.push({ result: { name, id: p.call.id, text } }); continue;
        }
        // видеокарта, которую программа не сможет поставить (б/у без просьбы клиента или неверный ключ), — иначе без бюджета выйдет самый дешёвый ПК без видеокарты
        const gk = args.gpu_key && cat.byK.get(String(args.gpu_key).trim());
        if (wantNew && gk && gk.f.oldGpu) {
          const alt = (cat.bySlot.gpu || []).filter(x => !x.f.used && !x.f.oldGpu && (x.f.tier || 0) >= (gk.f.tier || 0)).sort((a, b) => a.p - b.p)[0];
          text = `«${gk.n.slice(0, 60)}» — старое поколение: новых таких давно нет, у поставщиков это почти всегда б/у без пометки, а клиент просит новую. Не называй её новой.` + (alt ? ` Самая дешёвая видеокарта актуального поколения не слабее этой: ${alt.k} | ${alt.n.slice(0, 60)} | ${money(alt.p)} — вызови auto_build с этим gpu_key и скажи клиенту о замене одной фразой.` : ' Вызови auto_build без gpu_key — программа поставит актуальную.');
          log.push('старая видеокарта при просьбе новой — отклонена'); results.push({ result: { name, id: p.call.id, text } }); continue;
        }
        if (args.gpu_key && (!gk || !gk.s.includes('gpu') || (gk.f.used && wantNew))) {
          // самая дешёвая новая видеокарта не слабее запрошенной б/у (клиент просил «от RTX 3060 Ti» — не ставим RTX 3060)
          const alt = gk && gk.s.includes('gpu') && gk.f.tier ? (cat.bySlot.gpu || []).filter(x => !x.f.used && !x.f.hid && (x.f.tier || 0) >= gk.f.tier).sort((a, b) => a.p - b.p)[0] : null;
          text = !gk || !gk.s.includes('gpu') ? 'Такого ключа видеокарты нет. Возьми gpu_key из результата search_parts (slot gpu).'
            : `«${gk.n.slice(0, 60)}» — б/у (${money(gk.p)}), а клиент просит без б/у. Новой такой видеокарты нет: возьми ближайшую по уровню НОВУЮ видеокарту из search_parts и вызови auto_build с её gpu_key; клиенту скажи о замене и одной фразой — что эта модель есть б/у за ${money(gk.p)} (не пиши, что она «дороже» или «не влезает в бюджет», если это не так).`
              + (alt ? ` Самая дешёвая видеокарта без пометки б/у не слабее этой: ${alt.k} | ${alt.n.slice(0, 60)} | ${money(alt.p)}${alt.f.oldGpu ? ' (старое поколение, у поставщика скорее всего б/у — НЕ называй её новой)' : ''}. Если клиент просил эту модель «или мощнее» / «от» неё — ставь именно её (не более слабую); слабее — только если клиент сам просит подешевле.` : '');
          log.push('подбор с недоступной видеокартой — отклонён'); results.push({ result: { name, id: p.call.id, text } }); continue;
        }
        // игры + стримы без монтажа — игровой ПК (стрим кодирует видеокарта), память 32 ГБ от 100 000
        if (streamGame && args.profile === 'work') { log.push('профиль work → gaming (игры и стримы)'); args.profile = 'gaming'; }
        // 32 ГБ, о которых клиент не просил, в игровой сборке до 100 000 отнимают деньги у видеокарты (было 25.12: терабайтный SSD → RTX 2060 вместо 2070 Super, а память 32 ГБ осталась)
        // игры и музыка/монтаж/стримы — 32 ГБ оставляем (было 28.12: «CS2 и музыкальные программы, плагины» → 16 ГБ)
        if (+args.ram_gb > 16 && /^(gaming|aaa|esports)$/.test(args.profile || '') && +args.budget > 0 && +args.budget < 100000 && !/(?<!\d)(32|48|64)(?!\d)/.test(allU) && !/музык|daw|fl\s?studio|ableton|cubase|reaper|плагин|vst|монтаж|стрим|premiere|davinci|photoshop|blender|(^|[^а-яёa-z0-9])3\s?[dд](?![а-яёa-z])|рендер|виртуальн|много\s+вкладок/i.test(allU)) { log.push(`память ${args.ram_gb} → 16 ГБ (клиент не просил)`); args.ram_gb = 0; }
        if (streamGame && !(+args.ram_gb) && +args.budget >= 100000) args.ram_gb = 32;
        // задача (игры) названа раньше, новой нет — офисный ПК без видеокарты не подставляем (было 27.12: CS2 → «ноутбук» → «компьютер, 50 000, полный комплект» → офисный i5-12400 без видеокарты)
        if (prevPurpose === 'game' && args.profile === 'office') { log.push('профиль office → gaming (игры названы раньше)'); args.profile = 'gaming'; }
        // раньше назвали киберспортивную игру, теперь просто «компьютер, бюджет N» — подбираем под ту же игру, а не под игры вообще
        // (было 27.12: Valorant за 70 000 → 330 fps, потом «компьютер, бюджет 75 000» → 303 fps в Valorant за большие деньги)
        if (prevPurpose === 'game' && args.profile === 'gaming' && !gameOf([lastU]) && !/игр|стрим/i.test(lastU)) { const g0 = gameOf(userMsgs.slice(0, -1)); if (g0 && /^(CS2|Valorant|Dota 2|Fortnite)$/.test(g0.n)) { log.push(`профиль gaming → esports (${g0.n} назван раньше)`); args.profile = 'esports'; } }
        if (prevPurpose && prevPurpose !== 'game' && /^(gaming|aaa|esports)$/.test(args.profile || '')) { log.push(`профиль ${args.profile} → ${prevPurpose} (задача названа раньше)`); args.profile = prevPurpose; }
        if (aiNow && args.profile !== 'ai') { log.push(`профиль ${args.profile} → ai (нейросети)`); args.profile = 'ai'; }
        if (args.profile === 'ai') { if (+args.ram_gb && !new RegExp(`(?<!\\d)${+args.ram_gb}(?!\\d)`).test(allU)) delete args.ram_gb; if (+args.ssd_gb && !/ssd|ссд|диск|накопител|(?<!\d)[1248]\s?(тб|tb)/i.test(allU)) delete args.ssd_gb; if (args.gpu_key && !gpuModels(allU).size) delete args.gpu_key; }
        const isAI = args.profile === 'ai', auto1 = (c, o) => isAI ? autoAi(c, o, aiWant) : autoBuild(c, o);
        const resU = [...userMsgs].reverse().map(t => /(^|[^a-zа-яё0-9])(4\s?[kк]|2160p?|uhd)([^a-zа-яё0-9]|$)/i.test(t) ? '4k' : /(^|[^a-zа-яё0-9])(2\s?[kк]|1440p?|qhd)([^a-zа-яё0-9]|$)/i.test(t) ? 'qhd' : /full\s?hd|fhd|1080p?/i.test(t) ? 'fhd' : '').find(Boolean);
        // клиент просит DDR5/DDR4 — подбираем на этом типе памяти в пределах бюджета (а не меняем память вручную с выходом за бюджет)
        const ddrU = [...userMsgs].reverse().map(t => /(не|без)\s+(на\s+)?ddr\s?[45]/i.test(t) ? '' : /ddr\s?5|ддр\s?5/i.test(t) ? 'DDR5' : /ddr\s?4|ддр\s?4/i.test(t) ? 'DDR4' : '').find(Boolean);
        if (!/^DDR[45]$/.test(args.ram_ddr || '') && ddrU) { args.ram_ddr = ddrU; log.push('память ' + ddrU + ' (просил клиент)'); }
        if (!/^DDR[45]$/.test(args.ram_ddr || '')) delete args.ram_ddr;
        if (wantNew) log.push('только новая видеокарта');
        if (modernU && !args.cpu_key) log.push('процессор современный (просил клиент)');
        if (skipU.length) log.push('без: ' + skipU.join(', ') + ' (просил клиент)');
        if (own && !ownOk) { text = 'У клиента свои процессор или плата, но точные модели не известны или не подходят друг к другу. Сначала спроси модели — без них подбирать нельзя.'; log.push('свои детали без модели — подбор отложен'); results.push({ result: { name, id: p.call.id, text } }); continue; }
        if (ownOk) { if (ownOk.cpu) delete args.cpu_key; if (ownOk.mb) { delete args.mb_key; delete args.ram_ddr; } }
        const ao = { ...args, cpu_modern: ownOk ? false : modernU, own: ownOk, skip: skipU, own_gpu: ownGpu, mb_key: args.mb_key && String(args.mb_key).trim(), gpu_new: wantNew, gpu_used: !wantNew, res: args.res && args.res !== 'fhd' ? args.res : resU || 'fhd', used_ok: allowUsed && !!args.used_ok, monitor: wantMon ? ((args.res && args.res !== 'fhd' ? args.res : resU) === '4k' ? '4k' : resU === 'qhd' || (args.res && args.res !== 'fhd') ? 'qhd' : args.monitor === 'none' || !args.monitor ? (monHz > 144 ? 'fhd144' : /^(work|render3d)$/.test(args.profile || '') && +args.budget >= 150000 ? 'qhd' : 'fhd') : args.monitor) : 'none', /* игры в 2K/4K — монитор 2K (было 25.12: CS2 в 2K, полный комплект — монитор Full HD) */ monitor_hz: monHz, monitor_inch: monInch, ...(smallU ? { case_small: true } : {}) };
        // игровой комплект — монитор от 144 Гц: он дороже 100 Гц всего на пару сотен сом (решение владельца 26.12.2026); размер или частоту назвал клиент — ставим, как просил
        const autoMon = !gameMon && ao.monitor === 'fhd' && /^(gaming|aaa|esports)$/.test(args.profile || '') && !monInch && !monHz;
        if ((gameMon || autoMon) && ao.monitor === 'fhd') ao.monitor = 'fhd144';
        // дорогой игровой комплект (от 250 000; при 200 000 монитор отнимал бы деньги у видеокарты), разрешение вместе с этим бюджетом клиент не называл — монитор 2K, и кадры считаем для 2K
        // (было 26.12: полный комплект за 1 000 000 — к RTX 5080 самый дешёвый Full HD за 8 280)
        { const RESRE = /(^|[^a-zа-яё0-9])([24]\s?[kк]|1440p?|2160p?|1080p?|qhd|uhd|fhd|full\s?hd|фул\s?хд)([^a-zа-яё0-9]|$)/i; let i0 = userMsgs.length - 1; while (i0 > 0 && !budgetOf(userMsgs[i0])) i0--;
          if (/^fhd/.test(ao.monitor) && ao.res === 'fhd' && !monHz && !monInch && Math.max(+ao.budget || 0, Math.min(capB || 0, (+ao.budget || 0) + 5000)) >= 250000 && /^(gaming|aaa|esports)$/.test(args.profile || '') && !userMsgs.slice(i0).some(t => RESRE.test(t))) { ao.monitor = 'qhd'; ao.res = 'qhd'; log.push('дорогой комплект — монитор 2K'); } }
        // клиент назвал цель по кадрам, а бюджет — нет: берём самую дешёвую сборку с такой оценкой, а не бюджет, который придумала модель
        // (было 26.12: «Для CS2, фпс 300» → 99 590 сом с RTX 3080, хотя 300 fps в среднем есть уже за 67 420)
        const goal = fpsGoal(userMsgs), goalK = args.profile === 'aaa' ? 'aaa' : args.profile === 'esports' ? 'esports' : '', goalN = goalK === 'aaa' ? 'в тяжёлых играх' : 'в CS2';
        // сначала проверяем, достижима ли цель вообще, потом ищем крупным шагом и уточняем мелким — чтобы не считать десятки сборок
        const reach = (lo, hi) => { const at = b => { const z = autoBuild(cat, { ...ao, budget: b }); return z.ok && z.build.gpu && z.fps[goalK] >= goal ? z : null; }, big = Math.max(5000, Math.round((hi - lo) / 12)); if (!at(hi)) return null;
          for (let b = lo; b < hi + big; b += big) { const z = at(b); if (!z) continue; for (let c = Math.max(lo, b - big + 1500); c < Math.min(b, z.total); c += Math.max(1500, big / 5)) { const y = at(c); if (y) return y; } return z; } return null; };
        let goalMin = null;
        if (goal && goalK && !askB && !prevB && !moreB && !args.gpu_key && !args.cpu_key && !skipU.includes('gpu')) { const gk = JSON.stringify({ ...ao, budget: 0 }); if (goalMemo.k !== gk) goalMemo = { k: gk, z: reach(40000, 160000) || reach(170000, 300000) || reach(305000, 400000) }; goalMin = goalMemo.z; if (goalMin) { log.push(`цель ${goal} fps, бюджет не назван: ${money(+args.budget || 0)} → ${money(goalMin.total)}`); ao.budget = args.budget = goalB = goalMin.total; } }
        // бюджет не назван, а модель придумала его сама — сначала спрашиваем сумму и называем ориентир
        // (было 26.12: полный комплект для Minecraft без бюджета → 84 100 сом, хотя для него хватает и 40 000)
        const bk = Math.round((+args.budget || 0) / 1000), saidSum = askB || prevB || capB || moreB || new RegExp(`(?<!\\d)${bk}(?!\\d)`).test(allU) || /тысяч|тыщ|(?<![а-яё])(миң|минг|мин\s+сом|сотк|косар|млн|миллион)|\$|доллар|бакс|usd|евро|€|рубл|₽|тенге|₸/i.test(allU);
        const FREE = /(бюджет|цена|деньги|сумма)[^.!?]{0,20}(не\s+важ|любой|любая|не\s+огранич|без\s+огранич)|без\s+огранич|не\s+важно\s+сколько|(самый|самая|самое)\s+(мощн|топ|лучш|крут|дорог)|топов|на\s+максимум/i, CHEAP = /дешёв|дешев|бюджетн|недорог|минимальн|подешевле|попроще|эконом|сам[ыо][йе]\s+прост|(?<![а-яё])прост(ой|енький)\s+(?:\S+\s+)?(компьютер|пк|комп|системник)/i;
        if (!goalMin && !saidSum && !build && !args.gpu_key && !args.cpu_key && !own && !skipU.length && !gpuModels(allU).size && !new RegExp(CPUM, 'i').test(allU) && !FREE.test(allU)) {
          const game = gameOf(userMsgs), pr = args.profile || 'gaming', play = /^(gaming|aaa|esports)$/.test(pr), heavy = play && (game ? game.heavy : pr === 'aaa');
          const enough = z => z.ok && (!play || (z.build.gpu && (heavy ? z.fps.aaa >= (ao.res === '4k' ? 40 : 60) : z.fps.esports >= 150))) && (pr !== 'render3d' || z.build.gpu && z.fps.aaa >= 55) && (pr !== 'ai' || z.build.gpu && vram(cat.byK.get(z.build.gpu)) >= (aiWant && aiWant.need >= 15 ? 16 : aiWant && aiWant.need <= 7 ? 8 : 12));
          let base = null; if (askMemo.k !== pr + ao.monitor + ao.res) { for (let b = pr === 'office' ? 18000 : 30000; b <= 260000; b += b < 60000 ? 2500 : b < 120000 ? 5000 : 15000) { const z = autoBuild(cat, { ...ao, budget: b, lean: true }); if (enough(z)) { base = z; break; } } askMemo = { k: pr + ao.monitor + ao.res, z: base }; } else base = askMemo.z;
          const lastA = [...messages].reverse().find(m => m.role === 'assistant'), asked = lastA && /\?/.test(lastA.text || '') && /бюджет|сумм|рассчитыва/i.test(lastA.text || '');
          // цель по кадрам недостижима ни одной сборкой («Warzone 165 fps в 2K») — сразу показываем самую мощную с честной оценкой, а не только спрашиваем бюджет (было 01.01.2027)
          const gTop = goal && goalK && !asked && !CHEAP.test(allU) ? autoBuild(cat, { ...ao, budget: 400000 }) : null, gNo = !!(gTop && gTop.ok && gTop.fps[goalK] < goal);
          if (gNo) { log.push(`цель ${goal} fps недостижима — самая мощная: ${money(gTop.total)}`); ao.budget = args.budget = gTop.total; goalTopN = `${goal} fps ${goalN} в среднем не даёт ни одна сборка из каталога. Это самая мощная сборка — в среднем около ${gTop.fps[goalK]} fps ${goalN}${ao.res && ao.res !== 'fhd' ? ` в ${RESL[ao.res] || ''}` : ''}. Скажи это клиенту прямо, честно и одной-двумя фразами; если в его игре кадров обычно больше, чем в среднем по тяжёлым играм, можно сказать, что в ней будет выше, без своей цифры. Спроси, устроит ли такой вариант или подобрать дешевле под его бюджет.`; }
          // «недорого» без суммы — тоже спрашиваем бюджет с ориентиром (решение владельца 01.01.2027: «Football Manager, недорого» → i5-7400 2017 года)
          else if (base && asked) { log.push(`бюджет не назван${asked ? ' (уже спрашивали)' : ', просит недорого'}: ${money(+args.budget || 0)} → ${money(base.total)}`); ao.budget = args.budget = base.total; }
          else if (!asked) { const from = base ? Math.ceil((base.total + periphCost) / 1000) * 1000 : 0, g3 = base && base.build.gpu && cat.byK.get(base.build.gpu), used = g3 && (g3.f.used || g3.f.oldGpu || g3.f.hid);
            const task = play ? (game ? `Для ${game.n}` : heavy ? 'Для тяжёлых игр' : 'Для игр') + ` в ${RESL[ao.res] || 'Full HD'}` : pr === 'office' ? (smallU ? 'Для офиса и учёбы в компактном корпусе' : 'Для офиса и учёбы') : pr === 'render3d' ? 'Для 3D и дизайна' : pr === 'ai' ? (aiWant && aiWant.n === 'Qwen 4 35B' ? 'Для Qwen 4 35B в 4 битах, частично из оперативной памяти,' : 'Для локальных нейросетей') : 'Для монтажа и работы', what = [wantMon ? 'монитором' : '', ...periphKinds.map(k => ({ keyboard: 'клавиатурой', mouse: 'мышью', headset: 'наушниками', speakers: 'колонками', pad: 'ковриком' })[k])].filter(Boolean);
            const whatT = what.length ? ` вместе с ${what.length > 1 ? what.slice(0, -1).join(', ') + ' и ' + what[what.length - 1] : what[0]}` : '';
            log.push(`бюджет не назван (модель взяла ${money(+args.budget || 0)}) — спрашиваем${from ? ', ориентир ' + money(from) : ''}`);
            const top = goal && goalK ? autoBuild(cat, { ...ao, budget: 400000 }) : null; // цель по кадрам, которой нет ни у одной сборки («600 fps»)
            const q = `${goal && goalK ? (top && top.ok && top.fps[goalK] >= goal ? `${goal} fps ${goalN} в среднем даёт только самая мощная сборка — около ${top.fps[goalK]} fps за ${money(top.total)}, но «стабильно» не получится: в напряжённые моменты кадры проседают ниже. ` : `${goal} fps ${goalN} в среднем не даёт ни одна сборка из каталога${top && top.ok ? ` — самая мощная даёт около ${top.fps[goalK]}` : ''}. `) : from ? `${task} ${play && !heavy ? 'хватит компьютера' : 'подойдёт компьютер'}${whatT} примерно от ${money(from)}${used ? ' с б/у видеокартой' : ''}${heavy ? ` — это в среднем около ${base.fps.aaa} fps на высоких настройках` : ''}. ` : ''}На какую сумму вы рассчитываете? Назовите бюджет — подберу под него лучший вариант.`;
            if (kyrgyz) { results.push({ result: { name, id: p.call.id, text: `Бюджет клиент не назвал. Не подбирай, а спроси его по-киргизски, и назови ориентир: «${q}»` } }); continue; }
            // задача не офис и не учёба (видеонаблюдение, маленький корпус, сервер…), а готовая фраза сказала бы «для офиса и учёбы» —
            // пусть модель ответит по задаче клиента и сама спросит бюджет (было 01.01.2027: «компьютер для видеонаблюдения на 16 камер» → «Для офиса и учёбы подойдёт…»)
            // модель клиента не помещается ни в одну видеокарту каталога (Llama 70B — около 44 ГБ) — готовая фраза «подойдёт от 148 000» вводила бы в заблуждение
            // (было 01.01.2027: «компьютер чтобы запускать Llama 70B» → «Для локальных нейросетей подойдёт компьютер примерно от 148 000 сом»)
            if (pr === 'ai' && aiWant && !askTold) { const top = Math.max(0, ...(cat.bySlot.gpu || []).filter(x => /^(RTX|GTX|Quadro|Tesla)/i.test(x.f.chip || '')).map(vram));
              if (aiWant.need > top) { askTold = true; log.push(`нейросеть ${aiWant.need} ГБ больше видеопамяти каталога (${top} ГБ) — бюджет спросит модель`);
                results.push({ result: { name, id: p.call.id, text: `Бюджет клиент не назвал — сборку пока не подбирай. Скажи прямо по справке: ${aiWant.n} требуется около ${aiWant.need} ГБ памяти, а самая большая видеопамять у карт NVIDIA в каталоге — ${top} ГБ, поэтому на одном компьютере из наших деталей она целиком в видеокарту не поместится и из оперативной памяти будет работать очень медленно. Предложи вариант: модель поменьше на ${top} ГБ видеопамяти${from ? ` (такой компьютер — примерно от ${money(from)})` : ''} или уточнить привоз карты на 24 ГБ и больше у менеджера, и спроси бюджет.` } }); continue; } }
            // «сервер для 1С на 20 пользователей», «ноутбук или компьютер для студента-программиста?» — готовая фраза «Для монтажа и работы подойдёт…» не отвечает на вопрос (было 01.01.2027)
            const workOdd = pr === 'work' && !/монтаж|видео|premiere|davinci|after\s*effects|фотошоп|photoshop|lightroom|фото|рендер|blender|3d|cad|кад|revit|архикад|archicad|unreal|unity|solidworks/i.test(allU), orQ = /ноутбук\s+или\s+(комп|пк|систем)|(комп[а-яё]*|пк|системн[а-яё]*)\s+или\s+ноутбук/i.test(lastU);
            if ((pr === 'office' || workOdd || orQ) && !goal && !askTold && (pr !== 'office' || orQ || !OFFICE_T.test(allU) || /тих|бесшум|без\s+вентилятор|пассивн|fanless/i.test(allU))) { askTold = true; log.push('задача не офисная — бюджет спросит модель');
              results.push({ result: { name, id: p.call.id, text: `Бюджет клиент не назвал — сборку пока не подбирай. Коротко ответь по его задаче: что для неё важно (например, для видеонаблюдения — диски под запись и сколько камер, для маленького компьютера — компактный корпус, для сервера — сколько пользователей, надёжный диск и ИБП; если спрашивает «ноутбук или компьютер» — сравни коротко по его задаче), и спроси бюджет. Не пиши, что компьютер «для офиса и учёбы», если клиент об этом не говорил; если просит тихий или без вентиляторов — честно скажи, что совсем без вентиляторов обычный ПК не собрать, и что можно сделать тихим.${from ? ` Самый простой офисный компьютер стоит примерно от ${money(from)} — назови это, только если подходит к задаче.` : ''}` } }); continue; }
            return { reply: q, build: null, tokens, cached, log }; } }
        if (look && look.white) ao.case_color = 'white';
        lastProf = args.profile || '';
        // монтаж и 3D от 150 000 — монитор 2K, даже если модель попросила Full HD, а клиент о нём не говорил (было 27.12: монтаж за 200 000 — монитор 24" Full HD за 6 420 и 30 000 не потрачены)
        if (wantMon && /^fhd/.test(ao.monitor) && /^(work|render3d)$/.test(args.profile || '') && Math.max(+ao.budget || 0, Math.min(capB || 0, (+ao.budget || 0) + 5000)) >= 150000 && !monHz && !monInch && !/(^|[^a-zа-яё0-9])(1080p?|fhd|full\s?hd|фул\s?хд)([^a-zа-яё0-9]|$)/i.test(allU)) { ao.monitor = 'qhd'; log.push('монтаж/3D от 150 000 — монитор 2K'); }
        const aoKey = JSON.stringify(ao); // тот же подбор ещё раз ничего не изменит — просим показать результат (было: шесть одинаковых подборов подряд)
        if (aoKey === lastAuto && auto) { log.push('повтор подбора'); repeats++; results.push({ result: { name, id: p.call.id, text: `Это тот же подбор, результат не изменится: бюджет задаёт программа. Сейчас же вызови propose_build с этими ключами:\n${buildLines(auto.v.b)}\nИтого ${money(auto.r.total)}, ram_qty: ${auto.r.build.ram_qty}${auto.r.build.fan ? ', fan_qty: ' + auto.r.build.fan_qty : ''}.` } }); continue; }
        lastAuto = aoKey;
        let r = null;
        // «сделай нормальный БП, кулер, оперативку» — программа сама берёт детали получше (модель иногда отвечала, что и так всё хорошо)
        if (qualU.length) { ao.quality = qualU; log.push('получше: ' + qualU.join(', ')); }
        if (hddW && !skipU.includes('hdd')) { ao.hdd_gb = hddW; log.push(`жёсткий диск ${hddW >= 1000 ? hddW / 1000 + ' ТБ' : hddW + ' ГБ'} (просил клиент)`); }
        for (const s of [{ psu_w: spec.psu, ram_mhz: spec.mhz }, { psu_w: spec.psu }, { ram_mhz: spec.mhz }, {}, { quality: [] }]) { r = auto1(cat, { ...ao, ...s }); if (r.ok) { Object.assign(ao, s); break; } }
        // с жёстким диском в бюджет не помещается — сборка без него, а клиенту говорим об этом
        let hddCut = false; if (!r.ok && ao.hdd_gb) { const r2 = autoBuild(cat, { ...ao, hdd_gb: 0 }); if (r2.ok) { r = r2; hddCut = true; log.push('с жёстким диском не помещается — без него'); } }
        // свои процессор и плата: 32 ГБ и большой SSD не помещаются — уступаем в объёме, а не выходим за бюджет
        if (!r.ok && ownOk && +ao.budget > 0) for (const s of [{ ram_gb: 16 }, { ram_gb: 16, ssd_gb: 512 }, { ram_gb: 16, ssd_gb: 256 }]) { const r2 = autoBuild(cat, { ...ao, ...s }); if (r2.ok) { r = r2; Object.assign(ao, s); log.push(`чтобы уложиться: память 16 ГБ${s.ssd_gb ? `, SSD ${s.ssd_gb} ГБ` : ''}`); break; } }
        // монитор 144 Гц мог попросить не клиент, а модель — тогда впритык к бюджету тоже берём попроще (было 27.12: комплект за 25 000 и 30 000 → «минимум 28 970» вместо 28 080)
        if (!r.ok && (autoMon || (ao.monitor === 'fhd144' && !gameMon && !monInch && !monHz))) { const r2 = autoBuild(cat, { ...ao, monitor: 'fhd' }); if (r2.ok || (r2.min && r2.min < (r.min || Infinity))) { r = r2; ao.monitor = 'fhd'; } } // впритык к бюджету — монитор попроще, но сборка есть
        // денег не хватает на видеокарту для 2K — с монитором Full HD выходит играбельная сборка; говорим об этом прямо и называем цену настоящего 2K
        // (было 26.12: CS2 в 2K, комплект за 50 000 → монитор 2K 300 Гц и GT 1030, ~49 fps, хотя с Full HD помещается GTX 1660 Ti и ~198 fps; за 40 000 — Full HD без объяснения)
        monNote = null;
        if (r.ok && (ao.monitor === 'qhd' || ao.monitor === '4k') && !skipU.includes('gpu') && !args.gpu_key && !monHz && !monInch && /^(gaming|aaa|esports)$/.test(args.profile || '') && r.fps.esports < 100 && !/([24]\s?[кk]|qhd|uhd|1440p?|2160p?)[^.,\n]{0,12}(монитор|экран)|(монитор|экран)[^.,\n]{0,15}([24]\s?[кk](?![а-яё])|1440|2160|qhd|uhd)/i.test(allU)) {
          const r2 = [{ monitor: 'fhd144' }, { monitor: 'fhd' }].map(m => ({ m, z: autoBuild(cat, { ...ao, ...m, res: 'fhd' }) })).filter(o => o.z.ok && o.z.build.gpu).sort((a, b) => b.z.fps.esports - a.z.fps.esports)[0];
          if (r2 && (!r.build.gpu || r2.z.fps.esports >= r.fps.esports * 1.5)) {
            const RN = RESL[ao.res] || '2K'; let q = null; for (let b = +ao.budget + 1500; b <= +ao.budget * 1.7; b += 1500) { const z = autoBuild(cat, { ...ao, budget: b }); if (z.ok && z.fps.esports >= 150) { q = z; break; } }
            const g2 = cat.byK.get(r2.z.build.gpu), gq = q && cat.byK.get(q.build.gpu), usedT = x => x.f.used || x.f.oldGpu || x.f.hid ? ' (б/у)' : '';
            r = r2.z; Object.assign(ao, r2.m, { res: 'fhd' }); log.push(`для ${RN} видеокарта слаба — монитор Full HD`);
            monNote = `Монитор здесь Full HD, а не ${RN}: на ${RN}-монитор и видеокарту, которая потянет ${RN}, этого бюджета не хватает.${q ? ` Сборка для ${RN} с ${RN}-монитором${gq ? ` и ${gq.f.chip}${usedT(gq)}` : ''} стоит от ${money(q.total)}${periphKinds.length ? ' без клавиатуры и мыши' : ''} — в CS2 в среднем около ${q.fps.esports} fps.` : ''}`; } }
        // названная видеокарта немного не влезает — пробуем диск попроще: дешёвый SSD того же объёма, потом 256 ГБ, и только потом «не хватает»
        // (было 26.12: RTX 3080 за 91 000 → «минимум 93 690», хотя с SSD попроще — 91 750, а с 256 ГБ — 90 370; решение владельца: дешёвый диск тоже предлагать)
        let ssdCut = '', minCut = 0, minNote = '', minOpt = null;
        if (!r.ok && args.gpu_key && +ao.budget > 0 && !skipU.includes('ssd') && /^(gaming|aaa|esports|render3d)$/.test(args.profile || '')) {
          const said = userMsgs.some(t => /(ssd|ссд|диск|накопител)[^\d.,;]{0,15}(512|500)(?!\d)|(?<!\d)(512|500)\s*(гб|gb)?\s*(ssd|ссд)/i.test(t)); if (said && !(+ao.ssd_gb)) ao.ssd_gb = 512;
          const size = +ao.ssd_gb ? `на ${ao.ssd_gb} ГБ` : 'на 480–512 ГБ';
          for (const [o1, note] of [[{ ssd_cheap: true }, `самый дешёвый SSD ${size} (обычно SATA — медленнее NVMe)`], ...(+ao.ssd_gb ? [] : [[{ ssd_gb: 256 }, 'SSD 256 ГБ'], [{ ssd_gb: 256, ssd_cheap: true }, 'самый дешёвый SSD на 240–256 ГБ']])]) {
            const r2 = autoBuild(cat, { ...ao, ...o1 });
            if (r2.ok) { r = r2; Object.assign(ao, o1); ssdCut = note; minCut = 0; log.push('диск попроще, чтобы уложиться: ' + note); break; }
            if (r2.min && r2.min < (minCut || r.min)) { minCut = r2.min; minNote = note; minOpt = o1; }
          }
        }
        // память DDR5, 32 ГБ и большой SSD съели деньги на видеокарту — игровой ПК без видеокарты никому не нужен, уступаем в памяти
        // (было 25.12: «дорого» → 94 470 с 32 ГБ DDR5, SSD 2 ТБ и GT 1030, ~11 fps в тяжёлых играх)
        let relaxed = '';
        if (/^(gaming|aaa|esports)$/.test(args.profile || '') && +ao.budget >= 45000 && !args.gpu_key && !skipU.includes('gpu') && (!r.ok || r.fps.esports < 150) && (+ao.ram_gb > 16 || ao.ram_ddr === 'DDR5' || +ao.ssd_gb > 512)) {
          const g0 = +ao.ram_gb || 16, d0 = +ao.ssd_gb || 512;
          for (const [g, dd, d] of [[g0, '', d0], [16, '', d0], [g0, '', Math.min(d0, 1000)], [16, '', Math.min(d0, 1000)], [16, '', 512]]) {
            const o2 = { ...ao, ram_gb: g, ssd_gb: d }; delete o2.ram_ddr; const r2 = autoBuild(cat, o2); if (!r2.ok || r2.fps.esports < 150 || r2.fps.aaa < 45) continue;
            const was = [g < g0 || ao.ram_ddr === 'DDR5' ? `память ${g} ГБ DDR4 вместо ${g0} ГБ${ao.ram_ddr ? ' ' + ao.ram_ddr : ''}` : '', d < d0 ? `SSD ${d >= 1000 ? '1 ТБ' : d + ' ГБ'} вместо ${d0 >= 1000 ? Math.round(d0 / 1000) + ' ТБ' : d0 + ' ГБ'}` : ''].filter(Boolean).join(', ');
            relaxed = `\nЧтобы денег хватило на нормальную видеокарту, программа взяла: ${was}. ОБЯЗАТЕЛЬНО скажи об этом клиенту и что память и SSD можно увеличить позже за доплату. Прежние большие память и SSD обратно не ставь.`;
            log.push('ради видеокарты: ' + was); r = r2; Object.assign(ao, o2); delete ao.ram_ddr; break;
          }
        }
        // заметная часть бюджета осталась, а профиль для тяжёлых игр в те же деньги даёт больше FPS — берём его (было: «А за 150 000?» — та же сборка, только SSD больше)
        if (r.ok && args.profile === 'gaming' && +ao.budget >= 80000 && r.total < +ao.budget * 0.9) {
          const r2 = autoBuild(cat, { ...ao, profile: 'aaa' });
          if (r2.ok && r2.total > r.total && r2.fps.aaa >= r.fps.aaa && r2.fps.esports >= r.fps.esports && (r2.fps.aaa >= r.fps.aaa * 1.08 || r2.fps.esports >= r.fps.esports * 1.08)) { log.push(`мощнее в тот же бюджет: ${money(r.total)} → ${money(r2.total)}`); r = r2; }
        }
        // цена следующего шага — вместе с мышью и клавиатурой, если клиент просит комплект (было 25.12: «шаг за 47 140» — без них)
        const withP = t => periphKinds.length && periphCost ? ` — это без периферии, а весь комплект с ней около ${money(t + periphCost)}: клиенту называй сумму комплекта` : '';
        // чуть добавить к бюджету — и сборка заметно сильнее (было 25.12: белый ПК для CS2 за 40 000 — GT 1030 и ~60 fps, а за ~41 000 уже GTX 1660 Ti и ~200 fps).
        // Совсем слабая игровая сборка (GT 1030 и ниже) — называем цену нормальной, даже если она на треть дороже: иначе клиент слышал только
        // «скажите, до какой суммы готовы подняться» (решение владельца 25.12.2026)
        const gpuNamed = gpuModels(userMsgs.join('\n')).size > 0; // видеокарту назвал клиент (а не модель сама передала ключ)
        const stepUp = (cur, B0) => {
          if (!B0 || (args.gpu_key && gpuNamed) || !/^(gaming|aaa|esports)$/.test(args.profile || '')) return '';
          const bo = { ...ao }; delete bo.gpu_key;
          const weak = cur.fps.esports < 100; // «нормальная» — от GTX 1660 Ti: сборка с GT 1030 вместо встроенной графики не считается
          const better = u => u.ok && u.total > Math.max(B0, cur.total) && (weak ? u.fps.esports >= 150 : u.fps.esports >= cur.fps.esports * 1.5 || u.fps.aaa >= cur.fps.aaa * 1.5);
          for (const m of weak ? [1.05, 1.1, 1.15, 1.25, 1.36, 1.6, 2.1] : [1.05, 1.1, 1.15]) {
            let u3 = autoBuild(cat, { ...bo, budget: Math.round(B0 * m / 500) * 500 }); if (!better(u3)) continue;
            // самая дешёвая из заметно более сильных — клиенту нужна честная нижняя цена
            // (ниже 50 000 программа берёт корпус и SSD проще, поэтому проверяем и заметно меньшие суммы, а не останавливаемся на первой неудаче)
            if (u3.total > 50000 && Math.max(B0, cur.total) < 49999) { const u4 = autoBuild(cat, { ...bo, budget: 49999 }); if (better(u4)) u3 = u4; }
            for (let b = u3.total - 100, i = 0; i < 7 && b > Math.max(B0, cur.total); i++, b -= 1500) { const u4 = autoBuild(cat, { ...bo, budget: b }); if (better(u4) && u4.total < u3.total) { u3 = u4; b = u3.total + 1400; } }
            const g3 = u3.build.gpu && cat.byK.get(u3.build.gpu), gn = g3 ? `, видеокарта ${g3.f.chip || g3.n.slice(0, 40)}${g3.f.used || g3.f.oldGpu ? ' б/у' : ''}` : '', c3 = cat.byK.get(u3.build.cpu);
            const fp = `CS2 ~${u3.fps.esports} fps вместо ~${cur.fps.esports}, тяжёлые игры ~${u3.fps.aaa} вместо ~${cur.fps.aaa}`;
            log.push(`${m > 1.15 ? 'дороже, но' : 'чуть дороже —'} заметно сильнее: ${money(u3.total)}`);
            // намного дороже бюджета — не навязываем, но сумму модель не должна придумывать (было 25.12: «от 32 000–35 000» при настоящих 39 460)
            if (m > 1.36) return `\nНормальная игровая сборка начинается от ${money(u3.total)}${withP(u3.total)}${gn} (${fp}). Скажи об этом одной фразой; других сумм «от …» не называй.`;
            stepD = askB || prevB ? u3.total - B0 : 0;
            return `\nВажно: ${askB || prevB ? `если клиент добавит ${money(stepD)} К БЮДЖЕТУ (не к цене этой сборки: она дешевле бюджета — так и пиши «добавить к бюджету»)` : `если взять на ${money(u3.total - cur.total)} дороже этой сборки`} (сборка за ${money(u3.total)}${withP(u3.total)}${c3 ? `, процессор ${c3.n.replace(/^(процессор|cpu)\s*/i, '').slice(0, 40)}` : ''}${gn}), она станет намного сильнее: ${fp}. Покажи сборку в его бюджет и одной-двумя фразами ОБЯЗАТЕЛЬНО назови этот вариант с точной суммой — клиент решит сам. Не спрашивай вместо этого, до какой суммы он готов подняться.`;
          }
          return '';
        };
        // белая сборка или водянка стоят дороже — оставляем на них деньги, а не тратим весь бюджет на производительность
        if (look && r.ok) { let bestL = null; const capL = +ao.budget || 0;
          for (const k of capL ? [1, 0.96, 0.92, 0.87, 0.82] : [1]) { const z = k === 1 ? r : autoBuild(cat, { ...ao, budget: Math.round(capL * k) }); if (!z.ok) continue; const b2 = { ...z.build }, R2 = applyLook(cat, b2, look, capL, lookSum, skipU), miss = R2.left.filter(l => l.over > 0).length;
            if (!bestL || miss < bestL.miss) bestL = { z, b2, R2, miss }; if (!miss) break; }
          r = { ...bestL.z, build: bestL.b2, total: lookSum(bestL.b2).sum }; lookR = bestL.R2; if (lookR.done.length) log.push('внешний вид: ' + lookR.done.map(d => d.x.n.slice(0, 32).trim()).join(', ')); }
        if (r.ok) {
          const v = validate(cat, { ...r.build, budget: 0 }, { allowUsed: true }); auto = { r, v };
          text = `Лучший вариант (${r.profile}) за ${money(r.total)}:\n` + buildLines(v.b) + `\nОриентировочно (${RESL[r.res] || 'FHD'}): CS2/Valorant в среднем ~${r.fps.esports} fps на низких-средних (в тяжёлые моменты ниже), тяжёлые игры ~${r.fps.aaa} fps на высоких. Это грубая оценка ±20%.\nЧтобы показать клиенту, вызови propose_build с этими ключами (ram_qty: ${r.build.ram_qty}${r.build.fan ? ', fan_qty: ' + r.build.fan_qty : ''}); можешь заменить отдельные детали по пожеланиям клиента.`;
          // клиент хочет X3D, а в бюджет с ним встаёт слабая видеокарта — говорим прямо и называем вариант без X3D (решение владельца 01.01.2027: 7800X3D с GTX 1660 Ti за 100 000)
          { const cx = ao.cpu_key && cat.byK.get(ao.cpu_key), gx = r.build.gpu && cat.byK.get(r.build.gpu);
            if (cx && /x3d/i.test(cx.n) && (!gx || (gx.f.tier || 0) < 5.5) && /^(gaming|aaa|esports)$/.test(args.profile || '')) { const { cpu_key, ...o2 } = ao, alt = autoBuild(cat, o2);
              if (alt.ok && alt.fps.aaa >= r.fps.aaa * 1.2) { text += `\nВажно: с X3D в этот бюджет встаёт слабая видеокарта (тяжёлые игры ~${r.fps.aaa} fps). Без X3D за ${money(alt.total)} — ${(cat.byK.get(alt.build.cpu) || {}).n ? cat.byK.get(alt.build.cpu).n.slice(0, 40) : 'другой процессор'} и ${(cat.byK.get(alt.build.gpu) || {}).f ? cat.byK.get(alt.build.gpu).f.chip : 'видеокарта сильнее'}: тяжёлые игры ~${alt.fps.aaa}, CS2 ~${alt.fps.esports} fps. Скажи клиенту об этом одной фразой и предложи этот вариант.`; log.push(`X3D со слабой видеокартой — вариант без X3D ${money(alt.total)}`); } } }
          if (isAI) { const g = r.build.gpu && cat.byK.get(r.build.gpu), vv = vram(g), rm = r.build.ram && cat.byK.get(r.build.ram), rg = rm ? (rm.f.gb || 0) * (r.build.ram_qty || 1) : 0, nx = !args.gpu_key && !look ? aiNext(cat, ao, vv) : null;
            aiLine = `${vv ? `Видеопамяти здесь ${vv} ГБ, оперативной — ${rg} ГБ. ` : ''}На такой сборке пойдут ${runs(vv, rg)}.`;
            text = text.replace(/\nОриентировочно \([^\n]*±20%\./, `\nЭто сборка для нейросетей, FPS не называй. ${vv ? `Видеопамять ${vv} ГБ` : 'Видеокарты, пригодной для нейросетей, в этот бюджет не помещается — скажи об этом прямо и не обещай Stable Diffusion'}, оперативная ${rg} ГБ. Пойдёт: ${runs(vv, rg)}.${aiWant ? ` Клиенту нужно: ${aiWant.n} — 4-битной версии надо около ${aiWant.need} ГБ${aiWant.need > vv ? `, в видеопамять ${vv} ГБ целиком она НЕ помещается: скажи об этом прямо${aiWant.need > vv + rg ? ' и что на этой сборке она не пойдёт' : ' и что часть уйдёт в оперативную память, работать будет медленнее'}` : ' — в видеопамять помещается'}.` : ''}`);
            if (nx) { text += `\nСледующая ступень — ${nx.gb} ГБ видеопамяти: сборка с ${nx.chip}${nx.used ? ' (б/у)' : ''} стоит от ${money(nx.total)}. Скажи об этом одной фразой; других сумм не называй.`; log.push(`следующая ступень ${nx.gb} ГБ — от ${money(nx.total)}`); }
            log.push(`нейросети: видеопамять ${vv} ГБ, память ${rg} ГБ`); }
          text += relaxed;
          if (r.build.hdd) { const h = cat.byK.get(r.build.hdd); if (h) text += `\nЖёсткий диск ${h.n.slice(0, 50)} (${money(h.p)}) клиент просил сам — он в сборке и в сумме, скажи об этом одной фразой.`; }
          else if (ao.hdd_gb) { const g = ao.hdd_gb >= 1000 ? ao.hdd_gb / 1000 + ' ТБ' : ao.hdd_gb + ' ГБ'; text += hddCut ? `\nЖёсткий диск на ${g} клиент просил, но с ним сборка в бюджет не помещается — его здесь нет. Скажи об этом одной фразой.` : `\nЖёсткого диска на ${g} в каталоге сейчас нет — в сборке его нет. Скажи об этом клиенту одной фразой и предложи уточнить в WhatsApp.`; if (!hddCut) log.push('жёсткого диска нет в каталоге'); }
          // GTA V, Minecraft, EA FC намного легче «тяжёлых игр» — их оценку на них не переносим (было 26.12: RTX 2060 — «в GTA V примерно 55 fps»)
          { const g = gameOf(userMsgs); lightNote = g && /^(GTA V|Minecraft|Roblox|EA FC|Мира танков)$/.test(g.n) && r.build.gpu ? { fps: r.fps.aaa, gpu: r.build.gpu, weak: r.fps.aaa < 30, line: r.fps.aaa < 30 ? `Видеокарта здесь слабая: ${({ 'Мира танков': '«Мир танков»' })[g.n] || g.n} легче тяжёлых новых игр, но рассчитывайте на низкие настройки.` : `Оценка около ${r.fps.aaa} fps — для тяжёлых новых игр; ${({ 'Мира танков': '«Мир танков»' })[g.n] || g.n} заметно легче, кадров в ${/Minecraft|Roblox|танков/.test(g.n) ? 'нём' : 'ней'} будет больше.` } : null;
            if (lightNote) text += `\nЭта игра намного легче тяжёлых: число ${r.fps.aaa} fps на неё не переноси${lightNote.weak ? ' и не называй; не обещай, что кадров будет много' : ''}. Скажи так: «${lightNote.line}»`; }
          if (goalTopN) { text += `\n${goalTopN}`; goalTopN = null; }
          // видеокарту назвали (или взяли вместо той, которой нет), и сборка вышла дороже бюджета клиента — называем ещё и вариант в бюджет
          // (решение владельца 02.01.2027: «ПК с RTX 2060 за 50 000» → RTX 3060 Ti за 62 920, а вариант в бюджет с GTX 1660 Ti не назван)
          if (args.gpu_key && capB && r.total > capB && !inBudgetNoted) { const alt = autoBuild(cat, { ...ao, gpu_key: undefined, vram_min: undefined, budget: capB }), ag = alt.ok && alt.build.gpu && cat.byK.get(alt.build.gpu);
            if (alt.ok && alt.total <= capB) { inBudgetNoted = true; log.push(`вариант в бюджет: ${money(alt.total)}`);
              text += `\nЭта сборка дороже бюджета клиента (${money(capB)}). Вариант в бюджет тоже назови одной фразой: ${money(alt.total)}${ag ? ` с ${ag.f.chip || 'другой видеокартой'}${ag.f.used || ag.f.oldGpu || ag.f.hid ? ' (б/у)' : ''}` : ' без видеокарты'} — в тяжёлых играх в среднем около ${alt.fps.aaa} fps, в CS2 около ${alt.fps.esports}. Предложи переключиться на него, если бюджет важнее.`; } }
          // с монитором, а клавиатуру и мышь не просили: называем, влезает ли самый дешёвый комплект (было 01.01.2027: «в 40 000 не уложится», а комплект за 690 влезал)
          if (r.build.mon && cat.ex && !periphKinds.length && +args.budget) { const kit = cat.ex.items.filter(x => /^per\.set/.test(x.c) && !usedX(x)).sort((a, b) => a.p - b.p)[0];
            if (kit) text += `\nЕсли говоришь о клавиатуре и мыши: самый дешёвый комплект в каталоге — ${money(kit.p)}, вместе со сборкой — ${money(r.total + kit.p)}, это ${r.total + kit.p <= +args.budget ? 'в пределах' : 'выше'} бюджета клиента. Не пиши, что не влезет, если влезает.`; }
          if (r.relaxed) text += `\nЧтобы не ставить процессор слабее, ${[r.relaxed.ram_gb ? `памяти ${r.relaxed.ram_gb} ГБ` : '', r.relaxed.ssd_gb ? 'SSD на 1 ТБ' : ''].filter(Boolean).join(' и ')} вместо запрошенного. Скажи об этом клиенту одной фразой и предложи увеличить позже или вернуть, если это важнее процессора.`;
          if (monNote) text += `\nКлиент хотел 2K. Обязательно скажи: «${monNote}» Кадры называй для Full HD.`;
          if (ssdCut) text += `\nДиск здесь попроще (${ssdCut}): с диском получше сборка с этой видеокартой в бюджет не помещается. Скажи об этом клиенту одной фразой, назови объём диска как в сборке.`;
          log.push(`подбор ${args.profile} ${money(+args.budget || 0)} → ${money(r.total)}`);
          // было 25.12: «памяти в будущем можно докупить», а на плате два слота и оба заняты
          { const mf = v.b.mb && v.b.mb.f, rm = v.b.ram; if (mf && rm && mf.ramSlots && (rm.f.sticks || 1) * rm.q >= mf.ramSlots) text += `\nСлотов памяти на плате ${mf.ramSlots}, все заняты: не пиши, что память можно «докупить» или «добавить» — планки придётся заменить на большие.`; }
          { const M = specMiss(spec, v.b); if (M.length) { text += `\nКлиент просил: ${M.join('; ')} — подходящей по каталогу и бюджету нет. Скажи об этом прямо и не пиши «точно под ваши требования».`; log.push('не нашлось: ' + M.join('; ')); } }
          // заметная часть бюджета не потрачена: значит, мощнее в эти деньги не собрать — пусть консультант честно скажет, сколько стоит следующий шаг
          const B0 = look ? 0 : +args.budget || 0; let upOffer = null; // у белой сборки и водянки суммы «следующих вариантов» были бы без них — не называем
          if (B0 && B0 - r.total >= Math.max(5000, B0 * (/^(work|render3d)$/.test(args.profile || '') ? 0.04 : 0.08)) && /^(gaming|aaa|esports|render3d|work)$/.test(args.profile || '') && !args.gpu_key) {
            // ближайший заметно более мощный вариант: сначала чуть дороже бюджета, потом дальше (иначе называли бы сумму выше, чем нужно)
            const cg = r.build.gpu && cat.byK.get(r.build.gpu); let up = null, ug = null;
            for (const m of [1.1, 1.2, 1.35]) {
              const u2 = autoBuild(cat, { ...ao, budget: Math.round(B0 * m) }), g2 = u2.ok && u2.build.gpu && cat.byK.get(u2.build.gpu);
              // 3D: «следующий шаг» — только с видеокартой сильнее или с большей видеопамятью (в монтаже шаг может быть и процессором)
              // (было 31.12: 3D за 100 000 с RTX 3070 → «следующий шаг — с RTX 3060 Ti за 104 470»)
              const gT = x => x ? x.f.tier || 0 : 0, proOk = args.profile !== 'render3d' || !cg || (gT(g2) >= gT(cg) && (gT(g2) > gT(cg) * 1.02 || vram(g2) > vram(cg)));
              if (g2 && proOk && u2.total > B0 && u2.build.gpu !== r.build.gpu && (u2.fps.aaa >= r.fps.aaa * 1.15 || u2.fps.esports >= r.fps.esports * 1.15 || (args.profile === 'render3d' && cg && (gT(g2) > gT(cg) * 1.02 || vram(g2) > vram(cg))))) { up = u2; ug = g2; break; }
            }
            if (up) {
              text += `\nДо бюджета клиента остаётся ${money(B0 - r.total)}: заметно мощнее в эти деньги не собрать${cg ? ` (следующая по силе видеокарта после ${cg.f.chip || 'текущей'} в каталоге дороже)` : ''}. Следующий шаг — сборка с ${ug.f.chip || ug.n}${ug.f.used || ug.f.oldGpu ? ' (б/у — так и напиши)' : ''} за ${money(up.total)}${withP(up.total)} (тяжёлые игры ~${up.fps.aaa} fps вместо ~${r.fps.aaa}, CS2 ~${up.fps.esports} вместо ~${r.fps.esports}). Скажи клиенту об этом одной фразой: что сэкономили и сколько стоит следующий шаг.`;
              log.push(`остаток ${money(B0 - r.total)}, следующий шаг ${money(up.total)}`);
              // модель эту фразу иногда пропускала — при заметном остатке допишем сами
              if (!periphKinds.length && B0 - r.total >= Math.max(10000, B0 * 0.1) && /^(gaming|aaa|esports)$/.test(args.profile || '')) upOffer = { from: r.build.gpu, total: up.total, line: `До бюджета осталось ${money(B0 - r.total)}: заметно мощнее в эти деньги не собрать. Следующий шаг — сборка с ${ug.f.chip || ug.n.slice(0, 40)}${ug.f.used || ug.f.oldGpu ? ' (б/у)' : ''} за ${money(up.total)}: в тяжёлых играх в среднем около ${up.fps.aaa} fps вместо ${r.fps.aaa}.` };
            } else if (/^(work|render3d)$/.test(args.profile || '')) {
              // было 25.12: здесь стояло «мощнее не собрать, видеокарта сильнее стоит дороже» — при остатке 103 000 это была неправда
              text += `\nДо бюджета клиента остаётся ${money(B0 - r.total)}. Скажи об этом одной фразой с суммой и предложи, на что их потратить: охлаждение получше${r.build.cpu && /\bi9|ultra\s*9|ryzen\s*9/i.test((cat.byK.get(r.build.cpu) || {}).n || '') ? ' (для этого процессора под долгой нагрузкой — в первую очередь)' : ''}, второй диск или монитор (64 ГБ памяти не предлагай — если бы они помещались, программа бы их поставила). НЕ пиши, что мощнее собрать нельзя или что детали сильнее не помещаются в бюджет, — программа этого не проверяла.`;
              log.push(`остаток ${money(B0 - r.total)}`);
            }
          }
          if (!/следующий шаг/.test(log[log.length - 1] || '')) text += stepUp(r, B0);
          // большой остаток бюджета, а видеокарта б/у — одной фразой предлагаем и новую, если она помещается (решение владельца 26.12.2026)
          // (было: RDR 2 в 4K за 140 000 → 109 750 с б/у RTX 3080 и ни слова о новой RTX 5070 за 138 720)
          newOffer = null;
          // в прошлом варианте была б/у видеокарта сильнее, а теперь программа ставит новую — объясняем и называем вариант с прежней
          // (было 26.12: CS2, 100 000 → б/у RTX 3080, а на 120 000 — новая RTX 5060 Ti слабее, и ни слова об этом)
          { const pg = build && build.gpu && cat.byK.get(build.gpu), ng0 = r.build.gpu && cat.byK.get(r.build.gpu), U = x => !!(x.f.used || x.f.hid || x.f.oldGpu);
            if (pg && ng0 && U(pg) && !U(ng0) && !wantNew && !args.gpu_key && B0 && (pg.f.tier || 0) > (ng0.f.tier || 0) * 1.03) {
              const w = autoBuild(cat, { ...ao, gpu_key: pg.k });
              if (w.ok && w.fps.aaa > r.fps.aaa) { const same = Math.abs(w.fps.esports - r.fps.esports) <= r.fps.esports * 0.03, pn = pg.f.chip || pg.n.slice(0, 30), nn = ng0.f.chip || ng0.n.slice(0, 30);
                newOffer = { from: r.build.gpu, total: w.total, line: `Вместо б/у ${pn} из прошлого варианта здесь новая ${nn}: ${same ? 'в CS2 кадров столько же, а ' : ''}в тяжёлых играх немного меньше — в среднем около ${r.fps.aaa} fps вместо ${w.fps.aaa}. Если новизна не важна, с б/у ${pn} сборка выйдет на ${money(w.total)}${periphKinds.length && !skipU.length ? ' (без клавиатуры и мыши)' : ''}.` };
                text += `\nВ прошлом варианте у клиента была б/у ${pn} — она сильнее. Объясни замену и назови вариант с ней: «${newOffer.line}»`; log.push(`прошлая карта сильнее: с ней ${money(w.total)}`); }
            } }
          const oldG = r.build.gpu && cat.byK.get(r.build.gpu), usedG = x => !!(x && (x.f.used || x.f.hid || x.f.oldGpu));
          if (usedG(oldG) && !args.gpu_key && !wantNew && B0 && B0 - r.total >= Math.max(10000, B0 * 0.1) && /^(gaming|aaa|esports|render3d|work)$/.test(args.profile || '')) {
            const n = autoBuild(cat, { ...ao, gpu_new: true, gpu_used: false }), ng = n.ok && n.build.gpu && cat.byK.get(n.build.gpu);
            if (ng && !usedG(ng) && n.total <= B0 && n.fps.aaa >= r.fps.aaa * 0.93 && (args.profile !== 'esports' || n.fps.esports >= r.fps.esports * 0.93)) {
              const gb = z => { const x = z.build.ram && cat.byK.get(z.build.ram); return x ? (x.f.gb || 0) * (z.build.ram_qty || 1) : 0; }, sz = z => { const x = z.build.ssd && cat.byK.get(z.build.ssd); return x ? x.f.gb || 0 : 0; };
              const dg = v2 => v2 >= 960 ? `${Math.round(v2 / 1000)} ТБ` : `${v2} ГБ`, cn = z => ((cat.byK.get(z.build.cpu) || {}).n || '').match(/(?:ryzen\s?\d\s?\d{4}\w*|i\d-\d{4,5}\w*|xeon\s?\S+|ultra\s?\d\s?\d{3}\w*)/i);
              const less = [gb(n) < gb(r) ? `памяти ${gb(n)} ГБ вместо ${gb(r)}` : '', sz(n) < sz(r) * 0.9 ? `SSD ${dg(sz(n))} вместо ${dg(sz(r))}` : '', n.build.cpu !== r.build.cpu && cn(n) && n.fps.esports < r.fps.esports * 0.97 ? `процессор попроще (${cn(n)[0]})` : ''].filter(Boolean);
              newOffer = { from: r.build.gpu, total: n.total, line: `Есть и вариант с новой видеокартой ${ng.f.chip || ng.n.slice(0, 40)} — ${money(n.total)}${periphKinds.length && !skipU.length ? ' (без клавиатуры и мыши)' : ''}: в тяжёлых играх в среднем около ${n.fps.aaa} fps вместо ${r.fps.aaa}${less.length ? ', но ' + less.join(' и ') : ''}.` };
              text += `\nВ бюджет помещается и сборка с НОВОЙ видеокартой. Покажи основную сборку и одной фразой предложи этот вариант: «${newOffer.line}» Клиент решит сам. Не говори, что новая видеокарта в бюджет не помещается.`;
              log.push(`есть с новой видеокартой: ${money(n.total)}`);
            }
          }
          // осталась заметная часть бюджета, а видеокарта сильнее в него не помещается — говорим об этом прямо и называем цену сборки со следующей
          // (было 26.12: CS2 в 4K за 130 000 → 110 470 с б/у RTX 3080 и ни слова, почему 19 530 не потрачены)
          // и в полном комплекте с клавиатурой и мышью — тоже (было 27.12: CS2 в 4K, комплект за 150 000 → 127 840, остаток не объяснён)
          if (!newOffer && !args.gpu_key && !gpuCap && oldG && B0 - r.total >= Math.max(10000, B0 * 0.1) && B0 && /^(gaming|aaa|esports)$/.test(args.profile || '') && !/Следующий шаг|намного сильнее|Нормальная игровая сборка/.test(text)) {
            const nx = (cat.bySlot.gpu || []).filter(x => (x.f.tier || 0) >= (oldG.f.tier || 0) * 1.04 && !x.f.hid && (!wantNew || !usedG(x))).sort((a, b) => a.p - b.p)[0];
            const w = nx && autoBuild(cat, { ...ao, gpu_key: nx.k }), inB = !!(w && w.ok); let u = inB ? w : null;
            // самая дешёвая сборка со следующей картой, в которой и CS2 не медленнее (на самом минимуме процессор слабее)
            if (w && !inB && w.min > B0 && w.min <= B0 * 1.35) for (let i = 0; i < 6; i++) { const z = autoBuild(cat, { ...ao, gpu_key: nx.k, budget: w.min + i * 1000 }); if (z.ok && (!u || z.fps.esports > u.fps.esports)) u = z; if (u && u.fps.esports >= r.fps.esports) break; }
            if (u && u.ok && u.fps.aaa > r.fps.aaa && u.fps.esports >= r.fps.esports * 0.9) {
              const nm = x => x.f.chip || x.n.slice(0, 40), st = usedG(nx) ? 'б/у' : 'новая', fp = `${args.profile === 'esports' ? (Math.abs(u.fps.esports - r.fps.esports) <= r.fps.esports * 0.03 ? 'в CS2 кадров примерно столько же, ' : `в CS2 в среднем около ${u.fps.esports} fps вместо ${r.fps.esports}, `) : ''}в тяжёлых играх в среднем около ${u.fps.aaa} fps вместо ${r.fps.aaa}`;
              newOffer = { from: r.build.gpu, total: u.total, line: inB ? `В бюджет помещается и видеокарта сильнее — ${nm(nx)} (${st}): сборка с ней стоит ${money(u.total)}${periphKinds.length ? ' без клавиатуры и мыши' : ''}, ${fp}.`
                : `До бюджета осталось ${money(B0 - r.total)}: видеокарта сильнее ${nm(oldG)} в него не помещается. Следующая — ${nm(nx)} (${st}), сборка с ней стоит от ${money(u.total)}${periphKinds.length ? ' без клавиатуры и мыши' : ''}: ${fp}.` };
              text += `\nСборка заметно дешевле бюджета. Объясни это клиенту: «${newOffer.line}» Не пиши просто «в бюджет укладывается с запасом».`;
              log.push(`остаток ${money(B0 - r.total)}, видеокарта сильнее${inB ? '' : ' — от'} ${money(u.total)}`);
            }
          }
          if (!newOffer && upOffer) newOffer = upOffer;
          if (goalMin) text += `\nБюджет клиент не назвал — это самая дешёвая сборка, где по оценке ${goalN} в среднем не меньше ${goal} fps (в тяжёлые моменты ниже). Скажи об этом и спроси, на какой бюджет он рассчитывает.`;
          // в бюджет цель по кадрам не помещается — называем точную сумму, с которой она достигается (было 26.12: 60 000 → 292 fps «немного не дотягивает», а про 67 420 ни слова)
          else if (goal && goalK && B0 && !args.gpu_key && !skipU.includes('gpu') && r.fps[goalK] < goal * 0.99) {
            // монитор клиент не просил — он остался из сборки на странице; без него цель в бюджет помещается — так и говорим
            // (было 28.12: «Для CS2 на 300 fps, бюджет 70 000» → 66 290 с монитором и «нужна сборка за 75 700», а без монитора 330 fps за 68 330)
            const mon0 = monW === undefined && r.build.mon && cat.byK.get(r.build.mon), nm0 = mon0 && autoBuild(cat, { ...ao, monitor: 'none', budget: B0 }), ng0 = nm0 && nm0.ok && nm0.build.gpu && nm0.fps[goalK] >= goal && cat.byK.get(nm0.build.gpu);
            if (ng0) { newOffer = { from: r.build.gpu, total: nm0.total, line: `Монитор из вашей сборки (${money(mon0.p)}) занимает часть бюджета: без него ${goalN} в среднем от ${goal} fps выходит уже в ${money(B0)} — сборка за ${money(nm0.total)} с ${ng0.f.chip || ng0.n.slice(0, 40)}${ng0.f.used || ng0.f.hid || ng0.f.oldGpu ? ' (б/у)' : ''}, там около ${nm0.fps[goalK]} fps.`, drop: /(нужн[аоы]?|потребуется|понадобится|надо)\s+(\S+\s+){0,2}(сборк|бюджет|доплат)|(бюджет|доплат)[а-яё]*\s+(\S+\s+){0,2}(побольше|больше|выше)/i };
              text += `\nКлиент хочет ${goal} fps, а с монитором из его сборки в бюджет выходит около ${r.fps[goalK]}. Монитор клиент сам не просил. Скажи об этом: «${newOffer.line}» Не пиши, что для ${goal} fps нужен бюджет больше.`; log.push(`${goal} fps — без монитора ${money(nm0.total)}`); }
            const z = !ng0 && reach(Math.ceil(B0 / 1000) * 1000 + 1000, Math.max(B0 * 1.6, B0 + 30000)), zg = z && cat.byK.get(z.build.gpu);
            if (z) { newOffer = { from: r.build.gpu, total: z.total, line: `Чтобы ${goalN} было в среднем от ${goal} fps, нужна сборка за ${money(z.total)}${periphKinds.length && !skipU.length ? ' (без клавиатуры и мыши)' : ''} — с ${zg.f.chip || zg.n.slice(0, 40)}${zg.f.used || zg.f.hid || zg.f.oldGpu ? ' (б/у)' : ''}, там около ${z.fps[goalK]} fps.` };
              text += `\nКлиент хочет ${goal} fps, а в его бюджет выходит около ${r.fps[goalK]}. Скажи об этом и назови точную сумму: «${newOffer.line}»`; log.push(`${goal} fps — от ${money(z.total)}`); }
          }
          if (gpuCap && !args.gpu_key) {
            const g1 = r.build.gpu && cat.byK.get(r.build.gpu), c1 = (cat.bySlot.gpu || []).filter(x => (!wantNew || (!x.f.used && !x.f.oldGpu)) && x.p <= gpuCap * 1.03).sort((a, b) => (b.f.tier || 0) - (a.f.tier || 0) || a.p - b.p)[0];
            if (g1 && g1.p > gpuCap * 1.03) text += c1 ? `\nКлиент назвал цену видеокарты около ${money(gpuCap)}, а здесь ${g1.f.chip || g1.n.slice(0, 40)} за ${money(g1.p)}. ${c1.f.used || c1.f.hid ? 'Б/у видеокарта' : 'Видеокарта'} в его цену ЕСТЬ: ${c1.k} | ${c1.n.slice(0, 60)} | ${money(c1.p)} — не пиши, что таких нет. Если общий бюджет позволяет, оставь более мощную, но честно скажи, что она дороже названной цены, и назови ${c1.f.chip || 'карту подешевле'} за ${money(c1.p)} как вариант.`
              : `\n${wantNew ? 'Новых видеокарт' : 'Видеокарт'} до ${money(gpuCap)} в каталоге действительно нет — скажи об этом клиенту.`;
          }
          if (askB && periphKinds.length) text += `\nКлиент просил ещё: ${periphKinds.join(', ')}. На них остаётся ${money(askB - r.total)}: найди по одному товару каждого вида через search_catalog (max_price по этой сумме) и передай их ключи в propose_build в extra_keys — клиент увидит их карточками рядом со сборкой.`;
        } else { text = r.min ? `В ${money(+args.budget || 0)} собрать не получится: минимум около ${money(minCut || r.min)}${minCut ? ` (${minNote}), а с быстрым SSD побольше — ${money(r.min)}; «минимальной» называй только первую сумму` : ''}.` + (args.gpu_key ? ` Это с видеокартой, которую назвал клиент. Покажи клиенту эту сборку (auto_build с тем же gpu_key и бюджетом ${money(Math.ceil((minCut && minCut <= +args.budget * 1.05 ? minCut : r.min) / 1000) * 1000)}, затем propose_build) и честно скажи, на сколько она выходит за его бюджет; одной фразой предложи и вариант в его бюджете с видеокартой попроще.` : '') : 'Не удалось собрать — в каталоге нет подходящих деталей.'; log.push(`подбор ${args.profile} ${money(+args.budget || 0)} → не влезает (мин. ${money(minCut || r.min || 0)})`);
          // чуть-чуть не хватает — сразу даём ближайшую сборку, а не «не получилось» (было: полный комплект за 30 000 при минимуме 28 830 + клавиатура и мышь)
          // минимум — по задаче клиента: офисный вариант, который модель попробовала сама, для игр не годится (было 27.12: CS2 за 10 000 → «самая дешёвая — 16 480», а это офисный ПК; для CS2 — 21 550)
          if (r.min && capB && r.min > capB * 1.35) { const off = args.profile === 'office'; if (!tooLow || (tooLow.off && !off) || (off === tooLow.off && r.min < tooLow.min)) tooLow = { B: capB, min: r.min, off }; }
          // и с видеокартой, которую назвал клиент, — тоже (было 27.12: «но видюха GTX 1660» в комплект за 50 000 — не хватало ~140 сом, модель по кругу
          // просила тот же бюджет, программа снова урезала его на периферию, и клиент получил «не получилось подобрать»)
          // с диском попроще выходит дешевле — показываем её, а не сборку с быстрым SSD (было 28.12: «минимум 77 690 с SATA SSD», а показана 80 310 с NVMe)
          const min3 = minCut && minOpt && minCut < r.min ? minCut : r.min;
          if (r.min && capB && min3 <= capB * (args.gpu_key ? 1.15 : 1.35)) {
            let r3 = autoBuild(cat, { ...ao, ...(min3 < r.min ? minOpt : {}), budget: Math.ceil(min3 / 500) * 500 });
            if (min3 < r.min && !r3.ok) r3 = autoBuild(cat, { ...ao, budget: Math.ceil(r.min / 500) * 500 }); const cut3 = min3 < r.min && r3.ok && r3.total < r.min;
            if (r3.ok) { auto = { r: r3, v: validate(cat, { ...r3.build, budget: 0 }, { allowUsed: true }) };
              text += `\nБлижайшая сборка — ${money(r3.total)}:\n${buildLines(auto.v.b)}\n${isAI ? `${vram(cat.byK.get(r3.build.gpu)) ? `Видеопамять ${vram(cat.byK.get(r3.build.gpu))} ГБ` : 'Видеокарты, пригодной для нейросетей, здесь нет'}: пойдут ${runs(vram(cat.byK.get(r3.build.gpu)), 16)}. FPS не называй.` : `Оценка: CS2/Valorant в среднем ~${r3.fps.esports} fps, тяжёлые игры ~${r3.fps.aaa} fps.`} Покажи её через propose_build (budget: ${r3.total}, ram_qty: ${r3.build.ram_qty}${r3.build.fan ? ', fan_qty: ' + r3.build.fan_qty : ''}), прямо скажи, что в бюджет не уложиться и на сколько дороже, и честно опиши, на что её хватит.${cut3 ? ` Диск в ней — ${minNote}: скажи об этом клиенту.` : ''}`; log.push(`ближайшая ${money(r3.total)}`); overNoted = true; text += stepUp(r3, +args.budget || 0); }
          } }
      } else if (name === 'search_parts' && ++searches > 3) { text = 'Поиск исчерпан. Используй уже найденное или сборку из auto_build и вызови propose_build.';
      } else if (name === 'search_parts') { text = search(cat, args); if (args._near) nearCpu = args._near; log.push(`поиск ${args.slot} «${args.query || ''}»`); }
      else if (name === 'propose_build') {
        // модель прислала только заменённую деталь — остальное из текущей сборки (или из подбора программы)
        const base = build || (auto && auto.r.build) || null;
        for (const id of skipU) { if (args[id]) log.push('убрано (у клиента своё): ' + id); delete args[id]; if (id === 'case') { delete args.fan; delete args.fan_qty; delete args.ctl; } if (id === 'ram') delete args.ram_qty; }
        if (base && !(args.cpu && args.mb)) { const filled = []; for (const id of SLOT_IDS) if (args[id] === undefined && base[id] && !skipU.includes(id) && !(skipU.includes('case') && /^(fan|ctl)$/.test(id)) && (id !== 'mon' || wantMon)) { args[id] = base[id]; filled.push(id); } if (!args.ram_qty && base.ram_qty && args.ram === base.ram) args.ram_qty = base.ram_qty; if (!args.fan_qty && base.fan_qty && args.fan === base.fan) args.fan_qty = base.fan_qty; if (filled.length) log.push('дополнено из текущей сборки: ' + filled.join(', ')); }
        if (wantMon && !args.mon && base && base.mon) { args.mon = base.mon; log.push('монитор оставлен'); }
        if (hddW && !args.hdd) { const hb = (auto && auto.r && auto.r.build && auto.r.build.hdd) || (base && base.hdd); if (hb) { args.hdd = hb; log.push('жёсткий диск оставлен'); } }
        // модель назвала бюджет меньше настоящего (500 вместо 43 500 — сумма в долларах; 200 000 при цели «500 fps» за 310 000)
        if (+args.budget > 0 && askB && +args.budget < askB * 0.5) args.budget = askB;
        if (+args.budget > 0 && goalB && +args.budget < goalB) args.budget = goalB;
        if (+args.budget > 0) turnBudget = +args.budget; else if (turnBudget) { args.budget = turnBudget; log.push(`бюджет ${money(turnBudget)} оставлен`); }
        // вентиляторы корпуса, которые подобрала программа, модель иногда забывает передать — возвращаем
        { const src = [auto && auto.r.build, build].find(z => z && z.fan && z.case === args.case); if (!args.fan && src) { args.fan = src.fan; args.fan_qty = src.fan_qty; if (!args.ctl && src.ctl) args.ctl = src.ctl; } else if (args.fan && src && src.fan === args.fan && !args.fan_qty) args.fan_qty = src.fan_qty; }
        // белые детали и водянку, о которых просил клиент, ставит программа
        let lookCh = null; if (look) { const R2 = applyLook(cat, args, look, +args.budget || capB || 0, lookSum, skipU); lookR = R2.done.length || !lookR ? R2 : { done: [], left: R2.left }; if (R2.done.length) { lookCh = R2; log.push('внешний вид: ' + R2.done.map(d => d.x.n.slice(0, 32).trim()).join(', ')); } }
        // карта не входит в корпус или мощной карте не хватает обдува — программа сама ставит подходящий корпус и вентиляторы
        // (было: RTX 3080 305 мм в корпусе до 280 мм; б/у RTX 2060 в корпусе без вентиляторов — модель предупреждения игнорировала)
        { const at = k => args[k] && cat.byK.get(String(args[k]).trim()), g = at('gpu'), cs = at('case'), mb = at('mb'), cl = at('cooler');
          if (cs && mb && cs.f.slot === 'case') {
            const air = (cs.f.fans || 0) + (at('fan') ? +args.fan_qty || 1 : 0), okFit = fits(cs.f, g && g.f, cl && cl.f);
            if (!okFit || (g && (g.f.w || 0) >= 150 && air < 2)) {
              const q0 = { ff: mb.f.ff, gpu: g && g.f, cool: cl && cl.f, white: /white|\bwh\b|бел/i.test(cs.n), argb: at('fan') ? !!at('fan').f.argb : ((+args.budget || capB) ? (+args.budget || capB) - (at('mon') ? at('mon').p : 0) > CHEAP_MAX : (g && g.f.w >= 150)) };
              let n = (okFit && caseSet(cat, { ...q0, cases: [cs], cases1: true, low: 2 })) || caseSet(cat, q0) || caseSet(cat, { ...q0, white: false }) || caseSet(cat, { ...q0, argb: false, white: false });
              const v0 = validate(cat, { ...args, budget: 0 }, { allowUsed, keepUsed, gpuUsed: !wantNew }), old = cs.p + (at('fan') ? at('fan').p * (+args.fan_qty || 1) : 0) + (at('ctl') ? at('ctl').p : 0);
              // корпус совсем без вентиляторов к мощной карте не показываем, даже если обдув не помещается в бюджет: берём самый дешёвый вариант с обдувом и прямо говорим о доплате
              // (было 26.12: RTX 3080 с SSD 512 ГБ за 91 000 — корпус без вентиляторов и только предупреждение)
              const overB = x => +args.budget > 0 && v0.total - old + x.p > +args.budget;
              if (okFit && !air && (!n || overB(n))) {
                const m = caseSet(cat, { ...q0, white: userMsgs.some(t => /(^|[^а-яё])бел(ый|ая|ое|ые|ого|ую|ом|ым|ых)(?![а-яё])|white/i.test(t)) });
                if (m && (!n || m.p < n.p)) n = m;
                if (n && overB(n)) { airCap = Math.max(airCap, v0.total - old + n.p); log.push(`обдув важнее бюджета: ${money(airCap)}`); }
              }
              if (n && (!overB(n) || !okFit || !air)) { log.push(`корпус и обдув: ${n.case.n.slice(0, 40)}${n.fan ? ' + вентиляторы ×' + n.q : ''}`); if (n.case !== cs) caseSwap = n.case; args.case = n.case.k; if (n.fan) { args.fan = n.fan.k; args.fan_qty = n.q; } else { delete args.fan; delete args.fan_qty; } if (n.ctl) args.ctl = n.ctl.k; else delete args.ctl; }
            } } }
        if (airCap && +args.budget > 0 && +args.budget < airCap) args.budget = airCap; // доплату за обдув программа разрешила сама
        // сколько мест под вентиляторы, в названии корпуса не сказано — больше двух не кладём
        { const cs = args.case && cat.byK.get(String(args.case).trim()); if (args.fan && cs) { const room = cs.f.fmax != null ? cs.f.fmax - (cs.f.fans || 0) : 2; if (room < 1) { delete args.fan; delete args.fan_qty; delete args.ctl; } else if ((+args.fan_qty || 1) > room) args.fan_qty = room; } }
        // клиент просил «нормальный БП», а модель оставила простой — программа ставит Gold с запасом сама
        if (qualU.includes('psu') && args.psu) { const ps = cat.byK.get(String(args.psu).trim()), gp = args.gpu && cat.byK.get(String(args.gpu).trim());
          const GOLD = x => /gold|plat|titan/i.test((x.f.cert || '') + ' ' + x.n);
          if (ps && !GOLD(ps) && (!build || !build.psu || build.psu === ps.k)) { // модель сама выбрала другой БП — оставляем её выбор const need = Math.max(ps.f.w || 0, gp && (gp.f.w || 0) >= 200 ? 750 : 650);
            const alt = (cat.bySlot.psu || []).filter(x => !x.f.used && (x.f.w || 0) >= need && GOLD(x)).sort((a, b) => a.p - b.p)[0];
            if (alt) { args.psu = alt.k; log.push('БП получше: ' + alt.n.slice(0, 40)); args.reply = `${String(args.reply || '').trim()} Блок питания заменили на ${alt.n.replace(/^блок питания\s*/i, '').slice(0, 45)} (${money(alt.p)}).`; } } }
        // «нормальную оперативку» — та же ёмкость, но быстрее (DDR5 от 6000, DDR4 от 3200), если модель оставила прежнюю
        if (qualU.includes('ram') && args.ram && build && build.ram === String(args.ram).trim()) { const rm = cat.byK.get(build.ram), q0 = +args.ram_qty || build.ram_qty || 1;
          if (rm && rm.f.mhz && rm.f.mhz < (rm.f.ddr === 'DDR5' ? 6000 : 3200)) { const gb = (rm.f.gb || 0) * q0, MIN = rm.f.ddr === 'DDR5' ? 6000 : 3200;
            const alt = (cat.bySlot.ram || []).filter(x => !x.f.used && x.f.ddr === rm.f.ddr && x.f.mhz >= MIN && (!x.f.only || x.f.only === rm.f.only || !rm.f.only)).map(x => ({ x, q: x.f.sticks >= 2 && x.f.gb >= gb ? 1 : x.f.sticks === 1 && x.f.gb * 2 >= gb ? 2 : 0 })).filter(o => o.q).sort((a, b) => a.x.p * a.q - b.x.p * b.q)[0];
            if (alt) { args.ram = alt.x.k; args.ram_qty = alt.q; log.push('память получше: ' + alt.x.n.slice(0, 40)); args.reply = `${String(args.reply || '').trim()} Память заменили на более быструю: ${alt.x.n.slice(0, 50)}.`; } } }
        // процессора, который назвал клиент, нет, а модель поставила заметно слабее ближайших по силе — один раз просим заменить (было 01.01.2027: i5-13600K → i5-12400F)
        if (nearCpu && !nearNudged && args.cpu && !args.cpu_key) { const cx = cat.byK.get(String(args.cpu).trim()); if (cx && cx.f.slot === 'cpu' && cpuGame(cx.f, cx.n) < nearCpu.g0 - 0.8) { nearNudged = true; log.push('проверка: процессор слабее названного клиентом');
          results.push({ result: { name, id: p.call.id, text: `Клиент назвал процессор, которого нет, — нужен ближайший по силе, а «${cx.n.slice(0, 50)}» заметно слабее. Возьми один из: ${nearCpu.keys.join(', ')} (подходящую к нему плату подбери сам или через auto_build с cpu_key) и вызови propose_build снова.` } }); continue; } }
        // игровая сборка с одной планкой памяти — просим две (решение владельца 01.01.2027: 8 ГБ одной планкой ради блока 750 Вт «на будущее»)
        { const rx = args.ram && cat.byK.get(String(args.ram).trim()), gx = args.gpu && cat.byK.get(String(args.gpu).trim());
          if (!ramNudged && rx && rx.f.slot === 'ram' && gx && (rx.f.sticks || 1) * Math.max(1, +args.ram_qty || 1) < 2 && /^(gaming|aaa|esports)$/.test(lastProf || 'gaming')) { ramNudged = true; log.push('проверка: одна планка памяти');
            results.push({ result: { name, id: p.call.id, text: `В игровой сборке память должна стоять двумя планками (двухканальный режим), иначе FPS заметно ниже. Поставь ram_qty: 2 (или комплект из двух); если не помещается в бюджет — сэкономь на другом (например, блок питания без запаса на будущее), а не на второй планке. Вызови propose_build снова.` } }); continue; } }
        // заметный остаток бюджета, а видеокарта помещается сильнее — один раз просим её поставить (решение владельца 01.01.2027: CS2 360 Гц — 33 000 не потрачены при б/у RTX 3070)
        if (!gpuUpNudged && capB && args.gpu && /^(gaming|aaa|esports)$/.test(lastProf || 'gaming')) { const v0 = validate(cat, { ...args, budget: 0 }, { allowUsed: true }), g0 = cat.byK.get(String(args.gpu).trim()), left0 = capB - v0.total - ((Array.isArray(args.extra_keys) ? args.extra_keys : []).reduce((s2, k) => s2 + ((cat.ex && cat.ex.byK.get(String(k).trim())) || {}).p || 0, 0));
          if (g0 && g0.f.slot === 'gpu' && left0 >= Math.max(20000, capB * 0.12)) {
            const up = (cat.bySlot.gpu || []).filter(x => (x.f.tier || 0) > (g0.f.tier || 0) * 1.08 && x.p - g0.p <= left0 && (allowUsed || !x.f.used || !wantNew) && !(wantNew && (x.f.used || x.f.oldGpu)) && validate(cat, { ...args, gpu: x.k, budget: 0 }, { allowUsed: true }).ok).sort((a, b) => (b.f.tier || 0) - (a.f.tier || 0) || a.p - b.p)[0];
            if (up) { gpuUpNudged = true; log.push(`проверка: остаток ${money(left0)} — видеокарта сильнее помещается`);
              results.push({ result: { name, id: p.call.id, text: `От бюджета клиента остаётся ${money(left0)}, а видеокарта заметно сильнее помещается: ${up.k} («${up.n.slice(0, 60)}», ${money(up.p)}${up.f.used || up.f.oldGpu ? ', б/у' : ''}). Поставь её вместо нынешней (gpu=${up.k}) и вызови propose_build снова; если клиент сам просил именно эту видеокарту — оставь как есть и одной фразой скажи про остаток.` } }); continue; } } }
        const v = validate(cat, args, { allowUsed, keepUsed, wantNew, gpuUsed: !wantNew, skip: skipU, own: ownOk }); last = { args, v };
        // намного дороже бюджета, хотя клиент не называл видеокарту и не просил мощнее/дороже — сначала вариант в бюджете
        if (v.ok && capB && v.total > capB * (aiNow ? 1.005 : 1.1) && !overNoted && !gpuModels(lastU).size && !PRICEQ.test(lastU) && !/дороже|мощн|добав|доплач|больше|сильнее/i.test(lastU)) {
          overNoted = true; log.push(`сборка ${money(v.total)} при бюджете ${money(capB)} — просим вариант в бюджете`);
          const pcB = capB - (periphKinds.length && periphCost < capB * 0.3 ? periphCost : 0);
          results.push({ result: { name, id: p.call.id, text: `Сборка за ${money(v.total)} намного дороже бюджета клиента ${money(capB)}, а он не просил выходить за бюджет. Покажи вариант В БЮДЖЕТЕ: auto_build с бюджетом ${money(pcB)} без gpu_key${allowUsed ? ', used_ok: true' : ''}, затем propose_build. Более дорогой вариант можно упомянуть одной фразой с суммой ${money(v.total)}.` } }); turnBudget = 0; continue;
        }
        log.push(`сборка ${money(v.total)}: ${v.ok ? (v.warns.length ? 'ок, но: ' + v.warns.join('; ') : 'ок') : v.errs.join('; ')}`);
        if (v.ok) {
          const out = {}; for (const id of SLOT_IDS) if (v.b[id]) out[id] = v.b[id].x.k;
          if (v.b.ram) out.ram_qty = v.b.ram.q; if (v.b.fan) out.fan_qty = v.b.fan.q;
          const res = { reply: String(args.reply || '').replace(/\*\*/g, '').trim(), build: out, total: v.total, warns: v.warns, tokens, cached, log };
          const ek = (Array.isArray(args.extra_keys) ? args.extra_keys : []).map(k => String(k).trim()).filter(k => cat.ex && cat.ex.byK.has(k)).slice(0, 3);
          // к сборке — только то, о чём просил клиент: колонки, наушники, коврик и т.п. без просьбы не добавляем; клавиатуру и мышь — если просил их, монитор или комплект
          // (решение владельца 01.01.2027: к детскому компьютеру «с монитором» добавили колонки)
          let dropped = [];
          { const ASKX = { webcam: /веб-?\s?камер|вебк|камер[ауы]?\s+для\s+(zoom|зум|звонк|созвон)|(?<![a-z])web\s?cam|(видео)?звонк|созвон|видеосвяз|скайп|skype|(?<![а-яё])зум(?![а-яё])|zoom/i, speakers: /(видео)?звонк|созвон|видеосвяз|скайп|skype/i, mic: /микрофон/i, gamepad: /геймпад|джойстик|gamepad/i, chair: /кресл/i },
              asked = k => (PERIPH[k] && userMsgs.some(t => PERIPH[k].test(t))) || (ASKX[k] && userMsgs.some(t => ASKX[k].test(t))) || (/^(keyboard|mouse)$/.test(k) && (wantMon || userMsgs.some(t => /комплект|перифер|сетап|setup/i.test(t)))), kindOf = x => Object.keys(KIND).find(k => KIND[k].test(x.c)) || '';
            const drop = ek.filter(k => { const x = cat.ex.byK.get(k), kd = kindOf(x); return /^(keyboard|mouse|headset|speakers|pad|webcam|mic|gamepad|chair)$/.test(kd) && !(kd === 'keyboard' && /^per\.set/.test(x.c) ? asked('keyboard') || asked('mouse') : asked(kd)); });
            if (drop.length) { dropped = drop.flatMap(k => { const x = cat.ex.byK.get(k); return /^per\.set/.test(x.c) ? ['keyboard', 'mouse'] : [kindOf(x)]; }); log.push('убрано без просьбы: ' + dropped.join(', ')); for (const k of drop) ek.splice(ek.indexOf(k), 1); } }
          if (ek.length) { res.items = ek.map(k => { const x = cat.ex.byK.get(k); return { k, n: x.n, p: x.p, st: x.st, u: x.u, spec: x.g }; }); log.push('к сборке товары: ' + ek.length); }
          if (look && lookR) { const lt = lookText(cat, out, look, lookR, money); seen += '\n' + lt;
            if (lookCh && !lookNoted) { lookNoted = true; if (!fallback) fallback = { ...res, reply: `Собрал вариант за ${money(v.total)}. ${lt}` };
              results.push({ result: { name, id: p.call.id, text: `Программа сама поставила детали под просьбу клиента (${lookCh.done.map(d => `${SLOT_NAME[d.id]}: ${d.x.n.slice(0, 60)} — ${money(d.x.p)}`).join('; ')}). Вот сборка целиком:\n${buildLines(v.b)}\nИтого ${money(v.total)}. Вызови propose_build ещё раз с этими ключами (ram_qty: ${out.ram_qty || 1}${out.fan ? ', fan_qty: ' + out.fan_qty : ''}) и reply, где названы именно эти детали. Обязательно скажи: «${lt}» Не пиши, что чего-то из этого нет в каталоге.` } }); continue; }
            // текст не о той сборке или молчит о том, что белое, а что нет, — дописываем сами
            if (lookCh && !kyrgyz) res.reply = `Собрал вариант за ${money(v.total)}. ${lt}`;
            else { if (v.b.cooler && v.b.cooler.f.aio) res.reply = res.reply.split(/(?<=[.!?])\s+/).filter(q => !(/водян|жидкост/i.test(q) && /не\s+наш|нет\s+в\s+каталог|в\s+каталоге[^.]{0,30}нет|отсутств/i.test(q))).join(' ');
              const no = (lt.match(/Не белые: [^.]*\./) || [])[0]; if (no && !kyrgyz && !/не\s+бел|ч[её]рн/i.test(res.reply)) { res.reply += ' ' + no; log.push('дописано: что не белое'); } } }
          // клиент просил с компьютером клавиатуру/мышь/наушники…, а модель их не передала — программа сама ставит по одному товару каждого вида
          for (const x of res.items || []) offered.set(x.k, x.n);
          const added = addPeriph(res, v.total, +args.budget || 0), swapped = fitExtras(res, v.total); if (swapped) added.splice(0, added.length, ...res.items);
          if (added.length && !periphNoted && !(caseSwap && !caseNoted)) {
            periphNoted = true; if (!fallback) fallback = res;
            results.push({ result: { name, id: p.call.id, text: `Клиент просил вместе с компьютером ${periphKeep.join(', ')} — ${swapped ? `прежние товары вместе со сборкой не помещались в бюджет ${money(capB)}, программа заменила их` : 'программа добавила к сборке'}: ${added.map(x => `«${x.n.slice(0, 60)}» [${x.k}] — ${money(x.p)}`).join('; ')}. Вызови propose_build ещё раз с теми же ключами, extra_keys=${JSON.stringify(res.items.map(x => x.k))} и reply, где периферия названа именно этими моделями (другие модели не называй). Всё вместе стоит ${money(v.total + res.items.reduce((s2, x) => s2 + x.p, 0))}.` } }); continue;
          }
          const miss = specMiss(spec, v.b);
          if (miss.length && !specNoted) { // деталь слабее, чем просил клиент: один раз просим поставить нужную
            specNoted = true; const fix = [];
            const pick1 = (slot, ok) => { let b1 = null; for (const x of cat.bySlot[slot] || []) if (!x.f.used && ok(x) && (!b1 || x.p < b1.p)) b1 = x; return b1; };
            if (/блок питания/.test(miss.join())) { const x = pick1('psu', y => y.f.w >= spec.psu && y.f.cert); if (x) fix.push(`psu=${x.k} («${x.n.slice(0, 60)}», ${money(x.p)})`); }
            if (/память/.test(miss.join()) && v.b.ram) { const f0 = v.b.ram.f, x = pick1('ram', y => y.f.ddr === f0.ddr && y.f.mhz >= spec.mhz && y.f.gb === f0.gb && y.f.sticks === f0.sticks && (!y.f.only || y.f.only === f0.only)); if (x) fix.push(`ram=${x.k} («${x.n.slice(0, 60)}», ${money(x.p)}, ram_qty: ${v.b.ram.q})`); }
            if (fix.length) { log.push('проверка пожеланий: ' + miss.join('; ')); if (!fallback) fallback = { ...res, reply: tellMiss(res.reply, miss) };
              results.push({ result: { name, id: p.call.id, text: `Клиент просил ${miss.join('; ')}. В каталоге есть подходящее: ${fix.join('; ')}. Вызови propose_build ещё раз с этой заменой и исправленным reply; если не помещается в бюджет — оставь как было и прямо скажи клиенту об отличии.` } }); continue; }
          }
          if (miss.length && !miss.every(m => m.match(/\d+/g).every(n => res.reply.includes(n)))) res.reply = tellMiss(res.reply, miss);
          // товар убран (клиент его не просил), а текст говорит, что он в комплекте (было 02.01.2027: класс на 8 ПК — «с клавиатурой и мышью», а их нет)
          const dropSaid = dropSaidOf(res, dropped);
          const alien = alienItems(res), rIssue = dropSaid.length ? `клиент не просил ${dropSaid.map(k => DROPN[k]).join(' и ')} — программа убрала их из предложения, а в тексте сказано, что они входят. Не пиши, что они есть в комплекте или в сумме; можно один раз предложить подобрать их отдельно` : alien.length ? `в тексте названы товары, которых клиент рядом не видит (${alien.join(', ')}). Рядом со сборкой: ${(res.items || []).map(x => `«${x.n.slice(0, 60)}» — ${money(x.p)}`).join('; ') || 'товаров нет'}; передай extra_keys=${JSON.stringify((res.items || []).map(x => x.k))} и называй только эти модели` : replyIssues(noOffer(res.reply), { total: v.total, extra: (res.items || []).reduce((s2, x) => s2 + x.p, 0), b: v.b, budgets: [askB, prevB, +args.budget || 0, capB, gpuCap], cap: kyrgyz ? 0 : capB, gpuCap, cat, seen: seen + '\n' + userMsgs.join('\n'), client: userMsgs.join('\n'), gpuKnown: cat.gpuKnown || (cat.gpuKnown = new Set((cat.bySlot.gpu || []).flatMap(x => [...gpuModels(x.n)]))) });
          // корпус заменила программа — текст модели мог описывать старый корпус: один раз просим переписать ответ
          if (caseSwap && !caseNoted) {
            const airOver = airCap && capB && v.total > capB;
            caseNoted = true; log.push('просим переписать текст под новый корпус');
            if (!fallback || airOver) fallback = { ...res, reply: airText(res, v) };
            results.push({ result: { name, id: p.call.id, text: `Программа заменила корпус на «${caseSwap.n.slice(0, 70)}» [${caseSwap.k}] — ${money(caseSwap.p)}: прежний не подходит по размеру или обдуву. Вызови propose_build ещё раз с case=${caseSwap.k}${args.fan ? `, fan=${args.fan}, fan_qty=${args.fan_qty}` : ''} (остальные ключи те же${res.items && res.items.length ? `, extra_keys=${JSON.stringify(res.items.map(x => x.k))} — периферию называй именно этими моделями` : ''}) и reply, где не упоминается прежний корпус и не советуется докупать вентиляторы.${airOver ? ` С нормальным обдувом сборка стоит ${money(v.total)}, это на ${money(v.total - capB)} больше бюджета клиента: прямо скажи об этом. Корпус без вентиляторов к такой видеокарте ставить нельзя.` : ''}` } }); continue;
          }
          if (rIssue && replyFixed < 2) {
            replyFixed++; log.push('проверка текста: ' + rIssue); if (!fallback) fallback = res;
            results.push({ result: { name, id: p.call.id, text: `Сборка в порядке, но в тексте ответа ошибка: ${rIssue}. Вызови propose_build ещё раз с теми же ключами и исправленным reply.` } }); continue;
          }
          if (dropSaidOf(res, dropped).length) { const ks = dropSaidOf(res, dropped); res.reply = res.reply.split(/(?<=[.!?])\s+/).filter(q => !ks.some(k => DROPW[k].test(q)) || DROPNO.test(q)).join(' ') + ` ${cap1(ks.map(k => DROPN1[k]).join(' и '))} в сумму не ${ks.length > 1 || /^(headset|speakers)$/.test(ks[0]) ? 'входят' : 'входит'} — если ${ks.length > 1 || /^(headset|speakers)$/.test(ks[0]) ? 'нужны' : 'нужно'}, напишите, подберу.`; log.push('дописано: без ' + ks.join(', ')); }
          if (rIssue && airCap && /больше бюджета клиента|сумма|корпус/i.test(rIssue)) res.reply = airText(res, v);
          else if (rIssue && /больше бюджета клиента/.test(rIssue)) { const all = v.total + (res.items || []).reduce((s2, x) => s2 + x.p, 0); res.reply += ` Обратите внимание: ${res.items ? 'всё вместе' : 'сборка'} стоит ${money(all)} — это на ${money(all - capB)} больше вашего бюджета.`; }
          if (v.b.gpu && v.b.gpu.f.oldGpu && noOffer(res.reply) === res.reply) res.reply = res.reply.replace(/(^|[^а-яё])нов(?:ая|ую|ой|ые|ых)\s+(?=(?:видеокарт[а-яё]*\s+)?(?:nvidia\s+)?(?:geforce|rtx|gtx|radeon|rx)\b)/gi, '$1');
          if (!v.warns.length || warned) return tidyItems(res);
          warned = true; fallback = res; // один раз даём модели шанс убрать предупреждения
          text = 'Сборка совместима и в бюджете, но есть предупреждения:\n- ' + v.warns.join('\n- ') + '\nЕсли можешь устранить их в рамках бюджета — предложи исправленную сборку через propose_build. Если нет — вызови propose_build с той же сборкой ещё раз (в reply можно упомянуть предупреждение).';
          // блок питания впритык: сразу называем подходящий из каталога — иначе модель советует клиенту «рассмотреть БП 750 Вт» вместо того, чтобы поставить его
          if (v.b.psu && v.warns.some(w => /впритык/.test(w))) {
            const rec = C.powerNeed(v.b).rec, hi = v.b.gpu && (v.b.gpu.f.w || 0) >= 150;
            let best = null; for (const x of cat.bySlot.psu || []) if (!x.f.used && x.f.w >= rec && (!hi || x.f.cert) && (!best || x.p < best.p)) best = x;
            if (best) text += `\nПодходящий блок питания: «${best.n.slice(0, 70)}» [${best.k}] — ${money(best.p)} (${best.p >= v.b.psu.x.p ? '+' + money(best.p - v.b.psu.x.p) : 'дешевле текущего'}). Поставь его сам (propose_build с psu=${best.k}; если клиент уже согласился выйти за бюджет — budget увеличь на эту разницу) и не советуй клиенту менять блок питания самому.`;
          }
        } else {
          if (v.errs.length === 1 && /больше бюджета/.test(v.errs[0]) && (!near || v.total < near.total)) {
            const out = {}; for (const id of SLOT_IDS) if (v.b[id]) out[id] = v.b[id].x.k; if (v.b.ram) out.ram_qty = v.b.ram.q; if (v.b.fan) out.fan_qty = v.b.fan.q;
            near = { reply: `Точно в ${money(+args.budget)} уложиться не получилось — вот ближайший вариант за ${money(v.total)}. ` + String(args.reply || '').replace(/\*\*/g, '').trim(), build: out, total: v.total, warns: v.warns };
          }
          text = 'Сборка НЕ прошла проверку:\n- ' + v.errs.join('\n- ') + '\nИсправь и вызови propose_build снова.';
        }
      } else text = 'Нет такого инструмента.';
      results.push({ result: { name, id: p.call.id, text } });
    }
    for (const r of results) seen += '\n' + (r.result.text || '');
    // долго ищет и ничего не показывает — подталкиваем к ответу (было 25.12: 12 поисков клавиатур подряд → «не получилось подобрать»)
    onlySearch = calls.every(p => /^search_/.test(p.call.name)) ? onlySearch + 1 : 0;
    if (results.length && (onlySearch >= 3 || (onlySearch && turn >= MAX_TURNS - 3))) { log.push('хватит искать'); results[results.length - 1].result.text += '\n[Служебное] Поиска достаточно. Сейчас же покажи клиенту лучшее из уже найденного: propose_build (ключи текущей сборки с нужными заменами + extra_keys) или show_items. Больше не ищи.'; }
    if (repeats >= 2) break; // ходит по кругу — показываем подобранное, не заставляем клиента ждать
    hist.push({ role: 'user', parts: results });
  }
  if (fallback) return { ...tidyItems(fallback), tokens, cached, log };
  if (auto) { // модель запуталась в заменах — показываем сборку, которую подобрала программа
    try {
      const h2 = hist.slice(0, nClient).map(m => ({ role: m.role, parts: m.parts.map(p => ({ text: p.text })) }));
      h2.push({ role: 'model', parts: [{ text: 'Подбираю сборку.' }] });
      const pres = {}; addPeriph(pres, auto.r.total, 0);
      h2.push({ role: 'user', parts: [{ text: `[Служебное] Программа подобрала сборку:\n${buildLines(auto.v.b)}\nИтого ${money(auto.r.total)}.${pres.items ? ` Рядом с ней клиент видит товары: ${pres.items.map(x => `«${x.n.slice(0, 60)}» — ${money(x.p)}`).join('; ')} — других моделей периферии не называй.` : ''} ${aiNow ? `${aiLine} Напиши клиенту ответ про эту сборку (3–5 предложений): какие нейросети на ней пойдут. FPS и игры не упоминай.` : `Оценка среднего FPS (${RESL[auto.r.res] || 'FHD'}): CS2 ~${auto.r.fps.esports}, тяжёлые игры ~${auto.r.fps.aaa}. Напиши клиенту ответ про эту сборку (3–5 предложений): почему она подходит под его задачу и ориентировочный FPS диапазоном.`}` }] });
      const { parts } = await call(env, system, h2, true);
      const out = { ...auto.r.build }, reply = parts.map(p => p.text || '').join('').replace(/\*\*/g, '').trim().replace(/^Подбираю сборку\.\s*/, '');
      log.push('показан вариант auto_build');
      const g = auto.v.b.gpu ? shortN(auto.v.b.gpu.x.n.replace(/^(видеокарта|vga( card)?)\s*/i, ''), 40) : skipU.includes('gpu') ? `под вашу видеокарту${ownGpu ? ' ' + ownGpu.n : ''} (она в сумму не входит)` : 'встроенная графика';
      const canned = `Подобрал сборку за ${money(auto.r.total)}: ${auto.v.b.cpu ? shortN(auto.v.b.cpu.x.n.replace(/^(процессор|cpu)\s*/i, ''), 40) : ownOk && ownOk.cpu ? 'под ваш ' + ownOk.cpu.n : 'остальные детали'}, ${g}.${aiNow ? ' ' + aiLine : auto.v.b.gpu && !/^(office|work)$/.test(auto.a && auto.a.profile || lastProf || '') && (auto.v.b.gpu.f.tier || 0) >= 2 ? ` Ориентировочно в ${RESL[auto.r.res] || 'Full HD'}: CS2 — в среднем около ${auto.r.fps.esports} fps (в напряжённые моменты ниже), тяжёлые игры — около ${auto.r.fps.aaa} fps на высоких.` : ''}${auto.v.b.gpu && (auto.v.b.gpu.f.used || auto.v.b.gpu.f.hid) ? ' Видеокарта в этой сборке б/у.' : ''}${auto.v.b.mon ? ` Монитор ${shortN(auto.v.b.mon.x.n.replace(/^монитор\s*/i, ''), 40)} включён в сумму.` : ''}`;
      // запасной ответ модель пишет без проверки: убираем рассуждения вслух, а если текст не о той сборке — пишем сами
      // (было 26.12: «Сейчас заменю БП… Ищу блок…», «без монитора, 650 Вт, 81 790» — а в сборке монитор, 550 Вт и 89 670)
      const said = reply.replace(/([^\s.!?][.!?])(?=[А-ЯЁ][а-яё])/g, '$1 ').split(/(?<=[.!?])\s+(?=[А-ЯЁA-Z])/).filter(z => !/^(сейчас|ищу|нашёл|нашел|собираю|делаю|подбираю|проверяю|пересобираю|заменяю)(?![а-яё])/i.test(z)).join(' ');
      const pw = auto.v.b.psu && auto.v.b.psu.f.w, okS = new Set([auto.r.total, auto.r.total + (pres.items || []).reduce((s2, x) => s2 + x.p, 0), capB, askB, prevB, ...Object.values(auto.v.b).flatMap(x => [x.x.p, x.x.p * x.q]), ...(pres.items || []).map(x => x.p)]);
      const sums = [...said.matchAll(/(\d{1,3}(?:[\s\u00a0\u202f]\d{3})+|\d{5,7})\s*сом/gi)].map(m => +m[1].replace(/\D/g, ''));
      const wrong = sums.some(n => n >= 10000 && !okS.has(n)) || (!kyrgyz && !sums.includes(auto.r.total) && said.length < 120)
        || (pw && [...said.matchAll(/(?:бп|блок[а-яё]*\s+питани)[^.!?\d]{0,30}(\d{3,4})\s*(?:w|вт)/gi)].some(m => +m[1] !== pw)) || (auto.v.b.mon ? /без\s+монитор/i.test(said) : /(с|вместе\s+с|плюс)\s+монитор|монитор[а-яё]*\s+(уже\s+)?(включ|вход)/i.test(said));
      // служебный код в тексте (было 30.12: «…покажу в конфигураторе. {"cpu_key": …, "reply": …}») и «в пределах бюджета», когда сборка дороже бюджета клиента
      const allP = auto.r.total + (pres.items || []).reduce((s2, x) => s2 + x.p, 0);
      const wrong2 = wrong || /[{}]|"[a-z_]+"\s*:|\b[a-z]+_key\b/i.test(said) || (capB && allP > capB * 1.02 && /(?<!не\s)(?:уложил|укладыва|в\s+пределах|в\s+(?:ваш\S*\s+)?бюджет[её]?(?![а-яё])|помест|влез)/i.test(said));
      if (wrong2) log.push('текст не о той сборке — написали сами');
      const res = { reply: tellMiss(said.length > 40 && !wrong2 && !/^[{\[]/.test(said) ? said : canned, specMiss(spec, auto.v.b)), build: out, total: auto.r.total, warns: auto.v.warns, tokens, cached, log };
      if (pres.items) res.items = pres.items;
      const all = auto.r.total + (pres.items || []).reduce((s2, x) => s2 + x.p, 0);
      if (capB && all > capB * (overNoted ? 1 : 1.02) && !kyrgyz) res.reply += ` Обратите внимание: ${pres.items ? 'всё вместе' : 'сборка'} стоит ${money(all)} — это на ${money(all - capB)} больше вашего бюджета.`;
      return addOffer(res);
    } catch (e) {}
  }
  if (near) return { ...near, tokens, cached, log };
  if (exKeys.length) return { reply: 'Вот что есть в каталоге из подходящего. Скажите, какой вариант ближе, — пересоберу компьютер вместе с ним и назову общую сумму.', build: null, items: exKeys.slice(0, 3).map(k => { const x = cat.ex.byK.get(k); return { k, n: x.n, p: x.p, st: x.st, u: x.u, spec: x.g }; }), tokens, cached, log };
  // модель так и не ответила, а бюджет мал — говорим это и называем минимум (было 27.12: «игровой за 15к» → «лютый китай» → «не получилось подобрать»)
  if (tooLow) { log.push(`бюджет ${money(tooLow.B)} мал — назван минимум ${money(tooLow.min)}`); return { reply: `За ${money(tooLow.B)} собрать такой компьютер не получится: самая дешёвая подходящая сборка из нашего каталога стоит около ${money(tooLow.min)}. Если готовы рассмотреть эту сумму — напишите, и я покажу сборку. Можно также написать менеджеру в WhatsApp +996 707 198 806.`, build: null, tokens, cached, log }; }
  return { reply: 'Не получилось быстро подобрать сборку под эти условия. Попробуйте уточнить задачу или бюджет — или напишите нам в WhatsApp, подберём вручную.', build: null, tokens, cached, log, last: last && last.v.errs };
}
