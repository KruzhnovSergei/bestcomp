// «Product image N» на карточке sds-group.ru — собственные фото товара (остальные на странице — от похожих)
import fs from 'node:fs'; import path from 'node:path'; import { ROOT } from './lib.mjs';
const N = process.argv[2], R = path.join(ROOT, 'research', 'psu'), Q = JSON.parse(fs.readFileSync(path.join(R, N + '.json'), 'utf8')), out = {}, K = Object.keys(Q); let n = 0;
await Promise.all([...Array(5)].map(async () => { while (n < K.length) { const k = K[n++]; for (let t = 0; t < 3; t++) try { const h = await (await fetch(Q[k], { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; BestcompBot/1.0; +https://bestcomp.kg)' }, signal: AbortSignal.timeout(40000) })).text();
  out[k] = [...new Set([...h.matchAll(/<img alt="Product image \d+"[^>]+>/g)].map(m => (m[0].match(/img-sds%2F([0-9a-f-]+\.(?:jpe?g|png|webp))/i) || [])[1]).filter(Boolean))]; break; } catch (e) { out[k] = String(e); } } }));
fs.writeFileSync(path.join(R, N + '_all.json'), JSON.stringify(out));
