// DashOS – Regenradar in 3D: Rohdaten des Deutschen Wetterdienstes (über Bright Sky), selbst gezeichnet mit WebGL.
// Karte und Radar liegen im selben Gitter (polarstereografisch, 1 km pro Kästchen), dadurch muss nichts verzerrt werden.
window.DashRadar = (gc, tc, opt = {}) => {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, GW = 1100, GH = 1200, K = window.WETTER_KARTE;
  const A = 6378137, B = 6356752.3142451802, E = Math.sqrt(1 - (B / A) ** 2), tq = (p) => { const s = E * Math.sin(p); return Math.tan(Math.PI / 4 - p / 2) / ((1 - s) / (1 + s)) ** (E / 2); }, P60 = Math.PI / 3, M60 = Math.cos(P60) / Math.sqrt(1 - (E * Math.sin(P60)) ** 2), T60 = tq(P60);
  const proj = (lat, lon) => { const r = A * M60 * tq(lat * Math.PI / 180) / T60, l = (lon - 10) * Math.PI / 180; return [(r * Math.sin(l) + 543196.83521776402) / 1000, (r * Math.cos(l) - 3622588.8619310018) / 1000]; };
  const gl = gc.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'low-power' }), g = tc.getContext('2d');
  let w = 0, h = 0, D = 1, cam = { k: .7, x: 560, y: 610, tilt: .1 }, tgt = null, fly = null, me = null, rise = 0, riseTo = 1;
  let F = [], flow = [0, 0], jetzt = 0, pos = 0, playing = false, speed = 4.5, raf = 0, last = 0, busy = false, got = 0, chips = [], dead = false, Q = 1, slow = 0;

  /* ---------- Grafikkarte ---------- */
  const VS = '#version 300 es\nin vec2 p;out vec2 u;void main(){u=p*.5+.5;gl_Position=vec4(p,0,1);}';
  const FS = `#version 300 es
precision highp float; precision highp sampler2D;
in vec2 u; out vec4 o;
uniform sampler2D ra, rb, base; uniform vec2 size, c, fl; uniform vec4 box; uniform float k, tilt, D, H, f, on;
float rain(vec2 q){ // gleitet zwischen zwei Radarbildern mit der Zugrichtung mit
  vec2 a=(q+.5-fl*f)/vec2(1100.,1200.), b=(q+.5+fl*(1.-f))/vec2(1100.,1200.);
  float v=mix(texture(ra,a).r,texture(rb,b).r,f); vec2 e=min(q,vec2(1100.,1200.)-q);
  return v*smoothstep(0.,40.,min(e.x,e.y));
}
vec3 col(float v){
  vec3 a=vec3(.13,.33,1.), b=vec3(.25,.78,1.), m=vec3(.93,.98,1.), y=vec3(1.,.75,.3), r=vec3(1.,.27,.45);
  return v<.42?mix(a,b,smoothstep(.12,.42,v)):v<.6?mix(b,m,smoothstep(.42,.6,v)):v<.76?mix(m,y,smoothstep(.6,.76,v)):mix(y,r,smoothstep(.76,.92,v));
}
void main(){
  vec2 s=(u-.5)*size*vec2(1.,-1.); float ct=cos(tilt), st=sin(tilt);
  vec3 dir=vec3(s,-D); vec3 E=vec3(0.,D*st,D*ct), d=vec3(dir.x,dir.y*ct+dir.z*st,-dir.y*st+dir.z*ct);
  vec3 sky=vec3(.035,.055,.125); if(d.z>-.02*D){o=vec4(sky,1.);return;}
  float t0=(H-E.z)/d.z, t1=-E.z/d.z; vec3 P=E+d*t1; vec2 q=c+P.xy/k;
  vec2 bu=(q-box.xy)/box.zw; vec3 gr=texture(base,bu).rgb;
  float sh=rain(q+vec2(-9.,-13.)); gr*=1.-.5*smoothstep(.1,.45,sh)*on; // Schatten der Wolken
  gr+=col(.3)*.16*smoothstep(.06,.4,rain(q))*on;
  vec3 acc=vec3(0.); float al=0.; float j=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);
  const int N=26; 
  for(int i=0;i<N;i++){
    float x=(float(i)+j)/float(N); vec3 R=E+d*mix(t0,t1,x); vec2 m=c+R.xy/k; float v=rain(m); if(v<.09) continue;
    float top=H*(.12+.88*smoothstep(.09,.95,v))*on; if(R.z>top) continue;
    float z=R.z/max(top,.001), edge=smoothstep(.09,.17,v);
    float v2=rain(m+vec2(-5.,-7.)); float li=clamp(.86+(v-v2)*3.2,.55,1.45); // Licht von links oben
    vec3 cc=col(v)*li*(.62+.5*z*z); float a=edge*(.09+.16*smoothstep(.1,.7,v))*(.55+.7*z);
    acc+=(1.-al)*a*cc; al+=(1.-al)*a; if(al>.97) break;
  }
  vec3 R=acc+gr*(1.-al); float far=smoothstep(.35,1.1,-P.y/size.y*st); R=mix(R,sky,far*.85);
  float vg=length((u-.5)*vec2(1.05,.95)); R*=1.-.38*smoothstep(.42,.78,vg);
  o=vec4(R,1.);
}`;
  let prog = null, U = {}; const tex = [0, 1].map(() => ({ i: -1, t: null })); let baseT = null;
  function setup() {
    if (!gl) return false; const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
    prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog); gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); const p = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(p); gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
    for (const n of ['ra', 'rb', 'base', 'size', 'c', 'fl', 'box', 'k', 'tilt', 'D', 'H', 'f', 'on']) U[n] = gl.getUniformLocation(prog, n);
    const mk = () => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b); return t; };
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); baseT = mk(); tex.forEach((t) => { t.t = mk(); t.i = -1; gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(1)); }); baseKey = ''; return true;
  }
  let baseKey = '';
  gc.addEventListener('webglcontextlost', (e) => { e.preventDefault(); dead = true; }); gc.addEventListener('webglcontextrestored', () => { dead = false; setup(); ask(); });
  // Weichzeichnen, damit aus den Kästchen runde Wolken werden
  const tmp = new Uint8Array(GW * GH), smooth = new Uint8Array(GW * GH);
  function soft(s) { let a = s; for (let r = 0; r < 2; r++) { for (let y = 0; y < GH; y++) { const o = y * GW; for (let x = 1; x < GW - 1; x++) { const i = o + x; tmp[i] = (a[i - 1] + 2 * a[i] + a[i + 1] + 2) >> 2; } } for (let i = GW; i < GW * (GH - 1); i++) smooth[i] = (tmp[i - GW] + 2 * tmp[i] + tmp[i + GW] + 2) >> 2; a = smooth; } return smooth; }
  function bind(i, not, unit) { let t = tex.find((q) => q.i === i); if (!t) { t = tex.find((q) => q.i !== not) || tex[0]; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t.t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, GW, GH, 0, gl.RED, gl.UNSIGNED_BYTE, soft(F[i].d)); t.i = i; } gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t.t); }

  /* ---------- Karte ---------- */
  const path = (l) => { const p = new Path2D(); for (const s of l) { const n = s.match(/-?\d+/g); let a = 0, b = 0; for (let i = 0; i < n.length; i += 2) { a += +n[i]; b += +n[i + 1]; i ? p.lineTo(a / 5, b / 5) : p.moveTo(a / 5, b / 5); } } return p; };
  let land, de, st, box = [0, 0, 1, 1]; const base = document.createElement('canvas'), b = base.getContext('2d');
  const dist = () => h * 1.9 + 260;
  // Bildschirm -> Karte (Boden) und zurück
  const inv = (sx, sy) => { const c = Math.cos(cam.tilt), s = Math.sin(cam.tilt), d = dist(), X = sx - w / 2, Y = sy - h / 2, dy = Y * c - d * s, dz = Math.min(-.12 * d, -Y * s - d * c), t = d * c / -dz; return [cam.x + X * t / cam.k, cam.y + (d * s + dy * t) / cam.k]; };
  const fwd = (x, y) => { const X = (x - cam.x) * cam.k, Y = (y - cam.y) * cam.k, d = dist(), z = Y * Math.sin(cam.tilt), f = d / Math.max(20, d - z); return [w / 2 + X * f, h / 2 + Y * Math.cos(cam.tilt) * f, f]; };
  function drawBase() {
    const key = [w, h, cam.k, cam.x, cam.y, cam.tilt].join(); if (key === baseKey) return; baseKey = key; if (!land) { land = path(K.land); de = path(K.de); st = path(K.st); }
    const c = [inv(0, 0), inv(w, 0), inv(0, h), inv(w, h)], x0 = Math.min(...c.map((p) => p[0])), x1 = Math.max(...c.map((p) => p[0])), y0 = Math.min(...c.map((p) => p[1])), y1 = Math.max(...c.map((p) => p[1])); box = [x0, y0, x1 - x0, y1 - y0];
    const W = Math.min(2400, Math.round((x1 - x0) * cam.k * D)), H = Math.min(2000, Math.round((y1 - y0) * cam.k * D)); if (base.width !== W || base.height !== H) { base.width = W; base.height = H; }
    const sx = W / box[2], sy = H / box[3], px = 1 / cam.k; b.setTransform(1, 0, 0, 1, 0, 0); b.fillStyle = '#0a1228'; b.fillRect(0, 0, W, H); b.setTransform(sx, 0, 0, sy, -x0 * sx, -y0 * sy); b.lineJoin = 'round';
    b.fillStyle = '#121d3b'; b.fill(land); b.strokeStyle = 'rgba(120,160,240,.2)'; b.lineWidth = px; b.stroke(land);
    // Deutschland liegt als leuchtende Platte obenauf
    const lift = 9 * px * Math.sin(cam.tilt); if (lift > .2) { b.save(); b.translate(0, lift); b.shadowColor = 'rgba(0,4,16,.9)'; b.shadowBlur = 26 * D; b.fillStyle = '#16295c'; b.fill(de); b.shadowBlur = 0; b.strokeStyle = '#2f6bff'; b.lineWidth = 1.3 * px; b.stroke(de); b.restore(); }
    const [, a0] = [0, 230], gr = b.createLinearGradient(250, a0, 850, 1050); gr.addColorStop(0, '#2b4683'); gr.addColorStop(1, '#1b2e62'); b.fillStyle = gr; b.fill(de);
    b.strokeStyle = 'rgba(160,200,255,.2)'; b.lineWidth = .9 * px; b.stroke(st); b.save(); b.shadowColor = '#5aa2ff'; b.shadowBlur = 14 * D; b.strokeStyle = '#a9d4ff'; b.lineWidth = 1.5 * px; b.stroke(de); b.restore();
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, baseT); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, base);
  }

  /* ---------- Zeichnen, nur wenn sich etwas ändert ---------- */
  const ask = () => { if (!raf) raf = requestAnimationFrame(draw); }, ease = (t) => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
  const FONT = '"Segoe UI Variable Display", "Segoe UI", system-ui';
  function draw(n) {
    raf = 0; const ms = n - last, dt = Math.min(.05, ms / 1000 || .016); last = n; let more = false; if (!w || dead || !prog) return;
    // Schwache Grafikkarte: Wolken etwas gröber rechnen, damit es flüssig bleibt
    if (ms > 26 && ms < 400) { if (++slow > 14 && Q > .45) { Q *= .75; slow = 0; size(); } } else if (slow) slow -= .5;
    if (fly) { const t = Math.min(1, (fly.t += dt / fly.s)), q = ease(t); for (const v of ['x', 'y', 'tilt']) cam[v] = fly.a[v] + (fly.b[v] - fly.a[v]) * q; cam.k = Math.exp(Math.log(fly.a.k) + (Math.log(fly.b.k) - Math.log(fly.a.k)) * q); if (t >= 1) fly = null; else more = true; }
    else if (tgt) { const q = calm ? 1 : 1 - Math.exp(-dt * 7); let o = 0; for (const v of ['k', 'x', 'y', 'tilt']) { const d = tgt[v] - cam[v]; cam[v] += d * q; o = Math.max(o, Math.abs(d) * (v === 'k' ? 100 : v === 'tilt' ? 200 : 1)); } if (o < .3) { cam = { ...tgt }; tgt = null; } else more = true; }
    if (F.length && rise !== riseTo) { rise = calm ? riseTo : rise + (riseTo - rise) * (1 - Math.exp(-dt * 3)); if (Math.abs(rise - riseTo) < .004) rise = riseTo; else more = true; }
    if (playing && F.length) { pos += dt * speed; if (pos >= F.length - 1 + speed * .8) pos = opt.loop === false ? F.length - 1 : 0; more = true; }
    drawBase(); const p = Math.max(0, Math.min(F.length - 1, pos)), i = Math.min(Math.floor(p), Math.max(0, F.length - 2)), f = F.length ? p - i : 0;
    if (F.length) { const nx = Math.min(i + 1, F.length - 1); bind(i, nx, 0); bind(nx, i, 1); } else { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex[0].t); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tex[1].t); }
    gl.uniform1i(U.ra, 0); gl.uniform1i(U.rb, 1); gl.uniform1i(U.base, 2); gl.uniform2f(U.size, w, h); gl.uniform2f(U.c, cam.x, cam.y); gl.uniform2f(U.fl, flow[0], flow[1]); gl.uniform4f(U.box, ...box); gl.uniform1f(U.k, cam.k); gl.uniform1f(U.tilt, cam.tilt); gl.uniform1f(U.D, dist()); gl.uniform1f(U.H, Math.max(10, Math.min(74, cam.k * 34))); gl.uniform1f(U.f, f); gl.uniform1f(U.on, F.length ? rise : 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
    labels(n); if (F.length && opt.onTime) opt.onTime(p, F, jetzt); if (more && !document.hidden) ask();
  }
  function labels() {
    g.setTransform(D, 0, 0, D, 0, 0); g.clearRect(0, 0, w, h); g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.lineJoin = 'round'; const box_ = [];
    const free = (a, y, l, o) => !box_.some((q) => Math.abs(q[0] - a) < q[2] + l && Math.abs(q[1] - y) < o);
    if (chips.length) { for (const c of chips) { const [x, y] = fwd(c.x, c.y); chip(x, y, c); } }
    const [mx, my] = me ? fwd(me.x, me.y) : [0, 0];
    if (me && !chips.length) { const gy = my - 34; g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(mx, my); g.lineTo(mx, gy); g.stroke(); g.fillStyle = 'rgba(47,107,255,.35)'; g.beginPath(); g.ellipse(mx, my, 17, 17 * Math.cos(cam.tilt), 0, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.ellipse(mx, my, 5, 5 * Math.cos(cam.tilt), 0, 0, 7); g.fill(); g.font = `650 14px ${FONT}`; const l = g.measureText(me.name).width / 2 + 13; g.fillStyle = '#fff'; g.beginPath(); g.roundRect(mx - l, gy - 27, l * 2, 28, 14); g.fill(); g.fillStyle = '#14203a'; g.fillText(me.name, mx, gy - 8); box_.push([mx, gy - 8, l]); box_.push([mx, my, 14]); }
    if (opt.towns === false || chips.length) return; g.font = `550 13px ${FONT}`; let z = 0;
    for (const [t, a, b_] of K.orte) { if (z > (opt.maxTowns || 18)) break; if (me && t === me.name) continue; const [x, y, s] = fwd(a, b_); if (y < 34 || y > h - 10 || s < .55) continue; const l = g.measureText(t).width / 2 + 8; if (x < l || x > w - l || (x - l < 170 && y < 105)) continue; if (!free(x, y - 8, l, 24)) continue; box_.push([x, y - 8, l]); z++; g.globalAlpha = Math.min(1, (s - .5) * 3); g.lineWidth = 4; g.strokeStyle = 'rgba(8,14,34,.75)'; g.strokeText(t, x, y - 8); g.fillStyle = '#e9f2ff'; g.fillText(t, x, y - 8); g.beginPath(); g.arc(x, y, 2.2, 0, 7); g.fill(); g.globalAlpha = 1; }
  }
  // Kleine schwebende Schilder (Wetterbericht): großer Wert, darunter der Ort
  function chip(x, y, c) { const q = c.a == null ? 1 : c.a, s = .6 + .4 * q, yy = y - 40; g.save(); g.globalAlpha = Math.min(1, q); g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, y); g.lineTo(x, yy + 14); g.stroke(); g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); g.translate(x, yy); g.scale(s, s); g.font = `700 25px ${FONT}`; const l = Math.max(33, g.measureText(c.big).width / 2 + 16); g.fillStyle = '#fff'; g.shadowColor = 'rgba(4,10,30,.6)'; g.shadowBlur = 18; g.beginPath(); g.roundRect(-l, -30, l * 2, 44, 22); g.fill(); g.shadowBlur = 0; g.fillStyle = '#14203a'; g.fillText(c.big, 0, 1); g.font = `600 14px ${FONT}`; g.lineWidth = 4; g.strokeStyle = 'rgba(8,14,34,.8)'; g.strokeText(c.small, 0, -38); g.fillStyle = '#fff'; g.fillText(c.small, 0, -38); g.restore(); }

  /* ---------- Daten ---------- */
  const lev = (v) => v < 1 ? 0 : Math.min(255, Math.round(25 * Math.log2(1 + v)));
  const LEV = new Uint8Array(20001); for (let i = 0; i <= 20000; i++) LEV[i] = lev(i);
  async function unpack(s) { // Base64, gepackt, 2 Bytes pro Kästchen
    const q = Uint8Array.from(atob(s), (c) => c.charCodeAt(0)), a = await new Response(new Blob([q]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer(), v = new Uint16Array(a), o = new Uint8Array(GW * GH); if (v.length !== o.length) throw new Error('Radar: falsche Größe ' + v.length); let sum = 0; for (let i = 0; i < o.length; i++) sum += o[i] = v[i] > 20000 ? 0 : LEV[v[i]]; return { d: o, sum };
  }
  // Wohin ziehen die Wolken? Grob verglichen über 30 Minuten, damit die Bewegung fließt statt zu springen
  function drift() {
    const s = Math.max(0, jetzt - 6), e = Math.min(F.length - 1, s + 6); if (e - s < 3) { flow = [0, 0]; return; } const C = 10, W = GW / C | 0, H = GH / C | 0, small = (d) => { const o = new Float32Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let v = 0; for (let j = 1; j < C; j += 3) for (let i = 1; i < C; i += 3) v += d[(y * C + j) * GW + x * C + i]; o[y * W + x] = v; } return o; }, a = small(F[s].d), z = small(F[e].d); let best = Infinity, bx = 0, by = 0;
    for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) { let q = 0; for (let y = 7; y < H - 7; y += 2) for (let x = 7; x < W - 7; x += 2) q += Math.abs(a[y * W + x] - z[(y + dy) * W + x + dx]); q *= 1 + .004 * (dx * dx + dy * dy); if (q < best) { best = q; bx = dx; by = dy; } } flow = [bx * C / (e - s), by * C / (e - s)];
  }
  const outside = () => !!me && (me.x < 0 || me.y < 0 || me.x > GW || me.y > GH);
  const say = (t) => opt.onMsg && opt.onMsg(t || '');
  const span = () => { const t = Math.floor(Date.now() / 300000) * 300000, z = (m) => new Date(t + m * 60000).toISOString().slice(0, 16); return `tz=Etc/UTC&date=${z(-60)}&last_date=${z(120)}`; }; // eine Stunde zurück, zwei voraus
  async function fill() {
    if (busy || Date.now() - got < 280000) return; if (!prog) { say('Das Radar braucht eine Grafikkarte, die hier gerade nicht mitspielt.'); return; } busy = true; if (!F.length) say('Radar wird geladen');
    try {
      const q = await fetch('https://api.brightsky.dev/radar?' + span(), { signal: AbortSignal.timeout(45000) }); if (!q.ok) throw new Error('Radar: HTTP ' + q.status); const r = await q.json(), n = []; for (const f of r.radar) n.push({ t: Date.parse(f.timestamp) / 1000, ...(await unpack(f.precipitation_5)) }); if (!n.length) throw new Error('Radar leer');
      const erst = !F.length; F = n; tex.forEach((t) => { t.i = -1; }); const now = Date.now() / 1000; jetzt = 0; F.forEach((f, i) => { if (f.t <= now) jetzt = i; }); drift(); if (erst || !playing) pos = jetzt; got = Date.now(); say(outside() ? 'Das Radar reicht nur über Deutschland und direkt drumherum.' : ''); if (opt.onLoad) opt.onLoad(F, jetzt); ask();
    } catch (e) { console.error(e); if (!F.length) say('Das Radar antwortet gerade nicht. Ich versuche es gleich nochmal.'); got = Date.now() - 250000; } busy = false;
  }

  /* ---------- Bewegen ---------- */
  const lim = (t) => { t.k = Math.max(Math.max(w / 1500, h / 1500), Math.min(9, t.k)); t.x = Math.max(60, Math.min(1080, t.x)); t.y = Math.max(140, Math.min(1140, t.y)); return t; };
  const near = () => ({ k: Math.max(1, Math.min(w, h) / 360), x: me ? me.x : 560, y: me ? me.y : 640 }), all = () => ({ k: Math.min(w / 780, h / 800), x: 560, y: 650 });
  let tilt = opt.tilt == null ? .82 : opt.tilt;
  const to = (v) => { fly = null; tgt = lim({ ...(tgt || cam), tilt, ...v }); if (calm) { cam = { ...tgt }; tgt = null; } ask(); };
  const zoom = (f, cx = w / 2, cy = h / 2) => { const p = inv(cx, cy), o = tgt || cam, k = Math.max(Math.max(w / 1500, h / 1500), Math.min(9, o.k * f)), q = 1 - o.k / k; to({ k, x: o.x + (p[0] - cam.x) * q, y: o.y + (p[1] - cam.y) * q }); };
  if (opt.touch !== false) {
    let dr = null; tc.addEventListener('pointerdown', (e) => { if (e.button) return; dr = [e.offsetX, e.offsetY]; tgt = fly = null; tc.setPointerCapture(e.pointerId); tc.classList.add('drag'); });
    tc.addEventListener('pointermove', (e) => { if (!dr) return; const a = inv(...dr), z = inv(e.offsetX, e.offsetY); Object.assign(cam, lim({ ...cam, x: cam.x + a[0] - z[0], y: cam.y + a[1] - z[1] })); dr = [e.offsetX, e.offsetY]; ask(); });
    for (const n of ['pointerup', 'pointercancel']) tc.addEventListener(n, () => { dr = null; tc.classList.remove('drag'); });
    tc.addEventListener('wheel', (e) => { if (!(opt.wheel && opt.wheel()) && !e.ctrlKey) return; e.preventDefault(); zoom(Math.exp(-e.deltaY * .0022), e.offsetX, e.offsetY); }, { passive: false }); tc.addEventListener('dblclick', (e) => zoom(2, e.offsetX, e.offsetY));
  }
  const size = () => { gc.width = Math.round(w * D * Q); gc.height = Math.round(h * D * Q); if (gl) gl.viewport(0, 0, gc.width, gc.height); };
  const fit = () => { D = Math.min(opt.dpr || 1.5, devicePixelRatio || 1); const nw = tc.clientWidth, nh = tc.clientHeight, erst = !w && nw; if (!nw || !nh) return; w = nw; h = nh; tc.width = Math.round(w * D); tc.height = Math.round(h * D); size(); baseKey = ''; if (erst) { Object.assign(cam, all(), { tilt: .05 }); if (me && opt.start !== 'all') to(near()); else to(all()); } else lim(cam); if (raf) cancelAnimationFrame(raf); raf = 0; draw(performance.now()); };
  try { setup(); } catch (e) { console.error(e); prog = null; } const ro = new ResizeObserver(fit); ro.observe(tc); document.addEventListener('visibilitychange', () => { if (!document.hidden) ask(); });
  return {
    proj, fill, drift: () => flow, ask, zoom, frames: () => F, ready: () => F.length > 0,
    place(p) { const q = proj(p.lat, p.lon); me = { x: q[0], y: q[1], name: p.name }; if (F.length) say(outside() ? 'Das Radar reicht nur über Deutschland und direkt drumherum.' : ''); if (w) to(near()); fill(); },
    mine: () => to(near()), all: () => to(all()), flat(v) { tilt = v ? 0 : .82; to({}); },
    fly(v, s) { tgt = null; const z = v === 'all' ? all() : v === 'near' ? near() : v; fly = { a: { ...cam }, b: { ...cam, ...z }, t: 0, s: calm ? .01 : s || 2.5 }; ask(); },
    play(v, sp) { if (sp) speed = sp; if (v && pos >= F.length - 1) pos = 0; playing = v; ask(); }, playing: () => playing,
    seek(p) { pos = p; ask(); }, now: () => jetzt, pos: () => pos, rain(v) { riseTo = v; ask(); }, chips(l) { chips = l; ask(); }, wet: (x, y, i) => (F[i] ? F[i].d[Math.round(y) * GW + Math.round(x)] || 0 : 0)
  };
};
