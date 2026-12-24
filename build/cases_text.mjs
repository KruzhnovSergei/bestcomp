import fs from 'node:fs'; import path from 'node:path'; import { ROOT } from './lib.mjs';
const R = path.join(ROOT, 'research'), E = JSON.parse(fs.readFileSync(path.join(R, 'delta.json'), 'utf8')), o = {};
for (const i of [0, 1, 3, 4, 5, 6, 15, 29]) { const h = await (await fetch(E[i].u, { signal: AbortSignal.timeout(40000) })).text(); const t = h.replace(/<(script|style|svg)[\s\S]*?<\/\1>/g, ' ').replace(/<\/(tr|p|li|div|h\d|dt|dd|td)>|<br[^>]*>/g, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').split('\n');
  const k = new Set(); t.forEach((s, j) => { if (/видеокарт|vga|gpu|кулер|cooler|вентилят|радиатор|габарит|размер|\bмм\b|\bmm\b|форм-фактор|матер/i.test(s) && s.length < 700) for (let q = j - 1; q <= j + 1; q++) k.add(q); }); o[E[i].name] = t.filter((_, j) => k.has(j)).join(' ¦ ').slice(0, 3500); }
fs.writeFileSync(path.join(R, 'delta_text.json'), JSON.stringify(o, null, 1));
