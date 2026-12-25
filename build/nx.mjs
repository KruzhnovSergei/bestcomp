import fs from 'node:fs'; import path from 'node:path'; import { ROOT } from './lib.mjs';
const N = process.argv[2], R = path.join(ROOT, 'research', 'psu'), Q = JSON.parse(fs.readFileSync(path.join(R, N + '.json'), 'utf8')), out = {}, K = Object.keys(Q); let n = 0;
await Promise.all([...Array(5)].map(async () => { while (n < K.length) { const k = K[n++]; try { const h = await (await fetch(Q[k], { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; BestcompBot/1.0; +https://bestcomp.kg)' }, signal: AbortSignal.timeout(40000) })).text();
  const og = [...h.matchAll(/<meta[^>]+og:image"?[^>]+content="([^"]+)"/gi)].map(m => m[1]), ld = [...h.matchAll(/<script[^>]+ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1].slice(0, 1500));
  const i = h.search(/__NEXT_DATA__|self\.__next_f/); const ctx = [...h.matchAll(/img-sds\/([0-9a-f-]{36}\.jpg)/g)].map(m => [m[1], m.index]); const first = {}; for (const [u, p] of ctx) (first[u] ||= []).push(p);
  const art = (Q[k].match(/(\d\d-\d{4}(?:-\d+)?)\/$/) || [])[1]; const pos = art ? [...h.matchAll(new RegExp(art, 'g'))].map(m => m.index) : [];
  out[k] = { og, ld, h1: h.search(/<h1/i), len: h.length, next: i, first: Object.entries(first).slice(0, 14), pos: pos.slice(0, 12), alt: [...h.matchAll(/<img[^>]+>/gi)].map(m => m[0]).filter(x => /img-sds/.test(x)).slice(0, 8).map(x => x.slice(0, 500)) }; } catch (e) { out[k] = { e: String(e) }; } } }));
fs.writeFileSync(path.join(R, N + '_all.json'), JSON.stringify(out));
