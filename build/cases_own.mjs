import fs from 'node:fs'; import path from 'node:path'; import { ROOT, loadData, doc } from './lib.mjs';
const R = path.join(ROOT, 'research', 'opt'); fs.mkdirSync(R, { recursive: true });
const data = await loadData(), o = [];
for (const r of data.rows.filter(r => r && /AY-CASE A1|360PRO/i.test(String(r.n)))) {
  let d = null, e = ''; try { d = r.o ? await doc('optinfo/' + r.o) : null; } catch (x) { e = String(x).slice(0, 200); }
  const im = (d && d.imgs) || []; o.push({ n: r.n, o: r.o || '', cnt: im.length, desc: (d && d.desc || '').slice(0, 900), e });
  im.forEach((s, i) => { const m = String(s).match(/^data:image\/(\w+);base64,(.+)$/s); if (m) fs.writeFileSync(path.join(R, `${r.o}_${i}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`), Buffer.from(m[2], 'base64')); else o.at(-1).url = String(s).slice(0, 200); });
}
fs.writeFileSync(path.join(R, 'own.json'), JSON.stringify(o, null, 1));
