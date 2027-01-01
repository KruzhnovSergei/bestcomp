// Проверка живого консультанта: вопросы из dialogs.json, ответы печатаются в журнал (вопросы тестовые, без личных данных)
import fs from 'fs';
const U = 'https://bestcomp-ai.bestcomp.workers.dev/chat';
const D = JSON.parse(fs.readFileSync(new URL('./dialogs.json', import.meta.url)));
const P = new Map(); try { const j = await (await fetch('https://bestcomp.kg/data/parts.json')).json(); for (const x of j.items || []) P.set(x.k, x); } catch (e) { console.log('parts', e.message); }
const SL = ['cpu','mb','ram','gpu','ssd','hdd','cooler','psu','case','fan','ctl','mon'];
const wait = ms => new Promise(z => setTimeout(z, ms));
// по одному и не чаще ~9 запросов в минуту: у консультанта ограничение 12 в минуту с одного адреса
const PT = +(process.env.PART || 0), NP = +(process.env.NPART || 1);
for (let i = 0; i < D.length; i++) {
  if (i % NP !== PT) continue;
  const msgs = []; let build = null; const res = [];
  for (const q of D[i]) {
    msgs.push({ role: 'user', text: q }); let j = {}, t0 = 0;
    for (let tries = 0; tries < 4; tries++) {
      t0 = Date.now();
      try { const r = await fetch(U, { method: 'POST', headers: { origin: 'https://bestcomp.kg', 'content-type': 'application/json' }, body: JSON.stringify({ messages: msgs, build, cid: 'claudetest-qg' + String(i).padStart(3, '0'), page: '/' }), signal: AbortSignal.timeout(150000) }); const tx = await r.text(); try { j = JSON.parse(tx); } catch (e) { j = { error: 'http ' + r.status + ' ' + tx.slice(0, 200).replace(/\s+/g, ' ') + ' ray=' + (r.headers.get('cf-ray') || '') }; } } catch (e) { j = { error: e.message }; }
      if (/Слишком много запросов/.test(j.error || '')) { await wait(65000); continue; } break;
    }
    const sec = ((Date.now() - t0) / 1000).toFixed(0); await wait(6500);
    let s = `\n### D${i + 1} (${sec} с, ${j.model || ''})\nКЛИЕНТ: ${q}\nОТВЕТ: ${j.reply || 'ОШИБКА: ' + (j.error || '') + ' ' + (j.why || '')}`;
    if (j.build) { build = j.build; for (const id of SL) if (j.build[id]) { const x = P.get(j.build[id]); const qn = j.build[id + '_qty'] || 1; s += `\n  ${id}: ${x ? x.n.slice(0, 110) : j.build[id]} — ${x ? x.p : '?'}${qn > 1 ? ' ×' + qn : ''}`; } s += `\n  ИТОГО ${j.total}`; }
    for (const x of [].concat(j.items || [], j.laptops || [])) s += `\n  карточка: ${String(x.n).slice(0, 110)} — ${x.p}`;
    if (j.log) s += `\n  ход: ${j.log.join(' → ').slice(0, 700)}`;
    res.push(s); if (j.reply) msgs.push({ role: 'assistant', text: j.reply });
  }
  console.log(res.join('\n'));
}
