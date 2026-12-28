// Bestcomp — общие части для сборки сайта (gen.mjs) и бота фото (photos.mjs).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

// ---------- данные ----------
const cfgSrc = fs.readFileSync(path.join(ROOT, 'config.js'), 'utf8');
const KEY = cfgSrc.match(/apiKey:'([^']+)'/)[1], PROJ = cfgSrc.match(/projectId:'([^']+)'/)[1];
const val = v => v == null ? null : 'stringValue' in v ? v.stringValue : 'integerValue' in v ? +v.integerValue : 'doubleValue' in v ? v.doubleValue
  : 'booleanValue' in v ? v.booleanValue : 'nullValue' in v ? null : 'timestampValue' in v ? v.timestampValue
  : 'arrayValue' in v ? (v.arrayValue.values || []).map(val) : 'mapValue' in v ? obj(v.mapValue.fields || {}) : null;
const obj = f => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, val(v)]));
export async function doc(p, mask = '') {
  let why = '';
  for (let i = 0; i < 7; i++) {   // Firestore иногда коротко отказывает запросам из GitHub — пробуем ~2 минуты
    try {
      const r = await fetch(`https://firestore.googleapis.com/v1/projects/${PROJ}/databases/(default)/documents/${p}?key=${KEY}${mask && '&mask.fieldPaths=' + mask}`);
      if (r.status === 404) return null;
      if (r.ok) return obj((await r.json()).fields || {});
      why = r.status + ' ' + (await r.text()).replace(/\s+/g, ' ').slice(0, 200);
    } catch (e) { why = String(e.cause?.code || e.message); }
    console.warn(`Firestore ${p}: попытка ${i + 1} — ${why}`);
    await new Promise(s => setTimeout(s, 2000 * 2 ** Math.min(i, 4)));
  }
  throw new Error('Не удалось прочитать ' + p + ': ' + why);
}
export async function loadData() {
  const a = process.argv.indexOf('--data');
  if (a > 0) return JSON.parse(fs.readFileSync(process.argv[a + 1], 'utf8'));
  const meta = await doc('sitecat/meta');
  let rows = [];
  for (let k = 0; k < (meta?.chunks || 0); k++) rows = rows.concat((await doc('sitecat/c' + k))?.rows || []);
  const pcs = (await doc('sitecat/pcs'))?.rows || [];
  // свежие обложки и описания, добавленные после выгрузки (как на сайте)
  await Promise.all(pcs.map(async x => { try { const t = await doc('pcthumbs/' + x.sn); if (!t) return; if (t.th) x.th = t.th; if (t.desc != null) x.desc = t.desc; } catch (e) {} }));
  return { meta, rows, pcs };
}


