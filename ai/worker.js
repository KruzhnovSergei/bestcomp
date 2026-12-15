// Cloudflare Worker: посредник между сайтом и нейросетью. Ключ API хранится здесь (секрет), а не на сайте.
// POST /chat  {messages:[{role,text}], build:{slot:key}}  →  {reply, build, total, warns}
import { DurableObject } from 'cloudflare:workers';
import { indexParts, indexLaptops, indexExtras, consult } from './core.mjs';

let CAT = null, CAT_AT = 0;
async function catalog(env) {
  if (CAT && Date.now() - CAT_AT < 10 * 60 * 1000) return CAT;
  const r = await fetch(env.PARTS_URL || 'https://bestcomp.kg/data/parts.json', { cf: { cacheTtl: 300 } });
  if (!r.ok) { if (CAT) return CAT; throw new Error('parts ' + r.status); }
  const cat = indexParts(await r.json());
  try { const n = await fetch(env.LAPTOPS_URL || 'https://bestcomp.kg/data/laptops.json', { cf: { cacheTtl: 300 } }); cat.nb = n.ok ? indexLaptops(await n.json()) : (CAT && CAT.nb); } catch (e) { cat.nb = CAT && CAT.nb; }
  try { const n = await fetch(env.EXTRAS_URL || 'https://bestcomp.kg/data/extras.json', { cf: { cacheTtl: 300 } }); cat.ex = n.ok ? indexExtras(await n.json()) : (CAT && CAT.ex); } catch (e) { cat.ex = CAT && CAT.ex; }
  CAT = cat; CAT_AT = Date.now(); return CAT;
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
  stats(day) { // сколько ответов за день и сколько клиентов упёрлось в лимит
    const q = (sql, ...a) => this.sql.exec(sql, ...a).toArray()[0] || {};
    return { day, answers: q("SELECT n FROM hits WHERE day = ? AND k = 'all'", day).n || 0, clients: q("SELECT COUNT(*) c FROM hits WHERE day = ? AND k LIKE 'cid:%'", day).c || 0 };
  }
}
const sha = async t => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].slice(0, 8).map(b => b.toString(16).padStart(2, '0')).join('');
async function overLimit(env, ip, cid) {
  if (!env.LIM) return '';
  try {
    const day = new Date(Date.now() + 6 * 3600e3).toISOString().slice(0, 10);
    const keys = [['all', +env.DAILY_LIMIT || 1500], ['ip:' + await sha(ip), +env.IP_LIMIT || 150]];
    if (/^[a-z0-9]{8,40}$/i.test(cid || '')) keys.push(['cid:' + cid, +env.CLIENT_LIMIT || 30]);
    return await env.LIM.get(env.LIM.idFromName('global')).hit(day, keys);
  } catch (e) { console.log('limits error', String(e && e.message || e)); return ''; } // счётчик недоступен — не мешаем клиентам
}
const LIMIT_MSG = {
  all: 'Консультант сегодня перегружен — напишите нам в WhatsApp или Telegram: +996 707 198 806, подберём вручную.',
  ip: 'Сегодня с вашей сети задано очень много вопросов консультанту. Напишите нам в WhatsApp или Telegram: +996 707 198 806 — подберём вручную.',
  cid: 'Вы сегодня уже задали много вопросов консультанту — продолжим завтра. А сейчас можно написать нам в WhatsApp или Telegram: +996 707 198 806, подберём вручную.',
};

const ORIGINS = ['https://bestcomp.kg', 'https://www.bestcomp.kg', 'https://kruzhnovsergei.github.io'];
const cors = (req, env) => {
  const o = req.headers.get('origin') || '';
  const ok = ORIGINS.includes(o) || (env.DEV_ORIGIN && o === env.DEV_ORIGIN);
  return { 'access-control-allow-origin': ok ? o : ORIGINS[0], 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type', vary: 'origin' };
};
const json = (obj, status, h) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...h } });

export default {
  async fetch(req, env) {
    const h = cors(req, env), url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { headers: h });
    if (url.pathname === '/health') return json({ ok: true, provider: env.AI_PROVIDER || 'gemini', model: env.AI_MODEL || '' }, 200, h);
    if (url.pathname === '/stats' && env.LIM) { try { return json(await env.LIM.get(env.LIM.idFromName('global')).stats(new Date(Date.now() + 6 * 3600e3).toISOString().slice(0, 10)), 200, h); } catch (e) { return json({ error: String(e.message || e) }, 500, h); } }
    if (req.method !== 'POST' || url.pathname !== '/chat') return json({ error: 'not found' }, 404, h);
    const ip = req.headers.get('cf-connecting-ip') || 'x';
    if (env.RL) { const { success } = await env.RL.limit({ key: ip }); if (!success) return json({ error: 'Слишком много запросов — подождите минуту.' }, 429, h); }
    let body; try { body = await req.json(); } catch (e) { return json({ error: 'bad json' }, 400, h); }
    const messages = Array.isArray(body.messages) ? body.messages.filter(m => m && typeof m.text === 'string' && m.text.trim()).slice(-14) : [];
    if (!messages.length || messages[messages.length - 1].role !== 'user') return json({ error: 'empty' }, 400, h);
    if (messages.reduce((s, m) => s + m.text.length, 0) > 8000) return json({ error: 'Слишком длинный разговор — начните заново.' }, 400, h);
    const over = await overLimit(env, ip, String(body.cid || ''));
    if (over) { console.log('limit', over); return json({ error: LIMIT_MSG[over] || LIMIT_MSG.all, limit: over }, 429, h); }
    try {
      const cat = await catalog(env);
      const out = await consult(env, cat, messages, body.build && typeof body.build === 'object' ? body.build : null);
      console.log(JSON.stringify({ q: messages[messages.length - 1].text.slice(0, 200), log: out.log, tokens: out.tokens }));
      return json({ reply: out.reply, build: out.build, total: out.total || 0, warns: out.warns || [], laptops: out.laptops || null, items: out.items || null }, 200, h);
    } catch (e) {
      console.log('error', String(e && e.message || e));
      return json({ error: 'Консультант сейчас недоступен — попробуйте через минуту или напишите нам в WhatsApp.' }, 502, h);
    }
  },
};
