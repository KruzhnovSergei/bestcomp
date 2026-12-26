// временно: каталог сайта (он и так открыт на bestcomp.kg/data/parts.json) — для проверки подбора вне GitHub
import { gzipSync } from 'node:zlib';
const t = await (await fetch('https://bestcomp.kg/data/parts.json')).text();
const b = gzipSync(t, { level: 9 }).toString('base64');
console.log('SIZE ' + t.length + ' ' + b.length);
for (let i = 0; i < b.length; i += 4000) console.log('@@' + b.slice(i, i + 4000));
