#!/usr/bin/env python3
"""Три дополнительных варианта анимации сборки ПК для главной (hero/anim-2..4.svg).
Каждый файл — самостоятельный SVG со своими стилями (префикс .bvN), цвета берутся из темы сайта (var(--a1) и т.п.)."""
import math
import os
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'hero') + '/'

def blades(r, n=7, cls='bl'):
    return ''.join(f'<path class="{cls}" transform="rotate({i*360/n:.1f})" d="M0 {-r*0.22:.1f} C{r*0.38:.1f} {-r*0.5:.1f} {r*0.66:.1f} {-r*0.28:.1f} {r*0.74:.1f} {r*0.12:.1f} C{r*0.46:.1f} {-r*0.02:.1f} {r*0.24:.1f} {-r*0.06:.1f} 0 {-r*0.22:.1f}Z"/>' for i in range(n))

def fan(cx, cy, r, ring='ring', frame=True, n=7):
    f = f'<rect class="ff" x="{cx-r*1.08:.1f}" y="{cy-r*1.08:.1f}" width="{r*2.16:.1f}" height="{r*2.16:.1f}" rx="{r*0.22:.1f}"/>' if frame else ''
    return (f'<g>{f}<circle class="fh" cx="{cx}" cy="{cy}" r="{r*0.98:.1f}"/>'
            f'<g class="spin" style="transform-origin:{cx}px {cy}px"><g transform="translate({cx} {cy})">{blades(r, n)}</g></g>'
            f'<circle class="hub" cx="{cx}" cy="{cy}" r="{r*0.24:.1f}"/>'
            f'<circle class="{ring}" cx="{cx}" cy="{cy}" r="{r*0.99:.1f}"/></g>')

def efan(cx, cy, rx, ry):  # вентилятор «с ребра» под углом — эллипс с подсветкой
    return (f'<g><ellipse class="efb" cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry}"/>'
            f'<ellipse class="efr rgb" cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry}"/>'
            f'<ellipse class="efh" cx="{cx}" cy="{cy}" rx="{rx*0.28:.1f}" ry="{ry*0.5:.1f}"/></g>')

def steps(p, spec, dur=11):
    """spec: [(n, start%, end%, transform)] → css анимации появления по шагам"""
    css = [f'.{p} .st{{opacity:0;animation:{dur}s infinite cubic-bezier(.2,.8,.2,1)}}']
    for n, a, b, tr in spec:
        css.append(f'.{p} .s{n}{{animation-name:{p}s{n}}}')
        css.append(f'@keyframes {p}s{n}{{0%,{a}%{{opacity:0;transform:{tr}}}{b}%,92%{{opacity:1;transform:none}}100%{{opacity:0}}}}')
    return '\n'.join(css)

def common(p, dur=11, rgb_on=72):
    return f'''.{p}{{width:100%;height:100%;padding:3% 4% 0;box-sizing:border-box;display:block}}
.{p} .s-a1{{stop-color:var(--a1)}}.{p} .s-a2{{stop-color:var(--a2)}}
.{p} .spin{{transform-box:view-box;animation:{p}spin .8s linear infinite}}
@keyframes {p}spin{{to{{transform:rotate(360deg)}}}}
.{p} .rgb{{animation:{p}rgb {dur}s infinite}}
@keyframes {p}rgb{{0%,{rgb_on}%{{opacity:.12}}{rgb_on+5}%,92%{{opacity:1}}100%{{opacity:.12}}}}
.{p} .cab{{fill:none;stroke-linecap:round;stroke-dasharray:300;stroke-dashoffset:300;animation:{p}cab {dur}s infinite}}
@keyframes {p}cab{{0%,58%{{stroke-dashoffset:300}}66%,92%{{stroke-dashoffset:0}}100%{{stroke-dashoffset:0;opacity:0}}}}
.{p} .okbg{{fill:var(--ok)}}.{p} .oktx{{fill:var(--onA);font:700 10px 'JetBrains Mono',monospace;letter-spacing:1px}}
@media (prefers-reduced-motion:reduce){{.{p} .st,.{p} .rgb{{animation:none;opacity:1}}.{p} .cab{{animation:none;stroke-dashoffset:0}}.{p} .spin{{animation:none}}}}'''

