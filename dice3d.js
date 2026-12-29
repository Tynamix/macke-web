/* Würfel-Engine für Macke: Starrkörper-Physik + WebGL2, ohne Bibliotheken.
 * Der Wurf wird komplett vorausberechnet, danach wird der Würfel so gedreht,
 * dass die vom Spiel ausgewürfelte Zahl oben liegt. Das Spiel bestimmt also die
 * Augen, die Physik nur den Weg dorthin. */
(function () {
  "use strict";

  const H = 0.5; // halbe Kantenlänge
  const N = 6;
  const TILT = 0.4; // Kameraneigung aus der Senkrechten
  const FOV = Math.tan(0.24);

  // ---------- Mathe ----------
  const qmul = (a, b) => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
  const qnorm = (q) => {
    const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
    return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
  };
  const qaxis = (x, y, z, a) => {
    const s = Math.sin(a / 2);
    return [x * s, y * s, z * s, Math.cos(a / 2)];
  };
  const qslerp = (a, b, t) => {
    let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
    const s = d < 0 ? -1 : 1;
    d = Math.min(1, Math.abs(d));
    const th = Math.acos(d);
    if (th < 1e-3) return qnorm(a.map((v, i) => v + (s * b[i] - v) * t));
    const k0 = Math.sin((1 - t) * th) / Math.sin(th);
    const k1 = (s * Math.sin(t * th)) / Math.sin(th);
    return a.map((v, i) => v * k0 + b[i] * k1);
  };
  // Matrizen spaltenweise: m[0..2] = Bild der x-Achse usw.
  const q2m = (q) => {
    const [x, y, z, w] = q;
    return [
      1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w),
      2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w),
      2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y),
    ];
  };
  const mmul = (a, b) => {
    const o = new Array(9);
    for (let c = 0; c < 3; c++)
      for (let r = 0; r < 3; r++)
        o[c * 3 + r] = a[r] * b[c * 3] + a[3 + r] * b[c * 3 + 1] + a[6 + r] * b[c * 3 + 2];
    return o;
  };
  const minv = (m) => {
    const [a, b, c, d, e, f, g, h, i] = m;
    const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g;
    const k = 1 / (a * A + b * B + c * C);
    return [
      A * k, (c * h - b * i) * k, (b * f - c * e) * k,
      B * k, (a * i - c * g) * k, (c * d - a * f) * k,
      C * k, (b * g - a * h) * k, (a * e - b * d) * k,
    ];
  };
  const mv = (m, v) => [
    m[0] * v[0] + m[3] * v[1] + m[6] * v[2],
    m[1] * v[0] + m[4] * v[1] + m[7] * v[2],
    m[2] * v[0] + m[5] * v[1] + m[8] * v[2],
  ];
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // Augen auf Körperachsen, gegenüberliegende Seiten ergeben 7
  const AXIS = { 1: [0, 1, 0], 6: [0, -1, 0], 2: [1, 0, 0], 5: [-1, 0, 0], 3: [0, 0, 1], 4: [0, 0, -1] };

  // Würfelsymmetrie, die Achse a auf Achse b dreht
  function cubeRot(a, b) {
    const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    if (d > 0.9) return [0, 0, 0, 1];
    if (d < -0.9) return a[1] ? [1, 0, 0, 0] : [0, 1, 0, 0];
    const c = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    return qaxis(c[0], c[1], c[2], Math.PI / 2);
  }
  const orient = (value, yaw) => qmul(qaxis(0, 1, 0, yaw), cubeRot(AXIS[value], [0, 1, 0]));

  // ---------- Physik ----------
  const CORNERS = [];
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) CORNERS.push([x, y, z]);

  function simulate(n, B, P, R, dir) {
    const rnd = Math.random;
    const dt = 1 / 180, inv = 6, cr = H - R;
    const cx = (B.x0 + B.x1) / 2;
    const bs = [];
    for (let i = 0; i < n; i++) {
      const row = Math.floor(i / 3), inRow = Math.min(3, n - row * 3);
      const c = (i % 3) - (inRow - 1) / 2;
      bs.push({
        p: [cx + c * 1.3 - dir * 1.2, 1 + rnd() * 0.8 + row * 0.9, B.z1 + 1.3 + row * 1.4],
        v: [(rnd() - 0.5) * 4 + dir * P.throw * 0.5 - c * 0.8, P.up * (0.5 + rnd() * 0.7), -P.throw * (0.8 + rnd() * 0.35)],
        w: [-P.spin * (0.5 + rnd()), (rnd() - 0.5) * P.spin, (rnd() - 0.5) * P.spin],
        q: qnorm([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]),
        in: false, last: -1, m: null,
      });
    }
    const frames = [], events = [];
    let t = 0, still = 0;

    function hit(a, b, rx, ry, rz, nx, ny, nz, pen, sx, sy, sz, i) {
      // Kontaktgeschwindigkeit
      let vx = a.v[0] + a.w[1] * rz - a.w[2] * ry, vy = a.v[1] + a.w[2] * rx - a.w[0] * rz, vz = a.v[2] + a.w[0] * ry - a.w[1] * rx;
      if (b) {
        vx -= b.v[0] + b.w[1] * sz - b.w[2] * sy; vy -= b.v[1] + b.w[2] * sx - b.w[0] * sz; vz -= b.v[2] + b.w[0] * sy - b.w[1] * sx;
      }
      const share = b ? 0.5 : 1, push = pen * 0.7 * share;
      a.p[0] += nx * push; a.p[1] += ny * push; a.p[2] += nz * push;
      if (b) { b.p[0] -= nx * push; b.p[1] -= ny * push; b.p[2] -= nz * push; }
      const vn = vx * nx + vy * ny + vz * nz;
      if (vn >= 0) return;
      const term = (x, y, z, dx, dy, dz) => {
        const cxx = y * dz - z * dy, cyy = z * dx - x * dz, czz = x * dy - y * dx;
        return cxx * cxx + cyy * cyy + czz * czz;
      };
      const imp = (o, x, y, z, jx, jy, jz, s) => {
        o.v[0] += jx * s; o.v[1] += jy * s; o.v[2] += jz * s;
        o.w[0] += (y * jz - z * jy) * inv * s; o.w[1] += (z * jx - x * jz) * inv * s; o.w[2] += (x * jy - y * jx) * inv * s;
      };
      const e = vn < -1.4 ? P.e : 0;
      const kn = 1 + inv * term(rx, ry, rz, nx, ny, nz) + (b ? 1 + inv * term(sx, sy, sz, nx, ny, nz) : 0);
      const j = (-(1 + e) * vn) / kn;
      imp(a, rx, ry, rz, nx * j, ny * j, nz * j, 1);
      if (b) imp(b, sx, sy, sz, nx * j, ny * j, nz * j, -1);
      let tx = vx - vn * nx, ty = vy - vn * ny, tz = vz - vn * nz;
      const tl = Math.hypot(tx, ty, tz);
      if (tl > 1e-4) {
        tx /= tl; ty /= tl; tz /= tl;
        const kt = 1 + inv * term(rx, ry, rz, tx, ty, tz) + (b ? 1 + inv * term(sx, sy, sz, tx, ty, tz) : 0);
        const jt = -Math.min(P.mu * j, tl / kt);
        imp(a, rx, ry, rz, tx * jt, ty * jt, tz * jt, 1);
        if (b) imp(b, sx, sy, sz, tx * jt, ty * jt, tz * jt, -1);
      }
      if (j > 1.1 && t - a.last > 0.05) {
        a.last = t;
        events.push({ t, die: i, j, x: a.p[0] + rx, y: a.p[1] + ry, z: a.p[2] + rz, kind: b ? "die" : ny > 0.5 ? "floor" : "wall" });
      }
    }

    function dieVsDie(a, b, i) {
      const m = b.m;
      for (const c of CORNERS) {
        const r = mv(a.m, [c[0] * cr, c[1] * cr, c[2] * cr]);
        const d = [a.p[0] + r[0] - b.p[0], a.p[1] + r[1] - b.p[1], a.p[2] + r[2] - b.p[2]];
        const l = [
          d[0] * m[0] + d[1] * m[1] + d[2] * m[2],
          d[0] * m[3] + d[1] * m[4] + d[2] * m[5],
          d[0] * m[6] + d[1] * m[7] + d[2] * m[8],
        ];
        const k = [clamp(l[0], -cr, cr), clamp(l[1], -cr, cr), clamp(l[2], -cr, cr)];
        let nl = [l[0] - k[0], l[1] - k[1], l[2] - k[2]];
        let dist = Math.hypot(nl[0], nl[1], nl[2]);
        if (dist > 2 * R) continue;
        let pen;
        if (dist < 1e-5) {
          const g = [cr - Math.abs(l[0]), cr - Math.abs(l[1]), cr - Math.abs(l[2])];
          const ax = g[0] < g[1] ? (g[0] < g[2] ? 0 : 2) : g[1] < g[2] ? 1 : 2;
          nl = [0, 0, 0]; nl[ax] = Math.sign(l[ax]) || 1; pen = g[ax] + 2 * R;
        } else { nl = nl.map((v) => v / dist); pen = 2 * R - dist; }
        const n = mv(m, nl);
        const rx = r[0] - n[0] * R, ry = r[1] - n[1] * R, rz = r[2] - n[2] * R;
        hit(a, b, rx, ry, rz, n[0], n[1], n[2], Math.min(pen, 0.12), a.p[0] + rx - b.p[0], a.p[1] + ry - b.p[1], a.p[2] + rz - b.p[2], i);
      }
    }

    for (let s = 0; t < 2.6; s++) {
      if (s % 3 === 0) frames.push(bs.map((b) => ({ p: b.p.slice(), q: b.q.slice() })));
      let calm = true;
      for (const b of bs) {
        b.v[1] -= P.g * dt;
        const dv = 1 - P.drag * dt, dw = 1 - P.spinDrag * dt;
        for (let k = 0; k < 3; k++) { b.v[k] *= dv; b.w[k] *= dw; b.p[k] += b.v[k] * dt; }
        const wq = qmul([b.w[0], b.w[1], b.w[2], 0], b.q);
        b.q = qnorm(b.q.map((v, k) => v + wq[k] * 0.5 * dt));
        b.m = q2m(b.q);
        if (b.p[2] < B.z1 - 0.8) b.in = true;
      }
      for (let i = 0; i < n; i++) {
        const a = bs[i];
        for (const c of CORNERS) {
          const r = mv(a.m, [c[0] * cr, c[1] * cr, c[2] * cr]);
          const x = a.p[0] + r[0], y = a.p[1] + r[1], z = a.p[2] + r[2];
          if (y < R) hit(a, null, r[0], r[1] - R, r[2], 0, 1, 0, R - y, 0, 0, 0, i);
          if (x < B.x0 + R) hit(a, null, r[0] - R, r[1], r[2], 1, 0, 0, B.x0 + R - x, 0, 0, 0, i);
          if (x > B.x1 - R) hit(a, null, r[0] + R, r[1], r[2], -1, 0, 0, x - B.x1 + R, 0, 0, 0, i);
          if (z < B.z0 + R) hit(a, null, r[0], r[1], r[2] - R, 0, 0, 1, B.z0 + R - z, 0, 0, 0, i);
          if (a.in && z > B.z1 - R) hit(a, null, r[0], r[1], r[2] + R, 0, 0, -1, z - B.z1 + R, 0, 0, 0, i);
        }
        for (let k = 0; k < n; k++) {
          if (k === i) continue;
          const b = bs[k];
          if ((a.p[0] - b.p[0]) ** 2 + (a.p[1] - b.p[1]) ** 2 + (a.p[2] - b.p[2]) ** 2 < 3) dieVsDie(a, b, i);
        }
      }
      for (const b of bs) {
        const e = b.v[0] ** 2 + b.v[1] ** 2 + b.v[2] ** 2 + (b.w[0] ** 2 + b.w[1] ** 2 + b.w[2] ** 2) * 0.2;
        if (e > 0.25 || !b.in) calm = false;
      }
      t += dt;
      still = calm ? still + dt : 0;
      if (still > 0.05) break;
    }
    let bad = 0;
    for (const b of bs) {
      const up = Math.max(Math.abs(b.m[1]), Math.abs(b.m[4]), Math.abs(b.m[7]));
      if (up < 0.985 || b.p[1] > 0.62 || !b.in) bad++;
    }
    return { frames, events, bad, T: (frames.length - 1) / 60 };
  }

  // ---------- Geometrie ----------
  function roundedBox(R) {
    const c = [-H];
    const S = 5;
    for (let i = 1; i <= S; i++) c.push(-H + R * (i / S));
    for (let i = 1; i < 6; i++) c.push(-H + R + (2 * H - 2 * R) * (i / 6)); // Gitter innen, fürs Schmelzen
    for (let i = 0; i <= S; i++) c.push(H - R + R * (i / S));
    const pos = [], idx = [], K = c.length;
    for (let f = 0; f < 6; f++) {
      const ax = f >> 1, sg = f & 1 ? 1 : -1, base = pos.length / 6;
      for (let a = 0; a < K; a++)
        for (let b = 0; b < K; b++) {
          const p = [0, 0, 0];
          p[ax] = sg * H; p[(ax + 1) % 3] = c[a]; p[(ax + 2) % 3] = c[b];
          const q = p.map((v) => clamp(v, -(H - R), H - R));
          let n = p.map((v, k) => v - q[k]);
          const l = Math.hypot(...n); n = n.map((v) => v / l);
          pos.push(...q.map((v, k) => v + n[k] * R), ...n);
        }
      for (let a = 0; a < K - 1; a++)
        for (let b = 0; b < K - 1; b++) {
          const i = base + a * K + b;
          if (sg > 0) idx.push(i, i + K, i + 1, i + 1, i + K, i + K + 1);
          else idx.push(i, i + 1, i + K, i + 1, i + K + 1, i + K);
        }
    }
    return { v: new Float32Array(pos), i: new Uint16Array(idx) };
  }

  // ---------- Shader ----------
  const COMMON = `#version 300 es
precision highp float; precision highp int;
uniform vec3 uCam; uniform vec2 uRes; uniform vec4 uProj; // fov*asp, fov, dpr, zeit
uniform vec2 uShake;
uniform mat3 uInv[6]; uniform vec3 uPos[6]; uniform vec3 uCol[6]; uniform vec4 uSt[6]; // wahl, abgelegt, groesse, schmelze
uniform float uMood; uniform vec4 uArena; uniform float uR;
const float H = .5;
const vec3 FW = vec3(0., ${(-Math.cos(TILT)).toFixed(6)}, ${(-Math.sin(TILT)).toFixed(6)});
const vec3 UP = vec3(0., ${Math.sin(TILT).toFixed(6)}, ${(-Math.cos(TILT)).toFixed(6)});
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
vec2 hash2(vec2 p){ return vec2(hash(p),hash(p+17.17)); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
// Strahl gegen Würfel i; oN = Eintrittspunkt im Würfelraum
bool hitBox(int i, vec3 ro, vec3 rd, out float tN, out float tF, out vec3 oN){
  vec3 o=uInv[i]*(ro-uPos[i]), d=uInv[i]*rd+1e-5;
  vec3 m=1./d, k=abs(m)*H, a=-m*o; vec3 t1=a-k, t2=a+k;
  tN=max(max(t1.x,t1.y),t1.z); tF=min(min(t2.x,t2.y),t2.z);
  oN=o+d*tN; return tN<tF && tF>0.;
}
float boxDist(int i, vec3 p){ vec3 o=abs(uInv[i]*(p-uPos[i]))-H; return length(max(o,0.))*uSt[i].z; }
// Fläche: uv in -1..1, w = Augenzahl
vec3 face(vec3 o){ vec3 a=abs(o);
  if(a.y>=a.x&&a.y>=a.z) return vec3(o.x,o.z,o.y>0.?1.:6.)/vec3(H,H,1.);
  if(a.x>=a.z) return vec3(o.z,o.y,o.x>0.?2.:5.)/vec3(H,H,1.);
  return vec3(o.x,o.y,o.z>0.?3.:4.)/vec3(H,H,1.); }
vec3 near(vec3 b, vec2 d){ float l=length(d); return l<b.z?vec3(d,l):b; }
// nächstes Auge: xy = Versatz, z = Abstand
vec3 pip(vec3 f){ vec3 b=vec3(0,0,9); const float o=.5; int v=int(f.z+.5); vec2 u=f.xy;
  if(v==1||v==3||v==5) b=near(b,u);
  if(v>=2){ b=near(b,u-vec2(-o,o)); b=near(b,u-vec2(o,-o)); }
  if(v>=4){ b=near(b,u-vec2(o,o)); b=near(b,u-vec2(-o,-o)); }
  if(v==6){ b=near(b,u-vec2(-o,0)); b=near(b,u-vec2(o,0)); }
  return b; }
vec3 rbN(vec3 o){ return normalize(o-clamp(o,-(H-uR),H-uR)+1e-6); }
`;
  const VS_DIE = COMMON + `
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN;
uniform mat3 uM; uniform vec3 uP; uniform mat3 uNM; uniform float uHull; uniform float uSeed; uniform vec2 uMelt;
out vec3 vO; out vec3 vW; out vec3 vN;
void main(){ vO=aP; vec3 n=normalize(uNM*aN); vec3 w=uP+uM*aP;
  if(uHull>0.) w+=n*uHull*(.8+.5*noise(aP.xy*5.+aP.z*4.+uSeed));
  if(uMelt.x>0.){ // geschmolzen: aus dem Quadrat wird ein Klecks
    vec2 d=w.xz-uP.xz; float l=length(d)+1e-4, a=atan(d.y,d.x);
    float k=max(abs(d.x),abs(d.y))/l*(1.12+.12*sin(a*3.+uMelt.y)+.06*sin(a*5.+uMelt.y*2.3));
    w.xz=uP.xz+d*mix(1.,k,uMelt.x); }
  vW=w; vN=n; vec3 v=w-uCam; float z=dot(v,FW); const float n0=1.,f0=120.;
  gl_Position=vec4(v.x/uProj.x+uShake.x*z, dot(v,UP)/uProj.y+uShake.y*z, (f0+n0)/(f0-n0)*z-2.*f0*n0/(f0-n0), z); }`;
  const VS_FLOOR = COMMON + `
out vec2 vS; void main(){ vec2 p=vec2(gl_VertexID==1?3.:-1., gl_VertexID==2?3.:-1.); vS=p; gl_Position=vec4(p,1.,1.); }`;
  const TAIL_DIE = `
in vec3 vO; in vec3 vW; in vec3 vN; uniform int uI; uniform mat3 uNM; uniform mat3 uM; uniform float uHull; out vec4 o;
void main(){ if(uHull>0.){ o=vec4(hullColor(),1.); return; }
  vec3 on=rbN(vO); vec3 v=normalize(vW-uCam); o=vec4(shadeDie(uI,vO,on,vW,normalize(uNM*on),v,uNM,uM),1.); }`;
  const TAIL_FLOOR = `
in vec2 vS; out vec4 o;
void main(){ vec2 s=vS-uShake; vec3 rd=FW+vec3(1,0,0)*s.x*uProj.x+UP*s.y*uProj.y; vec3 p=uCam-rd*(uCam.y/rd.y);
  o=vec4(shadeFloor(p,normalize(rd),gl_FragCoord.xy/uRes),1.); }`;

  // ---------- Ton ----------
  const LAUTSTAERKE = 0.4;
  const Snd = {
    lastHit: 0,
    ctx: null, out: null, raw: null, buf: null, map: null,
    // Klangdatei des Stils: ein WAV mit vielen kurzen Ausschnitten, map = Name -> [[Start, Dauer], …]
    load(url, map) {
      if (!map || !window.fetch) return;
      this.map = map;
      fetch(url).then((r) => (r.ok ? r.arrayBuffer() : null)).then((b) => { this.raw = b; this.decode(); }).catch(() => { /* dann eben die Synthie-Klänge */ });
    },
    // Entpacken geht schon vor dem ersten Tippen: Dafür braucht es keinen laufenden Ton
    decode() {
      const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      if (!this.raw || !OAC) return;
      const b = this.raw; this.raw = null;
      new OAC(1, 1, 32000).decodeAudioData(b, (a) => { this.buf = a; }, () => {});
    },
    // Aufprall: höchstens alle 45 ms einer und die leisen gar nicht, sonst wird aus dem Wurf ein Geprassel
    hit(name, o) {
      const now = performance.now();
      if (o.v < 0.1 || now - this.lastHit < 45) return true;
      this.lastHit = now;
      return this.play(name, o);
    },
    // Spielt einen zufälligen Ausschnitt; false heißt: nicht geladen, bitte Ersatz spielen
    play(name, o) {
      const list = this.map && this.map[name];
      if (!this.buf || !list) return false;
      if (!this.ctx || this.ctx.state !== "running") return true;
      const c = this.ctx, [from, len] = list[(Math.random() * list.length) | 0], s = c.createBufferSource(), g = c.createGain();
      s.buffer = this.buf; s.playbackRate.value = o.rate || 0.92 + Math.random() * 0.18;
      g.gain.value = o.v; s.connect(g).connect(this.out);
      s.start(c.currentTime + (o.at || 0), from, len);
      return true;
    },
    unlock() {
      try {
        if (!this.ctx) {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return;
          this.ctx = new AC();
          // Der Kompressor fängt nur Spitzen ab. Er hebt leise Töne von sich aus an, deshalb folgt ein Regler.
          this.out = this.ctx.createDynamicsCompressor();
          this.out.threshold.value = -12; this.out.ratio.value = 4;
          const master = this.ctx.createGain();
          master.gain.value = LAUTSTAERKE;
          this.out.connect(master).connect(this.ctx.destination);
        }
        if (this.ctx.state === "suspended") this.ctx.resume();
      } catch (e) { /* Ton ist optional */ }
    },
    tone(o) {
      if (!this.ctx || this.ctx.state !== "running") return;
      const c = this.ctx, t = c.currentTime + (o.at || 0), g = c.createGain(), s = c.createOscillator();
      s.type = o.type || "sine";
      s.frequency.setValueAtTime(o.f, t);
      if (o.f2) s.frequency.exponentialRampToValueAtTime(o.f2, t + o.d);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, o.v), t + (o.a || 0.002));
      g.gain.exponentialRampToValueAtTime(0.0001, t + o.d);
      s.connect(g).connect(this.out); s.start(t); s.stop(t + o.d + 0.02);
    },
    noise(o) {
      if (!this.ctx || this.ctx.state !== "running") return;
      const c = this.ctx, t = c.currentTime + (o.at || 0), n = Math.ceil(c.sampleRate * o.d);
      const b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, o.p || 2);
      const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
      s.buffer = b; f.type = o.type || "bandpass"; f.Q.value = o.q || 1;
      f.frequency.setValueAtTime(o.f, t);
      if (o.f2) f.frequency.exponentialRampToValueAtTime(o.f2, t + o.d);
      g.gain.value = o.v;
      s.connect(f).connect(g).connect(this.out); s.start(t);
    },
  };

  const ease = {
    out: (t) => 1 - Math.pow(1 - t, 3),
    in: (t) => t * t,
    io: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
    back: (t) => 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2),
  };

  // ---------- Engine ----------
  function create(skin, canvas, fxCanvas) {
    const calmMotion = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
    const P = Object.assign({ g: 42, e: 0.35, mu: 0.4, throw: 13, up: 2, spin: 16, drag: 0.25, spinDrag: 0.6, speed: 1 }, skin.phys);
    const R = skin.radius || 0.11;
    let gl, prog = {}, vao, count, lost = false, extraTex = null;

    function compile(vs, fs) {
      const p = gl.createProgram();
      for (const [ty, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
        const s = gl.createShader(ty);
        gl.shaderSource(s, src); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
        gl.attachShader(p, s);
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
      const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
      for (let i = 0; i < n; i++) {
        const name = gl.getActiveUniform(p, i).name;
        u[name.replace("[0]", "")] = gl.getUniformLocation(p, name);
      }
      return { p, u };
    }
    function initGL() {
      gl = canvas.getContext("webgl2", { antialias: true, alpha: false, powerPreference: "high-performance" });
      if (!gl) return false;
      prog.die = compile(VS_DIE, COMMON + skin.glsl + TAIL_DIE);
      prog.floor = compile(VS_FLOOR, COMMON + skin.glsl + TAIL_FLOOR);
      const g = roundedBox(R);
      count = g.i.length;
      vao = gl.createVertexArray(); gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, g.v, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, g.i, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.enable(gl.CULL_FACE);
      extraTex = null;
      return true;
    }
    if (!initGL()) return null;
    canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); lost = true; });
    canvas.addEventListener("webglcontextrestored", () => { lost = false; initGL(); if (E.tex) E.tex.dirty = true; wake(); });

    const fx = fxCanvas.getContext("2d");
    const dice = [];
    for (let i = 0; i < N; i++)
      dice.push({
        p: [0, 0.5, 0], q: orient(i + 1, 0), s: 1, value: i + 1, queue: [], goal: "",
        sel: 0, selV: 0, selT: 0, fro: 0, froT: 0, melt: 0, meltT: 0,
        sq: 0, sqV: 0, sx: 0, sxV: 0, sz: 0, szV: 0, vel: [0, 0, 0], pp: null, col: skin.colors[i % skin.colors.length],
      });

    const E = {
      dice, snd: Snd, parts: [], mood: 0, moodT: 0, tex: null, fast: false, calmMotion,
      W: 0, Hh: 0, unit: 70, wake, toPx, toWorld, addPart, shake, sync, roll, setStage, after, onLayout: null,
      simulate: (n) => simulate(n, E.bounds, P, skin.physRadius || R, 0), phys: P, // nur für Tests
      render: () => render(), skipDraw: false, // nur für automatische Tests
    };
    let cam = [0, 20, 8], dist = 20, dpr = 1, quality = 1;
    let stage = null, clock = 0, last = 0, running = false, shakeA = 0, timers = [], pendingEvents = [], slow = 0, lastSync = null, wasGame = false, fxOn = true;

    // ----- Abbildung Bildschirm <-> Tisch -----
    function toWorld(px, py, h) {
      const sx = ((px / E.W) * 2 - 1) * FOV * (E.W / E.Hh), sy = (1 - (py / E.Hh) * 2) * FOV;
      const c = Math.cos(TILT), s = Math.sin(TILT);
      const d = [sx, -c + s * sy, -s - c * sy];
      const t = (h - cam[1]) / d[1];
      return [cam[0] + d[0] * t, h, cam[2] + d[2] * t];
    }
    function toPx(p) {
      const c = Math.cos(TILT), s = Math.sin(TILT);
      const v = [p[0] - cam[0], p[1] - cam[1], p[2] - cam[2]];
      const z = -c * v[1] - s * v[2];
      return [((v[0] / z / (FOV * (E.W / E.Hh))) * 0.5 + 0.5) * E.W, (0.5 - ((s * v[1] - c * v[2]) / z / FOV) * 0.5) * E.Hh, E.Hh / (2 * FOV * z)];
    }
    function setStage(st) {
      stage = st;
      // Die Leinwand selbst zählt: innerHeight kann auf dem iPad noch die Höhe mit offener Tastatur sein
      E.W = canvas.clientWidth || window.innerWidth; E.Hh = canvas.clientHeight || window.innerHeight;
      let a = st.arena;
      if (st.maxDie && a.height > st.maxDie * 4.2) {
        const h = st.maxDie * 4.2, top = a.top + (a.height - h) / 2;
        a = { left: a.left, right: a.right, width: a.width, top, bottom: top + h, height: h };
        stage = { ...st, arena: a };
      }
      E.unit = clamp(Math.min(a.width / 4.9, a.height / 3.5), 34, st.maxDie || 84);
      dist = E.Hh / (2 * FOV * E.unit);
      cam = [0, dist * Math.cos(TILT), dist * Math.sin(TILT)];
      resize();
      const l = toWorld(a.left, a.top + a.height / 2, 0.5)[0], r = toWorld(a.right, a.top + a.height / 2, 0.5)[0];
      E.bounds = {
        x0: Math.max(l, toWorld(4, a.top, 0.5)[0]), x1: Math.min(r, toWorld(E.W - 4, a.top, 0.5)[0]),
        z0: toWorld(E.W / 2, a.top, 1)[2], z1: toWorld(E.W / 2, a.bottom, 0.2)[2],
      };
      for (const d of dice) d.goal = "";
      if (skin.onStage) skin.onStage(E, stage);
      if (st.maxDie || !wasGame) { E.parts = []; pendingEvents = []; }
      wasGame = !st.maxDie;
      if (lastSync) sync(lastSync, true);
      wake();
    }
    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2) * quality;
      const w = Math.round(E.W * dpr), h = Math.round(E.Hh * dpr);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      const f = Math.min(window.devicePixelRatio || 1, 2);
      if (fxCanvas.width !== Math.round(E.W * f)) fxCanvas.width = Math.round(E.W * f);
      if (fxCanvas.height !== Math.round(E.Hh * f)) fxCanvas.height = Math.round(E.Hh * f);
      E.fxScale = f;
    }

    // ----- Plätze -----
    function slotsFor(st) {
      const out = new Array(N), a = stage.arena, cx = a.left + a.width / 2, cy = a.top + a.height / 2, u = E.unit;
      const active = [], frozen = [];
      for (let i = 0; i < N; i++) (st.frozen.has(i) ? frozen : active).push(i);
      const rows = { 1: [1], 2: [2], 3: [3], 4: [2, 2], 5: [3, 2], 6: [3, 3] }[active.length] || [];
      const gx = st.mode === "pile" ? 1.04 : Math.min(1.58, (a.width / u - 1) / 2), gy = st.mode === "pile" ? 0.98 : Math.min(1.55, a.height / u / 2);
      let k = 0;
      rows.forEach((n, r) => {
        for (let c = 0; c < n; c++) {
          out[active[k++]] = { x: cx + (c - (n - 1) / 2) * gx * u, y: cy + (r - (rows.length - 1) / 2) * gy * u, s: 1 };
        }
      });
      const tr = stage.tray;
      frozen.forEach((i, j) => {
        const w = tr ? tr.width / N : 40;
        out[i] = { x: tr ? tr.left + w * (j + 0.5) : cx, y: tr ? tr.top + tr.height / 2 : cy, s: tr ? Math.min((tr.height * 0.66) / u, (w * 0.74) / u) : 0.5 };
      });
      return out;
    }
    const jitter = (i, v) => (((Math.sin(i * 12.9 + v * 78.2) * 43758.5) % 1) * 0.16) || 0;

    // Spielzustand -> Zielplätze. st: {mode, values, frozen:Set, selected:Set}
    function sync(st, instant) {
      lastSync = st;
      if (!stage || st.mode === "free") return;
      const sl = slotsFor(st);
      dice.forEach((d, i) => {
        d.selT = st.selected.has(i) ? 1 : 0;
        d.froT = st.frozen.has(i) ? 1 : 0;
        const s = sl[i], v = st.values[i];
        const goal = [s.x | 0, s.y | 0, s.s.toFixed(2), v].join();
        if (goal !== d.goal) {
          d.goal = goal;
          const w = toWorld(s.x, s.y, 0.5 * s.s);
          const yaw = st.mode === "pile" ? 0 : jitter(i, v);
          const to = { p: w, q: orient(v, yaw), s: s.s };
          if (instant || calmMotion) { d.queue.length = 0; Object.assign(d, to); }
          else d.queue = [{ d: st.frozen.has(i) ? 0.38 : 0.42, delay: i * 0.025, arc: st.frozen.has(i) ? 1.3 : 0.5, to, ease: ease.io, land: 0.5 }];
          d.value = v;
        }
        if (E.onLayout) E.onLayout(i, s.x, s.y - (st.mode === "pile" ? 0 : 0), s.s * E.unit);
      });
      wake();
    }

    function after(sec, fn) { timers.push({ t: clock + sec, fn }); wake(); }

    // Wurf. st wie bei sync (Zielzustand); rollt alle nicht abgelegten Würfel
    function roll(st, opt) {
      opt = opt || {};
      lastSync = st;
      E.fast = false;
      const ids = [];
      for (let i = 0; i < N; i++) if (!st.frozen.has(i)) ids.push(i);
      const free = st.mode === "free";
      if (calmMotion && !free) { sync(st, true); return new Promise((r) => setTimeout(r, 250)); }
      let best = null;
      for (let k = 0; k < 12; k++) {
        const s = simulate(ids.length, E.bounds, P, skin.physRadius || R, opt.dir || 0);
        // Nur Würfe zeigen, die sauber und zügig zur Ruhe kommen
        s.cost = s.bad * 10 + Math.max(0, s.T / P.speed - 1.35);
        if (!best || s.cost < best.cost) best = s;
        if (!s.cost) break;
      }
      const sl = free ? null : slotsFor(st);
      const lastF = best.frames[best.frames.length - 1];
      // Zuordnung Würfel -> Flugbahn mit kürzesten Wegen zum Zielplatz
      const tgt = ids.map((i) => (free ? null : toWorld(sl[i].x, sl[i].y, 0.5)));
      let map = ids.map((_, k) => k);
      if (!free) {
        let bc = 1e9;
        (function perm(cur, used, cost) {
          if (cost >= bc) return;
          if (cur.length === ids.length) { bc = cost; map = cur.slice(); return; }
          const p = tgt[cur.length];
          for (let b = 0; b < ids.length; b++) if (!used[b]) {
            used[b] = 1; cur.push(b);
            perm(cur, used, cost + (lastF[b].p[0] - p[0]) ** 2 + (lastF[b].p[2] - p[2]) ** 2);
            cur.pop(); used[b] = 0;
          }
        })([], [], 0);
      }
      const gather = opt.instant ? 0 : 0.2;
      ids.forEach((i, k) => {
        const d = dice[i], b = map[k], v = st.values[i];
        const qe = lastF[b].q, m = q2m(qe);
        // welche Körperachse liegt oben?
        const ups = [m[1], m[4], m[7]];
        let ax = 0;
        for (let a = 1; a < 3; a++) if (Math.abs(ups[a]) > Math.abs(ups[ax])) ax = a;
        const top = [0, 0, 0]; top[ax] = Math.sign(ups[ax]);
        const fix = cubeRot(AXIS[v], top);
        const track = best.frames.map((f) => ({ p: f[b].p, q: qmul(f[b].q, fix) }));
        const end = track[track.length - 1];
        // Zielausrichtung: flach, möglichst kleine Drehung zur Endlage
        let qt = null, bd = -1;
        const yj = free ? null : jitter(i, v);
        for (let a = 0; a < 4; a++) {
          const c = orient(v, (a * Math.PI) / 2 + (free ? 0 : yj));
          const dt = Math.abs(c.reduce((s, x, n) => s + x * end.q[n], 0));
          if (dt > bd) { bd = dt; qt = c; }
        }
        d.value = v;
        d.selT = d.froT = 0; d.meltT = 0;
        d.queue = [];
        if (gather) d.queue.push({ d: gather, to: { p: track[0].p, q: track[0].q, s: 1 }, ease: ease.in, arc: 0.4 });
        else { d.p = track[0].p.slice(); d.q = track[0].q; d.s = 1; }
        d.queue.push({ track, d: best.T });
        if (!free) {
          const s = sl[i];
          d.goal = [s.x | 0, s.y | 0, s.s.toFixed(2), v].join();
          d.queue.push({ d: 0.26, delay: k * 0.018, to: { p: tgt[k], q: qt, s: 1 }, ease: ease.io, arc: 0.22, land: 0.35 });
          if (E.onLayout) E.onLayout(i, s.x, s.y, s.s * E.unit);
        } else d.goal = "";
      });
      for (let i = 0; i < N; i++) if (st.frozen.has(i)) dice[i].froT = 1;
      pendingEvents = best.events.map((e) => ({ ...e, t: clock + (gather + e.t) / P.speed, die: ids[map.indexOf(e.die)] }));
      // Abgelegte Würfel wandern zeitgleich in die Ablage
      if (!free) {
        dice.forEach((d, i) => {
          if (!st.frozen.has(i)) return;
          const s = sl[i], goal = [s.x | 0, s.y | 0, s.s.toFixed(2), st.values[i]].join();
          d.selT = 0;
          if (goal !== d.goal) {
            d.goal = goal;
            d.queue = [{ d: 0.38, arc: 1.3, to: { p: toWorld(s.x, s.y, 0.5 * s.s), q: orient(st.values[i], jitter(i, st.values[i])), s: s.s }, ease: ease.io, land: 0.5 }];
            if (E.onLayout) E.onLayout(i, s.x, s.y, s.s * E.unit);
          }
        });
      }
      const total = (gather + best.T) / P.speed + (free ? 0 : 0.26 + 0.09);
      wake();
      return new Promise((res) => {
        let done = false;
        const fin = () => { if (!done) { done = true; res(); } };
        after(total, fin);
        setTimeout(fin, total * 1000 + 2500); // Sicherung, falls das Bild steht (Tab im Hintergrund)
      });
    }

    function addPart(p) { E.parts.push(Object.assign({ t: 0, life: 0.5, vx: 0, vy: 0, g: 0 }, p)); wake(); }
    function shake(a) { if (!calmMotion) shakeA = Math.min(1.6, shakeA + a); }

    // ----- Zeitschritt -----
    function spring(o, k, v, target, st, dm, dt) {
      o[v] += ((target - o[k]) * st - o[v] * dm) * dt;
      o[k] += o[v] * dt;
    }
    function step(dt) {
      let busy = false;
      clock += dt;
      while (pendingEvents.length && pendingEvents[0].t <= clock) {
        const ev = pendingEvents.shift(), d = dice[ev.die];
        if (skin.soft) { d.sqV -= Math.min(6, ev.j) * skin.soft.hit; d.sxV += (Math.random() - 0.5) * ev.j * skin.soft.hit; d.szV += (Math.random() - 0.5) * ev.j * skin.soft.hit; }
        if (skin.onImpact) skin.onImpact(ev, E);
      }
      for (const d of dice) {
        let left = dt * P.speed;
        while (d.queue.length && left > 0) {
          const a = d.queue[0];
          if (a.t === undefined) { a.t = -(a.delay || 0); a.from = null; }
          a.t += a.track ? left : left / P.speed;
          if (a.t < 0) { left = 0; break; }
          if (!a.track && !a.from) a.from = { p: d.p.slice(), q: d.q.slice(), s: d.s };
          const k = Math.min(1, a.t / a.d);
          if (a.track) {
            const tt = Math.min(a.t, a.d);
            const f = Math.min(a.track.length - 1, tt * 60), i0 = Math.floor(f), i1 = Math.min(a.track.length - 1, i0 + 1), u = f - i0;
            const A = a.track[i0], B = a.track[i1];
            d.p = [lerp(A.p[0], B.p[0], u), lerp(A.p[1], B.p[1], u), lerp(A.p[2], B.p[2], u)];
            d.q = qslerp(A.q, B.q, u); d.s = 1;
          } else {
            const e = a.ease(k), F = a.from, T = a.to;
            d.p = [lerp(F.p[0], T.p[0], e), lerp(F.p[1], T.p[1], e) + (a.arc || 0) * 4 * k * (1 - k), lerp(F.p[2], T.p[2], e)];
            d.q = qslerp(F.q, T.q, e); d.s = lerp(F.s, T.s, e);
          }
          if (k >= 1) {
            left = Math.max(0, a.t - a.d);
            if (a.land && skin.soft) d.sqV -= skin.soft.hit * 3 * a.land;
            if (a.done) a.done();
            d.queue.shift();
          } else left = 0;
        }
        if (d.queue.length) busy = true;
        // Feder-Zustände in kleinen Schritten, damit sie stabil bleiben
        const n = Math.ceil(dt / 0.008), h = dt / n;
        for (let i = 0; i < n; i++) {
          spring(d, "sel", "selV", d.selT, 420, 22, h);
          if (skin.soft) {
            const S = skin.soft;
            spring(d, "sq", "sqV", 0, S.k, S.c, h); spring(d, "sx", "sxV", 0, S.k * 0.8, S.c, h); spring(d, "sz", "szV", 0, S.k * 0.8, S.c, h);
          }
        }
        d.sq = clamp(d.sq, -0.5, 0.45); d.sx = clamp(d.sx, -0.5, 0.5); d.sz = clamp(d.sz, -0.5, 0.5);
        d.fro += (d.froT - d.fro) * Math.min(1, dt * 10);
        d.melt += (d.meltT - d.melt) * Math.min(1, dt * (d.meltT ? 3.2 : 12));
        if (d.pp) for (let k = 0; k < 3; k++) d.vel[k] = lerp(d.vel[k], (d.p[k] - d.pp[k]) / Math.max(dt, 1e-3), 0.5);
        d.pp = d.p.slice();
        const mv2 = Math.abs(d.vel[0]) + Math.abs(d.vel[1]) + Math.abs(d.vel[2]);
        if (Math.abs(d.sel - d.selT) + Math.abs(d.selV) * 0.05 + Math.abs(d.fro - d.froT) + Math.abs(d.melt - d.meltT) > 0.004) busy = true;
        if (Math.abs(d.sq) + Math.abs(d.sx) + Math.abs(d.sz) + Math.abs(d.sqV) * 0.04 > 0.004 || mv2 > 0.02) busy = true;
      }
      E.mood += (E.moodT - E.mood) * Math.min(1, dt * 7);
      if (Math.abs(E.mood - E.moodT) > 0.004) busy = true; else E.mood = E.moodT;
      shakeA *= Math.exp(-dt * 9);
      if (shakeA > 0.01) busy = true; else shakeA = 0;
      const due = timers.filter((t) => t.t <= clock);
      timers = timers.filter((t) => t.t > clock);
      due.forEach((t) => t.fn());
      if (timers.length || pendingEvents.length || due.length) busy = true;
      if (skin.tick && skin.tick(dt, E)) busy = true;
      return busy;
    }

    function drawFx(dt) {
      const live = E.parts.length > 0;
      // Ohne Effekte Ebene ganz ausblenden und zurücksetzen: clearRect allein
      // ließ in Chromium gelegentlich Reste des letzten Bildes stehen
      if (!live) {
        if (fxOn) { fxOn = false; fxCanvas.style.visibility = "hidden"; fxCanvas.width = fxCanvas.width; }
        return false;
      }
      if (!fxOn) { fxOn = true; fxCanvas.style.visibility = "visible"; }
      fx.setTransform(1, 0, 0, 1, 0, 0);
      fx.globalCompositeOperation = "copy";
      fx.fillStyle = "rgba(0,0,0,0)";
      fx.fillRect(0, 0, fxCanvas.width, fxCanvas.height);
      fx.globalCompositeOperation = "source-over";
      fx.setTransform(E.fxScale, 0, 0, E.fxScale, 0, 0);
      E.parts = E.parts.filter((p) => {
        p.t += dt;
        if (p.t < 0) return true;
        if (p.t >= p.life) return false;
        p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt;
        fx.save(); p.draw(fx, p, p.t / p.life, E); fx.restore();
        return true;
      });
      return live;
    }

    const buf = { inv: new Float32Array(54), pos: new Float32Array(18), col: new Float32Array(18), st: new Float32Array(24) };
    function render() {
      if (lost) return;
      const ms = [];
      dice.forEach((d, i) => {
        // Verformung: Streckung in Flugrichtung, Stauchung, Scherung, Schmelzen
        let D = [1, 0, 0, 0, 1, 0, 0, 0, 1];
        const sp = Math.hypot(...d.vel);
        if (skin.stretch && sp > 3 && d.queue.length) {
          const a = Math.min(skin.stretch.max, (sp - 3) * skin.stretch.k), u = d.vel.map((v) => v / sp), lo = 1 / Math.sqrt(1 + a), hi = 1 + a - lo;
          D = [lo + hi * u[0] * u[0], hi * u[0] * u[1], hi * u[0] * u[2], hi * u[0] * u[1], lo + hi * u[1] * u[1], hi * u[1] * u[2], hi * u[0] * u[2], hi * u[1] * u[2], lo + hi * u[2] * u[2]];
        }
        const sy = Math.max(0.15, (1 + d.sq) * (1 - 0.8 * d.melt)), sw = (1 / Math.sqrt(1 + d.sq)) * (1 + 0.62 * d.melt);
        D = mmul([sw, 0, 0, d.sx, sy, d.sz, 0, 0, sw], D);
        const M = mmul(D, q2m(d.q)).map((v) => v * d.s);
        const lift = Math.max(0, d.sel) * (skin.lift || 0.4);
        const near = clamp(1.4 - d.p[1], 0, 1);
        const p = [d.p[0], d.p[1] + lift - (1 - sy) * 0.5 * d.s * near, d.p[2]];
        const I = minv(M);
        ms.push({ M, p, NM: [I[0], I[3], I[6], I[1], I[4], I[7], I[2], I[5], I[8]] });
        buf.inv.set(I, i * 9); buf.pos.set(p, i * 3); buf.col.set(d.col, i * 3);
        buf.st.set([clamp(d.sel, 0, 1.2), d.fro, d.s, d.melt], i * 4);
      });
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);
      gl.bindVertexArray(vao);
      const asp = E.W / E.Hh, q = clock;
      const shx = (Math.sin(clock * 91) * shakeA * 7) / E.W, shy = (Math.cos(clock * 77) * shakeA * 7) / E.Hh;
      const common = (g) => {
        const u = g.u;
        gl.useProgram(g.p);
        gl.uniform3fv(u.uCam, cam); gl.uniform2f(u.uRes, canvas.width, canvas.height);
        gl.uniform4f(u.uProj, FOV * asp, FOV, dpr, q); gl.uniform2f(u.uShake, shx, shy);
        gl.uniformMatrix3fv(u.uInv, false, buf.inv); gl.uniform3fv(u.uPos, buf.pos); gl.uniform3fv(u.uCol, buf.col); gl.uniform4fv(u.uSt, buf.st);
        gl.uniform1f(u.uMood, E.mood); gl.uniform1f(u.uR, R);
        if (stage) {
          const a = stage.arena, c = toWorld(a.left + a.width / 2, a.top + a.height / 2, 0);
          gl.uniform4f(u.uArena, c[0], c[2], a.width / E.unit / 2, a.height / E.unit / 2);
        }
        if (E.tex && u.uTex) {
          gl.activeTexture(gl.TEXTURE0);
          if (!extraTex) {
            extraTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, extraTex);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            E.tex.dirty = true;
          }
          gl.bindTexture(gl.TEXTURE_2D, extraTex);
          if (E.tex.dirty) { gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, E.tex.canvas); E.tex.dirty = false; }
          gl.uniform1i(u.uTex, 0);
          if (u.uWipe) gl.uniform2f(u.uWipe, E.wipe[0] / E.W, E.wipe[1]);
        }
      };
      common(prog.die);
      const u = prog.die.u;
      ms.forEach((m, i) => {
        gl.uniformMatrix3fv(u.uM, false, m.M); gl.uniformMatrix3fv(u.uNM, false, m.NM); gl.uniform3fv(u.uP, m.p); gl.uniform1i(u.uI, i); gl.uniform2f(u.uMelt, clamp(dice[i].melt, 0, 1), i * 2.1 + 1);
        gl.uniform1f(u.uHull, 0); gl.cullFace(gl.BACK);
        gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
        if (skin.outline) {
          gl.uniform1f(u.uHull, skin.outline * (0.55 + 0.45 * dice[i].s)); gl.uniform1f(u.uSeed, i * 9);
          gl.cullFace(gl.FRONT);
          gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
        }
      });
      gl.cullFace(gl.BACK);
      common(prog.floor);
      gl.disable(gl.CULL_FACE); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.enable(gl.CULL_FACE);
    }

    function frame(now) {
      const raw = (now - last) / 1000;
      last = now;
      let dt = clamp(raw, 0, 0.05);
      if (E.fast) dt *= 2.6;
      const busy = step(dt);
      if (!E.skipDraw) render();
      const f = drawFx(dt);
      // Auflösung senken, wenn das Gerät nicht mitkommt
      slow = raw > 0.026 ? slow + 1 : Math.max(0, slow - 0.5);
      if (slow > 10 && quality > 0.55) { quality *= 0.8; slow = 0; resize(); render(); }
      if (busy || f || E.parts.length) requestAnimationFrame(frame);
      else { running = false; }
    }
    function wake() {
      if (running) return;
      running = true;
      requestAnimationFrame((t) => { last = t - 16; frame(t); });
    }
    if (skin.init) skin.init(E);
    return E;
  }

  window.Dice3D = { create, Snd, orient, ease };
})();
