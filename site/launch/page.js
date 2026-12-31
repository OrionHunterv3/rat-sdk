import { from58, own, same, to58 } from "../run/chain.js";
import { R, SYSTEM, W, account, all, brief, code, key, mine, number, poor, rpc, see, seen, send, sol, text } from "../play/pocket.js";
import { need, purse, refill } from "../play/purse.js";
import { END, LEAST, SIZE, cap, cost, pays, read, sold, tokensFor } from "./curve.js";
import { rat } from "./rat.js";

if (top !== self) { document.body.textContent = "Open this page by itself."; throw new Error("framed") }
const $ = id => document.getElementById(id), CONFIG = await (await fetch("config.json")).json(), PROGRAM = from58(CONFIG.devnet), hidden = new Set(CONFIG.hidden);
const TOKEN = from58("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"), ASSOCIATED = from58("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL"), RENT = 760_000;
const el = (tag, more = {}, ...inside) => { const e = Object.assign(document.createElement(tag), more); e.append(...inside); return e };
const say = (e, words, bad, ...links) => { e.textContent = words; e.classList.toggle("bad", !!bad); for (const [label, href] of links) e.append(" ", el("a", { href, target: "_blank", rel: "noopener", textContent: label })) };
const face = (bytes, size) => { const d = el("div", { className: "face" }); d.innerHTML = rat(bytes, size); return d };
const many = tokens => { const n = Number(tokens) / 1e6; return n >= 1e6 ? `${(n / 1e6).toLocaleString("en-US", { maximumFractionDigits: 2 })}M` : n.toLocaleString("en-US", { maximumFractionDigits: n < 10 ? 3 : 0 }) };
const words = (s, size) => [...text(s), ...new Array(size).fill(0)].slice(0, size), pad = n => number(n, 8);
const ago = t => { const s = Math.max(0, Date.now() / 1000 - t); return s < 90 ? "just now" : s < 5400 ? `${Math.round(s / 60)} min ago` : s < 129600 ? `${Math.round(s / 3600)} h ago` : `${Math.round(s / 86400)} days ago` };

// Names that hurt people don't belong on this page. Digits that stand for letters count as those letters.
const BAD = /nigg|nigr|fag|kike|spic(?!e|y)|chink|gook|tranny|retard|rape|hitler|nazi|holocaust|kkk|cunt|pedo|porn|isis/;
const decent = (...names) => !names.some(n => { const s = n.toLowerCase().replaceAll(" ", ""); return BAD.test(s) || BAD.test(s.replace(/[013457]/g, d => ({ 0: "o", 1: "i", 3: "e", 4: "a", 5: "s", 7: "t" })[d])) });
const WHY = { 13: "Type an amount first.", 14: "That’s more than there is.", 15: "The price just moved. Try again.", 16: "Names have letters, digits and single spaces. Tickers have capital letters and digits." };
const why = e => WHY[code(e)] ?? (poor(e) ? "There isn’t enough test SOL in your wallet for that." : e.message === "refused" ? "Solana refused that. Try again." : e.message);

// ---- all the coins ----
let coins = [], by = "trades", open = null, bag = 0n;
const byWhat = { trades: (a, b) => b.trades - a.trades || b.made - a.made, made: (a, b) => b.made - a.made, cap: (a, b) => cap(b) - cap(a) };
function meter(c) { const d = el("div", { className: `fill2${c.pool ? " pool" : ""}` }), i = el("i"); i.style.width = `${sold(c) * 100}%`; d.append(i); return d }
function board() {
  const list = coins.slice().sort(byWhat[by]).slice(0, 60);
  $("coins").replaceChildren(...list.map(c => el("button", { type: "button", className: "coin", onclick: () => { location.hash = `coin=${to58(c.mint)}` } },
    face(c.mint, 56), el("b", { textContent: `${c.name} ` }, el("small", { textContent: c.ticker })), el("span", { className: "cap", textContent: `${sol(cap(c))} test SOL · ${c.trades} trade${c.trades === 1 ? "" : "s"}` }), meter(c))));
  if (!list.length) { const d = el("div", { className: "none2", textContent: "No coins yet. Yours would be the first." }); d.style.gridColumn = "1 / -1"; $("coins").append(d) }
}
async function look() {
  coins = (await all(PROGRAM, SIZE)).map(read).filter(c => c && !hidden.has(to58(c.mint)) && decent(c.name, c.ticker)); board();
}
for (const b of $("order").children) b.onclick = () => { by = b.dataset.by; for (const o of $("order").children) o.setAttribute("aria-pressed", o === b); board() };

