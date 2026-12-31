// The drum: one ball for each ticket, up to 90 of them, in a glass bowl.
export const HUES = ["#d5330d", "#2f7fd6", "#e0a100", "#0b8f62", "#8a5fd1", "#e06a9b", "#1f9d8b", "#7a5a3c"];
export function drum(canvas, still) {
  const c = canvas.getContext("2d"), R = 200, r = () => balls.length > 60 ? 15 : balls.length > 30 ? 18 : balls.length > 12 ? 23 : 29;
  let balls = [], spin = 0, won = null, rise = 0, last = 0, awake = 0, loop = 0;
  const wake = () => { awake = performance.now() + 5000; if (!loop) { last = performance.now(); loop = requestAnimationFrame(frame) } };
  function step(dt) {
    const s = r();
    for (const b of balls) {
      if (b === won) continue;
      b.vy += 900 * dt; if (spin) { b.vx += (-b.y * 7 + (Math.random() - .5) * 2600) * spin * dt; b.vy += (b.x * 7 - 1250 + (Math.random() - .5) * 2600) * spin * dt }
      b.vx *= .996; b.vy *= .996; b.x += b.vx * dt; b.y += b.vy * dt; b.a += b.vx / s * dt;
      const d = Math.hypot(b.x, b.y), most = R - s - 3; if (d > most) { const nx = b.x / d, ny = b.y / d, v = b.vx * nx + b.vy * ny; b.x = nx * most; b.y = ny * most; if (v > 0) { b.vx -= 1.45 * v * nx; b.vy -= 1.45 * v * ny } }
    }
    for (let i = 0; i < balls.length; i++) for (let j = i + 1; j < balls.length; j++) {
      const a = balls[i], b = balls[j]; if (a === won || b === won) continue; const x = b.x - a.x, y = b.y - a.y, d = Math.hypot(x, y) || 1, over = 2 * s - d; if (over <= 0) continue;
      const nx = x / d, ny = y / d; a.x -= nx * over / 2; a.y -= ny * over / 2; b.x += nx * over / 2; b.y += ny * over / 2; const v = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny; if (v < 0) { const p = v * .72; a.vx += p * nx; a.vy += p * ny; b.vx -= p * nx; b.vy -= p * ny }
    }
  }
  function ball(b, x, y, s) {
    c.save(); c.translate(x, y); const g = c.createRadialGradient(-s * .35, -s * .42, s * .1, 0, 0, s); g.addColorStop(0, "#ffffffb0"); g.addColorStop(.35, "#ffffff18"); g.addColorStop(1, "#0000003a");
    c.beginPath(); c.arc(0, 0, s, 0, 7); c.fillStyle = b.hue; c.fill(); c.rotate(b === won ? 0 : b.a); c.beginPath(); c.arc(0, 0, s * .58, 0, 7); c.fillStyle = "#fff"; c.fill(); c.fillStyle = "#14171d"; c.font = `700 ${s * (b.n > 99 ? .5 : .66)}px Figtree, sans-serif`; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(b.n, 0, s * .04);
    c.restore(); c.save(); c.translate(x, y); c.beginPath(); c.arc(0, 0, s, 0, 7); c.fillStyle = g; c.fill(); c.restore();
  }
  function draw() {
    const w = canvas.clientWidth, h = canvas.clientHeight, k = Math.min(devicePixelRatio || 1, 2), css = getComputedStyle(document.documentElement), dark = document.documentElement.dataset.theme !== "light";
    if (canvas.width !== Math.round(w * k)) { canvas.width = Math.round(w * k); canvas.height = Math.round(h * k) }
    const z = Math.min(w / 440, h / 470) * k; c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, canvas.width, canvas.height); c.setTransform(z, 0, 0, z, canvas.width / 2, 212 * z);
    c.fillStyle = dark ? "#ffffff10" : "#00000010"; c.beginPath(); c.ellipse(0, 238, 132, 11, 0, 0, 7); c.fill();
    c.fillStyle = dark ? "#2a303b" : "#e3e6ea"; c.beginPath(); c.moveTo(-78, 180); c.lineTo(78, 180); c.lineTo(108, 236); c.lineTo(-108, 236); c.closePath(); c.fill(); c.fillStyle = "#d5330d"; c.fillRect(-111, 230, 222, 8);
    let g = c.createRadialGradient(-60, -80, 20, 0, 0, R); g.addColorStop(0, dark ? "#1b212b" : "#ffffff"); g.addColorStop(1, dark ? "#10141b" : "#eef2f6"); c.beginPath(); c.arc(0, 0, R, 0, 7); c.fillStyle = g; c.fill();
    c.save(); c.beginPath(); c.arc(0, 0, R - 2, 0, 7); c.clip(); for (const b of balls) if (b !== won) ball(b, b.x, b.y, r()); c.restore();
    c.lineWidth = 5; c.strokeStyle = dark ? "#3a4250" : "#d3d8df"; c.beginPath(); c.arc(0, 0, R, 0, 7); c.stroke(); c.lineWidth = 9; c.lineCap = "round"; c.strokeStyle = dark ? "#ffffff1c" : "#ffffffd0"; c.beginPath(); c.arc(0, 0, R - 18, 3.55, 4.4); c.stroke();
    if (won) { const e = 1 - (1 - Math.min(1, rise)) ** 3; ball(won, won.x * (1 - e), won.y * (1 - e) - 6 * e, r() + (76 - r()) * e) }
    if (!balls.length) { c.fillStyle = css.getPropertyValue("--soft"); c.font = "600 19px Figtree, sans-serif"; c.textAlign = "center"; c.fillText("No tickets yet", 0, 6) }
  }
  function frame(now) {
    const dt = Math.min(.033, (now - last) / 1000); last = now; for (let i = 0; i < 3; i++) step(dt / 3); if (won) rise += dt / .7; draw();
    loop = now < awake || spin || (won && rise < 1) ? requestAnimationFrame(frame) : 0;
  }
  addEventListener("resize", () => { if (!loop) draw() }); new MutationObserver(() => { if (!loop) draw() }).observe(document.documentElement, { attributeFilter: ["data-theme"] });
  return {
    /** `list` has the number of each player's tickets. */
    fill(list, fresh) {
      const total = list.reduce((a, b) => a + b, 0), share = total > 90 ? 90 / total : 1, want = []; let n = 0;
      list.forEach((count, i) => { const shown = Math.max(1, Math.round(count * share)); for (let j = 0; j < shown; j++) want.push({ key: `${i}.${j}`, n: n + Math.min(count, Math.floor(j / share) + 1), hue: HUES[i % HUES.length], from: n, to: n + count }); n += count });
      const old = fresh ? new Map() : new Map(balls.map(b => [b.key, b])); won = null; rise = 0;
      balls = want.map((b, i) => old.has(b.key) ? Object.assign(old.get(b.key), b) : { ...b, x: (Math.random() - .5) * 200, y: -110 + Math.random() * 60 - (i % 5) * 4, vx: (Math.random() - .5) * 120, vy: 0, a: (Math.random() - .5) * .8 });
      if (still) { for (let i = 0; i < 700; i++) step(.01); draw() } else wake();
    },
    spin(on) { if (still) return; spin = on ? 1 : 0; wake() },
    /** The ball of the winning ticket comes up. `ticket` counts from 0. */
    win(ticket) { spin = 0; const b = balls.find(b => b.n === ticket + 1) ?? balls.find(b => ticket >= b.from && ticket < b.to); if (!b) return; b.n = ticket + 1; won = b; rise = still ? 1 : 0; still ? draw() : wake() },
  };
}
