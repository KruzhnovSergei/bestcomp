/* Bestcomp — конфигуратор ПК: разбор характеристик из названий товаров и правила совместимости.
   Один файл для сайта (configurator.html) и для проверок/ИИ-консультанта (node).
   Характеристики берутся из названия товара (как в прайсах поставщиков), поэтому всё, что не распознано,
   помечается как «неизвестно», и такой товар либо не показывается в шаге, либо идёт с предупреждением. */
(function (G) {
  'use strict';

  // ---------- шаги конфигуратора ----------
  const SLOTS = [
    { id: 'cpu', name: 'Процессор', cat: 'Процессоры', need: true },
    { id: 'mb', name: 'Материнская плата', cat: 'Материнские платы', need: true },
    { id: 'ram', name: 'Оперативная память', cat: 'Оперативная память', need: true, qty: true },
    { id: 'gpu', name: 'Видеокарта', cat: 'Видеокарты' },
    { id: 'ssd', name: 'Накопитель (SSD)', cat: 'Накопители', need: true },
    { id: 'hdd', name: 'Второй диск (HDD/SSD)', cat: 'Накопители' },
    { id: 'cooler', name: 'Охлаждение процессора', cat: 'Охлаждение' },
    { id: 'psu', name: 'Блок питания', cat: 'Блоки питания', need: true },
    { id: 'case', name: 'Корпус', cat: 'Корпуса', need: true },
    { id: 'fan', name: 'Вентиляторы корпуса', cat: 'Охлаждение', qty: true, max: 8, def: 3 },
    { id: 'ctl', name: 'Контроллер подсветки', cat: 'Охлаждение' },
    { id: 'mon', name: 'Монитор', cat: 'Мониторы' },
  ];

  const low = s => String(s || '').toLowerCase().replace(/[®™©]/g, ' ').replace(/\s+/g, ' ');
  const num = s => parseFloat(String(s).replace(',', '.'));

  // ---------- процессоры ----------
  function cpuSocket(l) {
    if (/lga\s?2066|i[79][\s-]*[79]\d{3}x/.test(l)) return 'LGA2066';
    if (/lga\s?2011-?(3|v3)|e5-?\d{4}\s?v[34]|i7[\s-]*[56]8\d{2}k/.test(l)) return 'LGA2011-3';
    if (/lga\s?2011|e5-?\d{4}(\s?v2)?(?!\s?v[34])/.test(l)) return 'LGA2011';
    if (/lga\s?1851|core\s?ultra|ultra\s?[3579]\s?-?\s?2\d{2}/.test(l)) return 'LGA1851';
    if (/lga\s?1700|i[3579][\s-]*1[234]\d{3}|(^|\s)(core\s?)?[357][\s-]+(1[0-9]0|2[0-9]0)[a-z]?\b|\b(intel\s)?(pentium|celeron)\s?(gold\s)?(g7\d{3}|g6900|g7400)/.test(l)) return 'LGA1700';
    if (/lga\s?1200|i[3579][\s-]*1[01]\d{3}|(pentium|celeron)\s?(gold\s)?g6[45]\d{2}|g59\d{2}/.test(l)) return 'LGA1200';
    if (/lga\s?1151|i[3579][\s-]*[6-9]\d{3}|g[45]\d{3}|g39\d{2}/.test(l)) return 'LGA1151';
    if (/lga\s?1150|i[357][\s-]*4\d{3}|g3[2-4]\d{2}|g1[89]\d{2}|e3-?12\d{2}\s?v[34]/.test(l)) return 'LGA1150';
    if (/\bam5\b|ryzen\s?(ai\s?)?[3579]\s?[789]\d{3}|ryzen\s?[3579]\s?pro\s?[789]\d{3}/.test(l)) return 'AM5';
    if (/\bam4\b|ryzen\s?[3579]\s?(pro\s?)?[1-5]\d{3}|athlon\s?(\d{3}ge|3000g|silver|gold)/.test(l)) return 'AM4';
    if (/\bam3\+?\b|fx-?\d{4}|\bfm2\+?\b|a[468]-\d{4}|a10-|a12-/.test(l)) return 'Старый AMD';
    return '';
  }
  function cpuModel(l) {
    let m;
    if ((m = l.match(/ultra\s?([3579])\s?-?\s?(2\d{2})([a-z]*)/))) return { brand: 'intel', line: 'u' + m[1], num: +m[2], sfx: m[3] };
    if ((m = l.match(/i([3579])[\s-]*(\d{4,5})([a-z]*)/))) return { brand: 'intel', line: 'i' + m[1], num: +m[2], sfx: m[3] };
    if ((m = l.match(/(?:core\s?)([357])[\s-]+(\d{3})([a-z]?)/))) return { brand: 'intel', line: 'c' + m[1], num: +m[2], sfx: m[3] };
    if ((m = l.match(/(pentium|celeron)\s?(?:gold\s|dual\s?core\s|quad\s?core\s)?g?(\d{4})([a-z]*)/))) return { brand: 'intel', line: m[1], num: +m[2], sfx: m[3] };
    if ((m = l.match(/ryzen\s?([3579])\s?(?:pro\s?)?(\d{4})(x3d|xt|x|gt|ge|g|f)?/))) return { brand: 'amd', line: 'r' + m[1], num: +m[2], sfx: m[3] || '' };
    if ((m = l.match(/athlon\s?(\w+)/))) return { brand: 'amd', line: 'athlon', num: 0, sfx: m[1] };
    return null;
  }
  // нужна ли отдельная видеокарта (нет встроенной графики)
  function cpuIGPU(l, md) {
    if (/no[\s-]?graphics|без (встроенной )?графики|w\/o graphics|no ?igpu|discrete graphics required/.test(l)) return false;
    const xe = l.match(/xeon\s?e3-?\s?12\d(\d)/); if (xe) return xe[1] === '5'; // E3-12x5 — с графикой, 12x0 — без
    if (!md) return /graphics|uhd|radeon/.test(l) ? true : null;
    if (md.brand === 'intel') return !/f/.test(md.sfx);
    if (md.line === 'athlon') return true;
    if (md.num >= 7000 && md.num < 10000) return !/f/.test(md.sfx); // AM5: встроенная графика у всех, кроме F
    return /g/.test(md.sfx); // AM4: только G/GE
  }
  // примерное пиковое потребление процессора в играх/нагрузке, Вт (для расчёта блока питания)
  function cpuPower(l, md) {
    const t = l.match(/(?:tdp|pbp|ppt)?\s?(\d{2,3})\s?w\b/);
    if (!md) return t ? +t[1] * 1.4 : 120;
    if (md.brand === 'intel') {
      const k = /k/.test(md.sfx), hi = /[79]/.test(md.line.slice(-1));
      if (md.line.startsWith('u')) return hi ? 250 : 160;
      if (md.line === 'pentium' || md.line === 'celeron') return 60;
      if (md.line === 'i3' || md.line === 'c3') return 90;
      if (md.line === 'i5' || md.line === 'c5') return k ? 180 : 120;
      return k ? 250 : 180;
    }
    if (/x3d/.test(md.sfx)) return md.line === 'r9' ? 200 : 140;
    if (md.line === 'r9') return 230;
    if (/x/.test(md.sfx)) return md.num >= 7000 ? 150 : 140;
    return 90;
  }
  // нужен ли отдельный кулер (процессор без кулера в коробке)
  // кулер в комплекте считаем только если в названии явно указан BOX (или «с кулером»);
  // если не указано ни Tray, ни Box — считаем, что кулера нет (так продаёт большинство поставщиков)
  function cpuNeedsCooler(l, md) {
    if (/tray|oem|без кулера|w\/o cooler|no cooler|без вентил|,\s?tr$/.test(l)) return true;
    if (/with cooler|с кулером|wraith/.test(l)) return false;
    if (/(^|[^a-z])box([^a-z]|$)|бокс|в коробке/.test(l)) {
      if (!md) return null;
      if (md.brand === 'intel') return /k|x/.test(md.sfx) || md.line.startsWith('u'); // K/KF и Core Ultra продаются без кулера
      return /x/.test(md.sfx) && md.num >= 5000; // у Ryzen X/X3D новых серий кулера в коробке нет
    }
    return true;
  }

  // ---------- материнские платы ----------
  const CHIPSETS = {
    LGA1851: ['z890', 'b860', 'h810', 'w880', 'q870'],
    LGA1700: ['z790', 'h770', 'b760', 'z690', 'h670', 'b660', 'h610', 'q670', 'w680'],
    LGA1200: ['z590', 'h570', 'b560', 'h510', 'z490', 'h470', 'b460', 'h410', 'w480'],
    LGA1151: ['z390', 'h370', 'b365', 'b360', 'h310', 'z370', 'z270', 'h270', 'b250', 'h110', 'b150', 'h170', 'z170', 'c236', 'c232', 'c246', 'c242'],
    AM5: ['x870e', 'x870', 'b850', 'b840', 'x670e', 'x670', 'b650e', 'b650', 'a620'],
    AM4: ['x570', 'b550', 'a520', 'x470', 'b450', 'x370', 'b350', 'a320'],
    'LGA2011-3': ['x99', 'c612'], LGA2011: ['x79', 'c602'], LGA2066: ['x299'], LGA1150: ['z97', 'h97', 'z87', 'h87', 'b85', 'h81'],
  };
  function mbChipset(l) {
    for (const [s, list] of Object.entries(CHIPSETS)) for (const c of list) {
      const re = new RegExp('(^|[^a-z0-9])' + c + '([a-z]{0,4})(?![0-9])'); // b460gtq, h610m-f, b760max
      if (re.test(l)) return { socket: s, chipset: c };
    }
    return null;
  }
  function mbSocket(l, ch) {
    if (/lga\s?1851/.test(l)) return 'LGA1851';
    if (/lga\s?1700/.test(l)) return 'LGA1700';
    if (/lga\s?1200/.test(l)) return 'LGA1200';
    if (/lga\s?115[01]/.test(l)) return /1150/.test(l) ? 'LGA1150' : 'LGA1151';
    if (/lga\s?2066/.test(l)) return 'LGA2066';
    if (/lga\s?2011-?(3|v3)/.test(l)) return 'LGA2011-3';
    if (/lga\s?2011/.test(l)) return ch && ch.socket === 'LGA2011-3' ? 'LGA2011-3' : 'LGA2011';
    if (/\bam5\b/.test(l)) return 'AM5';
    if (/\bam4\b/.test(l)) return 'AM4';
    return ch ? ch.socket : '';
  }
  function ddrOf(l) {
    if (/ddr5|(^|[^a-z])d5([^a-z0-9]|$)|pc5-/.test(l)) return 'DDR5';
    if (/ddr4|(^|[^a-z])d4([^a-z0-9]|$)|pc4-/.test(l)) return 'DDR4';
    if (/ddr3|pc3l?-/.test(l)) return 'DDR3';
    return '';
  }
  function ffOf(l, kind) {
    if (/e-?atx|eatx|ssi-?eeb/.test(l)) return 'E-ATX';
    if (/mini-?itx|(^|[^a-z])itx/.test(l)) return 'ITX';
    if (/m-?atx|matx|micro[\s-]?atx|μatx|uatx/.test(l)) return 'mATX';
    if (/(^|[^a-z-])atx/.test(l)) return 'ATX';
    if (kind === 'mb') { // по названию модели: B760M, A520M, H610M, B650M → mATX; «-I» → ITX
      if (/aigo\s?b760\s?max/.test(l)) return 'mATX'; // ~21×18 см, крепления Micro-ATX — по фото платы владельца 25.12.2026
      if (/(^|[^a-z0-9])[abhxzwq]\d{3}e?-?i([^a-z0-9]|$)|\bitx\b|-i\s?(gaming|wifi)/.test(l)) return 'ITX';
      if (/(^|[^a-z0-9])[abhxzwq]\d{3}e?m([^a-z]|$)|(^|[^a-z0-9])[abhxzwq]\d{3}e?\s?m-|\bm-?plus|\bmortar\b|\bpro\s?m/.test(l)) return 'mATX';
      // модель без «M»/«I» (Z890 UD, X870E-PLUS, B650 EAGLE) — обычно полноразмерная ATX
      if (/(^|[^a-z0-9])(z[789]\d0|x[5-8][7]0e?|b[5-8][56]0e?|x299|x99)([\s-](plus|ud|aorus|tomahawk|gaming|eagle|elite|hero|prime|tuf|rog|strix|pro|carbon|edge|steel|taichi|wifi|ax|a|p|f|e|d4)|$)/.test(l) && !/max|mini|micro/.test(l)) return 'ATX';
    }
    return '';
  }
  // слот M.2 на плате: 'yes' | 'no' | '?' (поставщики пишут не всегда) + число слотов, если указано
  const M2_NO_CH = /^(h61|h81|b85|h87|z87|h110)$/, M2_UNK_CH = /^(h97|z97|b150|h170|z170|b250|h270|z270|h310|h410|b460|a320|x99|c612|x79|c602|c23[26]|c24[26])$/;
  const M2_NO_MODEL = /ex-?b150m-?v3/;
  // платы с модифицированным BIOS (Xeon E3 v5/v6 на обычном чипсете) — со слов магазина
  const XEON_MOD = /ex-?b150m-?v3/;
  function m2Of(l, ch) {
    if (/без\s?m\.?2|no\s?m\.?2|w\/o\s?m\.?2/.test(l)) return { m2: 'no', m2n: 0 };
    let m, n = 0;
    if ((m = l.match(/(\d)\s?[x×х*]?\s?m\.?2(?!\.\d)|m\.?2\s?[x×х*]\s?(\d)|nvme[\d.]*\s?[x×х*]\s?(\d)|(\d)\s?[x×х]\s?nvme/))) n = +(m[1] || m[2] || m[3] || m[4]);
    if (/m\.?2|nvme/.test(l)) return { m2: 'yes', m2n: n || 0 };
    if (M2_NO_MODEL.test(l) || M2_NO_CH.test(ch)) return { m2: 'no', m2n: 0 };
    if (!ch || M2_UNK_CH.test(ch)) return { m2: '?', m2n: 0 };
    return { m2: 'yes', m2n: 0 };
  }
  // LGA1151 бывает двух несовместимых видов: 100/200-я серия плат (6–7 поколение) и 300-я «v2» (8–9 поколение)
  const GEN1151 = { v1: '6–7-го поколения', v2: '8–9-го поколения (LGA1151 v2)' };
  function mbGen1151(l, ch) {
    if (/1151\s?-?v2/.test(l) || /^(h310|b360|b365|h370|z370|z390|c246|c242)$/.test(ch)) return 'v2';
    if (/^(h110|b150|h170|z170|b250|h270|z270|c232|c236)$/.test(ch)) return 'v1';
    return '';
  }
  function cpuGen1151(l, md) {
    if (/xeon\s?e3-?\s?12\d{2}\s?v[56]/.test(l)) return 'v1';
    if (/xeon\s?e-?\s?21\d{2}/.test(l)) return 'v2';
    if (!md) return '';
    if (/^[ic]/.test(md.line) && md.line.length === 2) { const g = Math.floor(md.num / 1000); return g === 6 || g === 7 ? 'v1' : g === 8 || g === 9 ? 'v2' : ''; }
    if (md.line === 'pentium' || md.line === 'celeron') { const n = md.num; if (n >= 3900 && n < 3999 || n >= 4400 && n <= 4620) return 'v1'; if (n >= 4900 && n < 5000 || n >= 5400 && n < 6000) return 'v2'; }
    return '';
  }
  const FF_RANK = { ITX: 1, mATX: 2, ATX: 3, 'E-ATX': 4 };

  // ---------- память ----------
  const ramPlat = sk => /^AM/i.test(sk || '') ? 'amd' : /^LGA/i.test(sk || '') ? 'intel' : '';
  function ramInfo(l) {
    const so = /so-?dimm|sodimm|ноутбук|notebook|laptop/.test(l);
    let gb = 0, n = 1, m;
    if ((m = l.match(/(\d)\s?[x×х\*]\s?(\d{1,3})\s?gb/))) { n = +m[1]; gb = n * +m[2]; }
    else if ((m = l.match(/(\d{1,3})\s?gb\s?\(?\s?(\d)\s?[x×х\*]\s?(\d{1,3})/))) { gb = +m[1]; n = +m[2]; }
    else if ((m = l.match(/(\d{1,3})\s?gb/))) gb = +m[1];
    const f = (l.match(/(\d{4})\s?(mhz|mt\/s|мгц)/) || [])[1];
    let ddr = ddrOf(l);
    if (!ddr && f) ddr = +f >= 4800 ? 'DDR5' : +f >= 2133 ? 'DDR4' : 'DDR3';
    // память с пометкой «(Intel)» без AMD — только для плат Intel (и наоборот); «Intel/AMD» — универсальная
    const vI = /\(\s*intel\s*\)|for intel|только для intel/.test(l) && !/amd/.test(l), vA = /\(\s*amd\s*\)|for amd|только для amd/.test(l) && !/intel/.test(l);
    return { so, gb, sticks: n, mhz: f ? +f : 0, ddr, ...(vI ? { only: 'intel' } : vA ? { only: 'amd' } : {}) };
  }

  // ---------- видеокарты: чип → потребление (Вт) и класс ----------
  const GPU = [
    // [шаблон, название, Вт, класс 1..10]
    [/rtx\s?5090/, 'RTX 5090', 575, 10], [/rtx\s?5080/, 'RTX 5080', 360, 9], [/rtx\s?5070\s?ti/, 'RTX 5070 Ti', 300, 8.5], [/rtx\s?5070/, 'RTX 5070', 250, 7.5],
    [/rtx\s?5060\s?ti/, 'RTX 5060 Ti', 180, 6.5], [/rtx\s?5060/, 'RTX 5060', 145, 5.8], [/rtx\s?5050/, 'RTX 5050', 130, 4.8],
    [/rtx\s?4090/, 'RTX 4090', 450, 9.5], [/rtx\s?4080/, 'RTX 4080', 320, 8.5], [/rtx\s?4070\s?ti/, 'RTX 4070 Ti', 285, 7.8], [/rtx\s?4070\s?super/, 'RTX 4070 Super', 220, 7.3], [/rtx\s?4070/, 'RTX 4070', 200, 6.8],
    [/rtx\s?4060\s?ti/, 'RTX 4060 Ti', 165, 6], [/rtx\s?4060/, 'RTX 4060', 115, 5.3],
    [/rtx\s?3090/, 'RTX 3090', 350, 7.5], [/rtx\s?3080\s?ti/, 'RTX 3080 Ti', 350, 7.3], [/rtx\s?3080/, 'RTX 3080', 320, 7], [/rtx\s?3070\s?ti/, 'RTX 3070 Ti', 290, 6.2], [/rtx\s?3070/, 'RTX 3070', 220, 6],
    [/rtx\s?3060\s?ti/, 'RTX 3060 Ti', 200, 5.5], [/rtx\s?3060/, 'RTX 3060', 170, 4.8], [/rtx\s?3050/, 'RTX 3050', 130, 3.6],
    [/rtx\s?2080\s?ti/, 'RTX 2080 Ti', 260, 5.5], [/rtx\s?2080/, 'RTX 2080', 225, 4.9], [/rtx\s?2070/, 'RTX 2070', 185, 4.4], [/rtx\s?2060/, 'RTX 2060', 160, 3.9],
    [/gtx\s?1660/, 'GTX 1660', 125, 3.2], [/gtx\s?1650/, 'GTX 1650', 75, 2.5], [/gtx\s?1080/, 'GTX 1080', 180, 3.8], [/gtx\s?1070/, 'GTX 1070', 150, 3.3], [/gtx\s?1060/, 'GTX 1060', 120, 2.7], [/gtx\s?1050/, 'GTX 1050', 75, 1.8],
    [/gt\s?1030/, 'GT 1030', 30, 0.8], [/gt\s?730/, 'GT 730', 38, 0.4], [/gt\s?710/, 'GT 710', 19, 0.3], [/gt\s?610|gt\s?210|gt\s?220/, 'Старая GeForce', 30, 0.2],
    [/rx\s?9070\s?xt/, 'RX 9070 XT', 304, 8], [/rx\s?9070/, 'RX 9070', 220, 7.5], [/rx\s?9060\s?xt/, 'RX 9060 XT', 180, 6], [/rx\s?9060/, 'RX 9060', 150, 5.3],
    [/rx\s?7900\s?xtx/, 'RX 7900 XTX', 355, 8.5], [/rx\s?7900\s?xt/, 'RX 7900 XT', 315, 8], [/rx\s?7900\s?gre/, 'RX 7900 GRE', 260, 7.2], [/rx\s?7800\s?xt/, 'RX 7800 XT', 263, 7], [/rx\s?7700\s?xt/, 'RX 7700 XT', 245, 6.3],
    [/rx\s?7600\s?xt/, 'RX 7600 XT', 190, 5.2], [/rx\s?7600/, 'RX 7600', 165, 5],
    [/rx\s?6950/, 'RX 6950 XT', 335, 7.2], [/rx\s?6900/, 'RX 6900 XT', 300, 7], [/rx\s?6800/, 'RX 6800', 250, 6.4], [/rx\s?6750/, 'RX 6750 XT', 250, 5.6], [/rx\s?6700/, 'RX 6700 XT', 230, 5.4],
    [/rx\s?6650/, 'RX 6650 XT', 180, 4.8], [/rx\s?6600/, 'RX 6600', 132, 4.3], [/rx\s?6500/, 'RX 6500 XT', 107, 2.4], [/rx\s?6400/, 'RX 6400', 53, 1.8],
    [/rx\s?5[67]00/, 'RX 5600/5700', 180, 3.8], [/rx\s?5[5]00/, 'RX 5500', 130, 2.8], [/rx\s?5[89]0/, 'RX 580/590', 185, 2.6], [/rx\s?5[67]0/, 'RX 560/570', 120, 1.8], [/rx\s?550/, 'RX 550', 50, 0.9],
    [/arc\s?b580/, 'Arc B580', 190, 5.5], [/arc\s?b570/, 'Arc B570', 150, 4.8], [/arc\s?a770/, 'Arc A770', 225, 5], [/arc\s?a750/, 'Arc A750', 225, 4.6], [/arc\s?a380/, 'Arc A380', 75, 1.8], [/arc\s?a310/, 'Arc A310', 75, 1.2],
  ];
  function gpuInfo(l) { for (const [re, name, w, tier] of GPU) if (re.test(l)) return { chip: name === 'GTX 1660' ? (/1660\s?ti(?![a-z])/.test(l) ? 'GTX 1660 Ti' : /1660\s?s(uper)?(?![a-z])/.test(l) ? 'GTX 1660 Super' : name) : name, w, tier: name === 'RTX 3050' && /6\s?gb/.test(l) ? 3.0 : name === 'GTX 1660' && /ti|super/.test(l) ? 3.5 : tier }; return null; }

  // ---------- накопители ----------
  function diskInfo(l) {
    if (/enclosure|бокс|корпус для|кейс для|карман|docking|док-станц|caddy|салазк|креплен|переходник|адаптер|кард-?ридер|card ?reader|флеш|flash ?drive|usb\s?(drive|stick|флеш)|microsd|sd card|карта памяти|внешн|external|portable|ssd kit/.test(l)) return null;
    let gb = 0, m;
    const lv = l.replace(/tbw\s*:?\s*\d+(?:[.,]\d+)?\s?(tb|pb)?|\d+(?:[.,]\d+)?\s?(tb|pb)?\s?tbw|ресурс[^,;]*|endurance[^,;]*/g, ' '); // TBW — ресурс записи, не объём
    if ((m = lv.match(/(\d+(?:[.,]\d+)?)\s?tb/))) gb = num(m[1]) * 1000;
    else if ((m = lv.match(/(?:^|\D)(\d{3,4})\s?gb/))) gb = +m[1]; // не из артикула («ABSNE19512GB 512GB» — это 512 ГБ)
    let type = '';
    if (/nvme|m\.?2|pcie|pci-e|2280|gen\s?[345]/.test(l) && !/sata.*m\.?2\s?sata|m\.?2\s?sata/.test(l)) type = 'NVMe';
    else if (/m\.?2.*sata|m\.?2\s?sata/.test(l)) type = 'M.2 SATA';
    else if (/ssd|твердотель/.test(l)) type = 'SATA SSD';
    else if (/hdd|жестк|жёстк|hard (disk|drive)|7200|5400|rpm|barracuda|wd (blue|purple|red)|skyhawk|ironwolf|toshiba/.test(l)) type = 'HDD';
    if (!type || !gb) return null;
    if (/purple|skyhawk|surveillance|видеонаблюд/.test(l)) type += ' (для видеонаблюдения)';
    return { type, gb };
  }

  // ---------- блоки питания ----------
  function psuInfo(l) {
    if (/ноутбук|notebook|laptop|адаптер|adapter|для камер|видеонаблюд|cctv|hikvision|dahua|led driver|для светодиод|type-?c|зарядн|charger|\bpoe\b|\bdc\s?\d|тестер|tester|переходник|удлинит|\d[.,]\d\s?\*\s?\d[.,]?\d*\s?mm/.test(l)) return null;
    let m, w = 0; const re = /(\d{3,4})\s?(w|вт|watt)\b/g; while ((m = re.exec(l))) w = Math.max(w, +m[1]);
    if (!w && (m = l.match(/(?:^|[^\d])(\d{3,4})(?:[^\d]|$)/)) && /блок питания|power supply|psu|80\s?\+|80plus/.test(l)) w = +m[1];
    if (w < 250 || w > 2500) return null;
    const cert = (l.match(/(bronze|silver|gold|platinum|titanium)/) || l.match(/80\s?\+?\s?(?:plus\s?)?(white|standard|standart)/) || [])[1] || '';
    const sfx = /sfx/.test(l);
    return { w, cert, sfx, modular: /modular|модульн/.test(l) && !/non[-\s]?modular|немодульн/.test(l) };
  }

  // ---------- размеры: что влезает в корпус ----------
  // dims читает и названия поставщиков («ДлVGAдо350мм, Выс.кул до 170мм»), и описания товаров из «Склад и касса» («видеокарта — до 310 мм»)
  function dims(t) { const l = low(t), o = {}; let m;
    if ((m = l.match(/(?:vga|видеокарт)[^\d;.]{0,22}(\d{3})\s?(?:mm|мм)/))) o.vga = +m[1];
    if ((m = l.match(/(?:cpu\s*высота\s*|выс[^,;\d]{0,30}кул[^,;\d]{0,14}|кулер\S*\s+процессора[^\d;]{0,8}|башенн\S*\s+кулер[^\d;]{0,14})(\d{3})\s?(?:mm|мм)?/))) o.cool = +m[1];
    if ((m = l.match(/вентилятор\S*[^\d;]{0,8}до\s*(\d{1,2})\s?[x×х*]\s?120/) || l.match(/(\d{1,2})\s+мест[^\d;]{0,18}120/) || l.match(/спереди\s+(\d)\s?[x×х*]\s?120/))) o.fmax = +m[1];
    else if (/(fan|cooler)\s*pos|cooler\s*:\s*front/.test(l)) { let n = 0; for (const x of l.matchAll(/(?:left|top|rear|front|bottom|right)[^\d]{0,3}(\d)(?:\s?[x*×]\s?12\s?cm|(?=[,;]))|bottom\*(\d)/g)) n += +(x[1] || x[2]); if (n) o.fmax = n; }
    if (/(водян\S*\s+охлажд|сво)[^;.\n]{0,8}не поддерж/.test(l)) o.aio = 0;
    return o; }
  // корпуса, у которых размеров нет в названии: свои — из описаний оптового каталога (24.12.2026), CC310 — с сайта Deepcool
  const CASES = [[/cb003b/, { vga: 200, cool: 148, fmax: 0, aio: 0 }], [/ay-?case a1/, { vga: 250, cool: 140, fmax: 2, aio: 0 }], [/fox t1[02]\b/, { vga: 310, cool: 165, fmax: 8 }], [/fox t13\b/, { vga: 320, cool: 165, fmax: 7 }],
    [/fox t6\b/, { vga: 325, cool: 155, fmax: 5, aio: 0 }], [/fox m15\b/, { vga: 420, cool: 180, fmax: 13 }], [/xingyao 360/, { vga: 420, cool: 170, fmax: 11 }], [/lc-wantian/, { vga: 410, cool: 157, fmax: 7 }], [/\bcc310\b/, { vga: 280, cool: 160, fmax: 2, aio: 0 }],
    [/\bcc550 4f\b/, { vga: 317, cool: 163, fmax: 8 }],
    [/jonsbo d400/, { ff: 'ATX' }], [/ruix halo x/, { ff: 'ATX' }], [/thermaltake view 51/, { ff: 'E-ATX' }]]; // CC550 4F: 4 ARGB уже стоят — дешевле «корпус + вентиляторы + контроллер»
  // сколько вентиляторов уже стоит в корпусе (места под вентиляторы «Cooler Fan Position…» — это не вентиляторы)
  function fansIn(l) {
    if (/без\s+(вентил|кулер)|no\s+fans?|w\/o\s+fans?|without\s+fans?/.test(l)) return 0;
    const t = l.replace(/cooler\s*(fan\s*)?pos(ition)?\s*:?.*$|cooler\s*:\s*front.*$/, ''); let n = 0;
    for (const m of t.matchAll(/(\d)\s?[x×х*]\s?(?:auto\s*)?(?:a?rgb\s*)?[x×х]?\s?(?:12\s?(?:cm|см|argb)|(?:120|140)\s?(?:mm|мм)|fan)/g)) n += +m[1];
    if (!n) { const m = t.match(/\b([3-6])f\b/) || t.match(/(\d)\s?\*\s?a?rgb\s*fan/); if (m) n = +m[1]; }
    return n || (/установлен\S*\s+(кулер|вентил)|\bfans?\b|вентил/.test(t) ? 1 : 0); }
  // примерная длина видеокарты, мм: точная известна у немногих, остальные — по числу вентиляторов и классу (с запасом)
  function gpuLen(l, chip) {
    if (/1660/.test(l)) return 230; // короткие, двухвентиляторные (владелец, 24.12.2026)
    if (/3060\s?ti.*gaming x(?! trio)/.test(l)) return 278; if (/3080.*ventus/.test(l)) return 305;
    if (/low\s?profile|низкопроф|\blp\b/.test(l)) return 185;
    if (/^(gt\s?\d{3,4})$/i.test(chip || '')) return 180;
    if (/1\s*(кулер|fan)|stormx|\bitx\b/.test(l)) return 200;
    if (/(5070\s?ti|50[89]0|40[89]0|3090|9070)/.test(l)) return 330;
    if (/3\s*(кулера|fans?)|3xfan|trio\b|tripple|triple|ventus 3x|infinity|gaming oc|\btuf\b|swift/.test(l)) return 320;
    if (/(3070|3080|4070|5070|2080|6[789]00|7[789]00)/.test(l)) return 300;
    return 270; }
  const coolerH = (l, aio) => { if (aio) return 0; const m = l.match(/(\d{2,3})\s?[x×х*]\s?(\d{2,3})\s?[x×х*]\s?(\d{3})(?!\d)/); if (m && +m[3] >= 100 && +m[3] <= 180) return +m[3]; const h = l.match(/высот[^\d]{0,8}(\d{3})/); return h ? +h[1] : /80\s?mm fan/.test(l) ? 125 : /башенн|\d\s*труб|ak[46]\d0|ag[4-6]\d0/.test(l) ? 158 : 0; };
  // вентиляторы 120 мм для корпуса, поштучно
  function fanInfo(l) {
    if (!/кулер|вентилят|\bfan|cooler/.test(l) || !/120/.test(l) || /процессор|cpu|lga|am[45]\b|башен|liquid|водян|жидкост|радиатор для|radiator|видеокарт|ноутбук|kit\b|3\s?[x*]\s?120|\bpack\b|контрол|хаб|hub|блок питания/.test(l)) return null;
    return { mm: 120, rev: /реверс|reverse/.test(l), argb: /argb|frgb|drgb/.test(l), molex: /molex|молекс/.test(l), led: /\bled\b|rgb|подсветк/.test(l), white: /white|бел/.test(l) }; }

  // контроллер с пультом: без него (или без разъёма ARGB 5V на плате) цвета ARGB-вентиляторов не переключить
  function ctlInfo(l) { return /контрол|controller|argb\s*hub/.test(l) && /argb|rgb|подсветк/.test(l) && !/корпус|\bcase\b|кулер для|liquid/.test(l) ? { remote: /пульт|remote/.test(l) } : null; }

  // ---------- корпуса ----------
  function caseInfo(l) {
    if (/декоратив|led strip|коробк|подсветк|экран для|вентилятор(?!.*корпус)|fan kit|кабель|riser|держатель|кронштейн/.test(l) && !/(^|[^a-z])(e-?atx|m-?atx|matx|atx|itx)([^a-z]|$)/.test(l)) return null;
    // корпус часто поддерживает несколько форматов («ITX, MicroATX, ATX») — берём самый большой
    let ff = ffOf(l, 'case');
    if (/e-?atx|eatx/.test(l)) ff = 'E-ATX'; else if (/(^|[^a-z-])atx/.test(l.replace(/m(icro)?[\s-]?atx|matx|mini-?itx/g, ' '))) ff = 'ATX'; else if (ff === 'ITX' && /m-?atx|matx|micro[\s-]?atx/.test(l)) ff = 'mATX';
    const psuW = (() => { if (/w\/o psu|без (б\/п|бп|блока)|no psu|without psu/.test(l)) return 0; const m = l.match(/(?:psu|бп|б\/п|блок питания)[^0-9]{0,15}(\d{3})\s?w|(\d{3})\s?w[^,;]{0,15}(psu|бп|б\/п)/); return m ? +(m[1] || m[2]) : 0; })();
    const kn = CASES.find(([re]) => re.test(l));
    return { ff, psuW, ...dims(l), ...(kn ? kn[1] : {}), fans: fansIn(l) };
  }

  // ---------- охлаждение процессора ----------
  function coolerInfo(l) {
    if (/термопаст|thermal (paste|grease|pad)|термопрокладк|контроллер|controller|хаб|hub|разветвит|splitter|для ноутбук|подставк|видеокарт|\bvga\b|памят|\bram\b|\bssd\b|радиатор для|кабель|для корпуса|case fan/.test(l)) return null;
    if (/креплен|рамк|bracket|mounting kit/.test(l) && !/кулер|cooler|tower|aio|liquid|водян/.test(l)) return null;
    const aio = /водян|liquid|(^|[^a-z])aio([^a-z]|$)|жидкост|сво(\s|$)|водоблок|(240|280|360|420)\s?mm/.test(l);
    // вентиляторы для корпуса/БП (FAN8025, 12025 и т.п.) — не процессорный кулер
    if (/(psu|case|корпус|бп)[\s\/]|fan\s?\d{4}|\b(80|92|120|140)\s?[x×х]\s?(80|92|120|140)\s?[x×х]\s?\d{2}|brushless|вентилятор(?!.*(процессор|cpu))/.test(l) && !aio) return null;
    const air = /кулер|cooler|tower|башн/.test(l) && /процессор|cpu|tower|башн|тепл\S*\s?труб|heat\s?pipe|tdp|lga|am[45]|\bak\d{3}|gammax|\bag\d{3}|ice\s?(edge|blade)|hyper\s?212|freezer|assassin|peerless|phantom|frozn|se-\d{3}|pccooler|id-?cooling|deepcool|thermalright|arctic|noctua|be quiet|zalman|cooler master/.test(l);
    if (!aio && !air) return null;
    const tdp = +((l.match(/tdp[^0-9]{0,6}(\d{2,3})/) || l.match(/(\d{3})\s?w\b/) || [])[1] || 0);
    const nx = l.match(/([23])\s?[xх*]\s?(120|140)(?!\d)/); // «2x120mm» — радиатор 240 мм, а не 120
    const rad = nx ? nx[1] * nx[2] : +((l.match(/(120|240|280|360|420)\s?mm/) || [])[1] || 0);
    const socks = [];
    if (/1851/.test(l)) socks.push('LGA1851'); if (/1700/.test(l)) { socks.push('LGA1700'); if (!/1851/.test(l)) socks.push('LGA1851'); } /* крепление у LGA1851 и LGA1700 одинаковое */ if (/1200|115[01x]/.test(l)) socks.push('LGA1200', 'LGA1151', 'LGA1150');
    if (/am5/.test(l)) socks.push('AM5'); if (/am4/.test(l)) socks.push('AM4');
    // у DeepCool AG/AK/AN/AS в прайсе просто «AMD» — это крепление AM4 и AM5
    if (!/am[45]/.test(l) && /deepcool\s+(ag|ak|an|as)\d{3}/.test(l) && /amd/.test(l)) socks.push('AM5', 'AM4');
    if (/intel/.test(l) && !socks.length) socks.push('Intel');
    return { aio, rad, tdp, socks };
  }

  // ---------- мониторы ----------
  function monInfo(l) {
    if (/кронштейн|держател|подставк|стойк|\bstand\b|\barm\b|mount|креплен|north bayou|кабель/.test(l) && !/^\.?(монитор|monitor\s(?!arm))/.test(l)) return null;
    let d = (l.match(/(\d{2}(?:[.,]\d)?)\s?("|”|″|“|''|'|inch|дюйм)/) || [])[1];
    if (!d) { const k = l.match(/(?:^|[\s(])(2[2-9]|3[24])(?![0-9]*\s?hz)[a-z0-9]+(?=[\s,)]|$)/) || l.match(/(?:^|[\s(])[a-z]{1,3}-?(2[2-9]|3[24])[a-z0-9-]*(?=[\s,)]|$)/); if (k) d = k[1]; }
    const hz = +((l.match(/(\d{2,3})\s?hz/) || [])[1] || 0);
    const res = /3840|4k|uhd/.test(l) ? '4K' : /2560|2k|qhd|1440/.test(l) ? '2K' : /1920|fhd|1080/.test(l) ? 'Full HD' : '';
    return { inch: d ? num(d) : 0, hz, res };
  }

  // ---------- разбор одного товара под шаг ----------
  // item: {n: название, cat: категория, p: цена}
  // Видеокарты старых поколений с коротким названием («GTX 1660TI 6GB», «RTX 3070 8GB») — б/у, хотя поставщик это не пишет (подтвердил владелец 24.12.2026).
  // f.hid: клиенту показываем «Б/У», но в сборки ставим как обычные — новых дешёвых карт нет. f.used при этом остаётся false.
  const hidUsed = (f, n) => /^(GTX\s?(9|10|16)\d\d|RTX\s?20\d\d|RTX\s?30(60|70|80|90)|RTX\s?40\d\d|RX\s?[56]\d\d\d)/i.test(String(f.chip || '')) && !/gddr|\d\s?-?bit|clock|mhz|engine|hdmi|pci/i.test(n);
  const USED = /б\s?\/\s?у|б\.у\.?(\s|$)|(^|\s)бу(\s|$)|pulled|\bused\b|refurb/;
  function parse(item) {
    const f = parse0(item); if (f) { const l = low(item.n); f.used = USED.test(l); if (!f.used && f.slot === 'gpu' && hidUsed(f, item.n)) f.hid = true; if (/уценк/.test(l)) f.disc = true; } return f;
  }
  function parse0(item) {
    const l = low(item.n), c = /jungle leopard as-01/.test(l) ? 'Корпуса' : item.cat; // этот корпус у поставщика лежит в охлаждении
    if (c === 'Процессоры') { const md = cpuModel(l); const s = cpuSocket(l); if (!s || /кулер|cooler|термопаст/.test(l) && !md) return null;
      return { slot: 'cpu', socket: s, md, igpu: cpuIGPU(l, md), w: cpuPower(l, md), needCooler: cpuNeedsCooler(l, md), g1151: s === 'LGA1151' ? cpuGen1151(l, md) : '', xeonE3: ((l.match(/xeon\s?e3-?\s?12\d{2}\s?(v[56])/) || [])[1]) || '' }; }
    if (c === 'Материнские платы') { const ch = mbChipset(l); const s = mbSocket(l, ch); if (!s) return null;
      let ddr = ddrOf(l); if (!ddr) ddr = s === 'AM5' || s === 'LGA1851' ? 'DDR5' : /AM4|LGA1200|LGA1151|LGA1150/.test(s) ? 'DDR4' : /LGA2011-3|LGA2066/.test(s) ? 'DDR4' : /LGA2011$|LGA1150/.test(s) ? 'DDR3' : '';
      const slots = /(^|[^0-9])2\s?[x×х]\s?ddr|2\s?dimm|2xdimm/.test(l) ? 2 : /4\s?[x×х]\s?ddr|4\s?dimm|4xdimm/.test(l) ? 4 : 0;
      const ff = ffOf(l, 'mb');
      const chs = ch ? ch.chipset : '';
      return { slot: 'mb', socket: s, chipset: chs, ddr, ff, ramSlots: slots || (ff === 'ITX' ? 2 : 0), ...m2Of(l, chs), g1151: s === 'LGA1151' ? mbGen1151(l, chs) : '', xeonOK: /xeon/.test(l) || /^c23[26]$/.test(chs) || XEON_MOD.test(l) }; }
    if (c === 'Оперативная память') { const r = ramInfo(l); if (r.so || !r.ddr || !r.gb) return null; return { slot: 'ram', ...r }; }
    if (c === 'Видеокарты') { const g = gpuInfo(l); if (!g) return null; return { slot: 'gpu', ...g, len: gpuLen(l, g.chip) }; }
    if (c === 'Накопители') { const d = diskInfo(l); if (!d) return null; return { slot: 'disk', ...d }; }
    if (c === 'Блоки питания') { const p = psuInfo(l); if (!p) return null; return { slot: 'psu', ...p }; }
    if (c === 'Корпуса') { const k = caseInfo(l); if (!k || !k.ff) return null; return { slot: 'case', ...k }; }
    if (c === 'Охлаждение') { const k = coolerInfo(l); if (!k) { const ct = ctlInfo(l); if (ct) return { slot: 'ctl', ...ct }; const fn = fanInfo(l); return fn ? { slot: 'fan', ...fn } : null; } return { slot: 'cooler', ...k, h: coolerH(l, k.aio) }; }
    if (c === 'Мониторы') { const k = monInfo(l); if (!k || !k.inch) return null; return { slot: 'mon', ...k }; }
    return null;
  }
  const slotOfKind = { cpu: ['cpu'], mb: ['mb'], ram: ['ram'], gpu: ['gpu'], disk: ['ssd', 'hdd'], psu: ['psu'], case: ['case'], cooler: ['cooler'], fan: ['fan'], ctl: ['ctl'], mon: ['mon'] };

  // ---------- правила совместимости ----------
  // build: {cpu:{x,f}, mb:{...}, ram:{x,f,q}, ...} где x — товар, f — разобранные характеристики
  const FF_OK = (caseFF, mbFF) => !caseFF || !mbFF || (FF_RANK[caseFF] || 3) >= (FF_RANK[mbFF] || 3);

  // можно ли поставить кандидата в слот при уже выбранных деталях: возвращает '' (можно) или причину запрета
  function blocks(slot, f, b) {
    const cpu = b.cpu && b.cpu.f, mb = b.mb && b.mb.f, ram = b.ram && b.ram.f, cs = b.case && b.case.f;
    switch (slot) {
      case 'cpu': if (mb && mb.socket !== f.socket) return `сокет ${f.socket}, а у платы ${mb.socket}`;
        if (mb && f.g1151 && mb.g1151 && f.g1151 !== mb.g1151) return `процессор ${GEN1151[f.g1151]}, а плата под ${GEN1151[mb.g1151]}`;
        break;
      case 'mb':
        if (cpu && cpu.socket !== f.socket) return `сокет ${f.socket}, а у процессора ${cpu.socket}`;
        if (cpu && cpu.g1151 && f.g1151 && cpu.g1151 !== f.g1151) return `плата под ${GEN1151[f.g1151]}, а процессор ${GEN1151[cpu.g1151]}`;
        if (f.m2 === 'no' && [b.ssd, b.hdd].some(d => d && isM2(d.f))) return 'на плате нет слота M.2 под выбранный накопитель';
        if (ram && f.ddr && ram.ddr !== f.ddr) return `плата под ${f.ddr}, а память ${ram.ddr}`;
        if (ram && ram.only && ramPlat(f.socket) && ram.only !== ramPlat(f.socket)) return `память только для ${ram.only === 'intel' ? 'Intel' : 'AMD'}, а плата ${ramPlat(f.socket) === 'intel' ? 'Intel' : 'AMD'}`;
        if (cs && !FF_OK(cs.ff, f.ff)) return `плата ${f.ff} не влезет в корпус ${cs.ff}`;
        break;
      case 'ram': if (mb && mb.ddr && mb.ddr !== f.ddr) return `память ${f.ddr}, а плата под ${mb.ddr}`;
        if (mb && f.only && ramPlat(mb.socket) && f.only !== ramPlat(mb.socket)) return `память только для ${f.only === 'intel' ? 'Intel' : 'AMD'}, а плата ${ramPlat(mb.socket) === 'intel' ? 'Intel' : 'AMD'}`;
        break;
      case 'case': if (mb && !FF_OK(f.ff, mb.ff)) return `в корпус ${f.ff} не влезет плата ${mb.ff}`; break;
      case 'cooler': if (cpu && f.socks.length && !f.socks.includes(cpu.socket) && !(f.socks.includes('Intel') && /^LGA/.test(cpu.socket))) return `нет крепления под ${cpu.socket}`; break;
      case 'ssd': if (f.type === 'HDD') return 'для системы нужен SSD';
        if (mb && mb.m2 === 'no' && isM2(f)) return 'на плате нет слота M.2 — нужен SATA SSD'; break;
      case 'hdd': if (mb && mb.m2 === 'no' && isM2(f)) return 'на плате нет слота M.2'; break;
    }
    return '';
  }

  const isM2 = f => f && /^(NVMe|M\.2)/.test(f.type);
  // мощность, которую нужно закладывать на блок питания
  function powerNeed(b) {
    const cpu = b.cpu ? b.cpu.f.w : 120, gpu = b.gpu ? b.gpu.f.w : 0;
    const load = cpu + gpu + 60 + (b.hdd ? 10 : 0); // плата, память, диски, вентиляторы
    const rec = Math.ceil(load * 1.35 / 50) * 50; // запас ~35%, округление до 50 Вт
    // RTX 3080 и мощнее (от 320 Вт) — не меньше 750 Вт, как советует Nvidia: у таких карт бывают резкие скачки (решение владельца 25.12.2026)
    // и не меньше, чем советует производитель видеокарты: от ~215 Вт (RTX 3070, 2070 Super, 5070) — 650 Вт, от 200 Вт (RTX 3060 Ti) — 600 Вт
    // (было 27.12: RTX 5070 с Zumax 550W при i5-12400F — по расчёту хватало, а Nvidia советует 650 Вт)
    // от 190 Вт (Intel Arc B580, RX 7600 XT) — тоже 600 Вт: у B580 «Minimum Power Supply Unit 600 W» на сайте Intel (было 28.12: B580 с Zumax 550W)
    // от 140 Вт (RTX 5060, 4060 Ti, 3060) — 550 Вт, от 180 Вт (RTX 5060 Ti) — 600 Вт: так советует Nvidia (было 31.12: RTX 5060 с блоком 400 Вт)
    return { load, rec: Math.max(rec, gpu >= 300 ? 750 : gpu >= 215 ? 650 : gpu >= 180 ? 600 : gpu >= 140 ? 550 : 400) };
  }

  // проверка всей сборки: список {lvl:'err'|'warn'|'info', t:'текст'}
  function check(b) {
    const out = [], add = (lvl, t) => out.push({ lvl, t });
    const cpu = b.cpu && b.cpu.f, mb = b.mb && b.mb.f, ram = b.ram && b.ram.f, gpu = b.gpu && b.gpu.f, cs = b.case && b.case.f, psu = b.psu && b.psu.f, cool = b.cooler && b.cooler.f;
    const seen = new Set();
    for (const s of SLOTS) if (b[s.id] && s.id !== 'cpu') { const why = blocks(s.id, b[s.id].f, { ...b, [s.id]: null }); if (why && !seen.has(why)) { seen.add(why); add('err', `${s.name}: ${why}`); } }
    if (cpu && cpu.igpu === false && !gpu) add('err', 'У этого процессора нет встроенной графики — нужна видеокарта.');
    if (cpu && cpu.igpu == null && !gpu) add('warn', 'Уточните, есть ли у процессора встроенная графика — иначе понадобится видеокарта.');
    if (cpu && !cool) {
      if (cpu.needCooler === true) add('err', 'Кулер к процессору не входит в комплект — добавьте охлаждение.');
      else if (cpu.needCooler == null) add('warn', 'Если процессор без кулера в комплекте (Tray/OEM), добавьте охлаждение.');
    }
    if (cpu && cool && cool.tdp && cool.tdp < cpu.w * 0.75) add('warn', `Кулер рассчитан на ${cool.tdp} Вт — для этого процессора лучше помощнее.`);
    // слоты M.2
    if (mb) {
      const m2d = [b.ssd, b.hdd].filter(d => d && isM2(d.f)).length;
      if (m2d && mb.m2 === '?') add('warn', 'В описании платы не указан слот M.2 — на старых платах его часто нет. Уточните у продавца или возьмите SATA SSD.');
      if (m2d >= 2 && mb.m2 === 'yes' && (mb.m2n || 1) < 2) add(mb.m2n === 1 ? 'err' : 'warn', mb.m2n === 1 ? 'На плате один слот M.2, а выбрано два M.2-накопителя.' : 'Выбрано два M.2-накопителя — проверьте, что на плате два слота M.2.');
    }
    // BIOS и чипсеты
    if (cpu && mb && cpu.xeonE3 && mb.socket === 'LGA1151' && mb.chipset && !mb.xeonOK && mb.g1151 !== 'v2') add('warn', `Xeon E3 ${cpu.xeonE3} на плате ${mb.chipset.toUpperCase()} работает только с модифицированным BIOS — уточните у продавца.`);
    // BIOS и чипсеты
    if (cpu && mb && cpu.socket === mb.socket && cpu.md) {
      const n = cpu.md.num, ch = mb.chipset;
      if (mb.socket === 'AM4' && /^(a320|b350|x370|b450|x470)$/.test(ch) && n >= 5000) add('warn', `Ryzen ${n} на плате ${ch.toUpperCase()} может потребовать обновления BIOS — уточните у продавца.`);
      if (mb.socket === 'AM4' && ch === 'a320' && n >= 5000) add('warn', 'На части плат A320 процессоры Ryzen 5000 не поддерживаются вовсе — проверьте список поддержки платы.');
      if (mb.socket === 'AM4' && /^(a520|b550)$/.test(ch) && n < 3000) add('err', `Платы ${ch.toUpperCase()} не поддерживают Ryzen ${n}.`);
      if (mb.socket === 'AM5' && /^(a620|b650|b650e|x670|x670e)$/.test(ch) && n >= 9000) add('warn', `Ryzen ${n} на плате ${ch.toUpperCase()} может потребовать обновления BIOS.`);
      if (mb.socket === 'LGA1700' && /^(h610|b660|h670|z690)$/.test(ch) && cpu.md.line.startsWith('i') && n >= 13000) add('warn', `Процессор ${n}-й серии на плате ${ch.toUpperCase()} может потребовать обновления BIOS.`);
      if (mb.socket === 'LGA1151' && /^(h110|b150|h170|z170)$/.test(ch) && cpu.g1151 === 'v1' && !(cpu.xeonE3 && mb.xeonOK) && (n >= 7000 && n < 8000 || cpu.xeonE3 === 'v6')) add('warn', `Процессор 7-го поколения на плате ${ch.toUpperCase()} может потребовать обновления BIOS.`);
      if (mb.socket === 'LGA1700' && ch === 'h610' && /[79]/.test(cpu.md.line.slice(-1))) add('warn', `На плате H610 процессор ${cpu.md.line.toUpperCase()} будет работать с урезанной мощностью — лучше B760/Z790.`);
      if (mb.socket === 'LGA1200' && /^(h410|b460|h470|z490)$/.test(ch) && cpu.md.num >= 11000) add('err', 'Процессоры 11-го поколения не работают на платах 400-й серии (H410/B460/H470/Z490) — нужна 500-я.');
      if (/k$/.test(cpu.md.sfx) && mb.chipset && /^(h|b)/.test(ch) && cpu.md.brand === 'intel') add('info', 'Разгон K-процессора доступен только на платах Z-серии; на этой плате он будет работать без разгона.');
    }
    if (cpu && mb && ram && mb.ddr === ram.ddr && b.ram) {
      const q = b.ram.q || 1, sticks = ram.sticks * q, slots = mb.ramSlots || 4;
      if (sticks > slots) add('err', `Планок памяти ${sticks}, а слотов на плате ${slots}.`);
      if (sticks === 1) add('info', 'Одна планка работает в одноканальном режиме — две планки дадут +10–20% в играх.');
    }
    if (psu) {
      const need = powerNeed(b);
      if (psu.w < need.load) add('err', `Блок питания ${psu.w} Вт слабее нагрузки сборки (~${need.load} Вт).`);
      else if (psu.w < need.rec) add('warn', `Блок питания ${psu.w} Вт впритык — рекомендуем от ${need.rec} Вт.`);
    }
    if (cs && cs.psuW && psu) add('info', `В корпусе уже есть блок питания ${cs.psuW} Вт — отдельный не нужен, если его мощности хватает.`);
    if (cs && psu && psu.sfx === false && cs.ff === 'ITX') add('warn', 'В компактный корпус может понадобиться блок питания SFX — уточните.');
    // размеры: карта и кулер должны войти в корпус; вентиляторов — не больше, чем мест
    if (cs && gpu && cs.vga && gpu.len > cs.vga) add('warn', `Видеокарта может не войти: в корпус помещаются карты до ${cs.vga} мм, а длина этой около ${gpu.len} мм.`);
    if (cs && cool && cs.cool && cool.h > cs.cool) add('warn', `Кулер может не войти: в корпус помещаются до ${cs.cool} мм, а высота этого около ${cool.h} мм.`);
    if (cs && cool && cool.aio && cs.aio === 0) add('warn', 'В этот корпус не ставится водяное охлаждение — возьмите башенный кулер или другой корпус.');
    if (cs && cool && cool.aio && cs.aio && cool.rad > cs.aio) add('warn', `Радиатор может не войти: в корпус помещается радиатор до ${cs.aio} мм, а у этого охлаждения ${cool.rad} мм.`);
    if (cs && b.fan) { const fq = b.fan.q || 1; if (cs.fmax != null && fq + (cs.fans || 0) > cs.fmax) add('warn', `В корпусе мест под вентиляторы 120 мм: ${cs.fmax}${cs.fans ? ` (${cs.fans} уже стоит)` : ''}, а выбрано ${fq}.`); }
    if (b.fan && b.fan.f.molex && b.fan.f.led && !b.fan.f.argb) add('info', 'Вентиляторы на молексе: подсветка горит, но цвета не переключаются.');
    if (b.fan && b.fan.f.argb && !b.ctl) add('info', 'Чтобы переключать цвета ARGB-вентиляторов, нужен контроллер подсветки или разъём ARGB 5V на плате.');
    if (cs && gpu && gpu.w >= 150 && !(cs.fans || 0) && !b.fan) add('warn', `В корпусе нет вентиляторов, а видеокарта потребляет около ${gpu.w} Вт — добавьте вентиляторы корпуса.`);
    if (gpu && cpu && cpu.md) { // явный дисбаланс
      const ct = cpuTier(cpu);
      if (gpu.tier >= 7.5 && ct < 5) add('warn', 'Процессор слабоват для такой видеокарты — она не раскроется в играх.');
    }
    return out;
  }
  function cpuTier(f) { const m = f.md; if (!m) return 5; const L = m.line; let t = L === 'pentium' || L === 'celeron' || L === 'athlon' ? 1 : /3$/.test(L) ? 3 : /5$/.test(L) ? 5 : /7$/.test(L) ? 7 : 8.5;
    const gen = m.brand === 'amd' ? Math.floor(m.num / 1000) : m.line.startsWith('u') ? 15 : Math.floor(m.num / 1000) || 0;
    if (m.brand === 'amd') t += gen >= 9 ? 1.5 : gen >= 7 ? 1 : gen >= 5 ? 0 : -1.5; else t += gen >= 14 ? 1 : gen >= 12 ? 0.5 : gen >= 10 ? -1 : -2;
    if (/x3d/.test(m.sfx)) t += 1.5; return Math.max(1, Math.min(10, t)); }

  // ---------- подписи характеристик для списка ----------
  function tags(f) { const t = tags0(f); if (f.used || f.hid) t.unshift('Б/У'); if (f.disc) t.unshift('Уценка'); return t; }
  function tags0(f) {
    switch (f.slot) {
      case 'cpu': return [f.socket, f.igpu === false ? 'без графики' : f.igpu ? 'есть графика' : '', f.needCooler === true ? 'без кулера' : ''];
      case 'mb': return [f.socket, f.chipset.toUpperCase(), f.ddr, f.ff, f.m2 === 'no' ? 'без M.2' : f.m2 === 'yes' ? (f.m2n > 1 ? f.m2n + '×M.2' : 'M.2') : ''];
      case 'ram': return [f.ddr, f.gb + ' ГБ', f.sticks > 1 ? f.sticks + ' шт.' : '', f.mhz ? f.mhz + ' МГц' : ''];
      case 'gpu': return [f.chip, '~' + f.w + ' Вт'];
      case 'disk': return [f.type, f.gb >= 1000 ? (f.gb / 1000) + ' ТБ' : f.gb + ' ГБ'];
      case 'psu': return [f.w + ' Вт', f.cert ? '80+ ' + f.cert[0].toUpperCase() + f.cert.slice(1) : '', f.modular ? 'модульный' : ''];
      case 'case': return [f.ff, f.psuW ? 'с БП ' + f.psuW + ' Вт' : '', f.vga ? 'карта до ' + f.vga + ' мм' : '', f.cool ? 'кулер до ' + f.cool + ' мм' : '', f.aio ? 'СВО до ' + f.aio + ' мм' : f.aio === 0 ? 'без СВО' : '', f.fmax ? 'мест под 120 мм: ' + f.fmax : '', f.fans ? 'вентиляторов: ' + f.fans : 'без вентиляторов'];
      case 'fan': return ['120 мм', f.rev ? 'реверсивный' : '', f.argb ? 'ARGB' : f.molex ? (f.led ? 'молекс, цвета не переключаются' : 'молекс, без подсветки') : ''];
      case 'ctl': return ['ARGB', f.remote ? 'с пультом' : ''];
      case 'cooler': return [f.aio ? 'водяное' + (f.rad ? ' ' + f.rad + ' мм' : '') : 'башенный', f.tdp ? 'до ' + f.tdp + ' Вт' : ''];
      case 'mon': return [f.inch + '"', f.res, f.hz ? f.hz + ' Гц' : ''];
    }
    return [];
  }

  // какие подразделы сайта (data/classes.json) годятся для каждого шага; товар без раздела — по названию
  const ALLOW = { cpu: /^cpu\./, mb: /^mb\./, ram: /^ram\.ddr/, gpu: /^gpu\.(nv|amd|arc)$/, ssd: /^disk\.(nvme|sata)$/, hdd: /^disk\.(nvme|sata|hdd|cctv)$/, cooler: /^cool\.(cpu|aio)$/, fan: /^cool\.fan$/, ctl: /^cool\.ctrl$/, psu: /^psu\.pc$/, case: /^case\.(atx|matx|itx|eatx)$/, mon: /^mon\.(22|24|27|32)$/ };
  function inSlot(id, f, code) {
    if (!f) return false;
    if (code && ALLOW[id] && !ALLOW[id].test(code)) return false;
    if (id === 'ssd') return f.slot === 'disk' && !/HDD/.test(f.type) && !/видеонаблюд/.test(f.type);
    if (id === 'hdd') return f.slot === 'disk';
    return (slotOfKind[f.slot] || []).includes(id);
  }
  // обязательные шаги для этой сборки (видеокарта — если нет встроенной графики, кулер — если не в комплекте)
  function required(b) {
    const r = SLOTS.filter(s => s.need).map(s => s.id), cpu = b.cpu && b.cpu.f;
    if (cpu && cpu.igpu === false) r.push('gpu');
    if (cpu && cpu.needCooler === true) r.push('cooler');
    return r;
  }

  G.CFG = { SLOTS, parse, dims, slotOfKind, blocks, check, powerNeed, tags, cpuTier, low, ALLOW, inSlot, required };
})(typeof window !== 'undefined' ? window : globalThis);
