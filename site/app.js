"use strict";
const $ = (id) => document.getElementById(id);
const data = JSON.parse($("data").textContent);
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const make = (tag, props = {}, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
};
const once = (el, run) => new IntersectionObserver((seen, watch) => {
  if (seen.some((s) => s.isIntersecting)) { watch.disconnect(); run(); }
}, { threshold: 0.2 }).observe(el);
for (const d of document.querySelectorAll("details")) d.open = false;

const YES = '<svg viewBox="0 0 26 26" fill="none" stroke="#0d1117" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="13" cy="13" r="11"/><path d="M8.5 13.5l3 3 6-7"/></svg>';
const NO = '<svg viewBox="0 0 26 26" fill="none" stroke="#c9402a" stroke-width="2" stroke-linecap="round"><circle cx="13" cy="13" r="11"/><path d="M9 9l8 8M17 9l-8 8"/></svg>';
function verdict(box, ok, title, text, code) {
  box.innerHTML = ok ? YES : NO;
  box.firstChild.classList.add("stamp");
  const body = make("div", {}, make("p", {}, make("strong", { textContent: title }), " " + text));
  if (code) body.append(make("code", { textContent: code }));
  box.append(body);
}

// ---- Break it. In the order of BREAKS in build.py. `goal` is from CI's log, with the names spelled out.
const BREAKS = [
  ["false", "It no longer shows that the user signed.", "may_stake", "signed: result ≡ 0 → signed ≡ true"],
  ["", "It would let in a stake of nothing.", "may_stake", "some: result ≡ 0 → (0 < lamports) × (lamports ≤ 2 ^ 60)"],
  ["", "It would let in a lock that is shorter than the pool allows.", "may_stake", "lock: result ≡ 0 → (least_lock ≤ℤ lock) × (lock ≤ℤ pos 134217728)"],
  ["since.saturating_sub(now)", "It has the time backwards.", "time_staked", "refused: result ≡ Err code → (now -ℤ since <ℤ lock) ⊎ (now -ℤ since <ℤ pos 0)"],
  ["", "Stakes would come out before their lock is over.", "time_staked", "over: result ≡ Ok time → lock ≤ℤ now -ℤ since"],
  ["time as u64", "The time would have no limit, and the reward math needs one.", "time_staked", "most: result ≡ Ok time → time ≤ 1073741824"],
  ["", "It would leave out the bonus for locking.", "reward", "exact: result ≡ (time * 10000 + lock * bonus) * lamports * rate / 10000000000000"],
  ["(time * lamports) as u128", "A big stake would overflow 64 bits.", "reward", "overflow_mul: (time * lamports) < (2 ^ 64)"],
  ["1_000_000_000_000", "It would pay ten times too much.", "reward", "exact: result ≡ (time * 10000 + lock * bonus) * lamports * rate / 10000000000000"],
];
const parts = [...document.querySelectorAll("[data-break]")];
const whole = () => verdict($("verdict"), true, "Proven.", "This is the code as it ships. Now break something.");
function mend() {
  for (const p of parts) {
    if (p.dataset.was) p.textContent = p.dataset.was;
    p.setAttribute("aria-pressed", "false");
  }
}
for (const p of parts) {
  p.dataset.was = p.textContent;
  p.onclick = () => {
    const pressed = p.getAttribute("aria-pressed") === "true";
    mend();
    if (pressed) return whole();
    const [now, why, fn, goal] = BREAKS[p.dataset.break];
    p.setAttribute("aria-pressed", "true");
    p.replaceChildren(make("i", { textContent: p.dataset.was }), now ? " " + now : "");
    verdict($("verdict"), false, "Refused.", why + " Pick it again to undo.", `error: \`${fn}\` has goals that its tactic doesn't prove\ngoal ${goal}`);
    $("verdict").querySelector("code").style.whiteSpace = "pre-wrap";
  };
}
mend();
whole();