export const clean = s => String(s || '').replace(/_x000[0-9a-f]_/gi, ' ').replace(/^[\s.\-–—]+/, '').replace(/\s+/g, ' ').trim();
export const h6 = s => crypto.createHash('sha1').update(s).digest('base64url').replace(/[^a-z0-9]/gi, '').toLowerCase().slice(0, 6).padEnd(6, '0');
export const short = (s, n) => s.length <= n ? s : s.slice(0, n).replace(/[\s,;(/-]+[^\s,;(/-]*$/, '') + '…';
export const used = n => /(^|[^а-яёa-z])(?:(?:б\.?\s?\/?\s?у|бу|used|pulled)(?![а-яёa-z])|уценк)/i.test(n); // «бухта» — не «б/у»

// ---------- бренд по названию товара: тот, что встречается раньше всех (у видеокарт — производитель платы) ----------
const BRANDS = ['Intel','AMD','ASUS','MSI','Gigabyte','Palit','Inno3D','Zotac','Sapphire','PowerColor','XFX','Galax','PNY','Colorful','Maxsun','Biostar','ASRock','Kingston','Samsung','Crucial','Micron','SK hynix','Hikvision','HIKSEMI','HiWatch','Apacer','Corsair','G.Skill','Patriot','TeamGroup','Lexar','ADATA','XPG','Netac','Transcend','Western Digital','Seagate','Toshiba','Kioxia','Addlink','DeepCool','Aerocool','Cougar','Thermaltake','Chieftec','Zalman','be quiet!','Cooler Master','Jonsbo','DarkFlash','Montech','Lian Li','NZXT','Thermalright','ID-Cooling','Arctic','Noctua','PCCooler','Lenovo','HP','Acer','Dell','Apple','Huawei','Honor','Xiaomi','Infinix','Tecno','AOC','LG','Philips','Dahua','Titan Army','BenQ','ViewSonic','iiyama','Lanlipu','Canon','Epson','Pantum','Xerox','Brother','Kyocera','Ricoh','TP-Link','Mercusys','MikroTik','Ubiquiti','Tenda','Keenetic','Cudy','D-Link','Imou','EZVIZ','Uniview','Ajax','Logitech','A4Tech','Bloody','Razer','HyperX','Redragon','Genius','Defender','Microlab','SVEN','UGREEN','Meetion','Havit','Fantech','Marvo','APC','SVC','Ippon','Powercom','AndaSeat','Microsoft','Sony','JBL','Hisense'];
const BRE = BRANDS.map(b => [b, new RegExp('(^|[^a-z0-9])' + b.toLowerCase().replace(/[.!+]/g, m => '\\' + m).replace(/ /g, '[\\s-]?') + '([^a-z0-9]|$)', 'i')]);
const ALIAS = { 'wd ': 'Western Digital', 'tplink': 'TP-Link', 'tp link': 'TP-Link', 'хиквижн': 'Hikvision' };
export function brandOf(n) { const l = String(n).toLowerCase(); let best = null, bi = 1e9;
  for (const [b, re] of BRE) { const m = l.match(re); if (m && m.index < bi) { bi = m.index; best = b; } }
  if (!best) for (const k in ALIAS) if (l.includes(k)) return ALIAS[k];
  return best; }


// ---------- один и тот же товар от разных поставщиков ----------
// Одна категория, один бренд, общий редкий код модели (i5-14400f, ds-2cd1023g2-liu…), тот же объём памяти и цвет,
// цены отличаются не больше чем на 25%. Главный в группе — товар в наличии, иначе самый дешёвый.
const SPEC = /^\d+([.,]\d+)?(gb|tb|mb|kb|mhz|ghz|w|watt|bit|mm|hz|cm|v|a|ah|va|p|k|g|t|m|x|ms|rpm|cfm|db|dba|mah|wh|in|gbps|mbps|nm|th|fps|lm|lux|kg|pcs|pin|ppm|dpi|mp|ma)$|^(ddr|gddr|lpddr|pcie|usb|gen|sata|sataiii|hdmi|dp|wifi|wi|bt|rj|ip|lga|am|tdp|cl|cat|pc|pc4|pc5|ce|tcl|qlc|tlc|ax|ac)\d+[a-z]*$|^\d+(x\d+)+[a-z]*$|^x\d+$/;
const UNIT = /\d(ghz|mhz|khz|hz|cm|mm|gb|tb|mb|kb|w|v|ma|mah|dpi|cpi|x|mp|ms|db|lm|bit|rpm|cfm|ppm|kva|kw|va|ah|wh|mt|gbps|mbps|nits)$/;
const PRE = /^(rs|pcie|ddr\d?|gddr\d?|usb|atx\d*|sata|cat|hdmi|range|pc|ip|ir|lga|am\d)-?\d/;
const COLORS = /(black|white|\bwh\b|\bbk\b|red|blue|cyan|magenta|yellow|grey|gray|silver|pink|green|purple|gold|черн|бел|красн|син|голуб|желт|сер[ыо]|серебр|розов|зелен|фиолет)/g;
const colorOf = n => [...new Set(String(n).toLowerCase().match(COLORS) || [])].sort().join(',');
const stoks = n => String(n).toLowerCase().split(/[\s,;()\[\]\/"«»*+|–—]+/).map(t => t.replace(/^[-.:]+|[-.:]+$/g, '')).filter(Boolean);
export const strongOf = n => stoks(n).filter(t => /^[a-z]/.test(t) && (t.match(/\d/g) || []).length >= 3 && t.length >= 6 && !/[.:]/.test(t)
  && !SPEC.test(t.replace(/-/g, '')) && !UNIT.test(t) && !PRE.test(t));
// коды процессоров и видеокарт внутри названий ноутбуков, ПК, плат (i7-14650HX, RTX4060) — это не модель самого товара:
// по ним разные ноутбуки с одним процессором склеивались бы в один товар
const PART = /^i[3579]-?\d{4,5}[a-z]{0,3}$|^(rtx|gtx|rx|mx|arc)-?[a-z]?\d{3,4}/;
// поэтому такой код считается только вместе с серией (первые слова названия): «lenovo loq 15irx9» + i7-13650hx
const NOISE = /^(ноутбук|notebook|laptop|нетбук|моноблок|monoblock|aio|компьютер|пк|pc|mini|мини|системный|блок|игровой|gaming)$/;
const seriesOf = n => stoks(n).filter(t => !NOISE.test(t)).slice(0, 3).join(' ');
export const modelToks = x => { const s = strongOf(x.raw); if (/^(Процессоры|Видеокарты)$/.test(x.cat || '')) return s;
  return s.map(t => PART.test(t) ? t + '@' + seriesOf(x.raw) : t); };
const memOf = n => (String(n).toLowerCase().match(/\d+\s?(gb|tb)\b/g) || []).map(v => v.replace(/\s/, '')).sort().join(',');
const NO_DUP = new Set(['Оргтехника и расходники', 'Расходные материалы', 'Кабели и аксессуары', 'Запчасти для телевизоров', 'Прочее', 'Инструменты']);
const panelOf = s => (String(s).match(/DS-D5[A-Z0-9]+\/[A-Z0-9]+/i) || [''])[0].toUpperCase();
export function markTwins(items) {
{
    const DF = {}; for (const x of items) for (const t of new Set(modelToks(x))) DF[t] = (DF[t] || 0) + 1;
    const par = items.map((_, i) => i); const f = i => par[i] === i ? i : (par[i] = f(par[i]));
    const br = items.map(x => brandOf(x.raw) || ''), mem = items.map(x => memOf(x.raw)), col = items.map(x => colorOf(x.raw));
    const by = {};
    items.forEach((x, i) => { if (NO_DUP.has(x.cat)) return; for (const t of new Set(modelToks(x))) { if (DF[t] > 8) continue; (by[x.c + '|' + br[i] + '|' + t] ||= []).push(i); } });
    for (const L of Object.values(by)) for (let a = 0; a < L.length; a++) for (let b = a + 1; b < L.length; b++) {
      const i = L[a], j = L[b]; if (mem[i] !== mem[j] || col[i] !== col[j]) continue;
      if (/батарейный блок/i.test(items[i].raw) !== /батарейный блок/i.test(items[j].raw)) continue; // блок батарей и карта SNMP к нему — разные товары, хотя код в названии общий
      if (panelOf(items[i].raw) !== panelOf(items[j].raw)) continue; // панели Hikvision DS-D5…/FL, /GP, /HP — разные модели, отличаются только буквами после «/»
      if (Math.max(items[i].p, items[j].p) / Math.min(items[i].p, items[j].p) > 1.25) continue; par[f(j)] = f(i); }
    const cl = {}; items.forEach((x, i) => (cl[f(i)] ||= []).push(x));
    for (const g of Object.values(cl)) { if (g.length < 2) continue;
      g.sort((a, b) => (b.st - a.st) || a.p - b.p); for (const x of g) { x.twins = g; x.main = g[0]; } }
  }
}

// ---------- короткое понятное название (для заголовков и поиска фото) ----------
const NOUN = { 'Процессоры': 'Процессор', 'Видеокарты': 'Видеокарта', 'Материнские платы': 'Материнская плата', 'Оперативная память': 'Оперативная память',
  'Блоки питания': 'Блок питания', 'Корпуса': 'Корпус', 'Ноутбуки': 'Ноутбук', 'Мониторы': 'Монитор' };
const JUNK = /^(процессор|cpu|сpu|vga card|видеокарта|graphics card|mb|m\/b|матплата|материнская плата|motherboard|power unit|power supply|блок питания|psu|case|корпус|монитор|monitor|led lcd|lcd|ноутбук|notebook|laptop|оперативная память|ram)(?=[\s,:-]|$)[\s,:-]*/i;
export function shortName(x) {
  let t = x.n.replace(/(\d),(\d)/g, '$1.$2').replace(JUNK, '');
  if (x.cat === 'Процессоры') t = t.replace(/^(lga\s?\d+|am[45]|socket\s?\S+)[\s,]+/i, '').replace(/^(amd)\s+am[45]\s+/i, '$1 ')
    .replace(/[\s,(\/]+\d+(\.\d+)?\s*(ghz)?\s*[-–]\s*\d+(\.\d+)?\s*ghz.*$/i, '').replace(/[\s,(\/]+\d+(\.\d+)?\s*ghz.*$/i, '');
  let cut = t.length;
  for (const m of t.matchAll(/[,(\/\[]/g)) { if (m.index < 18) continue; if (m[0] === ',' && /\d/.test(t[m.index - 1] || '') && /\d/.test(t[m.index + 1] || '')) continue; cut = m.index; break; }
  t = t.slice(0, cut).replace(/\s+\S$/, '').replace(/[\s,;:\-–]+$/, '').replace(/,/g, ' ').replace(/\s+/g, ' ').trim();
  if (t.length > 62) t = short(t, 62);
  const noun = NOUN[x.cat];
  return noun && !/^[а-яё]/i.test(t) && !t.toLowerCase().includes(noun.toLowerCase().split(' ')[0]) ? noun + ' ' + t : t;
}


// ключ фото товара — по исходному названию из прайса
export const photoKey = raw => h6(String(raw));

// ---------- фото той же модели ----------
// После загрузки новых прайсов названия меняются (другая комплектация, добавили «(STD)», точку, запятую), и товар терял фото,
// потому что ключ фото — это название. Здесь товар без фото получает фото, которое уже есть у ТОЙ ЖЕ модели:
// 1) название совпадает без учёта регистра, знаков и пометок поставщика; 2) тот же код производителя в [скобках];
// 3) ноутбук или моноблок: та же марка и модель до процессора, тот же цвет.
const LAT = { 'а': 'a', 'в': 'b', 'е': 'e', 'к': 'k', 'м': 'm', 'н': 'h', 'о': 'o', 'р': 'p', 'с': 'c', 'т': 't', 'х': 'x' };
const latin = s => s.replace(/[a-zа-яё0-9-]+/g, w => /[a-z0-9]/.test(w) ? w.replace(/[авекмнорстх]/g, c => LAT[c]) : w); // «DС15250» с русской «С»
const sameSig = n => latin(String(n).toLowerCase().replace(/\((o-)?(std|neu)\)|\bновинка!*|\boem\b/g, ' ')).replace(/[^a-zа-яё0-9+*/.]+/g, '').replace(/[.]+(?!\d)/g, '');
const pnOf = n => (String(n).match(/\[([A-Z0-9][A-Z0-9/.#_-]{6,29})\]/i) || [])[1]?.toLowerCase().replace(/[^a-z0-9]/g, '') || '';
const cfgOf = n => { // «asus g614fm-ws94|чёрный» — модель ноутбука или моноблока без комплектации
  let l = latin(String(n).toLowerCase()).replace(/\([^)]*\)|\[[^\]]*\]/g, ' ');
  if (!/ноутбук|моноблок|laptop|notebook|\baio\b|asus|acer|lenovo|dell|\bhp\b|msi|maxsun/.test(l)) return '';
  const cpu = l.search(/\b(intel|amd|i[3579]-\d|core|ryzen|celeron|pentium|ultra [579]|barebone)/); if (cpu < 8) return ''; const b = brandOf(l); if (!b) return '';
  const t = l.slice(0, cpu).replace(/[™®"”,;:/|]+/g, ' ').split(/\s+/).map(x => x.replace(/^[.-]+|[.-]+$/g, '')).filter(Boolean), aio = /моноблок|\baio\b/.test(l);
  const code = t.filter(x => /\d/.test(x) && /[a-z]/.test(x) && !/^\d+(hz|gb|tb|кор)/.test(x) && x.length >= (aio ? 3 : 6)); if (!code.length) return '';
  const i = t.indexOf(code[code.length - 1]); return b.toLowerCase() + ' ' + code[code.length - 1] + (aio && /^(pro|max|plus)$/.test(t[i + 1] || '') ? ' ' + t[i + 1] : '') + '|' + colorOf(l).replace(/черн/, 'black').replace(/бел/, 'white').replace(/сер[ыо]/, 'gray').replace(/grey/, 'gray').replace(/серебр/, 'silver').replace(/син/, 'blue'); };
export function inheritPhotos(items, photos, hold = {}) {
  const A = new Map(), B = new Map(), C = new Map(), put = (m, k, v) => { if (k && !m.has(k)) m.set(k, v); };
  for (const v of Object.values(photos)) { if (!v || !v.n || !v.f) continue; const full = v.n.length < 118; if (full) put(A, sameSig(v.n), v); put(B, pnOf(v.n), v); if (/ноутбук|моноблок|laptop|notebook|\baio\b|gb.*(ssd|hdd)/i.test(v.n)) put(C, cfgOf(v.n), v); }
  const out = []; for (const x of items) { const k = photoKey(x.raw); if (photos[k] || hold[k]) continue; const nb = /^(Ноутбуки|Компьютеры и моноблоки)$/.test(x.cat) || /^\s*(ноутбук|моноблок)/i.test(x.raw);
    const c = nb ? cfgOf(x.raw) : '', v = A.get(sameSig(x.raw)) || B.get(pnOf(x.raw)) || (c && C.get(c)); if (v) out.push([x, v]); }
  return out;
}
