// Печатает журнал разговоров консультанта по разговорам (браузер клиента + перерыв не больше 3 часов)
import { readFileSync } from 'node:fs';
const raw = JSON.parse(readFileSync(process.argv[2], 'utf8'));
if (!Array.isArray(raw)) { console.log('Ошибка выгрузки:', JSON.stringify(raw)); process.exit(1); }
const NF = new Intl.NumberFormat('ru-RU'), loc = t => new Date(t).toLocaleString('ru-RU', { timeZone: 'Asia/Bishkek' });
const open = new Map(), conv = [];
for (const r of raw) { const k = r.cid || r.at; let c = open.get(k);
  if (r.turn === -1) { if (c) (c.clicks = c.clicks || []).push(r); continue; } // нажатие кнопки заказа
  if (!c || Date.parse(r.at) - Date.parse(c.end) > 3 * 3600e3) { c = { cid: r.cid, start: r.at, end: r.at, page: r.page, turns: [] }; open.set(k, c); conv.push(c); } c.turns.push(r); c.end = r.at; }
const real = conv.filter(c => !(c.turns[0].flags || []).includes('тест'));
console.log(`Разговоров: ${real.length} (тестовых ${conv.length - real.length}), ответов: ${raw.filter(r => r.turn !== -1).length}, нажали заказ: ${real.filter(c => (c.clicks || []).some(x => /WhatsApp|Telegram|отправил/.test((x.flags || [])[0]))).length}`);
conv.forEach((c, i) => {
  console.log(`\n==================== РАЗГОВОР ${i + 1} · ${loc(c.start)} · страница ${c.page || '—'} · ${c.cid ? 'клиент ' + c.cid.slice(0, 8) : ''}`);
  const w = c.turns[0]; if (w.dev || w.geo || w.ref) console.log(`  кто: ${[w.dev, w.geo, w.ref && 'пришёл с ' + w.ref].filter(Boolean).join(' · ')}`);
  for (const t of c.turns) {
    console.log(`\nКЛИЕНТ (${loc(t.at)}): ${t.q}`);
    console.log(`КОНСУЛЬТАНТ [${t.model}] ${(t.flags || []).join(', ')}: ${t.a}`);
    if (t.parts && t.parts.length) { for (const p of t.parts) console.log(`  ${p.s}: ${p.n} — ${NF.format(p.p)}${p.q > 1 ? ' ×' + p.q : ''}`); console.log(`  ИТОГО ${NF.format(t.total)} сом`); }
    if (t.cards && t.cards.length) for (const x of t.cards) console.log(`  карточка: ${x.n} — ${NF.format(x.p)}`);
    if (t.steps) console.log(`  ход: ${t.steps}`);
  }
  for (const x of c.clicks || []) console.log(`КЛИК (${loc(x.at)}): ${(x.flags || [])[0] || ''}`);
});
