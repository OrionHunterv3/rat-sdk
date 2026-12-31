"use strict";
// The rat on its scale, or next to a pile of cheese with data-scene="eat" on the canvas. With "rob" the cheese is in a cage. Every shape is a formula, turned into triangles once, as for the piggy bank.
const Scene = (() => {
  const canvas = document.getElementById("stage"), robbing = canvas.dataset.scene === "rob", eating = robbing || canvas.dataset.scene === "eat";
  const gl = canvas.getContext("webgl", { antialias: true, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: !!window.FILM });
  if (!gl) { canvas.parentElement.classList.add("flat"); return { set() {}, on: false }; }
  const { sin, cos, max, min, abs, hypot, sqrt, PI, floor } = Math;
  const mix = (a, b, t) => a + (b - a) * t, clamp = (x, a = 0, b = 1) => min(b, max(a, x));
  const ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); }, out = (x) => 1 - (1 - clamp(x)) ** 3;

  // ---- Distances
  const smin = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * .25; };
  const smax = (a, b, k) => -smin(-a, -b, k);
  const ell = (x, y, z, a, b, c) => { const k = hypot(x / a, y / b, z / c), l = hypot(x / a / a, y / b / b, z / c / c); return l < 1e-9 ? -min(a, b, c) : k * (k - 1) / l; };
  const cap = (x, y, z, a, b, r, q) => {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], u = x - a[0], v = y - a[1], w = z - a[2];
    const h = clamp((u * d[0] + v * d[1] + w * d[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2));
    return hypot(u - d[0] * h, v - d[1] * h, w - d[2] * h) - mix(r, q, h);
  };
  const rot = (a, x, y) => { const c = cos(a), s = sin(a); return [c * x + s * y, c * y - s * x]; };
  const box = (x, y, z, a, b, c, r) => { x = abs(x) - a + r; y = abs(y) - b + r; z = abs(z) - c + r; return hypot(max(x, 0), max(y, 0), max(z, 0)) + min(max(x, y, z), 0) - r; };

  const head = (x, y, z) => [...rot(-.1, x - .8, y - .8), z], unhead = (x, y, z) => { const [a, b] = rot(.1, x, y); return [a + .8, b + .8, z]; };
  const ear = (x, y, z) => {
    let [a, b, c] = head(x, y, abs(z)); a += .11; b -= .36; c -= .26;
    [b, c] = rot(.42, b, c); [a, c] = rot(-.55, a, c);
    return [smax(ell(a, b, c, .085, .285, .265), -ell(a - .095, b, c, .085, .222, .202), .03) * .8, a > 0 && hypot(b / .23, c / .21) < 1];
  };
  function rat(x, y, z) {
    const m = abs(z), n = z > 0 ? 0 : 1;
    let d = smin(ell(x + .42, y - .63, z, .7, .5, .47), ell(x - .28, y - .6, z, .5, .4, .37), .35);
    const [a, b, c] = head(x, y, z);
    d = smin(d, smin(ell(a, b, c, .38, .31, .3), cap(a, b, c, [.14, -.05, 0], [.55, -.115, 0], .22, .088), .17), .22);
    d = smin(d, ell(x + .55, y - .42, m - .3, .37, .34, .2), .12);
    const hk = [-.72 - .1 * n, .24, .36], ft = [-.92 - .1 * n, .075, .38];
    d = smin(d, cap(x, y, m, [-.5, .32, .34], hk, .15, .09), .1); d = smin(d, cap(x, y, m, hk, ft, .085, .065), .05);
    d = smin(d, cap(x, y, m, ft, [ft[0] + .3, .063, .41], .068, .056), .05);
    const el = [.52 + .1 * n, .27, .27], pw = [.62 + .1 * n, .07, .28];
    d = smin(d, cap(x, y, m, [.36, .45, .22], el, .13, .08), .1); d = smin(d, cap(x, y, m, el, pw, .075, .055), .05);
    d = smin(d, cap(x, y, m, pw, [pw[0] + .15, .058, .3], .058, .048), .05);
    return min(d, ear(x, y, z)[0]);
  }

  // ---- Triangles. Surface nets: one point in each cell that the surface crosses.
  function net(f, lo, hi, s, paint) {
    const N = lo.map((l, i) => floor((hi[i] - l) / s) + 2), [X, Y, Z] = N, D = new Float32Array(X * Y * Z).fill(9), B = 6;
    for (let k = 0; k < Z; k += B) for (let j = 0; j < Y; j += B) for (let i = 0; i < X; i += B) {
      const h = B * s / 2;
      if (abs(f(lo[0] + i * s + h, lo[1] + j * s + h, lo[2] + k * s + h)) > B * s * 1.25) continue;
      for (let c = k; c < min(k + B + 1, Z); c++) for (let b = j; b < min(j + B + 1, Y); b++) for (let a = i; a < min(i + B + 1, X); a++) {
        const at = a + X * (b + Y * c); if (D[at] === 9) D[at] = f(lo[0] + a * s, lo[1] + b * s, lo[2] + c * s);
      }
    }
    const P = [], I = [], id = new Int32Array(X * Y * Z).fill(-1), at = (a, b, c) => a + X * (b + Y * c);
    for (let k = 0; k < Z - 1; k++) for (let j = 0; j < Y - 1; j++) for (let i = 0; i < X - 1; i++) {
      let n = 0, p = [0, 0, 0], neg = 0, skip = false; const v = [];
      for (let q = 0; q < 8; q++) { const d = D[at(i + (q & 1), j + (q >> 1 & 1), k + (q >> 2))]; if (d === 9) { skip = true; break; } v.push(d); neg += d < 0; }
      if (skip || !neg || neg === 8) continue;
      for (let q = 0; q < 8; q++) for (const e of [1, 2, 4]) if (!(q & e) && v[q] < 0 !== v[q | e] < 0) {
        const t = v[q] / (v[q] - v[q | e]); n++;
        p[0] += (q & 1) + (e === 1 ? t : 0); p[1] += (q >> 1 & 1) + (e === 2 ? t : 0); p[2] += (q >> 2) + (e === 4 ? t : 0);
      }
      id[at(i, j, k)] = P.length; P.push([lo[0] + (i + p[0] / n) * s, lo[1] + (j + p[1] / n) * s, lo[2] + (k + p[2] / n) * s]);
    }
    for (let k = 1; k < Z - 1; k++) for (let j = 1; j < Y - 1; j++) for (let i = 1; i < X - 1; i++) {
      const d = D[at(i, j, k)]; if (d === 9) continue;
      for (const [u, v, w] of [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]]]) {
        const e = D[at(i + u[0], j + u[1], k + u[2])]; if (e === 9 || d < 0 === e < 0) continue;
        const q = (a, b) => id[at(i - a * v[0] - b * w[0], j - a * v[1] - b * w[1], k - a * v[2] - b * w[2])];
        const r = [q(0, 0), q(1, 0), q(1, 1), q(0, 1)]; if (r.includes(-1)) continue;
        I.push(r[0], r[1], r[2], r[0], r[2], r[3]);
      }
    }
    const V = [];
    for (const p of P) {
      const e = .012, [x, y, z] = p; let n = [f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)];
      const l = hypot(...n) || 1; n = n.map((q) => q / l);
      let o = 0; for (const [h, w] of [[.06, 1.2], [.14, .8], [.3, .5], [.55, .3]]) o += max(0, h - f(x + n[0] * h, y + n[1] * h, z + n[2] * h)) * w / h;
      V.push(...p, ...n, ...paint(p, n), clamp(1 - .42 * o, .2, 1), 0, 0);
    }
    return { V, I };
  }
  const SIZE = 12;
  // A stretched ball, for eyes and other small things that need to be exact.
  function ball(c, r, col, turn = [0, 0]) {
    const V = [], I = [], U = 20, W = 12;
    for (let j = 0; j <= W; j++) for (let i = 0; i <= U; i++) {
      const a = i / U * 2 * PI, b = j / W * PI, d = [sin(b) * cos(a), cos(b), sin(b) * sin(a)];
      let p = d.map((q, k) => q * r[k]), n = d.map((q, k) => q / r[k]); const l = hypot(...n); n = n.map((q) => q / l);
      for (const q of [p, n]) { [q[0], q[1]] = rot(turn[0], q[0], q[1]); [q[1], q[2]] = rot(turn[1], q[1], q[2]); }
      V.push(p[0] + c[0], p[1] + c[1], p[2] + c[2], ...n, ...col, 1, 0, 0);
      if (i < U && j < W) { const o = j * (U + 1) + i; I.push(o, o + 1, o + U + 1, o + 1, o + U + 2, o + U + 1); }
    }
    return { V, I };
  }
  // A tube along a line of points.
  function tube(path, r, col, part = 0) {
    const V = [], I = [], U = 10, n = path.length;
    path.forEach((p, i) => {
      const a = path[max(0, i - 1)], b = path[min(n - 1, i + 1)], t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = hypot(...t);
      const T = t.map((q) => q / l), h = abs(T[2]) > .9 ? [0, 1, 0] : [0, 0, 1];
      let u = [T[1] * h[2] - T[2] * h[1], T[2] * h[0] - T[0] * h[2], T[0] * h[1] - T[1] * h[0]]; const m = hypot(...u); u = u.map((q) => q / m);
      const v = [T[1] * u[2] - T[2] * u[1], T[2] * u[0] - T[0] * u[2], T[0] * u[1] - T[1] * u[0]], R = r(i / (n - 1));
      for (let k = 0; k <= U; k++) { const g = k / U * 2 * PI, N = u.map((q, j) => q * cos(g) + v[j] * sin(g)); V.push(p[0] + N[0] * R, p[1] + N[1] * R, p[2] + N[2] * R, ...N, ...col, 1, part, part ? i / (n - 1) : 0);
        if (k < U && i < n - 1) { const o = i * (U + 1) + k; I.push(o, o + 1, o + U + 1, o + 1, o + U + 2, o + U + 1); } }
    });
    return { V, I };
  }
  const curve = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n));
  function join(...parts) { const V = [], I = []; for (const p of parts) { const o = V.length / SIZE; for (const v of p.V) V.push(v); for (const i of p.I) I.push(i + o); } return { V, I }; }


  const BLACK = [.008, .008, .01], TAIL = [.9, .25, .17];
  const eyes = (c, r, shine) => [1, -1].flatMap((s) => [ball([c[0], c[1], c[2] * s], [r, r, r], BLACK), ball([c[0] + r * .55, c[1] + r * .55, (c[2] + r * .5) * s], [r * .24, r * .24, r * .24], [2.5, 2.5, 2.5])]);
  function makeRat() {
    const body = net(rat, [-1.3, -.04, -.72], [1.55, 1.6, .72], .034, (p, n) => ear(...p)[1] && ear(...p)[0] < .02 ? [.95, .43, .34] : [0, 1, 2].map((i) => mix([.93, .36, .24][i], [.83, .085, .032][i], ease((n[1] + .35 * (p[1] - .55) + .75) / .85))));
    for (let i = 0; i < body.V.length; i += SIZE) {  // Which leg a point follows, and how much
      const [x, y, z] = body.V.slice(i, i + 3), w = ease((.36 - y) / .28);
      if (w > 0 && abs(z) > .1 && (x < -.4 || x > .4)) { body.V[i + 10] = (x > 0 ? 1 : 3) + (z > 0 ? 0 : 1); body.V[i + 11] = w; }
    }
    const e = unhead(.2, .085, .222), whisk = [];
    for (const s of [1, -1]) for (const a of [-1, 0, 1]) { const b = [.46 + .025 * a, -.125 - .012 * a, .1]; whisk.push(tube([unhead(b[0], b[1], b[2] * s), unhead(b[0] - .06 + .025 * a, b[1] + .015 + .05 * a, (b[2] + .2) * s), unhead(b[0] - .13 + .05 * a, b[1] + .02 + .1 * a, (b[2] + .4) * s)], (t) => .009 - .005 * t, [.06, .035, .03])); }
    const bz = (a, b, c) => (t) => a.map((q, i) => (1 - t) ** 2 * q + 2 * t * (1 - t) * b[i] + t * t * c[i]);
    const t1 = bz([-.88, .6, 0], [-1.6, .25, .05], [-1.95, .8, 0]), t2 = bz([-1.95, .8, 0], [-2.2, 1.25, -.05], [-2.55, 1.05, -.1]);
    const tail = tube([...curve(16, t1), ...curve(12, t2).slice(1)], (t) => mix(.105, .022, t), TAIL, 5);
    return join(body, ...eyes(e, .083), ball(unhead(.645, -.095, 0), [.062, .056, .066], [.95, .4, .34]), ...whisk, tail);
  }
  // A kitchen scale: a plate on a round-shouldered body, with a dial on the front.
  const CREAM = [.82, .77, .68], STEEL = [.62, .64, .68];
  function makeScale() {
    const body = net((x, y, z) => { const t = clamp(y / 1.1); return smin(box(x, y - .56, z, mix(1.32, .78, t), .54, mix(.66, .46, t), .16) * .9, box(x, y - 1.13, z, .3, .16, .3, .1), .12); }, [-1.45, -.06, -.8], [1.45, 1.4, .8], .045, () => CREAM);
    const plate = net((x, y, z) => { const r = hypot(x / 1.55, z / .95) - 1, a = abs(y - 1.35 - .05 * clamp(r + 1) ** 6) - .035; return smax(r * .95, a, .05) * .8; }, [-1.75, 1.2, -1.1], [1.75, 1.55, 1.1], .045, () => STEEL);
    return [body, plate];
  }
  const FACE_Z = .66, DIAL = [0, .57];
  const around = (a, r, z) => [DIAL[0] + sin(a) * r, DIAL[1] + cos(a) * r, z];
  const SWEEP = 2.25;
  function makeDial() {
    const ticks = Array.from({ length: 21 }, (_, i) => { const a = mix(-SWEEP, SWEEP, i / 20), big = i % 5 === 0; return tube([around(a, big ? .3 : .335, FACE_Z + .045), around(a, .375, FACE_Z + .045)], () => big ? .011 : .006, i > 15 ? [.83, .085, .032] : BLACK); });
    return join(ball([DIAL[0], DIAL[1], FACE_Z - .02], [.45, .45, .05], [.55, .02, .012]), ball([DIAL[0], DIAL[1], FACE_Z + .005], [.41, .41, .045], [1.15, 1.13, 1.08]), ...ticks);
  }
  const makeNeedle = () => join(tube([[0, -.07, 0], [0, .1, 0], [0, .33, 0]], (t) => .02 - .012 * t, [.83, .085, .032]), ball([0, 0, .01], [.045, .045, .03], BLACK));

  // A wedge of cheese with holes, lying on its side.
  function makeCheese() {
    const holes = [[.1, .3, .16, .09], [-.16, .3, -.02, .065], [.17, .12, .27, .075], [-.02, .14, .29, .055], [.2, .3, -.1, .06], [-.3, .1, .2, .06]];
    const f = (x, y, z) => { const side = (z * .5 + x * .866 - .2), other = (z * .5 - x * .866 - .2), d = smax(smax(smax(side, other, .05), -z - .33, .05), abs(y - .15) - .15, .05); return holes.reduce((d, [a, b, c, q]) => smax(d, q - hypot(x - a, y - b, -z - c + .1), .015), d) * .85; };
    return net(f, [-.6, -.05, -.42], [.6, .36, .5], .03, (p) => { const deep = holes.some(([a, b, c, q]) => hypot(p[0] - a, p[1] - b, -p[2] - c + .1) < q + .012); return deep ? [.75, .3, .02] : [1, .5, .035]; });
  }
  // The pile, from the bottom up.
  const PILE = [[3, 3], [3, 2], [2, 2], [2, 1], [1, 1]].flatMap(([a, b], j) => Array.from({ length: a * b }, (_, i) => { const u = i % a - (a - 1) / 2, v = floor(i / a) - (b - 1) / 2, q = sin(i * 12.9 + j * 78.2) * 43758.5, w = q - floor(q); return { x: 1.5 + u * .56 + (w - .5) * .1, y: j * .29, z: v * .6 + (w - .5) * .12, yaw: w * 6.3, far: hypot(u, v) }; }).sort((a, b) => a.far - b.far));

  // The cage: bars around the pile, two frames and a lock.
  function makeCage() {
    const [a, b, c, d, h] = [-1.12, 1.12, -.86, .86, 1.78], bars = [], round = (y, r) => { const p = [[a, y, d], [b, y, d], [b, y, c], [a, y, c]]; return p.map((q, i) => tube([q, p[(i + 1) % 4]], () => r, STEEL)); };
    const bar = (x, z) => bars.push(tube([[x, .02, z], [x, h, z]], () => .03, STEEL));
    for (let i = 0; i <= 7; i++) { const x = mix(a, b, i / 7); bar(x, c); bar(x, d); }
    for (let i = 1; i < 5; i++) { const z = mix(c, d, i / 5); bar(a, z); bar(b, z); bars.push(tube([[a, h, z], [b, h, z]], () => .024, STEEL)); }
    const corners = [a, b].flatMap((x) => [c, d].flatMap((z) => [ball([x, .05, z], [.06, .06, .06], STEEL), ball([x, h, z], [.06, .06, .06], STEEL)]));
    const lock = [ball([a - .06, .78, 0], [.07, .17, .17], [.83, .085, .032]), tube(curve(10, (t) => [a - .05, .9 + sin(t * PI) * .16, cos(t * PI) * .1]), () => .026, STEEL), ball([a - .125, .78, 0], [.02, .035, .035], BLACK)];
    return join(...bars, ...round(.05, .045), ...round(h, .045), ...corners, ...lock);
  }

  // ---- Drawing
  const VS = `attribute vec3 p,n;attribute vec4 c;attribute vec2 w;uniform mat4 V;uniform mat4 M;uniform vec4 g;uniform float f;varying vec3 N,P,C;varying float A;
  vec3 grow(vec3 q,float s){float x=(q.x+.22)/.78,b=exp(-x*x*x*x)*s,h=q.y-.5,j=exp(-pow((q.x-.9)/.3,2.))*.2*smoothstep(.5,.8,q.y);
    q.z*=1.+f*(1.25*b+j);q.y+=f*b*(h>0.?.5*h:.12*h*smoothstep(.0,.25,q.y));q.y+=f*b*.1*smoothstep(.1,.5,q.y)+f*b*g.w*sin(g.z*9.+q.x*3.)*.05;q.x+=f*b*(q.x+.22)*.28;return q;}
   void main(){vec3 q=p,m=n;float k=w.x;
    if(k<4.5&&f>0.){float s=1.-.75*w.y;vec3 u=normalize(cross(n,abs(n.y)>.9?vec3(1.,0.,0.):vec3(0.,1.,0.))),v=cross(n,u);q=grow(p,s);m=normalize(cross(grow(p+u*.01,s)-q,grow(p+v*.01,s)-q));}
   if(k>.5&&k<4.5){float f=g.x+((k<1.5||k>3.5)?0.:3.14159);q.x+=sin(f)*.3*w.y*g.y;q.y+=max(0.,cos(f))*.2*w.y*g.y;}
   if(k>4.5&&k<5.5){q.z+=sin(g.z*3.-w.y*4.)*.30*w.y*w.y;q.y+=sin(g.z*2.3-w.y*3.)*.12*w.y;}
   vec4 o=M*vec4(q,1.);P=o.xyz;N=mat3(M[0].xyz,M[1].xyz,M[2].xyz)*m;C=c.rgb;A=c.a;gl_Position=V*o;}`;
  const FS = `precision highp float;varying vec3 N,P,C;varying float A;uniform vec3 E;uniform vec4 T;uniform vec3 G;
  float bx(vec3 d,vec3 c,vec2 z,float s){c=normalize(c);float t=dot(d,c);if(t<=0.)return 0.;vec3 u=normalize(cross(c,vec3(0.,1.,.01))),v=cross(u,c),q=d/t;vec2 a=abs(vec2(dot(q,u),dot(q,v)))-z;return smoothstep(s,-s,max(a.x,a.y));}
  vec3 env(vec3 d,float s){vec3 c=mix(vec3(.05,.05,.07),vec3(.42,.45,.52),smoothstep(-.3,.9,d.y));
   c+=vec3(1.,.96,.91)*5.2*bx(d,vec3(.35,1.,.75),vec2(.55,.34),s);c+=vec3(.8,.9,1.)*2.6*bx(d,vec3(-1.,.5,.5),vec2(.14,.7),s);c+=vec3(1.,.72,.6)*2.6*bx(d,vec3(1.,.4,-.6),vec2(.2,.7),s);return c;}
  void main(){vec3 n=normalize(N),v=normalize(E-P);if(dot(n,v)<0.)n=-n;vec3 a=mix(C,vec3(dot(C,vec3(.35,.5,.15)))*T.rgb,T.a);
   float metal=G.x,f0=mix(.045,.75,metal),fr=f0+(1.-f0)*pow(1.-max(dot(n,v),0.),5.)*mix(.75,1.,metal);
   float k=dot(n,normalize(vec3(.35,1.,.75))),up=n.y*.5+.5;
   float ao=A*mix(.45,1.,smoothstep(-.05,.5,P.y+max(n.y,0.)));
   vec3 l=vec3(1.,.96,.91)*1.55*smoothstep(-.35,1.,k)+mix(vec3(.16,.13,.14),vec3(.42,.46,.55),up)*.75+vec3(1.,.5,.35)*.35*pow(1.-max(dot(n,v),0.),2.5);
   vec3 r=env(reflect(-v,n),mix(.10,.2,metal));
   vec3 o=a*l*ao*(1.-metal*.75)+r*fr*mix(vec3(1.),a*1.25,metal)*mix(.55,1.,ao);
   o*=.86;o=clamp((o*(2.51*o+.03))/(o*(2.43*o+.59)+.14),0.,1.);o=pow(o,vec3(1./2.2));
   float al=G.y*(G.z>0.?exp(-max(-P.y,0.)*2.2):1.);if(G.z>0.&&P.y>0.)discard;gl_FragColor=vec4(o*al,al);}`;
  const VF = `attribute vec3 p;uniform mat4 V;varying vec2 Q;void main(){Q=p.xz;gl_Position=V*vec4(p.x,0.,p.z,1.);}`;
  const FF = `precision highp float;varying vec2 Q;uniform vec4 S[4];uniform vec4 L;void main(){float a=0.;for(int i=0;i<4;i++){vec2 d=(Q-S[i].xy)/vec2(S[i].z,S[i].z*.62);a=max(a,S[i].w*exp(-dot(d,d)*1.7));}
   float g=exp(-dot(Q-vec2(.3,-.4),Q-vec2(.3,-.4))*.4)*L.w;gl_FragColor=vec4(L.rgb*g*(1.-a),clamp(a+g*.0,0.,1.));}`;
  function program(v, f) {
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); }
    gl.linkProgram(p); const u = {}, a = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n[0]] = gl.getUniformLocation(p, n); }
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES); i++) { const n = gl.getActiveAttrib(p, i).name; a[n] = gl.getAttribLocation(p, n); }
    return { p, u, a };
  }
  const main = program(VS, FS), ground = program(VF, FF);
  function upload({ V, I }) {
    if (V.length / SIZE > 65535) throw Error("too many points");
    const v = gl.createBuffer(), i = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, v); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(V), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, i); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(I), gl.STATIC_DRAW);
    return { v, i, n: I.length };
  }
  const mesh = { rat: upload(makeRat()) };
  if (robbing) mesh.cage = upload(makeCage());
  if (eating) mesh.cheese = upload(makeCheese());
  else { mesh.dial = upload(makeDial()); mesh.needle = upload(makeNeedle()); [mesh.body, mesh.plate] = makeScale().map(upload); }
  const floorAt = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, floorAt); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-14, 0, -9, 14, 0, -9, -14, 0, 5, 14, 0, 5]), gl.STATIC_DRAW);
  const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
  // Move, turn around y, tilt around z, then size. `squash` makes it shorter and wider.
  function place({ x = 0, y = 0, z = 0, yaw = 0, tilt = 0, roll = 0, size = 1, squash = 0 }) {
    const c = cos(yaw), s = sin(yaw), a = cos(tilt), b = sin(tilt), e = cos(roll), f = sin(roll), h = size * (1 - squash), w = size * (1 + squash * .5);
    const Y = [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, x, y, z, 1], Z = [a, b, 0, 0, -b, a, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], X = [1, 0, 0, 0, 0, e, f, 0, 0, -f, e, 0, 0, 0, 0, 1];
    return mul(mul(mul(Y, Z), X), [w, 0, 0, 0, 0, h, 0, 0, 0, 0, w, 0, 0, 0, 0, 1]);
  }

  // ---- `fat` goes from 0 to 1. The plate sinks and the needle turns with it.
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const st = { t: 0, want: .12, fat: .12, speed: 0, dip: 0, dipV: 0, needle: .12, needleV: 0, drag: 0, held: false, jump: 0, bites: [], next: .6, chew: 0, lunge: 9, shake: 0, loot: 0, pile: PILE.map(() => 0) };
  let visible = true, W = 0, H = 0;
  function draw() {
    const dpr = window.FILM || min(devicePixelRatio || 1, 2), w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    if (W !== w * dpr || H !== h * dpr) { W = canvas.width = w * dpr; H = canvas.height = h * dpr; }
    const near = 1, far = 40, dist = 11, wide = eating ? max(robbing ? 6.95 : 6.3, 3.4 * w / h) : max(4.7, 3.75 * w / h), fx = 2 * dist / wide, fy = fx * w / h, yaw = -.3 + st.drag, pit = .16;
    const T = robbing ? [-.42, 1.02, 0] : eating ? [-.3, .98, 0] : [-.12, 1.52, 0], E = [T[0] + dist * sin(yaw) * cos(pit), T[1] + dist * sin(pit), T[2] + dist * cos(yaw) * cos(pit)];
    const cy = cos(yaw), sy = sin(yaw), cp = cos(pit), sp = sin(pit), R = [cy, 0, -sy], U = [-sy * sp, cp, -cy * sp], F = [sy * cp, sp, cy * cp], dot = (a) => -(a[0] * E[0] + a[1] * E[1] + a[2] * E[2]);
    const VP = mul([fx, 0, 0, 0, 0, fy, 0, 0, 0, 0, -(far + near) / (far - near), -1, 0, 0, -2 * far * near / (far - near), 0], [R[0], U[0], F[0], 0, R[1], U[1], F[1], 0, R[2], U[2], F[2], 0, dot(R), dot(U), dot(F), 1]);
    const t = st.t, sink = -.05 * st.fat - st.dip, one = [1, 1, 1, 0], none = [0, 0, t, 0], breathe = sin(t * 2) * .006;
    const list = eating ? [
      [mesh.rat, place({ x: -1.15 - (robbing ? .25 : 0) + reach(), y: st.jump + max(0, reach()) * .22, tilt: -.05 * st.chew, squash: breathe + .035 * st.chew, size: .9 }), [0, 0, t, 0], 0, .12],
      ...PILE.flatMap((c, i) => st.pile[i] > .01 ? [[mesh.cheese, place({ x: c.x, y: c.y + (1 - st.pile[i]) ** 2 * 1.6, z: c.z, yaw: c.yaw, size: .74 * min(1, st.pile[i] * 3) }), none, 0, 0]] : []),
      ...st.bites.map((b) => { const q = b.t, e = q * q * (3 - 2 * q); return [mesh.cheese, place({ x: mix(b.x, .13, e), y: mix(b.y, .56, e) + sin(q * PI) * .55, z: mix(b.z, 0, e), yaw: q * 5, tilt: q * 4, size: .46 * (1 - ease((q - .82) / .18)) }), none, 0, 0]; }),
      ...robbing ? [[mesh.cage, place({ x: 1.5 + sin(st.t * 60) * .035 * st.shake, roll: sin(st.t * 47) * .012 * st.shake, tilt: -.05 * st.shake * abs(cos(st.t * 22)) }), none, .75, 0]] : [],
    ] : [
      [mesh.body, place({}), none, 0, 0],
      [mesh.plate, place({ y: sink }), none, .8, 0],
      [mesh.dial, place({}), none, 0, 0],
      [mesh.needle, mul(place({ x: DIAL[0], y: DIAL[1], z: FACE_Z + .075 }), roundZ(-mix(-SWEEP, SWEEP, clamp(st.needle, -.02, 1.03)))), none, 0, 0],
      [mesh.rat, place({ x: .12, y: 1.375 + sink + st.jump, squash: breathe + clamp(st.dip * 1.2, -.1, .16), size: .86 }), [0, 0, t, clamp(abs(st.speed) * 1.4)], 0, st.fat],
    ];
    gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST);
    gl.useProgram(main.p); gl.uniformMatrix4fv(main.u.V, false, VP); gl.uniform3fv(main.u.E, E); gl.uniform4fv(main.u.T, one);
    const paint = (flip) => { for (const [m, M, g, metal, f] of list) {
      gl.uniformMatrix4fv(main.u.M, false, flip ? mul([1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], M) : M); gl.uniform4fv(main.u.g, g); gl.uniform1f(main.u.f, f); gl.uniform3f(main.u.G, metal, flip ? .2 : 1, flip ? 1 : 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, m.v); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.i);
      for (const [n, k, o] of [["p", 3, 0], ["n", 3, 12], ["c", 4, 24], ["w", 2, 40]]) { gl.enableVertexAttribArray(main.a[n]); gl.vertexAttribPointer(main.a[n], k, gl.FLOAT, false, SIZE * 4, o); }
      gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_SHORT, 0);
    } };
    gl.disable(gl.BLEND); paint(true);
    gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    gl.useProgram(ground.p); gl.uniformMatrix4fv(ground.u.V, false, VP);
    const day = document.documentElement.dataset.theme === "light", k = day ? .34 : .75;
    gl.uniform4fv(ground.u.S, eating ? [-1.2, .05, 1.35, k, 1.5, .1, 1.25, k * ease(st.want * 9), 0, 0, 1, 0, 0, 0, 1, 0] : [0, .1, 1.5, k, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0]); gl.uniform4fv(ground.u.L, day ? [0, 0, 0, 0] : [.13, .055, .045, 1]);
    for (const n of Object.values(main.a)) gl.disableVertexAttribArray(n);
    gl.bindBuffer(gl.ARRAY_BUFFER, floorAt); gl.enableVertexAttribArray(ground.a.p); gl.vertexAttribPointer(ground.a.p, 3, gl.FLOAT, false, 0, 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.depthMask(true); gl.disable(gl.BLEND); gl.useProgram(main.p); paint(false);
  }
  // How far the rat has jumped at the cage: there in .16 s, back in .5, and a little past where it stood.
  const reach = () => { const t = st.lunge; return t > 1.1 ? 0 : t < .16 ? .62 * ease(t / .16) : .62 * (1 - out((t - .16) / .5)) - .2 * sin(clamp((t - .3) / .8) * PI); };
  const roundZ = (a) => new Float32Array([cos(a), sin(a), 0, 0, -sin(a), cos(a), 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  const count = () => st.want > 0 ? max(1, Math.round(st.want * PILE.length)) : 0;
  // Three springs: the belly, the plate and the needle.
  function step(dt) {
    st.t += dt;
    if (still) { st.fat = st.needle = st.want; st.speed = 0; if (eating) st.pile = PILE.map((_, i) => +(i < count())); return; }
    if (eating) {
      const n = count();
      for (let i = 0; i < PILE.length; i++) { const up = i < n; if (up && st.pile[i] < 1 && (i < 3 || st.pile[i - 3] > .25)) st.pile[i] = min(1, st.pile[i] + dt * 3.2); if (!up) st.pile[i] = max(0, st.pile[i] - dt * 5); }
      const was = st.lunge; st.lunge += dt; if (was < .15 && st.lunge >= .15) st.shake = 1; st.shake = max(0, st.shake - dt * 1.5);
      if (!robbing && (st.next -= dt) < 0 && n && st.pile[n - 1] === 1) { const c = PILE[n - 1]; st.bites.push({ t: 0, x: c.x, y: c.y + .25, z: c.z }); st.next = mix(1.5, .2, st.want); }
      for (const b of st.bites) { b.t += dt / .62; if (b.t >= 1) st.speed = 1; }
      st.bites = st.bites.filter((b) => b.t < 1);
      st.speed = max(0, st.speed - dt * 1.7); st.chew = st.speed * abs(sin(st.t * 17));
      if (!st.held) st.drag *= 1 - min(1, dt * 3);
      return;
    }
    for (let left = dt; left > 0; left -= .008) {
      const h = min(left, .008);
      st.speed += ((st.want - st.fat) * 60 - st.speed * 7) * h; st.fat = max(0, st.fat + st.speed * h);
      st.dipV += (-st.dip * 260 - st.dipV * 11 + st.speed * 5) * h; st.dip += st.dipV * h;
      st.needleV += ((st.fat - st.needle) * 150 - st.needleV * 8) * h; st.needle += st.needleV * h;
    }
    if (!st.held) st.drag *= 1 - min(1, dt * 3);
  }
  let last = 0;
  function loop(now) { if (window.FILM) return; const dt = min(.05, (now - last) / 1000); last = now; if (visible && !document.hidden) { step(dt); draw(); } requestAnimationFrame(loop); }
  new IntersectionObserver((e) => { visible = e[0].isIntersecting; }).observe(canvas);
  let from = 0;
  canvas.onpointerdown = (e) => { st.held = true; from = e.clientX; canvas.setPointerCapture(e.pointerId); st.dipV += .9; st.next = 0; if (robbing) st.lunge = 0; };
  canvas.onpointermove = (e) => { if (st.held) { st.drag = clamp(st.drag - (e.clientX - from) * .006, -1.1, 1.1); from = e.clientX; } };
  canvas.onpointerup = canvas.onpointercancel = () => { st.held = false; };
  requestAnimationFrame(loop);
  return { on: true, step, draw, state: st, set(fat) { st.want = clamp(fat); }, rob(ok) { if (!ok) st.lunge = 0; else st.bites.push({ t: 0, x: .75, y: .45, z: .2 }); } };
})();
