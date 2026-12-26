// Гарантия на странице товара. Условия назвал владелец 26.12.2026:
//  • комплектующие, мониторы, ноутбуки, готовые ПК — 12 месяцев, кроме товаров, где указан другой срок;
//  • б/у видеокарты — от 1 месяца, проверяем перед продажей;  • ИБП, инверторы, стабилизаторы — от 6 месяцев;
//  • остальное (мыши, клавиатуры, наушники, колонки, охлаждение и т. п.) — срок зависит от модели, скажет менеджер.
// build/warranty.json — «другие сроки» из прайсов от 22–25.12.2026: месяцы, 0 — срок в прайсе не указан, его скажет менеджер.
import fs from 'node:fs'; import path from 'node:path'; import { ROOT, clean, used } from './lib.mjs';
const EX = JSON.parse(fs.readFileSync(path.join(ROOT, 'build', 'warranty.json'), 'utf8'));
const key = s => clean(s).toLowerCase().replace(/[^a-zа-яё0-9]+/g, ' ').trim();
const YEAR = /^(cpu\.|mb\.|ram\.|gpu\.(nv|amd|arc)|disk\.(nvme|sata|hdd|cctv|ext)|psu\.pc|case\.(atx|matx|itx|eatx)|mon\.\d|nb\.|pc\.)/;
// в «Ноутбуках» и «Мониторах» попадаются запчасти, а в готовых ПК — подушки для кресел
const PART = /panel|матриц|запчаст|корпус ноутбук|подушк|поддержк|крышк|шлейф|петли/i;
// поколения, которых новыми уже не выпускают: поставщики присылают такие карты без пометки б/у (то же правило у консультанта, ai/core.mjs)
export const OLD_GPU = /GTX\s?-?(9|10|16)\d\d(?!\d)|RTX\s?-?20[5-8]0|RTX\s?-?30(60\s?Ti|70|80|90)|RTX\s?-?40\d0|RX\s?-?[56]\d{3}/i;
const mon = m => m + ' ' + (m === 1 ? 'месяц' : m < 5 ? 'месяца' : 'месяцев');
// {m, t}: m — срок в месяцах для разметки (0 — не называем), t — текст для страницы
export function warranty(x) {
  const n = String(x.raw || x.n), c = x.code || '', ask = { m: 0, t: 'срок подскажет менеджер' };
  const gpu = /^gpu\.(nv|amd|arc)/.test(c);
  if (used(n)) return gpu ? { m: 0, t: 'от 1 месяца, проверяем перед продажей' } : ask;
  const inName = n.match(/\((?:гарантия\s*)?(\d{1,2})\s*(мес|год|лет)[а-я]*\.?\s*\)/i);
  if (inName && !/^soft\./.test(c)) { const m = +inName[1] * (/^мес/i.test(inName[2]) ? 1 : 12); if (m > 0 && m <= 36) return { m, t: mon(m) }; }
  const e = EX[key(n)];
  if (e !== undefined) return e ? { m: e, t: mon(e) } : ask;
  if (gpu && OLD_GPU.test(n)) return { m: 0, t: 'от 1 месяца, точный срок подскажет менеджер' };
  if (YEAR.test(c) && !PART.test(n)) return { m: 12, t: mon(12) };
  if (/^ups\.(ups|stab|inv)/.test(c)) return { m: 0, t: 'от 6 месяцев, точный срок подскажет менеджер' };
  return ask;
}
