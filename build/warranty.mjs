// Гарантия на странице товара. Условия назвал владелец 26.12.2026:
//  • комплектующие, мониторы, ноутбуки, готовые ПК — 12 месяцев, кроме товаров, где указан другой срок;
//  • б/у видеокарты — от 1 месяца, проверяем перед продажей;  • ИБП, инверторы, стабилизаторы — от 6 месяцев;
//  • остальное (мыши, клавиатуры, наушники, колонки, охлаждение и т. п.) — срок зависит от модели, скажет менеджер.
// Срок приходит сам: «Склад и касса» берёт его из колонки «Гарантия» при загрузке прайса (или из карточки своего товара) и кладёт в каталог — поле w:
//   месяцы; отрицательное — дни (меньше месяца); 0 — колонка есть, а срок не указан; нет поля — в прайсе гарантии нет или он загружен до 26.12.2026.
// Если поставщик даёт 24 или 36 месяцев, показываем полный срок (решение владельца 26.12.2026).
// build/warranty.json — сроки из 11 прайсов от 04–25.12.2026 (срок → ключи товаров), работает, пока прайс не загрузили заново.
import fs from 'node:fs'; import path from 'node:path'; import { ROOT, clean, h6, used } from './lib.mjs';
const EX = new Map(); for (const [w, ks] of Object.entries(JSON.parse(fs.readFileSync(path.join(ROOT, 'build', 'warranty.json'), 'utf8')))) for (const k of ks.split(' ')) EX.set(k, +w);
const key = s => clean(s).toLowerCase().replace(/[^a-zа-яё0-9]+/g, ' ').trim();
const YEAR = /^(cpu\.|mb\.|ram\.|gpu\.(nv|amd|arc)|disk\.(nvme|sata|hdd|cctv|ext)|psu\.pc|case\.(atx|matx|itx|eatx)|mon\.\d|nb\.|pc\.)/;
// в «Ноутбуках» и «Мониторах» попадаются запчасти, а в готовых ПК — подушки для кресел
const PART = /panel|матриц|запчаст|корпус ноутбук|подушк|поддержк|крышк|шлейф|петли/i;
// поколения, которых новыми уже не выпускают: поставщики присылают такие карты без пометки б/у (то же правило у консультанта, ai/core.mjs)
export const OLD_GPU = /GTX\s?-?(9|10|16)\d\d(?!\d)|RTX\s?-?20[5-8]0|RTX\s?-?30(60\s?Ti|70|80|90)|RTX\s?-?40\d0|RX\s?-?[56]\d{3}/i;
const mon = m => m + ' ' + (m % 10 === 1 && m % 100 !== 11 ? 'месяц' : m % 10 >= 2 && m % 10 <= 4 && !(m % 100 >= 12 && m % 100 <= 14) ? 'месяца' : 'месяцев');
// {m, t}: m — срок в месяцах для разметки (0 — не называем), t — текст для страницы
export function warranty(x) {
  const n = String(x.raw || x.n), c = x.code || '', ask = { m: 0, t: 'срок подскажет менеджер' };
  const gpu = /^gpu\.(nv|amd|arc)/.test(c), ex = EX.get(h6(key(n))), w = typeof x.w === 'number' ? x.w : ex === undefined ? null : ex;
  if (typeof x.w === 'number' && w > 0 && x.st && !(gpu && used(n))) return { m: w, t: mon(w) };   // свой товар: срок из карточки
  if (used(n)) return gpu ? { m: 0, t: 'от 1 месяца, проверяем перед продажей' } : w > 0 ? { m: w, t: mon(w) } : ask;
  const inName = n.match(/\((?:гарантия\s*)?(\d{1,2})\s*(мес|год|лет)[а-я]*\.?\s*\)/i);
  if (w !== null && !(w === 0 && inName)) {
    if (gpu && OLD_GPU.test(n) && w < 12) return { m: 0, t: 'от 1 месяца, точный срок подскажет менеджер' };
    if (w > 0) return { m: w, t: mon(w) };
    return w === 0 && /^case\.(atx|matx|itx|eatx)/.test(c) ? { m: 12, t: mon(12) } : ask;
  }
  if (inName && !/^soft\./.test(c)) { const m = +inName[1] * (/^мес/i.test(inName[2]) ? 1 : 12); if (m > 0 && m <= 36) return { m, t: mon(m) }; }
  if (gpu && OLD_GPU.test(n)) return { m: 0, t: 'от 1 месяца, точный срок подскажет менеджер' };
  if (YEAR.test(c) && !PART.test(n)) return { m: 12, t: mon(12) };
  if (/^ups\.(ups|stab|inv)/.test(c)) return { m: 0, t: 'от 6 месяцев, точный срок подскажет менеджер' };
  return ask;
}
