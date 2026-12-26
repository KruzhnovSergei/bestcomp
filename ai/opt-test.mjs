// ВРЕМЕННО: проверка консультанта на живом каталоге с заглушкой вместо модели (платные модели не вызываются)
import { indexParts, indexLaptops, indexExtras, consult } from './core.mjs';
const real = globalThis.fetch, U = process.env.PARTS_URL || 'https://bestcomp.kg/data/parts.json';
const cat = indexParts(await (await real(U)).json()); try { cat.ex = indexExtras(await (await real(U.replace(/parts\.json$/, 'extras.json'))).json()); } catch (e) { console.log('нет extras', e.message); }
const T = JSON.parse(process.env.OPT_CASES);
for (const [q, profile, budget, extra] of T) for (const say of [0, 1]) {
  if (say && !/^!/.test(q)) continue;
  let n = 0, last = '';
  globalThis.fetch = async (u, o) => { n++; const b = JSON.parse(o.body), c = b.contents[b.contents.length - 1].parts.map(p => p.functionResponse ? p.functionResponse.response.result : p.text || '').join('\n'); last = c; let parts;
    if (n === 1) parts = [{ functionCall: { name: 'auto_build', args: { profile, budget, ...(extra || {}) } } }];
    else { const g = {}; const m = c.match(/^\s*(cpu|mb|ram|gpu|ssd|cooler|psu|case|fan|ctl|mon)\b[^\n]*/gm) || []; globalThis.DBG = c; parts = [{ text: 'Подобрал сборку.' }]; }
    return { ok: true, json: async () => ({ candidates: [{ content: { parts } }] }) }; };
  const r = await consult({ GEMINI_API_KEY: 'x' }, cat, [{ role: 'user', text: q.replace(/^!/, '') }], null);
  const nm = k => r.build && r.build[k] ? cat.byK.get(r.build[k]).n.slice(0, 45) : '-';
  console.log(`\n### ${q} [${profile} ${budget}]\n${r.reply}\n  итог ${r.total}; ${nm('cpu')} | ${nm('gpu')} | ${nm('ram')} x${r.build && r.build.ram_qty} | ${nm('ssd')} | ${nm('psu')}\n  ход: ${r.log.join(' → ')}`);
}
