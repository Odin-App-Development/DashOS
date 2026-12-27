// DashOS – flüssige Bühne für die Nachrichten: Bilder schweben in verschmelzenden Tropfen, der Hintergrund fließt in ihren Farben.
// Jede Form wird frisch ausgewürfelt, es gibt keine festen Vorlagen.
window.DashLiquid = (cv, blub) => { // blub: glänzende blaue Tropfen ohne Bild, für den Update-Film
  const gl = cv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'low-power' }), calm = matchMedia('(prefers-reduced-motion: reduce)').matches, N = 8, rnd = (a, b) => a + Math.random() * (b - a);
  const VS = '#version 300 es\nin vec2 p;out vec2 u;void main(){u=p*.5+.5;gl_Position=vec4(p,0,1);}';
  let FS = `#version 300 es
precision highp float; in vec2 u; out vec4 o;
uniform vec2 size; uniform float t, ruhe; uniform vec3 c0, c1, c2;
uniform vec4 A[${N}], B[${N}]; uniform vec4 pa, pb, za, zb; uniform vec2 da, db; uniform sampler2D ia, ib; // p: Art, Verschmelzung, Seitenverhältnis, Brechung  z: Mitte, Höhe, Drehung  d: Abdunkeln
float feld(vec4 b[${N}], vec2 p, float k){ float s=0.; for(int i=0;i<${N};i++){ if(b[i].z<.002) continue; vec2 q=p-b[i].xy; q.x/=b[i].w; s+=exp(-k*(length(q)-b[i].z)); } return s>0.?-log(s)/k:9.; }
float strich(float d){ return smoothstep(fwidth(d)*1.6,0.,abs(d)); }
vec3 himmel(vec2 p){ // unser Himmel: Marineblau zu Hellblau, Türkis oben rechts, feine Kreise, Linien und der Stern
  float a=size.x/size.y, y=p.y+.5, T=t*.05*ruhe; vec3 c=mix(vec3(.110,.176,.314),vec3(.161,.263,.463),smoothstep(0.,.42,y+.05*sin(p.x*1.6+T*3.))); c=mix(c,vec3(.435,.604,.773),smoothstep(.45,1.12,y+.04*sin(p.x*2.1-T*2.))); c=mix(c,c1,.2);
  vec2 q=(p-vec2(a*.39,-.46))/vec2(a*.42,.5); c+=(vec3(.306,.839,.784)-c)*.3*exp(-dot(q,q)*2.4);
  vec2 m=vec2(sin(T)*.02,-.03+cos(T*.8)*.012); float g=max(a*.5,1.), l=length(p-m), w=sin(T*1.7)*.5; vec2 e=m+vec2(cos(w),sin(w))*g*.56, v=abs(p-e);
  c+=.15*max(max(strich(l-g*.33),strich(l-g*.56)),max(strich(p.y-m.y),strich(p.x-e.x)))*(1.-c); float k=sqrt(v.x)+sqrt(v.y); c=mix(c,vec3(1.),.85*smoothstep(.215,.2,k)); return c; }
void schicht(inout vec4 bg, vec2 p, float d, vec4 par, vec4 z, vec2 dk, sampler2D im){
  if(par.x<.5) return; float w=fwidth(d)*1.2+.0008, m=smoothstep(w,-w,d);
  bg.rgb*=1.-.26*smoothstep(.13,0.,d)*(1.-m)*bg.a; if(m<=0.) return;
  vec2 n=vec2(dFdx(d),dFdy(d)); n/=max(length(n),1e-5); n.y=-n.y; float e=clamp(1.+d/.085,0.,1.), r=e*e*e;
  vec4 c; if(par.x>2.5) c=vec4(0.); else if(par.x>1.5) c=vec4(mix(vec3(.298,.51,1.),vec3(.184,.42,1.),smoothstep(-.45,.4,p.y)),1.);
  else { vec2 q=(p-z.xy)-n*r*.16*par.w; float s=sin(z.w),k=cos(z.w); q=mat2(k,s,-s,k)*q; vec2 v=q/(z.z*vec2(par.z,1.))+.5; v=1.-abs(1.-mod(v,2.)); vec3 x=texture(im,v).rgb; x+=.05*r*vec3(texture(im,v+n*.012).r-x.r,0.,x.b)*3.; float sd=smoothstep(-.55,.45,p.x*dk.x+p.y*dk.y*1.6); x*=mix(1.,.2,sd*min(1.,length(dk))); c=vec4(x,1.); }
  float l=dot(n,normalize(vec2(-.6,-.8))); vec3 glanz=vec3(1.)*(r*r*.3*max(l,0.)+r*.05)*(par.x>1.5&&par.x<2.5?.4:1.); 
  bg=mix(bg,vec4(c.rgb+glanz*min(1.,c.a+.55*r),max(c.a,.3*r*r)),m);
}
void main(){ vec2 p=(u-.5)*vec2(size.x/size.y,-1.); vec4 c=vec4(himmel(p),1.); float wob=.006*sin(p.x*9.+t*1.3)*sin(p.y*8.-t)*ruhe;
  schicht(c,p,feld(A,p,pa.y)+wob,pa,za,da,ia); schicht(c,p,feld(B,p,pb.y)+wob,pb,zb,db,ib);
  float g=fract(sin(dot(gl_FragCoord.xy,vec2(12.9,78.2)))*43758.5); c.rgb+=(g-.5)*.012; c.rgb=clamp(c.rgb,0.,1.); o=vec4(c.rgb*c.a,c.a); }`;
  if (blub) FS = FS.replace('mix(vec3(.298,.51,1.),vec3(.184,.42,1.),smoothstep(-.45,.4,p.y))', 'mix(vec3(.28,.56,1.),vec3(.07,.2,.62),smoothstep(-.5,.55,p.y+.2*sin(p.x*2.+t*.4)))').replace('(r*r*.3*max(l,0.)+r*.05)*(par.x>1.5&&par.x<2.5?.4:1.)', '(r*r*.8*max(l,0.)+r*.17)').replace('.3*r*r)),m)', '.6*r*r)),m)');
  if (!gl) return null;
  const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; }, pr = gl.createProgram();
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); gl.useProgram(pr); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); const lp = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(lp); gl.vertexAttribPointer(lp, 2, gl.FLOAT, false, 0, 0);
  const U = (n) => gl.getUniformLocation(pr, n), L = {}; for (const n of ['size', 't', 'ruhe', 'c0', 'c1', 'c2', 'A', 'B', 'pa', 'pb', 'za', 'zb', 'da', 'db', 'ia', 'ib']) L[n] = U(n);
  const neu = () => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, new Uint8Array(3)); return t; };
  let w = 1, h = 1, Q = 1, raf = 0, last = 0, T = Math.random() * 90, slow = 0, an = true, halt = false, laut = 0, lautZ = 0, ruhe = 1, ruheZ = 1; const col = [[.05, .09, .2], [.12, .24, .52], [.5, .85, 1]], colZ = col.map((c) => [...c]);
  const leer = () => ({ b: Array.from({ length: N }, () => ({ x: 0, y: 0, r: 0, s: 1, zx: 0, zy: 0, zr: 0, zs: 1, vx: 0, vy: 0, vr: 0, f: rnd(.25, .7), g: rnd(0, 6), a: rnd(.006, .022), v: rnd(.8, 1.25) })), art: 0, k: 12, kz: 12, ar: 1.78, br: 1, z: [0, 0, 1.2, 0], zz: [0, 0, 1.2, 0], d: [0, 0], dz: [0, 0], tex: neu() });
  let S = [leer(), leer()]; // S[1] liegt oben
  const size = () => { w = cv.clientWidth || 1; h = cv.clientHeight || 1; cv.width = Math.round(w * Q); cv.height = Math.round(h * Q); gl.viewport(0, 0, cv.width, cv.height); ask(); }; new ResizeObserver(size).observe(cv);
  const ask = () => { if (!raf && an && !halt) { last = performance.now(); raf = requestAnimationFrame(loop); } };
  const buf = new Float32Array(N * 4);
  function loop(n) {
    raf = 0; if (!an || halt || document.hidden) return; const ms = n - last, dt = Math.min(.05, ms / 1000 || .016); last = n; T += dt; if (ms > 26 && ms < 400) { if (++slow > 20 && Q > .4) { Q *= .75; slow = 0; size(); } } else if (slow) slow -= .5;
    const e = 1 - Math.exp(-dt * 1.7); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) col[i][j] += (colZ[i][j] - col[i][j]) * e; ruhe += (ruheZ - ruhe) * e; laut += (lautZ - laut) * .3;
    for (const s of S) { s.k += (s.kz - s.k) * e; for (let i = 0; i < 4; i++) s.z[i] += (s.zz[i] - s.z[i]) * e; for (let i = 0; i < 2; i++) s.d[i] += (s.dz[i] - s.d[i]) * e; for (const b of s.b) { const K = 17 * b.v * (ruheZ < .6 ? .45 : 1), D = 5.4 * Math.sqrt(b.v) * (ruheZ < .6 ? 1 : 1); for (const [p, z, v] of [['x', 'zx', 'vx'], ['y', 'zy', 'vy'], ['r', 'zr', 'vr']]) { b[v] += ((b[z] - b[p]) * K - b[v] * D) * dt; b[p] += b[v] * dt; } b.s += (b.zs - b.s) * e; } }
    gl.uniform2f(L.size, w, h); gl.uniform1f(L.t, T); gl.uniform1f(L.ruhe, ruhe); gl.uniform3fv(L.c0, col[0]); gl.uniform3fv(L.c1, col[1]); gl.uniform3fv(L.c2, col[2]);
    S.forEach((s, i) => { const q = 'ab'[i]; s.b.forEach((b, j) => { buf[j * 4] = b.x + Math.sin(T * b.f + b.g) * b.a * 1.6 * ruhe; buf[j * 4 + 1] = b.y + Math.cos(T * b.f * .83 + b.g * 1.7) * b.a * 1.6 * ruhe; buf[j * 4 + 2] = Math.max(0, b.r) * (1 + laut * .05 * (j % 2 ? 1.6 : 1)); buf[j * 4 + 3] = b.s; }); gl.uniform4fv(L[q.toUpperCase()], buf); gl.uniform4f(L['p' + q], s.art, s.k, s.ar, s.br); gl.uniform4f(L['z' + q], ...s.z); gl.uniform2f(L['d' + q], ...s.d); gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, s.tex); gl.uniform1i(L['i' + q], i); });
    gl.drawArrays(gl.TRIANGLES, 0, 3); raf = requestAnimationFrame(loop);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) ask(); });
  // Eine neue Form auswürfeln. seite: wo das Bild sitzt (x, y von -1 bis 1), voll: fast die ganze Fläche
  function form(s, { x, y, voll, dunkel, ruhig, klein, gr = 1 }) {
    const a = w / h, cx = x * a * .5, cy = y * .5, n = voll ? 3 : Math.floor(ruhig ? rnd(2, 4) : rnd(3, N + .99)), weit = rnd(.72, 1.15), dreh = rnd(0, 7), lang = rnd(-.9, .9), gross = voll ? a * .75 : gr * (klein ? rnd(.13, .19) : rnd(.27, .37)) * Math.min(1, a / 1.5), streck = rnd(.85, 1.35);
    let e = 0; s.b.forEach((b, i) => { if (i >= n) { b.zr = 0; return; } if (!i) { b.zx = cx; b.zy = cy; b.zr = gross; b.zs = voll ? 1 : streck; } else { const w_ = dreh + i * 2.4 + rnd(-.5, .5), r = voll ? rnd(.3, .6) : gross * rnd(.2, .62), l = gross * weit + r * rnd(.1, .75); b.zx = cx + Math.cos(w_) * l * (1 + lang * .35); b.zy = cy + Math.sin(w_) * l * (1 - lang * .35); b.zr = r; b.zs = rnd(.85, 1.25); } e = Math.max(e, Math.abs(b.zy - cy) + b.zr, (Math.abs(b.zx - cx) + b.zr * b.zs) / s.ar); });
    s.kz = rnd(9, 26); s.br = ruhig ? .2 : rnd(.3, .8); s.zz = voll ? [0, 0, Math.max(1, a / s.ar) * rnd(1.06, 1.28), rnd(-.03, .03)] : [cx + rnd(-.03, .03), cy + rnd(-.03, .03), e * 2 * rnd(1.04, 1.2), ruhig ? 0 : rnd(-.09, .09)]; s.dz = dunkel || [0, 0];
  }
  return {
    // Neues Bild wächst als Tropfen über das alte. Ohne Bild bleibt unser Himmel frei. art: 1 Bild, 2 Farbe, 3 Loch zur Karte
    zeig(bild, o = {}) { if (!bild && !o.loch && !blub) { this.weg(); ask(); return; } const s = S[0]; S = [S[1], s]; const alt = S[0]; s.art = o.loch ? 3 : bild ? 1 : 2; if (bild) { s.ar = bild.naturalWidth / bild.naturalHeight; gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, s.tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, bild); } const q = alt.b.filter((b) => b.r > .02), sx = rnd(-.9, .9), sy = rnd(-.6, .6); s.b.forEach((b) => { const v = q.length ? q[Math.floor(Math.random() * q.length)] : { x: sx, y: sy }; b.x = v.x + rnd(-.1, .1); b.y = v.y + rnd(-.1, .1); b.r = 0; b.vx = rnd(-1, 1) * .8; b.vy = rnd(-1, 1) * .6; b.vr = 0; }); form(s, o); s.z = [...s.zz]; s.d = [...s.dz]; const fort = () => alt.b.forEach((b) => { b.zr = 0; b.zx += rnd(-.5, .5); b.zy += rnd(-.4, .4); }); if (!o.voll) fort(); else setTimeout(() => { if (S[0] === alt) { alt.b.forEach((b) => { b.r = b.zr = b.vr = 0; }); alt.art = 0; } }, 1900); ask(); if (calm) S.forEach((k) => k.b.forEach((b) => { b.x = b.zx; b.y = b.zy; b.r = b.zr; })); },
    form(o) { form(S[1], o); }, weg() { S.forEach((s) => s.b.forEach((b) => { b.zr = 0; })); }, farben(c, r = 1) { c.forEach((x, i) => { colZ[i] = x; }); ruheZ = calm ? 0 : r; },
    puls(v) { lautZ = calm ? 0 : Math.min(1, v) * ruheZ; }, an(v) { an = v; cv.style.visibility = v ? '' : 'hidden'; ask(); }, pause(v) { halt = v; ask(); }
  };
};
