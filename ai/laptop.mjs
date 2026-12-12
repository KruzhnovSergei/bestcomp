// Разбор названий ноутбуков: процессор, видеокарта, память, SSD, экран — и грубые оценки производительности
// (та же шкала, что у оптимизатора сборок: 10 ≈ самый мощный настольный процессор/видеокарта).

const GPU = [
  [/rtx\s?5090/, 'RTX 5090', 7.5], [/rtx\s?5080/, 'RTX 5080', 6.8], [/rtx\s?5070\s?ti/, 'RTX 5070 Ti', 6.0], [/rtx\s?5070/, 'RTX 5070', 5.0],
  [/rtx\s?5060/, 'RTX 5060', 4.6], [/rtx\s?5050/, 'RTX 5050', 3.8], [/rtx\s?4090/, 'RTX 4090', 7.0], [/rtx\s?4080/, 'RTX 4080', 6.3],
  [/rtx\s?4070/, 'RTX 4070', 4.6], [/rtx\s?4060/, 'RTX 4060', 4.2], [/rtx\s?4050/, 'RTX 4050', 3.6], [/rtx\s?3080/, 'RTX 3080', 4.8],
  [/rtx\s?3070/, 'RTX 3070', 4.3], [/rtx\s?3060/, 'RTX 3060', 3.7], [/rtx\s?3050\s?ti/, 'RTX 3050 Ti', 2.8], [/rtx\s?3050/, 'RTX 3050', 2.6],
  [/rtx\s?2080/, 'RTX 2080', 3.8], [/rtx\s?2070/, 'RTX 2070', 3.3], [/rtx\s?2060/, 'RTX 2060', 3.0], [/rtx\s?2050/, 'RTX 2050', 1.8],
  [/gtx\s?1660/, 'GTX 1660 Ti', 2.5], [/gtx\s?1650/, 'GTX 1650', 2.0], [/gtx\s?10[5-8]0/, 'GTX 10xx', 1.6], [/\bmx\s?\d{3}/, 'MX', 1.0],
  [/rx\s?7600s|rx\s?7600m/, 'RX 7600S', 3.8], [/rx\s?6[78]\d0m/, 'RX 6800M', 4.2], [/rx\s?6[56]\d0[ms]/, 'RX 6600M', 3.6], [/rx\s?6500m/, 'RX 6500M', 2.3],
  [/arc\s?a\d{3}m/, 'Arc A-серии', 2.0], [/radeon\s?8[89]0m/, 'Radeon 890M', 2.2], [/radeon\s?7[68]0m/, 'Radeon 780M', 1.8],
];

