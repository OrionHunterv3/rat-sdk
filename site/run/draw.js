// The world of the run in 3D, with no library: a few shapes, placed many times, one light with its shadow, fog, and a road that bends away.
const rgb = h => [1, 3, 5].map(i => (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2);
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), mix = (a, b, t) => a + (b - a) * t, mixed = (a, b, t) => a.map((v, i) => mix(v, b[i], t)), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) };
const unit = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l) }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const hash = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) };
export const ROW = 2.5, LANE = 1.75;

// ---- matrices, by columns ----
function times(a, b) { const o = new Float32Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) o[i * 4 + j] = a[j] * b[i * 4] + a[4 + j] * b[i * 4 + 1] + a[8 + j] * b[i * 4 + 2] + a[12 + j] * b[i * 4 + 3]; return o }
/** Turned around z, then x, then y, and moved. */
function put(x, y, z, sx = 1, sy = sx, sz = sx, ry = 0, rx = 0, rz = 0) {
  const a = Math.cos(ry), b = Math.sin(ry), c = Math.cos(rx), d = Math.sin(rx), e = Math.cos(rz), f = Math.sin(rz);
  return new Float32Array([(a * e + b * d * f) * sx, c * f * sx, (a * d * f - b * e) * sx, 0, (b * d * e - a * f) * sy, c * e * sy, (b * f + a * d * e) * sy, 0, b * c * sz, -d * sz, a * c * sz, 0, x, y, z, 1]);
}
function look(eye, to, roll = 0) { const z = unit(eye.map((v, i) => v - to[i])), x = unit(cross([Math.sin(roll), Math.cos(roll), 0], z)), y = cross(z, x); return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]) }
function lens(fov, aspect, a, b) { const f = 1 / Math.tan(fov / 2); return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (a + b) / (a - b), -1, 0, 0, 2 * a * b / (a - b), 0]) }

