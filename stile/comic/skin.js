/* Stil "Comic": gezeichnete Würfel mit Tuschekontur und Rasterschatten.
 * Streckung im Flug und Stauchung beim Aufprall geben den Zeichentrick-Schwung. */
(function () {
  "use strict";
  const INK = "#1b1147", PINK = "#ff3f86", YEL = "#ffcf1f";
  const WORDS = { floor: ["TOCK", "KLACK", "TACK", "DOTZ"], wall: ["RUMMS", "BONK", "WUMM"], die: ["KLACK", "ZACK", "KLICK"] };
  let lastWord = -1;

  // Zackenstern als Pfad, r = Außenradius
  function burst(c, r, n, inner, seed) {
    c.beginPath();
    for (let i = 0; i < n * 2; i++) {
      const w = i % 2 ? inner : 0.82 + 0.18 * Math.abs(Math.sin(seed + i * 5.3));
      const a = (i / (n * 2)) * Math.PI * 2;
      c[i ? "lineTo" : "moveTo"](Math.cos(a) * r * w, Math.sin(a) * r * w * 0.72);
    }
    c.closePath();
  }

  function word(E, x, y, text, size, o) {
    o = o || {};
    const rot = o.rot === undefined ? (Math.random() - 0.5) * 0.5 : o.rot, seed = Math.random() * 9;
    E.addPart({
      x, y, life: o.life || 0.5, t: -(o.wait || 0),
      draw(c, p, k) {
        // aufploppen mit Überschwung, am Ende schnell weg
        const t = k * p.life, out = Math.max(0, (k - 0.84) / 0.16);
        const s = Math.max(0.01, (1 - Math.exp(-t * 26) * Math.cos(t * 30)) * (1 - out * out));
        c.font = `400 ${size}px "Dela Gothic One"`;
        const w = c.measureText(text).width;
        const m = Math.max(w / 2 + 10, 12 - (p.x - w / 2));
        c.translate(Math.min(E.W - m, Math.max(m, p.x)), p.y);
        c.rotate(rot + Math.sin(t * 22) * 0.05 * Math.exp(-t * 5));
        c.scale(s, s);
        if (o.burst) {
          c.fillStyle = INK; c.save(); c.translate(5, 7); burst(c, w * (o.r || 0.86), 13, 0.66, seed); c.fill(); c.restore();
          c.fillStyle = o.burst; burst(c, w * (o.r || 0.86), 13, 0.66, seed); c.fill();
          c.lineWidth = 5; c.strokeStyle = INK; c.lineJoin = "miter"; c.stroke();
        }
        c.textAlign = "center"; c.textBaseline = "middle"; c.lineJoin = "round";
        c.lineWidth = size * 0.26; c.strokeStyle = INK; c.strokeText(text, 0, 0);
        c.fillStyle = o.fill || "#fff"; c.fillText(text, 0, 0);
      },
    });
  }
  function puff(E, x, y, n, size) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random(), s = 70 + Math.random() * 90;
      E.addPart({
        x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.6, life: 0.36,
        draw(c, p, k) {
          const r = size * (1 - k * k);
          c.beginPath(); c.arc(p.x, p.y, r, 0, 7); c.fillStyle = "#fff"; c.fill(); c.lineWidth = 2.5; c.strokeStyle = INK; c.stroke();
        },
      });
    }
  }

  window.MackeSkin = {
    klang: {"floor": [[0, 0.08], [0.1, 0.08], [0.2, 0.06]], "die": [[0.28, 0.05], [0.35, 0.06]], "select": [[0.43, 0.2]], "roll": [[0.65, 0.34]], "bank": [[1.01, 1.1]], "macke": [[2.13, 1.2]], "win": [[3.35, 1.8]]},
    radius: 0.09,
    lift: 0.45,
    outline: 0.045,
    stretch: { k: 0.03, max: 0.38 },
    soft: { k: 520, c: 24, hit: 0.7 },
    phys: { g: 40, e: 0.42, mu: 0.45, throw: 13.5, up: 3.5, spin: 15, spinDrag: 2, drag: 0.7 },
    colors: [[1, 1, 1]],
    glsl: `
const vec3 INK=vec3(.106,.067,.278), PINK=vec3(1.,.247,.525), YEL=vec3(1.,.812,.122), SKY=vec3(.16,.72,1.);
const vec3 L=vec3(-.46,.80,-.34);
// Rasterpunkte im Bildschirmraum, v = Deckung 0..1
float dots(float v, float cell){ vec2 p=gl_FragCoord.xy/uProj.z/cell; p=mat2(.7071,.7071,-.7071,.7071)*p; float d=length(fract(p)-.5); float r=sqrt(clamp(v,0.,1.))*.72; float aa=fwidth(p.x)*1.2; return smoothstep(r+aa,r-aa,d); }
vec3 hullColor(){ return INK; }
vec3 shadeFloor(vec3 p, vec3 v, vec2 scr){
  vec2 q=p.xz-uArena.xy; float a=atan(q.y,q.x), r=length(q);
  float n=26.; float w=a/6.2832*n; float ray=fract(w+uMood*1.5); float aw=fwidth(a/6.2832*n); if(aw>.5) aw=.02;
  float beam=smoothstep(0.,aw,ray)*smoothstep(.5+aw,.5,ray);
  float gate=smoothstep(1.3,5.,r);
  vec3 day=mix(YEL,vec3(1.,.70,.06),beam);
  day=mix(day,vec3(1.,.96,.72),dots(.62*(1.-smoothstep(.4,3.1,r)),7.));
  day=mix(day,vec3(1.,.45,.12),dots(.5*smoothstep(3.4,7.,r),7.));
  vec3 night=mix(INK,vec3(.21,.12,.47),beam); night=mix(night,PINK,dots(.75*(1.-smoothstep(1.,4.4,r)),9.));
  float cut=smoothstep(-.02,.02,uMood*9.-r+.25*sin(a*26.)*step(.01,uMood));
  vec3 c=mix(day,night,step(.004,uMood)*cut);
  float sh=0.; for(int i=0;i<6;i++){ vec2 k=uPos[i].xz-p.xz-L.xz/L.y*uPos[i].y; if(dot(k,k)>2.6) continue; float t0,t1; vec3 o; if(hitBox(i,p+vec3(0,.002,0),L,t0,t1,o)) sh=1.; }
  // Schatten: Tuscheraster statt Verlauf
  float d=sh*(uMood>.5?1.:max(dots(.62,5.),.0)); c=mix(c,INK*(uMood>.5?.6:1.),d*.95);
  return c; }
vec3 shadeDie(int id, vec3 o, vec3 on, vec3 w, vec3 n, vec3 v, mat3 nm, mat3 m){
  vec3 f=face(o); vec3 pp=pip(f); float aa=min(fwidth(pp.z),.05);
  float up=n.y, l=dot(n,L); float sel=step(.5,uSt[id].x), fro=step(.5,uSt[id].y);
  vec3 top=mix(vec3(1.),PINK,sel), mid=mix(SKY,vec3(.80,.06,.40),sel);
  top=mix(top,vec3(.93,.92,1.),fro);
  vec3 c=top;
  if(l<.62) c=mix(top,mid,dots(.55,4.6));
  if(l<.18) c=mix(mid,INK,dots(.42,4.6));
  if(sel>.5&&l>=.62){ float g=dots(.3*smoothstep(-.4,1.,f.x-f.y),5.); c=mix(c,vec3(1.,.62,.78),g); }
  float ink=smoothstep(.215+aa,.215-aa,pp.z);
  vec3 pc=(int(f.z+.5)==1&&sel<.5)?PINK:INK; if(sel>.5) pc=vec3(1.);
  if(sel>.5) c=mix(c,INK,smoothstep(.285+aa,.285-aa,pp.z));
  c=mix(c,pc,ink);
  if(int(f.z+.5)==1&&sel<.5) c=mix(c,INK,smoothstep(.27+aa,.27-aa,pp.z)*(1.-ink));
  // Glanzstrich auf der Oberseite
  vec2 g=f.xy-vec2(-.0,-.84); if(l>=.62&&abs(g.y)<.035&&abs(g.x)<.5&&!(g.x>.28&&g.x<.36)) c=mix(c,vec3(1.),.0+sel*.9);
  return c; }`,

    onImpact(ev, E) {
      const v = Math.min(1, ev.j / 8), S = E.snd;
      if (!S.hit(ev.kind === "die" ? "die" : "floor", { v: 0.05 + v * 0.45 })) {
        S.tone({ f: 520 + Math.random() * 380 + (ev.kind === "die" ? 420 : 0), f2: 190, d: 0.07, v: v * 0.5, type: "triangle" });
        S.noise({ f: 1700, d: 0.025, v: v * 0.45 });
      }
      const p = E.toPx([ev.x, ev.y, ev.z]);
      if (ev.j > 2.6 && ev.kind === "floor") puff(E, p[0], p[1], 5, 7);
      if (ev.j > 3.4 && Math.abs(performance.now() - lastWord) > 240) {
        lastWord = performance.now();
        const l = WORDS[ev.kind];
        word(E, p[0], p[1] - 22, l[(Math.random() * l.length) | 0], 20 + v * 14, { fill: [YEL, "#fff", PINK][(Math.random() * 3) | 0], life: 0.42 });
        E.shake(v * 0.5);
      }
    },
    onSelect(E, on) { if (!E.snd.play("select", { v: 0.25, rate: on ? 1.2 : 0.85 })) E.snd.tone({ f: on ? 480 : 620, f2: on ? 980 : 340, d: 0.09, v: 0.25, type: "square" }); },
    onRoll(E) { E.moodT = 0; if (!E.snd.play("roll", { v: 0.2, rate: 1.1 })) E.snd.tone({ f: 260, f2: 900, d: 0.2, v: 0.16, type: "sawtooth" }); },
    onTurn(E) { E.moodT = 0; },
    onBank(E, pts) {
      const b = E.bounds, p = E.toPx([(b.x0 + b.x1) / 2, 0, (b.z0 + b.z1) / 2]);
      word(E, p[0], p[1], "+" + pts.toLocaleString("de-DE"), 50, { burst: PINK, life: 1.05, rot: -0.12, fill: "#fff" });
      if (!E.snd.play("bank", { v: 0.4, rate: 1 })) [0, 0.08, 0.16, 0.24].forEach((at, i) => E.snd.tone({ f: 523 * [1, 1.26, 1.5, 2][i], d: 0.12, v: 0.16, at, type: "square" }));
    },
    onAllSix(E) { word(E, E.W / 2, E.toPx([0, 0, E.bounds.z0 + 1.2])[1], "ALLE SECHS!", 36, { burst: "#29b8ff", life: 0.9, rot: -0.08, fill: YEL }); },
    onMacke(E, view) {
      E.moodT = 1; E.shake(1.4);
      const b = E.bounds, p = E.toPx([(b.x0 + b.x1) / 2, 0, b.z0 + 1.1]);
      word(E, p[0], p[1], "MACKE!", Math.min(66, E.W * 0.155), { burst: YEL, life: 1.25, rot: -0.14, fill: PINK, r: 0.68 });
      E.dice.forEach((d, i) => { if (!view.frozen.has(i)) { d.sqV -= 9; d.szV += (Math.random() - 0.5) * 14; } });
      if (!E.snd.play("macke", { v: 0.6, rate: 1 })) {
        E.snd.tone({ f: 330, f2: 60, d: 0.6, v: 0.45, type: "sawtooth" });
        E.snd.noise({ f: 300, d: 0.35, v: 0.7, type: "lowpass" });
      }
      if (navigator.vibrate) navigator.vibrate([110]);
    },
    onWin(E) { E.snd.play("win", { v: 0.5, rate: 1 }); for (let i = 0; i < 6; i++) E.after(0.3 + i * 0.35, () => { word(E, E.W * (0.15 + Math.random() * 0.7), E.Hh * (0.45 + Math.random() * 0.35), ["JUHU!", "BÄM!", "WOW!"][i % 3], 34, { burst: i % 2 ? PINK : "#29b8ff", fill: "#fff", life: 0.8 }); }); },
  };
})();
