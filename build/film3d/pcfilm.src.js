// КИНО-версия модели ПК — только для роликов, на сайт не идёт. Собирается из build/hero3d/pc3d.src.js скриптом mk.py
//   npm i three esbuild && npx esbuild build/hero3d/pc3d.src.js --bundle --minify --format=esm --outfile=hero/pc3d.js
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// единица = 10 см; x — глубина корпуса (+ перёд), y — вверх, z — к зрителю (стеклянная стенка)
const STEPS = [['mb', 'Материнская плата'], ['cpu', 'Процессор'], ['ram', 'Оперативная память'], ['ssd', 'SSD-накопитель'], ['psu', 'Блок питания'], ['cool', 'Водяное охлаждение'], ['fans', 'Вентиляторы'], ['gpu', 'Видеокарта'], ['cab', 'Подключаем кабели'], ['glass', 'Закрываем стеклом']];
const AT = { mb: [.9, 1.3], cpu: [2.4, 1.1], ram: [3.7, .9], ssd: [5.2, .9], psu: [6.3, 1.2], cool: [7.7, 1.5], fans: [9.4, .95], gpu: [11, 1.5], cab: [12.7, 1.1], glass: [14, 1.3] };
const ON = 15.6, HOLD = 25.5, END = 27.2;

const cl = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), lerp = (a, b, k) => a + (b - a) * k;
const inOut = k => k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
const seat = k => { // мягкий подлёт и короткий «щелчок» на место
  if (k <= 0) return 0; if (k >= 1) return 1; const a = .74; return k < a ? .93 * inOut(k / a) : .93 + .07 * (1 - Math.pow(1 - (k - a) / (1 - a), 4)); };

function canvasTex(w, h, draw, rep) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; if (rep) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(...rep); } return t; }

