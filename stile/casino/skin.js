/* Stil "Casino": Präzisionswürfel aus rotem Acryl auf Filz im Lichtkegel.
 * Punkte füllen ein Chip-Rack, bei einer Macke räumt der Croupier mit dem Rechen ab. */
(function () {
  "use strict";
  const CREAM = "#f7ebd0", BRASS = "#d8a33e";
  let cv, cx, sweep = null;

  // ---------- Filzdruck ----------
  function suit(c, kind, x, y, s) {
    c.save(); c.translate(x, y); c.scale(s, s); c.beginPath();
    if (kind === 0) { c.moveTo(0, -1); c.lineTo(0.72, 0); c.lineTo(0, 1); c.lineTo(-0.72, 0); }
    else {
      const flip = kind === 1 ? -1 : 1; // Pik ist ein umgedrehtes Herz mit Stiel
      if (kind === 3) { for (const [a, b] of [[0, -0.45], [-0.46, 0.2], [0.46, 0.2]]) { c.moveTo(a + 0.42, b); c.arc(a, b, 0.42, 0, 7); } }
      else { c.moveTo(0, 0.85 * flip); c.bezierCurveTo(-1.5, -0.25 * flip, -0.75, -1.25 * flip, 0, -0.5 * flip); c.bezierCurveTo(0.75, -1.25 * flip, 1.5, -0.25 * flip, 0, 0.85 * flip); }
      if (kind !== 2) { c.moveTo(0, 0.1); c.lineTo(0.34, 1); c.lineTo(-0.34, 1); }
    }
    c.closePath(); c.fill(); c.restore();
  }
  function frame(c, x, y, w, h, r) {
    // Rahmen mit eingezogenen Ecken
    c.beginPath(); c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.arc(x + w, y, r, Math.PI, Math.PI / 2, true);
    c.lineTo(x + w, y + h - r); c.arc(x + w, y + h, r, -Math.PI / 2, Math.PI, true); c.lineTo(x + r, y + h); c.arc(x, y + h, r, 0, -Math.PI / 2, true);
    c.lineTo(x, y + r); c.arc(x, y, r, Math.PI / 2, 0, true); c.closePath(); c.stroke();
  }
  function print(E, st) {
    const k = 2, a = st.arena;
    cv.width = E.W * k; cv.height = E.Hh * k;
    cx.setTransform(k, 0, 0, k, 0, 0);
    cx.fillStyle = "#000"; cx.fillRect(0, 0, E.W, E.Hh);
    cx.strokeStyle = cx.fillStyle = "#f00";
    const w = Math.min(a.width - 20, 520), x = a.left + (a.width - w) / 2, y = a.top + 6, h = a.height - 12;
    cx.lineWidth = 2.6; frame(cx, x, y, w, h, 24);
    cx.lineWidth = 1; frame(cx, x + 6, y + 6, w - 12, h - 12, 24);
    [[x + 7, y + 7, 1], [x + w - 7, y + 7, 2], [x + 7, y + h - 7, 3], [x + w - 7, y + h - 7, 0]].forEach((s) => suit(cx, s[2], s[0], s[1], 8));
    // Mittelring; Schrift stünde nur hinter den Würfeln im Weg
    const mx = a.left + a.width / 2, my = a.top + a.height / 2, r = Math.min(h * 0.41, w * 0.38);
    cx.strokeStyle = cx.fillStyle = "#a00";
    cx.lineWidth = 2; cx.beginPath(); cx.arc(mx, my, r, 0, 7); cx.stroke();
    cx.lineWidth = 1; cx.beginPath(); cx.arc(mx, my, r - 6, 0, 7); cx.stroke();
    for (let i = 0; i < 48; i++) { const t = (i / 48) * Math.PI * 2, q = i % 4 ? 5 : 12; cx.beginPath(); cx.moveTo(mx + Math.cos(t) * (r + 5), my + Math.sin(t) * (r + 5)); cx.lineTo(mx + Math.cos(t) * (r + 5 + q), my + Math.sin(t) * (r + 5 + q)); cx.stroke(); }
    E.tex.dirty = true;
  }

  // ---------- Chips ----------
  // Farben nach Casino-Brauch: 50 rot, 100 schwarz, 500 violett, 1.000 orange
  const DEN = {
    50: { body: "#b5142d", dark: "#6a0716", spot: "#f6ead2", spot2: "#1f3f8a", ink: "#8d0f22" },
    100: { body: "#25222a", dark: "#0b0a0d", spot: "#f6ead2", spot2: "#0f8a5a", ink: "#1b191f" },
    500: { body: "#5d2c96", dark: "#2f1254", spot: "#f6ead2", spot2: "#f0b429", ink: "#47207a" },
    1000: { body: "#e08a17", dark: "#8c4c05", spot: "#f6ead2", spot2: "#74132a", ink: "#a65a05" },
  };
  const ORDER = [1000, 500, 100, 50];
  const TILT = 0.54; // so schräg schaut man auf den liegenden Stapel
  const SPOTS = 6, SW = 0.2; // Randstreifen und ihre halbe Breite im Bogenmaß
  const faces = {};
  let layer, lx, chips = [], pots = { round: [], sel: [] }, was = { round: 0, sel: 0 }, source = null, looping = false, lastT = 0, eng = null;

  // Oberseite einmal groß zeichnen, danach nur noch skalieren
  function face(den) {
    if (faces[den]) return faces[den];
    const D = DEN[den], R = 96, cvs = document.createElement("canvas"), c = cvs.getContext("2d");
    cvs.width = cvs.height = R * 2; c.translate(R, R);
    c.fillStyle = D.body; c.beginPath(); c.arc(0, 0, R, 0, 7); c.fill();
    for (let i = 0; i < SPOTS; i++) {
      const a = (i / SPOTS) * Math.PI * 2;
      const seg = (from, to, r0, col) => { c.fillStyle = col; c.beginPath(); c.arc(0, 0, R, a + from, a + to); c.arc(0, 0, r0, a + to, a + from, true); c.closePath(); c.fill(); };
      seg(-SW, SW, R * 0.7, D.spot); seg(-SW * 0.3, SW * 0.3, R * 0.7, D.spot2);
    }
    // geprägter Ring mit Perlrand
    c.strokeStyle = "rgba(0,0,0,.38)"; c.lineWidth = 3; c.beginPath(); c.arc(0, 0, R * 0.7, 0, 7); c.stroke();
    c.strokeStyle = "rgba(255,255,255,.3)"; c.lineWidth = 2; c.beginPath(); c.arc(0, 0, R * 0.675, 0, 7); c.stroke();
    // Einlage aus Papier
    c.fillStyle = "#fbf3df"; c.beginPath(); c.arc(0, 0, R * 0.64, 0, 7); c.fill();
    c.strokeStyle = D.ink; c.lineWidth = 4; c.beginPath(); c.arc(0, 0, R * 0.59, 0, 7); c.stroke();
    c.fillStyle = D.ink; c.textAlign = "center"; c.textBaseline = "middle";
    c.font = `700 ${den > 999 ? 48 : 64}px "Josefin", sans-serif`; c.fillText(den > 999 ? "1000" : den, 0, 5);
    suit(c, 1, 0, -R * 0.42, 8); suit(c, 0, 0, R * 0.42, 8);
    const g = c.createLinearGradient(-R, -R, R, R); g.addColorStop(0, "rgba(255,255,255,.30)"); g.addColorStop(0.45, "rgba(255,255,255,0)"); g.addColorStop(1, "rgba(0,0,0,.30)");
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, R, 0, 7); c.fill();
    c.strokeStyle = "rgba(255,255,255,.28)"; c.lineWidth = 2.5; c.beginPath(); c.arc(0, 0, R - 2, 0, 7); c.stroke();
    return (faces[den] = cvs);
  }

  // Chip mit sichtbarer Kante. tilt 1 = von oben, 0 = hochkant
  function chip(c, x, y, r, den, rot, tilt) {
    const D = DEN[den], ry = Math.max(0.04, tilt) * r, th = r * 0.37 * Math.sqrt(Math.max(0, 1 - tilt * tilt)) + 0.6;
    c.save(); c.translate(x, y);
    const side = () => { c.beginPath(); c.ellipse(0, 0, r, ry, 0, 0, Math.PI); c.lineTo(-r, -th); c.ellipse(0, -th, r, ry, 0, Math.PI, 0, true); c.closePath(); };
    c.fillStyle = D.body; side(); c.fill();
    for (let i = 0; i < SPOTS; i++) {
      const a = (((i / SPOTS) * Math.PI * 2 + rot) % 6.2832 + 6.2832) % 6.2832;
      for (const [w, col] of [[SW, D.spot], [SW * 0.3, D.spot2]]) {
        const a0 = Math.max(0, a - w), a1 = Math.min(Math.PI, a + w);
        const b0 = a - w > Math.PI && a + w > 6.2832 ? 0 : a0, b1 = a - w > Math.PI && a + w > 6.2832 ? a + w - 6.2832 : a1;
        if (b1 <= b0) continue;
        c.fillStyle = col; c.beginPath(); c.ellipse(0, 0, r, ry, 0, b0, b1); c.lineTo(Math.cos(b1) * r, Math.sin(b1) * ry - th); c.ellipse(0, -th, r, ry, 0, b1, b0, true); c.closePath(); c.fill();
      }
    }
    const g = c.createLinearGradient(-r, 0, r, 0); g.addColorStop(0, "rgba(0,0,0,.62)"); g.addColorStop(0.3, "rgba(255,255,255,.16)"); g.addColorStop(0.55, "rgba(0,0,0,.06)"); g.addColorStop(1, "rgba(0,0,0,.66)");
    c.fillStyle = g; side(); c.fill();
    c.strokeStyle = "rgba(0,0,0,.6)"; c.lineWidth = 0.8; c.beginPath(); c.ellipse(0, 0, r, ry, 0, 0, Math.PI); c.stroke();
    c.translate(0, -th); c.scale(1, ry / r); c.rotate(rot); c.drawImage(face(den), -r, -r, r * 2, r * 2);
    c.restore();
  }
  const clack = (S, at, v) => { if (S.play("chip", { v: v * 0.5, at })) return; S.tone({ f: 3100 + Math.random() * 900, d: 0.035, v: v * 0.16, at }); S.tone({ f: 5200 + Math.random() * 900, d: 0.02, v: v * 0.1, at }); S.noise({ f: 4200, d: 0.018, v: v * 0.3, at }); };

  // Stückelung wie am Tisch: lieber ein ordentlicher Hunderter-Stapel als ein einzelner großer Chip
  function change(v) {
    let n5 = Math.max(0, Math.ceil((v - 950) / 500));
    const out = { 100: 0, 50: 0, 500: 0, 1000: 0 };
    v -= n5 * 500;
    if (n5 > 3) { out[1000] = Math.floor((n5 - 1) / 2); n5 -= out[1000] * 2; }
    out[500] = n5; out[100] = Math.floor(v / 100); out[50] = Math.round((v % 100) / 50);
    return out;
  }
  function potBox(name) {
    const el = document.querySelector(name === "round" ? "#round-pot" : "#sel-pot");
    return el.getBoundingClientRect();
  }
  function go(ch, x, y, r, o) {
    Object.assign(ch, { from: { x: ch.x, y: ch.y, r: ch.r }, to: { x, y, r }, t: -(o.wait || 0), d: eng.calmMotion ? 0.01 : o.d || 0.34, arc: o.arc || 0, turns: o.turns || 0, done: o.done, clack: o.clack || 0 });
    run();
  }
  // Jeder Chip bekommt seinen Platz: eine Säule je Wert
  function arrange(name, o) {
    const list = pots[name], b = potBox(name);
    if (!b.width) return;
    const cols = ORDER.filter((d) => list.some((c) => c.den === d));
    const r = Math.min(21, b.height * 0.27, b.width / (Math.max(3, cols.length) * 2.06)), full = r * 0.37 * Math.sqrt(1 - TILT * TILT) + 0.6;
    let wait = 0;
    cols.forEach((den, k) => {
      const col = list.filter((c) => c.den === den), lift = Math.min(full, (b.height - r * TILT * 2 - 3) / col.length);
      const x = b.left + r + 2 + k * r * 2.05;
      col.forEach((c, i) => {
        const tx = x + c.j, ty = b.bottom - r * TILT - 2 - i * lift;
        c.z = k * 100 + i;
        if (c.to && Math.hypot(c.to.x - tx, c.to.y - ty) < 0.5 && c.to.r === r) return;
        const fresh = c.fresh; c.fresh = false;
        go(c, tx, ty, r, { wait: fresh || o.slide ? wait : 0, arc: fresh ? 46 : o.slide ? 22 : 0, turns: fresh ? 1 : 0, clack: fresh || o.slide ? 0.7 : 0, d: fresh ? 0.36 : 0.26 });
        if (fresh || o.slide) wait += 0.04;
      });
    });
  }
  function setPot(name, value) {
    const want = change(value), list = pots[name];
    for (const den of ORDER) {
      const have = list.filter((c) => c.den === den);
      for (let i = have.length; i > want[den]; i--) { const c = have[i - 1]; list.splice(list.indexOf(c), 1); go(c, c.x, c.y + 16, c.r * 0.5, { d: 0.16, done: true }); c.fade = true; }
      for (let i = have.length; i < want[den]; i++) {
        const s = source || { x: potBox(name).left + 24, y: potBox(name).top - 30 };
        const c = { den, x: s.x + (Math.random() - 0.5) * 24, y: s.y + (Math.random() - 0.5) * 14, r: 19, rot: Math.random() * 6.28, j: (Math.random() - 0.5) * 1.6, fresh: true, z: 0 };
        list.push(c); chips.push(c);
      }
    }
    was[name] = value;
  }
  function points(E, round, sel) {
    if (round === was.round && sel === was.sel) return;
    let slide = false;
    if (was.sel && !sel && round === was.round + was.sel) { // rausgelegt: Auswahl wandert auf den Rundenstapel
      pots.round.push(...pots.sel); pots.sel = []; was.sel = 0; slide = true;
    }
    setPot("round", round); setPot("sel", sel);
    arrange("round", { slide }); arrange("sel", {});
    source = null;
  }
  function run() {
    if (looping) return;
    looping = true; layer.style.visibility = "visible";
    requestAnimationFrame((t) => { lastT = t - 16; paint(t); });
  }
  function paint(now) {
    const dt = Math.min(0.05, Math.max(0, (now - lastT) / 1000)); lastT = now;
    const k = Math.min(2, window.devicePixelRatio || 1), W = Math.round(innerWidth * k), Hh = Math.round(innerHeight * k);
    if (layer.width !== W || layer.height !== Hh) { layer.width = W; layer.height = Hh; }
    lx.setTransform(1, 0, 0, 1, 0, 0); lx.clearRect(0, 0, W, Hh); lx.setTransform(k, 0, 0, k, 0, 0);
    let busy = false;
    chips.sort((a, b) => (a.t < a.d ? 1 : 0) - (b.t < b.d ? 1 : 0) || a.z - b.z);
    // weicher Schatten unter den Stapeln
    chips.forEach((c) => { if (c.t >= c.d && c.z % 100 === 0 && !c.swept) { lx.fillStyle = "rgba(0,0,0,.4)"; lx.beginPath(); lx.ellipse(c.x + 3, c.y + 3, c.r * 1.08, c.r * TILT * 1.15, 0, 0, 7); lx.fill(); } });
    chips = chips.filter((c) => {
      let tilt = TILT, rot = c.rot, alpha = 1;
      if (c.t < c.d) {
        busy = true; c.t += dt;
        const q = Math.min(1, Math.max(0, c.t / c.d)), e = q < 0.5 ? 2 * q * q : 1 - Math.pow(-2 * q + 2, 2) / 2;
        c.x = c.from.x + (c.to.x - c.from.x) * e; c.y = c.from.y + (c.to.y - c.from.y) * e - Math.sin(q * Math.PI) * c.arc; c.r = c.from.r + (c.to.r - c.from.r) * e;
        if (c.turns) { tilt = Math.abs(Math.cos(Math.acos(TILT) + q * Math.PI * c.turns)); rot += q * 5; if (q >= 1) c.rot = rot; }
        if (c.fade) alpha = 1 - q;
        if (c.t < 0 && c.fresh !== undefined && c.from.r === 19 && c.arc === 46) return true; // noch nicht losgeflogen
        if (q >= 1) { if (c.clack) clack(eng.snd, 0, c.clack); if (c.done) { if (typeof c.done === "function") c.done(); return false; } }
      }
      if (c.swept) {
        busy = true;
        if (!sweep) return false;
        if (sweep.t > 0.9 && sweep.py !== undefined) c.y = Math.min(c.y, sweep.py - 6 - c.off);
        alpha = Math.min(1, Math.max(0, (c.y - sweep.clip - 4) / 26));
        if (alpha <= 0 && c.t >= c.d) return false;
      }
      lx.globalAlpha = alpha; chip(lx, c.x, c.y, c.r, c.den, rot, tilt); lx.globalAlpha = 1;
      return true;
    });
    if (busy) requestAnimationFrame(paint);
    else { looping = false; if (!chips.length) layer.style.visibility = "hidden"; }
  }
  function cashIn(E, pts) {
    const all = [...pots.round, ...pots.sel].sort((a, b) => b.z - a.z), g = document.getElementById("gauge").getBoundingClientRect(), n = all.length;
    const p = parseFloat(document.getElementById("active-player").style.getPropertyValue("--p")) || 0, end = p * 10, start = Math.max(0, end - pts / 1000);
    const score = document.querySelector("#active-player .score"), gap = Math.min(0.055, 0.5 / Math.max(1, n));
    all.forEach((c, i) => {
      // jeder Chip landet in dem Fach, das er füllt
      const slot = Math.min(9.99, start + ((i + 0.5) / n) * (end - start)), x = g.left + 5 + (Math.floor(slot) + 0.5) * ((g.width - 10) / 10);
      go(c, x, g.bottom - 6 - (slot % 1) * (g.height - 14), 14, { wait: i * gap, d: 0.5, arc: 34, turns: 2, clack: 0.9, done: () => { score.classList.remove("bump"); void score.offsetWidth; score.classList.add("bump"); } });
      c.fresh = undefined;
    });
    pots = { round: [], sel: [] }; was = { round: 0, sel: 0 };
  }
  function clearChips() { chips = []; pots = { round: [], sel: [] }; was = { round: 0, sel: 0 }; source = null; if (layer) run(); }

  // Rack: Chips stehen auf der Kante, zehn pro Fach
  function rackTexture(den) {
    const D = DEN[den], c0 = document.createElement("canvas"), c = c0.getContext("2d"), w = 90, h = 13;
    c0.width = w; c0.height = h * 10;
    for (let i = 0; i < 10; i++) {
      const y = i * h, off = ((i * 37 + den) % 50) - 25;
      c.fillStyle = D.body; c.fillRect(0, y, w, h);
      for (const m of [-46, 0, 46]) { c.fillStyle = D.spot; c.fillRect(w / 2 + m + off - 11, y, 22, h); c.fillStyle = D.spot2; c.fillRect(w / 2 + m + off - 4, y, 8, h); }
      c.fillStyle = "rgba(255,255,255,.28)"; c.fillRect(0, y + 1.5, w, 2); c.fillStyle = "rgba(0,0,0,.62)"; c.fillRect(0, y + h - 2.6, w, 2.6);
    }
    const g = c.createLinearGradient(0, 0, w, 0); g.addColorStop(0, "rgba(0,0,0,.78)"); g.addColorStop(0.28, "rgba(0,0,0,.08)"); g.addColorStop(0.45, "rgba(255,255,255,.2)"); g.addColorStop(0.7, "rgba(0,0,0,.1)"); g.addColorStop(1, "rgba(0,0,0,.8)");
    c.fillStyle = g; c.fillRect(0, 0, w, h * 10);
    return `url(${c0.toDataURL()})`;
  }

  window.MackeSkin = {
    klang: {"chip": [[0, 0.12], [0.14, 0.07], [0.23, 0.08]], "floor": [[0.33, 0.09], [0.44, 0.15], [0.61, 0.13], [0.76, 0.09]], "die": [[0.87, 0.07], [0.96, 0.05], [1.03, 0.07]], "rake": [[1.12, 1.3]], "bank": [[2.44, 1.2]], "win": [[3.66, 2.6]], "macke": [[6.28, 1.7]]},
    gauge: Array.from({ length: 10 }, (_, i) => `<i style="--n:${i}"><u></u><b></b></i>`).join(""),
    radius: 0.032,
    physRadius: 0.09,
    lift: 0.45,
    phys: { g: 46, e: 0.36, mu: 0.42, throw: 14.5, up: 2.5, spin: 19, spinDrag: 2, drag: 0.7, speed: 1.05 },
    colors: [[0.9, 0.012, 0.03]],
    glsl: `
uniform sampler2D uTex;
const vec3 L=vec3(-.30,.90,-.32);
vec3 outc(vec3 c){ c=c*(2.51*c+.03)/(c*(2.43*c+.59)+.14); return pow(clamp(c,0.,1.),vec3(1./2.2)); }
vec3 acryl(int i){ return mix(uCol[i],vec3(1.,.34,.008),clamp(uSt[i].x,0.,1.)); }
float pool(vec3 p){ vec2 q=(p.xz-uArena.xy)/vec2(3.7,4.3); float d=length(q); return mix(.07,1.,smoothstep(1.5,.05,d))*(1.-.45*uMood); }
vec3 cloth(vec3 p, float ink){
  float f=noise(p.xz*vec2(95.,38.))*.5+noise(p.xz*vec2(33.,88.)+7.)*.5;
  vec3 c=vec3(.006,.088,.042)*(.72+.56*f); c=mix(c,vec3(.58,.42,.19)*(.62+.6*f),ink*.62);
  return c*pool(p)*1.55; }
vec3 lightOn(vec3 p, int skip){ vec3 l=vec3(1.);
  for(int i=0;i<6;i++){ if(i==skip) continue; vec2 c=uPos[i].xz-p.xz-L.xz/L.y*uPos[i].y; float t0,t1; vec3 o;
    if(dot(c,c)<2.6&&hitBox(i,p+vec3(0,.001,0),L,t0,t1,o)){ float len=t1-max(t0,0.); float core=smoothstep(.5,1.05,len);
      // rotes Licht fällt durch das Acryl auf den Filz
      l*=mix(vec3(1.),mix(vec3(dot(acryl(i),vec3(.5))),acryl(i),.75)*(.10+.22*core)+.04,smoothstep(0.,.5,len)); }
    vec2 k=uPos[i].xz-p.xz; if(dot(k,k)<4.){ float d=boxDist(i,p); l*=1.-.55*exp(-d*6./uSt[i].z); l+=acryl(i)*.16*exp(-d*3.)*uSt[i].z; } }
  return l; }
vec3 lamp(vec3 d){ vec3 c=mix(vec3(.03,.012,.01),vec3(.10,.07,.05),smoothstep(0.,1.,d.y)); vec2 q=d.xz/max(d.y,.08)+vec2(.06,.44);
  // Billardlampe: drei Schirme nebeneinander
  float s=0.; for(int i=-1;i<=1;i++){ s+=smoothstep(.034,.022,length((q-vec2(float(i)*.105-.02,.03))*vec2(1.,.8))); }
  float far=smoothstep(.9,1.4,length(q))*smoothstep(3.6,1.4,length(q));
  return c+vec3(1.,.86,.62)*(s*1.15+far*.32); }
vec3 shadeFloor(vec3 p, vec3 v, vec2 scr){ float ink=texture(uTex,scr).r; return outc(cloth(p,ink)*lightOn(p,-1)); }
vec3 shadeDie(int id, vec3 o, vec3 on, vec3 w, vec3 n, vec3 v, mat3 nm, mat3 m){
  vec3 col=acryl(id); vec3 f=face(o); vec3 pp=pip(f); const float R=.185; float aa=min(fwidth(pp.z),.05);
  float mk=smoothstep(R+aa,R-aa,pp.z);
  vec3 rd=refract(v,n,1./1.49); float t0,t1; vec3 oi; float t=.9; vec3 ow=w+rd*.01;
  if(hitBox(id,ow,rd,t0,t1,oi)) t=max(t1,.05);
  vec3 ex=ow+rd*t; vec3 oe=clamp(uInv[id]*(ex-uPos[id]),-H,H); vec3 fe=face(oe); vec3 wn=normalize(nm*(abs(fe.z-1.)<.5?vec3(0,1,0):abs(fe.z-6.)<.5?vec3(0,-1,0):abs(fe.z-2.)<.5?vec3(1,0,0):abs(fe.z-5.)<.5?vec3(-1,0,0):abs(fe.z-3.)<.5?vec3(0,0,1):vec3(0,0,-1)));
  float len=t/uSt[id].z;
  // Rückwände: jede Fläche fängt anders Licht, dazu die Augen der Gegenseite
  float wall=wn.y<-.6?.46:.62+.42*dot(wn,normalize(vec3(-.5,.1,-.8)));
  vec2 e2=1.-abs(fe.xy); float seam=smoothstep(.09,.0,min(e2.x,e2.y));
  vec3 pb=pip(fe); float bp=smoothstep(R+.03,R-.03,pb.z);
  vec3 absb=exp(-(1.-col)*1.7*len);
  vec3 inner=vec3(1.)*(wall+.55*seam); inner*=1.-.10*bp;
  vec3 c=inner*absb*mix(vec3(1.),col,.75)*.86+col*.09;
  // Fast deckend: nur knapp unter der Oberfläche schimmert noch Tiefe
  vec3 solid=col*(.20+.62*max(dot(n,L),0.)+.10*max(n.y,0.))*(.92+.10*noise(o.xz*5.+o.y*4.))+vec3(.012,0.,0.);
  float rimv=pow(1.-max(dot(-v,n),0.),2.); c=mix(c,solid,.72-.25*rimv);
  c*=.62+.38*pool(w);
  float dif=max(dot(n,L),0.);
  c=mix(c,vec3(1.,.96,.88)*(.42+.72*dif),mk);
  vec3 r=reflect(v,n); float fre=.05+.95*pow(1.-max(dot(-v,n),0.),5.);
  vec3 rc=r.y>0.?lamp(r):cloth(w-r*(w.y/r.y),0.)*.8; c+=rc*fre*1.25;
  // scharfe, polierte Kante
  vec3 ax=abs(on); float edge=1.-smoothstep(.80,.985,max(max(ax.x,ax.y),ax.z)); c+=mix(col,vec3(1.,.8,.7),.45)*edge*(.35+.7*max(n.y,0.));
  return outc(c); }
vec3 hullColor(){ return vec3(0.); }`,

    init(E) {
      eng = E;
      layer = document.createElement("canvas"); layer.id = "chips"; layer.setAttribute("aria-hidden", "true");
      document.body.appendChild(layer); lx = layer.getContext("2d");
      [["round-score", "round-pot"], ["selection-score", "sel-pot"]].forEach(([n, id]) => document.getElementById(n).parentNode.insertAdjacentHTML("afterbegin", `<span id="${id}" class="pot"></span>`));
      ORDER.forEach((d) => document.documentElement.style.setProperty(`--rack-${d}`, rackTexture(d)));
      cv = document.createElement("canvas"); cx = cv.getContext("2d");
      // Glühbirnen rund um das Schild, zwei Reihen im Wechsel
      document.querySelectorAll(".title").forEach((el) => {
        el.insertAdjacentHTML("afterbegin", '<svg class="bulbs" aria-hidden="true">' + [0, 1].map((k) => `<rect class="glow r${k}" pathLength="96" stroke-dasharray="0 4" stroke-dashoffset="${k * 2}"/><rect class="r${k}" pathLength="96" stroke-dasharray="0 4" stroke-dashoffset="${k * 2}"/>`).join("") + "</svg>");
      });
      cv.width = cv.height = 2; E.tex = { canvas: cv, dirty: true };
    },
    onStage(E, st) {
      print(E, st);
      if (st.maxDie) clearChips(); // Start- und Siegerbild
      else { arrange("round", {}); arrange("sel", {}); }
    },
    onPoints: points,
    onNewGame() { sweep = null; clearChips(); },
    onImpact(ev, E) {
      const v = Math.min(1, ev.j / 8), S = E.snd;
      if (S.hit(ev.kind === "die" ? "die" : "floor", { v: 0.06 + v * 0.75 })) { if (ev.j > 4) E.shake(v * 0.25); return; }
      if (ev.kind === "floor") { S.noise({ f: 420, d: 0.05, v: v * 0.9, type: "lowpass" }); S.tone({ f: 190, f2: 90, d: 0.06, v: v * 0.4 }); }
      S.tone({ f: (ev.kind === "floor" ? 1500 : 2500) + Math.random() * 600, d: 0.03, v: v * (ev.kind === "floor" ? 0.1 : 0.28), type: "triangle" });
      S.noise({ f: 3000, d: 0.014, v: v * 0.35 });
      if (ev.j > 4) E.shake(v * 0.25);
    },
    onSelect(E, on, i) {
      if (!E.snd.play("die", { v: 0.25, rate: on ? 1.2 : 0.9 })) E.snd.tone({ f: on ? 1500 : 1000, d: 0.04, v: 0.12, type: "triangle" });
      const p = E.toPx(E.dice[i].p); source = on ? { x: p[0], y: p[1] } : null;
    },
    onRoll(E) { E.moodT = 0; [0, 0.05, 0.1, 0.15].forEach((at) => E.snd.play("die", { v: 0.22, at }) || E.snd.tone({ f: 1900 + Math.random() * 700, d: 0.025, v: 0.1, at, type: "triangle" })); },
    onTurn(E) { sweep = null; was = { round: 0, sel: 0 }; E.moodT = 0; E.dice.forEach((d) => { d.goal = ""; }); },
    bankDelay: 480,
    onBank(E, pts) {
      cashIn(E, pts);
      if (!E.snd.play("bank", { v: 0.35, rate: 1, at: 0.45 })) [0, 0.1, 0.2].forEach((at, i) => E.snd.tone({ f: [784, 988, 1175][i], d: 0.35, v: 0.09, at: 0.45 + at }));
    },
    onAllSix(E) { [0, 0.07, 0.14, 0.21].forEach((at, i) => E.snd.tone({ f: [659, 784, 988, 1319][i], d: 0.3, v: 0.12, at })); },
    onMacke(E, view) {
      E.moodT = 1;
      const b = E.bounds, ids = E.dice.filter((d, i) => !view.frozen.has(i));
      const low = Math.max(...ids.map((d) => d.p[2])) + 0.75;
      sweep = { t: 0, ids, low, top: b.z0 - 3.4, z: b.z0 - 3.4, sound: false, cx: (b.x0 + b.x1) / 2, clip: E.toPx([0, 0, b.z0])[1] - 10 };
      if (!E.snd.play("macke", { v: 0.45, rate: 1 })) [0, 0.18].forEach((at, i) => E.snd.tone({ f: [233, 175][i], d: 0.5, v: 0.22, at, type: "triangle" }));
      const mid = E.toPx([sweep.cx, 0, (b.z0 + b.z1) / 2]), size = Math.min(84, E.W * 0.19);
      E.addPart({
        t: -1.15, life: 2.6, x: mid[0], y: mid[1],
        draw(c, p, k) {
          const t = k * 2.6, a = Math.min(1, t * 5) * Math.min(1, (1 - k) * 5);
          c.globalAlpha = a; c.translate(p.x, p.y + 10 * (1 - Math.min(1, t * 5)));
          c.font = `400 ${size}px "Limelight"`; c.textAlign = "center"; c.textBaseline = "middle";
          c.shadowColor = "rgba(0,0,0,.7)"; c.shadowBlur = 14; c.shadowOffsetY = 4;
          const g = c.createLinearGradient(0, -size / 2, 0, size / 2); g.addColorStop(0, "#fff3c9"); g.addColorStop(0.5, "#e2ad49"); g.addColorStop(1, "#a86a18");
          c.fillStyle = g; c.fillText("Macke!", 0, 0);
        },
      });
      E.addPart({ life: 1.75, draw(c) { if (sweep) drawRake(c, E, sweep); } });
      // Die Chips der Runde rutschen vor den Rechen und gehen mit
      const line = E.toPx([0, 0.1, low - 0.2])[1], pile = [...pots.round, ...pots.sel];
      pile.forEach((c, i) => {
        c.swept = true; c.off = Math.random() * 16; c.fresh = undefined;
        go(c, mid[0] + ((i + 0.5) / pile.length - 0.5) * Math.min(230, 40 + pile.length * 22), line - c.off, 19, { wait: 0.3 + i * 0.02, d: 0.4, arc: 20, clack: 0.5 });
      });
      pots = { round: [], sel: [] };
      if (navigator.vibrate) navigator.vibrate([60]);
      E.wake();
    },
    tick(dt, E) {
      if (!sweep) return false;
      const s = sweep, io = (k) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);
      s.t += dt; s.py = undefined;
      const k1 = Math.min(1, Math.max(0, (s.t - 0.4) / 0.38)), k2 = Math.min(1, Math.max(0, (s.t - 0.88) / 0.62));
      s.lift = Math.sin(k1 * Math.PI) * 0.5 * (k2 > 0 ? 0 : 1);
      s.z = k2 > 0 ? s.low + (s.top - 1.5 - s.low) * io(k2) : s.top + (s.low - s.top) * (1 - Math.pow(1 - k1, 3));
      if (k2 > 0) {
        s.py = E.toPx([s.cx, 0.12, s.z])[1];
        if (!s.sound) { s.sound = true; if (!E.snd.play("rake", { v: 0.6, rate: 1.15 })) E.snd.noise({ f: 700, f2: 1500, d: 0.55, v: 0.35, q: 0.7, p: 0.6 }); for (let i = 0; i < 5; i++) clack(E.snd, 0.05 + i * 0.07, 0.6); }
        s.ids.forEach((d) => { const z = s.z - 0.62; if (d.p[2] > z) { d.p[2] = z; d.goal = ""; } });
      }
      return s.t < 1.75;
    },
    onWin(E) {
      for (let i = 0; i < 46; i++) {
        const den = ORDER[i % 4], sp = (Math.random() - 0.5) * 14, r = 15 + Math.random() * 11;
        E.addPart({ t: -i * 0.06, x: Math.random() * E.W, y: -30, vx: (Math.random() - 0.5) * 60, vy: 90 + Math.random() * 120, g: 420, life: 2.1,
          draw(c, p, k) { chip(c, p.x, p.y, r, den, k * sp, Math.abs(Math.cos(k * sp + i))); } });
        if (i % 3 === 0) clack(E.snd, 0.6 + i * 0.06, 0.8);
      }
      if (!E.snd.play("win", { v: 0.55, rate: 1 })) [0, 0.12, 0.24, 0.36, 0.6].forEach((at, i) => E.snd.tone({ f: [523, 659, 784, 1047, 1319][i], d: 0.5, v: 0.14, at, type: "triangle" }));
    },
  };

  // Croupier-Rechen aus Holz mit Messingbeschlag
  function drawRake(c, E, s) {
    if (s.t < 0.4) return;
    const p = E.toPx([s.cx, 0.12 + s.lift, s.z]), u = p[2], w = Math.min(E.W * 0.9, u * 4.9), h = u * 0.2, x = p[0], y = p[1];
    c.beginPath(); c.rect(0, s.clip, E.W, E.Hh); c.clip();
    c.shadowColor = "rgba(0,0,0,.6)"; c.shadowBlur = 12; c.shadowOffsetX = 5; c.shadowOffsetY = 9 + s.lift * 24;
    let g = c.createLinearGradient(x - 6, 0, x + 6, 0); g.addColorStop(0, "#5a2c12"); g.addColorStop(0.4, "#b97438"); g.addColorStop(1, "#4a210c");
    c.fillStyle = g; c.fillRect(x - 5, -20, 10, y + 20);
    g = c.createLinearGradient(0, y - h / 2, 0, y + h / 2); g.addColorStop(0, "#c98546"); g.addColorStop(0.35, "#8a4a20"); g.addColorStop(1, "#43200d");
    c.fillStyle = g; c.beginPath(); c.roundRect(x - w / 2, y - h / 2, w, h, 5); c.fill();
    c.shadowColor = "transparent"; c.fillStyle = BRASS;
    c.beginPath(); c.roundRect(x - 15, y - h / 2 - 9, 30, h + 9, 4); c.fill();
    c.fillRect(x - w / 2, y - h / 2, 8, h); c.fillRect(x + w / 2 - 8, y - h / 2, 8, h);
  }
})();