GLOW = '<filter id="{p}G" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>'
SHAD = '<filter id="{p}S" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="3" stdDeviation="3" flood-color="#000" flood-opacity=".5"/></filter>'
RGBG = '<linearGradient id="{p}R" x1="0" y1="0" x2="1" y2="0"><stop offset="0" class="s-a1"/><stop offset="1" class="s-a2"/></linearGradient><linearGradient id="{p}RV" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="s-a2"/><stop offset="1" class="s-a1"/></linearGradient>'

def badge(p, x, y, n):
    return f'<g class="st s{n}"><rect class="okbg" x="{x-78}" y="{y}" width="156" height="22" rx="11"/><text class="oktx" x="{x}" y="{y+15}" text-anchor="middle">СОБРАНО · ПРОВЕРЕНО</text></g>'

# ---------------------------------------------------------------- 2. Аквариум
def v2():
    p = 'bv2'
    d = (GLOW + SHAD + RGBG).replace('{p}', p) + f'''
<linearGradient id="{p}M" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a2d34"/><stop offset="1" stop-color="#101115"/></linearGradient>
<linearGradient id="{p}A" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#8d949e"/><stop offset=".45" stop-color="#e4e8ee"/><stop offset="1" stop-color="#7c838d"/></linearGradient>
<radialGradient id="{p}C" cx=".5" cy=".45" r=".8"><stop offset="0" stop-color="#151820"/><stop offset="1" stop-color="#06070a"/></radialGradient>
<linearGradient id="{p}GL" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".2"/><stop offset=".3" stop-color="#fff" stop-opacity=".02"/><stop offset=".6" stop-color="#fff" stop-opacity=".1"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
<pattern id="{p}P" width="14" height="14" patternUnits="userSpaceOnUse"><path d="M0 4h5v5h9M3 14v-3h7" fill="none" stroke="#2a3440" stroke-width=".7"/></pattern>'''
    tubes = (f'<path class="tube" d="M150 150 C150 120 120 110 118 82"/><path class="tube" d="M168 150 C170 118 200 108 204 82"/>'
             f'<path class="tubeh" d="M150 150 C150 120 120 110 118 82"/><path class="tubeh" d="M168 150 C170 118 200 108 204 82"/>')
    svg = f'''<svg class="{p}" viewBox="0 0 400 470" preserveAspectRatio="xMidYMin meet" role="img" aria-label="Анимация: сборка компьютера в корпусе-аквариуме">
<defs>{d}</defs>
<ellipse cx="200" cy="452" rx="180" ry="12" fill="#000" opacity=".45"/>
<!-- корпус-аквариум: тонкая рама, стекло спереди и сбоку -->
<rect x="26" y="30" width="348" height="410" rx="10" fill="url(#{p}M)" stroke="#3a3e47" stroke-width="1.5"/>
<rect x="36" y="40" width="328" height="388" rx="5" fill="url(#{p}C)"/>
<rect x="36" y="40" width="250" height="388" fill="url(#{p}P)" opacity=".35"/>
<rect x="290" y="40" width="74" height="388" fill="#0b0d11"/>
<rect class="rgb" x="288" y="44" width="3" height="380" rx="1.5" fill="url(#{p}RV)" filter="url(#{p}G)"/>
<rect x="50" y="440" width="40" height="8" rx="3" fill="#0b0c0f"/><rect x="310" y="440" width="40" height="8" rx="3" fill="#0b0c0f"/>
<!-- материнская плата -->
<g class="st s1" filter="url(#{p}S)"><rect x="60" y="100" width="190" height="236" rx="4" fill="#141b24" stroke="#2c3a48"/><rect x="60" y="100" width="190" height="236" rx="4" fill="url(#{p}P)"/>
  <rect x="60" y="100" width="22" height="92" fill="#1b1e24"/><rect class="rgb" x="62" y="104" width="3" height="84" rx="1.5" fill="url(#{p}RV)" filter="url(#{p}G)"/>
  <rect x="90" y="250" width="150" height="7" rx="2" fill="#0a0b0d" stroke="#9aa1ab" stroke-width=".8"/>
  <rect x="104" y="300" width="80" height="16" rx="2" fill="url(#{p}A)" opacity=".8"/>
  <path d="M100 114h40M100 122h40M100 130h40" stroke="#3a3e47" stroke-width="3"/></g>
<!-- процессор + помпа СЖО -->
<g class="st s2"><rect x="138" y="138" width="44" height="44" rx="3" fill="#0a0b0d" stroke="#4a4f59"/><rect x="144" y="144" width="32" height="32" rx="3" fill="url(#{p}A)"/></g>
<g class="st s3"><g filter="url(#{p}S)">{tubes}</g>
  <circle cx="160" cy="160" r="26" fill="#14161b" stroke="#3a3e47" stroke-width="2"/>
  <circle class="rgb pring" cx="160" cy="160" r="21" filter="url(#{p}G)"/>
  <circle cx="160" cy="160" r="15" fill="#0b0c0f"/><text x="160" y="164" text-anchor="middle" class="plogo">BEST</text></g>
<!-- радиатор СЖО сверху -->
<g class="st s4" filter="url(#{p}S)"><rect x="56" y="52" width="226" height="26" rx="3" fill="url(#{p}M)" stroke="#3a3e47"/>
  <path d="{" ".join(f"M{62+i*4} 56v18" for i in range(54))}" stroke="#2c3038" stroke-width="1.6"/>
  {efan(98, 86, 34, 7)}{efan(170, 86, 34, 7)}{efan(242, 86, 34, 7)}</g>
<!-- память -->
<g class="st s5" filter="url(#{p}S)"><rect x="206" y="122" width="11" height="104" rx="2" fill="url(#{p}M)"/><rect x="222" y="122" width="11" height="104" rx="2" fill="url(#{p}M)"/>
  <rect class="rgb" x="206" y="116" width="11" height="10" rx="2" fill="url(#{p}RV)" filter="url(#{p}G)"/><rect class="rgb" x="222" y="116" width="11" height="10" rx="2" fill="url(#{p}RV)" filter="url(#{p}G)"/></g>
<!-- видеокарта на вертикальном креплении -->
<g class="st s6" filter="url(#{p}S)"><rect x="96" y="262" width="176" height="62" rx="6" fill="url(#{p}M)" stroke="#3a3e47"/>
  {fan(130, 293, 20, 'ringd', False)}{fan(184, 293, 20, 'ringd', False)}{fan(238, 293, 20, 'ringd', False)}
  <rect class="rgb" x="96" y="262" width="176" height="3" rx="1.5" fill="url(#{p}R)" filter="url(#{p}G)"/>
  <text x="184" y="320" text-anchor="middle" class="gtx">GEFORCE RTX</text></g>
<!-- нижние вентиляторы -->
<g class="st s7">{efan(92, 404, 38, 9)}{efan(176, 404, 38, 9)}{efan(260, 404, 38, 9)}</g>
<!-- боковые вентиляторы -->
<g class="st s8">{fan(327, 130, 24, 'ring')}{fan(327, 220, 24, 'ring')}{fan(327, 310, 24, 'ring')}</g>
<!-- кабели -->
<path class="cab c1" stroke-width="6" d="M250 150 C276 170 276 240 262 262"/>
<path class="cab c2" stroke-width="6" d="M120 336 C120 360 160 372 200 372"/>
<!-- стекло: панорама без стойки -->
<g class="st s9"><rect x="32" y="36" width="336" height="396" rx="7" class="glass"/><rect x="32" y="36" width="336" height="396" rx="7" fill="url(#{p}GL)"/>
  <path class="glint" d="M100 36 L50 150M140 36 L70 210M330 36 L300 120"/></g>
{badge(p, 168, 344, 10)}
</svg>'''
    css = common(p) + f'''
.{p} .ff{{fill:#0c0d10;stroke:#262930}}.{p} .fh{{fill:#050608}}.{p} .bl{{fill:#2a2d34;stroke:#454a54;stroke-width:.6}}.{p} .hub{{fill:#1a1c21;stroke:#3a3e47}}
.{p} .ring{{fill:none;stroke:var(--a2);stroke-width:3;filter:url(#{p}G);animation:{p}rgb 11s infinite}}.{p} .ringd{{fill:none;stroke:#2a2d34;stroke-width:2}}
.{p} .efb{{fill:#0c0d10;stroke:#2a2d34}}.{p} .efr{{fill:none;stroke:var(--a2);stroke-width:2.5;filter:url(#{p}G)}}.{p} .efh{{fill:#1a1c21}}
.{p} .tube{{fill:none;stroke:#1b1d22;stroke-width:9;stroke-linecap:round}}.{p} .tubeh{{fill:none;stroke:#3a3e47;stroke-width:2;stroke-linecap:round;transform:translate(-2px,0)}}
.{p} .pring{{fill:none;stroke:url(#{p}R);stroke-width:4}}.{p} .plogo{{fill:#5a606b;font:700 8px 'JetBrains Mono',monospace;letter-spacing:1px}}
.{p} .gtx{{fill:#4a4f59;font:700 6px 'JetBrains Mono',monospace;letter-spacing:2px}}
.{p} .c1{{stroke:var(--a1)}}.{p} .c2{{stroke:var(--a2)}}
.{p} .glass{{fill:#9fb4cc;opacity:.05;stroke:#9fb4cc;stroke-opacity:.4;stroke-width:1.5}}.{p} .glint{{stroke:#fff;stroke-opacity:.16;stroke-width:6;stroke-linecap:round}}
''' + steps(p, [(1, 4, 11, 'translateX(-70px)'), (2, 12, 17, 'translateY(-40px)'), (3, 18, 26, 'translateY(-60px)'), (4, 27, 33, 'translateY(-50px)'),
                (5, 34, 39, 'translateY(-50px)'), (6, 40, 47, 'translateX(120px)'), (7, 48, 54, 'translateY(40px)'), (8, 55, 61, 'translateX(60px)'),
                (9, 67, 73, 'translate(60px,-20px)'), (10, 80, 84, 'translateY(8px)')])
    return svg.replace('</defs>', '</defs><style>' + css + '</style>', 1)