// ---- the shapes: where, which way it faces, and how light it is ----
class Shape {
  constructor() { this.d = [] }
  tri(p, n, k = 1) { for (const [i, q] of p.entries()) this.d.push(...q, ...(n.length === 3 && !Array.isArray(n[0]) ? n : n[i]), k) }
  quad(a, b, c, d, n, k) { this.tri([a, b, c], n, k); this.tri([a, c, d], n, k) }
  box(x, y, z, w, h, l, k = 1, r = .06) {
    r = Math.min(r, w / 3, h / 3, l / 3); const half = [w / 2, h / 2, l / 2], mid = [x, y, z];
    const at = (s, a) => s.map((v, i) => mid[i] + v * (half[i] - (i === a ? 0 : r)));
    for (let a = 0; a < 3; a++) for (const s of [-1, 1]) { const b = (a + 1) % 3, c = (a + 2) % 3, n = [0, 0, 0]; n[a] = s; const p = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => { const q = [0, 0, 0]; q[a] = s; q[b] = u; q[c] = v; return at(q, a) }); this.quad(...p, n, k) }
    for (let a = 0; a < 3; a++) for (const s of [-1, 1]) for (const t of [-1, 1]) { const b = (a + 1) % 3, c = (a + 2) % 3, p = (e, f) => { const q = [0, 0, 0]; q[a] = e; q[b] = s; q[c] = t; return at(q, f) }, n = [0, 0, 0]; n[b] = s * .707; n[c] = t * .707; this.quad(p(-1, b), p(1, b), p(1, c), p(-1, c), n, k) }
    for (const s of [-1, 1]) for (const t of [-1, 1]) for (const u of [-1, 1]) this.tri([0, 1, 2].map(a => at([s, t, u], a)), [s * .577, t * .577, u * .577], k);
    return this;
  }
  /** Turns an outline [radius, height] around the y axis. */
  turn(line, steps = 20, k = 1) {
    for (let i = 0; i + 1 < line.length; i++) { const [r, y] = line[i], [q, z] = line[i + 1], l = Math.hypot(z - y, r - q) || 1, a = (z - y) / l, b = (r - q) / l;
      for (let j = 0; j < steps; j++) { const [u, v] = [j, j + 1].map(t => t / steps * 2 * Math.PI), p = (R, Y, t) => [Math.cos(t) * R, Y, Math.sin(t) * R], n = t => [Math.cos(t) * a, b, Math.sin(t) * a]; this.tri([p(r, y, u), p(q, z, u), p(q, z, v)], [n(u), n(u), n(v)], k); this.tri([p(r, y, u), p(q, z, v), p(r, y, v)], [n(u), n(v), n(v)], k) } }
    return this;
  }
}
function shapes() {
  const s = {}, make = (name, f) => { const x = new Shape(); f(x); s[name] = x.d };
  make("ball", x => { const A = 14, B = 20, p = (i, j) => { const u = i / A * Math.PI, v = j / B * 2 * Math.PI; return [Math.sin(u) * Math.cos(v), Math.cos(u), Math.sin(u) * Math.sin(v)] }; for (let i = 0; i < A; i++) for (let j = 0; j < B; j++) { const q = [p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1)]; x.tri([q[0], q[1], q[2]], [q[0], q[1], q[2]]); x.tri([q[0], q[2], q[3]], [q[0], q[2], q[3]]) } });
  make("box", x => x.box(0, .5, 0, 1, 1, 1, 1, .03));
  make("road", x => { for (let i = 0; i < 12; i++) for (let j = 0; j < 4; j++) { const a = -i / 12, b = -(i + 1) / 12, c = j / 4 - .5, d = c + .25; x.quad([c, 0, a], [d, 0, a], [d, 0, b], [c, 0, b], [0, 1, 0]) } });
  make("crate", x => { x.box(0, .8, 0, 1.42, 1.5, 1.42, .72); for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) x.box(a * .68, .8, b * .68, .24, 1.62, .24, 1); for (const y of [.12, 1.5]) for (const t of [-1, 1]) { x.box(0, y, t * .69, 1.5, .24, .2, 1); x.box(t * .69, y, 0, .2, .24, 1.5, 1) } for (const y of [.45, .8, 1.15]) for (const t of [-1, 1]) x.box(0, y, t * .715, 1.2, .3, .04, .86, .01) });
  make("base", x => x.box(0, .1, 0, 1.5, .2, 1.5, 1));
  make("bar", x => { const n = 22; for (let i = 0; i < n; i++) { const p = t => { const a = t / n * Math.PI; return [Math.cos(a) * .62, Math.sin(a) * .62] }, [a, b] = p(i), [c, d] = p(i + 1); for (let k = 0; k < 8; k++) { const q = (X, Y, t, e) => { const l = Math.hypot(X, Y) || 1, u = t / 8 * 2 * Math.PI, w = Math.cos(u) * .06; return e ? [X / l * Math.cos(u), Y / l * Math.cos(u), Math.sin(u)] : [X + X / l * w, Y + Y / l * w, Math.sin(u) * .06] }; x.tri([q(a, b, k), q(c, d, k), q(c, d, k + 1)], [q(a, b, k, 1), q(c, d, k, 1), q(c, d, k + 1, 1)]); x.tri([q(a, b, k), q(c, d, k + 1), q(a, b, k + 1)], [q(a, b, k, 1), q(c, d, k + 1, 1), q(a, b, k + 1, 1)]) } } });
  make("wedge", x => { const h = .3, arc = Array.from({ length: 11 }, (_, i) => { const a = (i / 10 - .5) * 1.05; return [Math.cos(a) * 1.05 - .62, Math.sin(a) * 1.05, Math.cos(a), Math.sin(a)] }), tip = [-.62, 0];
    for (const y of [-h, h]) for (let i = 0; i < 10; i++) x.tri([[tip[0], y, 0], [arc[i][0], y, arc[i][1]], [arc[i + 1][0], y, arc[i + 1][1]]], [0, Math.sign(y), 0]);
    for (let i = 0; i < 10; i++) x.quad([arc[i][0], -h, arc[i][1]], [arc[i + 1][0], -h, arc[i + 1][1]], [arc[i + 1][0], h, arc[i + 1][1]], [arc[i][0], h, arc[i][1]], [arc[i][2], 0, arc[i][3]], .72);
    for (const e of [arc[0], arc[10]]) { const n = unit([-Math.abs(e[1]), 0, (e[0] - tip[0]) * Math.sign(e[1])]); x.quad([tip[0], -h, 0], [e[0], -h, e[1]], [e[0], h, e[1]], [tip[0], h, 0], n) } });
  make("jar", x => x.turn([[0, 0], [.5, 0], [.56, .06], [.56, .9], [.4, 1.06], [.4, 1.12]], 22).turn([[.46, 1.1], [.46, 1.3], [.42, 1.34], [0, 1.34]], 22, .5));
  make("pipe", x => x.turn([[.5, 0], [.5, 1]], 20).turn([[.6, .02], [.6, .12], [.5, .12]], 20, .7).turn([[.6, .88], [.6, .98], [.5, .98]], 20, .7));
  make("arch", x => { const n = 26; for (let i = 0; i < n; i++) { const p = (t, r) => { const a = t / n * Math.PI; return [Math.cos(a) * r, Math.sin(a) * r] }; for (const [r, s] of [[1, -1], [1.13, 1]]) { const [a, b] = p(i, r), [c, d] = p(i + 1, r), m = p(i + .5, s); x.quad([a, b, -.5], [c, d, -.5], [c, d, .5], [a, b, .5], [m[0], m[1], 0], s < 0 ? .8 : 1) } for (const z of [-.5, .5]) { const a = p(i, 1), b = p(i + 1, 1), c = p(i + 1, 1.13), d = p(i, 1.13); x.quad([...a, z], [...b, z], [...c, z], [...d, z], [0, 0, Math.sign(z)], 1.15) } } });
  make("star", x => { const p = Array.from({ length: 10 }, (_, i) => { const a = i / 10 * 2 * Math.PI + Math.PI / 2, r = i % 2 ? .46 : 1; return [Math.cos(a) * r, Math.sin(a) * r, 0] }); for (const s of [-1, 1]) for (let i = 0; i < 10; i++) { const t = [[0, 0, s * .34], p[i], p[(i + 1) % 10]]; let n = unit(cross(t[1].map((v, k) => v - t[0][k]), t[2].map((v, k) => v - t[0][k]))); if (n[2] * s < 0) n = n.map(v => -v); x.tri(t, n) } });
  make("rock", x => { const A = 7, B = 10, p = (i, j) => { const u = i / A * Math.PI, v = j % B / B * 2 * Math.PI, r = .8 + .35 * hash((i === 0 || i === A ? i * 99 : i * 17 + j % B) + 3); return [Math.sin(u) * Math.cos(v) * r, Math.cos(u) * r * .7 + .25, Math.sin(u) * Math.sin(v) * r] }; for (let i = 0; i < A; i++) for (let j = 0; j < B; j++) for (const t of [[p(i, j), p(i + 1, j), p(i + 1, j + 1)], [p(i, j), p(i + 1, j + 1), p(i, j + 1)]]) { let n = cross(t[1].map((v, k) => v - t[0][k]), t[2].map((v, k) => v - t[0][k])); if (dot(n, t[0].map((v, k) => v + t[1][k] + t[2][k])) < 0) n = n.map(v => -v); if (Math.hypot(...n) > 1e-6) x.tri(t, unit(n)) } });
  return s;
}

