import fs from 'node:fs'; import path from 'node:path'; import { ROOT } from './lib.mjs'; const sharp = (await import('sharp')).default;
const R = path.join(ROOT, 'research'), O = path.join(R, 'pg'); fs.mkdirSync(O, { recursive: true });
const H = { 'User-Agent': 'Mozilla/5.0 (compatible; BestcompBot/1.0; +https://bestcomp.kg)', 'Accept-Language': 'en,ru;q=0.8,zh;q=0.6' };
const get = async (u, enc) => { for (let i = 0; i < 2; i++) try { const r = await fetch(u, { headers: H, signal: AbortSignal.timeout(40000) }); if (!r.ok) return { st: r.status, h: '' }; const b = Buffer.from(await r.arrayBuffer()); let h = b.toString('utf8'); if (/charset=["']?gb/i.test(h.slice(0, 3000)) || /gb/i.test(r.headers.get('content-type') || '')) h = new TextDecoder('gb18030').decode(b); return { st: 200, h }; } catch (e) { if (i) return { st: String(e.message).slice(0, 60), h: '' }; } };
const P = {
 krbzoh: ['https://tech.ifeng.com/c/8yVKVwbBxtW'],
 es: ['https://www.ithome.com/0/946/808.htm'],
 iyqylq: ['https://www.beachaudio.com/sama-s41-bkama4x1-gl-ch-sama-s41-bkama4x1-gl-r/', 'https://www.klarna.com/us/shopping/pl/cl186/3462937557/Computer-Cases/SAMA-S41-Mid-Tower-PC-Case/'],
 sgz9og: ['https://arvutitark.ee/en/pc-components/cases/darkflash-dy450-pro-computer-case-white-1-fan-1503918', 'https://anodas.lt/en/darkflash-dy450-pro-computer-case-with-fan-white', 'https://aio.lv/en/product--darkflash-dy450-pro-white--11165931.md'],
 unc8xi: ['https://arvutitark.ee/en/pc-components/cases/darkflash-dy451-pro-computer-case-white-1-fan-1503923', 'https://anodas.lt/en/darkflash-dy451-pro-computer-case-with-fan-white', 'https://aio.lv/en/product--darkflash-dy451-pro-white--11165935.md'],
 lu6eij: ['https://www.canadacomputers.com/en/mid-tower-cases/262772/darkflash-df5000bs-mesh-atx-pc-case-back-df5000bs-white.html', 'https://www.darkflash.com/product/df5000atx'],
 wor3fd: ['https://eshop.asus.com/ca-en/90dc00f0-b38000-rog-hyperion-gr701.html', 'https://www.pbtech.co.nz/product/CHAASU0110/ASUS-ROG-Hyperion-GR701-Tempered-Glass-Full-Tower', 'https://eshop.asus.com/us/rog-hyperion-gr701.html'],
 oowmx1: ['https://www.arvutitark.ee/en/pc-components/cases/case-microtower-matx-wo-psumag-forge-m100a-msi-1147392', 'https://aio.lv/en/product--msi-306-7g20a21-809--7143024.md', 'https://my-store.msi.com/products/mag-forge-m100a-matx'],
 m50: ['https://deepcool.com/products/Cases/MATREXX-50-MESH-4FS-Mid-Tower-ATX-Case/2021/12544.shtml'],
 m55: ['https://ldlc.com/en/product/PB00627077.html', 'https://deepcool.com/products/Cases/Matrexx-55-Mesh-4F-Mid-Tower-ATX-Case/2021/4656.shtml'],
};
// Tt: ссылки на модели в каталоге ZOL
for (const [k, re] of [['wind', /风\s*S(?!-)/], ['f4', /启航者\s*F4/], ['es2', /钢影\s*透\s*ES/]]) P[k] = [];
for (const l of ['https://detail.zol.com.cn/case/tt/', 'https://detail.zol.com.cn/case/tt/pic.html', 'https://detail.zol.com.cn/case/tt/cheap.html', 'https://detail.zol.com.cn/case/tt/pic_2.html', 'https://detail.zol.com.cn/case/tt/pic_3.html', 'https://detail.zol.com.cn/case/tt/2.html', 'https://detail.zol.com.cn/case/tt/3.html', 'https://product.pconline.com.cn/case/tt/']) { const { st, h } = await get(l); console.log(l, st, h.length);
  for (const m of h.matchAll(/<a[^>]+href="([^"]+)"[^>]*>([\s\S]{0,400}?)<\/a>/g)) { const t = (m[0].match(/(?:title|alt)="([^"]+)"/) || [])[1] || ''; const s = (t + ' ' + m[2].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' '); if (!/index\d+|_\d+\.html|\/case\/tt\/\d+/.test(m[1])) continue; const u = new URL(m[1], l).href;
    if (/风\s*S(?!-)/.test(s)) P.wind.push(u); if (/启航者\s*F4/.test(s)) P.f4.push(u); if (/钢影\s*透\s*ES/.test(s)) P.es2.push(u); } }
for (const k of ['wind', 'f4', 'es2']) P[k] = [...new Set(P[k])].slice(0, 4);
console.log(JSON.stringify(P, null, 1));
const out = {};
for (const [k, L] of Object.entries(P)) { out[k] = []; let i = 0;
  for (const u of L) { const { st, h } = await get(u); const S = new Set(), add = x => { try { x = x.replace(/&amp;/g, '&').replace(/\\\//g, '/'); S.add(new URL(x, u).href); } catch (e) {} };
    for (const m of h.matchAll(/(?:og:image"[^>]*content|data-original|data-src|data-large[\w-]*|data-zoom[\w-]*|data-full|href|src|"image"|"full"|"img"|"contentUrl")\s*[=:]\s*\[?\s*"([^"]+?\.(?:jpe?g|png|webp)(?:\?[^"]*)?)"/gi)) add(m[1]);
    for (const m of h.matchAll(/content="(https?:[^"]+)"[^>]*property="og:image"/gi)) add(m[1]); for (const m of h.matchAll(/!\[[^\]]*\]\((https?:[^)\s]+)/g)) add(m[1]); for (const m of h.matchAll(/https?:\\?\/\\?\/[^"'\s<>()]+?\.(?:jpe?g|png|webp)/gi)) add(m[0]);
    const txt = h.replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    const e = { u, st, len: h.length, cand: S.size, t: txt.slice(0, 200), spec: (txt.match(/.{0,200}(?:尺寸|限长|限高|预装|标配风扇|风扇位).{0,500}/) || [])[0] || '', imgs: [] };
    for (const x of [...S].filter(x => !/logo|icon|sprite|avatar|flag|banner|payment|v2\/t\.png/i.test(x)).slice(0, 60)) { if (e.imgs.length >= 14) break; try { const r = await fetch(x, { headers: { ...H, Referer: u }, signal: AbortSignal.timeout(25000) }); if (!r.ok) continue; const b = Buffer.from(await r.arrayBuffer()); const m = await sharp(b).metadata(); if (Math.min(m.width, m.height) < 280) continue; const fn = `${k}_${i++}.jpg`;
      await sharp(b).rotate().flatten({ background: '#fff' }).resize(1100, 1100, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 90 }).toFile(path.join(O, fn)); e.imgs.push({ x, w: m.width, h: m.height, fn }); } catch (er) {} }
    out[k].push(e); console.log(k, st, u, S.size, e.imgs.length); } }
fs.writeFileSync(path.join(R, 'pg.json'), JSON.stringify(out, null, 1));
