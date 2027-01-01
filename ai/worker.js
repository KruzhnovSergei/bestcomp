// Cloudflare Worker: посредник между сайтом и нейросетью. Ключ API хранится здесь (секрет), а не на сайте.
// POST /photo {images:[dataURL] или doc:{name,text}, text, messages, build} →  то же самое; список с фото превращается в сборку (photo.mjs)
// POST /chat  {messages:[{role,text}], build:{slot:key}}  →  {reply, build, total, warns}
import { DurableObject } from 'cloudflare:workers';
import { isEn, indexParts, indexLaptops, indexExtras, consult } from './core.mjs';
import { consultPhoto, listAnswer } from './photo.mjs';
import { warning, withNote, stripNote } from './notice.mjs';

let CAT = null, CAT_AT = 0;
async function catalog(env) {
  if (CAT && Date.now() - CAT_AT < 10 * 60 * 1000) return CAT;
  const r = await fetch(env.PARTS_URL || 'https://bestcomp.kg/data/parts.json', { cf: { cacheTtl: 300 } });
  if (!r.ok) { if (CAT) return CAT; throw new Error('parts ' + r.status); }
  const cat = indexParts(await r.json());
  try { const n = await fetch(env.LAPTOPS_URL || 'https://bestcomp.kg/data/laptops.json', { cf: { cacheTtl: 300 } }); cat.nb = n.ok ? indexLaptops(await n.json()) : (CAT && CAT.nb); } catch (e) { cat.nb = CAT && CAT.nb; }
  try { const n = await fetch(env.EXTRAS_URL || 'https://bestcomp.kg/data/extras.json', { cf: { cacheTtl: 300 } }); cat.ex = n.ok ? indexExtras(await n.json()) : (CAT && CAT.ex); } catch (e) { cat.ex = CAT && CAT.ex; }
  try { const n = await fetch('https://bestcomp.kg/data/kits.json', { cf: { cacheTtl: 300 } }); cat.kits = n.ok ? await n.json() : (CAT && CAT.kits) || []; } catch (e) { cat.kits = (CAT && CAT.kits) || []; } // комплекты резервного питания
  CAT = cat; CAT_AT = Date.now(); return CAT;
}

// объявление магазина на сайте (sitecat/notice, пишется в «Склад и касса»): о выходных консультант предупреждает по нему
let NOTE = null, NOTE_AT = 0;
async function notice(env) {
  if (Date.now() - NOTE_AT < 2 * 60 * 1000) return NOTE;
  const P = env.FS_PROJECT, K = env.FS_API_KEY || FS_WEB_KEY; if (!P || !K) return null;
  try {
    const r = await fetch(`https://firestore.googleapis.com/v1/projects/${P}/databases/(default)/documents/sitecat/notice?key=${K}`, { signal: AbortSignal.timeout(2500) });
    if (r.ok) { const f = (await r.json()).fields || {}, v = k => f[k] && f[k].stringValue || ''; NOTE = { text: v('text'), until: v('until'), at: v('at') }; NOTE_AT = Date.now(); }
    else if (r.status === 404) { NOTE = null; NOTE_AT = Date.now(); } // объявление убрали
  } catch (e) { console.log('notice error', String(e && e.message || e)); } // база не ответила — живём со старым
  return NOTE;
}