const NAMES = { rules: "the vault’s money rules", checks: "who may use the vault", curve: "the launchpad’s prices", swap: "the swap pool’s math", staking: "the staking rules", extensions: "which coins are refused", escrow: "the escrow’s checks", walk: "finding the accounts" };
const cells = data.broken.map(([crate, fn], i) => {
  const c = make("li", { title: `${NAMES[crate] || crate}: ${fn}` });
  c.onmouseenter = c.onclick = () => { $("cell-note").textContent = `${i + 1}: a mistake in ${fn}, from ${NAMES[crate] || crate}. Refused.`; };
  return c;
});
$("cells").append(...cells);
once($("cells"), () => {
  cells.forEach((c, i) => setTimeout(() => c.classList.add("on"), calm ? 0 : i * 45));
  setTimeout(() => { $("cell-note").textContent ||= `${cells.length} of ${cells.length} refused.`; }, calm ? 0 : cells.length * 45 + 200);
});

// ---- A call, one check at a time
const CALLS = [
  ["A good call", -1, "It passed every check, so the SOL moves."],
  ["The same account twice", 0, "One account is there twice. It stops before any of the vault’s own code runs."],
  ["No signature", 1, "The user never signed."],
  ["A fake vault", 2, "The vault looks right, but another program holds it."],
  ["Someone else’s vault", 3, "The vault is real, but it belongs to someone else."],
  ["More than it holds", 4, "It asked for more than the balance."],
];
const steps = [...$("path").children];
let walk = 0;
function send(i) {
  const [, stop, why] = CALLS[i], id = ++walk;
  [...$("calls").children].forEach((b, n) => b.setAttribute("aria-pressed", String(n === i)));
  for (const s of steps) s.className = "";
  $("call-note").textContent = "";
  const last = stop < 0 ? steps.length - 1 : stop;
  for (let n = 0; n <= last; n++) setTimeout(() => {
    if (id !== walk) return;
    steps[n].className = n === stop ? "no" : "ok";
    if (n === last) $("call-note").textContent = why;
  }, calm ? 0 : 150 + n * 260);
}
$("calls").append(...CALLS.map(([name], i) => make("button", { type: "button", className: "pick", textContent: name, onclick: () => send(i) })));
once($("path"), () => send(4));

// ---- Benchmarks
function chart(picks, bars, rows, kinds) {
  let shown = false, kind = kinds[0];
  const units = (n) => n.toLocaleString("en-US") + (kind[2] || "");
  const lines = new Map(rows.map((r) => {
    const fill = make("span", { className: "fill" }), value = make("span"), times = make("span", { className: "times" });
    fill.style.width = "0";
    const line = make("div", { className: r.name === "rat-sdk" ? "bar ours" : "bar" },
      make("span", {}, make("img", { src: data.logos[r.name], alt: "" }), r.name), make("span", { className: "track" }, fill, value, times));
    return [r, { line, fill, value, times }];
  }));
  function draw() {
    const of = kind[1], with_ = rows.filter((r) => of(r) !== undefined).sort((a, b) => of(a) - of(b));
    const most = Math.max(...with_.map(of)), ours = of(rows.find((r) => r.name === "rat-sdk"));
    for (const { line } of lines.values()) line.hidden = true, line.style.display = "none";
    for (const r of with_) {
      const { line, fill, value, times } = lines.get(r), n = of(r);
      line.hidden = false; line.style.display = "";
      bars.append(line);
      value.textContent = kind[0] === "Cost to deploy" ? "$" + n.toFixed(2) : units(n);
      const x = n / ours;
      times.textContent = r.name === "rat-sdk" ? "" : x >= 1.995 ? `${x.toFixed(x < 10 ? 1 : 0)}× ours` : Math.abs(x - 1) < 0.0005 ? "same as ours" : `${Math.abs((x - 1) * 100).toFixed(1)}% ${x > 1 ? "more" : "less"}`;
      requestAnimationFrame(() => requestAnimationFrame(() => { fill.style.width = shown ? `${(n / most) * 66}%` : "0"; }));
    }
  }
  picks.append(...kinds.map((k) => make("button", { type: "button", className: "pick", textContent: k[0], onclick: () => {
    kind = k; shown = true;
    press(); draw();
  } })));
  const press = () => [...picks.children].forEach((b, i) => b.setAttribute("aria-pressed", String(kinds[i] === kind)));
  press(); draw();
  once(bars, () => { shown = true; draw(); });
}
const usd = (r) => r.lamports === undefined ? undefined : (r.lamports / 1e9) * data.price;
chart($("vault-picks"), $("vault-bars"), data.vaults, [["Deposit", (r) => r.deposit], ["Open", (r) => r.open], ["Withdraw", (r) => r.withdraw], ["Program size", (r) => r.bytes, " bytes"], ["Cost to deploy", usd]]);
chart($("pad-picks"), $("pad-bars"), data.pads, [["Buy", (r) => r.buy], ["Sell", (r) => r.sell], ["Create", (r) => r.create], ["Program size", (r) => r.bytes, " bytes"], ["Cost to deploy", usd]]);

