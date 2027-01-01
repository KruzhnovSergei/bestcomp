// Проверка живого консультанта: вопросы из dialogs.json, ответы печатаются в журнал (вопросы тестовые, без личных данных)
import fs from 'fs';
const U = 'https://bestcomp-ai.bestcomp.workers.dev/chat';
const D = JSON.parse(fs.readFileSync(new URL('./dialogs.json', import.meta.url)));
const P = new Map(); try { const j = await (await fetch('https://bestcomp.kg/data/parts.json')).json(); for (const x of j.items || []) P.set(x.k, x); } catch (e) { console.log('parts', e.message); }
const SL = ['cpu','mb','ram','gpu','ssd','hdd','cooler','psu','case','fan','ctl','mon'];
const out = new Array(D.length);
async function run(i) {
  const msgs = []; let build = null; const res = [];
  for (const q of D[i]) {
    msgs.push({ role: 'user', text: q }); const t0 = Date.now(); let j = {};
    try { const r = await fetch(U, { method: 'POST', headers: { origin: 'https://bestcomp.kg', 'content-type': 'application/json' }, body: JSON.stringify({ messages: msgs, build, cid: 'claudetest-qa' + String(i).padStart(3, '0'), page: '/' }), signal: AbortSignal.timeout(150000) }); j = await r.json().catch(() => ({ error: 'http ' + r.status })); } catch (e) { j = { error: e.message }; }
    const sec = ((Date.now() - t0) / 1000).toFixed(0);
    let s = `\n### D${i + 1} (${sec} с, ${j.model || ''})\nКЛИЕНТ: ${q}\nОТВЕТ: ${j.reply || 'ОШИБКА: ' + (j.error || '') + ' ' + (j.why || '')}`;
    if (j.build) { build = j.build; for (const id of SL) if (j.build[id]) { const x = P.get(j.build[id]); const qn = j.build[id + '_qty'] || 1; s += `\n  ${id}: ${x ? x.n.slice(0, 110) : j.build[id]} — ${x ? x.p : '?'}${qn > 1 ? ' ×' + qn : ''}`; } s += `\n  ИТОГО ${j.total}`; }
    for (const x of [].concat(j.items || [], j.laptops || [])) s += `\n  карточка: ${String(x.n).slice(0, 110)} — ${x.p}`;
    if (j.log) s += `\n  ход: ${j.log.join(' → ').slice(0, 700)}`;
    res.push(s); if (j.reply) msgs.push({ role: 'assistant', text: j.reply });
  }
  out[i] = res.join('\n'); console.log(out[i]);
}
let next = 0; await Promise.all(Array.from({ length: 4 }, async () => { while (next < D.length) await run(next++); }));