# ---------------------------------------------------------------- 3. Белая компактная (ITX)
def v3():
    p = 'bv3'
    d = (GLOW + RGBG).replace('{p}', p) + f'''
<filter id="{p}S" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="3" stdDeviation="3" flood-color="#5a6270" flood-opacity=".35"/></filter>
<linearGradient id="{p}W" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#d9dde3"/></linearGradient>
<linearGradient id="{p}W2" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#e9ecf0"/><stop offset=".5" stop-color="#ffffff"/><stop offset="1" stop-color="#dfe3e8"/></linearGradient>
<radialGradient id="{p}C" cx=".5" cy=".4" r=".8"><stop offset="0" stop-color="#f4f6f9"/><stop offset="1" stop-color="#cfd4db"/></radialGradient>
<linearGradient id="{p}GL" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".35" stop-color="#fff" stop-opacity=".05"/><stop offset=".6" stop-color="#fff" stop-opacity=".3"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>'''
    svg = f'''<svg class="{p}" viewBox="0 0 400 470" preserveAspectRatio="xMidYMin meet" role="img" aria-label="Анимация: сборка белого компактного компьютера">
<defs>{d}</defs>
<ellipse cx="200" cy="420" rx="160" ry="12" fill="#000" opacity=".35"/>
<!-- белый компактный корпус Mini-ITX -->
<rect x="58" y="70" width="284" height="340" rx="22" fill="url(#{p}W)" stroke="#c4cad2" stroke-width="1.5"/>
<rect x="72" y="84" width="256" height="312" rx="12" fill="url(#{p}C)"/>
<path d="{" ".join(f"M{96+i*14} 76h6" for i in range(15))}" stroke="#c4cad2" stroke-width="3" stroke-linecap="round"/>
<rect x="88" y="410" width="40" height="8" rx="3" fill="#bfc5cd"/><rect x="272" y="410" width="40" height="8" rx="3" fill="#bfc5cd"/>
<!-- плата ITX -->
<g class="st s1" filter="url(#{p}S)"><rect x="92" y="100" width="150" height="150" rx="6" fill="#f1f3f6" stroke="#c9ced6"/>
  <rect x="92" y="100" width="20" height="80" fill="#e3e7ec"/><rect class="rgb" x="94" y="104" width="3" height="72" rx="1.5" fill="url(#{p}RV)" filter="url(#{p}G)"/>
  <path d="M120 236h110" stroke="#b9c0c9" stroke-width="5" stroke-linecap="round"/></g>
<!-- процессор -->
<g class="st s2"><rect x="134" y="132" width="40" height="40" rx="3" fill="#dfe3e8" stroke="#aab1bb"/><rect x="140" y="138" width="28" height="28" rx="3" fill="url(#{p}W2)" stroke="#c9ced6"/></g>
<!-- белый кулер -->
<g class="st s3" filter="url(#{p}S)">{fan(154, 152, 30, 'ring')}</g>
<!-- память -->
<g class="st s4" filter="url(#{p}S)"><rect x="200" y="110" width="11" height="100" rx="2" fill="url(#{p}W2)" stroke="#c9ced6"/><rect x="216" y="110" width="11" height="100" rx="2" fill="url(#{p}W2)" stroke="#c9ced6"/>
  <rect class="rgb" x="200" y="104" width="11" height="9" rx="2" fill="url(#{p}RV)" filter="url(#{p}G)"/><rect class="rgb" x="216" y="104" width="11" height="9" rx="2" fill="url(#{p}RV)" filter="url(#{p}G)"/></g>
<!-- белая видеокарта -->
<g class="st s5" filter="url(#{p}S)"><path d="M86 262h214l6 8v50l-6 6H86l-4-6v-50z" fill="url(#{p}W)" stroke="#c4cad2"/>
  {fan(140, 294, 21, 'ringd', False)}{fan(200, 294, 21, 'ringd', False)}{fan(260, 294, 21, 'ringd', False)}
  <rect class="rgb" x="86" y="262" width="220" height="3" rx="1.5" fill="url(#{p}R)" filter="url(#{p}G)"/></g>
<!-- блок питания SFX -->
<g class="st s6" filter="url(#{p}S)"><rect x="92" y="340" width="140" height="48" rx="5" fill="url(#{p}W)" stroke="#c4cad2"/>
  <path d="M104 352h60M104 360h60M104 368h60M104 376h60" stroke="#c4cad2" stroke-width="2" stroke-linecap="round"/><text x="210" y="368" text-anchor="middle" class="psutx">SFX</text></g>
<!-- вентиляторы сзади/сбоку -->
<g class="st s7">{fan(290, 150, 26, 'ring')}{fan(290, 220, 0.01, 'ringd', False) if False else ''}</g>
<!-- кабели -->
<path class="cab c1" stroke-width="5" d="M242 150 C262 170 262 230 250 262"/>
<path class="cab c2" stroke-width="5" d="M232 362 C262 362 270 340 270 326"/>
<!-- стекло -->
<g class="st s8"><rect x="66" y="78" width="268" height="324" rx="16" class="glass"/><rect x="66" y="78" width="268" height="324" rx="16" fill="url(#{p}GL)"/><path class="glint" d="M120 78 L80 170M156 78 L96 220"/></g>
{badge(p, 200, 224, 9)}
</svg>'''
    css = common(p) + f'''
.{p} .ff{{fill:#f4f6f9;stroke:#c4cad2}}.{p} .fh{{fill:#e6e9ee}}.{p} .bl{{fill:#ffffff;stroke:#b8bfc8;stroke-width:.6}}.{p} .hub{{fill:#f7f8fa;stroke:#b8bfc8}}
.{p} .ring{{fill:none;stroke:var(--a2);stroke-width:3;filter:url(#{p}G);animation:{p}rgb 11s infinite}}.{p} .ringd{{fill:none;stroke:#c4cad2;stroke-width:2}}
.{p} .psutx{{fill:#9aa2ad;font:700 12px 'JetBrains Mono',monospace;letter-spacing:2px}}
.{p} .c1{{stroke:#ffffff}}.{p} .c2{{stroke:var(--a2)}}.{p} .cab{{filter:drop-shadow(0 1px 1px rgba(0,0,0,.3))}}
.{p} .glass{{fill:#e8f0f8;opacity:.12;stroke:#ffffff;stroke-opacity:.9;stroke-width:2}}.{p} .glint{{stroke:#fff;stroke-opacity:.5;stroke-width:6;stroke-linecap:round}}
''' + steps(p, [(1, 4, 11, 'translateX(-70px)'), (2, 12, 17, 'translateY(-40px)'), (3, 18, 25, 'translateY(-70px)'), (4, 26, 31, 'translateY(-50px)'),
                (5, 32, 40, 'translateX(120px)'), (6, 41, 48, 'translateY(50px)'), (7, 49, 56, 'translateX(60px)'),
                (8, 67, 73, 'translate(60px,-20px)'), (9, 80, 84, 'translateY(8px)')])
    return svg.replace('</defs>', '</defs><style>' + css + '</style>', 1)

