import random
random.seed(3)
# tufos de pelo: pequenos triângulos ao longo de uma lista de pontos (x, y, ângulo para fora)
import math
def tufts(points, size=10, fill="url(#fur)"):
    out=[]
    for (x,y,ang) in points:
        a=math.radians(ang); s=size*random.uniform(.8,1.25)
        tx,ty=x+math.cos(a)*s, y+math.sin(a)*s
        px,py=-math.sin(a)*s*.55, math.cos(a)*s*.55
        out.append(f'<path d="M{x-px:.1f} {y-py:.1f} L{tx:.1f} {ty:.1f} L{x+px:.1f} {y+py:.1f} Z" fill="{fill}"/>')
    return "\n    ".join(out)
def wisp(x,y,dx,dy,w):
    # tufo macio: gota curva que sai do contorno
    nx,ny=-dy,dx; L=(dx*dx+dy*dy)**.5; nx,ny=nx/L*w,ny/L*w
    return f'<path d="M{x-nx:.1f} {y-ny:.1f} Q{x+dx*.55+nx*.4:.1f} {y+dy*.55+ny*.4:.1f} {x+dx:.1f} {y+dy:.1f} Q{x+dx*.45-nx*.2:.1f} {y+dy*.45-ny*.2:.1f} {x+nx:.1f} {y+ny:.1f} Z" fill="url(#fur)"/>'
cheek_tufts = "".join(wisp(*t) for t in [(168,262,-16,10,6),(170,282,-14,14,7),(176,300,-10,16,6),(344,262,16,10,6),(342,282,14,14,7),(336,300,10,16,6),(156,226,-10,4,5),(356,226,10,4,5)])
beard_tufts = ""
fur_lines = ""
brindle = "".join(f'<path d="M{x} {y} q{dx} {dy} {dx*2} {dy*2}"/>' for x,y,dx,dy in [(176,456,6,14),(196,446,4,16),(318,446,-4,16),(338,456,-6,14),(186,486,5,12),(328,486,-5,12),(214,470,2,14),(300,470,-2,14)])
whisk = "".join(f'<path d="M{x1} {y1} Q{(x1+x2)/2:.0f} {(y1+y2)/2-5:.0f} {x2} {y2}"/>' for (x1,y1,x2,y2) in [(196,318,152,326),(198,332,156,348),(316,318,360,326),(314,332,356,348)])

