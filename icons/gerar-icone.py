import math, random
random.seed(7)
def scruffy(cx, cy, rx, ry, n, amp, tuft_arcs, rot=0, jitter=0.35):
    """contorno elíptico com tufos de pelo (pontas) nos arcos indicados (graus, 0 = direita, sentido horário)"""
    pts=[]
    for i in range(n*2):
        a = 2*math.pi*i/(n*2)
        deg = (math.degrees(a)) % 360
        inside = any((s<=deg<=e) if s<=e else (deg>=s or deg<=e) for s,e in tuft_arcs)
        r = 1.0
        if i % 2 == 1 and inside:
            r = 1.0 + amp*(1+random.uniform(-jitter,jitter))
        x = cx + rx*r*math.cos(a); y = cy + ry*r*math.sin(a)
        if rot:
            t=math.radians(rot); x,y = cx+(x-cx)*math.cos(t)-(y-cy)*math.sin(t), cy+(x-cx)*math.sin(t)+(y-cy)*math.cos(t)
        pts.append((x,y))
    d = "M%.1f %.1f " % pts[0] + " ".join("L%.1f %.1f" % p for p in pts[1:]) + " Z"
    return d

head = scruffy(256, 222, 118, 112, 34, 0.055, [(330, 360), (0, 40), (140, 210), (230, 310)])
cheekL = scruffy(180, 262, 50, 54, 13, 0.13, [(90, 270)], jitter=0.25)
cheekR = scruffy(332, 262, 50, 54, 13, 0.13, [(270, 360), (0, 90)], jitter=0.25)
beard = scruffy(256, 330, 90, 68, 24, 0.15, [(10, 170)], jitter=0.35)
neck = "M132 512 C132 428 172 356 256 356 C340 356 380 428 380 512 Z"

whiskers = []
for (x1,y1,x2,y2) in [(186,318,140,332),(190,330,146,352),(194,342,156,372),(326,318,372,332),(322,330,366,352),(318,342,356,372),(240,392,232,420),(272,392,280,420),(256,394,256,424)]:
    whiskers.append(f'<path d="M{x1} {y1} Q{(x1+x2)/2:.0f} {(y1+y2)/2-6:.0f} {x2} {y2}"/>')

svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <radialGradient id="bg" cx="50%" cy="40%" r="72%">
      <stop offset="0" stop-color="#FFE28E"/><stop offset=".6" stop-color="#F7C450"/><stop offset="1" stop-color="#E9A532"/>
    </radialGradient>
    <linearGradient id="fur" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#2E2826"/><stop offset=".55" stop-color="#1C1817"/><stop offset="1" stop-color="#110F0E"/>
    </linearGradient>
    <linearGradient id="ear" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#262120"/><stop offset="1" stop-color="#0D0B0B"/>
    </linearGradient>
    <linearGradient id="snout" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#2A2523"/><stop offset=".55" stop-color="#4A4441"/><stop offset="1" stop-color="#7B746F"/>
    </linearGradient>
    <linearGradient id="beard" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#8C8580"/><stop offset="1" stop-color="#C9C3BD"/>
    </linearGradient>
    <radialGradient id="iris" cx="38%" cy="32%" r="75%">
      <stop offset="0" stop-color="#9A6233"/><stop offset=".55" stop-color="#5C3417"/><stop offset="1" stop-color="#2B1608"/>
    </radialGradient>
    <radialGradient id="nose" cx="38%" cy="28%" r="85%">
      <stop offset="0" stop-color="#4A4646"/><stop offset=".45" stop-color="#151414"/><stop offset="1" stop-color="#000"/>
    </radialGradient>
    <linearGradient id="tongue" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#F7A0AE"/><stop offset="1" stop-color="#E26B7D"/>
    </linearGradient>
    <linearGradient id="band" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#EE4A3D"/><stop offset="1" stop-color="#C52C22"/>
    </linearGradient>
    <radialGradient id="pom" cx="35%" cy="30%" r="75%">
      <stop offset="0" stop-color="#E4FAFA"/><stop offset=".55" stop-color="#A3E0E2"/><stop offset="1" stop-color="#6CBEC3"/>
    </radialGradient>
    <radialGradient id="halo" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="#FFF4C8" stop-opacity=".95"/><stop offset="1" stop-color="#FFF4C8" stop-opacity="0"/>
    </radialGradient>
    <filter id="sh" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="0" dy="8" stdDeviation="11" flood-color="#8A5200" flood-opacity=".35"/>
    </filter>
  </defs>

  <rect width="512" height="512" fill="url(#bg)"/>
  <circle cx="256" cy="236" r="232" fill="url(#halo)"/>

  <g filter="url(#sh)">
    <!-- peito, coleira -->
    <path d="{neck}" fill="url(#fur)"/>
    <path d="M178 404 C220 420 292 420 334 404 L338 420 C294 438 218 438 174 420 Z" fill="#9AA0A6"/>
    <path d="M178 404 C220 420 292 420 334 404" stroke="#C9CED3" stroke-width="3" fill="none"/>

    <!-- orelha caída (esquerda), dobrada para a frente -->
    <path d="M182 120 C150 104 108 116 92 150 C80 176 86 214 104 236 C118 252 136 246 146 226 C156 204 166 172 196 150 Z" fill="url(#ear)" stroke="#3E3836" stroke-width="5" stroke-linejoin="round"/>
    <path d="M106 226 C120 236 134 226 142 206" stroke="#3E3836" stroke-width="4" fill="none" stroke-linecap="round"/>

    <!-- orelha em pé (direita), ponta dobrada -->
    <path d="M304 128 C320 98 346 64 372 50 C390 42 404 54 402 74 C398 112 386 150 360 186 Z" fill="url(#ear)" stroke="#3E3836" stroke-width="5" stroke-linejoin="round"/>
    <path d="M322 128 C338 104 360 78 380 66 C386 96 378 132 356 162 Z" fill="#3A302D" opacity=".6"/>
    <path d="M372 50 C390 42 404 54 402 74 C394 84 382 90 370 92 C374 76 374 62 372 50 Z" fill="#2F2A28"/>

    <!-- cabeça arrepiada e bochechas -->
    <path d="{head}" fill="url(#fur)" stroke="#3E3836" stroke-width="4" stroke-linejoin="round"/>
    <path d="{cheekL}" fill="url(#fur)" stroke="#3E3836" stroke-width="4" stroke-linejoin="round"/>
    <path d="{cheekR}" fill="url(#fur)" stroke="#3E3836" stroke-width="4" stroke-linejoin="round"/>
    <path d="M212 120 Q218 100 230 110 Q238 92 250 106 Q260 90 270 106 Q282 94 288 112 Q298 104 302 120 Z" fill="#262120" stroke="#3E3836" stroke-width="3" stroke-linejoin="round"/>

    <!-- focinho comprido -->
    <path d="M256 224 C292 224 318 252 324 292 C330 334 298 366 256 366 C214 366 182 334 188 292 C194 252 220 224 256 224 Z" fill="url(#snout)"/>
    <!-- barba grisalha arrepiada -->
    <path d="{beard}" fill="url(#beard)"/>
    <path d="M256 226 C272 226 282 250 282 276 C276 268 266 264 256 264 C246 264 236 268 230 276 C230 250 240 226 256 226 Z" fill="#3A3432" opacity=".7"/>
    <g stroke="#E8E4E0" stroke-width="3" stroke-linecap="round" fill="none" opacity=".95">
      {"".join(whiskers)}
    </g>

    <!-- sobrancelhas levantadas -->
    <path d="M174 178 C186 160 212 156 228 168" stroke="#5A524E" stroke-width="7" fill="none" stroke-linecap="round"/>
    <path d="M284 168 C300 156 326 160 338 178" stroke="#5A524E" stroke-width="7" fill="none" stroke-linecap="round"/>

    <!-- olhos grandes e brilhantes -->
    <g>
      <ellipse cx="204" cy="212" rx="33" ry="31" fill="#0B0909"/>
      <ellipse cx="204" cy="212" rx="29" ry="27" fill="url(#iris)"/>
      <circle cx="206" cy="214" r="16" fill="#070606"/>
      <ellipse cx="214" cy="200" rx="10" ry="9" fill="#FFFFFF"/>
      <circle cx="195" cy="224" r="4.5" fill="#FFFFFF" opacity=".75"/>
      <ellipse cx="308" cy="212" rx="33" ry="31" fill="#0B0909"/>
      <ellipse cx="308" cy="212" rx="29" ry="27" fill="url(#iris)"/>
      <circle cx="306" cy="214" r="16" fill="#070606"/>
      <ellipse cx="316" cy="200" rx="10" ry="9" fill="#FFFFFF"/>
      <circle cx="297" cy="224" r="4.5" fill="#FFFFFF" opacity=".75"/>
    </g>

    <!-- boca aberta, língua e dentinhos de baixo -->
    <path d="M200 312 C222 326 290 326 312 312 C308 350 288 376 256 376 C224 376 204 350 200 312 Z" fill="#241212"/>
    <path d="M222 336 C228 320 284 320 290 336 C290 362 276 372 256 372 C236 372 222 362 222 336 Z" fill="url(#tongue)"/>
    <path d="M256 334 L256 360" stroke="#C94A5E" stroke-width="3.5" stroke-linecap="round"/>
    <ellipse cx="243" cy="341" rx="9" ry="4.5" fill="#FFFFFF" opacity=".35"/>
    <path d="M214 344 l5 -15 l7 14 Z" fill="#FFF6E5"/>
    <path d="M298 344 l-5 -15 l-7 14 Z" fill="#FFF6E5"/>
    <path d="M200 312 C222 326 290 326 312 312" stroke="#4A4442" stroke-width="5" fill="none" stroke-linecap="round"/>

    <!-- nariz grande, largo e brilhante -->
    <path d="M212 268 C210 244 302 244 300 268 C298 294 276 312 256 312 C236 312 214 294 212 268 Z" fill="url(#nose)"/>
    <path d="M228 280 C232 270 246 272 246 284 C240 290 230 290 228 280 Z" fill="#000"/>
    <path d="M284 280 C280 270 266 272 266 284 C272 290 282 290 284 280 Z" fill="#000"/>
    <ellipse cx="240" cy="258" rx="16" ry="7" fill="#FFFFFF" opacity=".33"/>
    <path d="M256 312 L256 322" stroke="#1A1616" stroke-width="4" stroke-linecap="round"/>

    <!-- bandana vermelha com pompons azul-claros -->
    <g transform="translate(0 -10)">
    <path d="M158 426 C206 410 306 410 354 426 L340 456 C298 490 214 490 172 456 Z" fill="url(#band)"/>
    <path d="M166 432 C210 418 302 418 346 432" stroke="#FF8174" stroke-width="3" fill="none" opacity=".7"/>
    <g fill="#FFFFFF"><circle cx="198" cy="440" r="6"/><circle cx="256" cy="458" r="6.5"/><circle cx="314" cy="440" r="6"/></g>
    <g fill="#FFD54A"><circle cx="228" cy="452" r="5"/><circle cx="284" cy="452" r="5"/></g>
    <path d="M172 456 C214 490 298 490 340 456" stroke="#A3E0E2" stroke-width="6" fill="none"/>
    <g stroke="#A3E0E2" stroke-width="3">
      <path d="M180 466 v8"/><path d="M216 480 v8"/><path d="M256 486 v8"/><path d="M296 480 v8"/><path d="M332 466 v8"/>
    </g>
    <g fill="url(#pom)">
      <circle cx="180" cy="484" r="13"/><circle cx="216" cy="497" r="13"/><circle cx="256" cy="502" r="13"/><circle cx="296" cy="497" r="13"/><circle cx="332" cy="484" r="13"/>
    </g>
    </g>
  </g>
</svg>'''
open('don.svg','w').write(svg)
print('ok')
