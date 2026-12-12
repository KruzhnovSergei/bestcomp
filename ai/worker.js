// Cloudflare Worker: посредник между сайтом и нейросетью. Ключ API хранится здесь (секрет), а не на сайте.
// POST /chat  {messages:[{role,text}], build:{slot:key}}  →  {reply, build, total, warns}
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

// грубая защита от злоупотреблений внутри одного экземпляра (основная — лимит Cloudflare по IP)
const DAY = { d: '', n: 0 };
function dailyOk(env) {
  const d = new Date().toISOString().slice(0, 10);
  if (DAY.d !== d) { DAY.d = d; DAY.n = 0; }
  return ++DAY.n <= (+env.DAILY_LIMIT || 3000);
}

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
    if (req.method !== 'POST' || url.pathname !== '/chat') return json({ error: 'not found' }, 404, h);
    const ip = req.headers.get('cf-connecting-ip') || 'x';
    if (env.RL) { const { success } = await env.RL.limit({ key: ip }); if (!success) return json({ error: 'Слишком много запросов — подождите минуту.' }, 429, h); }
    if (!dailyOk(env)) return json({ error: 'Консультант сегодня перегружен — напишите нам в WhatsApp.' }, 429, h);
    let body; try { body = await req.json(); } catch (e) { return json({ error: 'bad json' }, 400, h); }
    const messages = Array.isArray(body.messages) ? body.messages.filter(m => m && typeof m.text === 'string' && m.text.trim()).slice(-14) : [];
    if (!messages.length || messages[messages.length - 1].role !== 'user') return json({ error: 'empty' }, 400, h);
    if (messages.reduce((s, m) => s + m.text.length, 0) > 8000) return json({ error: 'Слишком длинный разговор — начните заново.' }, 400, h);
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
