// карточки товаров Delta по списку research/psu/<имя>.json [[ключ,url]] — фото из карточки
import fs from 'node:fs'; import path from 'node:path'; import { ROOT } from './lib.mjs'; const sharp = (await import('sharp')).default;
const N = process.argv[2] || 'dcards', R = path.join(ROOT, 'research', 'psu'), O = path.join(R, N); fs.mkdirSync(O, { recursive: true });
const Q = JSON.parse(fs.readFileSync(path.join(R, N + '.json'), 'utf8')), F = path.join(O, 'out.json'), out = fs.existsSync(F) ? JSON.parse(fs.readFileSync(F, 'utf8')) : {};
const H = { 'User-Agent': 'Mozilla/5.0 (compatible; BestcompBot/1.0; +https://bestcomp.kg)' }, T0 = Date.now(), LIM = 480000;
const get = async (u, ms) => { for (let i = 0; i < 2; i++) try { const r = await fetch(u, { headers: H, signal: AbortSignal.timeout(ms) }); if (r.ok) return r; if (r.status === 404) return null; } catch (e) {} return null; };
let n = 0, done = 0; await Promise.all([...Array(4)].map(async () => { while (n < Q.length && Date.now() - T0 < LIM) { const [id, u] = Q[n++]; if (out[id]?.imgs?.length) continue; const r = await get(u, 45000); if (!r) { out[id] = { u, err: 1 }; continue; } const h = await r.text();
  const name = ((h.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || [])[1] || '').replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim(); const og = (h.match(/property="og:image"\s+content="([^"]+)"/) || h.match(/content="([^"]+)"\s+property="og:image"/) || [])[1];
  const L = [...new Set([...[...h.matchAll(/(https?:\/\/www\.delta\.kg\/images\/detailed\/[^"'\s)]+\.(?:jpe?g|png|webp))/gi)].map(m => m[1]), og])].filter(Boolean).slice(0, 5); const e = out[id] = { u, name, imgs: [] };
  e.d = (h.match(/name="description"\s+content="([^"]*)"/) || [])[1]?.slice(0, 300);
  for (const x of L) { const q = await get(x.replace('http:', 'https:'), 30000); if (!q) continue; try { const b = Buffer.from(await q.arrayBuffer()), m = await sharp(b).metadata(), fn = `${id}_${e.imgs.length}.jpg`; await sharp(b).rotate().flatten({ background: '#fff' }).resize(1000, 1000, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 90 }).toFile(path.join(O, fn)); e.imgs.push([fn, m.width, m.height, x]); } catch (er) {} }
  done++; fs.writeFileSync(F, JSON.stringify(out, null, 1)); } }));
fs.writeFileSync(F, JSON.stringify(out, null, 1)); console.log('карточек', done, 'из', Q.length);
