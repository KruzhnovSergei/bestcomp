// открытый каталог сайта целиком (названия и розничные цены) — для локальной сборки и проверки; только чтение
import fs from 'node:fs'; import zlib from 'node:zlib'; import { loadData } from './lib.mjs';
const d = await loadData(); for (const p of d.pcs) { for (const k of Object.keys(p)) if (typeof p[k] === 'string' && p[k].length > 3000) delete p[k]; }
fs.mkdirSync('research/full', { recursive: true }); fs.writeFileSync('research/full/s.json.gz', zlib.gzipSync(JSON.stringify(d))); console.log('строк', d.rows.length, 'пк', d.pcs.length);