// ---- the levels ----
export const LEVELS = [
  { name: "The pantry", sky: ["#8fd0ff", "#fff0d2"], road: "#f0c98d", edge: "#c98a4b", ground: "#b5763c", props: ["#e8543a", "#4fa36b", "#f0b83a", "#5b8bd8", "#d9739b"], day: 1, crate: "#c98644" },
  { name: "The sewer", sky: ["#06211f", "#2f7f6d"], road: "#4d6e66", edge: "#2c4640", ground: "#2fb58c", props: ["#8a5a3a", "#6b7f7a", "#a3693c"], day: .5, crate: "#8c6a45" },
  { name: "The city", sky: ["#0b1030", "#ff7a59"], road: "#4a4e68", edge: "#2b2e45", ground: "#20233a", props: ["#2f3557", "#3a3f66", "#272c4a"], day: .55, crate: "#b8743a" },
  { name: "The validator", sky: ["#0a0618", "#5b2bb8"], road: "#2c2745", edge: "#171328", ground: "#120e22", props: ["#1d1934", "#241f40"], day: .5, crate: "#5b4fa8" },
  { name: "The moon", sky: ["#020308", "#2a3350"], road: "#b9bfcc", edge: "#7f8798", ground: "#969dac", props: ["#a4abba", "#868d9c", "#c3c8d3"], day: .85, crate: "#c9793a" },
].map(l => ({ ...l, sky: l.sky.map(rgb), road: rgb(l.road), edge: rgb(l.edge), ground: rgb(l.ground), props: l.props.map(rgb), crate: rgb(l.crate) }));
export const levelOf = i => LEVELS[Math.floor(i / 200) % LEVELS.length];
const RED = rgb("#f0502f"), DARK = rgb("#cf3415"), PINK = rgb("#f7a690"), BLACK = rgb("#17120f"), WHITE = [1, 1, 1], CHEESE = rgb("#ffc42e"), HOLE = rgb("#dd8800"), WOOD = rgb("#d9a566"), STEEL = rgb("#c9d0da"), WARN = rgb("#ff3b30");

