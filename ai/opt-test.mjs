// ВРЕМЕННО: проверка консультанта на живом каталоге с заглушкой вместо модели (платные модели не вызываются)
import { indexParts, indexLaptops, indexExtras, consult } from './core.mjs';
const real = globalThis.fetch, U = process.env.PARTS_URL || 'https://bestcomp.kg/data/parts.json';
const cat = indexParts(await (await real(U)).json()); try { cat.ex = indexExtras(await (await real(U.replace(/parts\.json$/, 'extras.json'))).json()); } catch (e) { console.log('нет extras', e.message); }
const T = JSON.parse(process.env.OPT_CASES);

const REPL = { молчит: t => `Собрал сборку за ${t} сом. Видеокарта в этой сборке б/у.`, послушная: (t, off) => `Собрал сборку за ${t} сом. Видеокарта в этой сборке б/у. ${off}`, своими_словами: (t, off) => { const m = off.match(/картой (RTX \d+(?: Ti)?|RX \d+(?: XT)?) — ([\d\s\u00a0\u202f]+ сом)/); return `Собрал сборку за ${t} сом. Видеокарта в этой сборке б/у. ${m ? `Если хотите новую ${m[1]}, такая сборка выйдет на ${m[2]}.` : ''}`; } };
for (const [q, profile, budget, extra] of T) for (const [mode, mk] of Object.entries(REPL)) {
  let n = 0;
  globalThis.fetch = async (u, o) => { n++; const b = JSON.parse(o.body), c = b.contents[b.contents.length - 1].parts.map(p => p.functionResponse ? p.functionResponse.response.result : p.text || '').join('\n'); let parts;
    if (n === 1) parts = [{ functionCall: { name: 'auto_build', args: { profile, budget, ...(extra || {}) } } }];
    else { if (n === 2) { globalThis.A = { off: (c.match(/предложи этот вариант: «([^»]+)»/) || [])[1] || '', keys: {} }; const map = [['cpu',/процессор/i],['mb',/материн|плата/i],['ram',/памят/i],['gpu',/видеокарт/i],['ssd',/накоп|ssd/i],['cooler',/охлажд|кулер/i],['psu',/блок/i],['case',/корпус(?!а)/i],['mon',/монитор/i]];
        globalThis.TXT = c; for (const x of cat.items) { if (c.includes(x.k) && new RegExp('(^|[^\\w])' + x.k.replace(/[^\w]/g, '\\$&') + '([^\\w]|$)').test(c.split('Ориентировочно')[0])) { const id = x.s[0]; if (!A.keys[id]) A.keys[id] = x.k; } }
        A.keys.ram_qty = +(c.match(/ram_qty: (\d)/) || [])[1] || 1; const f = c.match(/fan_qty: (\d)/); if (f) A.keys.fan_qty = +f[1]; A.t = (c.match(/за ([\d\s\u00a0\u202f]+) сом:/) || [])[1]; }
      parts = [{ functionCall: { name: 'propose_build', args: { ...A.keys, budget, reply: mk(A.t, A.off) } } }]; }
    return { ok: true, json: async () => ({ candidates: [{ content: { parts } }] }) }; };
  const r = await consult({ GEMINI_API_KEY: 'x' }, cat, [{ role: 'user', text: q }], null);
  console.log(`\n### ${q} | модель: ${mode}\n${r.reply}\n  итог ${r.total}; вызовов ${n}; ход: ${r.log.join(' → ')}`);
}
