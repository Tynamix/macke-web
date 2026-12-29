/* Stil "Gummi": Fruchtgummi-Würfel. Licht läuft durch sie hindurch und färbt
 * die Tischplatte. Sie wabbeln beim Aufprall und schmelzen bei einer Macke. */
(function () {
  "use strict";
  // Farbe = was die Masse pro Weglänge durchlässt
  const FLAVOR = [
    [0.95, 0.06, 0.16], // Himbeere
    [1.0, 0.24, 0.02], // Orange
    [0.22, 0.70, 0.05], // Waldmeister
    [0.98, 0.52, 0.01], // Mango
    [0.42, 0.10, 0.78], // Cassis
    [0.02, 0.52, 0.82], // Blaubeere
  ];
  const css = (c, a) => `rgba(${c.map((v) => Math.round(Math.pow(v, 1 / 2.2) * 255)).join()},${a})`;

  function drops(E, x, y, col, n, up) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, s = 40 + Math.random() * 130, r = 2 + Math.random() * 4;
      E.addPart({
        x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.6 - (up || 60), g: 420, life: 0.4 + Math.random() * 0.25,
        draw(c, p, k) {
          c.globalAlpha = Math.min(1, (1 - k) * 3);
          c.fillStyle = css(col, 0.9); c.beginPath(); c.arc(p.x, p.y, r * (1 - k * 0.4), 0, 7); c.fill();
          c.fillStyle = "rgba(255,255,255,.8)"; c.beginPath(); c.arc(p.x - r * 0.3, p.y - r * 0.35, r * 0.25, 0, 7); c.fill();
        },
      });
    }
  }
  const blop = (S, f, v, d) => S.tone({ f: f * 0.55, f2: f, d: d || 0.11, v, a: 0.006 });

  window.MackeSkin = {
    klang: {"floor": [[0, 0.2], [0.22, 0.19]], "die": [[0.43, 0.15], [0.6, 0.13]], "select": [[0.75, 0.13]], "bank": [[0.9, 1]], "macke": [[1.92, 0.4]], "win": [[2.34, 1.5]]},
    radius: 0.19,
    lift: 0.45,
    stretch: { k: 0.022, max: 0.3 },
    soft: { k: 330, c: 9, hit: 1.25 },
    phys: { g: 42, e: 0.5, mu: 0.75, throw: 12, up: 4.5, spin: 11, spinDrag: 3, drag: 0.8, speed: 1.2 },
    colors: FLAVOR,
    glsl: `
const vec3 L=vec3(-.40,.84,-.36);
vec3 outc(vec3 c){ return pow(clamp(c/(1.+max(c-.85,0.)*.6),0.,1.),vec3(1./2.2)); }
vec3 absorb(vec3 c, float t){ return exp(-(1.-c+.02)*3.6*t); }
// Tisch: helle Glasur; Schatten sind farbiges Licht
vec3 table(vec3 p, int skip){
  vec2 q=p.xz-uArena.xy; vec3 base=mix(vec3(.90,.95,.98),vec3(.70,.83,.92),smoothstep(1.5,7.5,length(q)));
  vec3 lit=vec3(1.);
  for(int i=0;i<6;i++){ if(i==skip) continue; vec2 c=uPos[i].xz-p.xz; if(dot(c,c)>9.) continue;
    float t0,t1; vec3 o; if(hitBox(i,p+vec3(0,.001,0),L,t0,t1,o)){ float len=(t1-max(t0,0.)); 
      // Lichtbündel: in der Mitte des Schattens leuchtet es
      float core=smoothstep(.25,1.05,len); lit*=mix(vec3(1.),uCol[i]*(.80+.62*core)+.06,smoothstep(0.,.34,len)*(1.-smoothstep(.1,.8,uSt[i].w))); }
    float d=mix(boxDist(i,p),max(length(p.xz-uPos[i].xz)-.86,0.),uSt[i].w); lit*=1.-(.34+.4*uSt[i].w)*exp(-d*7.)*(1.-uCol[i]*.75); }
  return base*lit; }
vec3 sky(vec3 d){ vec3 c=mix(vec3(.75,.86,.94),vec3(1.),smoothstep(0.,1.,d.y)); 
  // großes Fenster mit Sprossen
  vec2 q=d.xz/max(d.y,.08)+vec2(.10,.44); float wx=smoothstep(.135,.12,abs(q.x))*smoothstep(.012,.02,abs(q.x)); float wy=smoothstep(.17,.155,abs(q.y))*smoothstep(.012,.02,abs(q.y));
  return c*.55+vec3(3.2)*wx*wy; }
vec3 shadeFloor(vec3 p, vec3 v, vec2 scr){
  vec3 c=table(p,-1); vec3 r=reflect(v,vec3(0,1,0)); float best=1e9; vec3 rc=vec3(0.);
  for(int i=0;i<6;i++){ vec2 k=uPos[i].xz-p.xz; if(dot(k,k)>5.) continue; float t0,t1; vec3 o; if(hitBox(i,p+r*.002,r,t0,t1,o)&&t0<best){ best=t0; rc=uCol[i]*.9; } }
  if(best<1e8) c=mix(c,rc,.20*exp(-best*2.2));
  return outc(c); }
vec3 shadeDie(int id, vec3 o, vec3 on, vec3 w, vec3 n, vec3 v, mat3 nm, mat3 m){
  vec3 col=uCol[id]; vec3 f=face(o); vec3 pp=pip(f); float R=.2, aa=min(fwidth(pp.z),.05)+.01;
  float mk=smoothstep(R+aa,R-aa,pp.z), rim=smoothstep(R-.12,R,pp.z)*smoothstep(R+.03,R,pp.z);
  vec3 ax=abs(on); vec3 dl=ax.y>ax.x&&ax.y>ax.z?vec3(pp.x,0,pp.y):ax.x>ax.z?vec3(0,pp.y,pp.x):vec3(pp.xy,0);
  // Brechung ins Innere, dann bis zur Rückwand
  vec3 rd=refract(v,n,1./1.36); float t0,t1; vec3 oi; float t=.9;
  vec3 back=vec3(1.); vec3 ow=w+rd*.01;
  if(hitBox(id,ow,rd,t0,t1,oi)) t=max(t1,.05);
  vec3 ex=ow+rd*t; vec3 oe=uInv[id]*(ex-uPos[id]);
  vec3 through=ex.y<.12*uSt[id].z+.03||rd.y<-.3?table(vec3(ex.x+rd.x/max(-rd.y,.2)*ex.y,0.,ex.z+rd.z/max(-rd.y,.2)*ex.y),id):vec3(.8);
  vec3 pb=pip(face(clamp(oe,-H,H))); through*=1.-.38*smoothstep(R+.09,R-.07,pb.z);
  // Licht, das von oben eindringt, plus Streuung
  float depth=t/uSt[id].z*(1.+5.*uSt[id].w); vec3 body=through*absorb(col,depth*.85);
  float glow=.5+.5*dot(n,L); vec3 sss=col*(.30+.42*glow)*(1.-exp(-depth*1.5));
  float low=smoothstep(.55,-.5,o.y*0.+(w.y-uPos[id].y)/uSt[id].z); 
  vec3 c=body*.62+sss*.78+col*low*.30;
  c*=.72+.20*smoothstep(-.3,.6,n.y);
  // Augen: Zuckerguss-Punkte, leicht gewölbt
  vec3 n2=normalize(n+normalize(m*dl+1e-5)*rim*.9);
  vec3 ic=vec3(1.,.985,.96)*(.70+.34*max(dot(n2,L),0.)); 
  c=mix(c,c*col*.55,smoothstep(R+.11,R,pp.z)*(1.-mk)*.85); c=mix(c,ic,mk*.96);
  // Glanz: Fenster + Rand
  vec3 r=reflect(v,n2); float fre=.036+.75*pow(1.-max(dot(-v,n2),0.),4.);
  if(r.y>0.) c+=sky(r)*fre*(1.-mk*.6); else c+=table(w-r*(w.y/r.y),id)*fre*.6;
  float hl=pow(max(dot(normalize(L-v),n2),0.),130.); c+=vec3(1.)*hl*.9;
  c=mix(c,vec3(dot(c,vec3(.3,.5,.2)))*.9+c*.25,uSt[id].w*.12);
  c+=col*uSt[id].x*.10;
  return outc(c); }
vec3 hullColor(){ return vec3(0.); }`,

    onImpact(ev, E) {
      const v = Math.min(1, ev.j / 7);
      if (!E.snd.hit(ev.kind === "die" ? "die" : "floor", { v: 0.05 + v * 0.6, rate: 1.15 - v * 0.25 })) blop(E.snd, 260 + Math.random() * 260 - v * 90, v * 0.5, 0.09 + v * 0.06);
      if (ev.j > 2.8 && ev.kind !== "die") { const p = E.toPx([ev.x, ev.y, ev.z]); drops(E, p[0], p[1], E.dice[ev.die].col, 3 + v * 3 | 0); E.shake(v * 0.2); }
    },
    onSelect(E, on, i) {
      const d = E.dice[i];
      d.sqV += on ? 7 : -7; d.sxV += (Math.random() - 0.5) * 6;
      if (!E.snd.play("select", { v: 0.6, rate: on ? 1.25 : 0.85 })) blop(E.snd, on ? 720 : 430, 0.4);
    },
    onRoll(E) { E.dice.forEach((d) => { d.meltT = 0; }); blop(E.snd, 380, 0.3, 0.2); },
    onTurn(E) { E.dice.forEach((d) => { d.meltT = 0; d.sqV += 5; }); },
    onBank(E) {
      if (!E.snd.play("bank", { v: 0.45, rate: 1 })) [0, 0.09, 0.18, 0.27].forEach((at, i) => E.snd.tone({ f: 392 * [1, 1.25, 1.5, 2][i], d: 0.2, v: 0.25, at, a: 0.01 }));
      E.dice.forEach((d, i) => E.after(i * 0.05, () => { d.sqV -= 9; const p = E.toPx(d.p); if (d.froT) drops(E, p[0], p[1], d.col, 4, 150); }));
    },
    onAllSix(E) { [0, 0.1, 0.2].forEach((at, i) => E.snd.tone({ f: 523 * (1 + i * 0.25), d: 0.2, v: 0.22, at })); },
    onMacke(E, view) {
      E.dice.forEach((d, i) => {
        if (view.frozen.has(i)) return;
        E.after(0.12 + i * 0.06, () => { d.meltT = 1; const p = E.toPx([d.p[0], 0, d.p[2] + 0.4]); drops(E, p[0], p[1], d.col, 5, 20); });
      });
      const b = E.bounds, m = E.toPx([(b.x0 + b.x1) / 2, 0, b.z0 + 0.5]), size = Math.min(92, E.W * 0.22);
      E.addPart({
        x: m[0], y: m[1], life: 1.9,
        draw(c, p, k) {
          // plumpst herein, wabbelt nach und sackt dann weg
          const t = k * 1.9, w = Math.exp(-t * 5) * Math.cos(t * 19), sag = Math.max(0, (k - 0.6) / 0.4);
          c.globalAlpha = 1 - sag * sag;
          c.translate(p.x, p.y + size * 0.4); c.scale(1 + w * 0.35 + sag * 0.25, Math.max(0.05, 1 - w * 0.6 - sag * 0.8));
          c.font = `400 ${size}px "Bagel Fat One"`; c.textAlign = "center";
          c.lineJoin = "round"; c.lineWidth = 12; c.strokeStyle = "#fff"; c.strokeText("Macke!", 0, 0);
          const g = c.createLinearGradient(0, -size * 0.75, 0, 0); g.addColorStop(0, "#5b1f96"); g.addColorStop(1, "#a552ee");
          c.fillStyle = g; c.fillText("Macke!", 0, 0);
        },
      });
      E.snd.play("macke", { v: 0.7, rate: 0.75 });
      E.snd.tone({ f: 420, f2: 70, d: 0.9, v: 0.45 });
      E.snd.tone({ f: 300, f2: 55, d: 0.9, v: 0.3, at: 0.12 });
      if (navigator.vibrate) navigator.vibrate([40, 40, 40, 40, 90]);
    },
    onWin(E) { E.snd.play("win", { v: 0.7, rate: 1 }); for (let i = 0; i < 14; i++) E.after(0.25 + i * 0.13, () => drops(E, Math.random() * E.W, E.Hh * (0.35 + Math.random() * 0.4), FLAVOR[i % 6], 9, 180)); },
  };
})();
