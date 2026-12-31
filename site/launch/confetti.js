// Bits of cheese for a good moment.
export function confetti(from) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const c = document.createElement("canvas"), x = c.getContext("2d"), k = Math.min(devicePixelRatio, 2), r = from.getBoundingClientRect(); c.style.cssText = "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:99"; c.width = innerWidth * k; c.height = innerHeight * k; document.body.append(c);
  const bits = Array.from({ length: 70 }, (_, i) => ({ x: r.x + r.width * Math.random(), y: r.y + r.height / 2, vx: (Math.random() - .5) * 760, vy: -420 - Math.random() * 560, a: Math.random() * 7, va: (Math.random() - .5) * 13, s: 7 + Math.random() * 10, hue: ["#f4b72f", "#ffd45e", "#e79a12", "#0b8f62"][i % 9 === 0 ? 3 : i % 3] })); let last = performance.now(); const start = last;
  requestAnimationFrame(function draw(now) {
    const dt = Math.min(.04, (now - last) / 1000); last = now; x.setTransform(k, 0, 0, k, 0, 0); x.clearRect(0, 0, innerWidth, innerHeight); x.globalAlpha = Math.max(0, Math.min(1, 2.2 - (now - start) / 900));
    for (const b of bits) { b.vy += 1500 * dt; b.vx *= .985; b.x += b.vx * dt; b.y += b.vy * dt; b.a += b.va * dt; x.save(); x.translate(b.x, b.y); x.rotate(b.a); x.scale(1, .55 + .45 * Math.abs(Math.sin(b.a * 1.7))); x.fillStyle = b.hue; x.beginPath(); x.moveTo(-b.s, b.s * .6); x.lineTo(b.s, b.s * .6); x.lineTo(b.s * .7, -b.s * .7); x.closePath(); x.fill(); x.fillStyle = "#0002"; x.beginPath(); x.arc(b.s * .25, b.s * .12, b.s * .2, 0, 7); x.fill(); x.restore() }
    now - start < 2000 ? requestAnimationFrame(draw) : c.remove();
  });
}