// ---- one coin ----
const wallet = (me, mint) => own(ASSOCIATED, me, TOKEN, mint);
async function has(c) { const at = mine(); if (!at) return 0n; const a = await account(to58(await wallet(from58(at), c.mint))); return a ? new DataView(a.data.buffer).getBigUint64(64, true) : 0n }
let side = "buy", form = null;
function chart(c) {
  const box = el("div", { id: "plot" }), p = c.prices.length > 1 ? c.prices : [c.prices[0], c.prices[0]], low = Math.min(...p), high = Math.max(...p), room = (high - low) * .12 || high * .1, a = low - room, b = high + room;
  const small = innerWidth < 560, w = small ? 330 : 720, h = small ? 220 : 290, right = small ? 60 : 64, x = i => i / (p.length - 1) * (w - right), y = v => h - 8 - (v - a) / (b - a) * (h - 16), up = p.at(-1) >= p[0], hue = up ? "var(--good)" : "var(--bad)";
  const lines = [0, 1, 2, 3].map(i => a + (b - a) * (i + .5) / 4), path = p.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join("");
  box.innerHTML = `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="What the whole coin is worth after each trade, now ${sol(p.at(-1))} test SOL"><defs><linearGradient id="shade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${hue}" stop-opacity=".16"/><stop offset="1" stop-color="${hue}" stop-opacity="0"/></linearGradient></defs>${lines.map(v => `<line x1="0" x2="${w - right}" y1="${y(v)}" y2="${y(v)}" stroke="var(--grid)" vector-effect="non-scaling-stroke"/>`).join("")}<path d="${path}L${w - right} ${h}L0 ${h}Z" fill="url(#shade)"/><path d="${path}" fill="none" stroke="${hue}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/><line id="hair" y1="0" y2="${h}" stroke="var(--soft)" stroke-dasharray="3 3" vector-effect="non-scaling-stroke" visibility="hidden"/></svg>`;
  for (const v of lines) { const t = el("small", { textContent: sol(v) }); t.style.cssText = `position:absolute;right:0;top:${y(v) / h * 100}%;transform:translateY(-50%);font-variant-numeric:tabular-nums`; box.append(t) }
  const dot = el("i"), tip = el("div", { id: "tip", hidden: true }), place = i => { dot.style.left = `${x(i) / w * 100}%`; dot.style.top = `${y(p[i]) / h * 100}%` };
  dot.style.cssText = `position:absolute;width:10px;height:10px;margin:-5px;border-radius:50%;background:${hue};box-shadow:0 0 0 2px var(--back)`; place(p.length - 1); box.append(dot, tip);
  const hair = box.querySelector("#hair");
  box.onpointermove = e => { const r = box.getBoundingClientRect(), i = Math.max(0, Math.min(p.length - 1, Math.round((e.clientX - r.left) / r.width * w / (w - right) * (p.length - 1)))), back = p.length - 1 - i; place(i); hair.setAttribute("x1", x(i)); hair.setAttribute("x2", x(i)); hair.setAttribute("visibility", "visible"); tip.hidden = false; tip.textContent = `${sol(p[i], 5)} · ${back ? `${back} trade${back === 1 ? "" : "s"} ago` : "now"}`; tip.style.left = `${Math.max(18, Math.min(82, x(i) / w * 100))}%`; tip.style.top = `${Math.max(16, y(p[i]) / h * 100)}%` };
  box.onpointerleave = () => { place(p.length - 1); hair.setAttribute("visibility", "hidden"); tip.hidden = true };
  return box;
}
function facts(c) {
  const p = c.prices, move = p.length > 1 ? (p.at(-1) / p[0] - 1) * 100 : 0, maker = to58(c.maker), me = mine();
  const share = el("button", { type: "button", className: "b s", textContent: "Copy link", onclick: async () => { try { await navigator.clipboard.writeText(location.href); share.textContent = "Copied" } catch { share.textContent = "Copy it from the address bar" } } });
  const left = c.pool ? "The curve sold out. It trades in its own pool now." : `${(sold(c) * 100).toFixed(1)}% of the curve is sold`;
  const out = [el("div", { className: "top" }, face(c.mint, 60), el("div", {}, el("h2", { textContent: c.name, style: "margin:0;font-size:25px" }), el("p", {}, `${c.ticker} · made ${ago(c.made)} by `, maker === me ? "you" : el("a", { href: seen(maker), target: "_blank", rel: "noopener", textContent: brief(maker) }))),
    el("div", { className: "big" }, el("strong", { textContent: sol(cap(c)) }), el("small", {}, "test SOL for all of it ", el("span", { className: move < 0 ? "down" : "up", textContent: `${move < 0 ? "−" : "+"}${Math.abs(move).toFixed(1)}%` })))),
    chart(c), el("div", { className: "goal" }, el("span", { textContent: left }), el("span", { textContent: `${c.trades} trade${c.trades === 1 ? "" : "s"}` })), meter(c), el("div", { className: "row" }, share, el("a", { className: "b s", href: seen(to58(c.mint)), target: "_blank", rel: "noopener", textContent: "See it on Solana", style: "text-decoration:none" }))];
  if (maker === me && c.fees) { const s = el("span", { className: "say", style: "margin:0", role: "status" }), b = el("button", { type: "button", className: "b s", textContent: `Take your fees: ${sol(c.fees, 6)}`, onclick: () => act(b, s, async k => { await send(k, [{ program: PROGRAM, accounts: [W(k.me), W(from58(c.at))], data: [3] }]); return ["They’re in your wallet."] }) }); out.at(-1).append(b, s) }
  return out;
}
/** Runs something that Solana has to do, and then shows the coin as it is now. */
async function act(button, out, work) {
  button.disabled = true; say(out, "One moment…");
  try { const k = await key(), done = await work(k, w => say(out, w)); await fresh().catch(() => {}); say(out, done[0], false, ...done.slice(1)); return true }
  catch (e) { say(out, why(e), true); console.warn(e) } finally { button.disabled = false; refill() }
}
function trader() {
  const input = el("input", { id: "amount", inputMode: "decimal", autocomplete: "off" }), label = el("label"), quote = el("div", { id: "quote" }), go = el("button", { type: "submit", className: "b go wide2" }), out = el("p", { className: "say", role: "status" }), quick = el("div", { className: "quick" }), yours = el("p", { className: "say", style: "margin:0 0 12px;min-height:0" });
  const seg = el("div", { className: "seg" }, ...["buy", "sell"].map(s => el("button", { type: "button", textContent: s === "buy" ? "Buy" : "Sell", onclick: () => { side = s; turn() } })));
  /** What the form asks for: the tokens, and the SOL that goes in or out. */
  const wants = () => {
    const c = open, t = input.value.trim().replace(",", "."); if (!/^\d*\.?\d*$/.test(t) || !(+t > 0) || +t > 1e10) return null;
    if (side === "buy") { const tokens = tokensFor(c, BigInt(Math.round(+t * 1e9))); return tokens ? { tokens, lamports: cost(c, tokens) } : null }
    const whole = quick.all && input.value === quick.all, tokens = whole ? bag : BigInt(Math.round(+t * 1e6)); return tokens ? { tokens, lamports: tokens > bag ? 0n : pays(c, tokens), more: tokens > bag } : null;
  };
  const tell = () => {
    const w = wants(), c = open, line = (a, b) => el("div", { className: "goal", style: "margin:0" }, a, el("strong", { textContent: b }));
    if (!w) return quote.replaceChildren(el("span", { textContent: c.pool || side === "sell" ? "One percent of each trade goes to the coin’s maker." : "The more people buy, the more it costs." }));
    if (w.more) return quote.replaceChildren(el("span", { textContent: `You have ${many(bag)} ${c.ticker}.` }));
    const after = side === "buy" ? { sol: c.sol + w.lamports * 100n / 101n, tokens: c.tokens - w.tokens } : { sol: c.sol - w.lamports * 100n / 99n, tokens: c.tokens + w.tokens }, moves = (cap(after) / cap(c) - 1) * 100;
    quote.replaceChildren(line("You get", side === "buy" ? `${many(w.tokens)} ${c.ticker}` : `${sol(w.lamports, 6)} test SOL`), line("The price moves", `${moves < 0 ? "−" : "+"}${Math.abs(moves).toFixed(1)}%`));
  };
  function turn() {
    [...seg.children].forEach((b, i) => b.setAttribute("aria-pressed", (i ? "sell" : "buy") === side)); input.value = ""; quick.all = null;
    label.replaceChildren(side === "buy" ? "Test SOL to spend" : `${open.ticker} to sell`, input); input.placeholder = side === "buy" ? "0.001" : "0";
    quick.replaceChildren(...(side === "buy" ? [["0.0005"], ["0.001"], ["0.002"]] : [["25%", 4n], ["50%", 2n], ["All", 1n]]).map(([t, part]) => el("button", { type: "button", className: "b", textContent: t, disabled: side === "sell" && !bag, onclick: () => { if (part) { const n = bag / part; input.value = String(Number(n) / 1e6); quick.all = part === 1n ? input.value : null } else input.value = t; tell() } })));
    go.textContent = `${side === "buy" ? "Buy" : "Sell"} ${open.ticker}`; tell(); own_();
  }
  const own_ = () => yours.replaceChildren(bag ? `You have ${many(bag)} ${open.ticker}, worth ${sol(pays(open, bag), 5)} test SOL.` : `You don’t have any ${open.ticker}.`);
  input.oninput = tell;
  const f = el("form", { className: "card2" }, seg, yours, label, quick, quote, go, out);
  f.onsubmit = async e => {
    e.preventDefault(); const c = open, w = wants(), what = side; if (!w || w.more) return say(out, w ? `You only have ${many(bag)} ${c.ticker}.` : "Type an amount first.", true);
    const done = await act(go, out, async (k, tell) => {
      const at = await wallet(k.me, c.mint), pair = [W(k.me), W(from58(c.at)), W(c.vault), W(at), R(TOKEN)]; let id;
      if (what === "buy") {
        // The price may go up by 3 percent before this gets in, and no more.
        const most = w.lamports + w.lamports * 3n / 100n, join = !(await account(to58(at)));
        await need(k, Number(most) + (join ? RENT : 0) + 335_000, tell); tell("Buying…");
        id = await send(k, [...join ? [{ program: ASSOCIATED, accounts: [W(k.me), W(at), R(k.me), R(c.mint), R(SYSTEM), R(TOKEN)], data: [1] }] : [], { program: PROGRAM, accounts: [...pair, R(SYSTEM)], data: [1, ...pad(w.tokens), ...pad(most)] }]);
      } else { await need(k, 10_000, tell); tell("Selling…"); id = await send(k, [{ program: PROGRAM, accounts: pair, data: [2, ...pad(w.tokens), ...pad(w.lamports * 97n / 100n)] }]) }
      return [what === "buy" ? `You bought ${many(w.tokens)} ${c.ticker}.` : `You sold ${many(w.tokens)} ${c.ticker}.`, ["See it on Solana", see(id)]];
    });
    if (done) turn();
  };
  f.turn = turn; f.tell = () => { own_(); for (const b of quick.children) b.disabled = side === "sell" && !bag; tell() };
  return f;
}
function show() {
  $("one").hidden = !open; if (!open) { form = null; return }
  if (!form || form.at !== open.at) { form = trader(); form.at = open.at; const left = el("div", { className: "card2", id: "facts" }); $("one").replaceChildren(el("div", { className: "sheet" }, left, form)); form.turn() } else form.tell();
  if (!$("facts").matches(":hover") || !$("tip") || $("tip").hidden) $("facts").replaceChildren(...facts(open));
}
async function fresh() {
  if (!open) return; const was = open.at, [a, b] = await Promise.all([account(was), has(open)]); if (open?.at !== was || !a) return;
  open = read(a) ?? open; bag = b; const i = coins.findIndex(c => c.at === was); if (i >= 0) coins[i] = open; else coins.push(open); board(); show();
}
async function route(jump = true) {
  const m = location.hash.match(/^#coin=([1-9A-HJ-NP-Za-km-z]{32,44})$/), mint = m && from58(m[1]);
  if (!mint) { open = null; return show() }
  let c = coins.find(c => same(c.mint, mint));
  if (!c) { const a = await account(to58(await own(PROGRAM, text("coin"), mint))); c = a && read(a) }
  if (!c || hidden.has(m[1]) || !decent(c.name, c.ticker)) { open = null; return show() }
  open = c; bag = 0n; show(); if (jump) $("one").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }); await fresh();
}
addEventListener("hashchange", () => route().catch(() => {}));