const HEAD = "#version 300 es\nprecision highp float;";
const BEND = `uniform vec3 bend; vec3 bent(vec3 p) { float z = max(-p.z - 4., 0.); return p + vec3(bend.x * z * z, -bend.y * z * z, 0.); }`;
const VERT = HEAD + `in vec3 p, n; in float k; uniform mat4 see, sun, model; ${BEND} out vec3 P, N, Q; out float K; out vec4 L; void main() { vec4 w = model * vec4(p, 1.); P = w.xyz; Q = p; K = k; mat3 m = mat3(model); N = mat3(cross(m[1], m[2]), cross(m[2], m[0]), cross(m[0], m[1])) * n; L = sun * w; gl_Position = see * vec4(bent(P), 1.); }`;
const FRAG = HEAD + `precision highp sampler2DShadow;
in vec3 P, N, Q; in float K; in vec4 L; uniform vec3 eye, light, tint, fog, skylight; uniform float shine, kind, day, walked, seed; uniform sampler2DShadow shade; out vec4 o;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  vec3 n = normalize(N), v = normalize(eye - P), base = tint * K; float glow = 0., gloss = shine, along = P.z - walked;
  if (kind == 1.) { float a = abs(P.x), line = smoothstep(.06, .03, abs(a - ${(LANE / 2).toFixed(3)})) * step(.35, fract(along / ${ROW.toFixed(1)})); float t = floor(along / ${ROW.toFixed(1)}); base *= mod(t, 2.) < .5 ? 1. : .93; base = mix(base, base * 1.5 + .05, line * .55); base *= mix(1., .55, smoothstep(${(LANE * 1.5 - .05).toFixed(3)}, ${(LANE * 1.5 + .02).toFixed(3)}, a)); }
  if (kind == 2.) { vec2 q = abs(n.x) > .5 ? P.zy - vec2(walked, 0.) : P.xy; vec2 c = floor(q * vec2(1.25, 1.)), f = fract(q * vec2(1.25, 1.)); float w = step(.22, f.x) * step(f.x, .78) * step(.25, f.y) * step(f.y, .8) * step(abs(n.y), .5), on = step(.48, hash(c + seed)); base = mix(base, mix(base * .5, vec3(1., .74, .32), on), w); glow = w * on; }
  if (kind == 3.) glow = 1.;
  if (kind == 4.) { vec2 q = abs(n.x) > .5 ? P.zy - vec2(walked, 0.) : P.xy; float slot = fract(q.y * 2.6), row = floor(q.y * 2.6), c = floor(q.x * 7.); float led = step(.38, slot) * step(slot, .6) * step(.3, fract(q.x * 7.)) * step(abs(n.y), .5) * step(.55, hash(vec2(c, row + seed) + floor(walked * .22 + hash(vec2(c, row)) * 9.))); base = mix(base * (slot < .12 ? .4 : 1.), hash(vec2(c, seed)) > .5 ? vec3(.1, 1., .62) : vec3(.62, .3, 1.), led); glow = led; }
  if (kind == 5.) { base *= .9 + .1 * sin(along * 1.7 + P.x * 1.1) * sin(along * .6 - P.x * 2.); gloss = .5; }
  float d = max(dot(n, light), 0.), s = 1.;
  if (d > 0.) { vec3 q = L.xyz * .5 + .5; if (all(greaterThan(q.xy, vec2(.01))) && all(lessThan(q.xy, vec2(.99)))) { s = 0.; for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) s += texture(shade, vec3(q.xy + vec2(i, j) * 1.2 / 2048., q.z - mix(.004, .0015, d))); s /= 9.; } }
  vec3 col = base * (mix(vec3(.3, .27, .27), skylight * .5 + .3, n.y * .5 + .5) * mix(.75, 1.1, day) + vec3(1., .95, .87) * d * s * mix(.62, .85, day));
  vec3 r = reflect(-v, n), h = normalize(light + v); float f = pow(1. - max(dot(n, v), 0.), 3.);
  col += gloss * (pow(max(dot(n, h), 0.), 60.) * s * .7 + smoothstep(.25, .6, r.y) * .1 + f * .28 * skylight);
  col = mix(col, base * 1.35, glow);
  float z = max(eye.z - P.z, 0.); col = mix(col, fog, 1. - exp(-pow(z / 78., 2.6)));
  o = vec4(pow(clamp(col, 0., 1.), vec3(1. / 2.2)), 1.);
}`;
const DARKV = HEAD + "in vec3 p; uniform mat4 see, model; void main() { gl_Position = see * model * vec4(p, 1.); }", DARKF = HEAD + "void main() {}";
const SKYV = HEAD + "out vec2 q; void main() { q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1.; gl_Position = vec4(q, .9999, 1.); }";
const SKYF = HEAD + `in vec2 q; uniform vec3 up, down; uniform float line, stars, aspect, time; out vec4 o; float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() { float t = clamp((q.y - line) / (1.05 - line), 0., 1.); vec3 c = mix(down, up, pow(t, .62)); vec2 g = vec2(q.x * aspect, q.y) * 26., i = floor(g); float s = step(.93, hash(i)) * smoothstep(.13, .0, length(fract(g) - .5 - (hash(i + 7.) - .5) * .6)); c += s * stars * t * (.6 + .4 * sin(time * 2. + hash(i) * 40.)); vec2 m = vec2((q.x + .42) * aspect, q.y - line - .42); c = mix(c, mix(vec3(1., .93, .78), vec3(1., .95, .9), stars), smoothstep(.125, .118, length(m)) * .92); c += down * .35 * exp(-dot(m, m) * 7.); o = vec4(pow(clamp(c, 0., 1.), vec3(1. / 2.2)), 1.); }`;
const LIGHT = unit([-.5, 1, .42]);

