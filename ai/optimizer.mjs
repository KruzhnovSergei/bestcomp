// Подбор лучшей сборки под задачу и бюджет перебором: для каждого процессора — самая дешёвая
// совместимая платформа (плата + память + SSD + кулер), для каждой видеокарты — нужный блок питания и корпус.
// Из всех вариантов в пределах бюджета берётся самый производительный для задачи (при равенстве — дешевле).
// Совместимость проверяет cfg-lib.js — те же правила, что и в конфигураторе на сайте.
import '../cfg-lib.js';
import { vram, isNV, gpuScore } from './neuro.mjs';
const C = globalThis.CFG;

// Игровая производительность процессора (10 ≈ Ryzen 7 9800X3D): в играх важнее архитектура и частота, чем число ядер
export function cpuGame(f, name) {
  const l = C.low(name), m = f.md;
  // в названиях бывает русская «Е» («Xeon Е3-1230V6») — без [eе] модель не узнавалась и процессор считался слабее
  if (/xeon/.test(l)) return /[eе]3-?\s?12\d{2}\s?v[56]/.test(l) ? 3.6 : /[eе]3-?\s?12\d{2}\s?v[34]/.test(l) ? 3.0 : /[eе]5-?\s?\d{4}\s?v[34]/.test(l) ? 3.2 : /[eе]5/.test(l) ? 2.5 : 3.0;
  if (!m) return 2;
  const n = m.num, L = m.line, k = /k/.test(m.sfx), x3d = /x3d/.test(m.sfx);
  if (m.brand === 'intel') {
    if (L === 'pentium' || L === 'celeron') return n >= 7000 ? 3 : n >= 6000 ? 2.4 : n >= 5000 ? 2.2 : n >= 4000 ? 1.8 : 1.2;
    if (L[0] === 'u') return { u5: 7.2, u7: 7.8, u9: 8 }[L] || 7;
    if (L[0] === 'c') return { c3: 5.3, c5: 6.2, c7: 7.6 }[L] || 6; // Core 3/5/7 100-й серии
    const g = Math.floor(n / 1000) || 0, tier = { i3: 0, i5: 1, i7: 2, i9: 3 }[L] ?? 1;
    const T = g >= 13 ? [5.3, 6.2, 7.6, 8] : g === 12 ? [5, 6, 6.8, 7] : g === 11 ? [4.2, 5, 5.4, 5.6] : g === 10 ? [3.8, 4.5, 4.9, 5] : g >= 8 ? [3.5, 4.2, 4.5, 4.7] : g >= 6 ? [3, 3.3, 3.6, 3.6] : [2.2, 2.5, 2.8, 2.8];
    return T[tier] + (k && g >= 12 && tier === 1 ? 1 : k ? 0.3 : 0);
  }
  if (L === 'athlon') return 2;
  const g = Math.floor(n / 1000), r = { r3: 0, r5: 1, r7: 2, r9: 3 }[L] ?? 1, gsfx = /^g/.test(m.sfx);
  if (g >= 9) return x3d ? 10 : [6.8, 7.6, 8, 8.2][r];
  if (g === 8) return [5, 5.5, 6, 6.5][r];
  if (g === 7) return x3d ? 9 : [6, 7, 7.4, 7.6][r];
  if (g === 5) return x3d ? (n >= 5800 ? 7.2 : 7) : gsfx ? 4.8 : [4.2, n === 5500 ? 5 : 5.5, n >= 5800 ? 6 : 5.8, 6][r];
  if (g === 4) return 4.5;
  if (g === 3) return gsfx ? 3.4 : [3.6, 4, 4.2, 4.3][r];
  return [2.5, 2.8, 3, 3][r];
}
// оценки FPS в FHD (грубо): упор в процессор или в видеокарту — что раньше
// KE/KA — поправка на разрешение (1 = Full HD): в 2K/4K кадры сильнее зависят от видеокарты; CS2 и подобные меньше, тяжёлые игры больше
let KE = 1, KA = 1;
// встроенная графика по процессору (Notebookcheck, CS2 1080p низкие: Radeon 780M/760M ~100–105, 740M ~73, UHD 770 ~52, Iris Xe ~31;
// решение владельца 01.01.2027: для Ryzen 5 8500G было «CS2 около 30 fps» — как у старой UHD 630)
export const igTier = n => { const l = String(n || '').toLowerCase();
  if (/(?<!\d)8[67]00g/.test(l)) return 1.4; if (/(?<!\d)8[35]00g/.test(l)) return 0.95;
  if (/(?<!\d)(5[67]00g|5[56]00gt|4[67]00g)/.test(l)) return 0.75;
  if (/ultra\s*[579][\s-]*2\d\d(?![\dkf]*f)/.test(l) && !/\d{3}k?f/.test(l)) return 0.75;
  if (/\bi3[\s-]*1[234]1\d0(?!f)/.test(l)) return 0.55; if (/\bi[579][\s-]*1[234]\d{3}k?(?![\dkf]*f)(?![a-z]*f)/.test(l) && !/1[234]\d{3}k?f/.test(l)) return 0.7;
  return 0.4; };
const fpsE = (c, g) => Math.min(c * 55, g * KE * 75);  // CS2 / Valorant на низких-средних
const fpsA = (c, g) => Math.min(c * 20, g * KA * 14);  // тяжёлые игры на высоких
const PROFILES = {
  // выше ~360 fps в CS2 разница почти не ощущается; немного учитываем и другие игры — лишние деньги идут в видеокарту (было 25.12: 200 000 → б/у RTX 3080, 38 000 не потрачены)
  esports: { name: 'киберспорт (CS2, Valorant, Dota 2)', score: (c, g) => { const e = fpsE(c, g); return Math.min(e, 360) + Math.max(0, e - 360) * 0.15 + fpsA(c, g) * 0.3; } },
  aaa: { name: 'тяжёлые игры', score: (c, g) => fpsA(c, g) * 4 + fpsE(c, g) * 0.3 }, // + запас процессора: ровнее кадры и задел под апгрейд видеокарты
  // выше ~300 fps в CS2 прибавка почти не ощущается — не меняем на неё видеокарту (было: i9 + RTX 3070 вместо RTX 3080 за те же деньги)
  gaming: { name: 'игры вообще', score: (c, g) => { const e = fpsE(c, g); return Math.min(e, 300) / 2 + Math.max(0, e - 300) * 0.1 + fpsA(c, g) * 2; } },
  work: { name: 'монтаж, стримы, работа', score: (c, g, t, B, cw) => (0.6 * cw + 0.4 * Math.min(g, 7)) * 40 },
  render3d: { name: '3D-моделирование и рендер', score: (c, g, t, B, cw) => (0.35 * cw + 0.65 * Math.min(g, 8)) * 40 }, // Blender, 3ds Max: рендер и вьюпорт на видеокарте
  ai: { name: 'локальные нейросети', score: (c, g, t, B, cw, G) => gpuScore(G) + (G ? (G.f.tier || 0) * 10 : 0) + Math.min(cw, 5.5) * 4 }, // при той же видеопамяти — карта быстрее, а не процессор дороже (решение владельца 01.01.2027: Qwen 32B — i9-14900KF с RTX 5060 Ti) // видеопамять важнее всего; остаток — на процессор и платформу посвежее
  office: { name: 'офис, учёба', igpu: true, score: (c, g, t, B) => Math.min(c, 6) * 40 - 120 * t / B },
};
// сила процессора в работе (монтаж, 3D): большой кэш X3D помогает в играх, а в работе — нет; без этого 8-ядерный 9800X3D
// считался равным 12–16-ядерным Ryzen 9 и брался как более дешёвый (решение владельца 31.12.2026)
const workTier = (f, g) => !f.md ? g : C.cpuTier(/x3d/.test(f.md.sfx) ? { ...f, md: { ...f.md, sfx: f.md.sfx.replace(/x3d/, '') } } : f);
const val = x => x.p * (x.st ? 1 : 1.06); // при близкой цене — то, что в наличии
const cheapest = (list, ok) => { let best = null; for (const x of list) if (ok(x) && (!best || val(x) < val(best))) best = x; return best; };
const WHITE = /white|\bwh\b|(?<![а-яё])бел/;

