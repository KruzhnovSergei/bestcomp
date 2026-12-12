// Bestcomp — ИИ-консультант конфигуратора.
// Клиент пишет задачу и бюджет, нейросеть подбирает детали ТОЛЬКО из каталога (data/parts.json),
// каждую сборку проверяет cfg-lib.js (те же правила, что и в конфигураторе на сайте), и только
// совместимая сборка в пределах бюджета уходит клиенту.
// Модель меняется настройками: AI_PROVIDER=gemini (Google) или openai (любой совместимый сервер,
// например свой: vLLM / llama.cpp / Ollama), AI_MODEL, AI_BASE_URL.
import '../cfg-lib.js';
const C = globalThis.CFG;

const NF = new Intl.NumberFormat('ru-RU');
const money = v => NF.format(Math.round(v)) + ' сом';
const SLOT_IDS = C.SLOTS.map(s => s.id);
const SLOT_NAME = Object.fromEntries(C.SLOTS.map(s => [s.id, s.name]));
const MAX_TURNS = 7;           // запросов к модели на один ответ клиенту
const PER_SLOT = 28;           // позиций каждого шага в «витрине» для модели

// ---------- каталог ----------
export function indexParts(json) {
  const items = (json.items || []).filter(x => x && x.k && x.f && x.p > 0);
  const byK = new Map(items.map(x => [x.k, x]));
  const bySlot = Object.fromEntries(SLOT_IDS.map(id => [id, items.filter(x => x.s.includes(id))]));
  return { at: json.at, items, byK, bySlot };
}

const sig = (id, x) => {
  const f = x.f, l = C.low(x.n);
  switch (id) {
    case 'cpu': return f.md ? `${f.md.line}${f.md.num}${f.md.sfx}|${f.needCooler ? 't' : 'b'}` : l.replace(/\s*(tray|oem|box)\b.*/, '').slice(0, 40);
    case 'gpu': return f.chip + '|' + ((l.match(/(\d{1,2})\s?gb/) || [])[1] || '');
    case 'mb': return [f.socket, f.chipset, f.ddr, f.ff, f.m2].join('|');
    case 'ram': return [f.ddr, f.gb, f.sticks, f.mhz].join('|');
    case 'ssd': case 'hdd': return f.type + '|' + f.gb;
    case 'psu': return f.w + '|' + f.cert;
    case 'cooler': return [f.aio ? 'a' : 't', f.rad, f.tdp].join('|');
    case 'mon': return [f.inch, f.res, f.hz].join('|');
    case 'case': return f.ff + '|' + Math.round(x.p / 800);
  }
  return l;
};
// лучшее предложение в каждой группе (в наличии, затем дешевле), разброс по цене от дешёвых к дорогим
function shortlist(cat, id, n = PER_SLOT, filter) {
  const groups = new Map();
  for (const x of cat.bySlot[id] || []) {
    if (filter && !filter(x)) continue;
    const g = sig(id, x), cur = groups.get(g);
    if (!cur || (x.st && !cur.st) || (x.st === cur.st && x.p < cur.p) || (!cur.st && !x.st && x.p < cur.p)) groups.set(g, x);
  }
  const list = [...groups.values()].sort((a, b) => a.p - b.p);
  if (list.length <= n) return list;
  const out = []; for (let i = 0; i < n; i++) out.push(list[Math.round(i * (list.length - 1) / (n - 1))]);
  return [...new Set(out)];
}
const line = x => `${x.k} | ${x.n.slice(0, 95)} | ${money(x.p)} | ${x.st ? 'в наличии' : 'под заказ'} | ${C.tags(x.f).filter(Boolean).join(', ')}`;

function catalogText(cat) {
  const parts = [];
  for (const id of SLOT_IDS) {
    if (id === 'hdd') continue; // второй диск — через поиск, если клиент попросит
    const l = shortlist(cat, id);
    parts.push(`## ${SLOT_NAME[id]} (slot: ${id}, всего в каталоге ${cat.bySlot[id].length}, показаны типичные)\n` + l.map(line).join('\n'));
  }
  return parts.join('\n\n');
}

