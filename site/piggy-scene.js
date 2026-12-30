"use strict";
// The pig, the rat and the coins. Every shape here is a formula: it's turned into triangles once, when the page opens.
const Scene = (() => {
  const canvas = document.getElementById("stage");
  const gl = canvas.getContext("webgl", { antialias: true, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: !!window.FILM });
  if (!gl) { canvas.parentElement.classList.add("flat"); return { set() {}, act: async () => {}, on: false }; }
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
  // It faces +x too.
  const pigEar = (x, y, z) => { let a = x - .62, b = y - 1.66, c = abs(z) - .44; [b, c] = rot(.5, b, c); [a, b] = rot(-.35, a, b); const w = .27 * clamp(1.1 - (b + .2) / .72, .3, 1); return [smax(ell(a, b - .02, c, .12, .4, w), -ell(a - .15, b - .02, c, .11, .29, w - .06), .07) * .7, a > .03 && hypot((b - .02) / .3, c / (w - .05)) < 1]; };
  function pig(x, y, z) {
    const m = abs(z);
    let d = ell(x, y - 1.02, z, 1.05, .84, .84);
    d = smin(d, ell(x - .62, y - 1.12, z, .6, .6, .62), .3);
    const s = max(hypot((y - 1.02) / 1, z / 1.15) - .27, abs(x - 1.2) - .2);
    d = smin(d, s - .05, .16);
    for (const u of [-.56, .5]) d = smin(d, cap(x, y, m, [u, .45, .42], [u, .13, .45], .2, .17), .12);
    return smin(d, pigEar(x, y, z)[0], .08);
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
  function makePig() {
    const body = net(pig, [-1.25, -.08, -1.05], [1.55, 2.25, 1.05], .034, (p, n) => pigEar(...p)[1] && pigEar(...p)[0] < .03 ? [.85, .13, .22] : [0, 1, 2].map((i) => mix(mix([.86, .17, .24][i], [.93, .29, .35][i], ease((n[1] + 1) / 2)), [.84, .13, .21][i], ease((p[0] - 1.22) / .14) * ease((n[0] - .5) / .4))));
    const curl = curve(40, (t) => { const a = t * 3.1 * PI, r = .13 * (1 - .3 * t); return [-1.0 - .32 * t, 1.12 + sin(a) * r + .06, cos(a) * r - .08]; });
    return join(body, ...eyes([1.03, 1.36, .36], .085), ...[1, -1].map((s) => ball([1.452, 1.03, .115 * s], [.02, .085, .052], [.3, .03, .06])), ball([.0, 1.853, 0], [.3, .02, .055], [.05, .006, .012]), tube(curl, (t) => .062 - .028 * t, [.92, .25, .32]));
  }
  // A coin standing up, its face to +z.
  const makeCoin = () => net((x, y, z) => { const r = hypot(x, y), a = max(r - .27, abs(z) - .035) , rim = hypot(max(abs(r - .245) - .028, 0), max(abs(z) - .045, 0)) - .012; return min(a, rim); }, [-.34, -.34, -.11], [.34, .34, .11], .022, () => [1, .56, .09]);
  const makeKey = () => join(tube(curve(28, (t) => [cos(t * 2 * PI) * .16 - .3, sin(t * 2 * PI) * .16, 0]), () => .042, [1, .6, .12]), tube([[-.14, 0, 0], [.1, 0, 0], [.42, 0, 0]], () => .042, [1, .6, .12]), ...[.26, .39].map((x) => tube([[x, .01, 0], [x, -.08, 0], [x, -.15, 0]], () => .04, [1, .6, .12])));
  const makeLock = () => join(net((x, y, z) => box(x, y - .34, z, .4, .34, .17, .1), [-.5, -.06, -.25], [.5, .76, .25], .034, () => [.9, .5, .1]), tube(curve(26, (t) => { const a = PI * (1 - t); return t < .12 ? [-.24, mix(.6, .86, t / .12), 0] : t > .88 ? [.24, mix(.86, .6, (t - .88) / .12), 0] : [.24 * cos(PI * (1 - (t - .12) / .76)), .86 + .24 * sin(PI * (t - .12) / .76), 0]; }), () => .062, [.55, .58, .64]), ball([0, .38, .17], [.075, .075, .02], BLACK), ball([0, .27, .17], [.032, .1, .02], BLACK));

  // ---- Drawing
  const VS = `attribute vec3 p,n;attribute vec4 c;attribute vec2 w;uniform mat4 V;uniform mat4 M;uniform vec4 g;varying vec3 N,P,C;varying float A;
  void main(){vec3 q=p;float k=w.x;
   if(k>.5&&k<4.5){float f=g.x+((k<1.5||k>3.5)?0.:3.14159);q.x+=sin(f)*.3*w.y*g.y;q.y+=max(0.,cos(f))*.2*w.y*g.y;}
   if(k>4.5){q.z+=sin(g.z*3.-w.y*4.)*.30*w.y*w.y;q.y+=sin(g.z*2.3-w.y*3.)*.12*w.y+g.w*w.y*.4;}
   vec4 o=M*vec4(q,1.);P=o.xyz;N=mat3(M[0].xyz,M[1].xyz,M[2].xyz)*n;C=c.rgb;A=c.a;gl_Position=V*o;}`;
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
   float g=exp(-dot(Q-vec2(.3,-.4),Q-vec2(.3,-.4))*.12)*L.w;gl_FragColor=vec4(L.rgb*g*(1.-a),clamp(a+g*.0,0.,1.));}`;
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
  const began = performance.now();
  const mesh = { pig: upload(makePig()), rat: upload(makeRat()), coin: upload(makeCoin()), key: upload(makeKey()), lock: upload(makeLock()) };
  const took = performance.now() - began;
  const floorAt = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, floorAt); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-14, 0, -9, 14, 0, -9, -14, 0, 5, 14, 0, 5]), gl.STATIC_DRAW);

  const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
  // Move, turn around y, tilt around z, then size. `squash` makes it shorter and wider.
  function place({ x = 0, y = 0, z = 0, yaw = 0, tilt = 0, roll = 0, size = 1, squash = 0 }) {
    const c = cos(yaw), s = sin(yaw), a = cos(tilt), b = sin(tilt), e = cos(roll), f = sin(roll), h = size * (1 - squash), w = size * (1 + squash * .5);
    const Y = [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, x, y, z, 1], Z = [a, b, 0, 0, -b, a, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], X = [1, 0, 0, 0, 0, e, f, 0, 0, -f, e, 0, 0, 0, 0, 1];
    return mul(mul(mul(Y, Z), X), [w, 0, 0, 0, 0, h, 0, 0, 0, 0, w, 0, 0, 0, 0, 1]);
  }

  // ---- What is on stage. The pig stands on the right and looks at whoever comes from the left.
  const PIG = .55, FACE = PI + .55;
  const st = { t: 0, rat: { x: -9, y: 0, z: .35, yaw: 0, tilt: 0, gait: 0, run: 0, up: 0 }, key: false, load: 0, shake: 0, sad: 0, puff: 0, lock: 0, friend: 0, wantLock: 0, wantFriend: 0, coins: [], spin: 0, drag: 0, look: 0 };
  let clip = null, visible = true, W = 0, H = 0;

  function draw() {
    const dpr = window.FILM || min(devicePixelRatio || 1, 2), w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    if (W !== w * dpr || H !== h * dpr) { W = canvas.width = w * dpr; H = canvas.height = h * dpr; }
    const near = 1, far = 40, dist = 11, wide = max(5.9, 4.05 * w / h), fx = 2 * dist / wide, fy = fx * w / h, yaw = -.12 + st.drag, pit = .2;
    const T = [-.2, 1.02, 0], E = [T[0] + dist * sin(yaw) * cos(pit), T[1] + dist * sin(pit), T[2] + dist * cos(yaw) * cos(pit)];
    const cy = cos(yaw), sy = sin(yaw), cp = cos(pit), sp = sin(pit), R = [cy, 0, -sy], U = [-sy * sp, cp, -cy * sp], F = [sy * cp, sp, cy * cp], dot = (a) => -(a[0] * E[0] + a[1] * E[1] + a[2] * E[2]);
    const view = [R[0], U[0], F[0], 0, R[1], U[1], F[1], 0, R[2], U[2], F[2], 0, dot(R), dot(U), dot(F), 1];
    const VP = mul([fx, 0, 0, 0, 0, fy, 0, 0, 0, 0, -(far + near) / (far - near), -1, 0, 0, -2 * far * near / (far - near), 0], view);

    const r = st.rat, t = st.t, breathe = sin(t * 2.2) * .008, wob = st.shake * sin(t * 34) * .09, list = [];
    const pigM = place({ x: .72, z: -.1, yaw: FACE + st.look, tilt: wob - st.sad * .07, squash: breathe + st.puff * .1, size: .95 });
    list.push([mesh.pig, pigM, [0, 0, t, 0], [1, 1, 1, 0], 0]);
    const ratM = place({ x: r.x, y: r.y + abs(sin(r.gait)) * .06 * r.run, z: r.z, yaw: r.yaw, tilt: r.tilt + sin(r.gait) * .03 * r.run, size: .66 });
    if (r.x > -6) {
      list.push([mesh.rat, ratM, [r.gait, r.run, t, r.up], [1, 1, 1, 0], 0]);
      if (st.key) list.push([mesh.key, mul(ratM, place({ x: 1.5, y: .5, z: .06, tilt: -.5 + sin(r.gait) * .1, size: 1.05 })), [0, 0, 0, 0], [1, 1, 1, 0], 1]);
      for (let i = 0; i < st.load; i++) list.push([mesh.coin, mul(ratM, place({ x: -.42 + (i % 2) * .06, y: 1.2 + i * .13 + abs(sin(r.gait + i * .4)) * .05 * r.run, roll: PI / 2, size: 1.15 })), [0, 0, 0, 0], [1, 1, 1, 0], 1]);
    }
    for (const c of st.coins) list.push([mesh.coin, place(c), [0, 0, 0, 0], [1, 1, 1, 0], 1]);
    if (st.lock > .01) list.push([mesh.lock, place({ x: .3, z: 1.12, yaw: -.25, y: (1 - st.lock) * 1.6, size: .82 * min(1, st.lock * 1.6) }), [0, 0, 0, 0], [1, 1, 1, 0], .55]);
    if (st.friend > .01) list.push([mesh.rat, place({ x: 1.98 + (1 - st.friend) * 2.5, z: .95, yaw: PI + .5, size: .5 }), [t * 14, st.friend < .98 ? 1 : 0, t + 2, .3], [1.25, 1.6, 2.3, .92], 0]);

    gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST);
    gl.useProgram(main.p); gl.uniformMatrix4fv(main.u.V, false, VP); gl.uniform3fv(main.u.E, E);
    const paint = (flip) => { for (const [m, M, g, tint, metal] of list) {
      gl.uniformMatrix4fv(main.u.M, false, flip ? mul([1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], M) : M); gl.uniform4fv(main.u.g, g); gl.uniform4fv(main.u.T, tint); gl.uniform3f(main.u.G, metal, flip ? .2 : 1, flip ? 1 : 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, m.v); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.i);
      for (const [n, k, o] of [["p", 3, 0], ["n", 3, 12], ["c", 4, 24], ["w", 2, 40]]) { gl.enableVertexAttribArray(main.a[n]); gl.vertexAttribPointer(main.a[n], k, gl.FLOAT, false, SIZE * 4, o); }
      gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_SHORT, 0);
    } };
    gl.disable(gl.BLEND); paint(true);
    gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    gl.useProgram(ground.p); gl.uniformMatrix4fv(ground.u.V, false, VP);
    const day = document.documentElement.dataset.theme === "light", k = day ? .34 : .75;
    gl.uniform4fv(ground.u.S, [.72, -.1, 1.15, k, r.x - .1, r.z, .85, r.x > -6 ? k * .8 / (1 + max(r.y, 0) * 2) : 0, 1.95 + (1 - st.friend) * 2.5, .95, .6, k * .8 * st.friend, .3, 1.12, .42, k * .8 * st.lock]);
    gl.uniform4fv(ground.u.L, day ? [0, 0, 0, 0] : [.13, .055, .045, 1]);
    for (const n of Object.values(main.a)) gl.disableVertexAttribArray(n);
    gl.bindBuffer(gl.ARRAY_BUFFER, floorAt); gl.enableVertexAttribArray(ground.a.p); gl.vertexAttribPointer(ground.a.p, 3, gl.FLOAT, false, 0, 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.depthMask(true); gl.disable(gl.BLEND); gl.useProgram(main.p); paint(false);
  }

  // ---- One robbery, 2.9 seconds. It hits at 1.3.
  const HIT = 1.3, LONG = 2.9, STOP = -1.72;
  function robbery(t, { got, coins }) {
    const r = st.rat;
    r.z = .35; r.up = 0; st.load = 0; st.coins = [];
    if (t < .75) { r.x = mix(-5.6, STOP, out(t / .75)); r.yaw = 0; r.y = 0; r.tilt = 0; r.run = 1 - ease((t - .5) / .25) * .9; st.shake = st.sad = st.puff = 0; return; }
    if (t < HIT) { const u = (t - .75) / (HIT - .75), b = abs(sin(u * PI * 2.5)); r.x = STOP + b * .34; r.y = b * .16; r.tilt = b * .22; r.run = .25; st.shake = b * .6; return; }
    const u = t - HIT;
    if (!got) {
      st.shake = .9 * max(0, 1 - u * 2.4); st.puff = -max(0, sin(min(u * 5, PI))) * .8;
      const f = clamp(u / .55); r.x = mix(STOP, -2.45, out(f)); r.y = sin(f * PI) * 1.15; r.tilt = ease(f) * 2 * PI; r.run = .4;
      if (f === 1) { const v = u - .55; r.tilt = 0; r.y = 0; r.yaw = ease(v / .28) * PI; r.run = 1; r.x = -2.45 - max(0, v - .2) ** 2 * 6; }
      return;
    }
    st.shake = max(0, .8 - u); st.sad = ease(u * 3) * (1 - ease((u - 1.2) * 3));
    for (let i = 0; i < coins; i++) {  // Out of the slot and onto its back
      const v = (u - i * .075) / .55;
      if (v <= 0) continue;
      if (v >= 1) { st.load++; continue; }
      st.coins.push({ x: mix(.72, STOP - .3, v), y: mix(1.75, .85, v) + sin(v * PI) * 1.25, z: mix(-.1, .35, v), roll: v * 9 + i, yaw: v * 5, size: .8 });
    }
    const go = u - .62 - coins * .06; r.x = STOP; r.y = 0; r.tilt = 0; r.run = .15; r.up = 1;
    if (go > 0) { r.yaw = ease(go / .28) * PI; r.run = 1; r.x = STOP - max(0, go - .16) ** 2 * 14; }
  }
  function step(dt) {
    st.t += dt;
    for (const k of ["lock", "friend"]) { const want = st[k === "lock" ? "wantLock" : "wantFriend"]; st[k] = calm ? want : st[k] + (want - st[k]) * min(1, dt * 7); }
    if (st.poke > 0) { st.poke -= dt; st.shake = max(0, st.poke); if (st.poke <= 0) st.shake = 0; }
    st.rat.gait += dt * 26 * st.rat.run;
    if (clip) {
      clip.t += dt; robbery(min(clip.t, LONG), clip);
      if (!clip.said && clip.t >= HIT + .15) { clip.said = true; clip.hit(); }
      if (clip.t >= LONG) { const { done } = clip; clip = null; st.rat.x = -9; st.rat.run = 0; st.shake = st.sad = st.puff = 0; st.key = false; st.load = 0; st.coins = []; done(); }
    }
    if (!st.held) st.drag *= 1 - min(1, dt * 3);
  }
  let last = 0;
  function loop(now) { if (window.FILM) return; const dt = min(.05, (now - last) / 1000); last = now; if (visible && !document.hidden) { step(dt); draw(); } requestAnimationFrame(loop); }
  new IntersectionObserver((e) => { visible = e[0].isIntersecting; }).observe(canvas);
  let from = 0, moved = 0;
  canvas.onpointerdown = (e) => { st.held = true; from = e.clientX; moved = 0; canvas.setPointerCapture(e.pointerId); };
  canvas.onpointermove = (e) => { if (st.held) { moved += abs(e.clientX - from); st.drag = clamp(st.drag - (e.clientX - from) * .006, -1.1, 1.1); from = e.clientX; } };
  canvas.onpointerup = canvas.onpointercancel = () => { st.held = false; if (moved < 6 && !clip) st.poke = .6; };
  requestAnimationFrame(loop);
  return {
    on: true, took, step, draw, state: st,
    set: (p) => { st.wantLock = p.lock ? 1 : 0; st.wantFriend = p.friend ? 1 : 0; },
    stop() { if (clip) { clip.done(); clip = null; } st.rat.x = -9; st.rat.run = 0; st.key = false; st.shake = st.sad = st.puff = 0; st.load = 0; st.coins = []; },
    /** Plays one robbery. `hit` runs when it's clear how it went. */
    act: ({ key, got, coins }, hit) => new Promise((done) => { st.key = key; st.rat.yaw = 0; clip = { t: 0, got, coins, hit, done }; }),
  };
})();
