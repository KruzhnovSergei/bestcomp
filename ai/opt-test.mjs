// ВРЕМЕННО: подбор по файлу на живом каталоге, модель заменена заглушкой
import { indexParts, indexLaptops, indexExtras } from './core.mjs'; import { consultPhoto } from './photo.mjs';
const real = globalThis.fetch, U = process.env.PARTS_URL || 'https://bestcomp.kg/data/parts.json', g = async n => (await real(U.replace('parts.json', n))).json();
const cat = indexParts(await g('parts.json')); cat.ex = indexExtras(await g('extras.json')); cat.nb = indexLaptops(await g('laptops.json'));
const I = (slot, name, qty = 1) => ({ slot, name, qty });
const L = {
 'из Excel: 10 ПК': [{ kind: 'list', kits: 10, items: [I('cpu','Intel Core i5-12400F',10),I('mb','MSI PRO H610M-E DDR4',10),I('ram','DDR4 8GB 3200 Netac',20),I('gpu','RTX 3060 12GB',10),I('ssd','Kingston NV3 1TB; NVMe',10)] }],
 'неизвестный процессор': [{ kind: 'list', items: [I('cpu','VIA C3 800'),I('mb','H610M DDR4')] }],
 'старый процессор AMD': [{ kind: 'list', items: [I('cpu','AMD FX-8350'),I('ram','DDR3 8GB 1600',2)] }],
 'мыши и клавиатуры с моделью': [{ kind: 'list', items: [I('other','Мышь USB Logitech B100',5),I('other','Мышь Logitech G102'),I('other','Клавиатура A4Tech KR-3'),I('other','ИБП 650VA')] }],
 'сборка AMD AM5': [{ kind: 'list', items: [I('cpu','AMD Ryzen 7 7800X3D'),I('mb','MSI PRO B650M-P'),I('ram','ADATA XPG Lancer 32GB (2x16GB) DDR5 6000'),I('gpu','RTX 5070 12GB'),I('ssd','Samsung 990 PRO 1TB'),I('psu','Corsair RM750e 750W Gold'),I('case','Deepcool CC550'),I('cooler','Deepcool AK620')] }],
 'по-русски': [{ kind: 'list', items: [I('cpu','Райзен 5 5600'),I('ram','оперативка 16 гб ддр4 3200'),I('ssd','ссд 500'),I('gpu','ртх 3060 12 гб'),I('psu','бп 600 вт')] }],
};
for (const [t, [seen, cap]] of Object.entries(L)) { let n = 0;
  globalThis.fetch = async (u, o) => { n++; const text = n === 1 ? JSON.stringify(seen) : 'Понял вас. Уточните, для каких задач нужен компьютер?'; const b = JSON.parse(o.body); globalThis.LAST = JSON.stringify(b).slice(-300);
    return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text }] } }] }) }; };
  try { const r = await consultPhoto({ GEMINI_API_KEY: 'x' }, cat, { text: 'x' }, cap || '', [], null);
    console.log(`\n### ${t}\n${r.reply}\n  итог ${r.total}; ноутбуков ${(r.laptops || []).length}, товаров ${(r.items || []).length}; предупр.: ${(r.warns || []).join(' / ')}\n  ход: ${r.log.join(' → ')}`); } catch (e) { console.log(`\n### ${t}\nОШИБКА ${e.message}`); } }