// ---- a new coin ----
const id = crypto.getRandomValues(new Uint32Array(1)); let mint = null;
async function next() { id[0] = crypto.getRandomValues(new Uint32Array(1))[0]; const at = mine(); mint = at ? await own(PROGRAM, text("mint"), from58(at), number(id[0], 4)) : crypto.getRandomValues(new Uint8Array(32)); $("face").innerHTML = rat(mint, 72) }
$("name").oninput = () => { $("shown").textContent = $("name").value.trim() || "Your coin" }; $("ticker").oninput = () => { $("ticker").value = $("ticker").value.toUpperCase().replace(/[^A-Z0-9]/g, "") };
$("make").onsubmit = async e => {
  e.preventDefault(); const name = $("name").value.trim().replace(/\s+/g, " "), ticker = $("ticker").value, out = $("make-say"), go = $("make").querySelector(".go"), first = $("first").checked;
  if (!/^[A-Za-z0-9][A-Za-z0-9 ]{0,23}$/.test(name) || !/^[A-Z0-9]{1,8}$/.test(ticker)) return say(out, !name ? "Give it a name first." : !ticker ? "Give it a ticker too." : WHY[16], true);
  if (!decent(name, ticker)) return say(out, "Pick another name. That one hurts people.", true);
  go.disabled = true; say(out, "One moment…");
  try {
    const k = await key(), n = number(id[0], 4), m = await own(PROGRAM, text("mint"), k.me, n), [c, v, at] = await Promise.all([own(PROGRAM, text("coin"), m), own(PROGRAM, text("vault"), m), wallet(k.me, m)]);
    $("face").innerHTML = rat(m, 72);
    const start = { sol: 30_000_000n, tokens: 1_073_000_000_000_000n, pool: false }, tokens = tokensFor(start, 1_000_000n);
    await need(k, 2_480_000 + (first ? 1_000_000 + RENT : 0) + 340_000, w => say(out, w)); say(out, "Making it on Solana…");
    const list = [{ program: PROGRAM, accounts: [W(k.me), W(m), W(c), W(v), R(TOKEN), R(SYSTEM)], data: [0, ...n, ...words(name, 24), ...words(ticker, 8)] }];
    if (first) list.push({ program: ASSOCIATED, accounts: [W(k.me), W(at), R(k.me), R(m), R(SYSTEM), R(TOKEN)], data: [1] }, { program: PROGRAM, accounts: [W(k.me), W(c), W(v), W(at), R(TOKEN), R(SYSTEM)], data: [1, ...pad(tokens), ...pad(1_000_000)] });
    const done = await send(k, list, 180_000);
    say(out, `${name} is on Solana.`, false, ["See the transaction", see(done)]); $("make").reset(); $("shown").textContent = "Your coin";
    location.hash = `coin=${to58(m)}`; look().catch(() => {}); next();
  } catch (e) { say(out, why(e), true); console.warn(e) } finally { go.disabled = false; refill() }
};

next(); refill();
await Promise.allSettled([look().catch(e => { $("coins").replaceChildren(el("div", { className: "none2", textContent: e.message })) }), route(true)]);
let beat = 0; setInterval(() => { if (document.hidden) return; if (open) fresh().catch(() => {}); if (++beat % 4 === 0) look().catch(() => {}) }, 9000);
