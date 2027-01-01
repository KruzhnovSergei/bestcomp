// Bestcomp — сборка статических страниц для поисковиков.
// Берёт каталог и готовые сборки из базы (только то, что и так видно на сайте) и делает:
//   /p/<товар>.html      — страница каждого товара с ценой и разметкой Product
//   /c/<категория>.html  — категории и подгруппы со списком товаров
//   /pc/<S/N>.html       — страница каждого готового ПК (+ обложка /pc/<S/N>.jpg)
//   sitemap.xml, а в index/builds/sborka-pk/catalog — готовый HTML вместо «Загружаю…»
// Запуск: node build/gen.mjs [--data файл.json]   Результат: папка _site
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { nbParse, isLaptop } from '../ai/laptop.mjs';
import { SCHEME } from './scheme.mjs';
import { specOf, dimsOf, rowsOf, noteOf, kitOf as caseKit } from './cases.mjs';
import { warranty, OLD_GPU } from './warranty.mjs';
import { ROOT, loadData, doc as loadDoc, clean, h6, short, used, brandOf, strongOf, markTwins, shortName, photoKey, inheritPhotos } from './lib.mjs';

const OUT = path.join(ROOT, '_site');
const SITE = 'https://bestcomp.kg';
const WA = '996707198806';
const PER = 100; // товаров на странице категории

