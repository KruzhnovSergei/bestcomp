// Подбор лучшей сборки под задачу и бюджет перебором: для каждого процессора — самая дешёвая
// совместимая платформа (плата + память + SSD + кулер), для каждой видеокарты — нужный блок питания и корпус.
// Из всех вариантов в пределах бюджета берётся самый производительный для задачи (при равенстве — дешевле).
// Совместимость проверяет cfg-lib.js — те же правила, что и в конфигураторе на сайте.
import '../cfg-lib.js';
const C = globalThis.CFG;

const PROFILES = {
  esports: { name: 'киберспорт (CS2, Valorant, Dota 2)', ram: 16, score: (c, g) => 0.6 * Math.min(c, 9.5) + 0.4 * Math.min(g, 6.5) },
  aaa: { name: 'тяжёлые игры', ram: 16, score: (c, g) => 0.25 * Math.min(c, 7.5) + 0.75 * g },
  gaming: { name: 'игры вообще', ram: 16, score: (c, g) => 0.4 * Math.min(c, 8.5) + 0.6 * g },
  work: { name: 'монтаж, 3D, работа', ram: 32, score: (c, g) => 0.6 * c + 0.4 * Math.min(g, 7) },
  office: { name: 'офис, учёба', ram: 16, igpu: true, score: (c, g, t, B) => Math.min(c, 5.5) - 2 * t / B },
};
const val = x => x.p * (x.st ? 1 : 1.06); // при близкой цене — то, что в наличии
const cheapest = (list, ok) => { let best = null; for (const x of list) if (ok(x) && (!best || val(x) < val(best))) best = x; return best; };
const WHITE = /white|\bwh\b|бел/;

