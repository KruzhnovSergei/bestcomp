// Внешний вид: «тотал вайт», водянка (в том числе названной фирмы), подсветка — детали подбирает программа, а не нейросеть.
// (было 26.12: «тотал вайт с ддр5 подсветкой и дипкул водянка» за 250 000 → «жидкостную DeepCool в белом не нашёл», хотя она есть за 7 170;
//  чёрные блок питания, кулер и видеокарта в «белой» сборке, а белая RTX 5070 в бюджет помещалась)
import { caseSet, fits } from './optimizer.mjs';
export const isWhite = n => /white|(?<![a-z])(wh|wht)(?![a-z])|(?<![а-яё])бел(ый|ая|ое|ые|ого|ой|ом)?(?![а-яё])/i.test(n);
const isRgb = n => /a?rgb|подсвет/i.test(n), radOf = x => x.f.rad || +((x.n.match(/(?<!\d)(120|240|280|360|420)(?!\d)/) || [])[1] || 0);
const BR = [['DeepCool', /deep\s?cool|дип\s?к[уо]л+/i], ['Thermaltake', /thermaltake|термалт[еэ]йк/i], ['Aerocool', /aero\s?cool|а[эе]рокул/i], ['MSI', /(?<![a-z])msi(?![a-z])|мси/i], ['Jungle Leopard', /jungle|леопард/i], ['ASUS', /asus|асус/i], ['Snowman', /snowman/i], ['TechColquet', /colquet/i], ['Thermalright', /thermalright|термалра[йи]т/i]];
const AIOW = /водянк|водян[а-яё]*\s+охл|вод[а-яё]+\s+охлажд|жидкостн|(?<![а-яё])с[жв]о(?![а-яё])|(?<![a-z])aio(?![a-z])|liquid/i;
const TOTAL = /тотал[а-яё]*[\s-]*(вайт|уайт|white)|total[\s-]*(white|вайт)|(?<![а-яё])(вс[её]|весь|вся|полность[юу]|целиком)\s+(?:[а-яё]+\s+){0,2}(в\s+)?бел(ый|ая|ое|ые|ом|ого|ую)(?![а-яё])|(?<![а-яё])бел(ая|ую|ой)\s+сборк|сборк[а-яё]*\s+(?:[а-яё]+\s+)?(в\s+бел(ом|ых)|бел(ая|ую|ого))(?![а-яё])/i;
const DARK = /(тотал|total|вс[её]|полность[юу]|сборк[а-яё]*)\s*(в\s+)?(бл[эе]к|black|ч[её]рн)|не\s+бел/i;
export function lookWish(texts) {
  let white = false, aio = false, brand = null, rgb = false, rad = 0;
  for (const t0 of texts) { const t = String(t0), parts = t.split(/[,.;\n]|\s(?:и|а|но)\s/);
    if (DARK.test(t)) white = false; else if (TOTAL.test(t)) white = true;
    for (const p of parts) if (AIOW.test(p)) { if (/(^|\s)(без|не|нафиг|убер[а-яё]*|зачем|вместо)\s/i.test(p)) { aio = false; brand = null; } else if (!/\?/.test(p) || !/(что|чем|какая|лучше|нужна\s+ли|зачем)/i.test(p)) { aio = true; const b = BR.find(([, re]) => re.test(p)); brand = b ? b : brand; const z = p.match(/(?<!\d)(240|280|360|420)(?!\d)/); if (z) rad = +z[1]; } }
    if (/подсвет|rgb|ргб|менять\s+цвет|светящ/i.test(t)) rgb = !/(без|не\s+надо|не\s+нужн[а-яё]*)\s+(\S+\s+)?(подсвет|rgb|ргб)/i.test(t); }
  return white || aio ? { white, aio, brand, rgb, rad } : null;
}
const NAME = { cooler: 'охлаждение', case: 'корпус', psu: 'блок питания', ram: 'память', gpu: 'видеокарта', mb: 'материнская плата' };
// a — ключи деталей (меняются на месте); total(a) → { sum, errs }; cap — предел суммы (0 — не назван). Возвращает, что поменяли и что осталось не белым
export function applyLook(cat, a, W, cap, total, skip = []) {
  // два прохода: белая память или блок питания дешевле прежних освобождают деньги на водянку и видеокарту
  const A = pass(cat, a, W, cap, total, skip), B = A.done.length ? pass(cat, a, W, cap, total, skip) : A, m = new Map([...A.done, ...B.done].map(d => [d.id, d]));
  return { done: [...m.values()], left: B.left };
}
function pass(cat, a, W, cap, total, skip) {
  const at = id => a[id] && cat.byK.get(String(a[id]).trim()), base = total(a), lim = cap ? Math.max(cap, base.sum) : base.sum * 1.12, done = [], left = [];
  const put = (id, ch, why) => { const t = { ...a, ...ch }; for (const k of Object.keys(t)) if (t[k] == null) delete t[k]; const r = total(t); if (r.errs > base.errs || r.sum > lim) return r.sum > lim ? r.sum : -1; for (const k of Object.keys(a)) if (!(k in t)) delete a[k]; Object.assign(a, t); done.push({ id, x: cat.byK.get(t[id]), why }); return 0; };
  const cost = x => x.p * (x.st ? 1 : 1.04), fresh = x => !x.f.used && !x.f.hid, free = id => at(id) && !skip.includes(id);
  // первая деталь из списка, которая подошла и поместилась; иначе — почему нет
  const first = (id, L, ch) => { let over = 0; for (const x of L.slice(0, 12)) { const e = ch(x); if (!e) continue; const r = put(id, e); if (r === 0) return true; if (r > 0) over = over ? Math.min(over, r) : r; } left.push({ id, over: over ? over - lim : 0, none: !L.length }); return false; };
  const mb = at('mb'), ff = mb ? mb.f.ff : 'mATX';
  const caseFor = cool => { const g = at('gpu'), c = at('case'); if (skip.includes('case') || !c) return {}; if (fits(c.f, g && g.f, cool.f) && (!W.white || isWhite(c.n)) && !(cool.f.aio && !c.f.aio)) return {};
    const n = caseSet(cat, { ff, gpu: g && g.f, cool: { ...cool.f, rad: radOf(cool) }, white: W.white || isWhite(c.n), argb: true }); return n ? { case: n.case.k, fan: n.fan ? n.fan.k : null, fan_qty: n.fan ? n.q : null, ctl: n.ctl ? n.ctl.k : null } : null; };
  // память — первой: такая же белая, но дешевле, освобождает деньги на остальное
  if (W.white && free('ram')) { const r0 = at('ram'), q0 = +a.ram_qty || 1, gb = (r0.f.gb || 0) * q0, good = isWhite(r0.n) && (!W.rgb || isRgb(r0.n));
      const L = (cat.bySlot.ram || []).filter(x => fresh(x) && isWhite(x.n) && x.f.ddr === r0.f.ddr && (!W.rgb || isRgb(x.n)) && (!x.f.only || x.f.only === (/^AM/.test((mb && mb.f.socket) || '') ? 'amd' : 'intel'))).map(x => ({ x, q: x.f.sticks >= 2 && x.f.gb === gb ? 1 : x.f.sticks === 1 && x.f.gb * 2 === gb ? 2 : 0 })).filter(o => o.q).sort((p, q) => cost(p.x) * p.q - cost(q.x) * q.q);
      if (!good) first('ram', L.map(o => o.x), x => ({ ram: x.k, ram_qty: L.find(o => o.x === x).q }));
      else if (L[0] && L[0].x.p * L[0].q < r0.p * q0 * 0.9 && (L[0].x.f.mhz || 0) >= (r0.f.mhz || 0) && free('gpu') && !isWhite(at('gpu').n)) put('ram', { ram: L[0].x.k, ram_qty: L[0].q }); } // та же белая память дешевле — деньги пойдут на белую видеокарту
  // охлаждение: водянка от 240 мм, сначала названной фирмы, потом белая
  if (free('cooler')) { const c = at('cooler'), good = x => (!W.aio || x.f.aio) && (!W.brand || !W.aio || W.brand[1].test(x.n)) && (!W.white || isWhite(x.n)) && !(W.aio && W.rad && radOf(x) < W.rad);
    if (!good(c)) { const L = (cat.bySlot.cooler || []).filter(x => fresh(x) && !!x.f.aio === !!(W.aio || c.f.aio) && (!(W.aio || c.f.aio) || radOf(x) >= (W.rad || 240)) && (W.aio || c.f.aio || (x.f.tdp || 0) >= Math.min(c.f.tdp || 0, 150)) && (!W.rgb || !W.aio || isRgb(x.n)));
      const s = x => (W.aio && W.brand && W.brand[1].test(x.n) ? 4 : 0) + (W.white && isWhite(x.n) ? 2 : 0) + (isRgb(x.n) ? 1 : 0) + (W.rad && new RegExp(`(?<!\\d)${W.rad}(?!\\d)`).test(x.n) ? 1.5 : 0), top = L.filter(x => W.aio || isWhite(x.n)).sort((p, q) => s(q) - s(p) || cost(p) - cost(q));
      first('cooler', top, x => { const cs = caseFor(x); return cs && { cooler: x.k, ...cs }; }); } }
  if (W.white) {
    if (free('case') && !isWhite(at('case').n)) { const c = at('cooler'), n = c ? caseFor(c) : (() => { const g = at('gpu'), z = caseSet(cat, { ff, gpu: g && g.f, white: true, argb: true }); return z && { case: z.case.k, fan: z.fan ? z.fan.k : null, fan_qty: z.fan ? z.q : null, ctl: z.ctl ? z.ctl.k : null }; })(); if (n && n.case) { const r = put('case', n); if (r) left.push({ id: 'case', over: r > 0 ? r - lim : 0 }); } else left.push({ id: 'case', none: true }); }
    if (free('psu') && !isWhite(at('psu').n)) { const p0 = at('psu').f; first('psu', (cat.bySlot.psu || []).filter(x => fresh(x) && isWhite(x.n) && x.f.w >= p0.w && (!p0.cert || x.f.cert || /80\s?(\+|plus)/i.test(x.n))).sort((p, q) => cost(p) - cost(q)), x => ({ psu: x.k })); }
    if (free('gpu') && !isWhite(at('gpu').n)) { const g0 = at('gpu'), gb = n => (String(n).match(/(\d{1,2})\s?gb/i) || [])[1] || ''; first('gpu', (cat.bySlot.gpu || []).filter(x => fresh(x) && !x.f.oldGpu && isWhite(x.n) && x.f.chip === g0.f.chip && gb(x.n) === gb(g0.n)).sort((p, q) => cost(p) - cost(q)), x => { const c = at('case'), cl = at('cooler'); return !c || fits(c.f, x.f, cl && cl.f) ? { gpu: x.k } : null; }); }
    if (free('mb') && !isWhite(mb.n)) { const wifi = /wi-?fi|\bwf\d/i, D = at('ram'), n = D ? (D.f.sticks || 1) * (+a.ram_qty || 1) : 2; first('mb', (cat.bySlot.mb || []).filter(x => fresh(x) && isWhite(x.n) && x.f.socket === mb.f.socket && x.f.ddr === mb.f.ddr && (!wifi.test(mb.n) || wifi.test(x.n)) && (!x.f.ramSlots || n <= x.f.ramSlots) && !(x.f.ff === 'ATX' && at('case') && at('case').f.ff !== 'ATX')).sort((p, q) => cost(p) - cost(q)), x => ({ mb: x.k })); }
  }
  return { done, left };
}
// что в сборке белое, а что нет — одной-двумя фразами, суммы точные
export function lookText(cat, a, W, R, money) {
  const at = id => a[id] && cat.byK.get(String(a[id]).trim()), short = x => x.n.replace(/^(cpu\s+cooler|liquid\s+cooler|водяное\s+охлаждение|система\s+жидкостного\s+охлаждения|корпус(\s+аквариум)?|блок\s+питания|видеокарта(\s+vga)?|материнская\s+плата|оперативная\s+память)\s*/i, '').replace(/\s*\(.*$/, '').split(/\s+w\/o|,|\s+\d+x120/)[0].slice(0, 48).trim(), out = [];
  const c = at('cooler'); if (W.aio && c && c.f.aio) out.push(`Водянка — ${short(c)} за ${money(c.p)}${W.rgb && isRgb(c.n) ? ', с подсветкой ARGB' : ''}.`);
  if (W.white) { const w = ['case', 'cooler', 'ram', 'gpu', 'mb', 'psu'].filter(id => at(id) && isWhite(at(id).n)), no = ['case', 'cooler', 'ram', 'gpu', 'mb', 'psu'].filter(id => at(id) && !isWhite(at(id).n));
    if (w.length) out.push(`Белые в сборке: ${w.map(id => NAME[id]).join(', ')}.`);
    if (no.length) out.push(`Не белые: ${no.map(id => { const l = R.left.find(z => z.id === id); return NAME[id] + (l && l.over > 0 ? ` (белая не помещается в бюджет, не хватает ${money(Math.ceil(l.over / 10) * 10)})`.replace('белая', id === 'psu' || id === 'case' ? 'белый' : id === 'cooler' ? 'белое' : 'белая') : l ? ' (подходящей белой в каталоге нет)'.replace('подходящей белой', id === 'psu' || id === 'case' ? 'подходящего белого' : id === 'cooler' ? 'подходящего белого' : 'подходящей белой') : ''); }).join(', ')}.`); }
  return out.join(' ');
}
