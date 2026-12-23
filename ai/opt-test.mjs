// временно: список видеокарт каталога
import { indexParts } from './core.mjs';
const raw = await (await fetch(process.env.PARTS_URL || 'https://bestcomp.kg/data/parts.json')).json();
const cat = indexParts(raw);
const g = (cat.bySlot.gpu || []).slice().sort((a, b) => a.p - b.p);
console.log('RAWKEYS', JSON.stringify(Object.keys(Array.isArray(raw) ? raw[0] : raw)).slice(0, 300));
const one = Array.isArray(raw) ? raw[0] : (raw.items || raw.parts || Object.values(raw)[0]); console.log('SAMPLE', JSON.stringify(Array.isArray(one) ? one[0] : one).slice(0, 600));
console.log('GPUKEYS', JSON.stringify(Object.keys(g[0])), JSON.stringify(g[0]).slice(0, 500));
for (const x of g) console.log('GPU|' + (x.f.used ? 'БУ' : '--') + '|' + (x.st ? 'нал' : 'зак') + '|' + x.p + '|' + x.f.tier + '|' + (x.f.chip || '') + '|' + x.n.slice(0, 110));