function cpuOf(l) {
  let m;
  if ((m = l.match(/\bm([1-4])\s?(pro|max)?\b/)) && /macbook|apple/.test(l)) { const g = +m[1]; return { n: `Apple M${g}${m[2] ? ' ' + m[2] : ''}`, s: [4.5, 5.2, 5.8, 6.5][g - 1] + (m[2] ? 0.5 : 0), igpu: 1.2 + g * 0.4 + (m[2] ? 1 : 0) }; }
  if ((m = l.match(/(?:core\s?)?ultra\s?([579])\s?-?\s?(\d{3})([a-z]*)/))) { const t = +m[1]; return { n: `Core Ultra ${t} ${m[2]}${m[3].toUpperCase()}`, s: { 5: 5.6, 7: 6.2, 9: 6.6 }[t] + (/h/.test(m[3]) ? 0.4 : 0), igpu: 1.6 }; }
  if ((m = l.match(/\bi([3579])\s?-?\s?(\d{4,5})([a-z]{0,2})\d?\b/))) {
    const t = +m[1], num = m[2], g = num.length === 5 ? +num.slice(0, 2) : num[0] === '1' ? 10 + +num[1] : +num[0], sfx = m[3];
    const base = { 3: 3, 5: 4, 7: 4.6, 9: 5 }[t], adj = g >= 13 ? 1.8 : g === 12 ? 1.5 : g === 11 ? 0.8 : g === 10 ? 0.4 : g >= 8 ? 0 : -0.6;
    return { n: `Core i${t}-${num}${sfx.toUpperCase()}`, s: base + adj + (/h/.test(sfx) ? 0.8 : /p/.test(sfx) ? 0.3 : 0), igpu: g >= 11 ? 1.0 : 0.6 };
  }
  if ((m = l.match(/\bcore\s?([357])\s?-?\s?(\d{3})([a-z]*)/))) { const t = +m[1]; return { n: `Core ${t} ${m[2]}${m[3].toUpperCase()}`, s: { 3: 4.6, 5: 5.2, 7: 5.6 }[t] + (/h/.test(m[3]) ? 0.5 : 0), igpu: 1.0 }; }
  if ((m = l.match(/ryzen\s?ai\s?(?:max\+?\s?|9\s?hx\s?|[79]\s?)?(\d{3})/))) return { n: `Ryzen AI ${m[1]}`, s: 6.8, igpu: 2.2 };
  if ((m = l.match(/ryzen\s?([3579])\s?-?\s?(\d{4})([a-z]{0,2})/))) {
    const t = +m[1], num = +m[2], sfx = m[3], z4 = (num >= 7040 && num % 100 >= 40) || num >= 8000, base = { 3: 3.6, 5: 4.4, 7: 5, 9: 5.4 }[t];
    const adj = z4 ? 1.4 : num >= 6000 && num < 7000 ? 0.8 : num >= 5000 ? 0.6 : num >= 4000 ? 0.2 : -0.6;
    return { n: `Ryzen ${t} ${num}${sfx.toUpperCase()}`, s: base + adj + (/h/.test(sfx) ? 0.5 : 0), igpu: z4 ? 1.8 : num >= 6000 ? 1.5 : 1.0 };
  }
  if ((m = l.match(/\b(celeron|pentium|athlon)\b(?:[^,/(\d]*?\b([a-z]?\d{3,4}[a-z]?)\b)?/))) return { n: m[1][0].toUpperCase() + m[1].slice(1) + (m[2] ? ' ' + m[2].toUpperCase() : ''), s: m[1] === 'athlon' ? 2 : 1.5, igpu: 0.5 };
  if ((m = l.match(/\b(n\d{2,4})\b/))) return { n: 'Intel ' + m[1].toUpperCase(), s: +m[1].slice(1) >= 1000 ? 1.3 : 2.0, igpu: 0.6 };
  return null;
}

// это вообще ноутбук, а не корпус, клавиатура или аккумулятор к нему
export const isLaptop = (name, f) => !/^(корпус|клавиатур|матриц|аккумулятор|батаре|блок питания|зарядн|кулер|шлейф|петли|сумк|рюкзак|подставк|термопаст|память|ssd|hdd|жесткий)/i.test(String(name).trim())
  && !!f.cpu && (f.inch > 0 || /ноутбук|notebook|laptop|ультрабук|macbook|ideapad|vivobook|thinkpad|thinkbook|zenbook|aspire|pavilion|victus|omen|legion|nitro|predator|rog|tuf|loq|modern|katana|expertbook|probook|elitebook|inspiron|latitude|vostro|matebook|magicbook|redmibook/i.test(name));

export function nbParse(name) {
  const l = String(name).toLowerCase().replace(/ё/g, 'е');
  const cpu = cpuOf(l);
  let gpu = null; for (const [re, n, t] of GPU) if (re.test(l)) { gpu = { n, t }; break; }
  const lr = l.replace(/(rtx|gtx|rx|arc|mx|radeon|geforce)[^/,;()]{0,18}?\d{1,2}\s?(gb|гб)/g, ' ');
  const nums = [...lr.matchAll(/(\d{1,3})\s?(gb|гб)\b(?!\s*(?:ssd|hdd|emmc|nvme|m\.2|pcie|ufs))/g)].map(m => +m[1]).filter(v => [4, 8, 12, 16, 18, 24, 32, 36, 48, 64, 96, 128].includes(v));
  const ssdM = l.match(/(\d{1,4})\s?(gb|гб|tb|тб)\s?(?:ssd|nvme|m\.2|pcie|emmc)/) || l.match(/(?:ssd|nvme)\s?(\d{1,4})\s?(gb|гб|tb|тб)?/);
  let ssd = ssdM ? (/t|т/.test(ssdM[2] || '') || +ssdM[1] <= 8 ? +ssdM[1] * 1000 : +ssdM[1]) : 0;
  if (!ssd && !/hdd/.test(l)) { const m2 = l.match(/\b(128|256|512|1024|2048)\s?(gb|гб)|\b([12])\s?(tb|тб)/); if (m2) ssd = m2[3] ? +m2[3] * 1000 : +m2[1]; }
  const inchM = l.match(/(1[0-8](?:[.,]\d)?)\s?(?:"|”|''|дюйм|inch|in\b)/) || l.match(/\b(1[1-8][.,]\d)\b/);
  const hzM = l.match(/(\d{2,3})\s?(?:hz|гц)/);
  return {
    cpu: cpu ? cpu.n : '', cs: cpu ? Math.round(cpu.s * 10) / 10 : 1.5,
    gpu: gpu ? gpu.n : '', gt: gpu ? gpu.t : (cpu ? cpu.igpu : 0.6),
    ram: nums.length ? Math.max(...nums) : 0, ssd,
    inch: inchM ? +inchM[1].replace(',', '.') : 0, hz: hzM ? +hzM[1] : 0,
    oled: /oled/.test(l), used: /б\s?\/\s?у|\bбу\b|б\.у|used|refurb|восстановл/.test(l), mac: /macbook/.test(l),
  };
}

// оценки FPS в Full HD (грубо), как у сборок
export const nbFpsE = f => Math.round(Math.min(f.cs * 50, f.gt * 75));
export const nbFpsA = f => Math.round(Math.min(f.cs * 18, f.gt * 14));