export function autoBuild(cat, o) {
  const prof = PROFILES[o.profile] || PROFILES.gaming;
  const B = +o.budget || 0;
  const ok = x => o.used_ok || !x.f.used;
  const S = id => (cat.bySlot[id] || []).filter(ok);

  // монитор — заранее, его цена вычитается из бюджета
  let mon = null;
  if (o.monitor && o.monitor !== 'none') {
    const m = o.monitor;
    mon = cheapest(S('mon'), x => x.f.inch >= 23 && (m === 'qhd' ? /2560/.test(x.f.res) : /1920/.test(x.f.res) || !x.f.res) && (m === 'fhd144' ? x.f.hz >= 144 : m === 'qhd' ? x.f.hz >= 120 : true));
  }
  const left = B - (mon ? mon.p : 0);

  // память: сколько ГБ и самый дешёвый способ набрать их двумя планками (для каждого типа DDR)
  const ramGb = +o.ram_gb || (o.profile === 'work' ? 32 : left > 180000 ? 32 : 16);
  const RAM = {};
  for (const x of S('ram')) {
    const f = x.f, opts = [];
    if (f.sticks >= 2 && f.gb >= ramGb) opts.push(1);
    if (f.sticks === 1 && f.gb * 2 >= ramGb) opts.push(2);
    if (f.sticks === 1 && f.gb >= ramGb && ramGb <= 8) opts.push(1);
    for (const q of opts) { const cost = val(x) * q, cur = RAM[f.ddr]; if (!cur || cost < cur.cost) RAM[f.ddr] = { x, q, cost, sticks: f.sticks * q }; }
  }
  // SSD
  const ssdGb = +o.ssd_gb || (o.profile === 'work' ? 1000 : o.profile === 'office' || left < 50000 ? 256 : 512);
  const ssdAny = cheapest(S('ssd'), x => x.f.gb >= ssdGb * 0.9), ssdSata = cheapest(S('ssd'), x => x.f.gb >= ssdGb * 0.9 && !/^(NVMe|M\.2)/.test(x.f.type));
  const ssdNvme = cheapest(S('ssd'), x => x.f.gb >= ssdGb * 0.9 && /^NVMe/.test(x.f.type));
  // корпуса: по формату платы; цвет; в дорогой сборке — не самый дешёвый
  const good = left >= 100000;
  const cases = S('case').filter(x => !x.f.psuW && (!o.case_color || o.case_color !== 'white' || WHITE.test(C.low(x.n))) && (!good || x.p >= 2500));
  const caseFor = {}; for (const ff of ['ITX', 'mATX', 'ATX', 'E-ATX', '']) caseFor[ff] = cheapest(cases, x => !C.blocks('case', x.f, { mb: { f: { ff } } }));
  // блоки питания по мощности
  const psus = S('psu').filter(x => !good || x.f.cert);
  const psuFor = w => cheapest(psus, x => x.f.w >= w);

  // процессоры и видеокарты — по одной (самой выгодной) позиции каждой модели
  const uniq = (list, key) => { const m = new Map(); for (const x of list) { const k = key(x), c = m.get(k); if (!c || val(x) < val(c)) m.set(k, x); } return [...m.values()]; };
  let cpus = uniq(S('cpu'), x => x.f.md ? `${x.f.md.line}${x.f.md.num}${x.f.md.sfx}|${x.f.needCooler}` : x.n);
  if (o.cpu_brand === 'intel' || o.cpu_brand === 'amd') cpus = cpus.filter(x => (x.f.md && x.f.md.brand) === o.cpu_brand || (!x.f.md && o.cpu_brand === 'intel' && /intel|xeon/i.test(x.n)));
  if (prof.igpu) cpus = cpus.filter(x => x.f.igpu === true);
  let gpus = prof.igpu || o.gpu === 'none' ? [] : uniq(S('gpu'), x => x.f.chip + '|' + ((C.low(x.n).match(/(\d{1,2})\s?gb/) || [])[1] || ''));
  const mbs = S('mb'), coolers = S('cooler');

  let best = null, cheapestTotal = Infinity;
  for (const cpu of cpus) {
    const cf = cpu.f, cpuT = C.cpuTier(cf);
    // платформа: плата + память + SSD + кулер
    let plat = null;
    for (const mb of mbs) {
      if (C.blocks('mb', mb.f, { cpu: { f: cf } })) continue;
      const chk = C.check({ cpu: { f: cf }, mb: { f: mb.f } });
      if (chk.some(c => c.lvl === 'err' && !/видеокарт|Кулер/.test(c.t))) continue;
      const ram = RAM[mb.f.ddr]; if (!ram || (mb.f.ramSlots && ram.sticks > mb.f.ramSlots)) continue;
      const ssd = mb.f.m2 === 'no' ? ssdSata : mb.f.m2 === '?' ? (ssdSata || ssdAny) : (o.profile === 'office' ? ssdAny : ssdNvme || ssdAny); if (!ssd) continue;
      const cost = val(mb) + ram.cost + val(ssd) + chk.filter(c => c.lvl === 'warn').length * 1500;
      if (!plat || cost < plat.cost) plat = { mb, ram, ssd, cost };
    }
    if (!plat) continue;
    let cool = null;
    if (cf.needCooler) {
      cool = cheapest(coolers, x => !C.blocks('cooler', x.f, { cpu: { f: cf } }) && (!x.f.tdp || x.f.tdp >= cf.w * 0.75) && (cf.w < 200 || x.f.tdp));
      if (!cool) continue;
    }
    const cs = caseFor[plat.mb.f.ff] || caseFor['']; if (!cs) continue;
    const opts = gpus.slice(); if (cf.igpu === true) opts.push(null);
    for (const gpu of opts) {
      const b = { cpu: { f: cf }, gpu: gpu ? { f: gpu.f } : null };
      const need = C.powerNeed(b), psu = psuFor(need.rec); if (!psu) continue;
      const total = cpu.p + plat.mb.p + plat.ram.x.p * plat.ram.q + plat.ssd.p + (cool ? cool.p : 0) + (gpu ? gpu.p : 0) + psu.p + cs.p;
      if (total < cheapestTotal) cheapestTotal = total;
      if (B && total > left) continue;
      const score = prof.score(cpuT, gpu ? gpu.f.tier : 0.5, total, left || total);
      if (!best || score > best.score + 0.05 || (Math.abs(score - best.score) <= 0.05 && total < best.total))
        best = { score, total, parts: { cpu, mb: plat.mb, ram: plat.ram.x, gpu, ssd: plat.ssd, cooler: cool, psu, case: cs }, ramQ: plat.ram.q };
    }
  }
  if (!best) return { ok: false, min: isFinite(cheapestTotal) ? cheapestTotal + (mon ? mon.p : 0) : 0 };
  const build = {}; for (const [id, x] of Object.entries(best.parts)) if (x) build[id] = x.k;
  if (mon) build.mon = mon.k;
  build.ram_qty = best.ramQ;
  return { ok: true, build, total: best.total + (mon ? mon.p : 0), profile: prof.name };
}