// Корпус вместе с вентиляторами: карта и кулер должны войти по размеру, к мощной карте — обдув.
// Берём самое дешёвое сочетание «корпус + недостающие вентиляторы 120 мм» (свои корпуса идут без вентиляторов, их докладываем отдельной строкой).
const WHITEN = /white|\bwh\b|(?<![а-яё])бел/i;
export const fits = (cs, gpu, cool) => !(gpu && (cs.vga ? (gpu.len || 0) > cs.vga : (gpu.len || 0) > 200)) && !(cool && cool.aio && (cs.aio === 0 || cs.fmax == null || (cs.aio && cool.rad > cs.aio))) && !(cool && !cool.aio && cs.cool && (cool.h ? cool.h > cs.cool : cs.cool < 150));
export const fanWant = gpu => !gpu ? 0 : (gpu.w || 0) >= 200 ? 4 : (gpu.w || 0) >= 100 ? 3 : 0;
// Молекс-вентиляторы (подсветка без переключения цветов) — только в дешёвых сборках до 50 000 сом за системный блок;
// дороже — корпус не из самых простых, ARGB-вентиляторы и контроллер с пультом (решение владельца 24.12.2026).
export const CHEAP_MAX = 50000;
// «не подходит к процессору» для пары деталей — запоминаем, чтобы не проверять заново в каждом подборе
const BLK = new WeakMap(), blk = (id, f, cf) => { let m = BLK.get(f); if (!m) BLK.set(f, m = new WeakMap()); let v = m.get(cf); if (v === undefined) m.set(cf, v = !!C.blocks(id, f, { cpu: { f: cf } })); return v; };
const isW = (m => x => { let v = m.get(x); if (v === undefined) m.set(x, v = WHITEN.test(x.n)); return v; })(new WeakMap());
export function caseSet(cat, o) {
  const want = fanWant(o.gpu), F = (cat.bySlot.fan || []).filter(x => !x.f.used && !x.f.rev && !!x.f.argb === !!o.argb);
  // вентиляторы — сначала свои со склада, потом поставщиков
  const own = ok => cheapest(F, x => x.st && ok(x)) || cheapest(F, ok);
  const fan = o.argb ? (cheapest(F, x => x.st && isW(x) === !!o.white) || own(() => true)) : own(x => x.f.molex && isW(x) === !!o.white) || own(x => x.f.molex) || own(() => true); // к белому корпусу — белые вентиляторы, если есть (было 25.12: чёрные в белом T13)
  const ctl = o.argb ? cheapest(cat.bySlot.ctl || [], x => x.f.remote && !x.f.used) : null, need = o.low != null ? o.low : o.argb ? 3 : 2;
  let best = null;
  for (const x of o.cases || cat.bySlot.case || []) {
    const f = x.f; if (f.psuW || f.used || (o.white && !isW(x)) || x.p < Math.max(o.min || 0, o.argb && !o.cases1 ? 2500 : 0)) continue;
    if (C.blocks('case', f, { mb: { f: { ff: o.ff || '' } } }) || !fits(f, o.gpu, o.cool)) continue;
    if (o.argb && !o.cases1 && (!f.vga || (!o.white && isW(x)))) continue; // без размеров в описании и белые без просьбы клиента — не берём
    if (o.argb && f.fans && !/a-?rgb/i.test(x.n)) continue;
    const have = f.fans || 0, room = f.fmax != null ? Math.max(0, f.fmax - have) : 0, q = fan ? Math.min(room, Math.max(0, want - have)) : 0;
    if (want && have + q < need) continue;
    if (o.air && have + q < o.air) continue;
    const c = q && ctl ? ctl : null, p = x.p + (q ? fan.p * q : 0) + (c ? c.p : 0), cost = val(x) + (q ? val(fan) * q : 0) + (c ? val(c) : 0);
    if (!best || cost < best.cost) best = { case: x, fan: q ? fan : null, q, ctl: c, cost, p };
  }
  return best;
}

