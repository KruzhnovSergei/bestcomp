import fs from 'node:fs'; import path from 'node:path'; import { ROOT } from './lib.mjs'; const sharp = (await import('sharp')).default;
const R = path.join(ROOT, 'research'), O = path.join(R, 'delta'); fs.mkdirSync(O, { recursive: true });
const H = { 'User-Agent': 'Mozilla/5.0 (compatible; BestcompBot/1.0; +https://bestcomp.kg)' }, sleep = ms => new Promise(r => setTimeout(r, ms));
const get = async u => { for (let i = 0; i < 3; i++) try { const r = await fetch(u, { headers: H, signal: AbortSignal.timeout(40000) }); if (r.status === 404) return ''; if (r.ok) return await r.text(); } catch (e) { await sleep(2000); } return ''; };
const base = 'https://www.delta.kg/kompyuternye-komplektuyuschie/kompyuternye-komplektuyuschie/korpusa-dlya-pk/', U = new Map();
for (let p = 1; p <= 12; p++) { const h = await get(p > 1 ? base + `page-${p}/` : base); if (!h) break; const n = U.size;
  for (const m of h.matchAll(/<a[^>]+href="(https:\/\/www\.delta\.kg\/[a-z0-9.\-]+\/)"[^>]*class="[^"]*product-title[^"]*"[^>]*>([^<]*)|<a[^>]+class="[^"]*product-title[^"]*"[^>]+href="(https:\/\/www\.delta\.kg\/[^"]+)"[^>]*>([^<]*)/g)) U.set(m[1] || m[3], (m[2] || m[4]).trim());
  if (U.size === n) { for (const m of h.matchAll(/href="(https:\/\/www\.delta\.kg\/korpus[a-z0-9.\-]*\/)"/g)) if (!U.has(m[1])) U.set(m[1], ''); }
  console.log('стр', p, U.size); if (U.size === n) break; await sleep(500); }
const out = []; let i = 0;
for (const [u, t] of U) { const h = await get(u); await sleep(350); if (!h) continue;
  const og = (h.match(/property="og:image"\s+content="([^"]+)"/) || h.match(/content="([^"]+)"\s+property="og:image"/) || [])[1];
  const name = ((h.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || [])[1] || t).replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
  const imgs = [...new Set([og, ...[...h.matchAll(/(https?:\/\/www\.delta\.kg\/images\/detailed\/[^"'\s)]+\.(?:jpe?g|png|webp))/gi)].map(m => m[1])])].filter(Boolean).slice(0, 5);
  const d = (h.match(/id="content_description"[\s\S]{0,200}?>([\s\S]{0,9000}?)<\/div>\s*<\/div>/) || [])[1] || '', f = (h.match(/id="content_features"[\s\S]*?(?=id="content_|<footer)/) || [])[0] || '';
  const txt = s => s.replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
  const e = { u, name, imgs: [], d: txt(d).slice(0, 1500), f: txt(f).slice(0, 1500) };
  for (const x of imgs) try { const r = await fetch(x.replace('http:', 'https:'), { headers: H, signal: AbortSignal.timeout(30000) }); if (!r.ok) continue; const b = Buffer.from(await r.arrayBuffer()); const m = await sharp(b).metadata(); const fn = `${i}_${e.imgs.length}.jpg`;
    await sharp(b).rotate().flatten({ background: '#fff' }).resize(1000, 1000, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 88 }).toFile(path.join(O, fn)); e.imgs.push({ x, w: m.width, h: m.height, fn }); } catch (er) {}
  out.push(e); i++; }
fs.writeFileSync(path.join(R, 'delta.json'), JSON.stringify(out, null, 1)); console.log('Готово', out.length);