// ---------- проверка сборки ----------
function toBuild(cat, a) {
  const b = {}, bad = [];
  for (const id of SLOT_IDS) {
    const k = a[id]; if (!k) continue;
    const x = cat.byK.get(String(k).trim());
    if (!x) { bad.push(`${SLOT_NAME[id]}: ключа «${k}» нет в каталоге`); continue; }
    if (!x.s.includes(id)) { bad.push(`${SLOT_NAME[id]}: «${x.n}» не подходит для этого шага`); continue; }
    b[id] = { x, f: x.f, q: id === 'ram' ? Math.max(1, Math.min(4, +a.ram_qty || 1)) : 1 };
  }
  return { b, bad };
}
export function validate(cat, a) {
  const { b, bad } = toBuild(cat, a);
  const errs = [...bad], warns = [];
  for (const c of C.check(b)) (c.lvl === 'err' ? errs : c.lvl === 'warn' ? warns : []).push(c.t);
  for (const id of C.required(b)) if (!b[id]) errs.push(`Не выбрано: ${SLOT_NAME[id]}`);
  const total = Object.values(b).reduce((s, v) => s + v.x.p * v.q, 0);
  const budget = +a.budget || 0;
  if (budget > 0 && total > budget) errs.push(`Сумма ${money(total)} больше бюджета ${money(budget)} на ${money(total - budget)} — замените что-то на более дешёвое.`);
  return { ok: !errs.length, errs: [...new Set(errs)], warns: [...new Set(warns)], total, b };
}
const buildLines = b => SLOT_IDS.filter(id => b[id]).map(id => `${SLOT_NAME[id]}: ${b[id].x.n} — ${money(b[id].x.p)}${b[id].q > 1 ? ' × ' + b[id].q : ''} [${b[id].x.k}]`).join('\n');

// ---------- инструменты для модели ----------
const TOOLS = [
  { name: 'search_parts', description: 'Поиск комплектующих в каталоге магазина по шагу и словам (модель, цвет, бренд). Используй, если в витрине нет подходящего.',
    parameters: { type: 'object', properties: {
      slot: { type: 'string', enum: SLOT_IDS, description: 'шаг: cpu, mb, ram, gpu, ssd, hdd, cooler, psu, case, mon' },
      query: { type: 'string', description: 'слова для поиска, например «white», «rtx 5060», «ddr5 32gb»; можно пусто' },
      max_price: { type: 'number', description: 'максимальная цена, сом' },
      min_price: { type: 'number', description: 'минимальная цена, сом' } }, required: ['slot'] } },
  { name: 'propose_build', description: 'Предложить клиенту сборку. Её проверит конфигуратор (совместимость, бюджет). Если есть ошибки — исправь и предложи снова.',
    parameters: { type: 'object', properties: {
      cpu: { type: 'string', description: 'ключ процессора' }, mb: { type: 'string', description: 'ключ материнской платы' },
      ram: { type: 'string', description: 'ключ памяти' }, ram_qty: { type: 'number', description: 'сколько штук/комплектов этой памяти (обычно 1 комплект из 2 планок или 2 одиночные планки)' },
      gpu: { type: 'string', description: 'ключ видеокарты (пусто, если хватит встроенной графики)' },
      ssd: { type: 'string', description: 'ключ SSD' }, hdd: { type: 'string', description: 'ключ второго диска, только если нужен' },
      cooler: { type: 'string', description: 'ключ кулера (обязательно, если процессор без кулера в комплекте)' },
      psu: { type: 'string', description: 'ключ блока питания' }, case: { type: 'string', description: 'ключ корпуса' },
      mon: { type: 'string', description: 'ключ монитора, только если клиент просил' },
      budget: { type: 'number', description: 'бюджет клиента в сомах (0, если не назван)' },
      reply: { type: 'string', description: 'ответ клиенту по-русски: почему такая сборка, ориентировочный FPS/производительность для его задачи, что можно улучшить или на чём сэкономлено. 3–6 предложений, без таблиц и без перечисления всех деталей с ценами (сборку клиент увидит в конфигураторе).' } },
    required: ['cpu', 'mb', 'ram', 'ssd', 'psu', 'case', 'budget', 'reply'] } },
];

function search(cat, a) {
  const id = SLOT_IDS.includes(a.slot) ? a.slot : 'cpu';
  const words = C.low(a.query || '').split(/\s+/).filter(Boolean);
  const list = (cat.bySlot[id] || []).filter(x => {
    if (a.max_price && x.p > a.max_price) return false;
    if (a.min_price && x.p < a.min_price) return false;
    const l = C.low(x.n + ' ' + C.tags(x.f).join(' '));
    return words.every(w => l.includes(w));
  }).sort((x, y) => (y.st - x.st) || (x.p - y.p)).slice(0, 25);
  return list.length ? list.map(line).join('\n') : 'Ничего не найдено — попробуйте другие слова или без слов.';
}