// Дневные лимиты — один общий счётчик на Cloudflare (Durable Object), сутки по Бишкеку (UTC+6):
//   на браузер клиента CLIENT_LIMIT (30), на IP-адрес IP_LIMIT (150: у мобильных операторов один IP на многих), на весь сайт DAILY_LIMIT (1500)
export class Limits extends DurableObject {
  constructor(ctx, env) { super(ctx, env); this.sql = ctx.storage.sql; this.sql.exec('CREATE TABLE IF NOT EXISTS hits (day TEXT, k TEXT, n INTEGER, PRIMARY KEY (day, k))'); }
  hit(day, keys) { // keys: [[ключ, лимит]] — засчитывается, только если ни один лимит не превышен
    if (this.day !== day) { this.day = day; this.sql.exec('DELETE FROM hits WHERE day < ?', day); }
    for (const [k, lim] of keys) { const r = this.sql.exec('SELECT n FROM hits WHERE day = ? AND k = ?', day, k).toArray()[0]; if (r && r.n >= lim) return k.split(':')[0]; }
    for (const [k] of keys) this.sql.exec('INSERT INTO hits (day, k, n) VALUES (?, ?, 1) ON CONFLICT (day, k) DO UPDATE SET n = n + 1', day, k);
    return '';
  }
  // копия журнала разговоров (30 дней) — для проверки ответов консультанта по закрытому ключу
  logChat(rec) {
    this.sql.exec('CREATE TABLE IF NOT EXISTS chats (at TEXT, cid TEXT, rec TEXT)');
    this.sql.exec('INSERT INTO chats (at, cid, rec) VALUES (?, ?, ?)', rec.at, rec.cid || '', JSON.stringify(rec));
    if (Math.random() < 0.02) this.sql.exec('DELETE FROM chats WHERE at < ?', new Date(Date.now() - 30 * 864e5).toISOString());
  }
  chats(since, limit) {
    this.sql.exec('CREATE TABLE IF NOT EXISTS chats (at TEXT, cid TEXT, rec TEXT)');
    return this.sql.exec('SELECT rec FROM chats WHERE at >= ? ORDER BY at LIMIT ?', since, Math.min(+limit || 2000, 5000)).toArray().map(r => JSON.parse(r.rec));
  }
  stats(day) { // сколько ответов за день и сколько клиентов упёрлось в лимит
    const q = (sql, ...a) => this.sql.exec(sql, ...a).toArray()[0] || {};
    return { day, answers: q("SELECT n FROM hits WHERE day = ? AND k = 'all'", day).n || 0, clients: q("SELECT COUNT(*) c FROM hits WHERE day = ? AND k LIKE 'cid:%'", day).c || 0 };
  }
}
const sha = async t => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].slice(0, 8).map(b => b.toString(16).padStart(2, '0')).join('');
async function overLimit(env, ip, cid, photo) {
  if (!env.LIM) return '';
  try {
    const day = new Date(Date.now() + 6 * 3600e3).toISOString().slice(0, 10);
    const keys = [['all', +env.DAILY_LIMIT || 1500], ['ip:' + await sha(ip), +env.IP_LIMIT || 150]];
    if (/^[a-z0-9]{8,40}$/i.test(cid || '')) keys.push(['cid:' + cid, +env.CLIENT_LIMIT || 30]);
    if (photo) { keys.push(['phall', +env.PHOTO_DAILY || 300], ['phip:' + await sha(ip), +env.PHOTO_IP || 40]); }
    return await env.LIM.get(env.LIM.idFromName('global')).hit(day, keys);
  } catch (e) { console.log('limits error', String(e && e.message || e)); return ''; } // счётчик недоступен — не мешаем клиентам
}
const LIMIT_MSG = {
  phall: 'Подбор по фото на сегодня исчерпан — напишите список текстом или пришлите фото в WhatsApp: +996 707 198 806.',
  phip: 'Сегодня с вашей сети прислано очень много фото. Напишите список текстом или пришлите фото в WhatsApp: +996 707 198 806.',
  all: 'Консультант сегодня перегружен — напишите нам в WhatsApp или Telegram: +996 707 198 806, подберём вручную.',
  ip: 'Сегодня с вашей сети задано очень много вопросов консультанту. Напишите нам в WhatsApp или Telegram: +996 707 198 806 — подберём вручную.',
  cid: 'Вы сегодня уже задали много вопросов консультанту — продолжим завтра. А сейчас можно написать нам в WhatsApp или Telegram: +996 707 198 806, подберём вручную.',
};

// Журнал разговоров — в базу «Склад и касса» (Firestore, коллекция aichats; правила разрешают только создание новых записей)
// веб-ключ Firebase из config.js «Склад и касса» — публичный, доступ ограничивают правила базы
const FS_WEB_KEY = ['AIzaSyB7XYHs7EPJ', 'ClVnxkCH20JTLUnbDUPxLIU'].join('');
const fv = x => typeof x === 'number' ? { doubleValue: x } : typeof x === 'string' ? { stringValue: x } : typeof x === 'boolean' ? { booleanValue: x }
  : Array.isArray(x) ? { arrayValue: { values: x.map(fv) } } : x && typeof x === 'object' ? { mapValue: { fields: Object.fromEntries(Object.entries(x).map(([k, y]) => [k, fv(y)])) } } : { nullValue: null };