// от 200 000 — плата не дешевле 15 000 (решение владельца 01.01.2027: i7-14700F на Aigo B760 за 6 960 в сборке за 250 000),
// но не ценой заметно более слабой сборки: из-за дорогой платы не влезала видеокарта и терялось 10–15% кадров (ровно 200 000: RX 9070 XT → RTX 3080)
export function autoBuild(cat, o) {
  const B = +o.budget || 0, k = o.profile === 'esports' ? 'esports' : 'aaa';
  // игры от 140 000 — 32 ГБ памяти, но не ценой видеокарты: если с 32 ГБ кадров меньше, остаётся 16 ГБ и карта мощнее (решение владельца 01.01.2027)
  if (/^(gaming|aaa|esports)$/.test(o.profile || 'gaming') && B >= 140000 && B <= 190000 && !(+o.ram_gb) && o.r32 === undefined) {
    const a = autoBuild(cat, { ...o, r32: true }), b = autoBuild(cat, { ...o, r32: false }); if (!a.ok) return b; if (!b.ok) return a;
    // и по киберспорту не заметно хуже (было 01.01.2027: AMD за 150 000 — Ryzen 7 5700X с 32 ГБ и CS2 ~319 вместо Ryzen 5 9600X с 16 ГБ и ~418)
    return (a.fps[k] || 0) >= (b.fps[k] || 0) && (k === 'esports' || (a.fps.esports || 0) >= (b.fps.esports || 0) * 0.95) ? a : b; }
  if (!(B >= 200000) || o.mb15 !== undefined || o.mb_key || (o.own && o.own.mb)) return autoBuild0(cat, o);
  const a = autoBuild0(cat, { ...o, mb15: true }); if (!a.ok) return autoBuild0(cat, { ...o, mb15: false });
  const b = autoBuild0(cat, { ...o, mb15: false }); if (!b.ok || a.build.mb === b.build.mb) return a;
  if ((a.fps[k] || 0) < (b.fps[k] || 0) * 0.97) return b;
  // монтаж и 3D: процессор из-за дорогой платы не ослабляем — лучше меньше диск или память (решение владельца 01.01.2027: UE5 за 250 000 — i5-14400F вместо i7-14700F)
  if (/^(work|render3d)$/.test(o.profile || '') && !o.cpu_key) {
    const wt = r => { const c = r.build.cpu && cat.byK.get(r.build.cpu); return c ? workTier(c.f, cpuGame(c.f, c.n)) : 0; };
    if (wt(a) < wt(b) * 0.95) {
      const ssd = +o.ssd_gb || 0, ram = +o.ram_gb || 0, R = [];
      if (ssd > 1000) R.push({ ssd_gb: 1000 }); if (ram > 32) R.push({ ram_gb: 32 }, ...(ssd > 1000 ? [{ ram_gb: 32, ssd_gb: 1000 }] : []));
      for (const s of R) { const c = autoBuild0(cat, { ...o, ...s, mb15: true }); if (c.ok && wt(c) >= wt(b) * 0.95 && (c.fps.aaa || 0) >= (b.fps.aaa || 0) * 0.97) return { ...c, relaxed: s }; }
      return b; } }
  return a;
}
function autoBuild0(cat, o) {
  const SK0 = new Set(o.skip || []), Q = new Set(o.quality || []); // quality — клиент просит «нормальные» БП / память / кулер
  const prof = PROFILES[o.profile] || PROFILES.gaming;
  // разрешение: в 2K и 4K та же видеокарта даёт меньше кадров — упор смещается в неё, подбор берёт видеокарту сильнее
  const hiRes = o.res === 'qhd' || o.res === '4k';
  // CS2 на низких-средних: в 2K ~0,75, в 4K ~0,45 от кадров Full HD при упоре в видеокарту (RTX 3080: ~525 → ~390 → ~235; было 0,82 и 0,62 — в 4K выходило 326)
  KA = o.res === 'qhd' ? 0.68 : o.res === '4k' ? 0.42 : 1; KE = o.res === 'qhd' ? 0.75 : o.res === '4k' ? 0.45 : 1;
  const B = +o.budget || 0;
  // gpu_used — б/у видеокарту можно ставить сразу, без отдельного согласия клиента (решение владельца 24.12.2026); остальные детали б/у — только с used_ok
  const ok = x => o.used_ok || !x.f.used || (o.gpu_used && !o.gpu_new && x.f.slot === 'gpu');
  const sMemo = {}, S = id => sMemo[id] || (sMemo[id] = (cat.bySlot[id] || []).filter(ok)); // считаем один раз: у Cloudflare мало процессорного времени на запрос (31.12.2026: ответы обрывались)

  // монитор — заранее, его цена вычитается из бюджета
  let mon = null;
  if (o.monitor && o.monitor !== 'none') {
    const m = o.monitor;
    const hz = +o.monitor_hz || 0, inch = +o.monitor_inch || 23;
    // разрешение и частота — из характеристик, а если их нет — из названия («27" 2K 300hz»)
    const qhdOf = x => /2560|1440|2k|qhd/i.test(x.f.res || '') || (!x.f.res && /2560|1440|(^|[^\d])2k([^a-z]|$)|qhd/i.test(x.n)), hzOf = x => x.f.hz || +((x.n.match(/(\d{2,3})\s*hz/i) || [])[1] || 0);
    mon = cheapest(S('mon'), x => x.f.inch >= inch - 0.5 && (m === 'qhd' ? qhdOf(x) && !/3840|4k|uhd/i.test(x.f.res || x.n) : (/1920|fhd|full\s*hd/i.test(x.f.res || '') || !x.f.res) && !qhdOf(x)) && (m === 'fhd144' ? hzOf(x) >= 144 : m === 'qhd' ? hzOf(x) >= 120 : true) && (!hz || hzOf(x) >= hz))
      // нужной частоты в Full HD нет — Full HD с самой высокой частотой, а не 2K (было 25.12: «монитор 200–300 Гц» для CS2 → 2K 300 Гц при оценке FPS в Full HD)
      || (hz && m !== 'qhd' ? (() => { const L = S('mon').filter(x => x.f.inch >= inch - 0.5 && !qhdOf(x) && !/3840|4k|uhd/i.test(x.f.res || x.n)); const top = Math.max(0, ...L.map(hzOf)); return top >= 144 ? cheapest(L, x => hzOf(x) === top) : null; })() : null)
      || (hz ? cheapest(S('mon'), x => x.f.inch >= inch - 0.5 && hzOf(x) >= hz) : null);
    // «Full HD» с пробелом раньше не узнавалось: из всего каталога подходили 3–4 монитора, и в комплекты шёл Redmi за 11 160 вместо 144 Гц за 7 310 (26.12.2026)
    // от 70 000 — 200 Гц, если это дороже 144 Гц не больше чем на 1 500: такие сборки дают в CS2 250+ кадров
    if (mon && m === 'fhd144' && !hz && (+o.budget || 0) >= 70000) { const f = cheapest(S('mon'), x => x.f.inch >= inch - 0.5 && !qhdOf(x) && !/3840|4k|uhd/i.test(x.f.res || x.n) && hzOf(x) >= 200); if (f && f.p <= mon.p + 1500) mon = f; }
    // 2K-монитора нет в каталоге — хотя бы игровой Full HD, а не сборка без монитора
    if (!mon && m === 'qhd') mon = cheapest(S('mon'), x => x.f.inch >= inch - 0.5 && hzOf(x) >= 144) || cheapest(S('mon'), x => x.f.inch >= inch - 0.5);
    // игры в 4K — монитор 4K, а не 2K (было 27.12: «CS2 в 4K» всегда получал 2K, хотя 4K в каталоге есть от 17 600). Для киберспорта и от 200 000 — от 144 Гц;
    // огромные 43–50" панели не берём; 4K нет — 2K
    if (m === '4k') { const is4 = x => /3840|2160|4k|uhd/i.test((x.f.res || '') + ' ' + x.n) && x.f.inch >= Math.max(inch - 0.5, 23.5) && x.f.inch <= 32.5, hz4 = x => hzOf(x) || +((x.n.match(/(\d{2,3})\s*hrz/i) || [])[1] || 0);
      mon = (hz ? cheapest(S('mon'), x => is4(x) && hz4(x) >= hz) : null) || (o.profile === 'esports' || (+o.budget || 0) >= 200000 ? cheapest(S('mon'), x => is4(x) && hz4(x) >= 144) : null) || cheapest(S('mon'), is4)
        || cheapest(S('mon'), x => x.f.inch >= inch - 0.5 && qhdOf(x) && hzOf(x) >= 120); }
  }
  // жёсткий диск, который назвал клиент (hdd_gb), — как монитор: его цена заранее вычитается из бюджета; диск для ПК (3,5″), а не для ноутбука
  // (было 29.12: список «… Жёсткий диск (HDD) 1 ТБ, SATA III, 7200 об/мин …» → в сборке диска нет)
  const hddGb = +o.hdd_gb || 0, nbH = x => /notebook|laptop|ноутбук|slim|(?<![\d.,])2[.,]5(?![\d])/i.test(x.n);
  const hdd = hddGb ? cheapest(S('hdd'), x => x.f.type === 'HDD' && x.f.gb >= hddGb * 0.9 && x.f.gb <= hddGb * 2.2 && !nbH(x)) || cheapest(S('hdd'), x => x.f.type === 'HDD' && x.f.gb >= hddGb * 0.9) : null;
  const extraP = (mon ? mon.p : 0) + (hdd ? hdd.p : 0);
  const left = B - extraP;

  // память: сколько ГБ и самый дешёвый способ набрать их двумя планками (для каждого типа DDR)
  const ramGb = +o.ram_gb || (o.profile === 'ai' && (left >= 78000 || !B) || o.profile === 'work' || (o.profile === 'render3d' && left >= 100000) ? 32 : left > 180000 || (/^(gaming|aaa|esports)$/.test(o.profile || '') && left >= 140000 && o.r32 !== false) ? 32 : o.profile === 'office' && left < 25000 ? 8 : 16); // 3D от 100 000 — 32 ГБ (сцены и текстуры); самый дешёвый офисный — 8 ГБ, чтобы «минимум» совпадал с тем, что реально можно собрать
  const RAM = {};
  for (const x of S('ram')) {
    const f = x.f, opts = [];
    if (+o.ram_mhz && f.mhz < +o.ram_mhz) continue; // клиент назвал частоту памяти
    if (Q.has('ram') && f.mhz && f.mhz < (f.ddr === 'DDR5' ? 6000 : 3200)) continue; // «нормальную оперативку» — быстрая память
    if (o.ram_ddr && f.ddr !== o.ram_ddr) continue; // клиент просил конкретный тип памяти (DDR5) — платы под другой тип отпадут сами (для них не будет памяти)
    if (f.sticks >= 2 && f.gb >= ramGb) opts.push(1);
    if (f.sticks === 1 && f.gb * 2 >= ramGb) opts.push(2);
    if (f.sticks === 1 && f.gb >= ramGb && ramGb <= 8) opts.push(1);
    for (const pl of ['intel', 'amd']) { if (f.only && f.only !== pl) continue; // память «(Intel)» — только для плат Intel
      for (const q of opts) { const sticks = f.sticks * q, cost = val(x) * q * (sticks < 2 && ramGb > 8 ? 1.25 : 1), key = f.ddr + '|' + pl, cur = RAM[key]; if (!cur || cost < cur.cost) RAM[key] = { x, q, cost, sticks }; } } // одна планка = одноканал, медленнее в играх
  }
  // SSD
  // видеокарта названа, а бюджет нет («На RTX 3080») — к мощной (от RTX 3060 Ti) SSD 512 ГБ, а не самый дешёвый (решение владельца 26.12.2026)
  const strongNoB = !B && o.gpu_key && ((((cat.byK.get(o.gpu_key) || {}).f || {}).tier || 0) >= 5.5);
  const ssdGb = +o.ssd_gb || (o.profile === 'work' || (o.profile === 'ai' && left >= 110000) ? 1000 : o.profile === 'office' || (left < 50000 && !strongNoB) ? 256 : 512);
  // ssd_cheap — самый дешёвый диск этого объёма, любого типа (обычно SATA); клиент назвал 512 ГБ — 480 вместо них не ставим
  const ssdAny = cheapest(S('ssd'), x => x.f.gb >= (o.ssd_cheap && +o.ssd_gb === 512 ? 500 : ssdGb * 0.9)), ssdSata = cheapest(S('ssd'), x => x.f.gb >= ssdGb * 0.9 && !/^(NVMe|M\.2)/.test(x.f.type));
  // от 350 000 — быстрый SSD PCIe 4.0/5.0 (решение владельца 01.01.2027: в сборке за 406 000 стоял диск PCIe 3.0)
  const GEN4 = /gen\s?[45]|pci-?e\s?[45](\.0)?|[45]\.0\s?x4/i, top350 = B && left >= 350000;
  const ssdNvme = (top350 && cheapest(S('ssd'), x => x.f.gb >= ssdGb * 0.9 && /^NVMe/.test(x.f.type) && GEN4.test(x.n))) || cheapest(S('ssd'), x => x.f.gb >= ssdGb * 0.9 && /^NVMe/.test(x.f.type));
  // корпуса: по формату платы; цвет; в дорогой сборке — не самый дешёвый
  const good = left >= 100000;
  // от 200 000 — корпус не дешевле 3 400 (решение владельца 01.01.2027: Aeromax за 2 740 в сборке за 537 590)
  const caseMin = air => left >= 200000 ? 3400 : good || air ? 2400 : 0;
  const white = o.case_color === 'white', memo = new Map();
  // белый корпус, а белых молекс-вентиляторов нет — белые ARGB с контроллером (решение владельца 25.12.2026: чёрные вентиляторы в белом корпусе не ставим)
  const whiteMolex = (cat.bySlot.fan || []).some(x => x.f.molex && !x.f.argb && !x.f.used && WHITEN.test(x.n));
  // монтаж, 3D и офис — без подсветки с пультом (решение владельца 01.01.2027: корпус-аквариум с пультом в сборке для монтажа)
  const noRgb = /^(work|render3d|office)$/.test(o.profile || ''), argbOf = gpu => !!gpu && ((white && !whiteMolex) || (!noRgb && (B ? left > CHEAP_MAX : (gpu.f.w || 0) >= 150)));
  const setFor = (ff, gpu, cool, air, low, noArgb) => { const argb = !noArgb && argbOf(gpu), k = [ff, gpu ? gpu.f.len + '/' + fanWant(gpu.f) : '-', cool ? (cool.f.aio ? 'a' + (cool.f.rad || '') : cool.f.h || 0) : '-', air || 0, low ?? '', argb].join('|');
    if (!memo.has(k)) memo.set(k, ((o.case_small && caseSet(cat, { cases: S('case').filter(x => /^(mATX|ITX)$/.test(x.f.ff || '')), ff, gpu: gpu && gpu.f, cool: cool && cool.f, white, argb, min: caseMin(air), air, low })) || caseSet(cat, { cases: S('case'), ff, gpu: gpu && gpu.f, cool: cool && cool.f, white, argb, min: caseMin(air), air, low }))); return memo.get(k); };
  // блоки питания по мощности
  const psus = S('psu').filter(x => (!good || x.f.cert) && !(+o.psu_w && x.f.w < +o.psu_w)); // psu_w — мощность, которую назвал клиент
  // «нормальный БП» — Gold и с запасом: к видеокарте от 200 Вт — от 750 Вт (было 25.12: просьба про БП, корпус и память — остался Zumax 650 Вт)
  const psuMemo = new Map(), psuFor = (w, cert, gw) => { const k = w + '|' + !!cert + '|' + ((gw || 0) >= 200); if (!psuMemo.has(k)) psuMemo.set(k, psuFor0(w, cert, gw)); return psuMemo.get(k); };
  // старые блоки «for P IV» (времён Pentium 4) к видеокарте не ставим (решение владельца 01.01.2027: б/у ANS 500W for P IV за 310 сом в сборке для Доты)
  const OLDPSU = /for\s+p\s?(iv|4)(?![a-z\d])|pentium\s*(iv|4)(?![a-z\d])/i;
  const psuFor0 = (w, cert, gw) => psuPick(gw ? psus.filter(x => !OLDPSU.test(x.n)) : psus, w, cert, gw);
  // дорогая сборка (бюджет от 200 000) — блок питания Gold с запасом, как по просьбе клиента «нормальный БП» (решение владельца 01.01.2027:
  // в сборках за 300–500 тысяч стояли Bronze за 3 700–4 000 сом)
  const psuPick = (psus, w, cert, gw) => ((Q.has('psu') || (B && left >= 200000)) && cheapest(psus, x => x.f.w >= Math.max(w, (gw || 0) >= 200 ? 750 : 650) && /gold|plat|titan/i.test((x.f.cert || '') + ' ' + x.n))) || cheapest(psus, x => x.f.w >= w && (!cert || x.f.cert));

  // процессоры и видеокарты — по одной (самой выгодной) позиции каждой модели
  const uniq = (list, key) => { const m = new Map(); for (const x of list) { const k = key(x), c = m.get(k); if (!c || val(x) < val(c)) m.set(k, x); } return [...m.values()]; };
  let cpus = uniq(S('cpu'), x => x.f.md ? `${x.f.md.line}${x.f.md.num}${x.f.md.sfx}|${x.f.needCooler}` : x.n);
  if (o.cpu_brand === 'intel' || o.cpu_brand === 'amd') cpus = cpus.filter(x => (x.f.md && x.f.md.brand) === o.cpu_brand || (!x.f.md && o.cpu_brand === 'intel' && /intel|xeon/i.test(x.n)));
  if (prof.igpu && !SK0.has('gpu')) cpus = cpus.filter(x => x.f.igpu === true);
  // клиент просит новую видеокарту — без старых поколений (у поставщиков это почти всегда б/у без пометки)
  // низкопрофильные карты — только если клиент просит компактный корпус (решение владельца 01.01.2027: RTX 5060 Low Profile в большом корпусе)
  const LP = /low\s?-?profile|низкопроф/i;
  let gpus = prof.igpu || o.gpu === 'none' || SK0.has('gpu') ? [] : uniq(S('gpu').filter(x => !(o.gpu_new && x.f.oldGpu) && (o.case_small || o.gpu_key || !LP.test(x.n))), x => x.f.chip + '|' + ((C.low(x.n).match(/(\d{1,2})\s?gb/) || [])[1] || ''));
  // «с новым процессором», «зачем зеон» — только современные платформы: Intel 12-го поколения и новее, Ryzen 5000 и новее (было 25.12: «поновее» → i5-8400 2017 года)
  if (o.cpu_modern) { const M = cpus.filter(x => /^(LGA1700|LGA1851|AM5)$/.test(x.f.socket || '') || (x.f.socket === 'AM4' && x.f.md && x.f.md.num >= 5000)); if (M.length) cpus = M; }
  // клиент назвал конкретные детали — подбираем остальное вокруг них
  if (o.cpu_key) { const c = S('cpu').filter(x => x.k === o.cpu_key); if (c.length) cpus = c; }
  let gpuFixed = false; // видеокарту назвал клиент: без неё (на встроенной графике) не собираем — иначе «RTX 3070 за 85 000» молча превращалась в ПК без видеокарты
  if (o.gpu_key) { const g = S('gpu').filter(x => x.k === o.gpu_key); if (g.length) { gpus = g; gpuFixed = true; } }
  if (o.vram_min && !gpuFixed) { gpus = gpus.filter(x => vram(x) >= o.vram_min && isNV(x)); gpuFixed = true; } // «следующая ступень» по видеопамяти
  // клиент покупает не всё: «без дисков, без БП, без ОЗУ» — у него свои (обычные запросы — полная сборка)
  const ownG = ((o.skip || []).includes('gpu') && o.own_gpu) || {}; // видеокарта клиента (мощность и уровень), если он её назвал
  const SK = new Set(o.skip || []), NOSET = { case: null, fan: null, q: 0, ctl: null, p: 0, cost: 0 };
  let mbs = S('mb'); const coolers = S('cooler');
  if (o.mb_key) { const m = mbs.filter(x => x.k === o.mb_key); if (m.length) mbs = m; }
  // свои процессор и плата клиента (цена 0, в сборку не попадают) — остальное подбираем под них
  if (o.own && o.own.cpu) cpus = [o.own.cpu]; if (o.own && o.own.mb) mbs = [o.own.mb];

  const pro = prof === PROFILES.work || prof === PROFILES.render3d, NV = x => /^(RTX|GTX|GT)/i.test(x.f.chip || ''), usedV = x => !!(x.f.used || x.f.oldGpu);
  // тяжёлые игры: к видеокарте от RTX 3080 — не меньше 6 современных ядер (решение владельца 25.12.2026: за 100 000 с монитором
  // лучше Ryzen 5 5600 + RTX 3070, чем i3-12100F + RTX 3080). Процессор назвал клиент — не мешаем
  // с 01.01.2027 — уже от RTX 3070 (решение владельца: Xeon E3-1230V6 с RTX 3070 и монитором 34")
  const weakPair = (c, g) => (prof === PROFILES.aaa || prof === PROFILES.gaming) && !o.cpu_key && g >= 6 && c < 5.5;
  let best = null, cheapestTotal = Infinity; const cands = [], all = [];
  for (const cpu of cpus) {
    const cf = cpu.f, cpuG = cpuGame(cf, cpu.n), cpuW = workTier(cf, cpuG);
    if (o.profile === 'office' && cpuG < 3 && cpus.some(x => cpuGame(x.f, x.n) >= 3)) continue;
    // платформа: плата + память + SSD + кулер
    let plat = null;
    // горячие i7/i9 K-серии (до 250 Вт) не ставим на H-чипсеты и самые дешёвые платы — у них слабое питание процессора
    const top9 = /\bi9[\s-]*1[0-4]\d{3}|ultra\s*9[\s-]*2\d{2}|ryzen\s*9[\s-]+\d{4}\s?x3d/i.test(cpu.n);
    const hot = /\bi[79][\s-]*1[0-4]\d{3}K|\bi9[\s-]*1[0-4]\d{3}|ultra\s*[79][\s-]*2\d{2}K|ultra\s*9[\s-]*2\d{2}|ryzen\s*9[\s-]+\d{4}|ryzen\s*7[\s-]+[79]800\s?x3d/i.test(cpu.n); // и 7800X3D (решение владельца 01.01.2027: на MAXSUN B650M-K за 8 430 в сборке за 250 000); // и Ryzen 9, Ryzen 7 9800X3D (решение владельца 01.01.2027: Ryzen 9 9950X3D на MAXSUN B650M-K за 8 430 в сборке «деньги не важны»); // и Core Ultra 7/9 K (было 25.12: Ultra 9 285K на H810M); любой i9 и Ultra 9 — тоже (решение владельца 27.12.2026: i9-13900F на Aigo B760 Max за 6 670); и прошлых поколений — i9-10900, i7-10700K (было 28.12: i9-10900 на Biostar B460GTQ за 3 680)
    for (const mb of mbs) {
      if (blk('mb', mb.f, cf)) continue;
      // и не на самые простые платы B-серии: MAXSUN Challenger, Aigo и всё дешевле 10 000 (решение владельца 31.12.2026: было 30.12 — i9-13900F на MAXSUN Challenger B760M за 9 110)
      if (hot && !(o.own && o.own.mb) && (/^h/i.test(mb.f.chipset || '') || mb.p < 10000 || /maxsun.{0,12}challenger|(^|[\s(])aigo\b/i.test(mb.n))) continue;
      // Ryzen 9 и 9800X3D — не ниже B650 (B550 на AM4): без A-серии и B840 (решение владельца 01.01.2027: Ryzen 9 на GIGABYTE B840M D3HP за 11 290)
      if (hot && /ryzen/i.test(cpu.n) && !(o.own && o.own.mb) && /^(a\d{3}|b840|b450|b350)/i.test(mb.f.chipset || '')) continue;
      // самые мощные (i9, Core Ultra 9, Ryzen 9 X3D) — плата не дешевле 15 000 (решение владельца 01.01.2027: 9950X3D на B650M за 10 010)
      // и в любой сборке от 200 000 (решение владельца 01.01.2027: i7-14700F на Aigo B760 за 6 960 в сборке за 250 000)
      if ((top9 || (B && left >= 200000 && o.mb15 !== false)) && !(o.own && o.own.mb) && mb.p < 15000) continue;
      const ram = SK.has('ram') ? { x: null, q: 0, cost: 0, sticks: 0 } : RAM[mb.f.ddr + '|' + (/^AM/i.test(mb.f.socket || '') ? 'amd' : 'intel')]; if (!ram || (mb.f.ramSlots && ram.sticks > mb.f.ramSlots)) continue;
      const ssd = SK.has('ssd') ? null : mb.f.m2 === 'no' ? ssdSata : mb.f.m2 === '?' ? (ssdSata || ssdAny) : (o.profile === 'office' || o.ssd_cheap ? ssdAny : ssdNvme || ssdAny); if (!ssd && !SK.has('ssd')) continue;
      const cost0 = val(mb) + ram.cost + (ssd ? val(ssd) : 0); if (plat && cost0 >= plat.cost) continue; // уже есть платформа дешевле — полную проверку не делаем
      const chk = C.check({ cpu: { f: cf }, mb: { f: mb.f } });
      if (chk.some(c => c.lvl === 'err' && !/видеокарт|Кулер/.test(c.t))) continue;
      const cost = cost0 + chk.filter(c => c.lvl === 'warn').length * 1500;
      if (!plat || cost < plat.cost) plat = { mb, ram, ssd, cost };
    }
    if (!plat) continue;
    let cool = null;
    if (cf.needCooler && !SK.has('cooler')) {
      // i7/i9 K-серии (до 250 Вт) — охлаждение не слабее самого процессора (было 25.12: i9-14900KF с кулером за 1 600 сом)
      // от 350 000 — водяное охлаждение (решение владельца 01.01.2027)
      // i9 и Core Ultra 9 в монтаже и 3D — водянка или мощный башенный кулер (решение владельца 01.01.2027: i9-14900KF с AG500 в сборке для монтажа)
      cool = (pro && top9 && (cheapest(coolers, x => !blk('cooler', x.f, cf) && x.f.aio && (x.f.rad || 0) >= 240 && (x.f.tdp ? x.f.tdp >= cf.w : true)) || cheapest(coolers, x => !blk('cooler', x.f, cf) && !x.f.aio && (x.f.tdp || 0) >= 280))) || (top350 && cheapest(coolers, x => !blk('cooler', x.f, cf) && x.f.aio && (x.f.rad || 0) >= 240 && (x.f.tdp ? x.f.tdp >= cf.w * 0.75 : true))) || (cf.w >= 240 && cheapest(coolers, x => !blk('cooler', x.f, cf) && x.f.tdp >= cf.w)) || (Q.has('cooler') && cheapest(coolers, x => !blk('cooler', x.f, cf) && x.f.tdp >= 200 && !x.f.aio)) || cheapest(coolers, x => !blk('cooler', x.f, cf) && (x.f.tdp ? x.f.tdp >= cf.w * 0.75 : cf.w <= 90));
      if (!cool) continue;
    }
    const opts = gpus.slice(); if ((cf.igpu === true || SK.has('gpu')) && !gpuFixed) opts.push(null);
    for (const gpu of opts) {
      const b = { cpu: { f: cf }, gpu: gpu ? { f: gpu.f } : null };
      const need = C.powerNeed(SK.has('gpu') ? { ...b, gpu: { f: { w: ownG.w || 220 } } } : b), psu = SK.has('psu') ? null : psuFor(Math.max(need.rec, SK.has('gpu') ? 550 : 0), gpu && gpu.f.w >= 150, gpu ? gpu.f.w : SK.has('gpu') ? ownG.w || 220 : 0); // своя видеокарта клиента — БП с запасом под неё
      if (!psu && !SK.has('psu')) continue;
      const base0 = cpu.p + plat.mb.p + (plat.ram.x ? plat.ram.x.p * plat.ram.q : 0) + (plat.ssd ? plat.ssd.p : 0) + (cool ? cool.p : 0) + (gpu ? gpu.p : 0) + (psu ? psu.p : 0);
      if (B && base0 > left && base0 >= cheapestTotal) continue; // без корпуса уже дороже бюджета — корпус не подбираем
      let cset = SK.has('case') ? NOSET : setFor(plat.mb.f.ff, gpu, cool); // не хватает немного — вентиляторов поменьше, но хотя бы один (решение владельца 25.12.2026), чем терять видеокарту классом выше
      if (!SK.has('case') && gpu && B && (!cset || base0 + cset.p > left)) cset = setFor(plat.mb.f.ff, gpu, cool, 0, argbOf(gpu) ? 2 : 1) || cset;
      // дешёвая белая сборка: белые ARGB не влезают — лучше обычные вентиляторы, чем видеокарта слабее
      if (!SK.has('case') && gpu && B && white && left <= CHEAP_MAX && (!cset || base0 + cset.p > left)) cset = setFor(plat.mb.f.ff, gpu, cool, 0, null, true) || cset;
      if (!cset) continue;
      const total = base0 + cset.p;
      const gT = gpu ? gpu.f.tier : ownG.tier || igTier(cpu.n); // встроенная графика (UHD 630 и т.п.): CS2 ~30 fps на минимальных
      if (gpu && gT >= 3.5 && cpuG < (prof === PROFILES.ai ? 4.2 : Math.min(5, gT * 0.95))) continue;
      if ((gpu || ownG.tier) && weakPair(cpuG, gT)) continue;
      if (hiRes && gpu && gT >= 5 && cpuG < 5.5) continue; // в 2K/4K с мощной видеокартой — не меньше 6 современных ядер, иначе рывки в тяжёлых играх // процессор слабоват для такой видеокарты — упрётся в него
      if (total < cheapestTotal) cheapestTotal = total; // «минимум» — только из сборок, которые программа и правда предложила бы
      if (B && total > left) continue;
      // игровой профиль, а видеокарта в бюджет не влезла: все варианты упираются во встроенную графику —
      // без этой поправки побеждал самый слабый процессор (Pentium), хотя за те же деньги есть 6-ядерный i5
      // 3D и монтаж: V-Ray GPU, Octane, Redshift, OptiX в Blender работают на GeForce — Radeon и Arc для этих задач слабее, чем в играх
      const gS = pro && gpu && !NV(gpu) ? gT - 1.5 : gT;
      const score = prof.score(cpuG, gS, total, left || total, cpuW, gpu) + (!gpu && !ownG.tier && !prof.igpu && prof !== PROFILES.work && prof !== PROFILES.render3d && prof !== PROFILES.ai ? cpuG * 2 : 0);
      // при разнице в производительности меньше 3% берём дешевле
      // бюджет не назван, но видеокарта задана клиентом — самая дешёвая сбалансированная сборка вокруг неё, а не самая дорогая
      const mk = () => ({ score, total, fpsE: Math.round(fpsE(cpuG, gT)), fpsA: Math.round(fpsA(cpuG, gT)), parts: { cpu, mb: plat.mb, ram: plat.ram.x, gpu, ssd: plat.ssd, cooler: cool, psu, case: cset.case }, cset, ramQ: plat.ram.q });
      if (B && gpu && o.profile === 'esports') cands.push(mk());
      if (B) all.push(mk);
      if (B === 0 && o.gpu_key ? (!best || total < best.total) : (!best || score > best.score * 1.03 || (score >= best.score * 0.97 && total < best.total)))
        best = mk();
    }
  }
  // перебор сравнивает варианты по очереди и иногда проходит мимо сборки, которая и сильнее, и дешевле, — берём её
  if (B && best) for (const f of all) { const x = f(); if ((x.score > best.score && x.total <= best.total) || (x.score === best.score && x.total < best.total)) best = x; }
  if (!best) return { ok: false, min: isFinite(cheapestTotal) ? cheapestTotal + extraP : 0 };
  // 3D: деньги в первую очередь — на видеокарту (решение владельца 31.12.2026). Счёт по 0.35 процессора + 0.65 видеокарты
  // иногда брал i9 с б/у RTX 3080 10 ГБ, хотя в бюджет помещалась RTX 4070 Super 12 ГБ с процессором попроще (было 01.01.2027: 3D за 150 000).
  // Берём самую сильную видеокарту, что помещается, а из сборок с ней — лучшую по общему счёту; процессор — не слабее 6 современных ядер
  if (B && prof === PROFILES.render3d && best.parts.gpu && !gpuFixed && !o.cpu_key) {
    const gs = x => !x.parts.gpu ? 0 : Math.min(NV(x.parts.gpu) ? x.parts.gpu.f.tier : x.parts.gpu.f.tier - 1.5, 8);
    const cwOf = x => workTier(x.parts.cpu.f, cpuGame(x.parts.cpu.f, x.parts.cpu.n)), g0 = gs(best), c0 = cwOf(best);
    let top = null;
    for (const f of all) { const x = f(); if (x.total > left || !x.parts.gpu) continue; const g = gs(x); if (g < g0 * 1.02 && !(g >= g0 && vram(x.parts.gpu) > vram(best.parts.gpu))) continue;
      if (cwOf(x) < Math.min(c0, 5.5)) continue;
      // при равной силе — больше видеопамяти (сцены и текстуры): RTX 4070 Super 12 ГБ, а не RTX 3080 10 ГБ
      const vm = vram(x.parts.gpu);
      if (!top || g > top.g || (g === top.g && (vm > top.vm || (vm === top.vm && (x.score > top.x.score || (x.score === top.x.score && x.total < top.x.total)))))) top = { x, g, vm }; }
    if (top) best = top.x;
  }
  // киберспорт: заметная часть бюджета осталась — среди сборок почти того же уровня в CS2 берём ту, что сильнее в остальных играх,
  // а при близкой силе — с новой видеокартой (было 25.12: CS2 за 200 000 → 161 980 с б/у RTX 3080 при новых RTX 5070 в каталоге)
  if (cands.length && left - best.total > Math.max(5000, left * 0.06)) {
    const usedG = x => !!(x.parts.gpu.f.used || x.parts.gpu.f.oldGpu);
    // кадры в самом CS2 при этом не теряем, пока их меньше ~300 (было 26.12: за 65 000 — 275 fps, а за 60 000 — 292)
    const pool = cands.filter(x => x.total <= left && x.score >= best.score * 0.95 && x.fpsE >= Math.min(best.fpsE, 300) * 0.98);
    let top = pool.reduce((a, x) => !a || x.fpsA > a.fpsA || (x.fpsA === a.fpsA && (x.score > a.score || (x.score === a.score && x.total < a.total))) ? x : a, null);
    if (top && usedG(top) && left >= 100000) { const nw = pool.filter(x => !usedG(x) && x.fpsA >= top.fpsA * 0.92).sort((a, b) => b.fpsA - a.fpsA || b.score - a.score || a.total - b.total)[0]; if (nw) top = nw; }
    if (top && top.fpsA > best.fpsA * 1.05) best = top; // заметно сильнее, а не +1 fps за лишние тысячи
  }
  // большой бюджет, а процессор самый простой: в 2K/4K он почти не меняет оценку FPS, и перебор брал самый дешёвый —
  // берём процессор сильнее при той же видеокарте, тратя не больше 60% остатка (было 30.12: Battlefield 6 в 4K за 1 000 000 —
  // RTX 5080 с Ryzen 5 5600 на A520M и медленной памятью, 725 000 не потрачены)
  // 3D — нет: там остаток важнее отдать видеокарте (ниже upGpu), иначе вместо RTX 5070 оставалась б/у RTX 3080
  if (B && best.parts.gpu && !o.cpu_key && prof !== PROFILES.render3d) { const slack0 = left - best.total;
    if (slack0 >= Math.max(30000, left * 0.15)) {
      // монтаж и 3D — по силе в работе (ядра), а не в играх (было 30.12: монтаж за 350 000 — 8-ядерный Ryzen 7 9800X3D вместо Ryzen 9)
      const g0 = best.parts.gpu, cg = x => pro ? workTier(x.parts.cpu.f, cpuGame(x.parts.cpu.f, x.parts.cpu.n)) : cpuGame(x.parts.cpu.f, x.parts.cpu.n), c0 = cg(best); let up = null;
      for (const f of all) { const x = f(); if (x.parts.gpu !== g0 || x.total > left || x.total - best.total > slack0 * 0.6) continue;
        const c = cg(x); if (c < c0 * 1.05) continue; if (!up || c > up.c || (c === up.c && x.total < up.x.total)) up = { x, c }; }
      if (up) best = up.x;
    } }
  // игры от 200 000 — процессор X3D, если сборка с ним при той же или лучшей видеокарте дороже не больше чем на 5 000 (решение владельца 01.01.2027)
  if (B >= 200000 && (prof === PROFILES.gaming || prof === PROFILES.aaa || prof === PROFILES.esports) && !o.cpu_key && best.parts.gpu && !/x3d/i.test(best.parts.cpu.n)) {
    const gt = best.parts.gpu.f.tier || 0; let xb = null;
    for (const f of all) { const x = f(); if (!/x3d/i.test(x.parts.cpu.n) || !x.parts.gpu || (x.parts.gpu.f.tier || 0) < gt * 0.97 || x.fpsA < best.fpsA * 0.97 || x.total > left || x.total > best.total + 5000) continue;
      if (!xb || x.score > xb.score || (x.score === xb.score && x.total < xb.total)) xb = x; }
    if (xb) best = xb;
  }
  // монтаж от 300 000: при той же видеокарте — процессор с большим числом ядер, если помещается (решение владельца 01.01.2027:
  // 8K-монтаж за 600 000 — 12-ядерный Ryzen 9 9900X, хотя 16-ядерный помещался; по уровню cpuTier они одинаковы)
  if (B >= 300000 && prof === PROFILES.work && !o.cpu_key && best.parts.gpu) {
    const cores = x => +((x.parts.cpu.n.match(/(\d{1,2})\s*(?:-?\s*)?(?:cores?|ядер)/i) || [])[1] || 0), c0 = cores(best), w0 = workTier(best.parts.cpu.f, cpuGame(best.parts.cpu.f, best.parts.cpu.n)); let up = null;
    for (const f of all) { const x = f(); if (x.total > left || x.parts.gpu !== best.parts.gpu || cores(x) <= c0) continue;
      if (workTier(x.parts.cpu.f, cpuGame(x.parts.cpu.f, x.parts.cpu.n)) < w0 * 0.97) continue;
      if (!up || cores(x) > cores(up) || (cores(x) === cores(up) && x.total < up.total)) up = x; }
    if (up) best = up;
  }
  if (B) {
    const P = best.parts; let slack = left - best.total;
    const swap = (id, x) => { if (!x || x === P[id]) return; slack -= x.p - P[id].p; best.total += x.p - P[id].p; P[id] = x; };
    const cf = P.cpu.f;
    // остались деньги — видеокарта сильнее при том же процессоре (3D и монтаж), а вместо б/у такой же силы — новая
    // (было 25.12: 3D за 350 000 — 246 680 с RX 9070 XT, хотя RTX 5080 в бюджет помещалась)
    const upGpu = () => {
      if (!P.gpu || gpuFixed || prof.igpu || prof === PROFILES.esports || slack < 5000) return;
      const cur = P.gpu, ct = pro && !NV(cur) ? cur.f.tier - 1.5 : cur.f.tier;
      const L = gpus.filter(g => (prof !== PROFILES.ai || (isNV(g) && vram(g) >= vram(cur))) && (!pro || NV(g)) && (g.f.tier > ct * (pro ? 1.02 : 1.08) || /* в играх +3% не стоят 8 000 сом */ (left >= 100000 && usedV(cur) && !usedV(g) && g.f.tier >= ct * 0.97))).sort((a, b) => b.f.tier - a.f.tier || usedV(a) - usedV(b) || a.p - b.p);
      for (const g of L) {
        if (weakPair(cpuGame(cf, P.cpu.n), g.f.tier)) continue;
        // то же правило, что при подборе: к сильной карте — процессор не слабее (было 01.01.2027: остаток ушёл в RTX 3060 Ti при Xeon E3-1230V6 — монитор 34", 90 000)
        if (g.f.tier >= 3.5 && cpuGame(cf, P.cpu.n) < (prof === PROFILES.ai ? 4.2 : Math.min(5, g.f.tier * 0.95))) continue;
        const rec = C.powerNeed({ cpu: { f: cf }, gpu: { f: g.f } }).rec, ps = !P.psu ? null : P.psu.f.w >= rec ? P.psu : psuFor(rec, true, g.f.w), cs = P.case ? setFor(P.mb.f.ff, g, P.cooler) : best.cset;
        if ((P.psu && !ps) || !cs) continue;
        const d = g.p - cur.p + (ps ? ps.p - P.psu.p : 0) + (cs.p - best.cset.p); if (d > slack) continue;
        slack -= d; best.total += d; P.gpu = g; if (ps) P.psu = ps; best.cset = cs; P.case = cs.case;
        best.fpsE = Math.round(fpsE(cpuGame(cf, P.cpu.n), g.f.tier)); best.fpsA = Math.round(fpsA(cpuGame(cf, P.cpu.n), g.f.tier)); return;
      }
    };
    if (prof === PROFILES.render3d) upGpu(); // 3D — сначала видеокарта, потом 64 ГБ памяти
    if (P.cooler && slack >= 1500) swap('cooler', cheapest(coolers, x => !blk('cooler', x.f, cf) && x.f.tdp >= Math.max(150, cf.w * 1.1) && (!P.case || fits(P.case.f, null, x.f)) && x.p - P.cooler.p <= slack * 0.3 && x.p > P.cooler.p));
    // дорогая игровая сборка, а 16 ГБ памяти и остаток бюджета — добираем до 32 ГБ (двумя планками), если хватает остатка
    // (было: Cyberpunk в 2K за 150 000 — сборка 129 590 с 16 ГБ, 20 000 не потрачены)
    // монтаж и 3D от 150 000 — 64 ГБ, если остаются деньги (было 25.12: 3D за 160 000 — 134 840, 25 000 не потрачены)
    const ramT = /^(work|render3d|ai)$/.test(o.profile || '') && left >= 150000 ? 64 : 32;
    if (P.ram && left >= 100000 && /^(gaming|aaa|render3d|esports|work|ai)$/.test(o.profile || 'gaming') && !(+o.ram_gb) && (P.ram.f.gb || 0) * best.ramQ < ramT) {
      const pl = /^AM/i.test(P.mb.f.socket || '') ? 'amd' : 'intel'; let r32 = null;
      for (const x of S('ram')) { const f = x.f; if (f.ddr !== P.mb.f.ddr || (+o.ram_mhz && f.mhz < +o.ram_mhz) || (f.only && f.only !== pl) || (o.ram_ddr && f.ddr !== o.ram_ddr)) continue;
        const q = f.sticks >= 2 && f.gb >= ramT ? 1 : f.sticks === 1 && f.gb * 2 >= ramT ? 2 : 0; if (!q || (P.mb.f.ramSlots && f.sticks * q > P.mb.f.ramSlots)) continue;
        const cost = x.p * q; if (!r32 || cost < r32.cost) r32 = { x, q, cost }; }
      const d = r32 ? r32.cost - P.ram.p * best.ramQ : Infinity;
      if (d > 0 && d <= slack) { slack -= d; best.total += d; P.ram = r32.x; best.ramQ = r32.q; }
    }
    if (prof !== PROFILES.render3d) upGpu(); // монтаж — после памяти
    if (P.ssd && P.ssd.f.gb < 1000 && slack >= 6000) swap('ssd', cheapest(S('ssd'), x => x.f.gb >= 1000 && x.f.gb < 4000 && (!top350 || GEN4.test(x.n)) && (P.mb.f.m2 === 'no' ? !/^(NVMe|M\.2)/.test(x.f.type) : /^NVMe/.test(x.f.type) || P.mb.f.m2 === '?') && x.p - P.ssd.p <= slack * 0.5));
    // на 1 ТБ не хватило, а диск 240–256 ГБ и деньги есть — хотя бы 480–512 ГБ (было 26.12: офис за 60 000 — SSD 240 ГБ и 15 000 не потрачены)
    if (P.ssd && P.ssd.f.gb < 450 && slack >= 3000 && !(+o.ssd_gb) && !o.lean) swap('ssd', cheapest(S('ssd'), x => x.f.gb >= 480 && x.f.gb < 1000 && (P.mb.f.m2 === 'no' ? !/^(NVMe|M\.2)/.test(x.f.type) : /^NVMe/.test(x.f.type) || P.mb.f.m2 === '?') && x.p - P.ssd.p <= slack));
    // дорогая игровая сборка: видеокарта уже лучшая, а деньги остались — память побыстрее и плата не самая простая (решение владельца 01.01.2027:
    // за 180 000 — RTX 4080 с памятью 2666 МГц и платой Aigo; «пусть карта хорошая, а если есть остаток — поднять частоту памяти и плату»)
    if (/^(gaming|aaa|esports)$/.test(o.profile || 'gaming') && left >= 150000 && !(o.own && o.own.mb) && !o.mb_key) {
      const pl = /^AM/i.test(P.mb.f.socket || '') ? 'amd' : 'intel', gbNow = (P.ram ? (P.ram.f.gb || 0) * (P.ram.f.sticks >= 2 ? 1 : 1) * best.ramQ : 0), fast = P.mb.f.ddr === 'DDR5' ? 5600 : 3200;
      if (P.ram && slack >= 1000 && (P.ram.f.mhz || 0) < fast && !(+o.ram_mhz)) { let rb = null;
        for (const x of S('ram')) { const f = x.f; if (f.ddr !== P.mb.f.ddr || (f.only && f.only !== pl) || (f.mhz || 0) < fast) continue;
          const q = f.sticks >= 2 ? 1 : 2; if ((f.gb || 0) * q !== gbNow || (P.mb.f.ramSlots && f.sticks * q > P.mb.f.ramSlots)) continue;
          const c = x.p * q; if (!rb || c < rb.c) rb = { x, q, c }; }
        const d = rb ? rb.c - P.ram.p * best.ramQ : Infinity; if (d > 0 && d <= slack) { slack -= d; best.total += d; P.ram = rb.x; best.ramQ = rb.q; } }
      const CHEAPMB = x => x.p < 9000 || /maxsun.{0,12}challenger|(^|[\s(])aigo\b/i.test(x.n) || /^h/i.test(x.f.chipset || '');
      if (CHEAPMB(P.mb) && slack >= 2000) { const FR = { ITX: 1, mATX: 2, ATX: 3 }, r0 = FR[P.mb.f.ff] || 3; let mb2 = null;
        for (const x of S('mb')) { if (CHEAPMB(x) || x.f.socket !== P.mb.f.socket || x.f.ddr !== P.mb.f.ddr || (FR[x.f.ff] || 3) > r0 || blk('mb', x.f, cf)) continue;
          if (P.ram && x.f.ramSlots && P.ram.f.sticks * best.ramQ > x.f.ramSlots) continue; if (P.ssd && /^NVMe/.test(P.ssd.f.type || '') && x.f.m2 === 'no') continue;
          if (C.check({ cpu: { f: cf }, mb: { f: x.f } }).some(c => c.lvl === 'err' && !/видеокарт|Кулер/.test(c.t))) continue;
          if (x.p - P.mb.p <= slack && (!mb2 || x.p < mb2.p)) mb2 = x; }
        if (mb2) swap('mb', mb2); } }
    // остались деньги — игровой корпус с хорошим обдувом (не меньше трёх вентиляторов) вместо самого простого
    if (P.gpu && P.case && slack >= 1500 && (best.cset.case.f.fans || 0) + best.cset.q < 3) { const n = setFor(P.mb.f.ff, P.gpu, P.cooler, 3), d = n ? n.p - best.cset.p : 0;
      if (n && d > 0 && d <= slack * 0.8) { slack -= d; best.total += d; best.cset = n; P.case = n.case; } }
    if (P.psu && !P.psu.f.cert && slack >= 800) swap('psu', cheapest(psus, x => x.f.cert && x.f.w >= P.psu.f.w && x.p - P.psu.p <= slack));
  }
  const build = {}; for (const [id, x] of Object.entries(best.parts)) if (x && !/^own_/.test(x.k)) build[id] = x.k;
  if (mon) build.mon = mon.k;
  if (hdd) build.hdd = hdd.k;
  if (best.cset.fan) { build.fan = best.cset.fan.k; build.fan_qty = best.cset.q; }
  if (best.cset.ctl) build.ctl = best.cset.ctl.k;
  if (best.parts.ram) build.ram_qty = best.ramQ;
  return { ok: true, build, total: best.total + extraP, profile: prof.name, res: hiRes ? o.res : 'fhd', fps: { esports: best.fpsE, aaa: best.fpsA } };
}

// Компьютер для нейросетей: сначала видеопамять. Диск на 512 ГБ вместо 1 ТБ — если так помещается карта с большей памятью;
// 64 ГБ оперативной — если модель клиента не помещается в видеопамять, а карта от этого не становится хуже.
export function autoAi(cat, o, want) {
  const vr = r => r.ok && r.build.gpu ? vram(cat.byK.get(r.build.gpu)) : 0;
  let r = autoBuild(cat, o); if (o.gpu_key || !(+o.budget > 0)) return r;
  if (!(+o.ssd_gb)) for (const s of [{ ssd_gb: 512 }, { ssd_gb: 512, ram_gb: +o.ram_gb || 32 }]) { const z = autoBuild(cat, { ...o, ...s }); if (vr(z) > vr(r) && vr(z) >= 12) { r = z; o = { ...o, ...s }; break; } }
  if (want && !want.img && want.need > vr(r) && !(+o.ram_gb >= 64)) for (const s of [{}, { ssd_gb: 512 }]) { const z = autoBuild(cat, { ...o, ...s, ram_gb: 64 }); if (z.ok && vr(z) >= vr(r) && vr(z) >= 12) { r = z; break; } }
  return r;
}
// следующая ступень по видеопамяти: { gb, total, chip, used } — самая дешёвая разумная сборка (32 ГБ памяти, SSD 512 ГБ)
export function aiNext(cat, o, cur) {
  for (const gb of [12, 16, 24, 32]) { if (gb <= cur) continue;
    const p = { ...o, vram_min: gb, ram_gb: Math.max(gb >= 16 ? 32 : 16, +o.ram_gb || 0), ssd_gb: +o.ssd_gb || 512 }; delete p.gpu_key; const m = autoBuild(cat, { ...p, budget: 1 }).min; if (!m) continue;
    for (const k of [1, 1.03, 1.08]) { const z = autoBuild(cat, { ...p, budget: Math.ceil(m * k / 500) * 500 }); if (!z.ok || !z.build.gpu) continue; const g = cat.byK.get(z.build.gpu); return { gb: vram(g), total: z.total, chip: g.f.chip || g.n.slice(0, 40), used: !!(g.f.used || g.f.oldGpu || g.f.hid) }; } }
  return null;
}

// оценка FPS готовой сборки (для вопросов «сколько fps будет в 2К?») — те же формулы, что при подборе
export function fpsOfBuild(cat, b) {
  const cpu = b && b.cpu && cat.byK.get(b.cpu), gpu = b && b.gpu && cat.byK.get(b.gpu); if (!cpu) return null;
  const c = cpuGame(cpu.f, cpu.n), g = gpu ? gpu.f.tier || 0 : igTier(cpu.n), out = {};
  for (const [r, ke, ka] of [['fhd', 1, 1], ['qhd', 0.75, 0.68], ['4k', 0.45, 0.42]]) out[r] = { esports: Math.round(Math.min(c * 55, g * ke * 75)), aaa: Math.round(Math.min(c * 20, g * ka * 14)) };
  return out;
}
