// все адреса картинок со страниц: research/psu/<имя>.json {ключ:адрес} → <имя>_all.json {ключ:{st,url,title,imgs}}
import fs from 'node:fs'; import path from 'node:path'; import { ROOT } from './lib.mjs';
const N = process.argv[2], R = path.join(ROOT, 'research', 'psu'), Q = Object.entries(JSON.parse(fs.readFileSync(path.join(R, N + '.json'), 'utf8'))), out = {};
const H = { 'User-Agent': 'Mozilla/5.0 (compatible; BestcompBot/1.0; +https://bestcomp.kg)', 'Accept-Language': 'ru,en;q=0.8' }; let n = 0;
await Promise.all([...Array(4)].map(async () => { while (n < Q.length) { const [k, u] = Q[n++]; try {
  const r = await fetch(u, { headers: H, signal: AbortSignal.timeout(45000) }), h = (await r.text()).replace(/\\u002F/g, '/').replace(/\\\//g, '/').replace(/&amp;/g, '&');
  const s = new Set(); for (const m of h.matchAll(/(?:https?:)?\/{1,2}[^\s"'<>()\\,|]+?\.(?:jpe?g|png|webp)(?:\?[^\s"'<>()\\,|]*)?/gi)) { try { s.add(new URL(m[0], r.url).href); } catch (e) {} } for (const m of h.matchAll(/(?:src|srcset|data-src|content)="([^"\s]+)/g)) if (/image|img|photo|picture|p_Doc_Ref/i.test(m[1]) && !/\.(js|css)/.test(m[1])) { try { s.add(new URL(m[1], r.url).href); } catch (e) {} }
  out[k] = { st: r.status, url: r.url, title: (h.match(/<title[^>]*>([^<]*)/i) || [])[1], imgs: [...s].slice(0, 400), a: [...new Set([...h.matchAll(/href="([^"#]+)"/g)].map(m => { try { return new URL(m[1], r.url).href } catch (e) { return '' } }))].slice(0, 700) }; } catch (e) { out[k] = { st: String(e.cause?.code || e.message).slice(0, 60) }; } console.log('GR', k, out[k].st, (out[k].imgs || []).length); } }));
fs.writeFileSync(path.join(R, N + '_all.json'), JSON.stringify(out));
