// Временный сборщик: характеристики корпусов и кандидаты фото. Параметр: "spec:0-20" | "img:key,key" | "img:need"
import fs from 'node:fs'; import path from 'node:path';
import { ROOT } from './lib.mjs';
const sharp = (await import('sharp')).default;
const BRAVE = process.env.BRAVE_API_KEY, GEMINI = process.env.GEMINI_API_KEY;
const R = path.join(ROOT, 'research'); const rd = (f, d) => { try { return JSON.parse(fs.readFileSync(path.join(R, f), 'utf8')); } catch (e) { return d; } };
const wr = (f, o) => fs.writeFileSync(path.join(R, f), JSON.stringify(o, null, 1));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rows = rd('models.json', []), [mode, arg] = (process.argv[2] || 'spec:0-3').split(':');
const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };
const MAKER = /deepcool\.com|thermaltake|aerocool\.io|msi\.com|asus\.com|gigabyte\.com|aorus\.com|darkflash\.com|jonsbo|phanteks\.com|sama\.|samacase|pccooler|deluxworld|delux|aocbuild|sigma|zemo|ruix|jungleleopard/i;
const BLOCK = /(^|\.)(enter\.kg|kivano\.kg|ultra\.kg|intermedia\.kg|lalafo\.kg|max\.kg|instagram\.|facebook\.|pinterest\.|vk\.com|ok\.ru|youtube\.|tiktok\.|avito\.|olx\.|ebay\.|reddit\.|imgur\.|shutterstock\.|alamy\.|istockphoto\.|depositphotos\.|dreamstime\.|freepik\.)/i;
const EDIT = /(^|\.)(pcgamer|theverge|techradar|pcmag|club386|thinkcomputers|lesnumeriques|tomshardware|anandtech|guru3d|techpowerup|wccftech|notebookcheck|kitguru|hothardware|techspot|3dnews|ixbt|overclockers|tweaktown|eteknix|hardwarecanucks|pcworld|zdnet|videocardz|igorslab|computerbase|hardwareluxx|gamestar)\./i;
let left = '', chain = Promise.resolve(), nB = 0;
const brave = (kind, q) => (chain = chain.then(async () => { await sleep(1150);
  for (let i = 0; i < 4; i++) { const r = await fetch(`https://api.search.brave.com/res/v1/${kind}/search?count=${kind === 'images' ? 30 : 12}&q=${encodeURIComponent(q)}`, { headers: { 'X-Subscription-Token': BRAVE, Accept: 'application/json' } });
    nB++; left = r.headers.get('x-ratelimit-remaining') || left; if (r.status === 429) { await sleep(3000 * (i + 1)); continue; }
    if (!r.ok) throw new Error('Brave ' + r.status + ' ' + (await r.text()).slice(0, 200)); return r.json(); } return {}; }));
const get = async (u, ms = 20000) => { const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms); try { return await fetch(u, { signal: ac.signal, headers: { 'User-Agent': 'Mozilla/5.0 (compatible; BestcompBot/1.0; +https://bestcomp.kg)', 'Accept-Language': 'en,ru;q=0.8' } }); } finally { clearTimeout(t); } };
const strip = h => h.replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, ' ').replace(/<\/(tr|p|li|div|h\d|dt|dd|td|th)>|<br[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&times;|&#215;/g, '×').replace(/&quot;|&#34;/g, '"').replace(/&amp;/g, '&').replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n');
// только куски страницы рядом со словами о размерах
const focus = t => { if (t.length < 14000) return t; const L = t.split('\n'), keep = new Set(); L.forEach((s, i) => { if (/gpu|vga|graphic|видеокарт|cooler|кулер|вентил|radiator|радиат|сжо|\bfan|dimension|габарит|размер|form factor|форм-?фактор|motherboard|материнск|expansion|слот/i.test(s)) for (let j = i - 2; j <= i + 3; j++) keep.add(j); }); return L.filter((_, i) => keep.has(i) || i < 12).join('\n').slice(0, 14000); };
async function gem(prompt) { for (const m of ['gemini-flash-lite-latest', 'gemini-flash-latest']) for (let i = 0; i < 4; i++) {
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${GEMINI}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0, responseMimeType: 'application/json' } }) });
  if (r.status === 429 || r.status >= 500) { await sleep(12000 * (i + 1)); continue; } if (!r.ok) break;
  const t = (await r.json()).candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || ''; try { const j = JSON.parse(t.replace(/^```json|```$/g, '')); return Array.isArray(j) ? j[0] : j; } catch (e) { return null; } } return null; }