// ---------- подсказка модели ----------
function systemText(cat, cur) {
  return `Ты — консультант компьютерного магазина Bestcomp в Бишкеке (ул. Сыдыкова 178, тел./WhatsApp +996 707 198 806). Подбираешь клиентам компьютеры из комплектующих магазина. Цены в сомах (KGS).

Правила:
1. Бери детали ТОЛЬКО из каталога ниже или из результатов search_parts — по их ключу (первое поле строки). Ничего не выдумывай.
2. Готовую сборку отдавай только через propose_build. Конфигуратор проверит совместимость и бюджет; если вернёт ошибки — исправь и предложи заново. Текст ответа клиенту пиши в поле reply.
3. Бюджет — потолок: сумма не должна его превышать. Для игровых и рабочих ПК старайся использовать 85–100% бюджета там, где это даёт пользу для задачи клиента. Если клиент просит «подешевле» — снизь сумму заметно (обычно на 10–25%) и скажи, на чём сэкономлено и что он потеряет.
4. Задача важнее всего: CS2, Valorant, Dota 2, Fortnite в соревновательном режиме упираются в процессор (нужен быстрый современный CPU, видеокарта среднего уровня); тяжёлые игры AAA и высокие разрешения — в видеокарту; офис и учёба — хватит процессора со встроенной графикой без видеокарты; монтаж, 3D, стримы — больше ядер и памяти (32 ГБ+).
5. FPS называй только ориентировочно («примерно 250–350 fps на низких/средних в FHD») и не обещай точных цифр — они зависят от настроек и карты.
6. Предпочитай товары «в наличии»; «под заказ» можно, их привозят в магазин за 3–4 часа — упомяни об этом.
7. Память — двумя планками (двухканальный режим): комплект 2×, или одиночная планка с ram_qty: 2. Блок питания — с запасом по мощности. Если процессор без кулера в комплекте — обязательно кулер. Монитор и второй диск — только если клиент просил. Б/У детали — только если клиент согласен на б/у.
8. Если бюджет нереален для задачи — честно скажи, что получится за эти деньги, и сколько нужно для цели; всё равно предложи лучшую сборку в бюджете. Если бюджет не назван — уточни одним коротким вопросом или, если задача понятна, предложи разумный вариант среднего уровня.
9. Говори по-русски, коротко и по-человечески, без таблиц и разметки. Только про подбор компьютера: на посторонние темы вежливо возвращай к подбору. Сборка в магазине бесплатная.

Сейчас в конфигураторе у клиента: ${cur ? '\n' + cur : 'пусто'}

Каталог (ключ | название | цена | наличие | характеристики), обновлён ${cat.at || ''}:
${catalogText(cat)}`;
}