// ---- The curve, as in launchpad/curve.rt
const START_SOL = 30_000_000_000n, START_TOKENS = 1_073_000_000_000_000n, END_TOKENS = 279_900_000_000_000n, MOST_SOL = 1n << 39n;
const fee = (n) => n / 100n + (n % 100n ? 1n : 0n);
function buy(c, amount) {
  if (c.tokens <= END_TOKENS || amount > c.tokens - END_TOKENS || c.sol >= MOST_SOL) return null;
  const left = c.tokens - amount, cost = (amount * c.sol) / left + 1n;
  return { sol: c.sol + cost, tokens: left, moved: cost, fee: fee(cost) };
}
function sell(c, amount) {
  if (c.tokens <= END_TOKENS || amount > START_TOKENS - c.tokens || c.sol >= MOST_SOL) return null;
  const tokens = c.tokens + amount, paid = (amount * c.sol) / tokens;
  if (c.sol < START_SOL || paid > c.sol - START_SOL) return null;
  return { sol: c.sol - paid, tokens, moved: paid, fee: fee(paid) };
}
const K = START_SOL * START_TOKENS, M = 1_000_000_000_000n; // one million tokens, with 6 decimals
const grown = (c) => Number(((c.sol * c.tokens - K) * 1_000_000_000_000_000n) / K) / 1000;
const svg = (w, h, inside) => `<svg viewBox="0 0 ${w} ${h}" role="img">${inside}</svg>`;
const sold = (c) => Number(START_TOKENS - c.tokens) / 1e12, inSol = (n) => Number(n) / 1e9;
const TOP = 793.1, W = 370, H = 200, x0 = 34, y0 = 172;
const cx = (m) => x0 + (m / TOP) * (W - x0 - 8), cy = (s) => y0 - (s / 90) * 156;
const shape = Array.from({ length: 80 }, (_, i) => (i / 79) * TOP).map((m) => [m, (30 * m) / (1073 - m)]);
const trace = (points) => points.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");
let curve, history, trades, falls, running = 0;
function drawCurve() {
  const m = sold(curve), s = inSol(curve.sol) - 30;
  const under = shape.filter(([a]) => a < m).concat([[m, s]]).map(([a, b]) => [cx(a), cy(b)]);
  const ticks = [0, 40, 80].map((v) => `<line x1="${x0}" x2="${W - 8}" y1="${cy(v)}" y2="${cy(v)}" stroke="#e6e8eb"/><text x="${x0 - 8}" y="${cy(v) + 4}" text-anchor="end">${v}</text>`).join("")
    + [0, 400, 793].map((v) => `<text x="${cx(v)}" y="${y0 + 20}" text-anchor="${v === 793 ? "end" : "middle"}">${v ? v + "M" : 0}</text>`).join("");
  $("curve-plot").innerHTML = svg(W, H, ticks + `<path d="${trace(under)}L${cx(m)} ${y0}L${x0} ${y0}Z" fill="#c9402a" opacity=".1"/><path d="${trace(shape.map(([a, b]) => [cx(a), cy(b)]))}" fill="none" stroke="#c6cad1" stroke-width="2"/><path d="${trace(under)}" fill="none" stroke="#c9402a" stroke-width="2"/><circle cx="${cx(m)}" cy="${cy(s)}" r="6" fill="#c9402a" stroke="#fff" stroke-width="2"/>`);
  const most = Math.max(100, history[history.length - 1]) * 1.08, step = [50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000].find((n) => most / n <= 5) || 250000;
  const gx = (i) => 44 + (i / Math.max(10, history.length - 1)) * (W - 56), gy = (v) => y0 - (v / most) * 156;
  let lines = "";
  for (let v = 0; v <= most; v += step) lines += `<line x1="44" x2="${W - 8}" y1="${gy(v)}" y2="${gy(v)}" stroke="#e6e8eb"/><text x="36" y="${gy(v) + 4}" text-anchor="end">${v.toLocaleString("en-US")}</text>`;
  const n = history.length - 1;
  $("grow-plot").innerHTML = svg(W, H, lines + `<text x="${W - 8}" y="${y0 + 20}" text-anchor="end">${n} trade${n === 1 ? "" : "s"}</text><path d="${trace(history.map((v, i) => [gx(i), gy(v)]))}" fill="none" stroke="#c9402a" stroke-width="2" stroke-linejoin="round"/><circle cx="${gx(n)}" cy="${gy(history[n])}" r="5" fill="#c9402a" stroke="#fff" stroke-width="2"/>`);
  $("curve-facts").replaceChildren(...[["SOL in", s.toFixed(3)], ["Tokens sold", m.toFixed(1) + "M"], ["Trades", trades], ["Times it fell", falls]].map(([k, v]) => make("div", {}, make("dt", { textContent: k }), make("dd", { textContent: v }))));
  $("buy").disabled = $("sell").disabled = running > 0;
}
function trade(side, amount) {
  const t = side(curve, amount);
  if (!t) return null;
  if (t.sol * t.tokens < curve.sol * curve.tokens) falls++;
  curve = t; trades++;
  history.push(grown(t));
  return t;
}
function reset() {
  running = 0; trades = 0; falls = 0; history = [0];
  curve = { sol: START_SOL, tokens: START_TOKENS };
  $("curve-note").textContent = "";
  drawCurve();
}
const press = (side, word) => () => {
  const t = trade(side, 20n * M);
  $("curve-note").textContent = t ? `${word} 20M tokens for ${inSol(t.moved).toFixed(4)} SOL, plus a fee of ${inSol(t.fee).toFixed(4)}.`.replace("SOL, plus", side === sell ? "SOL, less" : "SOL, plus") : side === sell ? "Refused. The curve hasn’t sold that many." : "Refused. There aren’t that many left to sell.";
  drawCurve();
};
$("buy").onclick = press(buy, "Bought");
$("sell").onclick = press(sell, "Sold");
$("again").onclick = reset;
$("many").onclick = () => {
  if (running) return;
  running = 300;
  $("curve-note").textContent = "";
  const go = () => {
    if (!running) return;
    for (let i = 0; i < (calm ? 300 : 3) && running; ) {
      const side = Math.random() < 0.54 ? buy : sell;
      if (trade(side, BigInt(1 + Math.floor(Math.random() * 40e12)))) { i++; running--; }
    }
    if (!running) $("curve-note").textContent = falls ? "It fell. That should be impossible, so please tell us." : "300 more trades, and it never fell.";
    drawCurve();
    if (running) requestAnimationFrame(go);
  };
  go();
};
reset();

