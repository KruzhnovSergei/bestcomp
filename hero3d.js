// Bestcomp — 3D-анимация сборки системного блока на главном экране (three.js).
// Детали по очереди встают в корпус, крутятся вентиляторы, загорается подсветка в цветах выбранного стиля сайта.
// Нет WebGL или посетитель отключил анимации — остаётся плоская SVG-анимация.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const host = document.getElementById('shot');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
if (host && !reduce) start();

function start() {
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }); } catch (e) { return; }
  if (!renderer.getContext()) return;
  // телефон или слабый компьютер — проще картинка и не чаще 40 кадров в секунду
  const weak = matchMedia('(max-width: 700px)').matches || (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4;
  renderer.setPixelRatio(weak ? 1 : Math.min(devicePixelRatio || 1, 1.5));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const cv = renderer.domElement;
  cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
  cv.setAttribute('role', 'img');
  cv.setAttribute('aria-label', 'Анимация: сборка игрового компьютера');

  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(renderer), 0.04).texture;
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim() || '#888';

  // ---------- материалы ----------
  const M = {
    metal: new THREE.MeshStandardMaterial({ color: 0x17181c, metalness: 0.7, roughness: 0.38 }),
    metal2: new THREE.MeshStandardMaterial({ color: 0x23252b, metalness: 0.6, roughness: 0.45 }),
    pcb: new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.25, roughness: 0.55 }),
    alu: new THREE.MeshStandardMaterial({ color: 0x9aa1ab, metalness: 1, roughness: 0.32, envMapIntensity: 0.7 }),
    plastic: new THREE.MeshStandardMaterial({ color: 0x0b0c0f, metalness: 0.1, roughness: 0.55 }),
    copper: new THREE.MeshStandardMaterial({ color: 0xb87333, metalness: 1, roughness: 0.3 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x1a2430, metalness: 0, roughness: 0.08, transparent: true, opacity: 0.1, envMapIntensity: 0.5, depthWrite: false }),
    rgb1: new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xff2e88, emissiveIntensity: 0 }),
    rgb2: new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0x2cf5e8, emissiveIntensity: 0 }),
    sleeve1: new THREE.MeshStandardMaterial({ color: 0xff2e88, metalness: 0.2, roughness: 0.5 }),
    sleeve2: new THREE.MeshStandardMaterial({ color: 0x2cf5e8, metalness: 0.2, roughness: 0.5 }),
  };
  // текстура платы: дорожки и контакты
  {
    const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d');
    g.fillStyle = '#18222c'; g.fillRect(0, 0, 512, 512); g.strokeStyle = '#2f4250'; g.lineWidth = 2;
    for (let i = 0; i < 70; i++) { g.beginPath(); let x = Math.random() * 512, y = Math.random() * 512; g.moveTo(x, y); for (let k = 0; k < 3; k++) { Math.random() < .5 ? x += (Math.random() - .5) * 160 : y += (Math.random() - .5) * 160; g.lineTo(x, y); } g.stroke(); }
    g.fillStyle = '#44525e'; for (let i = 0; i < 120; i++) g.fillRect(Math.random() * 512, Math.random() * 512, 6, 3);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; M.pcb.map = t;
  }

  const box = (w, h, d, m) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  const at = (o, x, y, z) => (o.position.set(x, y, z), o);
  const root = new THREE.Group(); scene.add(root);
  const parts = []; // {obj, target, from, t0}
  const part = (obj, t0, from) => { root.add(obj); parts.push({ obj, target: obj.position.clone(), from: new THREE.Vector3(...from), t0 }); return obj; };
  const fans = [];
  function fan(r, mat) {
    const g = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, r * 0.09, 10, 48), mat || M.plastic); g.add(ring);
    const frame = box(r * 2.25, r * 2.25, r * 0.28, M.plastic); frame.position.z = -r * 0.16; g.add(frame);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.32, r * 0.32, r * 0.2, 24), M.metal2); hub.rotation.x = Math.PI / 2; g.add(hub);
    const blades = new THREE.Group();
    for (let i = 0; i < 7; i++) { const b = box(r * 0.62, r * 0.26, r * 0.04, M.metal2); b.position.x = r * 0.5; b.rotation.x = 0.5; const p = new THREE.Group(); p.add(b); p.rotation.z = i / 7 * Math.PI * 2; blades.add(p); }
    g.add(blades); fans.push(blades); return g;
  }

  // ---------- корпус (каркас) ----------
  const W = 4.5, H = 4.7, D = 2.2;
  const shell = new THREE.Group();
  shell.add(at(box(W, 0.08, D, M.metal), 0, H, 0), at(box(W, 0.08, D, M.metal), 0, 0, 0));
  shell.add(at(box(0.08, H, D, M.metal), -W / 2, H / 2, 0));               // задняя стенка
  shell.add(at(box(W, H, 0.06, M.metal), 0, H / 2, -D / 2));               // стенка за платой
  const front = at(box(0.1, H, D, M.metal2), W / 2, H / 2, 0); shell.add(front);
  for (const y of [0.6, 1.2, 1.8, 2.4, 3.0, 3.6, 4.2]) shell.add(at(box(0.02, 0.03, D * 0.9, M.rgb2), W / 2 + 0.06, y, 0)); // щели на передней панели
  shell.add(at(box(W - 0.1, 1.0, D - 0.1, M.metal2), 0, 0.55, 0));        // кожух блока питания
  const strip = at(box(W - 0.3, 0.04, 0.04, M.rgb1), 0, 1.06, D / 2 - 0.12); shell.add(strip);
  root.add(shell);

  // ---------- детали ----------
  const mb = new THREE.Group();
  mb.add(at(box(2.6, 3.05, 0.05, M.pcb), 0, 0, 0));
  mb.add(at(box(0.5, 0.9, 0.22, M.metal2), -1.05, 0.9, 0.12), at(box(0.9, 0.35, 0.22, M.metal2), -0.4, 1.3, 0.12)); // радиаторы VRM
  mb.add(at(box(0.1, 1.4, 0.12, M.plastic), 0.72, 0.62, 0.06), at(box(0.1, 1.4, 0.12, M.plastic), 0.9, 0.62, 0.06)); // слоты памяти
  mb.add(at(box(2.2, 0.08, 0.12, M.plastic), -0.15, -0.55, 0.06));         // PCIe
  mb.add(at(box(0.8, 0.2, 0.03, M.alu), -0.4, -1.05, 0.05));                // M.2 SSD
  mb.add(at(box(0.6, 0.6, 0.06, M.alu), -0.2, 0.75, 0.05));                 // сокет
  mb.position.set(-0.8, 2.75, -D / 2 + 0.06);
  part(mb, 0.3, [-0.8, 2.75, -6]);

  const cooler = new THREE.Group();
  for (let i = 0; i < 26; i++) cooler.add(at(box(1.05, 0.018, 0.95, M.alu), 0, -0.62 + i * 0.05, 0));
  for (const x of [-0.3, -0.1, 0.1, 0.3]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.5, 12), M.copper); p.position.set(x, -0.1, 0.1); cooler.add(p); }
  const cf = fan(0.47, M.rgb2); cf.rotation.y = Math.PI / 2; cf.position.set(0.6, 0.02, 0); cooler.add(cf);
  cooler.position.set(-1.0, 3.55, -D / 2 + 0.6);
  part(cooler, 1.4, [-1.0, 7.5, -D / 2 + 0.6]);

  for (const [i, x] of [[0, -0.08], [1, 0.1]]) {
    const r = new THREE.Group(); r.add(box(0.07, 1.33, 0.36, M.metal2)); r.add(at(box(0.075, 1.3, 0.06, M.rgb1), 0, 0, 0.2));
    r.position.set(x, 3.37, -D / 2 + 0.3); part(r, 2.3 + i * 0.25, [x, 6.5, -D / 2 + 0.3]);
  }

  const gpu = new THREE.Group();
  gpu.add(box(3.1, 0.55, 1.25, M.metal));
  gpu.add(at(box(3.1, 0.05, 1.25, M.metal2), 0, 0.3, 0));                     // бэкплейт
  gpu.add(at(box(2.6, 0.04, 0.05, M.rgb2), -0.1, 0.15, 0.64));                // светящаяся полоса сбоку
  gpu.add(at(box(0.5, 0.12, 0.06, M.rgb1), 1.05, 0.15, 0.64));                // «логотип»
  for (const x of [-1.0, 0, 1.0]) { const f = fan(0.42); f.rotation.x = Math.PI / 2; f.position.set(x, -0.29, 0); gpu.add(f); }
  gpu.position.set(-0.55, 1.95, -D / 2 + 0.72);
  part(gpu, 3.4, [6, 1.95, -D / 2 + 0.72]);

  for (const [i, y] of [[0, 1.55], [1, 2.75], [2, 3.95]]) {
    const f = fan(0.5, M.rgb1); f.rotation.y = -Math.PI / 2; f.position.set(W / 2 - 0.22, y, 0);
    part(f, 4.6 + i * 0.3, [W / 2 + 3, y, 0]);
  }
  { const f = fan(0.47, M.rgb2); f.rotation.y = Math.PI / 2; f.position.set(-W / 2 + 0.2, 3.85, -0.2); part(f, 5.6, [-W / 2 - 3, 3.85, -0.2]); }

  // кабели (оплётка)
  const tube = (pts, m) => new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), 40, 0.07, 10), m);
  part(tube([[0.45, 2.9, -0.9], [0.9, 2.6, -0.7], [1.2, 1.6, -0.5], [1.3, 1.05, -0.4]], M.sleeve1), 6.2, [0.9, 2.0, 4]);
  part(tube([[0.7, 2.22, 0.2], [0.9, 1.6, 0.3], [1.1, 1.05, 0.2]], M.sleeve2), 6.5, [0.9, 1.6, 4]);
  part(tube([[-1.7, 4.2, -0.9], [-1.9, 4.45, -0.4], [-1.2, 4.55, 0.2]], M.sleeve2), 6.8, [-1.5, 4.4, 4]);

  // стеклянная боковая крышка
  const glass = at(box(W - 0.05, H - 0.05, 0.03, M.glass), 0, H / 2, D / 2 + 0.03);
  part(glass, 7.6, [0, H / 2, D / 2 + 3.5]);

  // ---------- свет ----------
  scene.add(new THREE.AmbientLight(0xffffff, 0.25));
  const key = new THREE.DirectionalLight(0xffffff, 1.4); key.position.set(4, 8, 6); scene.add(key);
  const fill = new THREE.PointLight(0xffffff, 2.2, 7, 1.5); fill.position.set(0.2, 3.2, 1.6); scene.add(fill);
  const in1 = new THREE.PointLight(0xff2e88, 0, 6, 1.6); in1.position.set(1.4, 2.6, 0.3); scene.add(in1);
  const in2 = new THREE.PointLight(0x2cf5e8, 0, 6, 1.6); in2.position.set(-1.2, 3.6, 0.4); scene.add(in2);

  // ---------- эффект свечения ----------
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(weak ? 128 : 256, weak ? 128 : 256), 0.6, 0.4, 0.75); composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // ---------- цвета из стиля сайта ----------
  function themeColors() {
    const a1 = new THREE.Color(css('--a1')), a2 = new THREE.Color(css('--a2'));
    M.rgb1.emissive.copy(a1); M.rgb2.emissive.copy(a2); M.sleeve1.color.copy(a1); M.sleeve2.color.copy(a2);
    in1.color.copy(a1); in2.color.copy(a2);
    scene.background = new THREE.Color(css('--slot'));
  }
  themeColors();
  new MutationObserver(themeColors).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  // ---------- размер и запуск ----------
  function resize() { const w = host.clientWidth, h = host.clientHeight || w; renderer.setSize(w, h, false); composer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); }
  host.style.position = 'relative'; host.appendChild(cv);
  const svg = host.querySelector('svg.build'); if (svg) svg.style.visibility = 'hidden';
  resize(); addEventListener('resize', resize);

  const LOOP = 12, ease = t => 1 - Math.pow(1 - t, 3), clamp = t => Math.max(0, Math.min(1, t));
  let visible = true, last = performance.now(), T = 0, useBloom = true, stopped = false;
  // самопроверка скорости: медленно — выключаем свечение, совсем медленно — возвращаем плоскую анимацию
  let fpsN = 0, fpsT = 0, checks = 0, lastDraw = 0;
  function fallback() { stopped = true; cv.remove(); if (svg) svg.style.visibility = ''; }
  new IntersectionObserver(e => { visible = e[0].isIntersecting; }).observe(host);
  const target = new THREE.Vector3(0, 2.35, 0);

  function frame(now) {
    if (stopped) return;
    requestAnimationFrame(frame);
    if (!visible || document.hidden) { last = now; return; }
    if (weak && now - lastDraw < 24) return; lastDraw = now;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    fpsN++; fpsT += dt;
    if (fpsT >= 3) { const fps = fpsN / fpsT; fpsN = 0; fpsT = 0; checks++;
      if (fps < 26 && useBloom) useBloom = false;
      else if (fps < 18 && !useBloom && checks >= 2) return fallback(); }
    T += dt; const t = T % LOOP;
    // сборка: каждая деталь подлетает в своё время; в конце цикла всё разлетается
    const out = clamp((t - 11.2) / 0.8);
    for (const p of parts) {
      const k = ease(clamp((t - p.t0) / 0.9)) * (1 - ease(out));
      p.obj.position.lerpVectors(p.from, p.target, k);
      p.obj.visible = k > 0.001;
    }
    // подсветка разгорается после стекла
    const glow = clamp((t - 7.9) / 0.8) * (1 - out), pulse = 0.85 + 0.15 * Math.sin(T * 2.2);
    M.rgb1.emissiveIntensity = M.rgb2.emissiveIntensity = (0.25 + 1.8 * glow) * pulse;
    in1.intensity = in2.intensity = 3.5 * glow;
    for (const f of fans) f.rotation.z += dt * (6 + 10 * glow);
    // камера медленно облетает корпус
    const a = 0.5 + Math.sin(T * 0.25) * 0.32;
    camera.position.set(Math.sin(a) * 14.5, 4.6 + Math.sin(T * 0.18) * 0.6, Math.cos(a) * 14.5);
    camera.lookAt(target);
    if (useBloom) composer.render(); else renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);
}