// ---------- обращение к модели ----------
// внутренний формат истории: {role:'user'|'model', parts:[{text}|{call:{name,args,raw}}|{result:{name,text}}]}
async function callGemini(env, system, hist) {
  const model = env.AI_MODEL || 'gemini-3.1-flash-lite';
  const contents = hist.map(m => ({ role: m.role, parts: m.parts.map(p => p.text != null ? { text: p.text } : p.call ? (p.call.raw || { functionCall: { name: p.call.name, args: p.call.args } }) : { functionResponse: { name: p.result.name, response: { result: p.result.text } } }) }));
  const body = { systemInstruction: { parts: [{ text: system }] }, contents,
    tools: [{ functionDeclarations: TOOLS }], generationConfig: { thinkingConfig: { thinkingLevel: env.AI_THINKING || 'low' } } };
  let r, t;
  for (let i = 0; i < 3; i++) {
    r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY }, body: JSON.stringify(body) });
    if (r.ok) break; t = await r.text(); if (![429, 500, 503].includes(r.status)) break;
    await new Promise(z => setTimeout(z, 1500 * (i + 1)));
  }
  if (!r.ok) throw new Error(`Gemini ${r.status}: ${(t || '').slice(0, 300)}`);
  const j = await r.json(), parts = j.candidates?.[0]?.content?.parts || [];
  const out = [];
  for (const p of parts) {
    if (p.functionCall) out.push({ call: { name: p.functionCall.name, args: p.functionCall.args || {}, raw: p } });
    else if (p.text && !p.thought) out.push({ text: p.text });
  }
  return { parts: out, usage: j.usageMetadata };
}
async function callOpenAI(env, system, hist) {
  const msgs = [{ role: 'system', content: system }];
  for (const m of hist) {
    if (m.role === 'user') {
      const res = m.parts.filter(p => p.result);
      if (res.length) for (const p of res) msgs.push({ role: 'tool', tool_call_id: p.result.id, content: p.result.text });
      else msgs.push({ role: 'user', content: m.parts.map(p => p.text).join('\n') });
    } else {
      const calls = m.parts.filter(p => p.call);
      msgs.push({ role: 'assistant', content: m.parts.filter(p => p.text != null).map(p => p.text).join('\n') || null,
        ...(calls.length ? { tool_calls: calls.map(p => ({ id: p.call.id, type: 'function', function: { name: p.call.name, arguments: JSON.stringify(p.call.args) } })) } : {}) });
    }
  }
  const r = await fetch((env.AI_BASE_URL || 'http://localhost:8000/v1').replace(/\/$/, '') + '/chat/completions', { method: 'POST',
    headers: { 'content-type': 'application/json', ...(env.AI_API_KEY ? { authorization: 'Bearer ' + env.AI_API_KEY } : {}) },
    body: JSON.stringify({ model: env.AI_MODEL, messages: msgs, tools: TOOLS.map(f => ({ type: 'function', function: f })), temperature: 0.4 }) });
  if (!r.ok) throw new Error(`AI ${r.status}: ${(await r.text()).slice(0, 300)}`);
  const j = await r.json(), m = j.choices?.[0]?.message || {}, out = [];
  if (m.content) out.push({ text: m.content });
  for (const c of m.tool_calls || []) { let args = {}; try { args = JSON.parse(c.function.arguments || '{}'); } catch (e) {} out.push({ call: { id: c.id, name: c.function.name, args } }); }
  return { parts: out, usage: j.usage };
}

// ---------- разговор ----------
// messages: [{role:'user'|'assistant', text}], build: {slot: key, ram_qty}
export async function consult(env, cat, messages, build) {
  const cur = build ? (() => { const v = validate(cat, { ...build, budget: 0 }); return Object.keys(v.b).length ? buildLines(v.b) + `\nИтого: ${money(v.total)}` : ''; })() : '';
  const system = systemText(cat, cur);
  const hist = messages.slice(-14).map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: String(m.text || '').slice(0, 1500) }] }));
  const call = (env.AI_PROVIDER || 'gemini') === 'openai' ? callOpenAI : callGemini;
  const log = []; let tokens = 0, last = null;
  for (let turn = 0; turn < MAX_TURNS; turn++) {
    const { parts, usage } = await call(env, system, hist);
    tokens += usage?.totalTokenCount || usage?.total_tokens || 0;
    hist.push({ role: 'model', parts });
    const calls = parts.filter(p => p.call);
    if (!calls.length) { // просто ответ (например, уточняющий вопрос)
      const text = parts.map(p => p.text || '').join('').trim();
      return { reply: text || 'Напишите, пожалуйста, для каких задач компьютер и какой бюджет.', build: null, tokens, log };
    }
    const results = [];
    for (const p of calls) {
      const { name, args } = p.call; let text;
      if (name === 'search_parts') { text = search(cat, args); log.push(`поиск ${args.slot} «${args.query || ''}»`); }
      else if (name === 'propose_build') {
        const v = validate(cat, args); last = { args, v };
        log.push(`сборка ${money(v.total)}: ${v.ok ? 'ок' : v.errs.join('; ')}`);
        if (v.ok) {
          const out = {}; for (const id of SLOT_IDS) if (v.b[id]) out[id] = v.b[id].x.k;
          if (v.b.ram) out.ram_qty = v.b.ram.q;
          return { reply: String(args.reply || '').trim(), build: out, total: v.total, warns: v.warns, tokens, log };
        }
        text = 'Сборка НЕ прошла проверку:\n- ' + v.errs.join('\n- ') + '\nИсправь и вызови propose_build снова.';
      } else text = 'Нет такого инструмента.';
      results.push({ result: { name, id: p.call.id, text } });
    }
    hist.push({ role: 'user', parts: results });
  }
  return { reply: 'Не получилось быстро подобрать сборку под эти условия. Попробуйте уточнить задачу или бюджет — или напишите нам в WhatsApp, подберём вручную.', build: null, tokens, log, last: last && last.v.errs };
}
