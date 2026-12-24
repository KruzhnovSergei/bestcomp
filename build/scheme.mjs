// Bestcomp — схема «Как это подключается» на странице резервного питания (рисунок владельца, перерисован в SVG).
// Два варианта: горизонтальный для компьютера и вертикальный для телефона; цвета берутся из стиля сайта.
const T = (x, y, s, t, c = 't', a = 'middle', w = 700) => `<text x="${x}" y="${y}" font-size="${s}" font-weight="${w}" text-anchor="${a}" class="${c}">${t}</text>`;
const num = (x, y, r, n) => `<circle cx="${x}" cy="${y}" r="${r}" class="a"/><text x="${x}" y="${y + r * .38}" font-size="${r * 1.1}" font-weight="700" text-anchor="middle" class="on">${n}</text>`;
const socket = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})"><rect width="246" height="246" rx="40" fill="#EEF0F4" stroke="#C3C9D4" stroke-width="3"/><circle cx="123" cy="123" r="84" fill="#D5DAE3"/><circle cx="90" cy="123" r="14" fill="#222732"/><circle cx="156" cy="123" r="14" fill="#222732"/></g>`;
const inverter = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})"><rect width="566" height="223" rx="22" fill="#2B313D" stroke="#566072" stroke-width="4"/><rect x="39" y="36" width="310" height="152" rx="14" fill="#141820"/>${[0, 1, 2, 3].map(i => `<rect x="67" y="${68 + i * 25}" width="39" height="14" rx="3" fill="#FFCF3A"/><rect x="282" y="${68 + i * 25}" width="39" height="14" rx="3" fill="#3FC97A"/>`).join('')}<circle cx="194" cy="112" r="30" fill="#3FC97A"/><rect x="191" y="95" width="6" height="17" fill="#fff"/>${[0, 1, 2, 3, 4].map(i => `<rect x="391" y="${49 + i * 28}" width="134" height="9" fill="#566072"/>`).join('')}</g>`;
const battery = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})"><rect x="92" y="-28" width="46" height="30" rx="5" fill="#FF4B4B"/><rect x="286" y="-28" width="46" height="30" rx="5" fill="#737A8A"/><rect width="424" height="198" rx="22" fill="#3B4152" stroke="#5C657A" stroke-width="4"/><path d="M2 46V22A20 20 0 0 1 22 2H402A20 20 0 0 1 422 22V46Z" fill="#4F566A"/><path d="M104 25H126M115 14V36M298 25H320" stroke="#fff" stroke-width="6"/><text x="212" y="136" font-size="44" font-weight="700" text-anchor="middle" fill="#fff">12 В · 100 А·ч</text></g>`;
const gear = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})" fill="none" class="ln" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"><rect x="22" y="14" width="117" height="75" rx="10"/><path d="M5 107H155"/><rect x="198" y="5" width="123" height="80" rx="10"/><path d="M234 107H288"/><path d="M46 156V204M113 156V204"/><rect x="22" y="206" width="117" height="42" rx="10"/><path d="M238 236V222C222 212 220 200 220 190A39 39 0 0 1 298 190C298 200 296 212 280 222V236ZM245 255H273"/></g>`;
const fuse = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${w * .2}" fill="#FFCF3A"/><path d="M${x + w * .55} ${y + h * .2}L${x + w * .3} ${y + h * .52}H${x + w * .68}L${x + w * .47} ${y + h * .8}" fill="none" stroke="#14171d" stroke-width="${w * .09}"/>`;
const DESC = 'Схема подключения: аккумулятор соединяется с инвертором двумя проводами, красный к плюсу через предохранитель, чёрный к минусу; инвертор включается в розетку 220 вольт; техника включается в инвертор.';
const wide = `<svg class="sx-w" viewBox="0 0 1704 860" role="img" aria-label="${DESC}">
${T(882, 62, 46, 'Инвертор')}${T(882, 112, 34, '29 × 26 × 12 см', 'm', 'middle', 500)}
${socket(90, 142, 1)}${T(213, 452, 42, 'Розетка 220 В')}
<path d="M336 265H574M540 236L578 265L540 294" class="gr" fill="none" stroke-width="15" stroke-linecap="round" stroke-linejoin="round"/>${num(442, 208, 32, 2)}
<path d="M785 368V592" stroke="#FF4B4B" stroke-width="20"/><path d="M979 368V592" class="ed" stroke-width="24"/><path d="M979 368V592" stroke="#05070a" stroke-width="15"/>
${inverter(600, 148, 1)}${fuse(750, 434, 70, 92)}${num(882, 480, 32, 1)}
${T(726, 473, 36, 'предохранитель', 'ac', 'end')}${T(726, 518, 34, 'на плюсовом проводе', 'm', 'end', 500)}
${T(1022, 530, 36, 'красный → плюс (+)', 'rd', 'start')}${T(1022, 576, 36, 'чёрный → минус (−)', 'm', 'start')}
${battery(670, 618, 1)}${T(1140, 702, 46, 'Аккумулятор', 't', 'start')}${T(1140, 756, 34, '33 × 17 × 22 см, около 29 кг', 'm', 'start', 500)}
<path d="M1174 265H1308M1274 236L1312 265L1274 294" class="ar" fill="none" stroke-width="15" stroke-linecap="round" stroke-linejoin="round"/>${num(1234, 208, 32, 3)}
${gear(1336, 136, 1)}${T(1504, 452, 42, 'Ваша техника')}</svg>`;
const tall = `<svg class="sx-t" viewBox="0 0 360 666" role="img" aria-label="${DESC}">
${socket(138, 8, .34)}${T(236, 46, 18, 'Розетка', 't', 'start')}${T(236, 68, 16, '220 В', 'm', 'start', 500)}
<path d="M180 96V142M170 132L180 145L190 132" class="gr" fill="none" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>${num(214, 116, 14, 2)}
${T(56, 146, 18, 'Инвертор', 't', 'start')}${T(304, 146, 14, '29 × 26 × 12 см', 'm', 'end', 500)}
<path d="M91 252V460" stroke="#FF4B4B" stroke-width="9"/><path d="M147 252V460" class="ed" stroke-width="11"/><path d="M147 252V460" stroke="#05070a" stroke-width="7"/>
<path d="M270 250V310M260 300L270 313L280 300" class="ar" fill="none" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>${num(302, 282, 14, 3)}
${inverter(56, 158, .438)}${fuse(76, 296, 30, 40)}${num(119, 280, 14, 1)}
${gear(214, 326, .36)}${T(272, 440, 17, 'Ваша техника')}
${battery(58, 464, .29)}
${T(196, 494, 18, 'Аккумулятор', 't', 'start')}${T(196, 514, 14, '33 × 17 × 22 см,', 'm', 'start', 500)}${T(196, 532, 14, 'около 29 кг', 'm', 'start', 500)}
<path d="M20 562H340" class="hr" stroke-width="1"/>
${T(180, 594, 17, 'красный провод → плюс (+)', 'rd')}${T(180, 622, 17, 'чёрный провод → минус (−)', 'm')}${fuse(24, 632, 15, 20)}${T(48, 648, 15, 'предохранитель на плюсовом проводе', 't', 'start', 600)}</svg>`;
export const SCHEME = `<style>
.sx{background:var(--panel,var(--card,#fff));color:var(--text,var(--ink,#16181d));border:1px solid var(--line);border-radius:20px;padding:22px}
.sx svg{display:block;width:100%;height:auto;font-family:var(--f-body)}.sx .sx-t{display:none;max-width:420px;margin:0 auto}
.sx .t{fill:currentColor}.sx .m{fill:var(--muted)}.sx .a{fill:#FFCF3A}.sx .on{fill:#14171d}.sx .ac{fill:var(--a1,var(--accent))}.sx .rd{fill:#F0564F}
.sx .ln{stroke:currentColor}.sx .gr{stroke:#8A91A0}.sx .ar{stroke:#FFCF3A}.sx .ed{stroke:#6A7282}.sx .hr{stroke:var(--line)}
.sx-s{list-style:none;margin:22px 0 0;padding:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px 28px}
.sx-s b{display:flex;align-items:center;gap:10px;font-size:19px;margin-bottom:6px}.sx-s b i{flex:none;display:grid;place-items:center;width:34px;height:34px;border-radius:50%;background:#FFCF3A;color:#14171d;font-style:normal;font-size:18px}
.sx-s span{color:var(--muted);line-height:1.5}.sx-w2{margin:18px 0 0;padding:14px 18px;border-left:4px solid #FFCF3A;background:var(--panel,var(--card,#fff));border-radius:0 12px 12px 0;line-height:1.5}.sx-n{margin:14px 0 0;font-size:14px;color:var(--muted)}
.sx-m{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin-top:24px}
.sx-m div{background:var(--panel,var(--card,#fff));border:1px solid var(--line);border-radius:16px;padding:16px 18px}.sx-m .on2{border:1.5px solid var(--a1,var(--accent))}
.sx-m b{display:block;font-size:18px;margin-bottom:4px}.sx-m .on2 b{color:var(--a1,var(--accent))}.sx-m span{color:var(--muted);line-height:1.45}
@media(max-width:720px){.sx-m{grid-template-columns:1fr}.sx{padding:14px 8px}.sx .sx-w{display:none}.sx .sx-t{display:block}.sx-s{grid-template-columns:1fr}}
</style>
<section class="sec" id="scheme"><div class="wrap">
  <div class="sec-head"><h2 class="h2">Как это подключается?<br>Всего 3 соединения</h2></div>
  <div class="sx">${wide}${tall}</div>
  <ol class="sx-s">
    <li><b><i>1</i>Аккумулятор</b><span>к инвертору двумя проводами. Плюс и минус путать нельзя.</span></li>
    <li><b><i>2</i>Инвертор</b><span>в розетку 220 В: от неё он работает и заряжает аккумулятор.</span></li>
    <li><b><i>3</i>Техника</b><span>в инвертор, а не в стену: роутер, ноутбук, лампа, телевизор.</span></li>
  </ol>
  <div class="sx-m">
    <div><b>Свет есть</b><span>Техника работает от сети, аккумулятор заряжается.</span></div>
    <div class="on2"><b>Свет отключили</b><span>Инвертор сам переходит на аккумулятор примерно за 10 мс.</span></div>
    <div><b>Свет вернулся</b><span>Снова работа от сети, аккумулятор заряжается к следующему отключению.</span></div>
  </div>
  <p class="sx-w2"><b>Провода и предохранитель в комплект не входят,</b> их нужно купить отдельно. Мы продаём оборудование, подключением не занимаемся: если не уверены, обратитесь к электрику.</p>
  <p class="sx-n">Схема для комплектов «Базовый» и «Мощный», у «Лития» подключение смотрите в инструкции к инвертору. Рисунок условный, внешний вид может отличаться.</p>
</div></section>`;