# ---------------------------------------------------------------- 4. Чертёж (сборка из разнесённых деталей)
def v4():
    p = 'bv4'
    def lbl(x, y, t, anchor='start'):
        return f'<text class="lb" x="{x}" y="{y}" text-anchor="{anchor}">{t}</text>'
    grid = ''.join(f'<path d="M{x} 20V450" class="g{"2" if x % 50 == 0 else ""}"/>' for x in range(10, 400, 10)) + ''.join(f'<path d="M0 {y}H400" class="g{"2" if y % 50 == 0 else ""}"/>' for y in range(20, 460, 10))
    svg = f'''<svg class="{p}" viewBox="0 0 400 470" preserveAspectRatio="xMidYMin meet" role="img" aria-label="Анимация: сборка компьютера по чертежу">
<defs><clipPath id="{p}K"><rect x="0" y="16" width="400" height="440" rx="14"/></clipPath></defs>
<g clip-path="url(#{p}K)"><rect x="0" y="16" width="400" height="440" class="paper"/>{grid}</g>
<text class="ttl" x="20" y="40">BESTCOMP · СХЕМА СБОРКИ</text><text class="ttl2" x="380" y="40" text-anchor="end">ЛИСТ 1/1</text>
<!-- корпус -->
<g class="ln"><rect x="70" y="70" width="260" height="350" rx="10"/><rect x="82" y="82" width="190" height="326" rx="4" class="thin"/>
  <rect x="278" y="82" width="40" height="326" rx="3" class="thin"/></g>
<path class="dim" d="M70 432h260M70 427v10M330 427v10"/>{lbl(200, 446, '450 мм', 'middle')}
<!-- 1 плата -->
<g class="st s1"><g class="ln"><rect x="94" y="96" width="160" height="200" rx="3"/><path d="M94 96h18v80h-18" class="thin"/><path d="M110 230h132M110 268h132" class="thin"/></g>{lbl(100, 92, '① ПЛАТА')}</g>
<!-- 2 процессор -->
<g class="st s2"><g class="ln"><rect x="152" y="130" width="40" height="40" rx="3"/><rect x="160" y="138" width="24" height="24" class="thin"/></g>{lbl(148, 126, '② CPU', 'end')}</g>
<!-- 3 кулер -->
<g class="st s3"><g class="ln acc"><rect x="142" y="120" width="60" height="60" rx="8"/><circle cx="172" cy="150" r="24"/><circle cx="172" cy="150" r="6"/>
  <g class="spin" style="transform-origin:172px 150px">{''.join(f'<path d="M172 150 L{172+22*math.cos(math.radians(a)):.1f} {150+22*math.sin(math.radians(a)):.1f}" class="thin"/>' for a in range(0, 360, 45))}</g></g>{lbl(100, 196, '③ КУЛЕР')}</g>
<!-- 4 память -->
<g class="st s4"><g class="ln"><rect x="214" y="110" width="10" height="96" rx="2"/><rect x="230" y="110" width="10" height="96" rx="2"/></g>{lbl(212, 104, '④ RAM')}</g>
<!-- 5 видеокарта -->
<g class="st s5"><g class="ln acc"><path d="M100 236h170l6 6v40l-6 6H100l-4-6v-40z"/>{''.join(f'<circle cx="{c}" cy="262" r="16" class="thin"/><circle cx="{c}" cy="262" r="4"/>' for c in (136, 186, 236))}</g>{lbl(100, 302, '⑤ ВИДЕОКАРТА')}</g>
<!-- 6 SSD -->
<g class="st s6"><g class="ln"><rect x="118" y="212" width="56" height="10" rx="2"/></g>{lbl(178, 220, '⑥ SSD')}</g>
<!-- 7 блок питания -->
<g class="st s7"><g class="ln"><rect x="88" y="330" width="178" height="68" rx="4"/><circle cx="130" cy="364" r="22" class="thin"/><path d="M180 350h70M180 360h70M180 370h70" class="thin"/></g>{lbl(92, 326, '⑦ БЛОК ПИТАНИЯ')}</g>
<!-- 8 вентиляторы -->
<g class="st s8"><g class="ln acc">{''.join(f'<circle cx="298" cy="{y}" r="16"/><circle cx="298" cy="{y}" r="4"/>' for y in (130, 200, 270))}</g>{lbl(298, 304, '⑧ ВЕНТИЛЯТОРЫ', 'middle')}</g>
<!-- провода -->
<path class="cab wire" d="M254 140 C268 160 268 220 262 236"/><path class="cab wire" d="M200 330 C200 300 230 292 262 290"/>
<!-- штамп -->
<g class="st s9"><rect class="stamp" x="236" y="382" width="140" height="44" rx="4" transform="rotate(-6 306 404)"/>
  <text class="stx" x="306" y="400" text-anchor="middle" transform="rotate(-6 306 404)">СОБРАНО</text><text class="stx2" x="306" y="416" text-anchor="middle" transform="rotate(-6 306 404)">ПРОВЕРЕНО · BESTCOMP</text></g>
</svg>'''
    css = common(p) + f'''
.{p} .paper{{fill:var(--panel,#10151d)}}.{p} .g{{stroke:var(--a2);stroke-opacity:.07;stroke-width:.6}}.{p} .g2{{stroke:var(--a2);stroke-opacity:.16;stroke-width:.8}}
.{p} .ln{{fill:none;stroke:var(--text,#e8eef5);stroke-opacity:.85;stroke-width:1.6;stroke-linejoin:round}}.{p} .ln .thin,.{p} .thin{{stroke-width:.9;stroke-opacity:.6;fill:none}}
.{p} .acc{{stroke:var(--a2);stroke-opacity:1}}
.{p} .lb{{fill:var(--a2);font:700 9px 'JetBrains Mono',monospace;letter-spacing:.5px}}
.{p} .ttl{{fill:var(--text,#e8eef5);font:700 11px 'JetBrains Mono',monospace;letter-spacing:2px;opacity:.85}}.{p} .ttl2{{fill:var(--dim,#8893a0);font:700 9px 'JetBrains Mono',monospace;letter-spacing:1px}}
.{p} .dim{{stroke:var(--dim,#8893a0);stroke-width:1;fill:none}}
.{p} .wire{{stroke:var(--a1);stroke-width:2.5;stroke-dasharray:300}}
.{p} .stamp{{fill:none;stroke:var(--ok);stroke-width:2.5}}.{p} .stx{{fill:var(--ok);font:700 15px 'JetBrains Mono',monospace;letter-spacing:4px}}.{p} .stx2{{fill:var(--ok);font:700 7px 'JetBrains Mono',monospace;letter-spacing:1px}}
''' + steps(p, [(1, 3, 10, 'translate(-90px,-30px)'), (2, 11, 17, 'translate(-60px,-90px)'), (3, 18, 25, 'translate(70px,-90px)'), (4, 26, 32, 'translate(90px,-60px)'),
                (5, 33, 41, 'translate(-100px,60px)'), (6, 42, 47, 'translate(-80px,40px)'), (7, 48, 55, 'translate(0,70px)'), (8, 56, 62, 'translate(70px,0)'),
                (9, 78, 83, 'scale(1.4)')])
    css += f'\n.{p} .s9{{transform-origin:306px 404px;transform-box:view-box}}'
    return svg.replace('</defs>', '</defs><style>' + css + '</style>', 1)

for n, f in ((2, v2), (3, v3), (4, v4)):
    s = f(); open(OUT + f'anim-{n}.svg', 'w').write(s); print(n, len(s))