// кто спрашивал: устройство, система, браузер (в т.ч. встроенный Instagram/Telegram), город и оператор, IP
function whoOf(req, body) {
  const ua = req.headers.get('user-agent') || ''; let cf = req.cf || {}; try { if (req.headers.get('x-cf')) cf = JSON.parse(decodeURIComponent(req.headers.get('x-cf'))); } catch (e) {}
  const kind = /iPad|Tablet|SM-T\d|Tab\b/i.test(ua) ? 'Планшет' : /Mobi|iPhone|Android/i.test(ua) ? 'Телефон' : 'Компьютер';
  let m, os = '';
  if ((m = ua.match(/Android (\d+)/))) os = 'Android ' + m[1]; else if ((m = ua.match(/(?:iPhone|CPU) OS (\d+)/))) os = 'iOS ' + m[1];
  else if (/Windows NT 10/.test(ua)) os = 'Windows 10/11'; else if ((m = ua.match(/Windows NT ([\d.]+)/))) os = 'Windows ' + ({ '6.1': '7', '6.2': '8', '6.3': '8.1' }[m[1]] || m[1]);
  else if (/Mac OS X/.test(ua)) os = 'macOS'; else if (/Linux/.test(ua)) os = 'Linux';
  const br = /Instagram/.test(ua) ? 'Instagram' : /FBAN|FBAV/.test(ua) ? 'Facebook' : /Telegram/i.test(ua) ? 'Telegram' : /YaBrowser|YaSearch/.test(ua) ? 'Яндекс' : /Edg\//.test(ua) ? 'Edge'
    : /OPR\/|Opera/.test(ua) ? 'Opera' : /SamsungBrowser/.test(ua) ? 'Samsung' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : '';
  const model = (ua.match(/Android [\d.]+; ([^;)]+?)(?: Build|\))/) || [])[1] || '';
  const dev = [kind, os, br && (/^(Instagram|Facebook|Telegram)$/.test(br) ? 'из ' + br : br), model && !/^K$/.test(model) ? model : ''].filter(Boolean).join(' · ').slice(0, 120);
  const geo = [cf.city, cf.country && cf.country !== 'KG' ? cf.country : '', cf.asOrganization].filter(Boolean).join(' · ').slice(0, 120);
  const ref = String(body.ref || '').replace(/^https?:\/\//, '').slice(0, 200);
  return { dev, geo, ip: String(req.headers.get('cf-connecting-ip') || '').slice(0, 60), ref };
}
// уведомление о заявке менеджерам в Telegram (бот; токен — секрет TG_BOT_TOKEN, кому слать — TG_CHATS в wrangler.toml)
const tgEsc = t => String(t || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
async function tgOrder(env, b, who) {
  const NF = new Intl.NumberFormat('ru-RU'), items = (Array.isArray(b.items) ? b.items : []).slice(0, 20);
  const digits = String(b.phone).replace(/\D/g, '');
  const L = [`🛒 <b>Заявка ${tgEsc(b.no)}</b> с сайта bestcomp.kg`, '', `📞 <b>${tgEsc(String(b.phone).slice(0, 30))}</b>${b.name ? ' — ' + tgEsc(String(b.name).slice(0, 80)) : ''}`,
    `<a href="https://wa.me/${digits.length === 9 ? '996' + digits : digits}">Написать в WhatsApp</a>`];
  if (b.comment) L.push('', '💬 ' + tgEsc(String(b.comment).slice(0, 600)));
  if (items.length) { L.push(''); for (const x of items) L.push(`• ${tgEsc(String(x.n || '').slice(0, 300))}${+x.q > 1 ? ' ×' + (+x.q) : ''}${+x.p ? ' — ' + NF.format(+x.p) + ' сом' : ''}`); }
  if (+b.total) L.push('', `<b>Итого: ${NF.format(Math.round(+b.total))} сом</b>`);
  L.push('', `<i>${tgEsc([who.dev, who.geo, b.page && 'стр. ' + String(b.page).slice(0, 60)].filter(Boolean).join(' · '))}</i>`);
  await tgSend(env, L.join('\n'));
}
// клиент нажал на сайте кнопку отзыва: сам отзыв может появиться через несколько минут, а может и не появиться
const REVIEW = { gis: ['2ГИС', 'https://2gis.kg/bishkek/firm/70000001057693553/tab/reviews'], google: ['Google', 'https://business.google.com/reviews'] };
async function tgReview(env, w, who, qr) {
  await tgSend(env, [`⭐ <b>Клиент открыл отзывы в ${REVIEW[w][0]}</b> ${qr ? 'по QR-коду с таблички' : 'по кнопке на сайте'}`, '', 'Отзыв может появиться через 5–10 минут. Проверьте и ответьте:', `<a href="${REVIEW[w][1]}">Открыть отзывы ${REVIEW[w][0]}</a>`, '', `<i>${tgEsc([who.dev, who.geo].filter(Boolean).join(' · '))}</i>`].join('\n'));
}
async function tgSend(env, msg) {
  const text = msg.slice(0, 4000);
  for (const chat of String(env.TG_CHATS).split(',').map(x => x.trim()).filter(Boolean)) {
    try {
      const r = await fetch(`https://api.telegram.org/bot${env.TG_BOT_TOKEN}/sendMessage`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat_id: chat, text, parse_mode: 'HTML', disable_web_page_preview: true }) });
      if (!r.ok) console.log('tg', chat, r.status, (await r.text()).slice(0, 200));
    } catch (e) { console.log('tg error', String(e && e.message || e)); }
  }
}
// нажатия кнопок заказа: пишутся в тот же журнал (aichats) как отметка без вопроса и ответа, turn = -1
const CLICKS = { wa: 'нажал WhatsApp', tg: 'нажал Telegram', form: 'открыл заявку', order: 'отправил заявку', cfg: 'открыл конфигуратор' };
async function saveOrder(env, b, ip) {
  const P = env.FS_PROJECT, K = env.FS_API_KEY || FS_WEB_KEY, T = (x, n) => String(x == null ? '' : x).slice(0, n), N = x => Math.max(0, Math.round(+x || 0));
  const id = String(b.id || ''), items = (Array.isArray(b.items) ? b.items : []).slice(0, 100).filter(x => x && x.n).map(x => ({ n: T(x.n, 300), p: N(x.p), q: Math.max(1, N(x.q)), st: x.st ? 1 : 0 }));
  if (!P || !K || !/^[A-Za-z0-9]{20}$/.test(id) || !items.length || T(b.phone, 30).replace(/\D/g, '').length < 9 || T(b.name, 80).trim().length < 2) return 400; // без имени и телефона заказ в базу не пишем
  try {
    const day = new Date(Date.now() + 6 * 3600e3).toISOString().slice(0, 10);
    if (env.LIM && await env.LIM.get(env.LIM.idFromName('global')).hit(day, [['waall', 500], ['wa:' + await sha(ip), 30]])) return 429;
    const rec = { name: T(b.name, 80), phone: T(b.phone, 30), comment: T(b.comment, 500), items, total: N(b.total), st: 'new' };
    const r = await fetch(`https://firestore.googleapis.com/v1/projects/${P}/databases/(default)/documents:commit?key=${K}`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ writes: [{ update: { name: `projects/${P}/databases/(default)/documents/siteorders/${id}`, fields: Object.fromEntries(Object.entries(rec).map(([k, x]) => [k, fv(x)])) }, updateTransforms: [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }], currentDocument: { exists: false } }] }) });
    console.log('order', id, r.status, 'браузер:', T(b.why, 40), r.ok ? '' : (await r.text()).slice(0, 200));
    return r.ok || r.status === 409 ? 200 : 502;
  } catch (e) { console.log('order error', String(e && e.message || e)); return 502; }
}
async function saveClick(env, cid, what, page) {
  const P = env.FS_PROJECT, K = env.FS_API_KEY || FS_WEB_KEY; if (!P || !K) return;
  const rec = { cid, page, turn: -1, q: '', a: '', total: 0, parts: [], cards: [], flags: [what], steps: 'клик', model: '', cfg: '' };
  if (env.LIM) { try { await env.LIM.get(env.LIM.idFromName('global')).logChat({ ...rec, at: new Date().toISOString() }); } catch (e) {} }
  try {
    const id = crypto.randomUUID().replace(/-/g, '').slice(0, 20), name = `projects/${P}/databases/(default)/documents/aichats/${id}`;
    const r = await fetch(`https://firestore.googleapis.com/v1/projects/${P}/databases/(default)/documents:commit?key=${K}`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ writes: [{ update: { name, fields: Object.fromEntries(Object.entries(rec).map(([k, x]) => [k, fv(x)])) }, updateTransforms: [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }], currentDocument: { exists: false } }] }) });
    if (!r.ok) console.log('click', r.status, (await r.text()).slice(0, 300));
  } catch (e) { console.log('click error', String(e && e.message || e)); }
}
async function saveChat(env, cat, body, messages, out, err, who) {
  if (/^deploycheck/.test(String(body.cid || ''))) return; // проверка после выкладки — не клиент
  const P = env.FS_PROJECT, K = env.FS_API_KEY || FS_WEB_KEY; if (!P || !K) return;
  try {
    const C = globalThis.CFG, SN = Object.fromEntries((C && C.SLOTS || []).map(x => [x.id, x.name]));
    const b = out && out.build || null, log = out && out.log || [];
    const parts = b ? Object.keys(SN).filter(id => b[id]).map(id => { const x = cat.byK.get(b[id]); const q = +b[id + '_qty'] || 1; return { s: SN[id], n: String(x ? x.n : b[id]).slice(0, 160), p: x ? x.p : 0, q }; }).slice(0, 14) : [];
    const cards = [].concat(out && out.laptops || [], out && out.items || []).slice(0, 3).map(x => ({ n: String(x.n).slice(0, 160), p: +x.p || 0, u: String(x.u || '').slice(0, 120) }));
    const reply = String(out ? out.reply : err || '');
    const flags = out && out.seenText != null || body.photo ? [body.doc ? 'файл' : 'фото'] : [];
    if (b) flags.push('сборка'); if (out && out.laptops) flags.push('ноутбуки'); if (out && out.items) flags.push('товары');
    if (log.some(x => /резерв/.test(x))) flags.push('резерв');
    if (log.some(x => /^проверка/.test(x))) flags.push('исправлено');
    if (err || /^Не получилось быстро подобрать|^Консультант сейчас недоступен/.test(reply)) flags.push('ошибка');
    if (/нет в каталоге|в каталоге (сейчас )?нет|нет в наличии|не нашл/i.test(reply)) flags.push('нет в каталоге');
    if (/^claudetest/.test(String(body.cid || ''))) flags.unshift('тест');
    const rec = {
      cid: String(body.cid || '').replace(/[^a-z0-9]/gi, '').slice(0, 40), page: String(body.page || '').slice(0, 120),
      turn: messages.filter(m => m.role !== 'assistant').length, q: String(messages[messages.length - 1].text).slice(0, 2000), a: reply.slice(0, 3000),
      total: out && +out.total || 0, parts, cards, flags: flags.slice(0, 8), steps: log.join(' → ').slice(0, 800),
      model: String((log.some(x => /резерв: Muse/.test(x)) && !log.some(x => /резерв: (?!Muse)/.test(x)) ? env.ALT_MODEL : log.some(x => /резерв/.test(x)) ? env.FALLBACK_MODEL : env.AI_MODEL) || '').slice(0, 40),
      cfg: b ? ('https://bestcomp.kg/configurator.html#' + Object.keys(SN).filter(id => b[id]).map(id => id + '.' + b[id] + (b[id + '_qty'] > 1 ? '.' + b[id + '_qty'] : '')).join('~')).slice(0, 600) : '',
    };
    if (who) Object.assign(rec, who);
    if (env.LIM) { try { await env.LIM.get(env.LIM.idFromName('global')).logChat({ ...rec, at: new Date().toISOString() }); } catch (e) { console.log('chat copy error', String(e && e.message || e)); } }
    const id = crypto.randomUUID().replace(/-/g, '').slice(0, 20);
    const name = `projects/${P}/databases/(default)/documents/aichats/${id}`;
    const send = recx => fetch(`https://firestore.googleapis.com/v1/projects/${P}/databases/(default)/documents:commit?key=${K}`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ writes: [{ update: { name, fields: Object.fromEntries(Object.entries(recx).map(([k, x]) => [k, fv(x)])) }, updateTransforms: [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }], currentDocument: { exists: false } }] }) });
    let r = await send(rec);
    if (r.status === 403 && who) { const { dev, geo, ip, ref, ...old } = rec; r = await send(old); } // правила базы ещё без новых полей
    if (!r.ok) console.log('aichats', r.status, (await r.text()).slice(0, 300));
  } catch (e) { console.log('aichats error', String(e && e.message || e)); }
}