svg=f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <radialGradient id="bg" cx="50%" cy="40%" r="72%"><stop offset="0" stop-color="#FFE28E"/><stop offset=".6" stop-color="#F7C450"/><stop offset="1" stop-color="#E9A532"/></radialGradient>
    <radialGradient id="halo" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#FFF4C8" stop-opacity=".9"/><stop offset="1" stop-color="#FFF4C8" stop-opacity="0"/></radialGradient>
    <linearGradient id="fur" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2C2725"/><stop offset=".6" stop-color="#1B1817"/><stop offset="1" stop-color="#121010"/></linearGradient>
    <linearGradient id="body" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2A2522"/><stop offset="1" stop-color="#1A1614"/></linearGradient>
    <linearGradient id="ear" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2A2523"/><stop offset="1" stop-color="#0E0C0C"/></linearGradient>
    <linearGradient id="beard" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2E2A28"/><stop offset=".45" stop-color="#57504C"/><stop offset="1" stop-color="#928A84"/></linearGradient>
    <radialGradient id="iris" cx="40%" cy="35%" r="70%"><stop offset="0" stop-color="#7A4A26"/><stop offset=".6" stop-color="#3E2210"/><stop offset="1" stop-color="#1C0E05"/></radialGradient>
    <radialGradient id="nose" cx="40%" cy="30%" r="85%"><stop offset="0" stop-color="#4C4848"/><stop offset=".45" stop-color="#171616"/><stop offset="1" stop-color="#000"/></radialGradient>
    <linearGradient id="tongue" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E88A9C"/><stop offset="1" stop-color="#D2677C"/></linearGradient>
    <linearGradient id="bow" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E5493D"/><stop offset="1" stop-color="#B02A20"/></linearGradient>
    <radialGradient id="warm" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#6B5240" stop-opacity=".45"/><stop offset="1" stop-color="#6B5240" stop-opacity="0"/></radialGradient>
    <filter id="soft" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="2.2"/></filter>
    <filter id="sh" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="8" stdDeviation="11" flood-color="#8A5200" flood-opacity=".33"/></filter>
  </defs>
  <rect width="512" height="512" fill="url(#bg)"/>
  <circle cx="256" cy="240" r="230" fill="url(#halo)"/>

  <g filter="url(#sh)">
    <!-- corpo tigrado -->
    <path d="M118 512 C118 418 168 326 256 326 C344 326 394 418 394 512 Z" fill="url(#body)"/>
    <g stroke="#4A3B30" stroke-width="5" stroke-linecap="round" fill="none" opacity=".22">{brindle}</g>

    <!-- orelha esquerda: dobrada, caindo para fora -->
    <path d="M206 108 C186 92 154 88 132 98 C122 104 118 114 118 126 C118 156 126 186 140 204 C146 212 156 208 158 198 C164 170 172 144 196 126 Z" fill="url(#ear)" stroke="#3F3936" stroke-width="4" stroke-linejoin="round"/>
    <path d="M132 98 C150 94 178 98 198 114" stroke="#4A4340" stroke-width="5" fill="none" stroke-linecap="round"/>
    <!-- orelha direita: mais erguida, com a ponta dobrada para a frente -->
    <path d="M306 104 C326 84 358 74 382 80 C392 84 398 94 398 106 C400 134 392 162 380 178 C374 186 364 184 362 174 C356 152 346 132 322 120 Z" fill="url(#ear)" stroke="#3F3936" stroke-width="4" stroke-linejoin="round"/>
    <path d="M382 80 C362 78 334 86 312 104" stroke="#4A4340" stroke-width="5" fill="none" stroke-linecap="round"/>

    <!-- cabeça comprida, em cunha -->
    <path d="M256 100 C328 100 366 138 366 196 C366 230 356 252 348 268 C344 298 340 332 326 354 C308 380 204 380 186 354 C172 332 168 298 164 268 C156 252 146 230 146 196 C146 138 184 100 256 100 Z" fill="url(#fur)" stroke="#3F3936" stroke-width="4" stroke-linejoin="round"/>
    <g stroke="#3A3431" stroke-width="3" stroke-linecap="round" opacity=".6">{fur_lines}</g>

    <!-- reflexos amarronzados (tigrado) na testa e bochechas -->
    <ellipse cx="256" cy="140" rx="70" ry="30" fill="url(#warm)"/>
    <ellipse cx="190" cy="250" rx="34" ry="40" fill="url(#warm)"/>
    <ellipse cx="322" cy="250" rx="34" ry="40" fill="url(#warm)"/>
    <!-- ponte do focinho, um pouco mais clara -->
    <path d="M256 196 C272 196 280 220 284 252 C276 262 236 262 228 252 C232 220 240 196 256 196 Z" fill="#2E2927" opacity=".9"/>

    <!-- sobrancelhas: tufos sobre os olhos -->
    <path d="M186 178 C196 166 216 164 230 172" stroke="#433C39" stroke-width="7" fill="none" stroke-linecap="round"/>
    <path d="M282 172 C296 164 316 166 326 178" stroke="#433C39" stroke-width="7" fill="none" stroke-linecap="round"/>

    <!-- olhos: castanho-escuros, redondos, brilhantes, mais juntos -->
    <circle cx="214" cy="204" r="25" fill="#090707"/>
    <circle cx="214" cy="204" r="22" fill="url(#iris)"/>
    <circle cx="215" cy="206" r="13" fill="#050404"/>
    <ellipse cx="222" cy="194" rx="8" ry="7" fill="#FFFFFF"/>
    <circle cx="206" cy="214" r="3.5" fill="#FFFFFF" opacity=".6"/>
    <circle cx="298" cy="204" r="25" fill="#090707"/>
    <circle cx="298" cy="204" r="22" fill="url(#iris)"/>
    <circle cx="297" cy="206" r="13" fill="#050404"/>
    <ellipse cx="306" cy="194" rx="8" ry="7" fill="#FFFFFF"/>
    <circle cx="290" cy="214" r="3.5" fill="#FFFFFF" opacity=".6"/>

    <!-- barba: grisalho suave -->
    <path d="M184 300 C190 330 214 352 256 354 C298 352 322 330 328 300 C336 326 334 352 324 368 Q318 382 310 378 Q304 392 294 384 Q286 398 276 388 Q266 400 256 390 Q246 400 236 388 Q226 398 218 384 Q208 392 202 378 Q194 382 188 368 C178 352 176 326 184 300 Z" fill="url(#beard)" opacity=".85" filter="url(#soft)"/>
    {beard_tufts}
    <g stroke="#B9B2AC" stroke-width="2.5" stroke-linecap="round" fill="none" opacity=".55">{whisk}</g>

    <!-- boca aberta e língua comprida -->
    <path d="M210 330 C230 352 282 352 302 330 C296 354 278 364 256 364 C234 364 216 354 210 330 Z" fill="#241414"/>
    <path d="M232 344 C236 336 276 336 280 344 L281 392 C281 412 268 420 256 420 C243 420 231 412 231 392 Z" fill="url(#tongue)"/>
    <path d="M256 346 L256 406" stroke="#BF5468" stroke-width="3" stroke-linecap="round"/>
    <ellipse cx="244" cy="372" rx="6" ry="14" fill="#FFFFFF" opacity=".22"/>
    <path d="M200 324 C204 330 206 332 210 330 C230 352 282 352 302 330 C306 332 308 330 312 324" stroke="#3A3432" stroke-width="4.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>

    <!-- nariz grande na ponta do focinho -->
    <path d="M216 296 C214 270 298 270 296 296 C294 318 276 330 256 330 C236 330 218 318 216 296 Z" fill="url(#nose)"/>
    <path d="M230 306 C234 296 246 298 246 308 C241 314 232 314 230 306 Z" fill="#000"/>
    <path d="M282 306 C278 296 266 298 266 308 C271 314 280 314 282 306 Z" fill="#000"/>
    <ellipse cx="242" cy="284" rx="15" ry="6" fill="#FFFFFF" opacity=".3"/>
    <path d="M256 330 L256 338" stroke="#151212" stroke-width="4" stroke-linecap="round"/>


    <!-- gravata borboleta -->
    <g transform="translate(256 452)">
      <path d="M-14 -4 L-70 -32 C-82 -38 -90 -30 -90 -14 L-90 18 C-90 34 -82 40 -70 34 L-14 8 Z" fill="url(#bow)"/>
      <path d="M14 -4 L70 -32 C82 -38 90 -30 90 -14 L90 18 C90 34 82 40 70 34 L14 8 Z" fill="url(#bow)"/>
      <path d="M-60 -16 L-28 -2 M-60 18 L-28 4 M60 -16 L28 -2 M60 18 L28 4" stroke="#8E1F17" stroke-width="3" stroke-linecap="round" opacity=".55"/>
      <g fill="#FFFFFF" opacity=".9"><circle cx="-66" cy="-10" r="4.5"/><circle cx="-52" cy="12" r="4.5"/><circle cx="-76" cy="16" r="4"/><circle cx="66" cy="-10" r="4.5"/><circle cx="52" cy="12" r="4.5"/><circle cx="76" cy="16" r="4"/></g>
      <rect x="-17" y="-16" width="34" height="32" rx="10" fill="#C4342A"/>
      <rect x="-17" y="-16" width="34" height="32" rx="10" fill="none" stroke="#8E1F17" stroke-width="2" opacity=".6"/>
    </g>
  </g>
</svg>'''
open('don.svg','w').write(svg)
print('ok')
