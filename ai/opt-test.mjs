// ВРЕМЕННО: подбор по файлу на живом каталоге, модель заменена заглушкой
import { indexParts, indexLaptops, indexExtras } from './core.mjs'; import { consultPhoto } from './photo.mjs';
const real = globalThis.fetch, U = process.env.PARTS_URL || 'https://bestcomp.kg/data/parts.json', g = async n => (await real(U.replace('parts.json', n))).json();
const cat = indexParts(await g('parts.json')); cat.ex = indexExtras(await g('extras.json')); cat.nb = indexLaptops(await g('laptops.json'));
const I = (slot, name, qty = 1) => ({ slot, name, qty });
const L = {
 'обычный список': [{ kind: 'list', items: [I('cpu','Intel Core i5-12400F'),I('mb','MSI PRO H610M-E DDR4'),I('ram','Kingston Fury 16GB (2x8GB) DDR4 3200'),I('gpu','GeForce RTX 3060 12GB Palit Dual'),I('ssd','Kingston NV3 1TB'),I('psu','Блок питания 650W Bronze'),I('case','Корпус Deepcool CC560'),I('cooler','Deepcool AG400')] }],
 '10 компьютеров для офиса': [{ kind: 'list', kits: 10, items: [I('cpu','Процессор Intel Core i3-12100',10),I('mb','Материнская плата H610M DDR4',10),I('ram','Память DDR4 8 ГБ 3200',20),I('ssd','ссд 256 гб',10),I('psu','БП 450 Вт',10),I('case','Корпус mATX',10),I('mon','Монитор 24" FHD IPS',10),I('other','Мышь USB Logitech B100',10),I('other','Клавиатура USB',10)] }],
 'несовместимые: AM5 и LGA1700': [{ kind: 'list', items: [I('cpu','AMD Ryzen 5 7500F'),I('mb','Gigabyte B760M DS3H DDR4'),I('ram','DDR4 16GB 3200',2),I('gpu','RTX 5060 Ti 8GB')] }],
 'мощная карта, слабый БП, корпус без вентиляторов': [{ kind: 'list', items: [I('cpu','Ryzen 5 5600'),I('mb','A520M'),I('ram','DDR4 8GB 3200',2),I('gpu','RTX 3080 10GB б/у'),I('ssd','SSD 512GB NVMe'),I('psu','Zumax 550W Bronze'),I('case','Aeromax KG503')] }],
 'ноутбук': [{ kind: 'list', items: [I('laptop','Asus VivoBook 15 X1502VA i5-13420H 16GB 512GB',3)] }],
 'нет в каталоге': [{ kind: 'list', items: [I('gpu','Matrox G200'),I('cpu','VIA C3 800'),I('other','Плоттер HP DesignJet T650')] }],
 'не список': [{ kind: 'other', items: [], about: 'Договор аренды помещения' }],
 'пустой ответ': [{ kind: 'other', items: [], about: '' }],
 'подпись с бюджетом': [{ kind: 'list', items: [I('cpu','Intel Core i5-12400F'),I('mb','H610M DDR4'),I('ram','DDR4 8GB 3200',2),I('gpu','RTX 3070')] }, 'сделайте до 70 000 сом'],
};
for (const [t, [seen, cap]] of Object.entries(L)) { let n = 0;
  globalThis.fetch = async (u, o) => { n++; const text = n === 1 ? JSON.stringify(seen) : 'Понял вас. Уточните, для каких задач нужен компьютер?'; const b = JSON.parse(o.body); globalThis.LAST = JSON.stringify(b).slice(-300);
    return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text }] } }] }) }; };
  try { const r = await consultPhoto({ GEMINI_API_KEY: 'x' }, cat, { text: 'x' }, cap || '', [], null);
    console.log(`\n### ${t}\n${r.reply}\n  итог ${r.total}; ноутбуков ${(r.laptops || []).length}, товаров ${(r.items || []).length}; предупр.: ${(r.warns || []).join(' / ')}\n  ход: ${r.log.join(' → ')}`); } catch (e) { console.log(`\n### ${t}\nОШИБКА ${e.message}`); } }