const ORIGINS = ['https://bestcomp.kg', 'https://www.bestcomp.kg', 'https://kruzhnovsergei.github.io'];
const cors = (req, env) => {
  const o = req.headers.get('origin') || '';
  const ok = ORIGINS.includes(o) || (env.DEV_ORIGIN && o === env.DEV_ORIGIN);
  return { 'access-control-allow-origin': ok ? o : ORIGINS[0], 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type', vary: 'origin' };
};
const json = (obj, status, h) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...h } });

// Расчёт подбора идёт в Durable Object: у обычного запроса на бесплатном тарифе 10 мс процессора, а подбору нужно 100–900 мс,
// и Cloudflare изредка обрывал ответ ошибкой 503 (01.01.2027: 8 из 116). У Durable Object предел 30 секунд.
export class Brain extends DurableObject {
  fetch(req) { return worker.fetch(req, { ...this.env, IN_BRAIN: true }, this.ctx); }
}
const worker = {
  async fetch(req, env, ctx) {
    const h = cors(req, env), url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { headers: h });
    // QR-код на табличке: сразу перекидываем на страницу отзыва и предупреждаем в Telegram
    if (url.hostname === 'go.bestcomp.kg' || /^\/go\//.test(url.pathname)) {
      const w = { '2gis': 'gis', google: 'google' }[url.pathname.replace(/^\/go(?=\/)/, '').replace(/^\/|\/$/g, '').toLowerCase()];
      const to = w === 'gis' ? REVIEW.gis[1] : w === 'google' ? 'https://g.page/r/CQ_FXGIPVKQ4EBM/review' : 'https://bestcomp.kg/';
      const ua = req.headers.get('user-agent') || '', quiet = req.method !== 'GET' || url.searchParams.has('test') || !ua || /bot|crawl|spider|preview|facebookexternalhit|WhatsApp|headless|curl|wget|python/i.test(ua) || /prefetch|preview/i.test((req.headers.get('sec-purpose') || '') + (req.headers.get('purpose') || ''));
      if (w && !quiet && env.TG_BOT_TOKEN && env.TG_CHATS) ctx.waitUntil((async () => {
        const day = new Date(Date.now() + 6 * 3600e3).toISOString().slice(0, 10), who = whoOf(req, {});
        // в магазине у всех один Wi-Fi: повторы считаем по телефону (IP + устройство), а не только по IP
        let over = ''; try { if (env.LIM) over = await env.LIM.get(env.LIM.idFromName('global')).hit(day, [['revqr', 60], ['rq:' + w + await sha(who.ip + ua), 2]]); } catch (e) {}
        if (!over) await tgReview(env, w, who, true);
      })());
      return new Response(null, { status: 302, headers: { location: to, 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
    }
    if (url.pathname === '/health') return json({ ok: true, provider: env.AI_PROVIDER || 'gemini', model: env.AI_MODEL || '', claude: !!env.ANTHROPIC_API_KEY }, 200, h);
    if (url.pathname === '/chats') { // журнал разговоров — только с ключом LOG_KEY (его знает только задача проверки на GitHub)
      const k = req.headers.get('x-log-key') || '';
      if (!env.LOG_KEY || !env.LIM || k.length !== env.LOG_KEY.length || k !== env.LOG_KEY) return json({ error: 'forbidden' }, 403, h);
      const hrs = Math.min(+url.searchParams.get('hours') || 24, 24 * 30);
      return json(await env.LIM.get(env.LIM.idFromName('global')).chats(new Date(Date.now() - hrs * 3600e3).toISOString(), url.searchParams.get('limit')), 200, h);
    }
    if (url.pathname === '/stats' && env.LIM) { try { return json(await env.LIM.get(env.LIM.idFromName('global')).stats(new Date(Date.now() + 6 * 3600e3).toISOString().slice(0, 10)), 200, h); } catch (e) { return json({ error: String(e.message || e) }, 500, h); } }
    if (req.method === 'POST' && url.pathname === '/notify') { // заявка с сайта записана в базу — сообщить менеджеру в Telegram
      let b = {}; try { b = JSON.parse(await req.text()); } catch (e) {}
      const ok = /^С-[A-Z0-9]{5}$/.test(String(b.no || '')) && String(b.phone || '').replace(/\D/g, '').length >= 7;
      if (ok && env.TG_BOT_TOKEN && env.TG_CHATS) {
        const day = new Date(Date.now() + 6 * 3600e3).toISOString().slice(0, 10), ip = req.headers.get('cf-connecting-ip') || '';
        let over = ''; try { if (env.LIM) over = await env.LIM.get(env.LIM.idFromName('global')).hit(day, [['ordall', 200], ['ord:' + await sha(ip), 10]]); } catch (e) {}
        if (!over) ctx.waitUntil(tgOrder(env, b, whoOf(req, b)));
      }
      return json({ ok: true }, 200, h);
    }
    if (req.method === 'POST' && url.pathname === '/review') {
      let b = {}; try { b = JSON.parse(await req.text()); } catch (e) {}
      if (!Object.hasOwn(REVIEW, String(b.w || ''))) return json({ ok: false }, 400, h);
      if (env.TG_BOT_TOKEN && env.TG_CHATS) {
        const day = new Date(Date.now() + 6 * 3600e3).toISOString().slice(0, 10), ip = req.headers.get('cf-connecting-ip') || '';
        let over = ''; try { if (env.LIM) over = await env.LIM.get(env.LIM.idFromName('global')).hit(day, [['revall', 60], ['rev:' + await sha(ip), 6]]); } catch (e) {}
        if (!over) ctx.waitUntil(tgReview(env, String(b.w), whoOf(req, b)));
      }
      return json({ ok: true }, 200, h);
    }
    if (req.method === 'POST' && url.pathname === '/order') { // запасной путь для заказа с кнопки WhatsApp/Telegram: браузер клиента не смог записать его в базу сам
      let b = {}; try { b = JSON.parse(await req.text()); } catch (e) {}
      const r = await saveOrder(env, b, req.headers.get('cf-connecting-ip') || '');
      return json({ ok: r === 200 }, r, h);
    }
    if (req.method === 'POST' && url.pathname === '/click') { // клиент консультанта нажал кнопку заказа — отметка в журнале разговоров
      let b = {}; try { b = JSON.parse(await req.text()); } catch (e) {}
      const what = CLICKS[b.what], cid = String(b.cid || '').replace(/[^a-z0-9]/gi, '').slice(0, 40);
      if (what && cid.length >= 6) ctx.waitUntil(saveClick(env, cid, what, String(b.page || '').slice(0, 120)));
      return json({ ok: true }, 200, h);
    }
    const photo = url.pathname === '/photo';
    if (req.method !== 'POST' || (url.pathname !== '/chat' && !photo)) return json({ error: 'not found' }, 404, h);
    const ip = req.headers.get('cf-connecting-ip') || 'x';
    if (env.RL && !env.IN_BRAIN) { const { success } = await env.RL.limit({ key: ip }); if (!success) return json({ error: 'Слишком много запросов — подождите минуту.' }, 429, h); }
    if (+(req.headers.get('content-length') || 0) > 3e6) return json({ error: 'Фото слишком большое — пришлите поменьше.' }, 413, h);
    if (env.BRAIN && !env.IN_BRAIN) {
      const buf = await req.arrayBuffer(), c = req.cf || {}, hd = new Headers(req.headers); hd.set('x-cf', encodeURIComponent(JSON.stringify({ city: c.city, country: c.country, asOrganization: c.asOrganization })));
      try { // locationHint: Европа — оттуда доступны все нейросети
        const r = await env.BRAIN.get(env.BRAIN.idFromName('main'), { locationHint: 'weur' }).fetch(new Request(req.url, { method: 'POST', headers: hd, body: buf })); return new Response(r.body, r);
      } catch (e) { console.log('brain error', String(e && e.message || e)); req = new Request(req.url, { method: 'POST', headers: hd, body: buf }); } // не ответил — считаем здесь, как раньше
    }
    let body; try { body = await req.json(); } catch (e) { return json({ error: 'bad json' }, 400, h); }
    let src = null;
    if (photo) { // подпись к фото становится последним сообщением клиента, само фото нигде не сохраняется
      const imgs = (Array.isArray(body.images) ? body.images : body.image ? [body.image] : []).slice(0, 3).map(String), file = body.doc && typeof body.doc === 'object' ? { name: String(body.doc.name || '').replace(/[\u0000-\u001f<>]/g, '').slice(0, 80), text: String(body.doc.text || '').replace(/[\u0000-\u0008\u000b-\u001f]/g, ' ').trim() } : null; const cap = String(body.text || '').trim().slice(0, 600); delete body.image; delete body.images; body.photo = 1; body.doc = file;
      if (file && file.text.length > 15000) return json({ error: 'Файл слишком большой — пришлите только нужный список.' }, 413, h);
      if (!file && imgs.join('').length > 2.8e6) return json({ error: 'Фото слишком большое — пришлите поменьше.' }, 413, h);
      if (file ? file.text.length < 4 : !imgs.length || !imgs.every(x => /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]{100,}={0,2}$/.test(x))) return json({ error: file ? 'В файле не нашлось текста — пришлите фото списка.' : 'Не получилось открыть фото — пришлите JPG или PNG.' }, 400, h);
      src = file ? { text: file.text } : { images: imgs };
      body.caption = cap; body.messages = (Array.isArray(body.messages) ? body.messages : []).concat({ role: 'user', text: cap || (file ? 'Подберите по файлу' : 'Подберите по фото') });
    }
    const rawMsgs = Array.isArray(body.messages) ? body.messages.filter(m => m && typeof m.text === 'string' && m.text.trim()) : [];
    const allMsgs = rawMsgs.map(m => m.role === 'assistant' ? { ...m, text: stripNote(m.text) || m.text } : m), messages = allMsgs.slice(-14); // предупреждение о выходных в разборе разговора не участвует
    // длинный разговор: слова клиента из начала (бюджет, «комплект», «монитор», «своя видеокарта») нужны программе, модель их не получает
    // (было 25.12: на 13-м вопросе из комплекта пропал монитор)
    { let sum = messages.reduce((s, m) => s + m.text.length, 0);
      const early = allMsgs.slice(0, -14).filter(m => m.role !== 'assistant').slice(-20).map(m => ({ role: 'user', text: m.text.slice(0, 200) }));
      for (const m of early.reverse()) { if (sum + m.text.length > 7900) break; sum += m.text.length; messages.unshift(m); } }
    if (!messages.length || messages[messages.length - 1].role !== 'user') return json({ error: 'empty' }, 400, h);
    if (messages.reduce((s, m) => s + m.text.length, 0) > 8000) return json({ error: 'Слишком длинный разговор — начните заново.' }, 400, h);
    const over = await overLimit(env, ip, String(body.cid || ''), photo);
    if (over) { console.log('limit', over); return json({ error: LIMIT_MSG[over] || LIMIT_MSG.all, limit: over }, 429, h); }
    try {
      const [cat, nt] = await Promise.all([catalog(env), notice(env)]);
      let warn = null; try { warn = warning(nt); } catch (e) { console.log('notice parse', String(e && e.message || e)); }
      cat.note = warn ? warn.prompt : '';
      const cur = body.build && typeof body.build === 'object' ? body.build : null;
      const penv = /^claudetest/.test(String(body.cid || '')) ? { ...env, AI_FALLBACK: 'off' } : { ...env }; if (/^claudetest/.test(String(body.cid || ''))) penv.USE = {};
      { const m = String(body.cid || '').match(/^claudetest-(haiku|muse|nokey)/); // проверка: другая модель или «ключ не работает»
        if (m) Object.assign(penv, m[1] === 'haiku' ? { AI_MODEL: 'claude-haiku-5-5', AI_THINKING: 'medium' } : m[1] === 'muse' ? { AI_PROVIDER: 'openai', AI_MODEL: env.ALT_MODEL, AI_THINKING: env.ALT_THINKING } : { ANTHROPIC_API_KEY: 'x' }); }
      if (body.lang === 'ky') penv.KY = true; // на сайте выбран кыргызский язык
      // наши проверки не тратят запасную платную модель
      const out = photo ? await consultPhoto(penv, cat, src, body.caption, messages.slice(0, -1), cur) : (listAnswer(cat, messages, cur) || await consult(penv, cat, messages, cur)); // список деталей текстом — разбирает программа
      out.reply = withNote(out.reply, warn, rawMsgs, body.lang === 'ky', isEn(out.reply || ''));
      if (photo) messages[messages.length - 1].text = `${body.doc ? '📄 ' + (body.doc.name || 'Файл') + (body.caption ? '\n' + body.caption : '') + '\nВ файле:' : '📷 ' + (body.caption || 'Фото без подписи') + '\nНа фото:'}\n${out.seenText || 'не прочитано'}`.slice(0, 1900); // в журнал — то, что прочитано с фото
      console.log(JSON.stringify({ q: messages[messages.length - 1].text.slice(0, 200), log: out.log, tokens: out.tokens }));
      if (ctx && ctx.waitUntil) ctx.waitUntil(saveChat(env, cat, body, messages, out, null, whoOf(req, body)));
      return json({ reply: out.reply, build: out.build, total: out.total || 0, warns: out.warns || [], laptops: out.laptops || null, items: out.items || null, ...(penv.USE ? { use: penv.USE, brain: !!env.IN_BRAIN, model: penv.AI_MODEL, log: out.log } : {}) }, 200, h);
    } catch (e) {
      console.log('error', String(e && e.message || e));
      if (ctx && ctx.waitUntil && CAT) ctx.waitUntil(saveChat(env, CAT, body, messages, null, 'Консультант сейчас недоступен: ' + String(e && e.message || e).slice(0, 200), whoOf(req, body)));
      return json({ error: 'Консультант сейчас недоступен — попробуйте через минуту или напишите нам в WhatsApp.', ...(/^claudetest/.test(String(body.cid || '')) ? { why: String(e && e.message || e).slice(0, 300) } : {}) }, 502, h);
    }
  },
};
export default worker;
