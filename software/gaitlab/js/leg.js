// רגל במבט צד. רק השוק זזה, לפי החיישן; הירך לא נמדדת ולכן מוצגת דהויה וקבועה.
export function legFigure(host){
  host.innerHTML=`<svg viewBox="0 0 240 372" role="img" aria-label="דגם רגל במבט צד">
<defs>
<linearGradient id="flesh" x1="0" x2="1"><stop offset="0" stop-color="#b9503f"/><stop offset=".55" stop-color="#dd8268"/><stop offset="1" stop-color="#c25b48"/></linearGradient>
<linearGradient id="bone" x1="0" x2="1"><stop offset="0" stop-color="#d9c79f"/><stop offset=".5" stop-color="#fbf3dc"/><stop offset="1" stop-color="#cdb98d"/></linearGradient>
</defs>
<g id="legFlip">
<path d="M120 172V352" stroke="#8fb0b5" stroke-dasharray="3 6" stroke-width="1.5"/>
<path id="legArc" fill="none" stroke="#ffd166" stroke-width="3" stroke-linecap="round"/>
<g opacity=".5">
<path d="M82 0C78 60 88 118 100 158C104 176 112 184 122 184C136 184 142 172 142 156C150 108 160 54 158 0Z" fill="url(#flesh)"/>
<path d="M114 0C113 50 114 104 110 142C106 150 107 164 116 166C124 168 134 164 134 152C134 144 128 138 127 128C125 84 128 40 128 0Z" fill="url(#bone)"/>
</g>
<g id="legShank">
<path d="M104 166C90 188 82 214 90 246C95 270 104 292 106 316C104 330 98 338 100 344C104 350 172 350 186 346C192 342 186 334 174 330C156 325 140 318 134 306C134 280 140 250 142 224C144 200 144 184 138 168C130 158 112 156 104 166Z" fill="url(#flesh)"/>
<path d="M98 190C90 210 90 232 99 250C107 234 110 210 106 188Z" fill="#9f3f33" opacity=".55"/>
<path d="M106 170C104 176 108 182 114 186C117 222 116 268 117 304C116 310 120 314 126 312C131 311 130 304 129 298C129 262 131 222 133 186C138 180 138 172 134 169C126 172 114 172 106 170Z" fill="url(#bone)"/>
<path d="M107 188C105 226 108 268 110 306" fill="none" stroke="#e9dbb6" stroke-width="4" stroke-linecap="round"/>
<path d="M114 316C106 322 103 334 106 341C118 344 124 336 134 338C150 341 166 344 181 343C184 340 180 337 172 335C156 332 142 326 131 316Z" fill="url(#bone)"/>
<rect x="84" y="226" width="60" height="13" rx="3" fill="#10262b"/>
<rect x="134" y="215" width="15" height="35" rx="4" fill="#ffd166" stroke="#10262b" stroke-width="2"/>
</g>
<ellipse cx="143" cy="158" rx="7" ry="13" fill="url(#bone)" transform="rotate(-10 143 158)"/>
<circle cx="120" cy="172" r="4.5" fill="#10262b" stroke="#fff" stroke-width="2"/>
</g></svg>`;
  const shank=host.querySelector('#legShank'),arc=host.querySelector('#legArc'),flip=host.querySelector('#legFlip');
  return {
    direction(left){flip.setAttribute('transform',left?'translate(240 0) scale(-1 1)':'')},
    show(angle){
      const known=Number.isFinite(angle),a=known?angle:0,r=a*Math.PI/180;
      shank.setAttribute('transform',`rotate(${a.toFixed(1)} 120 172)`);
      host.classList.toggle('unknown',!known);
      arc.setAttribute('d',Math.abs(a)<1?'':`M120 342A170 170 0 0 ${a>0?1:0} ${(120-170*Math.sin(r)).toFixed(1)} ${(172+170*Math.cos(r)).toFixed(1)}`);
    }
  };
}