/** Returns `draw(scene)`, or null without WebGL 2. */
export function stage(canvas) {
  const gl = canvas.getContext("webgl2", { antialias: true, alpha: false, preserveDrawingBuffer: !!globalThis.FILM, powerPreference: "high-performance" });
  if (!gl) return null;
  const build = (v, f) => { const p = gl.createProgram(); for (const [k, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const x = gl.createShader(k); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(x)); gl.attachShader(p, x) } ["p", "n", "k"].forEach((n, i) => gl.bindAttribLocation(p, i, n)); gl.linkProgram(p); return p };
  const places = (p, ...names) => Object.fromEntries(names.map(n => [n, gl.getUniformLocation(p, n)]));
  const made = shapes(); let main, dark, sky, U, D, Y, map, frame, empty, mesh = {};
  function setup() {
    main = build(VERT, FRAG); dark = build(DARKV, DARKF); sky = build(SKYV, SKYF);
    U = places(main, "see", "sun", "model", "bend", "eye", "light", "tint", "fog", "skylight", "shine", "kind", "day", "walked", "seed", "shade"); D = places(dark, "see", "model"); Y = places(sky, "up", "down", "line", "stars", "aspect", "time");
    map = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, map); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, 2048, 2048);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    frame = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, frame); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, map, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    empty = gl.createVertexArray(); mesh = {};
    for (const [name, d] of Object.entries(made)) { const a = gl.createVertexArray(); gl.bindVertexArray(a); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.STATIC_DRAW); [[3, 0], [3, 3], [1, 6]].forEach(([n, o], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 28, o * 4) }); mesh[name] = { a, n: d.length / 7 } }
  }
  setup();
  canvas.addEventListener("webglcontextlost", e => e.preventDefault()); canvas.addEventListener("webglcontextrestored", setup);

  let list = [];
  const add = (shape, model, tint, shine = .15, kind = 0, seed = 0, shadow = true) => list.push({ shape, model, tint, shine, kind, seed, shadow });
  function rat(r, time) {
    const g = time * r.pace, air = r.air > 0, flip = r.flip ?? 0, base = times(times(put(r.x, r.y + .5, 0, 1, 1, 1, r.turn ?? 0), times(put(0, 0, 0, 1, 1, 1, 0, flip), put(0, -.5, 0, 1, 1, 1, 0, r.pitch ?? 0, r.roll ?? 0))), put(0, 0, 0, r.wide ?? 1, r.tall ?? 1, r.wide ?? 1)), on = (shape, m, c, s = .8) => add(shape, times(base, m), r.hurt ? mixed(c, WHITE, .15) : c, s);
    const hop = air ? .1 : Math.abs(Math.sin(g)) * .09, bend = air ? -.12 : Math.sin(g * 2) * .06;
    on("ball", put(0, .5 + hop, .24, .43, .4, .56, 0, bend), RED); on("ball", put(0, .53 + hop, -.2, .35, .34, .46, 0, -bend), RED);
    const head = times(base, put(0, .68 + hop * .7, -.66, 1, 1, 1, 0, bend * .8 + (air ? .16 : 0))), h = (shape, m, c, s = .8) => add(shape, times(head, m), c, s);
    h("ball", put(0, 0, 0, .31, .29, .34), RED); h("ball", put(0, -.055, -.29, .17, .15, .26), RED); h("ball", put(0, -.03, -.55, .062), PINK);
    for (const w of [-1, 1]) {
      const flap = Math.sin(g * 2) * .1 + (air ? -.35 : 0);
      h("ball", put(w * .25, .27, .1, .22, .23, .06, w * -.35, flap), DARK); h("ball", put(w * .245, .27, .062, .155, .165, .045, w * -.35, flap), PINK, .2);
      h("ball", put(w * .19, .07, -.24, .05, .065, .06), BLACK, 1.4); h("ball", put(w * .215, .1, -.275, .017), WHITE, 0);
      for (const y of [-.02, -.07]) h("box", put(w * .24, y, -.42, .24, .01, .01, w * .25), BLACK, 0);
      for (const [z, wide, phase] of [[-.34, .22, 0], [.42, .3, 2.2]]) { const a = g + phase + (w > 0 ? .7 : 0), s = air ? (z < 0 ? -.3 : .35) : Math.sin(a) * .3, l = air ? .12 : Math.max(0, Math.cos(a)) * .16; on("ball", put(w * wide, .26 + hop * .5 + l * .5, z + s * .4, .1, .22, .13, 0, s * -1.4), DARK); on("ball", put(w * wide, .07 + l, z + s - .05, .085, .06, .15), PINK) }
    }
    for (let i = 0; i < 13; i++) { const t = i / 12, x = Math.sin(g * 1.1 - i * .5) * .24 * t, y = .47 + hop + Math.sin(t * 2.4) * .24 - t * .1; on("ball", put(x, y, .7 + i * .11, mix(.075, .026, t), mix(.075, .026, t), .13, Math.cos(g * 1.1 - i * .5) * -.8 * t), PINK, .5) }
  }
  /** The rat after a crash: on its bottom, facing the camera, with its head going round and stars above it. `r.dizzy` is how long it has been sitting there. */
  function dizzy(r, time) {
    const t = r.dizzy, sway = Math.sin(t * 2.6) * .07, base = times(put(r.x, r.y, 0, 1, 1, 1, Math.PI + (r.turn ?? 0), 0, sway), put(0, 0, 0, r.wide ?? 1, r.tall ?? 1, r.wide ?? 1)), on = (shape, m, c, s = .8) => add(shape, times(base, m), c, s);
    on("ball", put(0, .42, .06, .45, .47, .42, 0, .12), RED); on("ball", put(0, .4, -.17, .31, .34, .25, 0, .12), PINK, .3); on("ball", put(0, .78, .03, .3, .28, .28), RED);
    for (const w of [-1, 1]) {
      on("ball", put(w * .3, .16, -.28, .15, .14, .27, w * -.35), DARK); on("ball", put(w * .4, .19, -.56, .13, .19, .075, w * -.3, -.2), PINK, .3);
      for (const k of [-1, 0, 1]) on("ball", put(w * .4 + k * .07, .34 - Math.abs(k) * .02, -.6, .042), PINK, .3);
      const hang = Math.sin(t * 2.6 + w) * .12; on("ball", put(w * .43, .5, -.1, .1, .25, .11, 0, .3, w * (.55 + hang)), DARK); on("ball", put(w * (.55 + hang * .2), .29, -.18, .085), PINK, .3);
    }
    const a = t * 3.4, head = times(base, put(Math.sin(a) * .09, 1.1, -.05 + Math.cos(a) * .05, 1.22, 1.22, 1.22, Math.sin(a) * .22, Math.cos(a) * .16 + .04, Math.sin(a) * -.26)), h = (shape, m, c, s = .8) => add(shape, times(head, m), c, s);
    h("ball", put(0, 0, 0, .34, .31, .33), RED); h("ball", put(0, -.08, -.27, .19, .15, .2), RED); h("ball", put(0, -.03, -.47, .068), PINK);
    h("ball", put(.05, -.2, -.35, .055, .1, .03, 0, .25, .12), rgb("#ff6f86"), .6);
    for (const w of [-1, 1]) {
      const flap = Math.sin(a + w) * .14; h("ball", put(w * .3, .25, .06, .24, .24, .06, w * -.15, .1, w * (-.3 + flap)), DARK); h("ball", put(w * .3, .25, .02, .17, .17, .045, w * -.15, .1, w * (-.3 + flap)), PINK, .2);
      h("ball", put(w * .145, .09, -.245, .115, .125, .085, w * -.4), WHITE, .9);
      for (const q of [-1, 1]) h("box", times(put(w * .165, .09, -.335, 1, 1, 1, w * -.4, 0, q * Math.PI / 4), put(0, -.075, 0, .036, .15, .03)), BLACK, .2);
      for (const y of [-.05, -.1]) h("box", put(w * .27, y, -.36, .26, .011, .011, w * .2, 0, w * (y + .07) * 4), BLACK, 0);
    }
    for (let i = 0; i < 12; i++) { const u = i / 11, b = u * 2.1; on("ball", put(.2 + Math.sin(b) * .75, .08, .42 - (1 - Math.cos(b)) * .42, mix(.075, .03, u), mix(.075, .03, u), .1, b + .6), PINK, .5) }
    const pop = smooth(0, .3, t);
    for (let i = 0; i < 5; i++) { const b = i / 5 * 2 * Math.PI + t * 3.1, m = times(put(r.x + Math.cos(b) * .74, r.y + 1.78 + Math.sin(b + t) * .07, Math.sin(b) * .74), put(0, 0, 0, .15 * pop, .15 * pop, .15 * pop, t * 4 + i)); add("star", m, i % 2 ? WHITE : CHEESE, .3, 3) }
  }
  function side(i, z, l, x0) {
    const a = hash(i * 3 + 1), b = hash(i * 7 + 2), c = hash(i * 13 + 5), tint = l.props[Math.floor(hash(i * 5 + 9) * l.props.length)], w = i % 2 ? 1 : -1, x = w * (LANE * 1.5 + x0);
    if (l === LEVELS[0]) { add("box", put(x + w * 1.9, 0, z, 2.6, .5 + b * .5, 3.8), l.edge, .1); add("jar", put(x + w * (1.4 + a * .5), .5 + b * .5, z + .5, 1.15 + c, 1.2 + a * 1.1, 1.15 + c), tint, .9); if (c > .35) add("jar", put(x + w * 2.7, .5 + b * .5, z - 1, .9 + a, 2 + b * 2, .9 + a), l.props[Math.floor(c * 4.9)], .9); if (i % 4 < 2) add("box", put(x + w * 6.5, 0, z, 4, 5 + a * 6, 3.6), mixed(tint, WHITE, .45), .1) }
    else if (l === LEVELS[1]) { add("pipe", put(x + w * .9, .1 + a * 1.3, z + 2.5, .9 + b * .6, 5, .9 + b * .6, 0, -Math.PI / 2), tint, .7); if (i % 6 < 2) add("arch", put(0, -.6, z, 5.6, 6.2, 1.1), l.edge, .3); if (c > .5) add("pipe", put(x + w * 1.6, 0, z, 1, 6, 1), tint, .7) }
    else if (l === LEVELS[2]) { const h = 4 + a * a * 15; add("box", put(x + w * 3.4, 0, z, 4.4, h, 4.2), tint, .1, 2, i); if (c > .6) { add("box", put(x + w * .5, 0, z, .12, 3, .12), l.edge); add("ball", put(x + w * .2, 3, z, .24), rgb("#ffd27a"), 0, 3) } }
    else if (l === LEVELS[3]) { add("box", put(x + w * 1.6, 0, z, 1.8, 4 + a * 2.6, 4.2), tint, .7, 4, i % 11); if (i % 8 < 2) for (const q of [-1, 1]) add("box", put(q * 3.1, 6.2, z, .1, .1, 9), q < 0 ? rgb("#14f195") : rgb("#9945ff"), 0, 3, 0, false) }
    else { add("rock", put(x + w * (1.6 + a * 5), -.2, z, .7 + b * 2, .6 + c * 1.6, .7 + b * 2, a * 6), tint, .05); if (c > .75) add("rock", put(x + w * (9 + a * 6), -.6, z, 4, 3 + b * 4, 4, b * 6), tint, .05) }
  }
  let slow = 0, ratio = Math.min(devicePixelRatio || 1, 2), before = 0;
  /** scene: { at, track, eaten, rat, crumbs, time, speed, shake, close } */
  const draw = scene => {
    if (gl.isContextLost()) return;
    const now = performance.now(); slow = mix(slow, Math.min(now - before, 60), .04); before = now;
    if (slow > 23 && ratio > .8) { ratio *= .85; slow = 12 }
    const w = Math.round(canvas.clientWidth * ratio), h = Math.round(canvas.clientHeight * ratio);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h }
    const { at, time } = scene, first = Math.max(0, Math.floor(at) - 3), l = levelOf(Math.max(0, at)), soon = levelOf(at + 12), t = smooth(0, 1, (at % 200 - 188) / 12), z = i => (at - i) * ROW;
    list = [];
    for (let i = Math.floor((at - 5) / 10) * 10; i < at + 46; i += 10) { const q = levelOf(Math.max(0, i)); add("road", put(0, 0, z(i) + ROW / 2, LANE * 3 + .3, 1, ROW * 10), q.road, .12, 1, 0, false); add("road", put(0, q === LEVELS[1] ? -.45 : -.12, z(i) + ROW / 2, 70, 1, ROW * 10), q.ground, .05, q === LEVELS[1] ? 5 : 0, 0, false); for (const e of [-1, 1]) for (let k = 0; k < 10; k += 2) add("box", put(e * (LANE * 1.5 + .24), -.2, z(i + k + .5), .3, .42, ROW * 2), q.edge, .2) }
    for (let i = Math.floor((at - 4) / 2); i < (at + 42) / 2; i++) side(i + 500, z(i * 2), levelOf(Math.max(0, i * 2)), .5);
    for (let i = first; i < at + 40; i++) {
      const row = scene.track.row(i), q = levelOf(i);
      if (i && i % 200 === 0) { for (const e of [-1, 1]) add("box", put(e * (LANE * 1.5 + .3), 0, z(i - 2), .5, 4.6, .5), RED, .8); add("box", put(0, 4.4, z(i - 2), LANE * 3 + 1.3, 1, .55), RED, .8) }
      const gone = scene.clear !== undefined && i < scene.clear ? 1 - smooth(0, .3, scene.fell) : 1;   // what's behind a crash makes room for it
      if (gone > 0) row.forEach((thing, lane) => {
        const x = (lane - 1) * LANE;
        if (thing === 1 && !(i < at - .2 && scene.eaten?.(i, lane))) { const y = .72 + Math.sin(time * 4 + i) * .07, a = time * 2.6 + i * .35, m = put(x, y, z(i), .66 * gone, .66 * gone, .66 * gone, a, .25); add("wedge", m, CHEESE, .5); for (const [X, Y, r] of [[.1, .13, .13], [.2, -.22, .1], [-.2, 0, .08]]) for (const s of [-1, 1]) add("ball", times(m, put(X, s * .295, Y, r, .03, r)), HOLE, .1, 0, 0, false) }
        if (thing === 3) add("crate", put(x, 0, z(i) - (scene.knock?.[0] === i && scene.knock[1] === lane ? scene.knock[2] * .5 : 0), 1.02 * gone, 1.02 * gone, 1.02 * gone, (hash(i * 3 + lane) - .5) * .16, scene.knock?.[0] === i && scene.knock[1] === lane ? -scene.knock[2] * .5 : 0), q.crate, .2);
        if (thing === 2 && gone === 1) { const shut = scene.snapped === i; add("base", put(x, 0, z(i)), WOOD, .15); add("bar", put(x, .16, z(i) + .1, 1, 1, 1, 0, shut ? -1.45 : -.28), STEEL, 1.2); for (const e of [-1, 0, 1]) add("box", put(x + e * .48, .2, z(i) + .5, .26, .05, .3), WARN, .4, 3); add("box", put(x, .2, z(i) - .1, .16, .2, 1.1), STEEL, 1) }
      });
    }
    if (scene.rat) scene.rat.dizzy === undefined ? rat(scene.rat, time) : dizzy(scene.rat, time);
    for (const c of scene.crumbs ?? []) add(c.star ? "star" : "ball", put(c.at[0], c.at[1], c.at[2], c.size, c.size, c.size, c.star ? c.at[1] * 5 : 0, 0, c.star ? c.at[0] * 4 : 0), c.colour ?? CHEESE, .3, c.star ? 3 : 0);
    // The camera runs behind, and leans into the turns.
    const aspect = w / h, tall = smooth(1.1, .55, aspect), r = scene.rat ?? { x: 0, y: 0 }, close = scene.close ?? 0, sx = Math.sin(time * 71) * (scene.shake ?? 0), sy = Math.cos(time * 83) * (scene.shake ?? 0), fast = scene.speed ?? 0;
    const eye = [mix(r.x * .62 + sx, r.x + 2.4 * Math.sin(time * .35 + .8), close), mix(3.35 + tall * 1 + r.y * .22 + sy, 1.7, close), mix(6.1 + tall * 2.2, 4.1, close)], to = [mix(r.x * .72, r.x * .9, close), mix(1.1 + r.y * .2, .75, close), mix(-7, -1.2, close)];
    const high = scene.high ?? 0; to[1] = mix(to[1], -1.7 - tall * .9, high); to[2] = mix(to[2], -5.5, high);   // a menu covers the lower part, so the rat goes up
    const fell = scene.down ?? 0, swing = Math.sin(time * .5) * .5 * fell;
    [r.x + swing + sx, 2.1 + tall * .5 + sy, 4.9 + tall * 1.7].forEach((v, i) => { eye[i] = mix(eye[i], v, fell) }); [r.x, .98 - tall * .5, -.6].forEach((v, i) => { to[i] = mix(to[i], v, fell) });
    const P = lens(mix(mix(.98, 1.2, fast), .82, fell) + tall * .14, aspect, .1, 170), view = look(eye, to, (scene.lean ?? 0) * -.05), see = times(P, view), bend = [Math.sin(at / 47) * .0016, .0021 + .0005 * Math.sin(at / 31), 0];
    const mid = [0, 0, -15], sun = times(new Float32Array([1 / 11, 0, 0, 0, 0, 1 / 24, 0, 0, 0, 0, -1 / 40, 0, 0, 0, 0, 1]), look(LIGHT.map((v, i) => mid[i] + v * 20), mid, 0)), line = (to[1] - eye[1]) / (to[2] - eye[2]) * 1.2 / Math.tan(.55) - .16;
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame); gl.viewport(0, 0, 2048, 2048); gl.clear(gl.DEPTH_BUFFER_BIT); gl.useProgram(dark); gl.uniformMatrix4fv(D.see, false, sun);
    let bound = null; const use = x => { if (bound !== x.shape) gl.bindVertexArray(mesh[bound = x.shape].a) };
    list.sort((a, b) => a.shape < b.shape ? -1 : a.shape > b.shape ? 1 : 0);
    for (const x of list) if (x.shadow && x.model[14] > -46) { use(x); gl.uniformMatrix4fv(D.model, false, x.model); gl.drawArrays(gl.TRIANGLES, 0, mesh[x.shape].n) }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); gl.clear(gl.DEPTH_BUFFER_BIT);
    const up = mixed(l.sky[0], soon.sky[0], t), down = mixed(l.sky[1], soon.sky[1], t), day = mix(l.day, soon.day, t);
    gl.useProgram(sky); gl.bindVertexArray(empty); bound = null; gl.disable(gl.DEPTH_TEST); gl.uniform3fv(Y.up, up); gl.uniform3fv(Y.down, down); gl.uniform1f(Y.line, line); gl.uniform1f(Y.stars, mix(l === LEVELS[0] || l === LEVELS[1] ? 0 : 1, soon === LEVELS[0] || soon === LEVELS[1] ? 0 : 1, t)); gl.uniform1f(Y.aspect, aspect); gl.uniform1f(Y.time, time); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.enable(gl.DEPTH_TEST);
    gl.useProgram(main); gl.uniformMatrix4fv(U.see, false, see); gl.uniformMatrix4fv(U.sun, false, sun); gl.uniform3fv(U.bend, bend); gl.uniform3fv(U.eye, eye); gl.uniform3fv(U.light, LIGHT); gl.uniform3fv(U.fog, down); gl.uniform3fv(U.skylight, mixed(down, WHITE, .35)); gl.uniform1f(U.day, day); gl.uniform1f(U.walked, at * ROW); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, map); gl.uniform1i(U.shade, 0);
    for (const x of list) { use(x); gl.uniformMatrix4fv(U.model, false, x.model); gl.uniform3fv(U.tint, x.tint); gl.uniform1f(U.shine, x.shine); gl.uniform1f(U.kind, x.kind); gl.uniform1f(U.seed, x.seed); gl.drawArrays(gl.TRIANGLES, 0, mesh[x.shape].n) }
    draw.count = list.length;
  };
  return draw;
}