const PROMPT = (m, u, t) => `Из текста страницы выпиши характеристики компьютерного корпуса «${m}». Бери ТОЛЬКО то, что прямо написано в тексте про ЭТУ модель (не про похожие и не из блока «похожие товары»). Чего нет — null. Ничего не додумывай.
JSON: {"same_model": true|false (страница именно про эту модель; другой цвет — true, другая версия V2/V3/Mesh/Digital — false), "page_model":"как модель названа на странице",
"ff":["E-ATX","ATX","Micro-ATX","Mini-ITX"] (поддерживаемые платы), "gpu_mm": максимальная длина видеокарты без радиатора спереди (число), "gpu_note":"оговорка про радиатор или null", "gpu_w_mm": максимальная ширина/высота видеокарты (число или null), "slots": число слотов расширения,
"cooler_mm": макс. высота кулера процессора, "psu_mm": макс. длина БП,
"rad":{"front":[размеры мм],"top":[],"side":[],"bottom":[],"rear":[]}, "fans":{"front":"3×120 / 2×140","top":"","side":"","bottom":"","rear":""} (места под вентиляторы), "fans_in":"какие вентиляторы уже установлены: где, сколько, размер, ARGB/LED, или 'нет'",
"size":[длина/глубина, ширина, высота] мм (сам корпус, не упаковка), "size_raw":"как записано", "color":"цвет", "led_btn": есть ли кнопка подсветки true|false|null}
Страница: ${u}
Текст:
${t}`;
const Q2 = rd('q2.json', {});
if (mode === 'spec') {
  const res = rd('spec.json', {}); const uq = [...new Map(rows.map(r => [r.q.toLowerCase(), r])).values()]; const [a, b] = arg.split('-').map(Number); const Q = arg === 'q2' ? uq.filter(r => Q2[r.q.toLowerCase()]) : uq.slice(a, b).filter(r => !res[r.q.toLowerCase()]?.pages?.some(p => p.same_model));
  const one = async r => { const key = r.q.toLowerCase(), out = { q: r.q, pages: [], miss: [] };
    try { const seen = new Set(), C = [];
      for (const q of Q2[key] || [r.q + ' pc case specifications max GPU length CPU cooler height radiator', 'корпус ' + r.q + ' характеристики длина видеокарты высота кулера']) { const j = await brave('web', q); for (const x of j.web?.results || []) { const h = host(x.url); if (seen.has(x.url) || BLOCK.test(h) || /\.pdf($|\?)/i.test(x.url)) continue; seen.add(x.url); C.push({ u: x.url, h, t: x.title, d: x.description || '' }); } if (!Q2[key] && C.filter(c => MAKER.test(c.h)).length && r.q.match(/deepcool|thermaltake|msi|asus|gigabyte/i)) break; }
      const tok = r.q.toLowerCase().split(/[\s-]+/).filter(t => /\d/.test(t) || t.length > 3).slice(1);
      const sc = c => (MAKER.test(c.h) ? 6 : 0) + tok.filter(t => (c.t + ' ' + c.u + ' ' + c.d).toLowerCase().includes(t)).length * 2;
      C.sort((x, y) => sc(y) - sc(x)); let good = 0;
      for (const c of C.slice(0, Q2[key] ? 10 : 7)) { if (good >= 2) break; let t = ''; try { const p = await get(c.u); if (!p.ok) { out.miss.push(c.h + ' ' + p.status); continue; } t = strip((await p.text()).slice(0, 4e6)); } catch (e) { out.miss.push(c.h + ' ' + String(e.message).slice(0, 30)); continue; }
        if (!/gpu|vga|graphic|видеокарт|显卡/i.test(t)) { out.miss.push(c.h + ' без размеров'); continue; }
        const f = focus(t), v = await gem(PROMPT(r.q, c.u, f)); if (!v) { out.miss.push(c.h + ' ИИ'); continue; }
        const nums = [v.gpu_mm, v.cooler_mm, ...(v.size || [])].filter(Boolean); v.bad = nums.filter(n => !f.includes(String(n)) && !f.includes(String(n).replace('.', ',')) && !f.includes(String(n / 10))); v.u = c.u; v.maker = MAKER.test(c.h);
        if (v.same_model || v.gpu_mm) out.pages.push(v); if (v.same_model && v.gpu_mm && !v.bad.length) good++; }
    } catch (e) { out.err = e.message; }
    res[key] = out; console.log((out.pages.some(p => p.same_model && p.gpu_mm) ? '✓ ' : '✗ ') + r.q, '|', out.pages.map(p => `${host(p.u)}:${p.same_model ? '' : '≠'}${p.gpu_mm}/${p.cooler_mm}`).join(' '), out.err || ''); wr('spec.json', res); };
  let i = 0; await Promise.all([0, 1, 2, 3].map(async () => { while (i < Q.length) await one(Q[i++]); }));
} else {
  const idx = JSON.parse(fs.readFileSync(path.join(ROOT, 'img', 'index.json'), 'utf8')).items, redo = new Set(rd('redo.json', [])), meta = rd('img.json', {}); fs.mkdirSync(path.join(R, 'img'), { recursive: true });
  const Q = arg === 'need' ? rows.filter(r => !idx[r.k] || redo.has(r.k)).filter(r => !meta[r.k]) : rows.filter(r => (arg === 'pages' ? Object.keys(rd('pages.json', {})) : arg.split(',')).includes(r.k));
  const spec = rd('spec.json', {}), over = rd('imgq.json', {});
  const extra = rd('pages.json', {});   // ключ → свои адреса страниц или картинок
  const isW = t => /white|\bwh\b|-wh|_wh|snow|\bwt\b|-w-|白/i.test(t);
  const one = async r => { const L = []; try {
      const P = (spec[r.q.toLowerCase()]?.pages || []).filter(p => p.same_model && !BLOCK.test(host(p.u)) && !EDIT.test(host(p.u))).map(p => ({ u: p.u, s: (p.maker ? 4 : 0) + (isW((p.page_model || '') + ' ' + p.u) === !!r.w ? 3 : 0) })).sort((a, b) => b.s - a.s).slice(0, 3).map(p => p.u);
      const C = [], add = (img, page) => C.push({ img, page });
      for (const u of extra[r.k] || P) { if (/\.(jpe?g|png|webp|avif)(\?|$)/i.test(u) || /=img$/.test(u)) { add(u.replace(/=img$/, ''), u); continue; }
        try { const h = (await (await get(u)).text()).replace(/\\u002F/g, '/').replace(/\\\//g, '/').replace(/&amp;/g, '&'); const got = new Set();
          for (const m of h.matchAll(/<meta[^>]+og:image[^>]+content="([^"]+)"/gi)) got.add(new URL(m[1], u).href);
          for (const m of h.matchAll(/((?:https?:)?\/{0,2}[^\s"'()<>\\,=]+\.(?:jpe?g|png|webp)(?:\?[^\s"'()<>\\]*)?)/gi)) { try { const x = new URL(m[1], u).href; if (!/logo|icon|banner|flag|sprite|qr|avatar|payment|award|badge|\/nav/i.test(x)) got.add(x); } catch (e) {} if (got.size > 70) break; }
          for (const x of got) add(x, u); console.log('  ', r.k, host(u), got.size); } catch (e) { console.log('  ', r.k, host(u), e.message); } }
      const seen = new Set(), hash = new Set();
      for (const c of C) { if (L.length >= 16) break; const id = c.img.replace(/[?].*$/, ''); if (seen.has(id)) continue; seen.add(id);
        try { const p = await get(c.img, 15000); if (!p.ok || !/^image\//.test(p.headers.get('content-type') || '')) continue; const b = Buffer.from(await p.arrayBuffer()); if (b.length > 15e6 || b.length < 6e3) continue; const m = await sharp(b).metadata(); if (!m.width || m.width < 380 || m.height < 380 || m.width / m.height > 1.8 || m.height / m.width > 2.6) continue;
          const o = await sharp(b).rotate().flatten({ background: '#fff' }).resize(260, 260, { fit: 'contain', background: '#fff' }).jpeg({ quality: 70 }).toBuffer(); const hh = o.length + '-' + o.subarray(-40).toString('hex'); if (hash.has(hh)) continue; hash.add(hh);
          fs.writeFileSync(path.join(R, 'img', `${r.k}_${L.length}.jpg`), o); L.push({ img: c.img, page: c.page, w: m.width, h: m.height }); } catch (e) {} }
    } catch (e) { console.log('ошибка', r.q, e.message); }
    meta[r.k] = L; console.log(`${L.length} ${r.k} ${r.q}${r.w ? ' белый' : ''}`); wr('img.json', meta); };
  let i = 0; await Promise.all([0, 1, 2, 3].map(async () => { while (i < Q.length) await one(Q[i++]); }));
}
console.log(`Запросов Brave: ${nB}, осталось (сек, месяц): ${left}`);
