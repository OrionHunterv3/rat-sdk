// Draws the pit on a plain canvas: a floor in perspective, walls that rise, and snakes made of shaded balls.
const TAU = Math.PI * 2, mix = (a, b, t) => a + (b - a) * t, clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const ease = t => t * t * (3 - 2 * t);
export const COLORS = [{ body: [34, 139, 96], band: [22, 104, 72] }, { body: [222, 72, 38], band: [176, 48, 22] }];
const LOOK = {
  light: { floor: ["#f6f4ef", "#efece5"], edge: "#d9d4c8", soon: "222,72,38", top: [250, 249, 246], front: [214, 209, 198], side: [230, 226, 217], shadow: "60,50,30" },
  dark: { floor: ["#171b22", "#1c212a"], edge: "#2b323e", soon: "240,102,79", top: [70, 78, 93], front: [38, 44, 55], side: [50, 57, 70], shadow: "0,0,0" },
};
const css = ([r, g, b], a = 1) => `rgba(${r | 0},${g | 0},${b | 0},${a})`;
function ball(color, grey = 0, shine = .16) {
  const c = document.createElement("canvas"); c.width = c.height = 96; const x = c.getContext("2d"), m = color.reduce((a, b) => a + b) / 3, [r, g, b] = color.map(v => mix(v, m * .6 + 90, grey));
  const s = x.createRadialGradient(36, 30, 4, 48, 48, 47); s.addColorStop(0, css([mix(r, 255, shine), mix(g, 255, shine), mix(b, 255, shine)])); s.addColorStop(.3, css([mix(r, 255, .12), mix(g, 255, .12), mix(b, 255, .12)])); s.addColorStop(.72, css([r * .92, g * .92, b * .92])); s.addColorStop(1, css([r * .7, g * .7, b * .7]));
  x.fillStyle = s; x.beginPath(); x.arc(48, 48, 46.5, 0, TAU); x.fill(); return c;
}
export function scene(canvas, themeOf = () => "light") {
  const ctx = canvas.getContext("2d"), balls = COLORS.map(c => [ball(c.body), ball(c.band), ball(c.body, 1), ball(c.band, 1), ball(c.body, 0, .55), ball(c.body, 1, .55)]);
  let W = 0, H = 0, dpr = 1, k = 1, ox = 0, oy = 0;
  // The camera looks down at the pit from the front. A point has x to the right, z towards the viewer and y up.
  const tilt = .95, far = 46, S = Math.sin(tilt), C = Math.cos(tilt);
  const raw = (x, y, z) => { const X = x - 8, Z = z - 8, d = far - Z * C - y * S, v = far / d; return [X * v, (Z * S - y * C) * v, v] };
  const at = (x, y, z) => { const [a, b, v] = raw(x, y, z); return [ox + a * k, oy + b * k, v * k] };
  function fit() {
    const r = canvas.getBoundingClientRect(); dpr = Math.min(devicePixelRatio || 1, 2); W = r.width; H = r.height; canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    const [l, , ] = raw(0, 0, 16), [, t] = raw(0, 1, 0), [, b] = raw(0, 0, 16); k = Math.min((W - 8) / (-2 * l), (H - 8) / (b - t)); ox = W / 2; oy = H / 2 - (t + b) / 2 * k;
  }
  const quad = (p, fill) => { ctx.fillStyle = fill; ctx.beginPath(); p.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); ctx.fill() };
  function box(x, z, w, d, h, look) {
    const g = .04, a = x + g, b = x + w - g, n = z + g, f = z + d - g;
    quad([at(a, h, f), at(b, h, f), at(b, 0, f), at(a, 0, f)], css(look.front));
    if (b < 8) quad([at(b, h, n), at(b, h, f), at(b, 0, f), at(b, 0, n)], css(look.side)); if (a > 8) quad([at(a, h, n), at(a, h, f), at(a, 0, f), at(a, 0, n)], css(look.side));
    quad([at(a, h, n), at(b, h, n), at(b, h, f), at(a, h, f)], css(look.top));
  }
  function cheese(x, z, now, look) {
    const y = .16 + Math.sin(now / 380) * .06, p = (a, b, c) => at(x + .5 + a, y + b, z + .5 + c), s = at(x + .5, 0, z + .5);
    ctx.fillStyle = `rgba(${look.shadow},.16)`; ctx.beginPath(); ctx.ellipse(s[0], s[1], .4 * s[2], .22 * s[2], 0, 0, TAU); ctx.fill();
    const A = p(-.42, .42, .1), B = p(.4, .42, -.3), D = p(.4, .42, .34), a = p(-.42, 0, .1), b = p(.4, 0, -.3), d = p(.4, 0, .34);
    quad([B, D, d, b], "#e8a317"); quad([A, D, d, a], "#ffc93c"); quad([A, B, D], "#ffe08a");
    ctx.fillStyle = "#e09a12"; for (const [u, v, r] of [[.3, .5, .07], [.62, .32, .09], [.8, .7, .06]]) { const q = [mix(mix(a[0], d[0], u), mix(A[0], D[0], u), v), mix(mix(a[1], d[1], u), mix(A[1], D[1], u), v)]; ctx.beginPath(); ctx.ellipse(q[0], q[1], r * s[2], r * s[2] * .9, 0, 0, TAU); ctx.fill() }
  }
  /** The middle line of a snake, with round corners. `f` is how far it is into the turn. */
  function line(was, is, f, bump) {
    const cell = c => [(c & 15) + .5, (c >> 4) + .5], p = is.map(cell);
    if (bump !== null) { const h = cell(was.at(-1)), t = Math.sin(clamp(f * 1.6) * Math.PI) * .42 + clamp(f) * .1; p[p.length - 1] = h; p.push([h[0] + (cell(bump)[0] - h[0]) * t, h[1] + (cell(bump)[1] - h[1]) * t]) }
    else { const h = cell(was.at(-1)), n = p.length - 1; p[n] = [mix(h[0], p[n][0], f), mix(h[1], p[n][1], f)] }
    const i = was.indexOf(is[0]); if (i > 0) { const t = cell(was[i - 1]); p.unshift([mix(t[0], p[0][0], f), mix(t[1], p[0][1], f)]) }
    let q = p; for (let r = 0; r < 2; r++) { const o = [q[0]]; for (let j = 0; j < q.length - 1; j++) { const [a, b] = [q[j], q[j + 1]]; if (j) o.push([mix(a[0], b[0], .25), mix(a[1], b[1], .25)]); if (j < q.length - 2) o.push([mix(a[0], b[0], .75), mix(a[1], b[1], .75)]) } o.push(q.at(-1)); q = o }
    return q;
  }
  function beads(q, gap) { const out = []; let left = 0, total = 0; for (let j = q.length - 1; j > 0; j--) { const [a, b] = [q[j], q[j - 1]], d = Math.hypot(a[0] - b[0], a[1] - b[1]); for (let s = left; s < d; s += gap) out.push([mix(a[0], b[0], s / d), mix(a[1], b[1], s / d), total + s]); left = d ? (left - d) - Math.floor((left - d) / gap) * gap : left; total += d } return [out, total] }
  /** `was` and `is` are two turns that follow each other, and `f` goes from 0 to 1 between them. `over` counts from 0 once the fight has ended. */
  function draw(was, is, f, now = 0, over = 0, winner = null) {
    if (!W) fit(); const look = LOOK[themeOf()] ?? LOOK.light; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    quad([at(0, 0, 0), at(16, 0, 0), at(16, 0, 16), at(0, 0, 16)], look.edge);
    for (let z = 1; z < 15; z++) for (let x = 1; x < 15; x++) quad([at(x, 0, z), at(x + 1, 0, z), at(x + 1, 0, z + 1), at(x, 0, z + 1)], look.floor[x + z & 1]);
    // The cells where the walls come up next
    const near = is.soon <= 5 && is.wall < 5 ? (1 - (is.soon - f) / 6) * (.55 + .45 * Math.sin(now / 110)) * .5 : 0;
    if (near > 0) { const r = is.wall + 1; for (let c = r; c <= 15 - r; c++) for (const [x, z] of new Set([[c, r], [c, 15 - r], [r, c], [15 - r, c]])) quad([at(x, 0, z), at(x + 1, 0, z), at(x + 1, 0, z + 1), at(x, 0, z + 1)], `rgba(${look.soon},${near})`) }
    const things = [], rise = ring => ring === 0 ? .8 : ring < is.wall || ring <= was.wall ? .8 : ring === is.wall ? .8 * ease(clamp(f * 1.3)) : 0;
    for (let i = 0; i < 256; i++) { const x = i & 15, z = i >> 4, h = rise(Math.min(x, z, 15 - x, 15 - z)); if (h > .01) things.push([z + 1, () => box(x, z, 1, 1, h, look)]) }
    if (is.cheese) things.push([(is.cheese >> 4) + .8, () => cheese(is.cheese & 15, is.cheese >> 4, now, look)]);
    is.bodies.forEach((body, i) => {
      const bump = is.out?.[i] ? is.to[i] : null, q = line(was.bodies[i], body, f, bump), [b, long] = beads(q, .07), lost = over > 0 && (winner === 1 - i || winner === 2), n = b.length;
      ctx.fillStyle = `rgba(${look.shadow},.16)`; for (let j = 0; j < n; j += 4) { const s = at(b[j][0] + .12, 0, b[j][1] + .16); ctx.beginPath(); ctx.ellipse(s[0], s[1], .37 * s[2], .26 * s[2], 0, 0, TAU); ctx.fill() }
      b.forEach(([x, z, d], j) => {
        const end = clamp((long - d) / 1.4), r = j === 0 ? .5 : mix(.12, .4, Math.sqrt(end)), drop = lost ? clamp(over * 2.2 - (j / n) * 1.2) : 0, y = r * .9 + (lost ? Math.sin(drop * Math.PI) * .7 : winner === i && over ? Math.abs(Math.sin(now / 170 - d * .8)) * .22 * clamp(over) : 0), size = r * (1 - drop * .45);
        things.push([z + .5 + (j === 0 ? .12 : -j * 1e-5), () => { const s = at(x, y, z), w = size * s[2] * 2; ctx.globalAlpha = 1 - drop * .55; ctx.drawImage(balls[i][j ? (Math.floor(d / .85) & 1) + (drop > .3 ? 2 : 0) : drop > .3 ? 5 : 4], s[0] - w / 2, s[1] - w / 2, w, w); if (j === 0) face(x, y, z, b, is.ways[i], drop, now, i); ctx.globalAlpha = 1 }]);
      });
    });
    things.sort((a, b) => a[0] - b[0]); for (const [, paint] of things) paint();
  }
  function face(x, y, z, b, way, drop, now, i) {
    let [dx, dz] = [[0, -1], [1, 0], [0, 1], [-1, 0]][way]; const c = b[Math.min(2, b.length - 1)], l = Math.hypot(x - c[0], z - c[1]); if (l > .05) dx = (x - c[0]) / l, dz = (z - c[1]) / l;
    if ((now / 260 + i * 5 | 0) % 7 === 0 && !drop) { const a = at(x + dx * .4, y - .05, z + dz * .4), e = at(x + dx * .8, y - .02, z + dz * .8); ctx.strokeStyle = "#c2183c"; ctx.lineWidth = Math.max(1.5, a[2] * .07); ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(e[0], e[1]); ctx.stroke() }
    for (const side of [-1, 1]) { const s = at(x + dx * .22 - dz * .25 * side, y + .3, z + dz * .22 + dx * .25 * side), r = s[2] * .15; ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(s[0], s[1], r, 0, TAU); ctx.fill();
      if (drop > .3) { ctx.strokeStyle = "#222"; ctx.lineWidth = r * .35; ctx.beginPath(); for (const u of [-1, 1]) { ctx.moveTo(s[0] - r * .5, s[1] - r * .5 * u); ctx.lineTo(s[0] + r * .5, s[1] + r * .5 * u) } ctx.stroke() }
      else { ctx.fillStyle = "#14161a"; ctx.beginPath(); ctx.arc(s[0] + dx * r * .38, s[1] + dz * r * .3, r * .58, 0, TAU); ctx.fill() } }
  }
  return { fit, draw };
}
