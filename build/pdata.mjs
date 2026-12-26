// открытые данные каталога с сайта — для проверки подбора; ключей не использует
import fs from 'node:fs'; import zlib from 'node:zlib'; fs.mkdirSync('research/pdata', { recursive: true });
for (const f of ['parts', 'extras', 'laptops']) { const t = await (await fetch('https://bestcomp.kg/data/' + f + '.json')).text(); fs.writeFileSync('research/pdata/' + f + '.json.gz', zlib.gzipSync(t)); console.log(f, t.length); }