// ---- The stake, as in staking/src/rules.rt
const DAY = 86_400n, RATE = 12n, BONUS = 2_000n; // 12 units a second is 1.0368 coins a day
const MOST = (1n << 64n) - 1n;
const reward = (lamports, time, lock) => {
  const e = ((time * 10_000n + lock * BONUS) * lamports * RATE) / 10_000_000_000_000n;
  return e > MOST ? MOST : e;
};
const coins = (n) => (Number(n) / 1e6).toLocaleString("en-US", { maximumFractionDigits: 1 });
let was = null;
function drawStake() {
  const [sol, lock, time] = ["sol", "lock", "time"].map((id) => Number($(id).value));
  const days = (n) => `${n} day${n === 1 ? "" : "s"}`;
  $("sol-out").textContent = `${sol} SOL`; $("lock-out").textContent = days(lock); $("time-out").textContent = days(time);
  const pays = (d) => reward(BigInt(sol) * 1_000_000_000n, BigInt(d) * DAY, BigInt(lock) * DAY);
  const w = innerWidth < 640 ? 370 : 780, h = 210, l = 58, b = 180, most = Number(pays(400)) * 1.05;
  const x = (d) => l + (d / 400) * (w - l - 12), y = (n) => b - (Number(n) / most) * 164;
  const open = time >= lock, at = open ? y(pays(time)) : b;
  const step = 10 ** Math.floor(Math.log10(most / 1e6)), by = (most / 1e6 / step > 5 ? 2 : most / 1e6 / step > 2 ? 1 : 0.5) * step * 1e6;
  let grid = "";
  for (let v = 0; v <= most; v += by) grid += `<line x1="${l}" x2="${w - 12}" y1="${y(v)}" y2="${y(v)}" stroke="#e6e8eb"/><text x="${l - 8}" y="${y(v) + 4}" text-anchor="end">${coins(v)}</text>`;
  for (const d of [0, 100, 200, 300, 400]) grid += `<text x="${x(d)}" y="${b + 20}" text-anchor="middle">${d}</text>`;
  $("stake-plot").innerHTML = svg(w, h, `<rect x="${l}" y="10" width="${x(lock) - l}" height="${b - 10}" fill="#f3f4f6"/>${grid}<text x="${l + 10}" y="28">${lock > 28 ? "locked" : ""}</text>
<line x1="${l}" x2="${x(lock)}" y1="${b}" y2="${b}" stroke="#c9402a" stroke-width="2"/><line x1="${x(lock)}" x2="${x(lock)}" y1="${b}" y2="${y(pays(lock))}" stroke="#c9402a" stroke-width="2" stroke-dasharray="3 4"/>
<line x1="${x(lock)}" y1="${y(pays(lock))}" x2="${x(400)}" y2="${y(pays(400))}" stroke="#c9402a" stroke-width="2"/>
<line x1="${x(time)}" x2="${x(time)}" y1="10" y2="${b}" stroke="#0d1117" stroke-dasharray="2 3" opacity=".5"/><circle cx="${x(time)}" cy="${at}" r="6" fill="${open ? "#c9402a" : "#0d1117"}" stroke="#fff" stroke-width="2"/>`);
  verdict($("stake-verdict"), open, open ? "Paid." : "Refused.", open ? `${coins(pays(time))} coins, and all ${sol} SOL back.` : `The lock has ${days(lock - time)} to go. The SOL stays where it is.`);
  if (was === open) $("stake-verdict").firstChild.classList.remove("stamp");
  was = open;
}
for (const id of ["sol", "lock", "time"]) $(id).oninput = drawStake;
addEventListener("resize", drawStake);
drawStake();

$("copy").onclick = async () => {
  try { await navigator.clipboard.writeText($("sample").textContent); $("copy").textContent = "Copied"; }
  catch { $("copy").textContent = "Couldn’t copy"; }
  setTimeout(() => { $("copy").textContent = "Copy"; }, 1500);
};
