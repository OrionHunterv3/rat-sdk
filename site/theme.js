"use strict";
// The switch between dark and light is a moon that turns into a sun. A shader draws it, and only runs while it moves.
(() => {
  const root = document.documentElement, lamp = document.getElementById("lamp"), canvas = lamp.firstElementChild;
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const isDay = () => root.dataset.theme === "light";
  const say = () => {
    lamp.setAttribute("aria-checked", String(!isDay()));
    document.querySelector('meta[name="theme-color"]').content = isDay() ? "#ffffff" : "#0b0d11";
  };

  const FRAGMENT = `precision highp float;
uniform vec2 size; uniform float day, time;
float hash(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
vec3 hash3(vec3 p) { return vec3(hash(p), hash(p + 17.1), hash(p + 41.7)); }
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { float a = .5, s = 0.; for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + 7.; a *= .5; } return s; }
// Bowls with raised rims.
float craters(vec3 p) {
  vec3 i = floor(p), f = fract(p); float h = 0.;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    vec3 c = vec3(float(x), float(y), float(z)), k = hash3(i + c);
    float d = length(c + k * .8 - f) / (.22 + .3 * k.x);
    h += d < 1. ? (d * d - 1.) * .6 + .28 * smoothstep(.65, 1., d) : .28 * exp(-(d - 1.) * 7.);
  }
  return h;
}
float height(vec3 p) { return craters(p * 1.9) * .11 + craters(p * 4.3 + 3.) * .04 + fbm(p * 7.) * .03; }
void main() {
  float R = size.y * .33, px = 1.5 / R;
  vec2 p = (gl_FragCoord.xy - size * .5) / R; float d = length(p);
  // Its glow, which fades out before the edge.
  float halo = max(d - 1., 0.), glow = mix(.20 * exp(-halo * 7.), .62 * exp(-halo * 4.6), day) * smoothstep(1.5, 1.1, d);
  vec4 color = vec4(mix(vec3(.72, .78, .95), vec3(1., .60, .12), day) * glow, glow);
  if (d < 1. + px) {
    vec3 n = vec3(p, sqrt(max(1. - d * d, 0.)));
    // It turns once as it changes, and slowly under the pointer.
    float a = time * .25 + day * 6.2832; mat2 spin = mat2(cos(a), -sin(a), sin(a), cos(a));
    vec3 q = n; q.xz = spin * q.xz;
    vec3 light = normalize(vec3(-.62, .5, .62)); vec3 l = light; l.xz = spin * l.xz;
    float e = .012, h0 = height(q);
    vec3 g = vec3(height(q + vec3(e,0,0)), height(q + vec3(0,e,0)), height(q + vec3(0,0,e))) - h0; g /= e;
    vec3 bump = normalize(q - .9 * (g - dot(g, q) * q));
    float seas = smoothstep(.38, .62, fbm(q * 1.6 + 4.));
    vec3 moon = mix(vec3(.50, .50, .53), vec3(.93, .91, .87), seas) * (.06 + 1.25 * pow(max(dot(bump, l), 0.), .85));
    float boil = fbm(q * 3.2 + vec3(0., time * .12, 0.)); float grain = fbm(q * 8. + boil * 3. + time * .08);
    float heat = clamp(boil * .75 + grain * .65, 0., 1.);
    vec3 sun = mix(vec3(.93, .27, .02), vec3(1., .66, .10), smoothstep(.35, .62, heat)); sun = mix(sun, vec3(1., .95, .66), smoothstep(.6, .85, heat));
    sun *= .62 + .55 * pow(n.z, .55); sun += vec3(1., .93, .7) * .35 * pow(max(dot(n, light), 0.), 5.);
    vec3 ball = mix(moon, sun, smoothstep(.3, .7, day));
    color = mix(vec4(ball, 1.), color, smoothstep(1. - px, 1. + px, d));
  }
  gl_FragColor = color;
}`;
  const VERTEX = "attribute vec2 a; void main() { gl_Position = vec4(a, 0., 1.); }";
  const gl = canvas.getContext("webgl", { antialias: false });
  let at = isDay() ? 1 : 0, clock = 3, hovered = false, playing = false, draw = () => {};
  const setup = () => {
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return false;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const where = gl.getAttribLocation(program, "a");
    gl.enableVertexAttribArray(where); gl.vertexAttribPointer(where, 2, gl.FLOAT, false, 0, 0);
    const scale = Math.max(2, Math.min(3, devicePixelRatio || 1));
    canvas.width = canvas.height = Math.round(36 * scale);
    gl.viewport(0, 0, canvas.width, canvas.height);
    const u = (n) => gl.getUniformLocation(program, n), day = u("day"), time = u("time");
    gl.uniform2f(u("size"), canvas.width, canvas.height);
    draw = () => { gl.uniform1f(day, at); gl.uniform1f(time, clock); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    return true;
  };
  const flat = () => lamp.classList.add("flat");
  if (!gl || !setup()) flat();
  canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); flat(); draw = () => {}; });

  let begin = 0, start = at;
  const play = () => {
    if (playing) return;
    playing = true;
    let last = performance.now();
    requestAnimationFrame(function frame(now) {
      clock += Math.min(Math.max(now - last, 0), 50) / 1000; last = now;
      const t = Math.min(Math.max((now - begin) / 750, 0), 1), end = isDay() ? 1 : 0;
      at = start + (end - start) * (t < 0.5 ? 4 * t * t * t : 1 - (2 - 2 * t) ** 3 / 2);
      draw();
      playing = t < 1 || (hovered && !calm);
      if (playing) requestAnimationFrame(frame);
    });
  };
  lamp.onpointerenter = () => { hovered = true; play(); };
  lamp.onpointerleave = () => { hovered = false; };
  lamp.onclick = () => {
    const swap = () => {
      root.dataset.theme = isDay() ? "dark" : "light";
      try { localStorage.setItem("theme", root.dataset.theme); } catch {}
      say();
      if (calm) { at = isDay() ? 1 : 0; start = at; draw(); }
      else { start = at; begin = performance.now(); play(); }
    };
    // The new colours spread out from the switch.
    const box = lamp.getBoundingClientRect(), x = box.left + box.width / 2, y = box.top + box.height / 2;
    root.style.setProperty("--x", `${x}px`); root.style.setProperty("--y", `${y}px`);
    root.style.setProperty("--far", `${Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))}px`);
    if (calm || !document.startViewTransition) swap(); else document.startViewTransition(swap);
  };
  say();
  draw();
})();