export function mount(el, opt = {}) {
  const phone = false, calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const R = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: 'low-power' });
  R.setPixelRatio(opt.dpr || Math.min(devicePixelRatio || 1, phone ? 1.75 : 2)); R.toneMapping = T.NeutralToneMapping; R.toneMappingExposure = 1.0;
  R.shadowMap.enabled = true; R.shadowMap.type = T.PCFShadowMap; R.shadowMap.autoUpdate = false;
  const cv = R.domElement; cv.className = 'pc3d'; cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:pan-y;cursor:grab;opacity:0;transition:opacity .5s'; cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', '3D-анимация: сборка компьютера по шагам');
  const cap = document.createElement('div'); cap.className = 'pc3d-cap'; cap.setAttribute('aria-hidden', 'true');
  el.append(cv, cap);

  const S = new T.Scene(), cam = new T.PerspectiveCamera(25, 1, 1, 60), rig = new T.Group(); S.add(rig);

  // студийный свет: мягкие панели отражаются в стекле и металле
  { const E = new T.Scene(); E.background = new T.Color(0x060606); const pn = (w, h, x, y, z, c, k) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); E.add(m); };
    pn(1.1, 13, -9, 4, -2.5, 0xffa030, 20); pn(1.1, 13, 9, 4, -3.5, 0xffa030, 18); pn(.7, 13, -9.5, 4, 6, 0xe8f1ff, 9); pn(.6, 13, 10, 4, 3.2, 0x5ab4ff, 12); pn(8, 2.2, 0, 10, 1.5, 0xfff0dc, 7); pn(5, .5, 2, 7.5, 9.5, 0xffffff, 5); pn(.5, 12, 3.4, 4, 11, 0xffffff, 6); pn(.16, 12, 4.4, 4, 11, 0xffffff, 6); pn(16, 16, 0, -9, 0, 0x2a1806, .8);
    const P = new T.PMREMGenerator(R); S.environment = P.fromScene(E, .004, .1, 100, { size: 512 }).texture; P.dispose(); }
  S.environmentIntensity = 1.5;
  const key = new T.DirectionalLight(0xffffff, 2.1); key.position.set(4.5, 9, 8); key.target.position.set(0, 2.4, 0); key.castShadow = true; key.shadow.mapSize.set(phone ? 1024 : 2048, phone ? 1024 : 2048); Object.assign(key.shadow.camera, { left: -4.5, right: 4.5, top: 4.5, bottom: -4.5, near: 2, far: 24 }); key.shadow.bias = -.0006; key.shadow.normalBias = .02; key.shadow.radius = 4; S.add(key, key.target);
  const rimL = new T.DirectionalLight(0xff9a20, 3), rimR = new T.DirectionalLight(0xff9a20, 3); rimL.position.set(-9, 5, -4); rimR.position.set(9, 5, -5); for (const l of [rimL, rimR]) { l.target.position.set(0, 2.5, 0); S.add(l, l.target); }
  const fill = new T.DirectionalLight(0xe2eaf8, .55); fill.position.set(-7, 4, 6); S.add(fill);

  // материалы
  const M = (color, metalness, roughness, x) => new T.MeshStandardMaterial({ color, metalness, roughness, ...x });
  const m = { shell: M(0x1b1d22, .82, .26), dark: M(0x14161a, .4, .34), black: M(0x08090a, .2, .5), alu: M(0xd5d9e0, 1, .16), gun: M(0x858c99, 1, .24), plate: M(0x2a2d34, .9, .28), plastic: M(0x131519, .15, .26), gold: M(0xf0b040, 1, .2), slot: M(0x0e1013, .1, .32), white: M(0xe9ecf0, .15, .4), rub: M(0x0a0b0d, 0, .7), sleeve: M(0x15161a, 0, .5) };
  // сборщик: складывает блоки в одну сетку на материал — меньше нагрузки на телефон
  const batch = () => { const B = new Map(); const add = (g, mat) => { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (!/^(position|normal|uv)$/.test(k)) g.deleteAttribute(k); (B.get(mat) || B.set(mat, []).get(mat)).push(g); return g; };
    return { add, box(w, h, d, mat, x, y, z, r = .03, rz = 0) { const q = Math.min(r, w / 2.01, h / 2.01, d / 2.01), g = q > .008 ? new RoundedBoxGeometry(w, h, d, 2, q) : new T.BoxGeometry(w, h, d); if (rz) g.rotateZ(rz); g.translate(x, y, z); return add(g, mat); },
      cyl(r, h, mat, x, y, z, ax = 'z', n = 28, r2 = r) { const g = new T.CylinderGeometry(r2, r, h, n); if (ax === 'z') g.rotateX(Math.PI / 2); if (ax === 'x') g.rotateZ(Math.PI / 2); g.translate(x, y, z); return add(g, mat); },
      into(G, shadow = true) { for (const [mat, L] of B) { const e = new T.Mesh(mergeGeometries(L), mat); e.castShadow = shadow; e.receiveShadow = true; G.add(e); } return G; } }; };

  // светящиеся детали: цвет по фазе, загораются при включении
  const LED = []; const led = (geo, ph, k = 1) => { const mat = new T.MeshBasicMaterial({ color: 0x15171b, toneMapped: false }); const e = new T.Mesh(geo, mat); LED.push({ mat, ph, k }); return e; };
  const glowTex = canvasTex(128, 128, (g, w) => { const q = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); q.addColorStop(0, 'rgba(255,255,255,.85)'); q.addColorStop(.25, 'rgba(255,255,255,.34)'); q.addColorStop(.6, 'rgba(255,255,255,.07)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, w, w); });
  const HALO = []; const halo = (w, h, ph, k, x, y, z) => { const mat = new T.MeshBasicMaterial({ map: glowTex, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false }); const e = new T.Mesh(new T.PlaneGeometry(w, h), mat); e.position.set(x, y, z); e.renderOrder = 3; HALO.push({ mat, ph, k }); return e; };

  // вентилятор: рамка, кольцо подсветки, крыльчатка (ось z)
  const spins = [], rotorM = new T.MeshStandardMaterial({ color: 0x5a606a, metalness: .05, roughness: .35, side: T.DoubleSide }); const rotMats = [];
  function fan(size, dep, ph, o = {}) { const G = new T.Group(), h = size / 2, r = h * .9, B = batch();
    const sh = new T.Shape(), q = size * .09; sh.moveTo(-h + q, -h); sh.lineTo(h - q, -h); sh.quadraticCurveTo(h, -h, h, -h + q); sh.lineTo(h, h - q); sh.quadraticCurveTo(h, h, h - q, h); sh.lineTo(-h + q, h); sh.quadraticCurveTo(-h, h, -h, h - q); sh.lineTo(-h, -h + q); sh.quadraticCurveTo(-h, -h, -h + q, -h); const ho = new T.Path(); ho.absarc(0, 0, r, 0, Math.PI * 2, true); sh.holes.push(ho);
    if (!o.bare) { const f = new T.ExtrudeGeometry(sh, { depth: dep - .02, bevelEnabled: true, bevelSize: .008, bevelThickness: .01, bevelSegments: 1, curveSegments: 26 }); f.translate(0, 0, -dep / 2); B.add(f, o.mat || m.plastic); for (const a of [-1, 1]) for (const b of [-1, 1]) B.cyl(size * .028, .012, m.gun, a * h * .87, b * h * .87, dep / 2 + .004, 'z', 12);
      for (let i = 0; i < 4; i++) { const g = new T.BoxGeometry(r, .035, .03); g.translate(r / 2, 0, 0); g.rotateZ(i * Math.PI / 2 + .5); g.translate(0, 0, -dep * .42); B.add(g, m.plastic); } }
    B.into(G);
    const rot = new T.Group(), L = [], n = o.n || 9, hub = r * .32; for (let i = 0; i < n; i++) { const U = 7, V = 3, P = [], N = [], I = []; for (let u = 0; u <= U; u++) for (let v = 0; v <= V; v++) { const k = u / U, rr = lerp(hub * .92, r * .95, k), wA = lerp(.42, .5, k), a = i * 2 * Math.PI / n + (v / V - .5) * wA * 1.15 + k * k * .55; P.push(Math.cos(a) * rr, Math.sin(a) * rr, (v / V - .5) * dep * .72 * lerp(1, .62, k)); N.push(k, v / V); }
      for (let u = 0; u < U; u++) for (let v = 0; v < V; v++) { const a = u * (V + 1) + v, b = a + V + 1; I.push(a, b, a + 1, b, b + 1, a + 1); } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(N, 2)); g.setIndex(I); g.computeVertexNormals(); L.push(g); }
    const rm = rotorM.clone(); rm.roughness = .3; rm.onBeforeCompile = z => { z.vertexShader = z.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vFan;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFan = position.xy;'); z.fragmentShader = z.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vFan;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance *= mix(1.5, .38, smoothstep(${(r * .3).toFixed(3)}, ${(r * .95).toFixed(3)}, length(vFan)));`); }; rotMats.push({ mat: rm, ph, dark: o.dark }); const bl = new T.Mesh(mergeGeometries(L), rm); bl.castShadow = !phone; const hb = new T.Mesh(new T.CylinderGeometry(hub * .94, hub, dep * .8, 28).rotateX(Math.PI / 2), m.plastic), cp = new T.Mesh(new T.CircleGeometry(hub * .62, 28), m.gun); cp.position.z = dep * .4 + .003; rot.add(bl, hb, cp); G.add(rot); spins.push({ o: rot, v: (o.v || 13) * (o.dir || 1), a: ph * 5 });
    if (o.ring !== 0) { const rg = led(new T.TorusGeometry(r * .985, size * .017, 8, 48), ph); rg.position.z = dep / 2 - .012; G.add(rg); }
    G.add(halo(size * 1.5, size * 1.5, ph, .42, 0, 0, dep / 2 + .02)); return G; }

  /* ---------- корпус ---------- */
  const W = 4.4, H = 5.2, D = 2.6, frame = new T.Group();
  { const B = batch(); B.box(W, .1, D, m.shell, 0, .2, 0, .04); B.box(W, .1, D, m.shell, 0, H, 0, .05); B.box(.09, H - .15, D, m.shell, -W / 2 + .045, H / 2 + .1, 0, .03); B.box(W - .1, H - .2, .05, m.dark, 0, H / 2 + .1, -.62, .01); B.box(W, H - .15, .06, m.shell, 0, H / 2 + .1, -D / 2 + .03, .02);
    B.box(.07, H - .2, .72, m.shell, W / 2 - .035, H / 2 + .1, -.95, .02); for (const x of [-1.75, 1.75]) for (const z of [-.95, .95]) B.box(.55, .14, .3, m.rub, x, .08, z, .04);
    // нижний отсек
    B.box(W - .12, .06, D - .75, m.plate, 0, 1.2, .33, .02); B.box(2.62, .98, .05, m.plate, .83, .72, D / 2 - .1, .02);
    for (let i = 0; i < 11; i++) B.box(.9, .02, .05, m.black, -1.2, 1.235, -.35 + i * .13, .005);
    // решётка сверху и заглушки сзади
    for (let i = 0; i < 26; i++) B.box(.07, .012, 1.5, m.black, -1.75 + i * .14, H + .052, .2, .005); for (let i = 0; i < 7; i++) B.box(.02, .1, 1.1, m.black, -W / 2 - .002, 1.5 + i * .19, .35, .005);
    // проходы для кабелей
    for (const y of [2.05, 3.2]) { B.box(.2, .62, .03, m.rub, .66, y, -.59, .05); } B.box(.62, .03, .2, m.rub, .55, 1.235, .35, .05);
    B.into(frame);
    const tx = canvasTex(1024, 256, (g, w, h) => { g.clearRect(0, 0, w, h); g.fillStyle = '#fff'; g.font = '800 132px "Exo 2",Arial,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; try { g.letterSpacing = '26px'; } catch (e) {} g.fillText('BESTCOMP', w / 2 + 12, h / 2); });
    const lm = new T.MeshBasicMaterial({ map: tx, transparent: true, color: 0x3a3e46, toneMapped: false, depthWrite: false }), lg = new T.Mesh(new T.PlaneGeometry(1.75, .44), lm); lg.position.set(.95, .72, D / 2 - .07); frame.add(lg); LED.push({ mat: lm, ph: .35, k: 1, off: .22 });
    const s1 = led(new T.BoxGeometry(2.62, .022, .022), .2); s1.position.set(.83, 1.215, D / 2 - .085); frame.add(s1, halo(3.6, .8, .2, .5, .83, 1.2, D / 2 - .06));
    const s2 = led(new T.BoxGeometry(.022, H - .4, .022), .75); s2.position.set(W / 2 - .02, H / 2 + .1, -.58); frame.add(s2); }

  /* ---------- плата ---------- */
  const mb = new T.Group(); const bx = -.78, by = 2.86; // центр платы
  { const pcb = canvasTex(1024, 1280, (g, w, h) => { g.fillStyle = '#0e1116'; g.fillRect(0, 0, w, h); let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; g.lineCap = 'round'; for (let i = 0; i < 190; i++) { let x = r() * w, y = r() * h; g.strokeStyle = `rgba(${90 + r() * 50 | 0},${115 + r() * 50 | 0},${140 + r() * 50 | 0},${.14 + r() * .2})`; g.lineWidth = 1.5 + r() * 2; g.beginPath(); g.moveTo(x, y); for (let j = 0; j < 4; j++) { const d = 30 + r() * 120, a = Math.floor(r() * 8) * Math.PI / 4; x += Math.cos(a) * d; y += Math.sin(a) * d; g.lineTo(x, y); } g.stroke(); g.fillStyle = g.strokeStyle; g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); }
      for (let i = 0; i < 420; i++) { g.fillStyle = r() > .5 ? '#2b3038' : '#6f7681'; g.globalAlpha = .75; g.fillRect(r() * w, r() * h, 5 + r() * 9, 4 + r() * 5); } g.globalAlpha = 1; });
    const B = batch(), Z = .05; const pm = [m.dark, m.dark, m.dark, m.dark, M(0xffffff, .25, .55, { map: pcb }), m.dark]; const bd = new T.Mesh(new T.BoxGeometry(2.44, 3.05, .05), pm); bd.receiveShadow = bd.castShadow = true; mb.add(bd);
    B.box(.4, 1.5, .36, m.plate, -1.0, .68, Z + .17, .05); B.box(.05, 1.3, .3, m.shell, -1.22, .7, Z + .16, .01); // кожух портов
    for (let i = 0; i < 9; i++) B.box(.26, .03, .24, m.gun, -.68, .28 + i * .09, Z + .1, .01); B.box(.3, .84, .1, m.plate, -.68, .64, Z + .03, .02); // радиатор питания
    for (let i = 0; i < 9; i++) B.box(.03, .24, .22, m.gun, -.42 + i * .09, 1.32, Z + .09, .01); B.box(.84, .27, .09, m.plate, -.06, 1.32, Z + .03, .02);
    B.box(.5, .5, .035, m.alu, .03, .69, Z, .02); B.box(.42, .42, .04, m.black, .03, .69, Z + .004, .01); B.box(.02, .5, .02, m.alu, .31, .69, Z + .02, .005); // сокет
    for (let i = 0; i < 4; i++) { B.box(.045, 1.36, .07, i % 2 ? m.slot : m.gun, .62 + i * .1, .72, Z + .02, .01); } // слоты памяти
    B.box(.1, .62, .13, m.slot, 1.13, .34, Z + .05, .02); B.box(.34, .1, .12, m.slot, -.95, 1.46, Z + .04, .02);
    B.box(1.02, .09, .11, m.alu, -.32, -.38, Z + .04, .02); B.box(.9, .05, .13, m.black, -.32, -.38, Z + .04, .01); B.box(1.02, .07, .1, m.slot, -.32, -1.05, Z + .04, .02); B.box(.3, .07, .1, m.slot, -.68, -.8, Z + .04, .02);
    B.box(.72, .62, .09, m.plate, .72, -.86, Z + .04, .05); B.box(.5, .04, .1, m.gun, .72, -.72, Z + .045, .01, -.5); // чипсет
    for (const [x, y] of [[.95, -1.4], [.7, -1.4], [.45, -1.4], [.2, -1.4], [-.1, -1.4], [-.4, -1.4]]) B.box(.17, .07, .08, m.slot, x, y, Z + .03, .01);
    for (let i = 0; i < 12; i++) B.cyl(.03, .09, m.alu, -.5 + i * .075, .17, Z + .04, 'z', 12); for (const [x, y] of [[-1.12, 1.42], [1.12, 1.42], [-1.12, -1.42], [1.12, -1.42], [1.12, -.1]]) B.cyl(.04, .02, m.alu, x, y, Z - .015, 'z', 14);
    B.into(mb); const a = led(new T.BoxGeometry(.03, 1.2, .012), .1); a.position.set(-.86, .7, Z + .355); mb.add(a); const b = led(new T.BoxGeometry(.4, .024, .012), .6); b.position.set(.72, -1.02, Z + .09); b.rotation.z = -.5; mb.add(b); mb.add(halo(1.1, 1.9, .1, .35, -.9, .7, Z + .38)); }

  /* ---------- процессор ---------- */
  const cpu = new T.Group(); { const t = canvasTex(256, 256, (g, w) => { const q = g.createLinearGradient(0, 0, w, w); q.addColorStop(0, '#dfe3e8'); q.addColorStop(.5, '#aab0b9'); q.addColorStop(1, '#d5dae0'); g.fillStyle = q; g.fillRect(0, 0, w, w); g.fillStyle = '#4a5059'; g.font = '800 34px Arial'; g.textAlign = 'center'; g.fillText('CPU', w / 2, 108); g.font = '600 20px Arial'; g.fillText('8 CORES', w / 2, 142); g.fillText('5.0 GHz', w / 2, 170); }); const B = batch(); B.box(.38, .38, .025, M(0x1d5a3c, .2, .6), 0, 0, 0, .008); B.box(.3, .3, .05, m.alu, 0, 0, .03, .02); for (let i = 0; i < 8; i++) for (const y of [-.17, .17]) B.box(.02, .012, .012, m.gold, -.14 + i * .04, y, .016, .001); B.into(cpu); const f = new T.Mesh(new T.PlaneGeometry(.26, .26), M(0xffffff, .8, .35, { map: t })); f.position.z = .057; cpu.add(f); }

  /* ---------- память ---------- */
  const rams = [0, 1, 2, 3].map(i => { const G = new T.Group(), B = batch(); B.box(.022, 1.33, .28, m.black, 0, 0, .14, .004); B.box(.066, 1.33, .28, m.plate, 0, 0, .19, .012); for (let j = 0; j < 5; j++) B.box(.07, .1, .16, m.gun, 0, -.48 + j * .24, .2, .006, .35); B.box(.02, 1.2, .02, m.gold, 0, 0, .005, .002); B.into(G); const l = led(new T.BoxGeometry(.05, 1.3, .05), .1 + i * .08); l.position.z = .345; G.add(l, halo(.5, 1.9, .1 + i * .08, .34, 0, 0, .39)); return G; });

  /* ---------- SSD ---------- */
  const ssd = new T.Group(); { const t = canvasTex(512, 128, (g, w, h) => { g.fillStyle = '#15181d'; g.fillRect(0, 0, w, h); g.fillStyle = '#e8ebef'; g.font = '800 46px Arial'; g.fillText('NVMe SSD', 120, 60); g.font = '600 26px Arial'; g.fillStyle = '#aeb4bd'; g.fillText('M.2 2280 · 1 TB', 122, 98); }); const B = batch(); B.box(.8, .22, .012, m.black, 0, 0, 0, .002); B.box(.03, .2, .014, m.gold, -.4, 0, 0, .002); B.box(.76, .2, .035, m.plate, .015, 0, .024, .01); B.into(ssd); const f = new T.Mesh(new T.PlaneGeometry(.72, .18), M(0xffffff, .2, .5, { map: t })); f.position.set(.015, 0, .043); ssd.add(f); }

  /* ---------- блок питания ---------- */
  const psu = new T.Group(); { const t = canvasTex(1024, 512, (g, w, h) => { g.fillStyle = '#0f1115'; g.fillRect(0, 0, w, h); g.fillStyle = '#f2f4f6'; g.font = '800 120px "Exo 2",Arial'; g.fillText('750W', 70, 250); g.font = '700 46px "Exo 2",Arial'; g.fillStyle = '#c3c8cf'; g.fillText('POWER SUPPLY', 76, 330); g.fillStyle = '#f5b700'; g.fillRect(70, 372, 330, 10); g.strokeStyle = '#2b3038'; g.lineWidth = 6; g.strokeRect(30, 30, w - 60, h - 60); }); const B = batch(); B.box(1.42, .84, 1.4, m.plastic, 0, 0, 0, .04); for (let i = 0; i < 5; i++) B.cyl(.6 - i * .11, .012, i % 2 ? m.gun : m.black, 0, .424, 0, 'y', 36); for (let i = 0; i < 6; i++) B.box(.02, .16, .2, m.slot, .715, .16, -.5 + i * .2, .004); B.into(psu); const f = new T.Mesh(new T.PlaneGeometry(1.3, .65), M(0xffffff, .2, .5, { map: t })); f.position.z = .705; psu.add(f); }

  /* ---------- водянка ---------- */
  const cool = new T.Group(), px = -.75, py = 3.55, pz = -.36; let face;
  { const B = batch(); B.box(.66, .66, .08, m.gun, px, py, pz, .04); B.cyl(.33, .3, m.plastic, px, py, pz + .18, 'z', 48); B.cyl(.345, .05, m.gun, px, py, pz + .1, 'z', 48);
    // радиатор под крышкой
    const ry = 4.98, rz = .42; B.box(3.9, .27, 1.2, m.plastic, 0, ry, rz, .02); for (let i = 0; i < 74; i++) B.box(.014, .2, 1.215, m.gun, -1.72 + i * .0472, ry, rz, .001); B.box(.16, .29, 1.22, m.plate, 1.87, ry, rz, .03); B.box(.16, .29, 1.22, m.plate, -1.87, ry, rz, .03);
    for (const dz of [0, .16]) { const c = new T.CatmullRomCurve3([[px + .3, py - .1 + dz, pz + .2], [px + .62, py - .12 + dz, pz + .34], [px + 1.45, py + .08 + dz * .7, pz + .62 + dz], [1.42 + dz * .3, 4.15, .15 + dz * 1.4], [1.78, 4.62, .2 + dz * 1.7], [1.86, 4.86, .22 + dz * 1.8]].map(p => new T.Vector3(...p))); B.add(new T.TubeGeometry(c, 56, .062, 12), m.sleeve); B.cyl(.075, .09, m.alu, 1.86, 4.83, .22 + dz * 1.8, 'y', 18); }
    B.into(cool);
    const rg = led(new T.TorusGeometry(.305, .02, 10, 64), .5); rg.position.set(px, py, pz + .33); cool.add(rg, halo(1.25, 1.25, .5, .6, px, py, pz + .36));
    const c = document.createElement('canvas'); c.width = c.height = 256; const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; const fm = new T.MeshBasicMaterial({ map: t, toneMapped: false }), f = new T.Mesh(new T.CircleGeometry(.285, 48), fm); f.position.set(px, py, pz + .334); cool.add(f); face = { c, t, last: '' };
    for (let i = 0; i < 3; i++) { const q = fan(1.2, .25, .15 + i * .16, { v: 12 }); q.rotation.x = Math.PI / 2; q.position.set(-1.22 + i * 1.22, 4.71, rz); cool.add(q); } }

  /* ---------- вентиляторы корпуса ---------- */
  const fans = [0, 1, 2].map(i => { const q = fan(1.18, .25, .55 + i * .15, { v: 12.5 }); q.position.set(1.42, 1.86 + i * 1.19, -.44); return q; }); { const q = fan(1.18, .25, .9, { v: 12 }); q.rotation.y = Math.PI / 2; q.position.set(-1.97, 3.72, .5); fans.push(q); }

  /* ---------- видеокарта (вертикально, вентиляторами к стеклу) ---------- */
  const gpu = new T.Group(); { const B = batch(), L = 3.02, h = 1.34; B.box(L, h, .1, m.dark, 0, 0, -.2, .02); for (let i = 0; i < 46; i++) B.box(.018, h - .1, .26, m.gun, -1.4 + i * .0622, 0, -.03, .001); B.box(.05, h + .12, .52, m.alu, -L / 2 - .02, 0, 0, .01);
    // кожух с тремя вырезами
    const s = new T.Shape(), a = L / 2, b = h / 2; s.moveTo(-a, -b + .1); s.lineTo(-a + .1, -b); s.lineTo(a - .3, -b); s.lineTo(a, -b + .22); s.lineTo(a, b - .1); s.lineTo(a - .1, b); s.lineTo(-a + .3, b); s.lineTo(-a, b - .22); s.closePath(); for (const x of [-.98, 0, .98]) { const p = new T.Path(); p.absarc(x, 0, .46, 0, Math.PI * 2, true); s.holes.push(p); } const g = new T.ExtrudeGeometry(s, { depth: .16, bevelEnabled: true, bevelSize: .025, bevelThickness: .025, bevelSegments: 2, curveSegments: 30 }); g.translate(0, 0, .08); B.add(g, m.shell);
    for (const x of [-.49, .49]) { B.box(.05, .5, .03, m.alu, x - .05, .3, .27, .01, -.5); B.box(.05, .5, .03, m.alu, x + .05, -.3, .27, .01, -.5); } B.box(.44, .1, .14, m.slot, .35, h / 2 + .04, -.12, .02); B.box(1, .06, .08, m.gold, -.6, -h / 2 - .03, -.2, .004); B.into(gpu);
    [-.98, 0, .98].forEach((x, i) => { const f = fan(1.0, .2, .1 + i * .3, { bare: 1, n: 11, v: 15, dir: i === 1 ? -1 : 1, ring: 1 }); f.position.set(x, 0, .13); gpu.add(f); });
    const l = led(new T.BoxGeometry(2.3, .03, .03), .45); l.position.set(.1, h / 2 + .012, .2); gpu.add(l, halo(3.2, .8, .45, .45, .1, h / 2, .3)); }
  /* ---------- провода ---------- */
  const cab = new T.Group(), CB = []; { const cm = M(0xffffff, .05, .75), c2 = M(0xffffff, .05, .75); const wire = (P, mat) => { const g = new T.TubeGeometry(new T.CatmullRomCurve3(P.map(p => new T.Vector3(...p))), 40, .021, 7); const e = new T.Mesh(g, mat); e.castShadow = true; cab.add(e); CB.push({ g, n: g.index.count }); };
    for (let i = 0; i < 10; i++) { const y = 2.93 + i * .056; wire([[.68, y, -.62], [.64, y + .02, -.38], [.5, y + .01, -.24], [.36, y, -.36]], i % 5 === 2 ? c2 : cm); }
    for (let i = 0; i < 8; i++) { const x = -.05 + i * .05, z = .2; wire([[x + .45, 1.22, .35], [x + .52, 1.75, z - .25], [x + .4, 2.62, z - .12], [x + .16, 3.02, z + .12], [x + .02, 2.93, z + .3], [x, 2.72, z + .3]], i % 4 === 1 ? c2 : cm); } cab.userData = { cm, c2 }; }

  /* ---------- стекло ---------- */
  const gm = new T.MeshPhysicalMaterial({ color: 0xbfd0e2, transparent: true, opacity: .15, roughness: .01, metalness: 0, envMapIntensity: 3.2, clearcoat: 1, clearcoatRoughness: .02, depthWrite: false }), em = new T.MeshStandardMaterial({ color: 0xcfd6de, metalness: .6, roughness: .12, transparent: true, opacity: .85 });
  const pane = (w, h) => { const G = new T.Group(), g = new T.BoxGeometry(w, h, .035), e = new T.Mesh(g, gm); e.renderOrder = 5; const t = .012; for (const s of [-1, 1]) { const a = new T.Mesh(new T.BoxGeometry(w, t, .04), em), b = new T.Mesh(new T.BoxGeometry(t, h, .04), em); a.position.y = s * h / 2; b.position.x = s * w / 2; a.renderOrder = b.renderOrder = 6; G.add(a, b); } G.add(e); return G; };
  const gSide = pane(W - .06, H - .3), gFront = pane(1.86, H - .3); gFront.rotation.y = Math.PI / 2;

  /* ---------- расстановка: место в корпусе и откуда прилетает ---------- */
  const parts = []; const put = (k, o, pos, from, rot = [0, 0, 0], late = 0) => { const G = new T.Group(); G.add(o); rig.add(G); G.userData.p = pos; parts.push({ k, G, pos: new T.Vector3(...pos), from: new T.Vector3(...from), rot, late }); return G; };
  rig.add(frame);
  put('mb', mb, [bx, by, -.56], [1.2, 1.4, 6.5], [.5, .9, .12]); put('cpu', cpu, [bx + .03, by + .69, -.49], [.6, 1.6, 5.5], [-1.1, .5, .8]);
  rams.forEach((o, i) => put('ram', o, [bx + .62 + i * .1, by + .72, -.5], [1.6 + i * .35, .8, 4.6], [0, .7, .1], i * .16));
  put('ssd', ssd, [bx - .32, by - .12, -.47], [-1.4, .4, 5.2], [.4, -.9, .5]); put('psu', psu, [-1.32, .7, .42], [-1.6, -.2, 6], [.15, .8, 0]);
  put('cool', cool, [0, 0, 0], [0, .9, 6.4], [.22, -.25, 0]); fans.forEach((o, i) => { const p = o.position.toArray(); o.position.set(0, 0, 0); put('fans', o, p, i < 3 ? [2.6, .3, 4.2] : [-3.6, .6, 3], i < 3 ? [0, 1.1, .3] : [0, -.8, .3], i * .17); });
  put('gpu', gpu, [-.42, 2.02, .47], [2.6, .2, 6.6], [.1, 1, .06]); rig.add(cab); put('glass', gSide, [0, H / 2 + .1, D / 2 + .02], [0, .4, 5.4], [0, .35, 0]); put('glass', gFront, [W / 2 + .02, H / 2 + .1, .35], [4.6, .4, 1.4], [0, -.3, 0], .22);

  // мягкая тень под корпусом
  const sq = (a, q) => { const h = a / 2, p = new T.Shape(); p.moveTo(-h + q, -h); p.lineTo(h - q, -h); p.quadraticCurveTo(h, -h, h, -h + q); p.lineTo(h, h - q); p.quadraticCurveTo(h, h, h - q, h); p.lineTo(-h + q, h); p.quadraticCurveTo(-h, h, -h, h - q); p.lineTo(-h, -h + q); p.quadraticCurveTo(-h, -h, -h + q, -h); return p; };
  const base = new T.Group(); rig.add(base); { const A0 = 5.05, Q = 1.15, sg = new T.ExtrudeGeometry(sq(A0, Q), { depth: .3, bevelEnabled: true, bevelSize: .03, bevelThickness: .03, bevelSegments: 3, curveSegments: 24 }); sg.rotateX(-Math.PI / 2); sg.translate(0, -.36, 0); const sl = new T.Mesh(sg, M(0x101114, .6, .2)); sl.receiveShadow = true; base.add(sl);
    const rf = new Reflector(new T.ShapeGeometry(sq(A0, Q), 24), { textureWidth: 1024, textureHeight: 1024, multisample: 4, color: 0x6a6a6a }); rf.rotation.x = -Math.PI / 2; rf.position.y = -.024; rf.material.transparent = true; rf.material.fragmentShader = rf.material.fragmentShader.replace('#include <tonemapping_fragment>', '').replace(/gl_FragColor = vec4\( blendOverlay\( base\.rgb, color \), 1\.0 \);/, 'gl_FragColor = vec4( base.rgb * .62, 1.0 );'); base.add(rf); base.userData.rf = rf;
    const loop = (a, q, w, y, k) => { const pts = sq(a, q).getSpacedPoints(220).map(p => new T.Vector3(p.x, y, -p.y)); const e = led(new T.TubeGeometry(new T.CatmullRomCurve3(pts, true), 260, w, 8, true), 0, k); base.add(e); return e; }; loop(A0 + .07, Q + .03, .036, -.19, 1.15); loop(A0 - .55, Q - .2, .012, -.005, .8); }
  const sh = { visible: false };
  const fl = new T.Mesh(new T.PlaneGeometry(9, 7), new T.MeshBasicMaterial({ map: glowTex, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false })); fl.rotation.x = -Math.PI / 2; fl.position.set(.6, -.01, 1); rig.add(fl); fl.visible = false;
  const pl = [[.2, 3.7, .75, .3], [-.4, 1.9, 1.15, .7]].map(([x, y, z, ph]) => { const l = new T.PointLight(0xffffff, 0, 6, 1.6); l.position.set(x, y, z); rig.add(l); return { l, ph }; });

  /* ---------- цвета темы ---------- */
  const A = new T.Color(), Bc = new T.Color(), tmp = new T.Color(), dim = new T.Color(0x24272d); let theme = '';
  const readTheme = () => { const c = getComputedStyle(document.documentElement), a = c.getPropertyValue('--a1').trim() || '#F5B700', b = c.getPropertyValue('--a2').trim() || '#FFD95C'; if (theme === a + b) return; theme = a + b; A.set(a); Bc.set(b); // подсветке нужен насыщенный цвет, даже если в теме он блёклый
    for (const q of [A, Bc]) { const h = {}; q.getHSL(h); q.setHSL(h.h, h.s < .12 ? h.s : Math.max(h.s, .85), cl(h.l, .5, .62)); } const ha = {}, hb = {}; A.getHSL(ha); Bc.getHSL(hb); if (Math.abs(ha.h - hb.h) < .06 && ha.s > .12) Bc.setHSL((ha.h + .94) % 1, .95, .55); cab.userData.cm.color.copy(A).lerp(new T.Color(0x20232a), .62); cab.userData.c2.color.copy(A); };
  const hue = (ph, t, out) => out.copy(A).lerp(Bc, .5 + .5 * Math.sin((ph - t * .16) * Math.PI * 2));

  const drawFace = (on, t) => { const k = on > .5 ? 'on' + Math.floor(t) : on > .02 ? 'logo' : 'off'; if (k === face.last) return; face.last = k; const g = face.c.getContext('2d'), w = 256; g.fillStyle = '#07080a'; g.fillRect(0, 0, w, w); g.textAlign = 'center'; if (k === 'off') { g.fillStyle = '#2c3037'; g.font = '800 38px "Exo 2",Arial'; g.fillText('BEST', w / 2, 140); } else if (k === 'logo') { g.fillStyle = '#fff'; g.font = '800 44px "Exo 2",Arial'; g.fillText('BEST', w / 2, 142); } else { g.fillStyle = '#fff'; g.font = '800 84px "Exo 2",Arial'; g.fillText(38 + Math.round(3 * Math.sin(Math.floor(t) * 1.7)) + '°', w / 2 + 10, 148); g.font = '700 26px "Exo 2",Arial'; g.fillStyle = '#' + A.getHexString(); g.fillText('CPU', w / 2, 190); } face.t.needsUpdate = true; };

  /* ---------- управление ---------- */
  let yaw = 0, pitch = 0, vy = 0, drag = null, idle = 9; const dn = e => { drag = [e.clientX, e.clientY]; cv.setPointerCapture(e.pointerId); cv.style.cursor = 'grabbing'; }, mv = e => { if (!drag) return; const dx = e.clientX - drag[0], dy = e.clientY - drag[1]; drag = [e.clientX, e.clientY]; yaw += dx * .008; vy = dx * .008; if (e.pointerType === 'mouse') pitch = cl(pitch + dy * .004, -.25, .5); idle = 0; }, up = () => { drag = null; cv.style.cursor = 'grab'; };
  cv.addEventListener('pointerdown', dn); cv.addEventListener('pointermove', mv); cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);

  let sw = 0; const size = () => { const r = el.getBoundingClientRect(); if (!r.width) return; R.setSize(r.width, r.height, false); cam.aspect = r.width / r.height; cam.fov = 25 / Math.min(1, cam.aspect * 1.02); cam.updateProjectionMatrix(); sw = r.width; }; const ro = new ResizeObserver(() => { size(); if (calm) draw(ON + 4, 0); }); ro.observe(el);

  /* ---------- кадр ---------- */
  let label = ''; const say = (n, s) => { const k = n + s; if (k === label) return; label = k; cap.innerHTML = n ? `<i>${n}/${STEPS.length}</i>${s}` : s; cap.classList.remove('in'); void cap.offsetWidth; cap.classList.add('in'); };
  const q = new T.Quaternion(), eu = new T.Euler();
  function draw(t, dt) { readTheme();
    const out = inOut(cl((t - HOLD) / (END - HOLD))), on = cl((t - ON) / 1.3) * (1 - cl((t - HOLD + .5) / .6)); const flick = on > 0 && on < 1 && t < ON + 1.4 ? (Math.sin(t * 46) > -.2 ? 1 : .35) : 1; let moving = 0;
    for (const p of parts) { const [a, d] = AT[p.k], k = seat(cl((t - a - p.late) / d)), e = 1 - k; p.G.visible = t > a + p.late && out < 1; if (k < 1 && k > 0) moving = 1; const arc = Math.sin(Math.min(1, k) * Math.PI) * .25;
      p.G.position.copy(p.pos).addScaledVector(p.from, e); p.G.position.y += arc * e; eu.set(p.rot[0] * e, p.rot[1] * e, p.rot[2] * e); let sc = cl((t - a - p.late) / .28);
      if (out > 0) { moving = 1; p.G.position.addScaledVector(p.from, out * (p.k === 'glass' ? .55 : .42)); sc = 1 - cl((out - .55) / .45); } p.G.quaternion.setFromEuler(eu); p.G.scale.setScalar(Math.max(.001, sc)); }
    { const [a, d] = AT.cab, k = inOut(cl((t - a) / d)) * (1 - cl(out * 2.4)); cab.visible = k > 0; for (const c of CB) c.g.setDrawRange(0, Math.floor(c.n * k / 21) * 21); if (k > 0 && k < 1) moving = 1; }
    const boot = cl(t / .7), fin = 1 - cl((t - END + .25) / .25); frame.scale.setScalar(lerp(.94, 1, inOut(boot)));
    // свет
    for (const l of LED) { hue(l.ph, t, tmp).multiplyScalar(1.35 * l.k * on * flick); l.mat.color.copy(l.off ? new T.Color(l.off, l.off, l.off) : dim).multiplyScalar(1 - on).add(tmp); }
    for (const h of HALO) { hue(h.ph, t, h.mat.color); h.mat.opacity = h.k * on * flick; }
    for (const r of rotMats) { hue(r.ph, t, tmp); r.mat.emissive.copy(tmp); r.mat.emissiveIntensity = .55 * on * flick; r.mat.color.setHex(0x5a606a).lerp(tmp, .35 * on); }
    for (const { l, ph } of pl) { hue(ph, t, l.color); l.intensity = 9 * on * flick; }
    key.intensity = lerp(2.9, 1.7, on); S.environmentIntensity = lerp(1.6, 1, on);
    const spin = Math.pow(cl((t - ON + .2) / 2.2), 2) * (1 - cl((t - HOLD) / .9)); for (const s of spins) { s.a += s.v * spin * dt; s.o.rotation.z = s.a; } drawFace(on, t);
    // камера: ближе к мелким деталям, плавный облёт готового ПК
    idle += dt; if (!drag) { yaw += vy * .0; vy *= .9; if (idle > 2.5) { yaw *= Math.pow(.18, dt); pitch *= Math.pow(.18, dt); } }
    const zm = inOut(cl((t - 1.6) / 1.4)) * (1 - inOut(cl((t - 6) / 1.4))), orbit = inOut(cl((t - ON) / 3)) * (1 - inOut(cl((t - HOLD + 1) / 1.4)));
    const az = .62 + Math.sin(t * .23) * .1 - zm * .22 + Math.sin((t - ON) * .62) * .34 * orbit + yaw, ele = .17 + zm * .03 + Math.sin((t - ON) * .4) * .03 * orbit + pitch, dist = lerp(16.9, 11.6, zm) + out * 2.2; const tx = lerp(0, -.35, zm), ty = lerp(2.18, 2.95, zm) - (cam.aspect < .95 ? .42 : 0);
    cam.position.set(tx + Math.sin(az) * Math.cos(ele) * dist, ty + Math.sin(ele) * dist, Math.cos(az) * Math.cos(ele) * dist); cam.lookAt(tx, ty, 0);
    if (moving || t < 1) R.shadowMap.needsUpdate = true; R.render(S, cam); cv.style.opacity = boot * fin > .5 ? 1 : boot * fin;
    let s = 0; STEPS.forEach(([k], i) => { if (t >= AT[k][0]) s = i + 1; }); if (t >= HOLD) say('', 'Соберём и ваш'); else if (t >= ON + 2.6) say('', 'Работает! Покрутите его'); else if (t >= ON) say('', 'Включаем'); else if (s) say(s, STEPS[s - 1][1]); else say('', 'Начинаем сборку'); }

  let raf = 0, last = 0, T0 = opt.t || 0, seen = true, dead = false; const loop = n => { raf = 0; if (dead || !seen || document.hidden) return; raf = requestAnimationFrame(loop); if (phone && n - last < 24) return; const dt = Math.min(.05, (n - last) / 1000 || 0); last = n; if (!sw) return size(); T0 += dt * (T0 < ON ? 1.4 : T0 > HOLD ? 1.25 : 1); if (T0 > END + .3) T0 = 0; draw(T0, dt); };
  const go = () => { if (!raf && !dead && !calm && !opt.still) { last = performance.now(); raf = requestAnimationFrame(loop); } };
  const io = new IntersectionObserver(e => { seen = e[e.length - 1].isIntersecting; if (seen) go(); }, { rootMargin: '60px' }); io.observe(el); document.addEventListener('visibilitychange', go);
  size(); R.shadowMap.needsUpdate = true; if (calm) draw(ON + 4, 0); else if (!opt.still) go();
  const stop = () => { dead = true; cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); document.removeEventListener('visibilitychange', go); S.traverse(o => { o.geometry && o.geometry.dispose(); for (const x of [].concat(o.material || [])) { x.map && x.map.dispose(); x.dispose(); } }); S.environment && S.environment.dispose(); R.dispose(); try { R.forceContextLoss(); } catch (e) {} cv.remove(); cap.remove(); };
  cv.addEventListener('webglcontextlost', e => { if (!dead) { e.preventDefault(); stop(); opt.fail && opt.fail(); } });
  const AMB = new T.Color(1, .27, .0), ICE = new T.Color(.07, .42, 1), HOT = new T.Color(1, .60, .22), DEEP = new T.Color(1, .15, 0), LITE = new T.Color(1, .70, .34), LITI = new T.Color(.72, .9, 1), iceI = new Set([2, 3, 5, 6, 7, 8, 20]), cc = new T.Color(), blk = new T.MeshBasicMaterial({ color: 0 });
  const FA = { mb: [0, .62], cpu: [.45, .5], ram: [.68, .42], ssd: [.92, .42], psu: [1.08, .52], cool: [1.3, .62], fans: [1.62, .48], gpu: [1.98, .66], cab: [2.5, .5], glass: [2.72, .6] };
  // t — секунды сборки (готово к 3,3), on — яркость подсветки 0…1, kick — удар волны фона 0…1, ang — угол вентиляторов
  function film(t, o) { const { on = 1, kick = 0, ang = 0, az = .6, el = .14, dist = 17, ty = 2.45, tx = 0, glow = false } = o, P = on * (1 + .55 * kick);
    for (const p of parts) { const [a, d] = FA[p.k], k = seat(cl((t - a - p.late * .6) / d)), e = 1 - k; p.G.visible = t > a + p.late * .6; p.G.position.copy(p.pos).addScaledVector(p.from, e); p.G.position.y += Math.sin(Math.min(1, k) * Math.PI) * .25 * e; eu.set(p.rot[0] * e, p.rot[1] * e, p.rot[2] * e); p.G.quaternion.setFromEuler(eu); p.G.scale.setScalar(Math.max(.001, cl((t - a - p.late * .6) / .14))); }
    { const k = inOut(cl((t - FA.cab[0]) / FA.cab[1])); cab.visible = k > 0; cab.children.forEach((e, i) => { if (e.isMesh) { e.material.color.setHex(e.material === cab.children[0].material ? 0x0c0c0e : 0xff8a00); e.material.roughness = .42; } }); for (const c of CB) c.g.setDrawRange(0, Math.floor(c.n * k / 21) * 21); }
    LED.forEach((l, i) => { const bs = i >= 21; cc.copy(bs ? DEEP : i === 0 ? HOT : iceI.has(i) ? ICE : AMB).multiplyScalar((bs ? .6 + .35 * kick + .2 * on : P) * l.k * (glow ? 1 : 1.5)); l.mat.color.setHex(0x191a1e).multiplyScalar(1 - on).add(cc); if (!glow) l.mat.color.lerp(bs ? HOT : iceI.has(i) ? LITI : LITE, bs ? .4 : .5 * on); });
    HALO.forEach(h => { h.mat.color.copy(AMB); h.mat.opacity = h.k * .5 * P; });
    rotMats.forEach((q, i) => { const g = i >= 7; q.mat.color.setHex(g ? 0x0c0c0e : 0x3a332c); q.mat.emissive.copy(AMB); q.mat.emissiveIntensity = (g ? .36 : .95) * P; });
    pl.forEach(({ l }, i) => { l.color.copy(i ? ICE : AMB).lerp(HOT, .4); l.intensity = (i ? 10 : 22) * P; });
    key.intensity = lerp(5.2, 1.35, on); rimL.intensity = 2.6 + 3.5 * kick; rimR.intensity = 2.6 + 3.5 * kick; fill.intensity = lerp(2.6, .5, on); S.environmentIntensity = lerp(2.1, 1, on) + .25 * kick;
    spins.forEach(z => { z.o.rotation.z = z.a + Math.sign(z.v) * ang; }); gm.opacity = lerp(.05, .15, on); gm.envMapIntensity = lerp(1.3, 3.2, on); drawFace(on, 20);
    cam.position.set(tx + Math.sin(az) * Math.cos(el) * dist, ty + Math.sin(el) * dist, Math.cos(az) * Math.cos(el) * dist); cam.lookAt(tx, ty, 0); R.shadowMap.needsUpdate = true;
    const keep = []; if (glow) { const ledM = new Set(LED.map(l => l.mat)), rot = new Set(rotMats.map(q => q.mat)); S.traverse(x => { if (!x.isMesh) return; const M0 = x.material; if (ledM.has(M0)) return; keep.push([x, M0, x.visible]); if (x === base.userData.rf || M0 === gm || M0 === em || M0.blending === T.AdditiveBlending || M0.transparent) x.visible = false; else if (!rot.has(M0)) x.material = blk; }); }
    const env = S.environment, tm = R.toneMapping; if (glow) { S.environment = null; } R.render(S, cam); S.environment = env; for (const [x, M0, v] of keep) { x.material = M0; x.visible = v; } }
  return { film, cam, R, stop, info: () => R.info.render, seek: t => { for (const s of spins) s.a = t * 3; R.shadowMap.needsUpdate = true; draw(t, 0); } };
}