// ---------- помощники ----------
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const NF = new Intl.NumberFormat('ru-RU');
const money = v => NF.format(v) + ' сом';
const TR = { а:'a',б:'b',в:'v',г:'g',д:'d',е:'e',ё:'e',ж:'zh',з:'z',и:'i',й:'y',к:'k',л:'l',м:'m',н:'n',о:'o',п:'p',р:'r',с:'s',т:'t',у:'u',ф:'f',х:'h',ц:'ts',ч:'ch',ш:'sh',щ:'sch',ъ:'',ы:'y',ь:'',э:'e',ю:'yu',я:'ya' };
const slug = (s, n = 60) => { let t = String(s).toLowerCase().split('').map(c => TR[c] ?? c).join('').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  if (t.length > n) t = t.slice(0, n).replace(/-[^-]*$/, ''); return t || 'item'; };
const ruDate = iso => { try { return new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', timeZone: 'Asia/Bishkek' }) } catch (e) { return '' } };
const write = (rel, html) => { const f = path.join(OUT, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, html); };

// подгруппы — те же правила, что и в каталоге на сайте (берём прямо из catalog.html)
const catHtml = fs.readFileSync(path.join(ROOT, 'catalog.html'), 'utf8');
const subCode = catHtml.slice(catHtml.indexOf('  const has=(l,re)'), catHtml.indexOf('  const subOf=(c,l)'));
const SB = vm.runInNewContext(subCode + ';({SUB,SUB_ORD})', {});

// ---------- общий шаблон страницы ----------
const STORE = { '@type': 'ComputerStore', '@id': SITE + '/#store', name: 'Bestcomp', url: SITE + '/' };
const tplSrc = fs.readFileSync(path.join(ROOT, 'builds.html'), 'utf8');
const HEADER = tplSrc.slice(tplSrc.indexOf('<header class="top">'), tplSrc.indexOf('</script>', tplSrc.indexOf('<header class="top">')) + 9).replace(/ aria-current="page"/g, '');
const FOOTER = tplSrc.slice(tplSrc.indexOf('<footer class="foot">'), tplSrc.indexOf('</footer>') + 9);
const CSSV = (tplSrc.match(/site\.css\?v=(\d+)/) || [])[1] || '1';
const LANG_BTN = '<button class="lang" type="button" aria-label="Кыргызчага которуу"><span class="on">РУС</span><span>КЫР</span></button>';
const SCRIPTS = (tplSrc.match(/<script src="(?:https:\/\/www\.gstatic|config\.js|stats\.js|notice\.js|share\.js|tg\.js|order\.js)[^"]*"><\/script>/g) || []).join('\n');
function page({ url, title, desc, body, ld = [], og = SITE + '/logo-600.jpg?v=3', robots = '', canon = url, ky = false }) { // ky — страница переведена на кыргызский (kg.js): в шапке кнопка РУС / КЫР
  return `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<base href="/">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
${robots ? `<meta name="robots" content="${robots}">\n` : ''}<link rel="canonical" href="${SITE}/${canon}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${SITE}/${url}">
<meta property="og:image" content="${og}">
${/rezerv-link/.test(og) ? '<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">\n<meta name="twitter:card" content="summary_large_image">\n' : ''}<meta property="og:site_name" content="Bestcomp">
<link rel="icon" href="favicon-48.png?v=3" sizes="48x48" type="image/png">
<link rel="icon" href="favicon-32.png?v=3" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="apple-touch-icon.png?v=3">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Unbounded:wght@500;700&family=Manrope:wght@400;500;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="site.css?v=${CSSV}">
<script src="lang.js?v=1"${ky ? '' : ' defer'}></script>
<script>/*FILM*/try{(function(q,S,d){if(/[?&]film=0/.test(q))S.removeItem('bc_film');else if(/[?&]film=1/.test(q))S.setItem('bc_film','1');if(S.getItem('bc_film')){window.BC_FILM=1;d.write('<script src="/film.js?v=3"><\\/script>')}})(location.search,sessionStorage,document)}catch(e){}</script>
<script>/*NY*/window.BC_NY=function(){try{if(window.BC_FILM)return false;var L=localStorage,q=location.search,m=/[?&]ny=([01])/.exec(q);if(m)L.setItem('bc_ny',m[1]);var v=L.getItem('bc_ny'),on=new Date(Date.now()+216e5).toISOString().slice(0,10)<'2027-01-15'&&v!=='0'&&(1||v==='1');if(on){document.documentElement.setAttribute('data-ny','');var e=document.createElement('script');e.src='/ny.js?v=1';document.head.appendChild(e)}else if(L.getItem('bc_bg')==='ny')L.removeItem('bc_bg');return !!on}catch(e){return false}}()</script>
<script>try{(function(d,L,q){if(/[?&]nd=0/.test(q))L.setItem('bc_nd','0');else if(/[?&]nd=1/.test(q))L.removeItem('bc_nd');if(L.getItem('bc_nd')==='0')return;var h=d.documentElement,t=L.getItem('bc_th');h.classList.add('nd');h.setAttribute('data-theme',t||'classic');h.setAttribute('data-bg',L.getItem('bc_bg')||(window.BC_NY?'ny':'circuit'));d.write('<link rel="stylesheet" href="/nd.css?v=15">');d.addEventListener('DOMContentLoaded',function(){var D=d.createElement('div');D.className='decor';D.setAttribute('aria-hidden','true');D.innerHTML='<i class="g1"></i><i class="g2"></i><i class="floor"></i><i class="bgx"></i><i class="bgy"></i>';d.body.insertBefore(D,d.body.firstChild)})})(document,localStorage,location.search)}catch(e){}</script>
${ld.map(x => `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', ...x }).replace(/</g, '\\u003c')}</script>`).join('\n')}
</head>
<body>
${ky ? HEADER.replace('<a class="btn btn-accent" href="tel:', LANG_BTN + '<a class="btn btn-accent" href="tel:') : HEADER}
${body}
${FOOTER}
${SCRIPTS}
</body>
</html>
`;
}
const crumbs = L => `<nav class="crumbs" aria-label="Навигация">${L.map(([n, u], i) => i < L.length - 1 ? `<a href="${u}">${esc(n)}</a>` : `<span>${esc(n)}</span>`).join('<i>›</i>')}</nav>`;
const crumbLd = L => ({ '@type': 'BreadcrumbList', itemListElement: L.map(([n, u], i) => ({ '@type': 'ListItem', position: i + 1, name: n, item: SITE + '/' + u })) });
const STOCK = '<span class="instock">В наличии</span>';

// ---------- сборка ----------
const data = await loadData();
// уценка (полурабочие товары одного поставщика) на сайт не попадает: ни в каталог, ни в конфигуратор, ни ИИ-консультанту
const DISC = /уценк/i;
// товары, скрытые вручную (hide.js — тот же список читают каталог и конфигуратор)
let HIDEW; const HIDE = (() => { const ctx = { window: {} }; vm.createContext(ctx); vm.runInContext(fs.readFileSync(path.join(ROOT, 'hide.js'), 'utf8'), ctx); HIDEW = ctx.window; return ctx.window.BC_HIDDEN; })();
if (data.rows) { const n0 = data.rows.length; data.rows = data.rows.filter(r => !(r && (DISC.test(String(r.n)) || HIDE(r.n)))); console.log('Скрыто с сайта (уценка и hide.js):', n0 - data.rows.length); }
const CATS = data.meta?.cats || [];
// категории сайта после сортировки ботом (build/classify.mjs): дерево build/taxonomy.json + разметка data/classes.json
const TAX = JSON.parse(fs.readFileSync(path.join(ROOT, 'build', 'taxonomy.json'), 'utf8')).cats;
const CODES = new Map(), TAX_ORD = {};
for (const [ck, cn, subs] of TAX) { TAX_ORD[cn] = subs.map(x => x[1]); for (const [sk, sn] of subs) CODES.set(ck + '.' + sk, [cn, sn]); }
const CLSF = path.join(ROOT, 'data', 'classes.json');
const CLS = fs.existsSync(CLSF) ? JSON.parse(fs.readFileSync(CLSF, 'utf8')).items || {} : {};
// ручные правки из программы «Склад и касса» (Настройки → Разделы товаров на сайте) — главнее разметки бота
if (!process.argv.includes('--data')) try { const fx = (await loadDoc('sitecat/clsfix'))?.f || {}; for (const [k, code] of Object.entries(fx)) if (CODES.has(code)) CLS[k] = [code, 1, 'hand']; } catch (e) { console.log('Ручные правки разделов не прочитаны:', e.message); }
const AT = data.meta?.at || new Date().toISOString();
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
const SKIP = new Set(['build', '.github', '_site', '.git', 'node_modules', 'README.md']);
for (const f of fs.readdirSync(ROOT)) if (!SKIP.has(f)) fs.cpSync(path.join(ROOT, f), path.join(OUT, f), { recursive: true });

const urls = [['', 1.0], ['catalog.html', 0.9], ['configurator.html', 0.9], ['builds.html', 0.9], ['sborka-pk.html', 0.8], ['skupka.html', 0.7]];

// товары
const seen = new Set();
const items = (data.rows || []).filter(r => r && r.n && r.p > 0 && CATS[r.c]).map(r => {
  const n = HIDEW.BC_NAME(clean(r.n)), l = String(r.n).toLowerCase(); let cat = CATS[r.c], c = r.c;
  let sub = ''; const R = SB.SUB[cat]; if (R) { for (const f of R) { const v = f(l); if (v) { sub = v; break } } if (!sub) sub = 'Другие'; }
  const v = CLS[h6(String(r.n))];
  if (v && CODES.has(v[0])) { [cat, sub] = CODES.get(v[0]); c = CATS.indexOf(cat); if (c < 0) { CATS.push(cat); c = CATS.length - 1; } }
  let s = slug(clean(r.n)) + '-' + h6(String(r.n)); while (seen.has(s)) s += 'x'; seen.add(s);
  return { n, raw: r.n, w: r.w, p: r.p, c, cat, sub, st: !!r.st, s, code: v && CODES.has(v[0]) ? v[0] : '' };
});
const catSlug = c => slug(CATS[c], 40);
const subSlug = (c, sub) => catSlug(c) + '--' + slug(sub, 40);
const subUrl = (c, sub) => `c/${subSlug(c, sub)}.html`;
const catUrl = c => `c/${catSlug(c)}.html`;
const pUrl = x => `p/${x.s}.html`;

// бренд по названию товара: берём тот, что встречается в названии раньше всех (у видеокарт — производитель платы)
markTwins(items);
// фото товаров, найденные ботом (build/photos.mjs) — у дублей общее
const PHOTOS = (() => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'img', 'index.json'), 'utf8')).items || {}; } catch (e) { return {}; } })();
for (const x of items) { const own = PHOTOS[photoKey(x.raw)]; if (own) { x.img = own.f; x.shot = own.s; } }
for (const x of items) if (!x.img && x.twins) { const t = x.twins.find(y => y.img); if (t) { x.img = t.img; x.shot = t.shot; } }
// название в прайсе изменилось — берём фото той же модели
{ let hold = {}; try { hold = JSON.parse(fs.readFileSync(path.join(ROOT, 'img', 'index.json'), 'utf8')).hold || {}; } catch (e) {}
  let h = 0; for (const [x, v] of inheritPhotos(items.filter(x => !x.img), PHOTOS, hold)) { x.img = v.f; x.shot = v.s; h++; } console.log('Фото той же модели подхвачено:', h); }
const imgN = items.filter(x => x.img).length;
// для живого каталога (catalog.html): ключ товара → фото
// размеры корпусов и кулеров из описаний, которые владелец пишет в «Склад и касса» (поле o — номер описания)
const DIMS = {};
{ const ctx = { console }; vm.createContext(ctx); vm.runInContext(fs.readFileSync(path.join(ROOT, 'cfg-lib.js'), 'utf8'), ctx);
  await Promise.all((data.rows || []).filter(r => r && r.o && /^(Корпуса|Охлаждение)$/.test((data.meta?.cats || [])[r.c])).map(async r => { try {
    const d = await loadDoc('optinfo/' + r.o, 'desc'); if (!d || !d.desc) return; const m = ctx.CFG.dims(d.desc); if (/^Охлаждение$/.test(data.meta.cats[r.c])) { const h = (d.desc.toLowerCase().match(/высот[^\d]{0,8}(\d{2,3})\s?мм/) || [])[1]; if (h) DIMS[photoKey(r.n)] = { h: +h }; } else if (Object.keys(m).length) DIMS[photoKey(r.n)] = m; } catch (e) {} }));
  // корпуса: длина карты, высота кулера, СВО, места под вентиляторы — из data/cases.json
  let nc = 0; for (const x of items) { if (x.cat !== 'Корпуса' && !/^case\.(?!acc)/.test(x.code || '')) continue; const e = specOf(x.raw); if (!e) continue; x.cs = e; nc++; const k = photoKey(x.raw); DIMS[k] = { ...(DIMS[k] || {}), ...dimsOf(e) }; }
  console.log('Размеры из описаний:', Object.keys(DIMS).length, '— корпусов с характеристиками:', nc); }
// для каталога и конфигуратора в браузере: дерево категорий и код каждого товара (ключ — как у фото)
write('data/cls.json', JSON.stringify({ d: DIMS, c: Object.fromEntries(CODES), o: TAX_ORD, i: Object.fromEntries(items.filter(x => x.code).map(x => [photoKey(x.raw), x.code])),
  l: items.filter(x => x.code && CLS[h6(String(x.raw))][1] < 0.8).map(x => photoKey(x.raw)), h: items.filter(x => x.code && CLS[h6(String(x.raw))][2] === 'hand').map(x => photoKey(x.raw)) }));
// для ИИ-консультанта конфигуратора: все комплектующие, которые видит конфигуратор (те же правила разбора и шагов)
{
  const ctx = { console }; vm.createContext(ctx); vm.runInContext(fs.readFileSync(path.join(ROOT, 'cfg-lib.js'), 'utf8'), ctx);
  const CF = ctx.CFG, want = new Set(CF.SLOTS.map(s => s.cat)), parts = [];
  for (const r of data.rows || []) {
    const cat = (data.meta?.cats || [])[r.c]; if (!r || !r.n || !(r.p > 0) || !want.has(cat)) continue;
    const f = CF.parse({ n: r.n, cat }); if (!f) continue;
    const k = photoKey(r.n), v = CLS[h6(String(r.n))], code = v && CODES.has(v[0]) ? v[0] : ''; if (DIMS[k]) Object.assign(f, DIMS[k]);
    const sl = CF.SLOTS.map(s => s.id).filter(id => CF.inSlot(id, f, code)); if (!sl.length) continue;
    parts.push({ k, n: clean(r.n) + (f.hid ? ' б/у' : ''), p: r.p, st: r.st ? 1 : 0, s: sl, f });
  }
  write('data/parts.json', JSON.stringify({ at: data.meta?.at || '', items: parts }));
  console.log('Комплектующих для ИИ-консультанта:', parts.length);
}
// для ИИ-консультанта: ноутбуки с разобранными характеристиками
{
  const nbs = [];
  for (const x of items) {
    if (x.cat !== 'Ноутбуки') continue;
    const f = nbParse(x.raw); if (!isLaptop(x.raw, f)) continue;
    nbs.push({ k: photoKey(x.raw), n: x.n, p: x.p, st: x.st ? 1 : 0, u: pUrl(x), f });
  }
  write('data/laptops.json', JSON.stringify({ at: data.meta?.at || '', items: nbs }));
  console.log('Ноутбуков для ИИ-консультанта:', nbs.length);
}
// для ИИ-консультанта: всё, что докупают к компьютеру (ИБП, мониторы, периферия, сеть, кресла, Windows…)
{
  const EX = /^(ups\.(ups|stab)|mon\.|per\.|chair\.|soft\.|net\.(rtr|nic|ap|sw|cab)|acc\.(pwr|vid|hub)|disk\.(ext|usb)|off\.(prn|proj|scan))/;
  const ex = [];
  // товар ещё не разложен сортировщиком — вид по категории и названию
  const guess = x => { const n = String(x.raw).toLowerCase(), c = x.cat;
    if (/ибп|стабилиз|инвертор/i.test(c)) return /стабилиз/.test(n) ? 'ups.stab' : /инвертор|солнеч/.test(n) ? 'ups.inv' : /аккумулятор|акб\b/.test(n) && !/ибп|ups|бесперебо/.test(n) ? 'ups.bat' : /ибп|ups|бесперебо/.test(n) ? 'ups.ups' : '';
    if (/монитор/i.test(c)) { const m = n.match(/(\d{2})(?:[.,]\d)?\s?(?:"|”|''|дюйм|inch)/); const i = m ? +m[1] : 0; return /кронштейн|подставк/.test(n) ? 'mon.arm' : i >= 30 ? 'mon.32' : i >= 26 ? 'mon.27' : i >= 23 ? 'mon.24' : i ? 'mon.22' : ''; }
    if (/периферия/i.test(c)) return /комплект|набор/.test(n) && /клав/.test(n) ? 'per.set' : /мыш/.test(n) ? 'per.mouse' : /клавиатур/.test(n) ? 'per.kb' : /наушник|гарнитур/.test(n) ? 'per.head' : /колонк|акустик|саундбар/.test(n) ? 'per.spk' : /веб|webcam/.test(n) ? 'per.cam' : /коврик/.test(n) ? 'per.pad' : /микрофон/.test(n) ? 'per.mic' : /геймпад|джойстик|руль/.test(n) ? 'per.game' : '';
    if (/кресл/i.test(c)) return /стол/.test(n) ? 'chair.desk' : /игров|gaming/.test(n) ? 'chair.game' : 'chair.office';
    if (/программ/i.test(c)) return /антивирус|kaspersky|eset/.test(n) ? 'soft.av' : 'soft.os';
    if (/сетев/i.test(c)) return /роутер|маршрутизатор|router|mesh/.test(n) ? 'net.rtr' : /коммутатор|свитч|switch/.test(n) ? 'net.sw' : /патч-?корд|кабель|utp|ftp/.test(n) ? 'net.cab' : /точка доступа/.test(n) ? 'net.ap' : /адаптер/.test(n) && /wi-?fi|сетев/.test(n) ? 'net.nic' : '';
    return ''; };
  for (const x of items) {
    const code = x.code || guess(x);
    if (!code || !EX.test(code)) continue;
    const [c, sub] = CODES.get(code) || [x.cat, x.sub];
    ex.push({ k: photoKey(x.raw), n: x.n + (HIDEW.BC_PM(x.raw, x.p) ? ' (цена за 1 метр)' : HIDEW.BC_PU(x.raw) ? ' (цена за 1 штуку)' : ''), p: x.p, st: x.st ? 1 : 0, u: pUrl(x), c: code, g: sub || c });
  }
  write('data/extras.json', JSON.stringify({ at: data.meta?.at || '', items: ex }));
  console.log('Прочих товаров для ИИ-консультанта:', ex.length);
}
// строка поиска на главной (search.js): [название, цена, раздел, подгруппа, ключ, в наличии, фото, адрес — если не как обычно]
{
  const S = [...new Set(items.map(x => x.sub))], PCN = CATS.length;
  const rows = items.map(x => { const r = [x.n, x.p, x.c, S.indexOf(x.sub), h6(String(x.raw)), x.st ? 1 : 0, x.img || 0]; if (slug(x.n) + '-' + r[4] !== x.s) r.push(pUrl(x)); return r; });
  for (const x of (data.pcs || [])) if (x && x.sn && x.p > 0) rows.push([`${x.n}: ${x.cfg || ''}`.slice(0, 220), x.p, PCN, -1, '', 1, x.th ? `pc/${encodeURIComponent(x.sn)}.jpg` : 0, `pc/${encodeURIComponent(x.sn)}.html`]);
  write('data/search.json', JSON.stringify({ c: [...CATS, 'Готовые компьютеры'], s: S, i: rows }));
}
write('img/catalog.json', JSON.stringify(Object.fromEntries(items.filter(x => x.img).map(x => [photoKey(x.raw), x.img]))));
// Одна категория, один бренд, общий редкий код модели (i5-14400f, ds-2cd1023g2-liu…), тот же объём памяти и цвет,
// цены отличаются не больше чем на 25%. Главной страницей группы считается товар в наличии, иначе самый дешёвый;
// остальные указывают на неё через canonical и не попадают в карту сайта — Google не видит дублей.
let dupN = 0; for (const x of items) if (x.main && x.main !== x) dupN++;

// ---------- короткий понятный заголовок для поиска ----------
// ---------- текст для главных категорий ----------
const CAT_TEXT = {
  'Процессоры': 'Процессоры Intel и AMD для игровых, офисных и рабочих компьютеров. Главное при сборке — совпадение сокета процессора и материнской платы: LGA1700 и LGA1851 у Intel, AM4 и AM5 у AMD. Модели с буквой F в названии (например, i5-14400F) без встроенной графики — им нужна видеокарта. Box — в коробке, обычно с кулером, Tray — без коробки и, как правило, дешевле.',
  'Видеокарты': 'Видеокарты NVIDIA GeForce, AMD Radeon и Intel Arc для игр и работы. Для игр в Full HD обычно хватает карт уровня RTX 5060 или RX 7600, для 2K и 4K нужны модели старше. Перед покупкой проверьте, хватит ли мощности блока питания и поместится ли карта по длине в корпус.',
  'Материнские платы': 'Материнские платы для Intel (LGA1700, LGA1851) и AMD (AM4, AM5). Плату выбирают под сокет процессора и тип памяти: DDR4 и DDR5 не взаимозаменяемы. Формат mATX подходит для большинства корпусов, ATX — для полноразмерных.',
  'Оперативная память': 'Оперативная память DDR4 и DDR5 для компьютеров (DIMM) и ноутбуков (SODIMM). Тип памяти должен совпадать с материнской платой. Для игр сейчас оптимально 16–32 ГБ, лучше двумя модулями — так память работает в двухканальном режиме.',
  'Накопители': 'SSD M.2 NVMe и SATA, жёсткие диски HDD и флешки. NVMe-накопители в разы быстрее SATA и ставятся в слот M.2 на материнской плате. HDD подходят для хранения больших архивов и для видеонаблюдения. Под систему лучше брать SSD от 500 ГБ.',
  'Блоки питания': 'Блоки питания для компьютеров, адаптеры для ноутбуков и техники. Для игрового ПК берите запас мощности 20–30% к потреблению системы и сертификат 80 PLUS Bronze или выше. Нужная мощность зависит в основном от видеокарты.',
  'Корпуса': 'Корпуса ATX, mATX и Mini-ITX. Перед покупкой проверьте, какой формат материнской платы поддерживает корпус, максимальную длину видеокарты и высоту процессорного кулера. Большинство корпусов продаются без блока питания.',
  'Охлаждение': 'Кулеры для процессоров, системы водяного охлаждения и корпусные вентиляторы. Смотрите на поддержку сокета и TDP: кулер должен отводить не меньше тепла, чем выделяет процессор. Башенный кулер — недорогое и надёжное решение, водяное охлаждение — для мощных процессоров.',
  'Ноутбуки': 'Ноутбуки для учёбы, работы и игр. Для офиса достаточно процессора Core i3/i5 или Ryzen 3/5 и 8–16 ГБ памяти, для игр нужна дискретная видеокарта RTX. Многие модели есть в нескольких вариантах памяти и SSD — цена указана для каждого.',
  'Мониторы': 'Мониторы для офиса и игр. Для игр выбирайте частоту от 144 Гц, для работы с текстом и таблицами удобны 27 дюймов и разрешение 2K. Матрица IPS даёт лучшие цвета и углы обзора, VA — более глубокий чёрный.',
  'Оргтехника и расходники': 'Принтеры, МФУ, сканеры, картриджи, тонеры и чернила. Подбирая картридж, сверяйтесь с моделью принтера — совместимые модели указаны в названии товара.',
  'Сетевое оборудование': 'Wi-Fi роутеры, коммутаторы, точки доступа, сетевые кабели и шкафы — для квартиры, офиса и склада.',
  'Периферия': 'Клавиатуры, мыши, наушники, колонки, веб-камеры и игровые аксессуары.',
  'Видеонаблюдение и безопасность': 'IP-камеры, видеорегистраторы, домофоны, контроль доступа и сигнализации для дома, офиса и склада.',
  'Стабилизаторы, ИБП, инверторы': 'Источники бесперебойного питания, стабилизаторы, инверторы и аккумуляторы. ИБП защищает компьютер при отключениях света и даёт время сохранить работу.',
  'Компьютеры и моноблоки': 'Готовые системные блоки, мини-ПК и моноблоки для дома и офиса. Моноблок занимает меньше места и уже включает монитор, системный блок проще модернизировать. Собрать компьютер под свою задачу можно в нашем конфигураторе — сборка бесплатно.',
  'Кабели и аксессуары': 'Кабели HDMI, DisplayPort, USB и питания, переходники, удлинители, сетевые фильтры и мелкие аксессуары для компьютера и техники. Перед покупкой проверьте разъёмы с обеих сторон и нужную длину.',
  'Телевизоры и интерактивные панели': 'Телевизоры и интерактивные панели для дома, офиса и учебных классов. Для комнаты обычно выбирают диагональ 43–55 дюймов, для переговорных и классов — интерактивные панели с сенсорным экраном.',
  'Кресла и столы': 'Компьютерные и игровые кресла, столы для дома и офиса. Обращайте внимание на допустимую нагрузку, регулировку высоты и подлокотников, а для стола — на ширину и глубину столешницы под монитор и клавиатуру.',
  'Инструменты': 'Инструменты для сборки, ремонта и монтажа: отвёртки, кримперы для обжима сетевого кабеля, тестеры, паяльное оборудование и другое.',
  'Расходные материалы': 'Термопаста, батарейки, бумага, чистящие средства и другие расходные материалы для компьютера и офисной техники.',
  'Бытовая техника': 'Бытовая техника и электроника для дома и офиса. Наличие и точную цену уточните при заказе — часть товаров привозим под заказ за 3–4 часа.',
  'Программное обеспечение': 'Лицензионное программное обеспечение: операционные системы, офисные пакеты, антивирусы. Подскажем, какая версия подойдёт под ваш компьютер.',
  'Запчасти для телевизоров': 'Запчасти и аксессуары для телевизоров: платы, кронштейны, разъёмы.'
};
function catFacts(list) {
  const min = Math.min(...list.map(x => x.p)), max = Math.max(...list.map(x => x.p)), st = list.filter(x => x.st).length;
  const bc = {}; for (const x of list) { const b = brandOf(x.raw); if (b) bc[b] = (bc[b] || 0) + 1; }
  const top = Object.entries(bc).sort((a, b) => b[1] - a[1]).slice(0, 6).map(e => e[0]);
  return `Сейчас в разделе ${NF.format(list.length)} товаров, цены от ${money(min)} до ${money(max)}${st ? `, ${st} — в наличии в магазине` : ''}.${top.length > 1 ? ' Популярные бренды: ' + top.join(', ') + '.' : ''}`;
}

// группы для «похожих»
const groups = new Map();
for (const x of items) { const k = x.c + '|' + x.sub; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(x); }
for (const g of groups.values()) g.sort((a, b) => a.p - b.p);

// кабель в бухтах: цена за метр (правило BC_PM в hide.js)
const PM = x => HIDEW.BC_PM(x.raw, x.p), unit = x => HIDEW.BC_UNIT(x.raw, x.p), price = x => money(x.p) + (unit(x) ? ' ' + unit(x) : '');
const waBuy = x => `https://wa.me/${WA}?text=` + encodeURIComponent(`Здравствуйте! Хочу заказать с сайта: ${x.n} — ${price(x)}. Есть в наличии?`);
const rowHtml = x => `<a class="g-item${x.img ? ' has-th' : ''}" href="${pUrl(x)}">${x.img ? `<img class="g-th" src="${x.img}" alt="" loading="lazy" width="56" height="56">` : ''}<span class="g-n">${esc(x.n)}${x.st ? ' ' + STOCK : ''}</span><b class="g-p">${money(x.p)}${unit(x) ? `<small style="font:500 12.5px var(--f-body);opacity:.75"> ${unit(x)}</small>` : ''}</b></a>`;

const SM_CORE = new Set(['Процессоры', 'Материнские платы', 'Оперативная память', 'Видеокарты', 'Накопители', 'Блоки питания', 'Охлаждение', 'Корпуса', 'Мониторы', 'Ноутбуки', 'Компьютеры и моноблоки']);
// ---------- характеристики и совместимость на страницах товаров (разбор названия, как в конфигураторе) ----------
const CFv = (() => { const ctx = { console }; vm.createContext(ctx); vm.runInContext(fs.readFileSync(path.join(ROOT, 'cfg-lib.js'), 'utf8'), ctx); return ctx.CFG; })();
const FX = new Map();
for (const x of items) { try { const f = CFv.parse({ n: x.raw, cat: x.cat }); if (f && !f.disc) FX.set(x, f); } catch (e) {} }
const UP = s => String(s || '').toUpperCase();
function specRows(x) {
  const f = FX.get(x), R = [], add = (n, v) => { if (v !== '' && v != null && v !== 0) R.push([n, String(v)]); };
  if (x.cs) { if (f && f.psuW) add('Блок питания в комплекте', f.psuW + ' Вт'); for (const [n, v] of rowsOf(x.cs)) add(n, v); if (R.length) return R; }
  if (f) switch (f.slot) {
    case 'cpu': add('Сокет', f.socket); if (f.igpu != null) add('Встроенная графика', f.igpu ? 'есть' : 'нет — нужна видеокарта');
      if (f.needCooler != null && !f.used) add('Кулер в комплекте', f.needCooler ? 'нет' : 'есть'); break;
    case 'mb': add('Сокет', f.socket); add('Чипсет', UP(f.chipset)); add('Тип памяти', f.ddr); add('Форм-фактор', f.ff); add('Слотов памяти', f.ramSlots);
      if (f.m2 === 'yes') add('Слот M.2 для SSD', f.m2n > 1 ? 'есть, ' + f.m2n + ' шт.' : 'есть'); else if (f.m2 === 'no') add('Слот M.2 для SSD', 'нет'); break;
    case 'ram': add('Тип', f.ddr); add('Объём', f.sticks > 1 ? `${f.gb} ГБ (${f.sticks} × ${f.gb / f.sticks} ГБ)` : f.gb + ' ГБ'); if (f.mhz) add('Частота', f.mhz + ' МГц'); break;
    case 'gpu': { add('Графический чип', f.chip); const l = String(x.raw).toLowerCase(), vm2 = l.match(/(\d{1,2})\s?gb/), mt = l.match(/g?ddr\s?(\d)x?/); add('Видеопамять', vm2 ? vm2[1] + ' ГБ' + (mt ? ' ' + UP(mt[0]).replace(/\s/g, '') : '') : ''); break; }
    case 'disk': add('Тип', f.type === 'NVMe' ? 'SSD M.2 NVMe' : f.type === 'SATA' ? 'SSD SATA' : f.type === 'HDD' ? 'Жёсткий диск HDD' : f.type); add('Объём', f.gb >= 1000 ? (f.gb / 1000) + ' ТБ' : f.gb ? f.gb + ' ГБ' : ''); break;
    case 'psu': add('Мощность', f.w ? f.w + ' Вт' : ''); add('Сертификат', f.cert ? '80 PLUS ' + f.cert.replace(/^80\s?plus\s?/i, '').replace(/^./, c => c.toUpperCase()) : ''); add('Модульные кабели', f.modular ? 'да' : ''); add('Формат', f.sfx ? 'SFX (компактный)' : ''); break;
    case 'case': add('Материнские платы до', f.ff); add('Блок питания в комплекте', f.psuW ? f.psuW + ' Вт' : ''); break;
    case 'cooler': add('Тип', f.aio ? 'Водяное охлаждение' + (f.rad ? ` ${f.rad} мм` : '') : 'Воздушный кулер'); add('Отводит тепла', f.tdp ? 'до ' + f.tdp + ' Вт' : ''); add('Сокеты', (f.socks || []).join(', ')); break;
    case 'mon': add('Диагональ', f.inch ? f.inch + '″' : ''); add('Частота обновления', f.hz ? f.hz + ' Гц' : ''); add('Разрешение', f.res); break;
  }
  if (!f && x.cat === 'Ноутбуки') { const n = nbParse(x.raw); if (n && isLaptop(x.raw, n)) { add('Процессор', n.cpu); add('Видеокарта', n.gpu || 'встроенная'); add('Оперативная память', n.ram ? n.ram + ' ГБ' : ''); add('SSD', n.ssd ? (n.ssd >= 1000 ? n.ssd / 1000 + ' ТБ' : n.ssd + ' ГБ') : ''); add('Экран', n.inch ? n.inch + '″' + (n.hz > 60 ? ', ' + n.hz + ' Гц' : '') + (n.oled ? ', OLED' : '') : ''); } }
  return R.filter(r => r[1] && !/undefined|NaN/.test(r[1]));
}
const pick = (pred, k) => items.filter(y => { const g = FX.get(y); return g && !g.used && pred(y, g); }).sort((a, b) => (b.st - a.st) || a.p - b.p).slice(0, k);
function compat(x) {
  const f = FX.get(x); if (!f || f.used) return [];
  const B = (slot, g, b) => !CFv.blocks(slot, g, b);
  if (f.slot === 'cpu') return [[`Подходящие материнские платы (${f.socket})`, pick((y, g) => g.slot === 'mb' && B('mb', g, { cpu: { f } }), 6)]];
  if (f.slot === 'mb') return [[`Подходящие процессоры (${f.socket})`, pick((y, g) => g.slot === 'cpu' && B('mb', f, { cpu: { f: g } }), 6)], [`Подходящая оперативная память (${f.ddr || ''})`, pick((y, g) => g.slot === 'ram' && B('ram', g, { mb: { f } }), 4)]];
  if (f.slot === 'ram') return [['Материнские платы под эту память', pick((y, g) => g.slot === 'mb' && B('ram', f, { mb: { f: g } }), 6)]];
  return [];
}
const caseKitHtml = x => { if (!x.cs) return ''; const k = caseKit(x.cs, x.raw, x.shot, (FX.get(x) || {}).psuW); return `<p class="g-kit"><b>В комплекте:</b> ${esc(k.box)}${k.ex ? `<br><b>На фото для примера, в комплект не входят:</b> ${esc(k.ex)}` : ''}</p>`; };
const specHtml = (R, note) => R.length ? `<section class="g-sec"><h2 class="spec-h">Характеристики</h2><table class="g-spec"><tbody>${R.map(([n, v]) => `<tr><th>${esc(n)}</th><td>${esc(v)}</td></tr>`).join('')}</tbody></table><p class="g-spec-n">${esc(note || 'Определены по названию товара у поставщика — точную комплектацию подтвердим при заказе.')}</p></section>` : '';
const compatHtml = L => L.filter(([, a]) => a.length).map(([t, a]) => `<section class="g-sec"><h2 class="spec-h">${esc(t)}</h2><div class="g-list">${a.map(rowHtml).join('')}</div></section>`).join('');

// ---------- комплекты резервного питания: инвертор + аккумулятор (страница rezervnoe-pitanie.html) ----------
// Цена комплекта = сумма текущих цен деталей в каталоге; если детали нет в прайсах — комплект не показывается.
// w — мощность инвертора, Вт; wh — сколько энергии реально отдаёт аккумулятор (AGM 100 А·ч ≈ 650 Вт·ч с учётом
// глубины разряда и КПД инвертора, LiFePO4 200 А·ч ≈ 2000 Вт·ч) — для калькулятора времени работы.
const KIT_PARTS = { inv600: /SIGMA\s*XL-600\b/i, inv1000: /SIGMA\s*XL-1000\b/i, agm100: /OT100-12\b/i, vmh12: /VMH1\.2k\b/i, lfp200: /LFP12-200\b/i };
const kitPart = {};
for (const [k, re] of Object.entries(KIT_PARTS)) { const c = items.filter(x => re.test(x.raw) && (!x.main || x.main === x)).sort((a, b) => (b.st - a.st) || a.p - b.p)[0]; if (c) kitPart[k] = c; }
const KITS = [
  { id: 'base', name: 'Базовый', label: 'SIGMA XL-600 (360 Вт) + AGM Outdo 100 А·ч', parts: ['inv600', 'agm100'], w: 360, wh: 650, kind: 'AGM-аккумулятор 100 А·ч',
    facts: [['до 8 ч', 'роутер, ноутбук и свет'], ['4–6 ч', 'то же + телевизор'], ['≈ 20 ч', 'только роутер и свет']] },
  { id: 'power', name: 'Мощный', label: 'SIGMA XL-1000 (800 Вт) + AGM Outdo 100 А·ч', parts: ['inv1000', 'agm100'], w: 800, wh: 650, kind: 'AGM-аккумулятор 100 А·ч',
    facts: [['2–3 ч', 'офисный ПК с монитором'], ['≈ 1,5 ч', 'игровой ПК'], ['5–7 ч', 'газовый котёл с насосом']] },
  { id: 'lfp', name: 'Литий', label: 'VMH1.2k (1200 Вт) + LiFePO4 200 А·ч', parts: ['vmh12', 'lfp200'], w: 1200, wh: 2000, kind: 'литиевая батарея LiFePO4 200 А·ч',
    facts: [['10–14 ч', 'роутер, ноутбук, свет и телевизор'], ['× 3', 'запас энергии против AGM 100 А·ч'], ['в разы', 'дольше срок службы батареи']] },
].filter(k => k.parts.every(p => kitPart[p])).map(k => ({ ...k, items: k.parts.map(p => kitPart[p]), total: k.parts.reduce((t, p) => t + kitPart[p].p, 0) }));
write('data/kits.json', JSON.stringify(KITS.map(k => ({ name: k.name, label: k.label, w: k.w, wh: k.wh, total: k.total })))); // для ИИ-консультанта: работа без света
const kitOf = new Map(); for (const k of KITS) for (const x of k.items) { if (!kitOf.has(x)) kitOf.set(x, []); kitOf.get(x).push(k); }
// ---------- рассрочка: банки и сроки назвал владелец 26.12.2026; цену в рассрочку подтверждает менеджер ----------
const WAR_URL = 'garantiya-dostavka.html';
const INST_URL = 'rassrochka.html', INST_MIN = 5000;
const INST = [
  { n: 'Pay,Da!', bank: 'Optima Bank', m: [3, 6], how: 'Оформляется в приложении Optima24, оплата по QR-коду в магазине.' },
  { n: 'Тумар', bank: 'Bakai Bank', m: [6], how: 'Карта рассрочки Бакай Банка: оплата картой или по QR-коду.' },
  { n: 'Zero', bank: 'Айыл Банк', m: [3, 6], how: 'Оформляется в приложении ZERO, для регистрации нужен паспорт.' }];
const instMon = m => (m.length > 1 ? m.slice(0, -1).join(', ') + ' или ' : '') + m[m.length - 1] + ' месяцев';
const instShort = INST.map(b => `${b.n} ${b.m.length > 1 ? b.m[0] + '–' + b.m[b.m.length - 1] : b.m[0]} мес.`).join(', ');
// проценты у банков разные, поэтому цену и платёж называет только менеджер (решение владельца 26.12.2026)
const instLine = (p, n) => p >= INST_MIN ? `<p class="g-more" style="margin:0;line-height:1.6"><a href="${INST_URL}"><b>Можно в рассрочку</b></a>: ${instShort} <a style="white-space:nowrap" target="_blank" rel="noopener" href="${esc('https://wa.me/996707198806?text=' + encodeURIComponent(`Здравствуйте! Хочу купить в рассрочку: ${short(n, 140)}, цена на сайте ${money(p)}. Какие условия?`))}">Узнать условия у менеджера →</a></p>` : '';
{
  const C = [['Главная', ''], ['Рассрочка', INST_URL]], wa = 'https://wa.me/996707198806?text=' + encodeURIComponent('Здравствуйте! Хочу купить в рассрочку: ');
  const faq = [
    ['На какой срок можно взять рассрочку?', INST.map(b => `${b.n} (${b.bank}) — ${instMon(b.m)}`).join('; ') + '.'],
    ['Что можно купить в рассрочку?', 'Готовый компьютер, сборку из конфигуратора, ноутбук, комплектующие и другую технику из каталога.'],
    ['Какие условия рассрочки?', 'У каждого банка и срока они свои, поэтому условия подскажет менеджер. Напишите в WhatsApp +996 707 198 806, какой товар выбрали и на какой срок.'],
    ['Кто одобряет рассрочку?', 'Банк. Он рассматривает заявку и устанавливает лимит. Если один банк отказал, можно попробовать другой.'],
    ['Нужно ли приезжать в магазин?', 'Лимит можно оформить заранее в приложении банка. Купить и забрать товар — в магазине: Бишкек, ул. Сыдыкова 178, Пн–Сб 8:00–18:00, обед 13:00–14:00.']];
  const body = `<main><section class="cat-head" style="background:var(--dark);color:var(--paper);padding:40px 0"><div class="wrap">${crumbs(C)}
    <h1 style="font-family:var(--f-display);font-weight:700;font-size:clamp(28px,4.4vw,48px);line-height:1.1;max-width:900px;margin-top:14px">Компьютеры и техника в рассрочку в Бишкеке</h1>
    <p class="lead" style="margin:14px 0 0;color:var(--dmuted);max-width:640px">Работаем с тремя банками. Выберите товар, а менеджер расскажет условия и поможет оформить.</p>
    <div class="row" style="margin-top:22px;gap:10px;flex-wrap:wrap"><a class="btn btn-accent btn-lg" target="_blank" rel="noopener" href="${wa}">Спросить про рассрочку в WhatsApp</a><a class="btn btn-line btn-lg" href="tel:+996707198806">Позвонить</a></div></div></section>
<section class="sec"><div class="wrap">
  <div class="sec-head"><h2 class="h2">Банки и сроки</h2></div>
  <div class="grid">${INST.map(b => `<div class="card tier"><div class="kick">${esc(b.bank)}</div><h3 style="font-family:var(--f-display);font-size:30px;margin:6px 0 4px">${esc(b.n)}</h3><p style="font-size:20px;font-weight:700;margin:0 0 10px">${instMon(b.m)}</p><p style="margin:0">${esc(b.how)}</p></div>`).join('')}</div>
</div></section>
<section class="sec alt"><div class="wrap">
  <div class="sec-head"><h2 class="h2">Как купить в рассрочку</h2></div>
  <ol class="steps-big">
    <li><b>Выберите товар</b><span><a href="builds.html">Готовый ПК</a>, <a href="configurator.html">своя сборка</a> или любая техника из <a href="catalog.html">каталога</a>.</span></li>
    <li><b>Напишите менеджеру</b><span>Какой товар и на какой срок. Он расскажет условия.</span></li>
    <li><b>Получите одобрение банка</b><span>Заявка подаётся в приложении банка.</span></li>
    <li><b>Заберите покупку</b><span>В магазине на Сыдыкова 178.</span></li>
  </ol>
</div></section>
<section class="sec"><div class="wrap">
  <div class="sec-head"><h2 class="h2">Частые вопросы</h2></div>
  <div class="faq">${faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}</div>
  <p style="margin-top:24px;color:var(--muted)">Рассрочку предоставляет банк, решение и лимит — за банком.</p>
</div></section></main>`;
  write(INST_URL, page({ url: INST_URL, ky: true, title: 'Компьютер в рассрочку в Бишкеке: Pay,Da!, Тумар, Zero | Bestcomp',
    desc: 'Компьютеры, ноутбуки и комплектующие в рассрочку на 3 или 6 месяцев: Pay,Da! (Optima Bank), Тумар (Bakai Bank), Zero (Айыл Банк). Магазин Bestcomp, Бишкек, ул. Сыдыкова 178.',
    body, ld: [crumbLd(C), { '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) }] }));
  urls.push([INST_URL, 0.8]);
}
// ---------- гарантия и доставка: сроки и курьерские службы назвал владелец 26.12.2026; про доставку по Бишкеку пока не пишем ----------
{
  const C = [['Главная', ''], ['Гарантия и доставка', WAR_URL]], wa = 'https://wa.me/996707198806?text=' + encodeURIComponent('Здравствуйте! Вопрос по гарантии или доставке: ');
  const W = [
    ['Комплектующие, мониторы, ноутбуки и готовые ПК', '12 месяцев', 'Кроме товаров, где указан другой срок. Он написан на странице товара: на часть мониторов, например, 36 месяцев.'],
    ['Б/у видеокарты', 'от 1 месяца', 'Проверяем перед продажей. Точный срок по выбранной карте скажет менеджер.'],
    ['ИБП, инверторы, стабилизаторы', 'от 6 месяцев', 'Точный срок зависит от модели.'],
    ['Клавиатуры, мыши, наушники, колонки, охлаждение', 'по модели', 'Срок у каждой модели свой. Он написан на странице товара, или уточните у менеджера.']];
  const faq = [
    ['Какая гарантия на комплектующие и готовые компьютеры?', '12 месяцев, кроме товаров, где указан другой срок. Срок написан на странице товара.'],
    ['Бывает ли гарантия больше года?', 'Да. На часть мониторов, камер видеонаблюдения, сетевого оборудования и водяного охлаждения — 24 или 36 месяцев. Срок смотрите на странице товара.'],
    ['Есть ли гарантия на б/у видеокарты?', 'Да, от 1 месяца. Карту проверяем перед продажей, точный срок скажет менеджер.'],
    ['Что нужно, чтобы обратиться по гарантии?', 'Сам товар. Все продажи есть в нашей базе, поэтому чек искать не нужно. Напишите в WhatsApp +996 707 198 806 или приходите в магазин: Бишкек, ул. Сыдыкова 178.'],
    ['Отправляете ли вы в регионы?', 'Да, через курьерские службы «Ылдам Экспресс» и Amanat Road.'],
    ['Сколько стоит доставка в регион?', 'Напишите менеджеру город и товар, он подскажет стоимость и срок.']];
  const body = `<main><section class="cat-head" style="background:var(--dark);color:var(--paper);padding:40px 0"><div class="wrap">${crumbs(C)}
    <h1 style="font-family:var(--f-display);font-weight:700;font-size:clamp(28px,4.4vw,48px);line-height:1.1;max-width:900px;margin-top:14px">Гарантия и доставка</h1>
    <p class="lead" style="margin:14px 0 0;color:var(--dmuted);max-width:640px">На комплектующие, мониторы, ноутбуки и готовые ПК — 12 месяцев. В регионы отправляем курьерской службой.</p>
    <div class="row" style="margin-top:22px;gap:10px;flex-wrap:wrap"><a class="btn btn-accent btn-lg" target="_blank" rel="noopener" href="${wa}">Спросить в WhatsApp</a><a class="btn btn-line btn-lg" href="tel:+996707198806">Позвонить</a></div></div></section>
<section class="sec" id="garantiya"><div class="wrap">
  <div class="sec-head"><h2 class="h2">Сроки гарантии</h2></div>
  <div class="grid">${W.map(([n, t, d]) => `<div class="card tier"><p style="font-size:17px;font-weight:700;margin:0 0 6px">${esc(n)}</p><h3 style="font-family:var(--f-display);font-size:26px;margin:0 0 10px">${esc(t)}</h3><p style="margin:0">${esc(d)}</p></div>`).join('')}</div>
</div></section>
<section class="sec alt"><div class="wrap">
  <div class="sec-head"><h2 class="h2">Если товар сломался</h2></div>
  <ol class="steps-big">
    <li><b>Напишите менеджеру</b><span>Что купили и что случилось. WhatsApp <a target="_blank" rel="noopener" href="${wa}">+996 707 198 806</a>.</span></li>
    <li><b>Мы найдём покупку в базе</b><span>Чек искать не нужно. Назовите имя или телефон либо серийный номер товара.</span></li>
    <li><b>Принесите товар в магазин</b><span>Бишкек, ул. Сыдыкова 178, Пн–Сб 8:00–18:00, обед 13:00–14:00. Если вы в другом городе, сначала напишите менеджеру.</span></li>
  </ol>
  <p style="margin-top:24px;max-width:760px"><b>Гарантия не действует</b>, если есть механические повреждения, следы вскрытия или жидкости, сорваны пломбы и гарантийные наклейки, товар повреждён скачком напряжения либо его неправильно установили или использовали. На расходные материалы гарантии нет.</p>
</div></section>
<section class="sec" id="dostavka"><div class="wrap">
  <div class="sec-head"><h2 class="h2">Доставка в регионы</h2></div>
  <p style="max-width:760px;font-size:18px;margin:0 0 20px">Отправляем по Кыргызстану через курьерские службы <b>«Ылдам Экспресс»</b> и <b>Amanat Road</b>.</p>
  <ol class="steps-big">
    <li><b>Выберите товар</b><span><a href="builds.html">Готовый ПК</a>, <a href="configurator.html">своя сборка</a> или любая техника из <a href="catalog.html">каталога</a>.</span></li>
    <li><b>Напишите менеджеру свой город</b><span>Он подскажет стоимость и срок доставки.</span></li>
    <li><b>Получите посылку</b><span>Мы передадим заказ курьерской службе.</span></li>
  </ol>
</div></section>
<section class="sec alt"><div class="wrap">
  <div class="sec-head"><h2 class="h2">Частые вопросы</h2></div>
  <div class="faq">${faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}</div>
</div></section></main>`;
  write(WAR_URL, page({ url: WAR_URL, title: 'Гарантия и доставка по Кыргызстану | Bestcomp, Бишкек',
    desc: 'Гарантия 12 месяцев на комплектующие, мониторы, ноутбуки и готовые ПК, на б/у видеокарты — от 1 месяца. Отправка в регионы Кыргызстана курьерской службой. Магазин Bestcomp, Бишкек, ул. Сыдыкова 178.',
    body, ld: [crumbLd(C), { '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) }] }));
  urls.push([WAR_URL, 0.7]);
}
const KIT_URL = 'rezervnoe-pitanie.html', KIT_CAT = 'Стабилизаторы, ИБП, инверторы';
// картинка для ссылки в мессенджерах: с ценами, пока они совпадают с нарисованными, иначе вариант без цен
const KIT_IMG = SITE + (KITS.map(k => k.total).join() === '22760,25180,52210' ? '/rezerv-link.jpg' : '/rezerv-link0.jpg');
const kitMin = KITS.length ? Math.min(...KITS.map(k => k.total)) : 0;
const kitBanner = () => KITS.length ? `<a class="kit-ban" href="${KIT_URL}" style="display:flex;flex-wrap:wrap;gap:6px 18px;align-items:center;justify-content:space-between;text-decoration:none;background:var(--panel,var(--dark));color:var(--text,var(--paper));border:1.5px solid var(--a1,var(--accent));border-radius:14px;padding:16px 20px;margin:0 0 18px">
<span><b style="display:block;font-size:19px">Отключили свет? Готовые комплекты резервного питания</b><span style="color:var(--muted,var(--dmuted))">Инвертор + аккумулятор, переключается сам. Посчитайте, сколько проработает ваша техника.</span></span>
<span style="font-weight:800;font-size:18px;color:var(--a1,var(--accent));white-space:nowrap">от ${money(kitMin)} →</span></a>` : '';

for (const x of items) {
  const g = groups.get(x.c + '|' + x.sub) || [];
  const i = g.indexOf(x);
  const sim = g.filter(y => y !== x && !(x.twins || []).includes(y)).sort((a, b) => Math.abs(a.p - x.p) - Math.abs(b.p - x.p)).slice(0, 8).sort((a, b) => a.p - b.p);
  const C = [['Главная', ''], ['Каталог', 'catalog.html'], [x.cat, catUrl(x.c)], ...(x.sub ? [[x.sub, subUrl(x.c, x.sub)]] : []), [short(x.n, 60), pUrl(x)]];
  const SPEC = specRows(x), CMP = compat(x), spS = SPEC.slice(0, 3).map(([n, v]) => n + ': ' + v).join(', ');
  const title = `${shortName(x)} — купить в Бишкеке, цена ${price(x)}`;
  const desc = `${short(x.n, 110)}.${spS ? ' ' + spS + '.' : ''} Цена ${price(x)}. ${x.st ? 'В наличии в магазине' : 'Привезём в магазин за 3–4 часа'} — Bestcomp, Бишкек, ул. Сыдыкова 178.`;
  const br = brandOf(x.raw), WR = warranty(x);
  const prod = { '@type': 'Product', name: x.n, sku: 'BC-' + x.s.slice(-6).toUpperCase(), category: x.cat + (x.sub ? ' / ' + x.sub : ''),
    description: `${x.n}. Раздел: ${x.cat}${x.sub ? ' / ' + x.sub : ''}. ${x.st ? 'В наличии в магазине' : 'Под заказ: привезём в магазин за 3–4 часа'}. Bestcomp, Бишкек, ул. Сыдыкова 178.`,
    ...(br ? { brand: { '@type': 'Brand', name: br } } : {}),
    ...(SPEC.length ? { additionalProperty: SPEC.map(([n, v]) => ({ '@type': 'PropertyValue', name: n, value: v })) } : {}),
    ...(x.img ? { image: SITE + '/' + x.img } : {}),
    offers: { '@type': 'Offer', url: SITE + '/' + pUrl(x), priceCurrency: 'KGS', price: x.p, ...(PM(x) ? { priceSpecification: { '@type': 'UnitPriceSpecification', price: x.p, priceCurrency: 'KGS', unitCode: 'MTR', unitText: 'метр' } } : {}), availability: 'https://schema.org/' + (x.st ? 'InStock' : 'BackOrder'),
      itemCondition: 'https://schema.org/' + (used(x.raw) ? 'UsedCondition' : 'NewCondition'), seller: STORE, ...(WR.m ? { warranty: { '@type': 'WarrantyPromise', durationOfWarranty: { '@type': 'QuantitativeValue', value: WR.m, unitCode: 'MON' } } } : {}) } };
  const body = `<main class="wrap g-main">
  ${crumbs(C)}
  <div class="g-prod${x.img ? ' has-img' : ''}">
    ${x.img ? `<div class="g-pic"><div class="g-img"><img src="${x.img}" alt="${esc(shortName(x))}" width="800" height="800"></div>${caseKitHtml(x)}</div>` : ''}
    <div class="g-info">
      <div class="row" style="gap:8px">${x.st ? STOCK : '<span class="g-order">Под заказ · привезём за 3–4 часа</span>'}${used(x.raw) ? '<span class="g-used">Б/у или уценка</span>' : ''}</div>
      <h1>${esc(x.n)}</h1>
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap"><div class="pcd-price"${PM(x) ? ' data-pm' : ''}>${money(x.p)}${unit(x) ? ` <small style="font:600 16px var(--f-body)">${unit(x)}</small>` : ''}</div><button class="bc-sh" type="button" data-share="/${pUrl(x)}" data-share-t="${esc(x.n + ' — ' + price(x))}"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V3M8 7l4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>Поделиться</button></div>
      ${PM(x) ? '' : instLine(x.p, x.n)}
      <div class="row" id="buyRow"><a class="btn btn-accent btn-lg" target="_blank" rel="noopener" data-order="${esc(JSON.stringify({ items: [{ n: x.raw, p: x.p, q: 1, st: x.st ? 1 : 0 }], total: x.p }))}" href="${waBuy(x)}">Заказать в WhatsApp</a><button class="btn btn-dark btn-lg" id="toCart" data-n="${esc(x.raw)}" data-p="${x.p}">В корзину</button><a class="btn btn-line btn-lg" href="tel:+996707198806">Позвонить</a></div>
      <ul class="g-facts">
        <li>${x.st ? 'Есть у нас на складе — можно забрать сегодня.' : 'Привезём в магазин в течение 3–4 часов после оформления заказа.'}</li>
        <li>Забрать: Бишкек, ул. Сыдыкова 178 (между Киевской и Токтогула), Пн–Сб 8:00–18:00, обед 13:00–14:00.</li>
        <li>Гарантия: ${WR.t}. <a href="${WAR_URL}">Гарантия и доставка в регионы</a></li>
        <li>Цена обновлена ${ruDate(AT)}. Цены могут меняться — точную стоимость подтвердим при заказе.</li>
      </ul>
      <p class="g-more">Раздел: <a href="${catUrl(x.c)}">${esc(x.cat)}</a>${x.sub ? ` · <a href="${subUrl(x.c, x.sub)}">${esc(x.sub)}</a>` : ''}</p>
      ${(kitOf.get(x.main || x) || []).length ? `<p class="g-more">Входит в комплект резервного питания: ${kitOf.get(x.main || x).map(k => `<a href="${KIT_URL}#kit-${k.id}">«${esc(k.name)}» — ${money(k.total)}</a>`).join(', ')}</p>` : ''}
    </div>
  </div>
  ${specHtml(SPEC, x.cs && noteOf(x.cs))}
  ${compatHtml(CMP)}
  ${x.twins ? `<section class="g-sec"><h2 class="spec-h">Этот же товар у других поставщиков</h2><div class="g-list">${x.twins.filter(y => y !== x).map(rowHtml).join('')}</div></section>` : ''}
  ${sim.length ? `<section class="g-sec"><h2 class="spec-h">Похожие товары</h2><div class="g-list">${sim.map(rowHtml).join('')}</div></section>` : ''}
</main>
<script>
(function(){var b=document.getElementById('toCart');if(!b)return;var k='bc_cart',c={};try{c=JSON.parse(localStorage.getItem(k)||'{}')||{}}catch(e){}
  var n=b.dataset.n,p=+b.dataset.p,id=null;for(var i in c)if(c[i].n===n)id=i;
  var done=function(){b.outerHTML='<a class="btn btn-dark btn-lg" href="catalog.html">В корзине — оформить</a>'};if(id)done();
  b.onclick=function(){if(!id){id='x'+Date.now();c[id]={id:id,n:n,p:p,q:1}}try{localStorage.setItem(k,JSON.stringify(c))}catch(e){}done()}})();
</script>`;
  const canon = x.main && x.main !== x ? pUrl(x.main) : pUrl(x);
  write(pUrl(x), page({ url: pUrl(x), canon, title, desc, body, ld: [prod, crumbLd(C)], ...(x.img ? { og: SITE + '/' + x.img } : {}) }));
  // в карту сайта — основное: комплектующие, ноутбуки, мониторы, ПК; остальное только с фото или в наличии (страницы всё равно доступны по ссылкам)
  if (canon === pUrl(x) && (SM_CORE.has(x.cat) || x.img || x.st)) urls.push([pUrl(x), 0.5]);
}

// категории и подгруппы
const listPages = (base, title, h1, intro, list, C, chips, about = '') => {
  const n = Math.max(1, Math.ceil(list.length / PER));
  for (let k = 0; k < n; k++) {
    const url = base + (k ? `-${k + 1}` : '') + '.html';
    const part = list.slice(k * PER, (k + 1) * PER);
    const nav = n > 1 ? `<nav class="g-pages" aria-label="Страницы">${Array.from({ length: n }, (_, j) => j === k ? `<span aria-current="page">${j + 1}</span>` : `<a href="${base}${j ? '-' + (j + 1) : ''}.html">${j + 1}</a>`).join('')}</nav>` : '';
    const min = Math.min(...list.map(x => x.p));
    const body = `<section class="cat-head" style="background:var(--dark);color:var(--paper);padding:36px 0 30px"><div class="wrap">
    ${crumbs(C)}
    <h1 style="font-family:var(--f-display);font-weight:700;font-size:clamp(26px,4vw,42px);line-height:1.15;margin-top:10px">${esc(h1)}${k ? ` — страница ${k + 1}` : ''}</h1>
    <p style="margin:10px 0 0;color:var(--dmuted)">${esc(intro)}</p></div></section>
<main class="wrap g-main">
  ${chips || ''}
  ${!k && CATS.indexOf(KIT_CAT) >= 0 && base.startsWith(catUrl(CATS.indexOf(KIT_CAT)).replace(/\.html$/, '')) ? kitBanner() : ''}
  <div class="note"><span>Товары с пометкой «В наличии» есть у нас на складе. Остальное привезём в магазин на Сыдыкова 178 в течение 3–4 часов после заказа. <a href="catalog.html">Поиск по всему каталогу и корзина →</a></span></div>
  <div class="g-list">${part.map(rowHtml).join('')}</div>
  ${nav}
  ${about && !k ? `<div class="g-about">${about}</div>` : ''}
</main>`;
    const ld = [crumbLd(C), { '@type': 'ItemList', itemListElement: part.map((x, i) => ({ '@type': 'ListItem', position: k * PER + i + 1, url: SITE + '/' + pUrl(x), name: x.n })) }];
    write(url, page({ url, title: title + (k ? ` — страница ${k + 1}` : ''), desc: `${h1}: ${NF.format(list.length)} товаров, цены от ${money(min)}. Заказ с самовывозом из магазина Bestcomp, Бишкек, ул. Сыдыкова 178.`, body, ld }));
    if (!k) urls.push([url, 0.7]);
  }
};
const catLinks = [];
CATS.forEach((cat, c) => {
  const list = items.filter(x => x.c === c).sort((a, b) => (b.st - a.st) || a.p - b.p);
  if (!list.length) return;
  catLinks.push(`<a href="${catUrl(c)}">${esc(cat)} <span>${NF.format(list.length)}</span></a>`);
  const subsM = new Map(); for (const x of list) if (x.sub) subsM.set(x.sub, (subsM.get(x.sub) || 0) + 1);
  const ORD = TAX_ORD[cat] || SB.SUB_ORD[cat] || []; const rk = s => ORD.includes(s) ? ORD.indexOf(s) : 99;
  const subs = [...subsM].sort((a, b) => (a[0] === 'Другие') - (b[0] === 'Другие') || rk(a[0]) - rk(b[0]) || a[0].localeCompare(b[0], 'ru', { numeric: true }));
  const chips = cur => subs.length > 1 ? `<nav class="subs g-subs" aria-label="Подгруппы"><a href="${catUrl(c)}"${!cur ? ' aria-current="page"' : ''}>Все <span>${NF.format(list.length)}</span></a>${subs.map(([s, k]) => `<a href="${subUrl(c, s)}"${s === cur ? ' aria-current="page"' : ''}>${esc(s)} <span>${NF.format(k)}</span></a>`).join('')}</nav>` : '';
  const C = [['Главная', ''], ['Каталог', 'catalog.html'], [cat, catUrl(c)]];
  listPages(`c/${catSlug(c)}`, `${cat} — купить в Бишкеке, цены | Bestcomp`, `${cat} в Бишкеке`, `${NF.format(list.length)} товаров с ценами · обновлено ${ruDate(AT)}`, list, C, chips(''), `${CAT_TEXT[cat] ? `<p>${esc(CAT_TEXT[cat])}</p>` : ''}<p>${esc(catFacts(list))} Не знаете, что выбрать, — <a href="https://wa.me/${WA}" target="_blank" rel="noopener">напишите в WhatsApp</a>, подберём под задачу и бюджет.</p>`);
  if (subs.length > 1) for (const [s] of subs) {
    const sl = list.filter(x => x.sub === s);
    const nm = s === 'Другие' ? `${cat}: другие` : `${cat}: ${s}`;
    listPages(`c/${subSlug(c, s)}`, `${nm} — купить в Бишкеке, цены | Bestcomp`, nm, `${NF.format(sl.length)} товаров с ценами · обновлено ${ruDate(AT)}`, sl, [...C, [s, subUrl(c, s)]], chips(s), `<p>${esc(catFacts(sl))}</p>`);
  }
});

// готовые компьютеры
const pcSrc = fs.readFileSync(path.join(ROOT, 'pc.html'), 'utf8');
const kind = x => { const n = String(x.n || '').toLowerCase(); if (/офис|office/.test(n)) return 'Офисный'; if (/игров|gaming|gamer/.test(n)) return 'Игровой'; if (/рабоч|workstation|станци/.test(n)) return 'Рабочая станция';
  const t = (n + ' ' + (x.cfg || '') + ' ' + (x.parts || []).join(' ')).toLowerCase(); return /rtx|gtx\s?1[0-6]|rx\s?[5-9]\d{3}|arc a|arc b|игров|gaming/.test(t) ? 'Игровой' : /офис|office/.test(t) ? 'Офисный' : 'Компьютер'; };
const rkK = { 'Игровой': 0, 'Рабочая станция': 1, 'Компьютер': 2, 'Офисный': 3 };
const pcs = (data.pcs || []).filter(x => x && x.sn && x.p > 0).map((x, i) => ({ ...x, _i: i })).sort((a, b) => (rkK[kind(a)] ?? 2) - (rkK[kind(b)] ?? 2) || a._i - b._i);
const PH = '<div class="pc-ph" aria-hidden="true"><svg width="54" height="54" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="2" width="12" height="20" rx="2"/><circle cx="12" cy="16" r="2.5"/><path d="M9 6h6M9 9h6"/></svg></div>';
const pcData = (x, img) => { const o = {}; for (const [k, v] of Object.entries(x)) if (k !== 'th' && k !== '_i' && !(typeof v === 'string' && v.startsWith('data:'))) o[k] = v; if (img) o.img = '/pc/' + encodeURIComponent(x.sn) + '.jpg'; return o; };
// карточки рисует тот же pcs.js, что и на сайте; обложка — уже сохранённый файл
const pcWin = {}; vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'pcs.js'), 'utf8'), { window: pcWin });
const BCPC = pcWin.BCPC, pcV = x => ({ ...x, th: x.th ? `/pc/${encodeURIComponent(x.sn)}.jpg` : '' }), pcCard = x => BCPC.card(pcV(x));
for (const x of pcs) {
  const url = `pc/${x.sn}.html`;
  let img = '';
  if (x.th && /^data:image\/\w+;base64,/.test(x.th)) { write(`pc/${x.sn}.jpg`, Buffer.from(x.th.split(',')[1], 'base64')); img = `${SITE}/pc/${x.sn}.jpg`; }
  const parts = (x.parts || []).map(clean);
  const nm = BCPC.title(x), title = `${nm}${nm === x.n && x.cfg ? ' ' + short(x.cfg, 70) : ''} — купить в Бишкеке, ${money(x.p)}`;
  const desc = `${kind(x) === 'Компьютер' ? 'Готовый компьютер' : kind(x) + ' компьютер'} в наличии: ${short(x.cfg || parts.slice(0, 4).join(', '), 140)}. Цена ${money(x.p)}. Собран и протестирован в Bestcomp, Бишкек.`;
  const C = [['Главная', ''], ['Игровые и офисные ПК', 'builds.html'], [nm, url]];
  const ld = [{ '@type': 'Product', name: nm === x.n ? `${x.n} ${x.cfg || ''}`.trim() : nm, sku: x.sn, brand: { '@type': 'Brand', name: 'Bestcomp' }, ...(img ? { image: img } : {}), description: x.desc || x.cfg || '',
    offers: { '@type': 'Offer', url: SITE + '/' + url, priceCurrency: 'KGS', price: x.p, availability: 'https://schema.org/InStock', ...((x.parts || []).some(p => /б\/у|\bref\b/i.test(p)) ? {} : { itemCondition: 'https://schema.org/NewCondition' }), seller: STORE } }, crumbLd(C)];
  const pre = `<h1 style="font-family:var(--f-display);font-size:clamp(26px,3.6vw,38px);margin:12px 0 6px">${esc(nm)}</h1>${x.cfg ? `<p class="pc-cfg" style="font-size:18px">${esc(x.cfg)}</p>` : ''}<div class="pcd-price">${money(x.p)}</div>${instLine(x.p, 'готовый ПК ' + nm + ', S/N ' + x.sn)}<p class="g-more" style="margin:6px 0 0">Гарантия: ${x.w ? esc(String(x.w).replace(/\.$/, '')) : '12 месяцев'}${parts.some(p => /б\/у/i.test(p) || OLD_GPU.test(p)) ? ', на б/у видеокарты — от 1 месяца' : ''}. <a href="${WAR_URL}">Гарантия и доставка в регионы</a></p>${img ? `<img src="pc/${encodeURIComponent(x.sn)}.jpg" alt="${esc(nm)}" style="max-width:420px;width:100%;border-radius:16px;margin:12px 0">` : ''}${parts.length ? `<h2>Комплектующие</h2><ul>${parts.map(p => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}`;
  let h = pcSrc
    .replace(/<title>.*?<\/title>/, `<base href="/">\n<title>${esc(title)}</title>`)
    .replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${esc(desc)}">\n<link rel="canonical" href="${SITE}/${url}">\n<meta property="og:title" content="${esc(title)}">\n<meta property="og:description" content="${esc(desc)}">\n<meta property="og:url" content="${SITE}/${url}">\n` + ld.map(o => `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', ...o }).replace(/</g, '\\u003c')}</script>`).join('\n'))
    .replace(/<meta property="og:image" content="[^"]*">/, `<meta property="og:image" content="${img || SITE + '/logo-600.jpg?v=3'}">`)
    .replace('<div id="pc"><p style="color:var(--muted)">Загружаю…</p></div>', `<div id="pc">${pre}</div>`)
    .replace('<script src="config.js"></script>', `<script>window.BC_SN=${JSON.stringify(x.sn)};window.BC_PC=${JSON.stringify(pcData(x, img)).replace(/</g, '\\u003c')}</script>\n<script src="config.js"></script>`);
  write(url, h);
  urls.push([url, 0.8]);
}

// готовый HTML внутри обычных страниц (скрипты потом обновят его живыми данными)
const inject = (file, fn) => { const f = path.join(OUT, file); if (!fs.existsSync(f)) return; fs.writeFileSync(f, fn(fs.readFileSync(f, 'utf8'))); };
// то же правило, что в builds.html: всего компьютеров и сколько разных сборок
const pcsCount = R => {const t=R.reduce((s,x)=>s+Math.max(1,+x.q||1),0),w=(n,a,b,c)=>{const d=n%10,h=n%100;return n+' '+(d===1&&h!==11?a:d>1&&d<5&&(h<12||h>14)?b:c)};return 'В наличии '+w(t,'компьютер','компьютера','компьютеров')+(t>R.length?' — '+w(R.length,'разная сборка','разные сборки','разных сборок'):'')+'. Нажмите на компьютер, чтобы посмотреть фото и полный состав.'};
inject('index.html', h => h
  .replace('<span class="big" id="heroN">тысячи</span>', `<span class="big" id="heroN">${NF.format(items.length)}</span>`)
  .replace('<span id="cnt">тысячи</span>', `<span id="cnt">${NF.format(items.length)}</span>`)
  .replace('<section class="s wrap" id="pcs" hidden>', pcs.length ? '<section class="s wrap" id="pcs">' : '<section class="s wrap" id="pcs" hidden>')
  .replace('<div class="grid" id="pcGrid"></div>', `<div class="grid" id="pcGrid">${BCPC.homeCards(pcs.map(pcV))}</div>`));
inject('builds.html', h => h.replace('<div id="grid"></div>', `<div id="grid">${BCPC.groups(pcs.map(pcV))}</div>`)
  .replace('<span id="pcRange">от 30 000 сом</span>', `<span id="pcRange">${BCPC.range(pcs) || 'по-разному — напишите нам, подскажем'}</span>`)
  .replace('<!--GEN:ld--><!--/GEN-->', [{ '@type': 'ItemList', name: 'Игровые и офисные ПК в наличии', itemListElement: pcs.map((x, i) => ({ '@type': 'ListItem', position: i + 1, url: `${SITE}/pc/${x.sn}.html` })) }, crumbLd([['Главная', ''], ['Игровые ПК', 'builds.html']])].map(o => `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', ...o }).replace(/</g, '\\u003c')}</script>`).join(''))
  .replace('<p id="sub" style="margin:10px 0 0;color:var(--dmuted)">Загружаю…</p>', `<p id="sub" style="margin:10px 0 0;color:var(--dmuted)">${pcs.length ? pcsCount(pcs) : 'Сейчас готовых сборок нет — соберём под ваш бюджет.'}</p>`));
inject('sborka-pk.html', h => h.replace('<!--GEN:pcs--><!--/GEN-->', pcs.slice(0, 8).map(pcCard).join('')));

// ---------- страница «Резервное питание»: комплекты + калькулятор времени работы ----------
if (KITS.length) {
  const kitWa = (k, extra = '') => `https://wa.me/${WA}?text=` + encodeURIComponent(`Здравствуйте! Хочу комплект резервного питания «${k.name}» — ${money(k.total)}: ${k.items.map(x => x.n).join(' + ')}.${extra}`);
  const kitOrder = k => esc(JSON.stringify({ items: k.items.map(x => ({ n: x.raw, p: x.p, q: 1, st: x.st ? 1 : 0 })), total: k.total, note: `Комплект «${k.name}»` }));
  const kitCard = (k, i) => `<article class="kit${i === KITS.length - 1 ? ' kit-top' : ''}" id="kit-${k.id}">
  <div class="kit-h"><h3>${esc(k.name)} <small style="display:block;font:500 15px var(--f-body);color:var(--muted,var(--dmuted));margin-top:4px">${esc(k.label)}</small></h3><b class="kit-p">${money(k.total)}</b></div>
  <ul class="kit-parts">${k.items.map(x => `<li><a href="${pUrl(x)}">${esc(short(x.n, 90))}</a> <span>${money(x.p)}</span></li>`).join('')}<li class="kit-no"><span>Провода и предохранитель в комплект не входят</span></li></ul>
  <div class="kit-f">${k.facts.map(([a, b]) => `<div><b>${esc(a)}</b><span>${esc(b)}</span></div>`).join('')}</div>
  <div class="row"><a class="btn btn-accent" target="_blank" rel="noopener" data-order="${kitOrder(k)}" href="${kitWa(k)}">Заказать в WhatsApp</a></div>
</article>`;
  const DEV = [['router', 'Wi-Fi роутер', 10, 1], ['laptop', 'Ноутбук', 45, 1], ['lamp', 'Лампа LED', 10, 2], ['tv', 'Телевизор', 80, 0], ['phone', 'Зарядка телефона', 10, 0],
    ['boiler', 'Газовый котёл с насосом', 100, 0], ['fridge', 'Холодильник', 120, 0, 1], ['cctv', 'Видеонаблюдение (регистратор + 4 камеры)', 40, 0],
    ['office', 'Офисный ПК с монитором', 220, 0], ['gaming', 'Игровой ПК с монитором', 400, 0]];
  const KJ = JSON.stringify(KITS.map(k => ({ id: k.id, name: k.name, w: k.w, wh: k.wh, total: k.total, items: k.items.map(x => ({ n: x.raw, p: x.p, q: 1, st: x.st ? 1 : 0 })), parts: [k.label] }))).replace(/</g, '\\u003c');
  const DJ = JSON.stringify(DEV).replace(/</g, '\\u003c');
  const C = [['Главная', ''], ['Каталог', 'catalog.html'], [KIT_CAT, catUrl(CATS.indexOf(KIT_CAT))], ['Резервное питание', KIT_URL]].filter(c => c[1] !== undefined && !String(c[1]).includes('undefined'));
  const faq = [
    ['Что такое комплект резервного питания?', 'Инвертор и аккумулятор. Пока свет есть, инвертор пропускает сеть к технике и заряжает аккумулятор. Когда свет пропадает, он сам переключается на аккумулятор — роутер, свет, котёл или компьютер продолжают работать.'],
    ['Что входит в комплект?', 'Инвертор и аккумулятор. Провода и предохранитель в комплект не входят, их нужно купить отдельно. Какой провод и какой предохранитель нужны, указано в инструкции к инвертору.'],
    ['Вы подключаете и устанавливаете?', 'Нет, мы продаём оборудование. Подключение показано на схеме выше. Если не уверены в своих силах, обратитесь к электрику: плюс и минус аккумулятора путать нельзя.'],
    ['Можно подключить газовый котёл?', 'Да. Для котла с насосом берите «Мощный» или «Литий»: инверторы SIGMA XL выдают чистую синусоиду, которая нужна электронике котла. Отметьте котёл в калькуляторе — он покажет примерное время работы.'],
    ['А холодильник?', 'Компрессор при включении на секунду берёт в несколько раз больше своей обычной мощности, поэтому для холодильника нужен инвертор от 800 Вт — «Мощный» или «Литий».'],
    ['Чем «Литий» лучше?', 'Батарея LiFePO4 на 200 А·ч отдаёт примерно в 3 раза больше энергии, чем AGM на 100 А·ч, её можно разряжать почти полностью, и служит она в разы дольше. Поэтому этот комплект держит роутер, ноутбук, свет и телевизор весь вечер и ночь.'],
    ['Нужно дольше, чем показывает калькулятор?', 'Можно подобрать аккумулятор большей ёмкости или поставить второй. Напишите в WhatsApp, что хотите подключить и на сколько часов, — посчитаем.'],
    ['Можно собрать свой вариант?', `Да, все инверторы, ИБП и аккумуляторы — в разделе «${KIT_CAT}» каталога.`],
  ];
  const body = `<section class="cat-head" style="background:var(--dark);color:var(--paper);padding:40px 0 36px"><div class="wrap rz-hero">
  <div>
    ${crumbs(C)}
    <h1 style="font-family:var(--f-display);font-weight:700;font-size:clamp(30px,5vw,54px);line-height:1.05;margin-top:12px"><span style="display:block;font:700 clamp(16px,2vw,20px)/1.35 var(--f-body);color:var(--a1,var(--accent));letter-spacing:.3px;margin-bottom:12px">Резервное питание для дома в Бишкеке</span> Отключили свет?<br> <span style="color:var(--a1,var(--accent))">У вас он останется.</span></h1>
    <p class="lead" style="margin:16px 0 0;color:var(--dmuted);max-width:560px">${KITS.length} готовых комплекта: инвертор + аккумулятор, от ${money(kitMin)}. Переключается и заряжается сам. Отметьте свою технику — калькулятор покажет, сколько часов она проработает без света.</p>
    <div class="row" style="margin-top:22px;gap:10px;flex-wrap:wrap"><a class="btn btn-accent btn-lg" href="${KIT_URL}#calc">Посчитать время работы</a><a class="btn btn-line btn-lg" href="${KIT_URL}#kits">Смотреть комплекты</a><a class="btn btn-line btn-lg" href="${KIT_URL}#scheme">Как подключается</a></div>
  </div>
  <div class="rz-k">${KITS.map((k, i) => `<a href="${KIT_URL}#kit-${k.id}"${i === KITS.length - 1 ? ' class="best"' : ''}><span class="h"><b>${esc(k.name)}</b><b class="p">${money(k.total)}</b></span><span class="l">Инвертор ${esc(k.label.replace('AGM', 'аккумулятор AGM').replace('LiFePO4', 'батарея LiFePO4').replace(' А·ч', '\u00a0А·ч'))}</span><span class="f">${k.facts.map(([a, b]) => `<span><b>${esc(a)}</b>${esc(b)}</span>`).join('')}</span></a>`).join('')}</div>
</div></section>
<style>
.rz-hero{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr);gap:32px;align-items:center}
.rz-k{display:grid;gap:12px}
.rz-k a{display:block;text-decoration:none;background:var(--panel,var(--dark));color:var(--text,var(--paper));border:1px solid var(--line,var(--dline));border-radius:16px;padding:14px 18px;transition:border-color .15s}
.rz-k a.best,.rz-k a:hover{border-color:var(--a1,var(--accent))}
.rz-k .h{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:2px 12px}
.rz-k .h b{font-family:var(--f-display);font-size:20px}
.rz-k .h .p{font-size:23px;color:var(--a1,var(--accent));white-space:nowrap}
.rz-k .l{display:block;font-size:14px;line-height:1.35;color:var(--muted,var(--dmuted));margin-top:2px}
.rz-k .f{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;border-top:1px solid var(--line,var(--dline));margin-top:10px;padding-top:10px;font-size:13.5px;line-height:1.3;color:var(--muted,var(--dmuted))}
.rz-k .f b{display:block;font-size:17px;color:var(--text,var(--paper));margin-bottom:2px}
.kit{scroll-margin-top:90px}
@media(max-width:820px){.rz-hero{grid-template-columns:1fr}}
.kits{display:grid;gap:16px}
.kit{background:var(--panel,var(--dark));color:var(--text,var(--paper));border:1px solid var(--line,var(--dline));border-radius:18px;padding:22px 24px;display:flex;flex-direction:column;gap:14px}
.kit-top{border:1.5px solid var(--a1,var(--accent))}
.kit-h{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:6px 16px}
.kit h3{font-family:var(--f-display);font-size:26px}
.kit-p{font-family:var(--f-display);font-size:clamp(26px,3.4vw,36px);color:var(--a1,var(--accent));white-space:nowrap}
.kit-parts{margin:0;padding:0;list-style:none;display:grid;gap:4px}
.kit-parts li{display:flex;justify-content:space-between;gap:12px;color:var(--muted,var(--dmuted));font-size:15px}
.kit-parts a{color:inherit}
.kit-parts span{white-space:nowrap}
.kit-parts .kit-no span{white-space:normal;color:var(--text,var(--paper));font-weight:600}
.kit-f{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px;border-top:1px solid var(--line,var(--dline));padding-top:14px}
.kit-f b{display:block;font-family:var(--f-display);font-size:24px}
.kit-f span{color:var(--muted,var(--dmuted));font-size:15px}
.calc{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:24px;align-items:start}
@media(max-width:880px){.calc{grid-template-columns:1fr}.res{position:static!important}}
.dev{display:grid;gap:8px}
.dev-r{display:flex;align-items:center;gap:10px;justify-content:space-between;background:var(--card);border:1px solid var(--line);border-radius:12px;padding:8px 10px 8px 14px}
.dev-r span small{display:block;color:var(--muted);font-size:13px}
.qty{display:flex;align-items:center;gap:4px}
.qty button{width:44px;height:44px;border-radius:10px;border:1.5px solid var(--line);background:none;color:inherit;font:700 20px var(--f-body);cursor:pointer}
.qty output{min-width:28px;text-align:center;font-weight:700;font-size:18px}
.dev-r.on{border-color:var(--a1,var(--accent))}
.res{position:sticky;top:var(--hh,96px);background:var(--panel,var(--dark));color:var(--text,var(--paper));border-radius:18px;padding:22px;display:flex;flex-direction:column;gap:14px}
.res label{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.res select{min-height:44px;border-radius:10px;padding:0 10px;font:600 16px var(--f-body)}
.res .load{font-size:15px;color:var(--muted,var(--dmuted))}
.res .load b{color:var(--text,var(--paper));font-size:22px}
#rows{display:grid;gap:10px}
.kr{width:100%;text-align:left;font:inherit;background:none;color:inherit;cursor:pointer;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 12px;padding:12px 14px;border:1px solid var(--line,var(--dline));border-radius:12px}
.kr b{font-size:17px}.kr .h{font-family:var(--f-display);font-size:22px;text-align:right}
.kr small{grid-column:1/-1;color:var(--muted,var(--dmuted));font-size:13.5px}
.kr.best{border-color:var(--a1,var(--accent));box-shadow:inset 0 0 0 1px var(--a1,var(--accent))}
.kr:hover,.kr:focus-visible{border-color:var(--a1,var(--accent))}
.kr b i{display:inline-block;width:16px;height:16px;margin:0 9px 0 0;border-radius:50%;border:2px solid var(--muted,var(--dmuted));vertical-align:-2px}
.kr.best b i{border:5px solid var(--a1,var(--accent))}
.kr em{display:inline-block;font:700 12px/1.5 var(--f-body);color:var(--a1,var(--accent));border:1px solid currentColor;border-radius:99px;padding:0 8px;margin-left:4px}
.rec.bad{color:#F0564F;font-weight:600}
.kr.no .h{grid-column:1/-1;text-align:left;font-size:15px;font-family:var(--f-body);color:var(--muted,var(--dmuted))}
.rec{font-size:15px}
</style>
<section class="sec" id="kits"><div class="wrap">
  <div class="sec-head"><h2 class="h2">Три готовых комплекта</h2><p class="lead">В цену входят инвертор и аккумулятор, провода и предохранитель покупаются отдельно (цены обновлены ${ruDate(AT)}). Время работы ориентировочное и зависит от вашей техники.</p></div>
  <div class="kits">${KITS.map(kitCard).join('')}</div>
</div></section>
${SCHEME}
<section class="sec alt" id="calc"><div class="wrap">
  <div class="sec-head"><h2 class="h2">Калькулятор мощности: сколько проработает инвертор без света</h2><p class="lead">Отметьте, что хотите подключить: посчитаем время для каждого комплекта и посоветуем подходящий. Другой комплект можно выбрать самому, просто нажмите на него.</p></div>
  <div class="calc">
    <div class="dev" id="dev">${DEV.map(([id, n, w, q]) => `<div class="dev-r" data-id="${id}"><span>${esc(n)}<small>≈ ${w} Вт</small></span><span class="qty"><button type="button" data-d="-1" aria-label="Меньше: ${esc(n)}">−</button><output id="q-${id}">${q}</output><button type="button" data-d="1" aria-label="Больше: ${esc(n)}">+</button></span></div>`).join('')}</div>
    <div class="res" aria-live="polite">
      <label for="need">Свет обычно отключают на <select id="need"><option value="2">2 часа</option><option value="4" selected>4 часа</option><option value="8">8 часов</option><option value="12">12 часов</option></select></label>
      <div class="load">Нагрузка: <b id="watt">—</b></div>
      <div id="rows"></div>
      <p class="rec" id="rec"></p>
      <div class="row"><a class="btn btn-accent btn-lg" id="recBtn" target="_blank" rel="noopener" href="https://wa.me/${WA}">Заказать в WhatsApp</a></div>
    </div>
  </div>
  <p style="margin-top:18px;color:var(--muted);font-size:14px">Расчёт примерный: мощность техники взята типовая, у вашей может отличаться. Напишите, что подключаете, — посчитаем точно.</p>
</div></section>
<section class="sec"><div class="wrap">
  <div class="sec-head"><h2 class="h2">Частые вопросы</h2></div>
  <div class="faq">${faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}</div>
  <p style="margin-top:24px">Магазин Bestcomp: Бишкек, ул. Сыдыкова 178 (между Киевской и Токтогула). Пн–Сб 8:00–18:00, обед 13:00–14:00. <a href="tel:+996707198806">+996 707 198 806</a> · <a href="${catUrl(CATS.indexOf(KIT_CAT))}">Все инверторы, ИБП и аккумуляторы</a></p>
</div></section>
<script>
(function(){
  var K=${KJ},D=${DJ},q={},man='',WA='${WA}';
  D.forEach(function(d){q[d[0]]=d[3]});
  var $=function(i){return document.getElementById(i)};
  var NF=new Intl.NumberFormat('ru-RU'),money=function(v){return NF.format(v)+' сом'};
  var hh=function(h){return h>=10?Math.round(h)+' ч':(Math.round(h*2)/2).toString().replace('.',',')+' ч'};
  function draw(){
    var w=0,surge=false,list=[];
    D.forEach(function(d){var n=q[d[0]];$('q-'+d[0]).textContent=n;document.querySelector('.dev-r[data-id="'+d[0]+'"]').classList.toggle('on',n>0);if(n>0){w+=d[2]*n;if(d[4])surge=true;list.push(d[1]+(n>1?' ×'+n:''))}});
    var need=+$('need').value;$('watt').textContent=w?NF.format(w)+' Вт':'—';
    var res=K.map(function(k){var ok=w>0&&w<=k.w*0.8&&!(surge&&k.w<800);return{k:k,ok:ok,h:w?k.wh/w:0}});
    var best=null;res.filter(function(r){return r.ok&&r.h>=need}).forEach(function(r){if(!best||r.k.total<best.k.total)best=r});
    var most=null;if(!best)res.filter(function(r){return r.ok}).forEach(function(r){if(!most||r.h>most.h)most=r});
    var adv=best||most,cur=man&&res.filter(function(r){return r.k.id===man})[0]||null,pick=cur||adv;
    $('rows').innerHTML=res.map(function(r){var why=!w?'':!r.ok?(surge&&r.k.w<800?'не потянет пуск холодильника':'не потянет: нагрузка больше '+Math.round(r.k.w*0.8)+' Вт'):'';
      return '<button type="button" class="kr'+(r===pick?' best':'')+(r.ok?'':' no')+'" data-k="'+r.k.id+'" aria-pressed="'+(r===pick)+'"><b><i></i>'+r.k.name+' · <span style="white-space:nowrap">'+money(r.k.total)+'</span>'+(r===adv?' <em>советуем</em>':'')+'</b><span class="h">'+(r.ok?'≈ '+hh(r.h):why)+'</span><small>'+r.k.parts.join(' + ')+'</small></button>'}).join('');
    var b=$('recBtn'),t='';
    if(!pick){b.removeAttribute('data-order');
      if(!w){$('rec').textContent='Отметьте технику, и мы посчитаем время. Или просто нажмите на нужный комплект.';b.hidden=true;return}
      $('rec').textContent='Такую нагрузку комплекты не потянут. Напишите нам, подберём инвертор мощнее.';b.hidden=false;b.textContent='Спросить в WhatsApp';b.href='https://wa.me/'+WA+'?text='+encodeURIComponent('Здравствуйте! Нужно резервное питание. Подключить: '+list.join(', ')+' (≈ '+w+' Вт), на '+need+' ч.');return}
    var other=adv&&adv!==pick?' Советуем «'+adv.k.name+'».':'';
    if(!w)t='Вы выбрали «'+pick.k.name+'». Отметьте технику, и мы посчитаем, на сколько его хватит.';
    else if(!pick.ok)t='Вы выбрали «'+pick.k.name+'», но он '+(surge&&pick.k.w<800?'не потянет пуск холодильника.':'не потянет такую нагрузку.')+(other||' Напишите нам, подберём инвертор мощнее.');
    else if(pick.h>=need)t=(cur?'Вы выбрали «':'Подойдёт «')+pick.k.name+'»: хватит примерно на '+hh(pick.h)+'.';
    else if(best)t='Вы выбрали «'+pick.k.name+'»: хватит примерно на '+hh(pick.h)+', это меньше '+need+' ч.'+other;
    else t='На '+need+' ч не хватит ни одного комплекта. '+(cur&&pick!==adv?'«'+pick.k.name+'» проработает ≈ '+hh(pick.h)+', дольше всех «'+adv.k.name+'» (≈ '+hh(adv.h)+').':'Дольше всех продержится «'+pick.k.name+'» (≈ '+hh(pick.h)+').')+' Можно добавить аккумулятор, напишите, посчитаем.';
    $('rec').textContent=t;$('rec').className='rec'+(w&&!pick.ok?' bad':'');
    b.hidden=false;b.textContent='Заказать «'+pick.k.name+'» в WhatsApp';
    b.setAttribute('data-order',JSON.stringify({items:pick.k.items,total:pick.k.total,note:'Комплект «'+pick.k.name+'».'+(w?' Подключить: '+list.join(', '):'')}));
    b.href='https://wa.me/'+WA+'?text='+encodeURIComponent('Здравствуйте! Хочу комплект резервного питания «'+pick.k.name+'» — '+money(pick.k.total)+'.'+(w?' Подключить: '+list.join(', ')+' (≈ '+w+' Вт), нужно на '+need+' ч.':''));
  }
  $('rows').addEventListener('click',function(e){var t=e.target.closest('.kr');if(!t)return;man=t.dataset.k;draw();var n=document.querySelector('#rows .kr[data-k="'+man+'"]');if(n)n.focus()});
  $('dev').addEventListener('click',function(e){var t=e.target.closest('button[data-d]');if(!t)return;var id=t.closest('.dev-r').dataset.id;q[id]=Math.max(0,Math.min(20,(q[id]||0)+(+t.dataset.d)));draw()});
  $('need').addEventListener('change',draw);
  draw();
})();
</script>`;
  const prodLd = KITS.map(k => ({ '@type': 'Product', name: `Комплект резервного питания «${k.name}»: ${k.items.map(x => x.n).join(' + ')}`, image: KIT_IMG,
    offers: { '@type': 'Offer', url: `${SITE}/${KIT_URL}#kit-${k.id}`, priceCurrency: 'KGS', price: k.total, availability: 'https://schema.org/' + (k.items.every(x => x.st) ? 'InStock' : 'BackOrder'), seller: STORE } }));
  write(KIT_URL, page({ url: KIT_URL, title: `Резервное питание в Бишкеке: калькулятор и комплекты инвертор + аккумулятор | Bestcomp`,
    desc: `Готовые комплекты резервного питания при отключении света: инвертор + аккумулятор, от ${money(kitMin)}. Калькулятор мощности: сколько часов проработают котёл, роутер, холодильник, компьютер. Bestcomp, Бишкек, ул. Сыдыкова 178.`,
    body, ld: [crumbLd(C), { '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) }, ...prodLd], og: KIT_IMG }));
  urls.push([KIT_URL, 0.8]);
  // на главной — сразу под шапкой, узкой полосой: видно без прокрутки
  inject('index.html', h => h.replace('<!--GEN:kitban--><!--/GEN-->', `<div class="wrap kit-ban-h" style="margin-top:12px"><a href="${KIT_URL}" style="display:flex;flex-wrap:wrap;gap:4px 14px;align-items:center;justify-content:space-between;text-decoration:none;background:var(--panel,var(--dark));color:var(--text,var(--paper));border:1.5px solid var(--a1,var(--accent));border-radius:12px;padding:10px 16px">
<span style="display:flex;gap:10px;align-items:center"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" aria-hidden="true" style="color:var(--a1,var(--accent));flex:none"><path d="M13 2 4 14h7l-1 8 9-12h-7z"/></svg><span><b style="display:block">Отключили свет? <span class="lg">Комплекты резервного питания: инвертор + аккумулятор</span><span class="sm">Резервное питание</span></b><small style="display:block;font-size:14px;color:var(--muted,var(--dmuted))">Калькулятор внутри: отметьте свою технику — покажем, сколько часов она проработает без света</small></span></span>
<span style="font-weight:800;color:var(--a1,var(--accent));white-space:nowrap">от ${money(kitMin)} →</span></a></div>`));
}
const catNav = `<section class="sec alt g-cats"><div class="wrap"><h2 class="h2" style="font-size:26px">Разделы каталога</h2><nav class="g-catlinks" aria-label="Разделы каталога">${catLinks.join('')}</nav></div></section>`;
inject('catalog.html', h => h.replace('<footer class="foot">', catNav + '\n<footer class="foot">'));
inject('index.html', h => h.replace('<section class="sec dark" id="contacts">', catNav + '\n<section class="sec dark" id="contacts">'));
const catNavNew = `<section class="s wrap" id="cats"><div class="s-h"><h2 class="disp">Разделы каталога</h2><a class="mono" href="catalog.html" style="color:var(--a2)">Весь каталог →</a></div><nav class="catl" aria-label="Разделы каталога">${catLinks.join('')}</nav></section>`;
inject('index.html', h => h.replace('<section class="s wrap" id="contacts">', catNavNew + '\n<section class="s wrap" id="contacts">'));

// ---------- товары, которые пропали из прайсов, и старые адреса разделов ----------
// Чтобы Google не терял уже найденные страницы: 90 дней после исчезновения по старому адресу
//  • тот же товар под новым адресом (переименован) → переадресация на него;
//  • товар пропал → страница «Нет в наличии» с последней ценой и похожими товарами в наличии (в карту сайта не идёт);
//  • старый подраздел → переадресация на раздел.
// Память о товарах (название, цена, раздел, день, когда видели) хранится на самом сайте: p-memo.json.
// Если каталог пришёл подозрительно пустым (сбой базы) — блок пропускается, чтобы не объявить пропавшим всё.
if (items.length >= 1000) try {
  const KEEP = 90, today = AT.slice(0, 10), age = d => (Date.parse(today) - Date.parse(d)) / 864e5;
  let memo = {};
  try { if (process.env.PMEMO) memo = JSON.parse(fs.readFileSync(process.env.PMEMO, 'utf8')); else { const r = await fetch(SITE + '/p-memo.json', { signal: AbortSignal.timeout(15000) }); if (r.ok) memo = await r.json(); } } catch (e) { console.log('p-memo: прошлой нет —', String(e.message || e)); }
  const seed = (() => { try { return fs.readFileSync(path.join(ROOT, 'build', 'seed-indexed.txt'), 'utf8').split('\n').map(x => x.trim()).filter(x => x && !x.startsWith('#')); } catch (e) { return []; } })();
  const inSm = new Set(urls.map(u => u[0])), cur = new Map(items.map(x => [pUrl(x), x]));
  const bySuf = new Map(); for (const x of items) { const k = h6(String(x.raw)); if (!bySuf.has(k) || (x.main && x.main === x)) bySuf.set(k, x.main || x); }
  // запомнить товары, которые стоит беречь: в карте сайта или уже в индексе Google
  for (const [u, x] of cur) if ((inSm.has(u) || seed.includes(u)) && (!x.main || x.main === x))
    memo[u] = { n: x.n, p: x.p, cat: x.cat, sub: x.sub || '', img: x.img || '', st: x.st ? 1 : 0, seen: today };
  for (const u of seed) if (!memo[u] && !cur.has(u) && !fs.existsSync(path.join(OUT, u))) memo[u] = { seen: today, seed: 1 };
  // старые разделы: были в прошлой карте сайта (sitemap-state) или в индексе, а теперь страницы нет
  let prevSm = {}; try { const r = await fetch(SITE + '/sitemap-state.json', { signal: AbortSignal.timeout(15000) }); if (r.ok) prevSm = await r.json(); } catch (e) {}
  for (const u of Object.keys(prevSm)) if (u.startsWith('p/') && !memo[u] && !cur.has(u)) memo[u] = { seen: today, seed: 1 };
  for (const u of [...Object.keys(prevSm), ...seed]) if (u.startsWith('c/') && !memo[u] && !fs.existsSync(path.join(OUT, u))) memo[u] = { seen: today, cat: 1 };
  // тот же товар у другого поставщика: все «модельные» слова (с цифрами) совпадают и названия похожи
  const toks = t => String(t).replace(/^p\//, '').replace(/\.html$/, '').replace(/-[a-z0-9]{6}x*$/, '').split('-').filter(w => w.length > 1);
  const live = items.filter(x => !x.main || x.main === x).map(x => ({ x, t: new Set(toks(x.s)) }));
  const sameModel = u => { const t = toks(u), mod = t.filter(w => /\d/.test(w) && w.length >= 3); if (mod.length < 1) return null;
    let best = null, bs = 0; for (const c of live) { if (!mod.every(w => c.t.has(w))) continue;
      const inter = t.filter(w => c.t.has(w)).length, j = inter / (t.length + c.t.size - inter); if (j > bs) { bs = j; best = c.x; } }
    return bs >= 0.6 ? best : null; };
  // раздел по словам в адресе — для старых товаров без разметки бота (порядок важен: «cpu-cooler» — это охлаждение)
  const KW = [[/cooler|kuler|ohlazhd|vodyanoe|liquid|case-fan|-fan-|ventilyator/, 'Охлаждение'], [/noutbuk|laptop|vivobook|ideapad|thinkbook|legion|loq-|victus|aspire|probook|expertbook|omnibook|macbook/, 'Ноутбуки'],
    [/(^|\/|-)(cpu|spu|protsessor)-|ryzen|core-i[3579]|core-ultra/, 'Процессоры'], [/gtx|rtx|radeon|-rx\d|geforce|videokart/, 'Видеокарты'], [/matplata|(^|\/)mb-|m-b-|materinsk|motherboard/, 'Материнские платы'],
    [/ssd|hdd|nakopitel|nvme|flash|fleshk/, 'Накопители'], [/ddr[345]|sodimm|operativn/, 'Оперативная память'], [/power-unit|blok-pitaniya|psu|power-supply/, 'Блоки питания'],
    [/monitor|lcd-\d/, 'Мониторы'], [/korpus|-matx-|-atx-/, 'Корпуса'], [/naushnik|mysh|mouse|klaviatur|keyboard|kovrik|mikrofon|kolonk|speaker/, 'Периферия'],
    [/kamera|camera|nvr|dvr|hikvision|dahua|domofon|ajax|schityvatel|kontroller-dostupa/, 'Видеонаблюдение и безопасность'], [/router|kommutator|switch|wi-fi|mesh|tochka-dostupa|sfp|patchkord|utp/, 'Сетевое оборудование'],
    [/kabel|cable|shnur|perehodnik|adapter|konverter/, 'Кабели и аксессуары'], [/ups|stabilizator|batareya|invertor/, 'Стабилизаторы, ИБП, инверторы'], [/printer|pantum|xprinter|kartridzh/, 'Оргтехника и расходники'], [/chair|kreslo|desk/, 'Кресла и столы']];
  const redirect = (from, to, name) => write(from, `<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><title>${esc(name)} — Bestcomp</title>
<link rel="canonical" href="${SITE}/${to}"><meta http-equiv="refresh" content="0; url=/${to}">
<meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body><p>Страница переехала: <a href="/${to}">${esc(name)}</a></p></body></html>`);
  let nRe = 0, nOut = 0, nCat = 0, nDrop = 0;
  for (const [u, m] of Object.entries(memo)) {
    if (cur.has(u) || (u.startsWith('c/') && fs.existsSync(path.join(OUT, u)) && !m.gone)) { if (u.startsWith('c/')) delete memo[u]; continue; }
    if (!m.gone) m.gone = today;
    if (age(m.gone) > KEEP) { delete memo[u]; nDrop++; continue; }
    if (fs.existsSync(path.join(OUT, u))) continue; // адрес уже занят настоящей страницей
    if (u.startsWith('c/')) { // старый подраздел → его раздел (часть до «--»), иначе каталог
      const parent = 'c/' + u.slice(2).replace(/\.html$/, '').split('--')[0] + '.html';
      redirect(u, fs.existsSync(path.join(OUT, parent)) && parent !== u ? parent : 'catalog.html', 'Раздел каталога'); nCat++; continue;
    }
    const suf = u.replace(/\.html$/, '').replace(/x+$/, '').slice(-6), twin = bySuf.get(suf);
    const same = twin || sameModel(u);
    if (same) { redirect(u, pUrl(same), same.n); nRe++; continue; }
    // данных о товаре нет (был в индексе до того, как мы начали запоминать) — ведём в его раздел по разметке бота
    if (!m.n) { const v = CLS[suf]; let cs = v && CODES.get(v[0]);
      if (!cs) { const kw = KW.find(([re]) => re.test(u)); if (kw && CATS.includes(kw[1])) cs = [kw[1], '']; }
      if (cs) { const ci = CATS.indexOf(cs[0]); if (ci >= 0) { const to = cs[1] && fs.existsSync(path.join(OUT, subUrl(ci, cs[1]))) ? subUrl(ci, cs[1]) : catUrl(ci); redirect(u, to, cs[1] || cs[0]); nCat++; } } continue; }
    // страница «Нет в наличии»
    const ci = CATS.indexOf(m.cat), g = (groups.get(ci + '|' + m.sub) || [...groups].filter(([k]) => k.startsWith(ci + '|')).flatMap(([, v]) => v)).filter(y => !y.main || y.main === y);
    const sim = g.slice().sort((a, b) => (b.st - a.st) || Math.abs(a.p - m.p) - Math.abs(b.p - m.p)).slice(0, 8).sort((a, b) => a.p - b.p);
    const C = [['Главная', ''], ['Каталог', 'catalog.html'], ...(ci >= 0 ? [[m.cat, catUrl(ci)]] : []), ...(ci >= 0 && m.sub && groups.has(ci + '|' + m.sub) ? [[m.sub, subUrl(ci, m.sub)]] : []), [short(m.n, 60), u]];
    const prod = { '@type': 'Product', name: m.n, ...(m.img ? { image: SITE + '/' + m.img } : {}), offers: { '@type': 'Offer', url: SITE + '/' + u, priceCurrency: 'KGS', price: m.p, availability: 'https://schema.org/OutOfStock', seller: STORE } };
    const wa = `https://wa.me/${WA}?text=` + encodeURIComponent(`Здравствуйте! На сайте товар «${m.n}» — нет в наличии. Можно привезти или подобрать замену?`);
    const body = `<main class="wrap g-main">
  ${crumbs(C)}
  <div class="g-prod${m.img ? ' has-img' : ''}">
    ${m.img ? `<div class="g-img"><img src="${m.img}" alt="${esc(m.n)}" width="800" height="800"></div>` : ''}
    <div class="g-info">
      <div class="row" style="gap:8px"><span class="g-order">Сейчас нет в наличии</span></div>
      <h1>${esc(m.n)}</h1>
      <div class="pcd-price" style="opacity:.6">${money(m.p)}</div>
      <p>Последняя цена — на ${ruDate(m.seen)}. Этого товара сейчас нет у нас и у поставщиков. Напишите нам — сообщим, когда появится, или подберём замену${sim.length ? '; похожие товары в наличии — ниже' : ''}.</p>
      <div class="row"><a class="btn btn-accent btn-lg" target="_blank" rel="noopener" href="${wa}">Спросить в WhatsApp</a>${ci >= 0 ? `<a class="btn btn-dark btn-lg" href="${catUrl(ci)}">${esc(m.cat)}</a>` : ''}</div>
    </div>
  </div>
  ${sim.length ? `<section class="g-sec"><h2 class="spec-h">Похожие товары в наличии и под заказ</h2><div class="g-list">${sim.map(rowHtml).join('')}</div></section>` : ''}
</main>`;
    write(u, page({ url: u, title: `${short(m.n, 70)} — нет в наличии | Bestcomp`, desc: `${short(m.n, 110)} — сейчас нет в наличии. Последняя цена ${money(m.p)}. Похожие товары и замена — Bestcomp, Бишкек, ул. Сыдыкова 178.`, body, ld: [prod, crumbLd(C)], ...(m.img ? { og: SITE + '/' + m.img } : {}) }));
    nOut++;
  }
  write('p-memo.json', JSON.stringify(memo));
  console.log(`Пропавшие: «нет в наличии» ${nOut}, переадресация на тот же товар ${nRe}, на раздел ${nCat}, забыто (старше ${KEEP} дней) ${nDrop}; в памяти ${Object.keys(memo).length}`);
} catch (e) { console.log('Пропавшие: ошибка, пропущено —', e && e.stack || e); }

// карта сайта. lastmod — день, когда страница последний раз реально изменилась (цена, наличие, текст), а не день сборки:
// иначе все адреса каждый раз «новые», и Google перестаёт верить этой дате. Прошлые отпечатки страниц берём
// с опубликованного сайта (sitemap-state.json), новые кладём рядом.
const day = AT.slice(0, 10);
const { createHash } = await import('node:crypto');
let prevSt = {};
try { const r = await fetch(SITE + '/sitemap-state.json', { signal: AbortSignal.timeout(15000) }); if (r.ok) prevSt = await r.json(); } catch (e) { console.log('sitemap-state: прошлого нет —', String(e.message || e)); }
const dStr = ruDate(AT), newSt = {}; let changed = 0;
for (const [u] of urls) {
  const f = path.join(OUT, u || 'index.html'); let h = '';
  try { h = createHash('sha1').update(fs.readFileSync(f, 'utf8').split(dStr).join('')).digest('hex').slice(0, 12); } catch (e) {}
  const p = prevSt[u], same = p && p[0] === h && h;
  newSt[u] = [h, same ? p[1] : day]; if (!same) changed++;
}
write('sitemap-state.json', JSON.stringify(newSt));
write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(([u, pr]) => `  <url><loc>${SITE}/${u}</loc><lastmod>${newSt[u][1]}</lastmod><priority>${pr.toFixed(1)}</priority></url>`).join('\n')}
</urlset>
`);
console.log(`Карта сайта: изменилось ${changed} из ${urls.length} страниц (у остальных прежняя дата)`);
console.log(`Готово: ${items.length} товаров (${dupN} дублей объединены, ${imgN} с фото), ${catLinks.length} категорий, ${pcs.length} ПК, ${urls.length} адресов в sitemap.xml`);
