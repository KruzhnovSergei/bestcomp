// Праздники и выходные: консультант предупреждает клиента, что магазин закрыт и когда обработают заказ.
// Даты берутся из объявления на сайте («Склад и касса» → Настройки → «Объявление на сайте», sitecat/notice).
// После последнего выходного дня предупреждение отключается само — убирать правило не нужно.
const MON = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const MKY = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
const DAY = 864e5, iso = t => new Date(t).toISOString().slice(0, 10), at0 = s => Date.parse(s + 'T00:00:00Z');
const ru = s => +s.slice(8) + ' ' + MON[+s.slice(5, 7) - 1], ky = s => +s.slice(8) + '-' + MKY[+s.slice(5, 7) - 1];
const M = '(' + MON.join('|') + ')';
const MEN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], enD = s => MEN[+s.slice(5, 7) - 1] + ' ' + +s.slice(8);
// год в объявлении не пишут: берём ближайшую к опорному дню дату
const near = (d, m, base) => { const b = at0(base), y = +base.slice(0, 4); return [y - 1, y, y + 1].map(Y => Date.UTC(Y, m, d)).sort((p, q) => Math.abs(p - b) - Math.abs(q - b))[0]; };
const mi = w => MON.indexOf(w.toLowerCase());

// объявление → { from, to, back } (первый и последний выходной, день открытия) или null
export function closure(n) {
  const t = String(n && n.text || '').replace(/\s+/g, ' '); if (!/не\s+работа|закрыт|выходн/i.test(t)) return null;
  const made = /^\d{4}-\d\d-\d\d/.test(n.at || '') ? iso(Date.parse(n.at) + 6 * 36e5) : iso(Date.now() + 6 * 36e5);
  let from, to, rest = t, m;
  if ((m = t.match(new RegExp(`с\\s+(\\d{1,2})(?:\\s+${M})?\\s+(?:по|до)\\s+(\\d{1,2})\\s+${M}`, 'i')))) {
    to = near(+m[3], mi(m[4]), made); from = Date.UTC(new Date(to).getUTCFullYear(), m[2] ? mi(m[2]) : mi(m[4]), +m[1]); if (from > to) from = Date.UTC(new Date(to).getUTCFullYear() - 1, mi(m[2] || m[4]), +m[1]);
    if (/\sдо\s/i.test(m[0])) to -= DAY; // «до 5 января» — 5-го уже работаем
    rest = t.slice(m.index + m[0].length);
  } else if (/^\s*сегодня/i.test(t)) { from = at0(made); to = /^\d{4}-\d\d-\d\d$/.test(n.until || '') && at0(n.until) >= from ? at0(n.until) : from; }
  else if ((m = t.match(new RegExp(`\\sдо\\s+(\\d{1,2})\\s+${M}`, 'i')))) { from = at0(made); to = near(+m[1], mi(m[2]), made) - DAY; } // «закрыты до 5 января»
  else if ((m = t.match(new RegExp(`(\\d{1,2})\\s+${M}`, 'i')))) { from = to = near(+m[1], mi(m[2]), made); rest = t.slice(m.index + m[0].length); }
  else return null;
  if (to < from || to - from > 31 * DAY) return null;
  let back = to + DAY; if (new Date(back).getUTCDay() === 0) back += DAY; // воскресенье — выходной
  if ((m = rest.match(new RegExp(`(\\d{1,2})\\s+${M}`, 'i')))) { const b = near(+m[1], mi(m[2]), iso(to)); if (b > to && b - to < 10 * DAY) back = b; }
  return { from: iso(from), to: iso(to), back: iso(back) };
}

// что говорить сейчас: { ru, ky, back, prompt } или null, если предупреждать не о чем
export function warning(n, now = Date.now()) {
  if (!n) return null;
  const loc = now + 6 * 36e5, day = iso(loc), hour = new Date(loc).getUTCHours();
  if (n.until && day > n.until) return null;
  const c = closure(n); if (!c || day > c.to) return null;
  const shut = day >= c.from || (iso(loc + DAY) === c.from && hour >= 18), one = c.from === c.to, B = ru(c.back);
  const span = one ? ru(c.from) : `с ${ru(c.from)} по ${ru(c.to)}`, spanKy = one ? ky(c.from) + ' күнү' : `${ky(c.from)} – ${ky(c.to)} күндөрү`;
  return {
    back: B, backKy: ky(c.back),
    en: shut ? `⚠️ The shop is closed now and reopens on ${enD(c.back)}. You can choose everything now, but we will process your order only on ${enD(c.back)}.` : `⚠️ Please note: the shop is closed ${one ? 'on ' + enD(c.from) : `from ${enD(c.from)} to ${enD(c.to)}`}. Orders placed during this time will be processed only on ${enD(c.back)}.`,
    ru: shut ? `⚠️ Магазин сейчас закрыт и откроется ${B}. Подобрать всё можно уже сейчас, но ваш заказ обработаем только ${B}.` : `⚠️ Обратите внимание: ${span} магазин не работает. Заказы, оставленные в это время, обработаем только ${B}.`,
    ky: shut ? `⚠️ Дүкөн азыр жабык, ${ky(c.back)} күнү ачылат. Буюртмаңызды ${ky(c.back)} күнү гана иштеп чыгабыз.` : `⚠️ Көңүл буруңуз: ${spanKy} дүкөн иштебейт. Бул убакта калтырылган буюртмаларды ${ky(c.back)} күнү гана иштеп чыгабыз.`,
    prompt: `\n\nСЕЙЧАС ВАЖНО — выходные магазина. Сегодня ${ru(day)}. ${one ? ru(c.from) : 'С ' + ru(c.from) + ' по ' + ru(c.to) + ' включительно'} магазин не работает, открывается ${B}. Обычный график: Пн–Сб 8:00–18:00, обед 13:00–14:00, воскресенье — выходной. Подбирай и советуй как обычно. ${shut ? `Любой заказ сейчас обработают только ${B}: не обещай, что товар можно забрать, привезти или отправить раньше, и что менеджер ответит сегодня.` : `Сегодня магазин работает по обычному графику; заказ, оставленный в выходные дни, обработают только ${B}.`} Если клиент спрашивает, работаете ли вы, когда забрать, когда привезут или отправят, — отвечай по этим датам. ${B} — это день, когда заказ начнут обрабатывать, а не день выдачи: не обещай, что компьютер или товар будет готов именно ${B}, скажи, что день готовности назовёт менеджер после обработки заказа. Общее предупреждение о выходных программа сама добавит в конец ответа — сам его не пиши.`,
  };
}
const TAIL = /\n*⚠️[^\n]*\s*$/;
export const stripNote = t => String(t).replace(TAIL, '');
// предупреждение — к первому ответу, потом примерно к каждому четвёртому; если дата открытия уже названа — не повторяем
export function withNote(reply, w, msgs, kyr = false, en = false) {
  if (!w || !reply || reply.includes(w.back) || reply.includes(w.backKy)) return reply;
  if (msgs.slice(-7).some(m => m.role === 'assistant' && /⚠️/.test(m.text))) return reply;
  return reply.trimEnd() + '\n\n' + (kyr || /[ңөү]/i.test(reply) ? w.ky : en ? w.en : w.ru);
}
