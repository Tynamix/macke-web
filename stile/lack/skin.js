/* Stil "Lack": Metallic-Lack als Spielfläche, Würfel in Rennsilber.
 * Jede Macke schrammt einen bleibenden Kratzer in den Bildschirm. */
(function () {
  "use strict";
  const CH = 1024;
  let cv, cx, scratch = null, fresh = null;

  function freshPaint(E) {
    cv.width = Math.round((CH * E.W) / E.Hh) || 512;
    cv.height = CH;
    fresh = null; E.wipe = [0, 0];
    cx.globalCompositeOperation = "source-over";
    cx.fillStyle = "#000";
    cx.fillRect(0, 0, cv.width, cv.height);
    E.tex.dirty = true;
  }

  // Alte Kratzer: breite Grundierung (grün), blankes Blech (rot). Der neue liegt im Blaukanal, bis er fertig ist:
  // So wird er nur einmal gezeichnet und hochgeladen, und der Shader deckt ihn entlang von uWipe auf.
  const OLD = ["rgb(0,125,0)", "rgb(255,125,0)"], NEW = ["rgb(0,0,125)", "rgb(0,0,255)"];
  function drawScratch(E, s, colors) {
    if (colors === NEW) { cx.globalCompositeOperation = "multiply"; cx.fillStyle = "rgb(255,255,0)"; cx.fillRect(0, 0, cv.width, cv.height); }
    const n = 48;
    for (let i = 0; i < n; i++) {
      const k = (i + 1) / n;
      scrape(E, s.at(i / n), s.at(k), s.w * Math.sin(Math.PI * Math.min(1, k * 0.8 + 0.12)), s.lines.filter((l) => k < l.end), i, colors);
    }
    E.tex.dirty = true;
  }
  function scrape(E, a, b, w, lines, step, colors) {
    const k = CH / E.Hh;
    cx.globalCompositeOperation = "lighten";
    cx.lineCap = "round";
    for (const l of lines) {
      const nx = -(b[1] - a[1]), ny = b[0] - a[0], n = Math.hypot(nx, ny) || 1;
      const ox = (nx / n) * l.o * w, oy = (ny / n) * l.o * w;
      if (l.v[step] === undefined) l.v[step] = step ? Math.max(0.5, Math.min(1.4, l.v[step - 1] + (Math.random() - 0.5) * 0.25)) : 1;
      const p = l.w * l.v[step];
      for (const [col, width] of [[colors[0], p + 2.6], [colors[1], p]]) {
        cx.strokeStyle = col;
        cx.lineWidth = width * k;
        cx.beginPath();
        cx.moveTo((a[0] + ox) * k, (a[1] + oy) * k);
        cx.lineTo((b[0] + ox) * k, (b[1] + oy) * k);
        cx.stroke();
      }
    }
  }

  function sparks(E, x, y, n, dx, dy) {
    for (let i = 0; i < n; i++) {
      const a = Math.atan2(dy, dx) + (Math.random() - 0.5) * (dx || dy ? 1.5 : 6.3), s = 120 + Math.random() * 420;
      E.addPart({
        x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, g: 500, life: 0.18 + Math.random() * 0.32,
        draw(c, p, k) {
          c.globalCompositeOperation = "lighter";
          c.strokeStyle = `rgba(255,${200 - k * 120 | 0},${120 - k * 110 | 0},${1 - k})`;
          c.lineWidth = 2 * (1 - k) + 0.5;
          c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035); c.stroke();
        },
      });
    }
  }

  const clang = (S, v, f) => {
    // unharmonische Teiltöne klingen nach Blech
    [1, 2.76, 5.4, 8.93].forEach((m, i) => S.tone({ f: f * m, d: 0.22 / (i + 1) + 0.05, v: (v * 0.22) / (i + 1), type: "sine" }));
    S.noise({ f: 5200, d: 0.03, v: v * 0.5, q: 0.7 });
  };

  // Instrument: Breitband-Drehzahlmesser, 10 × 1000 Punkte
  const A = 54, rad = (d) => ((d - 90) * Math.PI) / 180;
  const pt = (d, r) => `${(180 + Math.cos(rad(d)) * r).toFixed(1)} ${(214 + Math.sin(rad(d)) * r).toFixed(1)}`;
  let ticks = "";
  for (let i = 0; i <= 50; i++) {
    const d = -A + (i / 50) * 2 * A, big = i % 5 === 0;
    ticks += `<path d="M${pt(d, 190)}L${pt(d, big ? 174 : 183)}" class="${big ? "big" : ""}${i >= 45 ? " red" : ""}"/>`;
    if (big) ticks += `<text x="${pt(d, 160).split(" ")[0]}" y="${+pt(d, 160).split(" ")[1] + 4}" class="${i >= 45 ? "red" : ""}">${i / 5}</text>`;
  }
  const gauge = `<svg viewBox="0 0 360 124"><path class="zone" d="M${pt(-A + 0.9 * 2 * A, 188)}A188 188 0 0 1 ${pt(A, 188)}"/>${ticks}
    <path class="needle ghost" d="M180 24V92"/><path class="needle" d="M180 24V92"/></svg>`;

  window.MackeSkin = {
    klang: {"floor": [[0, 0.1], [0.12, 0.07], [0.21, 0.07]], "die": [[0.3, 0.07], [0.39, 0.07]], "select": [[0.48, 0.08]], "macke": [[0.58, 0.3]], "bank": [[0.9, 1.1]], "win": [[2.02, 2.7]]},
    gauge,
    radius: 0.1,
    lift: 0.5,
    phys: { g: 46, e: 0.32, mu: 0.36, throw: 14.5, up: 1.5, spin: 18, spinDrag: 2, drag: 0.7, speed: 1.05 },
    colors: [[0.74, 0.76, 0.79]],
    glsl: `
uniform sampler2D uTex; uniform vec2 uWipe;
const vec3 L = vec3(-.36,.86,-.36);
vec3 aces(vec3 c){ c=c*(2.51*c+.03)/(c*(2.43*c+.59)+.14); return pow(clamp(c,0.,1.),vec3(1./2.2)); }
// Werkstattdecke mit zwei Leuchtstoffröhren und einem großen Softboxlicht
vec3 env(vec3 d, float blur){
  vec3 c=mix(vec3(.05,.012,.016),vec3(.13,.11,.13),smoothstep(-.1,1.,d.y));
  if(d.y>.02){ vec2 q=d.xz/d.y+vec2(0.,.42); float a=.62; q=mat2(cos(a),sin(a),-sin(a),cos(a))*q;
    float e=.012+blur;
    // Röhren: eine breite, eine schmale daneben
    float t1=smoothstep(e,-e,abs(q.x+.075)-.022)*smoothstep(e*2.,-e*2.,abs(q.y)-.8);
    float t2=smoothstep(e,-e,abs(q.x+.022)-.006)*smoothstep(e*2.,-e*2.,abs(q.y)-.8);
    float t3=smoothstep(e*2.,-e*2.,abs(q.x-.3)-.06);
    float hall=smoothstep(.9,.0,length(q-vec2(-.5,-.3)));
    float side=smoothstep(.6,2.4,length(q))*smoothstep(7.,2.4,length(q));
    c+=vec3(1.,.95,.9)*(t1*3.2+t2*2.2+t3*.9+hall*.5+side*.7); }
  return c; }
// Dieselben Röhren, scharf im Klarlack: heller Kern, schwacher Hof
vec3 lamps(vec3 d){ vec2 q=d.xz/max(d.y,.1)+vec2(0.,.42); float a=.62; q=mat2(cos(a),sin(a),-sin(a),cos(a))*q;
  float c1=abs(q.x+.095), c2=abs(q.x+.062), c3=abs(q.x-.17);
  float k=smoothstep(.0105,.0075,c1)*.62+smoothstep(.0035,.002,c2)*.4+smoothstep(.006,.004,c3)*.3;
  float g=exp(-c1*26.)*.10+exp(-c3*30.)*.05;
  return vec3(1.,.78,.74)*k+vec3(1.,.2,.18)*g; }
float ao(vec3 p, int skip){ float a=1.; for(int i=0;i<6;i++){ if(i==skip) continue; a*=1.-.62*exp(-boxDist(i,p)*4.5/uSt[i].z); } return a; }
float shadow(vec3 p, vec2 seed){ float s=0.; 
  for(int k=0;k<4;k++){ float r=6.2832*(float(k)/4.+hash(seed)*.25); vec3 l=normalize(L+.13*vec3(cos(r),0,sin(r)));
    float v=1.; for(int i=0;i<6;i++){ vec2 c=uPos[i].xz-p.xz+l.xz/l.y*(-uPos[i].y); if(dot(c,c)>2.6) continue;
      float a,b; vec3 o; if(hitBox(i,p,l,a,b,o)) v=min(v,1.-smoothstep(0.,.25,b-max(a,0.))); }
    s+=v; } return s*.25; }
vec3 steel(int i){ return mix(uCol[i],vec3(1.,.40,.0),clamp(uSt[i].x,0.,1.)); }
vec3 redBase(vec3 p){ vec2 q=(p.xz-uArena.xy)/vec2(3.4,5.); return mix(vec3(.50,.006,.018),vec3(.085,.0,.006),smoothstep(0.,1.35,length(q))); }
vec3 shadeFloor(vec3 p, vec3 v, vec2 scr){
  vec4 tx=texture(uTex,scr); tx.b*=smoothstep(0.,.02,(uWipe.x-scr.x)*uWipe.y);
  tx.r=max(tx.r,smoothstep(.55,1.,tx.b)); tx.g=max(tx.g,min(tx.b,.5));
  float bare=smoothstep(.25,.7,tx.r), prim=smoothstep(.15,.4,tx.g);
  vec2 px=vec2(dFdx(tx.g+tx.r),dFdy(tx.g+tx.r));
  // Orangenhaut und Flakes
  vec3 n=normalize(vec3((noise(p.xz*.55+3.)-.5)*.02+(noise(p.xz*6.)-.5)*.0007,1.,(noise(p.xz*.5+9.)-.5)*.02));
  vec2 fc=p.xz*46.; vec2 id=floor(fc); vec2 fr=hash2(id)-.5; vec3 fn=normalize(vec3(fr.x*.9,1.,fr.y*.9));
  float fl=pow(max(dot(reflect(v,fn),L),0.),26.)*smoothstep(.5,.1,length(fract(fc)-.5-fr*.4));
  float sh=shadow(p,gl_FragCoord.xy), a=ao(p,-1);
  float facing=pow(max(dot(-v,n),0.),2.);
  vec3 base=redBase(p)*(.35+.75*facing)*(.22+.95*sh)*a;
  base+=vec3(1.,.16,.12)*fl*.55*sh*(.4+redBase(p).r);
  vec3 r=reflect(v,n); float fre=.05+.95*pow(1.-max(dot(-v,n),0.),5.);
  vec3 rc=lamps(r); float best=1e9;
  for(int i=0;i<6;i++){ vec2 c=uPos[i].xz-p.xz; if(dot(c,c)>7.) continue; float t0,t1; vec3 o; if(hitBox(i,p+r*.002,r,t0,t1,o)&&t0<best){ best=t0; vec3 pp=pip(face(o)); rc=mix(steel(i)*.8*(1.-.85*smoothstep(.24,.16,pp.z)),vec3(0.),1.-exp(-t0*2.6)); } }
  vec3 col=base+rc*(best<1e8?.24:1.)*mix(.22,1.,smoothstep(.2,.42,scr.y)*smoothstep(1.02,.75,scr.y));
  // Kratzer: Grundierung am Rand, blankes Blech in der Mitte
  float streak=.75+.5*noise(gl_FragCoord.xy*vec2(.12,.5)/uProj.z);
  col=mix(col,vec3(.42,.36,.34)*(.25+.75*sh)*a,prim*.9);
  col=mix(col,(vec3(.5,.52,.56)*streak+clamp(px.y*1.2,-.2,.5))*(.25+.8*sh)*a,bare);
  return aces(col); }
vec3 shadeDie(int id, vec3 o, vec3 on, vec3 w, vec3 n, vec3 v, mat3 nm, mat3 m){
  vec3 f=face(o), pp=pip(f); float R=.2, aa=min(fwidth(pp.z),.05);
  float in0=smoothstep(R+aa,R-aa,pp.z);
  // gefräste Mulde: Normale kippt zum Rand
  float rim=smoothstep(R-.09,R,pp.z)*in0; vec3 ax=abs(on);
  vec3 dl=ax.y>ax.x&&ax.y>ax.z?vec3(pp.x,0,pp.y):ax.x>ax.z?vec3(0,pp.y,pp.x):vec3(pp.xy,0);
  vec3 n2=normalize(n-normalize(m*dl+1e-5)*rim*.8);
  vec3 r=reflect(v,n2); float a=ao(w,id);
  float dif=max(dot(n2,L),0.);
  vec3 up=mix(redBase(w)*.9,vec3(.62),smoothstep(-.5,.6,n2.y));
  vec3 alb=steel(id); float fl=hash(floor(o.xy*70.+o.z*70.*vec2(1.3,.7)));
  alb*=.93+.12*fl;
  // gebürstetes Metall: feine Riefen, dunkler Grundton, dafür kräftige Spiegelung
  float br=noise(ax.y>ax.x&&ax.y>ax.z?vec2(o.x*160.,o.z*5.):vec2((o.x+o.z)*160.,o.y*5.));
  vec3 col=alb*(up*.46+dif*.56)*(.86+.28*br)*a;
  vec3 rc=env(normalize(r+vec3((br-.5)*.05,0.,0.)),.035);
  if(r.y<0.){ vec3 q=w-r*(w.y/r.y); rc=redBase(q)*(.8*ao(q,-1)+.1); }
  float best=1e9; for(int i=0;i<6;i++){ if(i==id) continue; float t0,t1; vec3 h; if(hitBox(i,w,r,t0,t1,h)&&t0>0.&&t0<best){ best=t0; rc=steel(i)*.5; } }
  float fre=.3+.7*pow(1.-max(dot(-v,n2),0.),4.);
  col+=rc*mix(vec3(1.),alb,.5)*fre*(1.-in0*.6);
  vec3 ink=vec3(.012,.012,.016)+rc*.035+rim*.05*max(n2.y,0.);
  col=mix(col,ink,in0);
  // blanke Kante
  float edge=smoothstep(.98,.8,max(max(ax.x,ax.y),ax.z)); col+=edge*.12*vec3(1.)*max(n.y+.2,0.)*a;
  return aces(col*1.04); }
vec3 hullColor(){ return vec3(0.); }`,

    init(E) {
      cv = document.createElement("canvas");
      cx = cv.getContext("2d", { willReadFrequently: true }); // im Hauptspeicher: schneller Weg auf die Grafikkarte
      E.tex = { canvas: cv, dirty: true }; E.wipe = [0, 0];
      cv.width = cv.height = 16;
    },
    onNewGame(E) { freshPaint(E); },
    onImpact(ev, E) {
      const v = Math.min(1, ev.j / 9);
      if (!E.snd.hit(ev.kind === "die" ? "die" : "floor", { v: 0.05 + v * 0.45, rate: 0.85 + Math.random() * 0.15 })) clang(E.snd, v, ev.kind === "die" ? 1500 + Math.random() * 500 : 760 + Math.random() * 240);
      if (ev.j > 3.2) {
        const p = E.toPx([ev.x, ev.y, ev.z]);
        sparks(E, p[0], p[1], Math.min(12, ev.j * 1.4) | 0, 0, 0);
        E.shake(v * 0.45);
      }
    },
    onSelect(E, on) { if (E.snd.play("select", { v: 0.25, rate: on ? 1.12 : 0.88 })) return; E.snd.tone({ f: on ? 1250 : 820, d: 0.09, v: 0.1 }); E.snd.noise({ f: 4200, d: 0.02, v: 0.15 }); },
    onRoll(E) { E.snd.noise({ f: 500, f2: 1800, d: 0.22, v: 0.12, q: 0.6, p: 0.6 }); },
    onBank(E) { if (E.snd.play("bank", { v: 0.4, rate: 1 })) return; [0, 0.07, 0.14].forEach((at, i) => E.snd.tone({ f: 660 * [1, 1.26, 1.5][i], d: 0.25, v: 0.1, at, type: "triangle" })); },
    onAllSix(E) { E.shake(0.6); },
    onWin(E) { E.snd.play("win", { v: 0.4, rate: 1 }); },
    onMacke(E, view) {
      if (cv.width < 32) freshPaint(E);
      // Der äußerste Würfel rutscht weg und reißt den Lack auf
      let pick = null;
      E.dice.forEach((d, i) => { if (!view.frozen.has(i) && (!pick || Math.abs(d.p[0]) + d.p[2] * 0.4 > Math.abs(pick.p[0]) + pick.p[2] * 0.4)) pick = d; });
      const from = pick.p.slice(), side = from[0] >= 0 ? 1 : -1;
      const u = E.bounds, x1 = side > 0 ? u.x1 - 0.8 : u.x0 + 0.8;
      const lineCount = 9 + (Math.random() * 5 | 0), lines = [];
      for (let i = 0; i < lineCount; i++) lines.push({ o: Math.random() * 2 - 1, w: 0.4 + Math.random() * (i > 1 ? 1 : 4), end: 0.7 + Math.random() * 0.5, v: [] });
      // Kratzer läuft quer über den Schirm, der Würfel nimmt ihn mit
      const start = E.toPx([from[0], 0, from[2]]);
      const far = side > 0 ? -0.08 * E.W : 1.08 * E.W;
      const gap = E.toPx([0, 0, u.z0 + (u.z1 - u.z0) * (0.1 + Math.random() * 0.8)])[1];
      const bend = (Math.random() - 0.5) * 90;
      scratch = {
        t: 0, d: 0.42, pick, lines, w: 19,
        at(k) { const m = 1 - k; return [far * m * m + 2 * k * m * ((far + start[0]) / 2) + start[0] * k * k, gap * m * m + 2 * k * m * ((gap + start[1]) / 2 + bend) + start[1] * k * k]; },
        dir: side, far, to: start[0],
      };
      if (fresh) drawScratch(E, fresh, OLD);
      drawScratch(E, scratch, NEW);
      fresh = scratch;
      E.wipe = [far, side];
      pick.queue.push({ d: 0.3, ease: (t) => 1 - Math.pow(1 - t, 2), to: { p: [x1, 0.5, from[2] + 0.12], q: qyaw(pick.q, side * -0.5), s: 1 }, delay: 0.34 });
      if (!E.snd.play("macke", { v: 0.45, rate: 0.85 })) E.snd.noise({ f: 2600, f2: 5200, d: 0.42, v: 0.5, q: 5, p: 0.7 });
      E.snd.noise({ f: 900, f2: 1700, d: 0.4, v: 0.35, q: 8, p: 0.6 });
      E.snd.tone({ f: 170, f2: 48, d: 0.4, v: 0.45, at: 0.3 });
      if (navigator.vibrate) navigator.vibrate([90, 30, 50]);
      E.wake();
    },
    tick(dt, E) {
      if (!scratch) return false;
      const s = scratch;
      s.t = Math.min(s.d, s.t + dt);
      const k1 = s.t / s.d, k = k1 * 0.5 + k1 * k1 * (3 - 2 * k1) * 0.5, p = s.at(k);
      E.wipe = [k1 >= 1 ? s.to + s.dir * 60 : p[0], s.dir];
      sparks(E, p[0], p[1], 5, s.dir * -1, -0.4);
      E.shake(0.12);
      if (k1 >= 1) { scratch = null; E.shake(0.8); }
      return true;
    },
  };
  function qyaw(q, a) {
    const s = Math.sin(a / 2), c = Math.cos(a / 2);
    return [c * q[0] + s * q[2], c * q[1] + s * q[3], c * q[2] - s * q[0], c * q[3] - s * q[1]];
  }
})();
