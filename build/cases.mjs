// Bestcomp — характеристики корпусов (data/cases.json): узнаём модель по названию из прайса.
// specOf(name) — запись; dimsOf(spec) — числа для конфигуратора и консультанта; rowsOf(spec) — строки таблицы «Характеристики».
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './lib.mjs';
const DB = (() => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'cases.json'), 'utf8')).items || []; } catch (e) { return []; } })();
const LIST = DB.flatMap(e => e.m.map(m => ({ e, w: m.split(' ') }))).sort((a, b) => b.w.length - a.w.length);
const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9а-яё]+/g, ' ').trim();
export function specOf(name) { const t = new Set(norm(name).split(' ')); const h = LIST.find(x => x.w.every(w => t.has(w))); return h ? h.e : null; }
const POS = [['front', 'спереди'], ['top', 'сверху'], ['side', 'сбоку'], ['bottom', 'снизу'], ['rear', 'сзади']];
// сколько вентиляторов 120 мм помещается всего (место, куда 120 мм не встаёт, считаем по его размеру)
const places = e => e.fmax || (e.f ? Object.values(e.f).reduce((s, v) => s + (v[120] || Math.max(...Object.entries(v).map(([z, n]) => +z >= 120 ? n : 0))), 0) : null);
const inn = e => !e.inn ? null : e.inn === 'нет' ? 0 : +(e.inn.match(/^(\d+)\s*шт/) || [])[1] || (/420/.test(e.inn) ? 3 : null);
export function dimsOf(e) { const o = {};
  if (e.vga) o.vga = e.vga; if (e.cool) o.cool = e.cool; const p = places(e); if (p != null) o.fmax = p;
  if (e.rad) o.aio = Math.max(0, ...Object.values(e.rad)); if (e.ff && e.ff.length) o.ffs = e.ff.map(x => x.replace('Micro-', 'm').replace('Mini-', '')); const n = inn(e); if (n != null) o.fans = n; return o; }
export function rowsOf(e) { const R = [], add = (n, v) => { if (v) R.push([n, v]); };
  add('Материнские платы', (e.ff || []).join(', '));
  add('Видеокарта, длина', e.vga ? `до ${e.vga} мм` + (e.vn ? ` (${e.vn})` : '') : '');
  add('Видеокарта, ширина', e.gw ? `до ${e.gw} мм` : '');
  add('Кулер процессора', e.cool ? `до ${e.cool} мм в высоту` : '');
  if (e.rad) { const L = POS.filter(([k]) => e.rad[k]).map(([k, r]) => `${r} до ${e.rad[k]} мм`); if (e.rad.any) L.push(`радиатор до ${e.rad.any} мм`); add('Водяное охлаждение', L.length ? (e.rad.any ? '' : 'радиатор ') + L.join(', ') : 'не поддерживается'); }
  const sz = v => Object.entries(v).map(([z, n]) => `${n} × ${z}`).join(' или ') + ' мм', p = places(e);
  add('Места под вентиляторы', e.f ? POS.filter(([k]) => e.f[k]).map(([k, r]) => `${r} ${sz(e.f[k])}`).join('; ') : e.fmax ? `до ${e.fmax} × 120 мм` : '');
  if (e.f && p > 1) add('Всего вентиляторов', `до ${p} шт.`);
  add('Вентиляторы в комплекте', e.inn);
  add('Слотов расширения', e.sl ? String(e.sl) : '');
  add('Блок питания', e.psu ? `ATX, длина до ${e.psu} мм` : '');
  add('Размеры корпуса', e.size ? e.size.map(x => String(x).replace('.', ',')).join(' × ') + ' мм' + (e.ax === 0 || e.src === 'поставщик' ? '' : ' (длина × ширина × высота)') : '');
  return R; }
export const noteOf = e => ({ производитель: 'Размеры — по данным производителя.', поставщик: 'Размеры — по данным поставщика.', магазин: 'Размеры — по описанию магазина.' }[e.src] || 'Размеры — по открытым источникам.') + ' Перед сборкой проверим, что все детали подойдут.';

// подпись под фото: что входит в комплект, а что на картинке только для примера.
// shot — отметка из img/index.json: 0 — на фото один корпус, 1 — внутри собранный ПК, 2 — видны лишние вентиляторы, undefined — фото ещё не смотрели
export function kitOf(e, name, shot, psuW) {
  const n = String(name || ''), no = e.inn === 'нет', psu = psuW ? ` и блок питания ${psuW} Вт` : '';
  const m = e.inn && !no && e.inn.match(/^(\d+(?:\s*или\s*\d+)?\s*шт\.)(.*)$/);
  const box = (no ? `только корпус${psu}, без вентиляторов` : m ? `корпус${psu}; вентиляторы — ${m[1]}${m[2]}` : e.inn ? `корпус${psu}; ${e.inn}` : `корпус${psu}`).replace(/\.$/, '') + '.';
  const ask = e.inn ? '' : /with fans/i.test(n) ? ' Вентиляторы есть, их число уточним при заказе.' : ' Есть ли в нём вентиляторы, уточним при заказе.';
  const nopsu = !psuW && /без\s*б\s*\/?\s*п|w\/o\s*psu/i.test(n) ? ' Блок питания покупается отдельно.' : '';
  const fans = m ? 'вентиляторы сверх указанных' : no ? 'вентиляторы' : '';
  const ex = (shot === 1 ? ['видеокарта', 'охлаждение процессора', 'другие детали внутри', fans] : shot === 2 ? [fans] : shot === 0 ? [] : ['детали внутри корпуса, если они видны']).filter(Boolean).join(', ');
  return { box: box + ask + nopsu, ex: ex && ex + '.' };
}
