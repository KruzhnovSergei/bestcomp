/* Тема «Bestcomp 1» и фон «Bestcomp» — только для съёмки роликов. Включить: ?film=1, выключить: ?film=0 (или закрыть вкладку).
   Фон: полёт внутрь процессора. Квадраты логотипа летят на зрителя, по стенам бегут импульсы, ядро раз в 2 секунды бьёт волной.
   draw(ctx, w, h, t) — кадр в момент t секунд, цикл ровно 8 секунд (для бесшовного видео). */
(function () {
  const TAU = Math.PI * 2, LOOP = 8, LEN = 12, TRAVEL = 12, BEAT = 2, FAR = 15, NEAR = 0.34;
  let sd = 20270105; const rnd = () => (sd = (sd * 1664525 + 1013904223) >>> 0) / 4294967296;
  // дорожки на четырёх стенах: u — поперёк стены (-1…1), z — вглубь; повторяются через LEN
  const SEG = [], PULSE = [], PAD = [], CHIP = [];
  for (let wall = 0; wall < 4; wall++) {
    // шины: по 3–5 параллельных дорожек, как на настоящей плате
    for (let b = 0; b < 15; b++) {
      const lanes = 3 + (rnd() * 3 | 0), gap = 0.052, c0 = -0.86 + 1.72 * ((b * 4) % 15 + 0.5) / 15, zs = b * LEN / 15 + rnd() * 0.6, blue = b % 7 === 3, turns = []; let zz = 0;
      for (let k = 0; k < 2 + (rnd() * 2 | 0); k++) { zz += 0.9 + rnd() * 1.5; turns.push([zz, (rnd() < 0.5 ? -1 : 1) * (0.14 + 0.16 * rnd())]); zz += 0.3; }
      for (let l = 0; l < lanes; l++) {
        let u = c0 + (l - (lanes - 1) / 2) * gap, off = 0; const pts = [[u, zs + Math.abs(l - lanes / 2) * 0.07]];
        for (const [tz, d] of turns) { const du = c0 + off + d > 0.84 || c0 + off + d < -0.84 ? -d : d, sh = -Math.sign(du) * (l - (lanes - 1) / 2) * gap * 0.41; pts.push([u, zs + tz + sh]); u += du; off += du; pts.push([u, zs + tz + sh + Math.abs(du)]); }
        pts.push([u, zs + zz + 0.5 + rnd() * 0.9]);
        for (let k = 1; k < pts.length; k++) { const [u0, z0] = pts[k - 1], [u1, z1] = pts[k], n = Math.ceil((z1 - z0) / 0.5); for (let j = 0; j < n; j++) SEG.push({ wall, u0: u0 + (u1 - u0) * j / n, z0: z0 + (z1 - z0) * j / n, u1: u0 + (u1 - u0) * (j + 1) / n, z1: z0 + (z1 - z0) * (j + 1) / n, blue }); }
        PAD.push({ wall, u: pts[0][0], z: pts[0][1], blue }, { wall, u, z: pts[pts.length - 1][1], blue });
        if (rnd() < 0.62) PULSE.push({ wall, pts, blue, ph: rnd(), n: 2 + (rnd() * 3 | 0) });
      }
    }
    for (let i = 0; i < 5; i++) { const w = 0.16 + rnd() * 0.2, l = 0.35 + rnd() * 0.6; CHIP.push({ wall, u: -0.75 + rnd() * 1.5, z: i * LEN / 5 + rnd() * 1.4, w, l }); }
  }
  const at = (pts, z) => { for (let k = 1; k < pts.length; k++) if (z <= pts[k][1]) { const [a, b] = pts[k - 1], [c, d] = pts[k]; return a + (c - a) * (z - b) / (d - b || 1); } return pts[pts.length - 1][0]; };
  const mod = (a, b) => ((a % b) + b) % b;
  let small, sctx;

  function draw(c, w, h, t, o) {
    o = o || {}; t = mod(t, LOOP); const por = h > w, cx = w * (o.cx || 0.5), cy = h * (o.cy || 0.5), R = Math.max(w, h * 0.62), f = R * 0.62, dim = o.dim || 1;
    const roll = Math.sin(t / LOOP * TAU) * 0.10, ca = Math.cos(roll), sa = Math.sin(roll), sx = Math.sin(t / LOOP * TAU) * 0.10, sy = Math.cos(t / LOOP * TAU) * 0.07;
    const beat = mod(t, BEAT) / BEAT, kick = Math.exp(-beat * 5), waveZ = 9 * Math.pow(0.28 / 9, Math.min(1, beat * 1.45)), cam = t / LOOP * TRAVEL;
    // точка стены на экране
    const P = (wall, u, z) => { const X = (wall === 0 ? -1 : wall === 1 ? 1 : u) - sx * (1 - z / FAR), Y = (wall === 2 ? -1 : wall === 3 ? 1 : u) - sy * (1 - z / FAR), x = X * f / z, y = Y * f / z; return [cx + x * ca - y * sa, cy + x * sa + y * ca]; };
    const fade = beat < 0.5 ? 1 : Math.pow(Math.cos((beat - 0.5) * Math.PI), 1.5) || 0; // к новому удару дорожки плавно гаснут
    const lit = z => { const d = z - waveZ; return (d >= 0 ? Math.exp(-d * 0.95) : Math.exp(d * 5)) * fade; }; // хвост волны тянется назад, к ядру
    const fog = z => Math.min(1, (z - NEAR) / 0.9) * Math.pow(Math.max(0, 1 - z / FAR), 0.7);

    c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; c.fillStyle = '#050608'; c.fillRect(0, 0, w, h);
    let g = c.createRadialGradient(cx, cy, 0, cx, cy, R * 0.95); g.addColorStop(0, `rgba(255,176,0,${0.26 + 0.24 * kick})`); g.addColorStop(0.2, 'rgba(168,84,0,.15)'); g.addColorStop(0.55, 'rgba(24,26,36,.34)'); g.addColorStop(1, 'rgba(5,6,8,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h);

    // микросхемы на стенах
    for (const k of CHIP) for (let z = mod(k.z - cam, LEN); z < FAR; z += LEN) { const z1 = z + k.l, z0 = Math.max(z, NEAR); if (z1 <= NEAR + 0.05) continue; const a = fog(Math.max(z0, NEAR + 0.3)), L = lit((z0 + z1) / 2);
      const q = [P(k.wall, k.u - k.w, z0), P(k.wall, k.u + k.w, z0), P(k.wall, k.u + k.w, z1), P(k.wall, k.u - k.w, z1)]; c.beginPath(); q.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.closePath();
      c.globalAlpha = a; c.fillStyle = '#0D0F14'; c.fill(); c.strokeStyle = `rgba(255,${190 + 50 * L | 0},${60 + 150 * L | 0},${0.25 + 0.75 * L})`; c.lineWidth = Math.max(1, R * 0.0016 / Math.max(0.5, z0) * 2); c.stroke();
      if (z0 < 7) { c.beginPath(); for (let n = 0; n < 7; n++) { const zz = z + k.l * (n + 0.5) / 7; if (zz < NEAR + 0.05) continue; for (const e of [-1, 1]) { const p = P(k.wall, k.u + e * k.w, zz), q2 = P(k.wall, k.u + e * (k.w + 0.045), zz); c.moveTo(p[0], p[1]); c.lineTo(q2[0], q2[1]); } } c.lineWidth = Math.max(1, R * 0.0045 / Math.max(0.5, z0)); c.stroke(); } }

    c.globalCompositeOperation = 'lighter'; c.lineCap = 'round'; c.lineJoin = 'round';
    // дорожки — пачками по яркости и толщине
    const B = new Map();
    for (const s of SEG) for (let z0 = mod(s.z0 - cam, LEN); z0 < FAR; z0 += LEN) { let z1 = z0 + s.z1 - s.z0, u0 = s.u0; if (z0 < NEAR) { if (z1 < NEAR + 0.02) continue; u0 += (s.u1 - s.u0) * (NEAR - z0) / (z1 - z0); }
      const a0 = Math.max(z0, NEAR), zm = (a0 + z1) / 2, v = fog(zm) * (0.20 + 1.0 * lit(zm)), bi = Math.min(9, v * 10 | 0), wi = Math.min(7, 2.6 / zm | 0), key = bi * 100 + wi * 2 + (s.blue ? 1 : 0); if (!bi && v < 0.03) continue;
      let p = B.get(key); if (!p) B.set(key, p = new Path2D()); const a = P(s.wall, u0, a0), b = P(s.wall, s.u1, z1); p.moveTo(a[0], a[1]); p.lineTo(b[0], b[1]); }
    for (const [key, p] of B) { const bi = key / 100 | 0, wi = key % 100 >> 1, blue = key & 1, v = (bi + 0.5) / 10; c.globalAlpha = Math.min(1, v * 1.05); c.strokeStyle = blue ? '#4FB6FF' : v > 0.7 ? '#FFDF94' : v > 0.4 ? '#FFB820' : '#E08A00'; c.lineWidth = R * (0.0012 + 0.0013 * wi); c.stroke(p); }
    // контактные площадки
    for (const k of PAD) for (let z = mod(k.z - cam, LEN); z < FAR; z += LEN) { if (z < NEAR + 0.1) continue; const v = fog(z) * (0.3 + 0.9 * lit(z)), p = P(k.wall, k.u, z), r = R * 0.011 / z; c.globalAlpha = Math.min(1, v); c.strokeStyle = k.blue ? '#4FB6FF' : '#FFB820'; c.lineWidth = Math.max(1, r * 0.45); c.beginPath(); c.arc(p[0], p[1], r, 0, TAU); c.stroke(); }

    // квадраты логотипа летят навстречу
    const ring = (z, v, lw, col) => { const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([X, Y]) => { const x = (X - sx * (1 - z / FAR)) * f / z, y = (Y - sy * (1 - z / FAR)) * f / z; return [cx + x * ca - y * sa, cy + x * sa + y * ca]; }), r = f / z * 0.26;
      c.globalAlpha = Math.min(1, v); c.strokeStyle = col; c.lineWidth = lw; c.beginPath(); const m = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], s = m(q[0], q[1]); c.moveTo(s[0], s[1]); for (let i = 1; i <= 4; i++) c.arcTo(q[i % 4][0], q[i % 4][1], q[(i + 1) % 4][0], q[(i + 1) % 4][1], r); c.closePath(); c.stroke(); };
    for (let i = 0; i < 8; i++) for (let z = mod(i * 1.5 - cam, LEN); z < FAR; z += LEN) if (z > NEAR) { const v = fog(z) * (0.34 + 0.9 * lit(z)); ring(z, v, R * 0.0052 / Math.max(0.55, z) + 1, v > 0.65 ? '#FFE7A0' : '#F5B400'); }
    if (waveZ > NEAR && beat < 0.69) { const v = Math.min(1, Math.max(0, (waveZ - 0.42) / 0.5)); ring(waveZ, v * 0.35, R * 0.085 / Math.max(0.7, waveZ), '#F58A00'); ring(waveZ, v * 0.8, R * 0.022 / Math.max(0.6, waveZ), '#FFC933'); ring(waveZ, v, R * 0.007 / Math.max(0.5, waveZ) + 1, '#FFFDF2'); }

    // импульсы по дорожкам — от ядра к зрителю
    for (const k of PULSE) { const za = k.pts[0][1], zb = k.pts[k.pts.length - 1][1], pr = mod(k.ph + t / LOOP * k.n, 1), zh = zb - (zb - za + 0.6) * pr;
      for (let off = -LEN * 2; off < FAR; off += LEN) { const head = zh - cam + off; if (head < NEAR || head > FAR * 0.92 || zh < za) continue; const tail = Math.min(zb, zh + 0.42), v = fog(head); c.strokeStyle = k.blue ? '#BFE6FF' : '#FFF3CC'; c.lineWidth = R * 0.0056 / Math.max(0.5, head) + 0.8; c.globalAlpha = Math.min(1, v * 1.2); c.beginPath(); for (let j = 0; j <= 5; j++) { const zz = zh + (tail - zh) * j / 5, p = P(k.wall, at(k.pts, zz), zz - cam + off); j ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]); } c.stroke(); } }

    // свечение: уменьшенная копия кадра поверх
    if (o.bloom !== 0) { const sw = Math.max(2, w / 10 | 0), sh = Math.max(2, h / 10 | 0); if (!small) { small = document.createElement('canvas'); sctx = small.getContext('2d'); } if (small.width !== sw || small.height !== sh) { small.width = sw; small.height = sh; }
      sctx.globalCompositeOperation = 'copy'; sctx.imageSmoothingQuality = 'high'; sctx.drawImage(c.canvas, 0, 0, sw, sh); c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.42 + 0.15 * kick; c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; c.drawImage(small, 0, 0, w, h); }
    // ядро — логотип
    if (o.core !== 0) { const s = Math.min(w, h) * (o.size || 0.25) * (1 + 0.07 * kick), a = o.core || 1; c.save(); c.globalCompositeOperation = 'source-over'; c.translate(cx, cy); c.rotate(roll);
      g = c.createRadialGradient(0, 0, s * 0.3, 0, 0, s * 2.1); g.addColorStop(0, `rgba(255,170,10,${(0.5 + 0.4 * kick) * a})`); g.addColorStop(0.35, `rgba(255,140,0,${(0.16 + 0.2 * kick) * a})`); g.addColorStop(1, 'rgba(255,120,0,0)'); c.globalAlpha = 1; c.fillStyle = g; c.fillRect(-s * 2.2, -s * 2.2, s * 4.4, s * 4.4);
      c.globalCompositeOperation = 'source-over'; c.globalAlpha = a; const rr = (x, r) => { c.beginPath(); c.roundRect(-x / 2, -x / 2, x, x, r); };
      g = c.createLinearGradient(0, -s / 2, 0, s / 2); g.addColorStop(0, '#FFC93A'); g.addColorStop(1, '#F2A100'); c.fillStyle = g; rr(s, s * 0.24); c.fill(); c.strokeStyle = '#14120A'; c.lineWidth = s * 0.062; rr(s * 0.50, s * 0.05); c.stroke(); rr(s * 0.20, s * 0.02); c.stroke(); c.globalAlpha = a * kick * 0.8; c.fillStyle = '#FFFBEA'; rr(s * 0.14, 0); c.fill(); c.restore(); }

    // тёмные края
    c.globalCompositeOperation = 'multiply'; c.globalAlpha = 1; g = c.createRadialGradient(cx, cy, Math.min(w, h) * 0.35, cx, cy, Math.hypot(w, h) * 0.62); g.addColorStop(0, '#fff'); g.addColorStop(1, 'rgb(140,105,95)'); c.fillStyle = g; c.fillRect(0, 0, w, h); c.globalCompositeOperation = 'source-over';
    if (dim < 1) { c.globalCompositeOperation = 'multiply'; const m = k => 255 * Math.pow(dim, k) | 0; c.fillStyle = `rgb(${m(0.9)},${m(1.25)},${m(1.3)})`; c.fillRect(0, 0, w, h); c.globalCompositeOperation = 'source-over'; } // умножение: жёлтый не зеленеет
  }
  // показ на экране: до 30 кадров в секунду; если устройство не успевает — рисуем мельче
  function run(cv, c, o) {
    let q = 1, slow = 0, n = 0, last = 0, prev = 0;
    const size = () => { const k = Math.min(o.cap, devicePixelRatio || 1) * q; cv.width = Math.round(innerWidth * k); cv.height = Math.round((cv.clientHeight || innerHeight) * k); last = 0; };
    size(); addEventListener('resize', size);
    const tick = ts => { const d = ts - prev; prev = ts; if (d < 400) { n++; if (d > 38) slow++; } if (n >= 40) { if (slow > 16 && q > 0.45) { q *= 0.8; size(); } n = slow = 0; }
      if (ts - last > 30 && !document.hidden && !(o.off && o.off())) { last = ts; draw(c, cv.width, cv.height, ts / 1000, o.opt()); } if (!o.still) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }
  window.BC_CORE = { draw, run, LOOP };

  // ---- тема «Bestcomp 1» поверх сайта (только когда включён режим съёмки) ----
  if (!window.BC_FILM) return;
  // выбор стиля и фона в режиме съёмки живёт только в этой вкладке и обычный сайт не меняет
  const H = document.documentElement, SS = { get: k => { try { return sessionStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { v == null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, v); } catch (e) {} } };
  const want = { theme: SS.get('bc_ft') || 'bc1', bg: SS.get('bc_fg') || 'bestcomp' }, LIGHT = /^(light|sand)$/;
  if (/[?&]film=1/.test(location.search)) SS.set('bc_fh', null);
  const keep = () => { for (const k in want) if (H.dataset[k] !== want[k]) H.dataset[k] = want[k]; if (H.hasAttribute('data-ny')) H.removeAttribute('data-ny'); };
  keep(); new MutationObserver(keep).observe(H, { attributes: true });
  const mark = () => { document.querySelectorAll('.tb[data-t]').forEach(b => b.setAttribute('aria-pressed', b.dataset.t === want.theme)); document.querySelectorAll('.bgb').forEach(b => b.setAttribute('aria-pressed', b.dataset.bg === want.bg)); };
  const pick = (k, v) => { want[k] = v; // тёмный фон «Bestcomp» со светлым стилем не читается — подменяем второе
    if (want.bg === 'bestcomp' && LIGHT.test(want.theme)) { if (k === 'theme') want.bg = 'circuit'; else want.theme = 'bc1'; }
    SS.set('bc_ft', want.theme); SS.set('bc_fg', want.bg); keep(); mark(); };
  document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('.tb[data-t],.bgb,.bc-hide'); if (!b) return; e.stopImmediatePropagation(); e.preventDefault(); if (b.classList.contains('bc-hide')) { SS.set('bc_fh', '1'); H.classList.add('bc-fh'); } else if (b.dataset.t) pick('theme', b.dataset.t); else pick('bg', b.dataset.bg); }, true);
  const panel = () => { const body = document.querySelector('.sidepick .sp-body'); if (!body) return; const btn = (cls, txt, d) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'tb ' + cls; b.textContent = txt; Object.assign(b.dataset, d); return b; };
    const t0 = body.querySelector('.tb[data-t]'), g0 = body.querySelector('.bgb'); if (t0) { const b = btn('', 'Bestcomp 1', { t: 'bc1' }); b.insertAdjacentHTML('afterbegin', '<s style="background:linear-gradient(135deg,#FFB400 50%,#4FB6FF 50%)"></s>'); t0.before(b); } if (g0) g0.before(btn('bgb', 'Bestcomp', { bg: 'bestcomp' }));
    const h = document.createElement('div'); h.className = 'sp-h'; h.textContent = 'Съёмка'; body.append(h, btn('bc-hide', 'Спрятать кнопку', {})); mark(); if (SS.get('bc_fh')) H.classList.add('bc-fh'); };
  const T = 'html[data-theme=bc1][data-theme]', G = 'html[data-bg=bestcomp][data-bg]', css = document.createElement('style');
  css.textContent = `
${T}{--bg:#06070A;--panel:rgba(13,15,21,.93);--slot:rgba(24,27,36,.9);--line:rgba(255,180,0,.24);--track:#23262F;--text:#FFFBF0;--muted:#D6D2C6;--dim:#9C988C;--a1:#FFB400;--a2:#FFD97A;--a3:#4FB6FF;--ok:#6BE7A6;--onA:#120D00;--glow1:transparent;--glow2:transparent;--grid:transparent;--dot:transparent;--bar:rgba(8,9,13,.78);--r:14px;--rb:26px}
${G} body{background:#06070A}
.notice-bar,html.bc-fh .sidepick{display:none!important}
html:not([data-bg=bestcomp]) .bc-core{display:none}
${G} .decor>i,${G} .hero-r .sun{display:none!important}
.bc-core{position:fixed;inset:0;width:100%;height:100%;z-index:-1;pointer-events:none}
${T} h1,${T} .hero-l h1{text-shadow:0 2px 0 rgba(0,0,0,.5),0 0 34px rgba(255,160,0,.45)}
${T} :is(.btn.p,.btn-p,.go,button[type=submit],.nav-cat){box-shadow:0 0 0 1px rgba(255,217,122,.5),0 8px 34px -6px rgba(255,160,0,.75)}
@media (prefers-reduced-motion:reduce){.bc-core{opacity:.8}}`;
  const start = () => {
    document.head.appendChild(css); panel(); const cv = document.createElement('canvas'); cv.className = 'bc-core'; cv.setAttribute('aria-hidden', 'true'); document.body.prepend(cv);
    const c = cv.getContext('2d', { alpha: false }), still = matchMedia('(prefers-reduced-motion:reduce)').matches, core = +(new URLSearchParams(location.search).get('core') || 0);
    BC_CORE.run(cv, c, { cap: 1.25, still, off: () => want.bg !== 'bestcomp', opt: () => ({ cy: innerHeight > innerWidth ? 0.44 : 0.46, core, dim: 0.46 }) });
  };
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', start) : start();
})();
