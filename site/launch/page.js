import { from58, from64, own, same, to58 } from "../run/chain.js";
import { R, SYSTEM, W, account, all, brief, code, key, mainnet, mine, net, number, poor, see, seen, send, sol, text } from "../play/pocket.js";
import { need, purse, refill } from "../play/purse.js";
import { confetti } from "./confetti.js";
import { END, LEAST, SIZE, START_SOL, START_TOKENS, SUPPLY, cap, cost, pays, read, sold, tokensFor } from "./curve.js";
import { hueOf, rat } from "./rat.js";
import { trades } from "./trades.js";

if (top !== self) { document.body.textContent = "Open this page by itself."; throw new Error("framed") }
const $ = id => document.getElementById(id), CONFIG = await (await fetch("config.json")).json(), MAIN = CONFIG.network === "mainnet", ID = MAIN ? CONFIG.mainnet : CONFIG.devnet, PROGRAM = from58(ID), hidden = new Set(CONFIG.hidden), still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const TOKEN = from58("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"), ASSOCIATED = from58("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL"), RENT = 760_000, RAISE = 85_855_414;
const el = (tag, more = {}, ...inside) => { const { style, ...rest } = more, e = Object.assign(document.createElement(tag), rest); if (style) e.style.cssText = style; e.append(...inside.filter(x => x != null)); return e }, html = t => { const d = document.createElement("template"); d.innerHTML = t; return d.content.firstElementChild };
const say = (e, words, bad, ...links) => { e.textContent = words; e.classList.toggle("bad", !!bad); for (const [label, href] of links) e.append(" ", el("a", { href, target: "_blank", rel: "noopener", textContent: label })) };
const MARK = `<svg viewBox="0 -30 398 372" aria-hidden="true"><defs><linearGradient id="solana" x1=".9" y1="0" x2=".2" y2="1"><stop stop-color="#00ffa3"/><stop offset="1" stop-color="#dc1fff"/></linearGradient></defs><g fill="url(#solana)"><path d="M64.6 237.900c2.400-2.400 5.700-3.800 9.200-3.800h317.400c5.800 0 8.700 7 4.600 11.100l-62.700 62.700c-2.400 2.400-5.700 3.800-9.200 3.800H6.500c-5.800 0-8.700-7-4.600-11.100z"/><path d="M64.600 3.800C67.100 1.400 70.400 0 73.800 0h317.400c5.800 0 8.700 7 4.600 11.100l-62.700 62.700c-2.400 2.400-5.700 3.800-9.200 3.800H6.500c-5.800 0-8.700-7-4.600-11.100z"/><path d="M333.100 120.100c-2.400-2.400-5.700-3.800-9.200-3.800H6.500c-5.800 0-8.700 7-4.600 11.100l62.700 62.700c2.400 2.400 5.700 3.800 9.200 3.800h317.400c5.800 0 8.700-7 4.600-11.100z"/></g></svg>`;
const plate = (bytes, more = "") => { const d = el("div", { className: `plate ${more}`.trim() }, html(rat(bytes, 100, true))); d.style.setProperty("--h", hueOf(bytes)); return d };
const many = tokens => { const n = Number(tokens) / 1e6; return n >= 1e6 ? `${(n / 1e6).toLocaleString("en-US", { maximumFractionDigits: 2 })}M` : n.toLocaleString("en-US", { maximumFractionDigits: n < 10 ? 3 : 0 }) };
const words = (s, size) => [...text(s), ...new Array(size).fill(0)].slice(0, size), pad = n => number(n, 8), sign = n => `${n < 0 ? "−" : "+"}${Math.abs(n).toFixed(1)}%`;
const ago = t => { const s = Math.max(0, Date.now() / 1000 - t); return s < 60 ? `${Math.max(1, Math.round(s))}s` : s < 3600 ? `${Math.round(s / 60)}m` : s < 86400 ? `${Math.round(s / 3600)}h` : `${Math.round(s / 86400)}d` };
const copies = (b, what, done) => { const was = [...b.childNodes]; navigator.clipboard.writeText(what).then(() => { b.textContent = done; setTimeout(() => b.replaceChildren(...was), 1400) }, () => {}) };

// Names that hurt people don't belong on this page. Digits that stand for letters count as those letters.
const BAD = /nigg|nigr|fag|kike|spic(?!e|y)|chink|gook|tranny|retard|rape|hitler|nazi|holocaust|kkk|cunt|pedo|porn|isis/;
const decent = (...names) => !names.some(n => { const s = n.toLowerCase().replaceAll(" ", ""); return BAD.test(s) || BAD.test(s.replace(/[013457]/g, d => ({ 0: "o", 1: "i", 3: "e", 4: "a", 5: "s", 7: "t" })[d])) });
const WHY = { 13: "Type an amount first.", 14: "That’s more than there is.", 15: "The price just moved. Try again.", 16: "Use letters, digits and single spaces." };
const why = e => WHY[code(e)] ?? (poor(e) ? "Not enough SOL in your wallet for that." : e.message === "refused" ? "Solana refused that. Try again." : e.message);

// ---- the board ----
let coins = [], loaded = false, by = "trades", open = null, bag = 0n;
const order = { trades: (a, b) => b.trades - a.trades || b.made - a.made, made: (a, b) => b.made - a.made, cap: (a, b) => cap(b) - cap(a), mine: (a, b) => b.made - a.made }, moves = c => (c.prices.at(-1) / c.prices[0] - 1) * 100, where = c => `#coin=${to58(c.mint)}`;
function meter(c) { const d = el("div", { className: `meter${c.pool ? " pool" : ""}` }), i = el("i"); i.style.width = `${sold(c) * 100}%`; d.append(i); return d }
const raised = c => c.pool ? "In its pool" : sold(c) < .0005 ? "Just started" : `${(sold(c) * 100).toFixed(sold(c) < .1 ? 1 : 0)}% sold`;
function spark(c) { const p = c.prices.length > 1 ? c.prices : [1, 1], a = Math.min(...p), b = Math.max(...p), y = v => b === a ? 36 : 36 - (v - a) / (b - a) * 32, d = p.map((v, i) => `${i ? "L" : "M"}${(i / (p.length - 1) * 230).toFixed(1)} ${y(v).toFixed(1)}`).join(""), hue = moves(c) < 0 ? "var(--bad)" : "var(--fill)"; return html(`<svg class="spark" viewBox="0 0 230 40" preserveAspectRatio="none" aria-hidden="true"><path d="${d}L230 40L0 40Z" fill="${hue}" opacity=".12"/><path d="${d}" fill="none" stroke="${hue}" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>`) }
function card(c) {
  const m = moves(c), p = plate(c.mint); p.append(el("span", { className: `tag l${c.pool ? " pool" : ""}`, textContent: c.pool ? "Pool" : ago(c.made) }), el("span", { className: "tag r", textContent: `${sol(cap(c), 3)} SOL` }), el("span", { className: "quickbuy", textContent: `Buy ${c.ticker}` }));
  return el("a", { className: "coin", href: where(c) }, p, el("div", { className: "in" }, el("div", { className: "name" }, el("b", { textContent: c.name }), el("small", { textContent: c.ticker }), el("em", { className: m < 0 ? "down" : "up", textContent: Math.abs(m) >= .05 ? sign(m) : "" })), spark(c), meter(c), el("div", { className: "ends" }, el("span", { textContent: raised(c) }), el("span", { textContent: `${c.trades} trade${c.trades === 1 ? "" : "s"}` }))));
}
/** On mainnet a small worker lists the coins, see launch-board.js. */
async function onMain() { const r = await fetch("/board"); if (!r.ok) throw Error("I can’t reach Solana. Try again in a moment."); return (await r.json()).map(([at, data]) => ({ at, data: from64(data) })) }
let drawn = "";
function board() {
  if (!loaded) return; const me = mine(), want = $("find").value.trim().toLowerCase(), list = coins.filter(c => (by !== "mine" || to58(c.maker) === me) && (!want || c.name.toLowerCase().includes(want) || c.ticker.toLowerCase().includes(want) || to58(c.mint).toLowerCase() === want)).sort(order[by]).slice(0, 80);
  const now = by + want + list.map(c => `${c.at}${c.trades}`); if (now === drawn) return; drawn = now;
  $("coins").replaceChildren(...list.length ? list.map(card) : [el("p", { className: "empty", textContent: want ? "No coin like that." : by === "mine" ? "You haven’t made one yet." : "No coins yet. Yours is the first." })]);
}
async function look() {
  const next = (await (MAIN ? onMain() : all(PROGRAM, SIZE))).map(read).filter(c => c && !hidden.has(to58(c.mint)) && decent(c.name, c.ticker));
  if (loaded) for (const c of next) { const was = coins.find(o => o.at === c.at); if (!was) toast(c, `${c.name} just launched`); else if (c.trades > was.trades) { const up = c.sol - was.sol, n = up < 0n ? -up : up; if (c.pool === was.pool) toast(c, `Someone ${up > 0n ? "bought" : "sold"} ${sol(n)} SOL of ${c.ticker}`); else toast(c, `${c.name} sold out. It’s a pool now`) } }
  coins = next; loaded = true; board();
}
function toast(c, words) { if (open?.at === c.at) return; const t = el("div", { className: "toast" }, html(rat(c.mint, 32)), words); $("toasts").append(t); while ($("toasts").children.length > 3) $("toasts").firstChild.remove(); setTimeout(() => { t.classList.add("bye"); setTimeout(() => t.remove(), 450) }, 4500) }
const picks = (box, then) => { for (const b of box.children) b.onclick = () => { for (const o of box.children) o.setAttribute("aria-pressed", o === b); then(b) } };
picks($("order"), b => { by = b.dataset.by; board() }); $("find").oninput = board;

// ---- one coin ----
const wallet = (me, mint) => own(ASSOCIATED, me, TOKEN, mint);
async function has(c) { const at = mine(); if (!at) return 0n; const a = await account(to58(await wallet(from58(at), c.mint))); return a ? new DataView(a.data.buffer).getBigUint64(64, true) : 0n }
let side = "buy", view = null, few = false;
function chart(c) {
  const box = $("plot"), some = few ? c.prices.slice(-10) : c.prices, p = some.length > 1 ? some : [some[0], some[0]], low = Math.min(...p), high = Math.max(...p), room = (high - low) * .14 || high * .1, a = low - room, b = high + room;
  const w = Math.max(280, box.clientWidth), h = box.clientHeight || 270, right = 58, x = i => i / (p.length - 1) * (w - right), y = v => h - 6 - (v - a) / (b - a) * (h - 12), hue = p.at(-1) >= p[0] ? "var(--fill)" : "var(--bad)", lines = [0, 1, 2, 3].map(i => a + (b - a) * (i + .5) / 4), path = p.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join("");
  box.innerHTML = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="What the whole coin is worth after each trade, now ${sol(p.at(-1))} SOL"><defs><linearGradient id="shade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${hue}" stop-opacity=".2"/><stop offset="1" stop-color="${hue}" stop-opacity="0"/></linearGradient></defs>${lines.map(v => `<line x1="0" x2="${w - right}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)" stroke-dasharray="2 5"/><text x="${w}" y="${y(v) + 4}" text-anchor="end" fill="var(--soft)" font-size="12">${sol(v, 4)}</text>`).join("")}<path d="${path}L${w - right} ${h}L0 ${h}Z" fill="url(#shade)"/><path d="${path}" fill="none" stroke="${hue}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/><line id="hair" y1="0" y2="${h}" stroke="var(--soft)" stroke-dasharray="3 3" visibility="hidden"/><circle id="now" r="5" fill="${hue}" stroke="var(--card)" stroke-width="2.5"/></svg>`;
  const dot = box.querySelector("#now"), hair = box.querySelector("#hair"), tip = el("div", { id: "tip", hidden: true }), at = i => { dot.setAttribute("cx", x(i)); dot.setAttribute("cy", y(p[i])) }; at(p.length - 1); box.append(tip);
  box.onpointermove = e => { const r = box.getBoundingClientRect(), i = Math.max(0, Math.min(p.length - 1, Math.round((e.clientX - r.left) / r.width * w / (w - right) * (p.length - 1)))), back = p.length - 1 - i; at(i); hair.setAttribute("x1", x(i)); hair.setAttribute("x2", x(i)); hair.setAttribute("visibility", "visible"); tip.hidden = false; tip.textContent = `${sol(p[i], 5)} SOL, ${back ? `${back} trade${back === 1 ? "" : "s"} ago` : "now"}`; tip.style.left = `${Math.max(80, Math.min(w - 90, x(i)))}px`; tip.style.top = `${Math.max(34, y(p[i]))}px` };
  box.onpointerleave = () => { at(p.length - 1); hair.setAttribute("visibility", "hidden"); tip.hidden = true };
}
/** Builds the page of one coin once. `paint` then only changes what moved. */
function build(c) {
  const mint = to58(c.mint), maker = to58(c.maker), me = mine(), chip = (label, more) => el(more.href ? "a" : "button", { className: "b", textContent: label, ...more.href ? { target: "_blank", rel: "noopener" } : { type: "button" }, ...more });
  const post = `https://x.com/intent/post?text=${encodeURIComponent(`${c.name}, ${MAIN ? "a coin" : "a play coin"} on solana${MAIN ? "" : " devnet"} with its own rat`)}&url=${encodeURIComponent(`https://launch.ratsdk.fun/${where(c)}`)}`;
  const v = { at: c.at, value: el("strong"), kv: el("div", { className: "kv" }), pct: el("div", { className: "serif pct" }), then: el("p", { style: "margin:2px 0 14px;font-size:14px" }), bar: el("div"), rows: el("tbody"), last: "", form: trader(), fees: el("div") };
  const range = el("div", { className: "seg" }, el("button", { type: "button", textContent: "Last 10" }), el("button", { type: "button", textContent: "All" })); picks(range, b => { few = b === range.children[0]; chart(open) }); range.children[few ? 0 : 1].setAttribute("aria-pressed", true);
  const list = el("table", { className: "trades" }, el("thead", {}, el("tr", {}, ...["When", "Who", "", "SOL", c.ticker].map(t => el("th", { textContent: t })))), v.rows);
  $("one").replaceChildren(el("button", { type: "button", className: "crumb", textContent: "← All coins", onclick: () => { location.hash = "" } }),
    el("div", { className: "top" }, plate(c.mint), el("div", { style: "min-width:0" }, el("p", { className: "tick" }, c.ticker, el("i", { className: "dot" })), el("h1", { textContent: c.name }), el("div", { className: "chips" }, chip(brief(mint), { onclick: e => copies(e.currentTarget, mint, "Copied"), title: "Copy the coin’s address" }), chip(maker === me ? "Made by you" : `Made by ${brief(maker)}`, { href: seen(maker) }), chip("Explorer", { href: seen(mint) }), chip("Share on X", { href: post })))),
    el("div", { className: "sheet" }, el("div", { className: "col" }, el("div", { className: "panel" }, el("div", { className: "price" }, el("div", {}, el("small", { textContent: "Market cap" }), v.value), range), el("div", { id: "plot" })), el("div", { className: "panel" }, el("h3", { textContent: "Trades" }), list)),
      el("div", { className: "col side" }, v.form, el("div", { className: "panel curve" }, v.pct, v.then, v.bar, v.kv, v.fees))));
  v.rows.append(el("tr", {}, el("td", { colSpan: 5, textContent: c.trades ? "Reading them from Solana…" : "No trades yet. Be the first.", style: "text-align:left" })));
  return v;
}
const kv = (label, value) => el("div", {}, el("small", { textContent: label }), el("b", { textContent: value }));
function paint() {
  const c = open, v = view, m = moves(c); v.value.replaceChildren(`${sol(cap(c), 4)} `, el("span", { textContent: "SOL " }), el("span", { className: m < 0 ? "down" : "up", textContent: Math.abs(m) >= .05 ? sign(m) : "" }));
  const stamp = `${c.trades}`; if (v.last !== stamp) { v.last = stamp; chart(c) }
  v.pct.textContent = c.pool ? "Sold out" : `${(sold(c) * 100).toFixed(1)}%`; v.then.textContent = c.pool ? "It trades in its own pool now" : `sold. At 100% it becomes a pool nobody can empty`; v.bar.replaceChildren(meter(c));
  v.kv.replaceChildren(kv("In it", `${sol(c.pool ? c.sol : c.sol - START_SOL, 4)} SOL`), kv(c.pool ? "Trades" : "Still to go", c.pool ? String(c.trades) : `${sol(BigInt(RAISE) - (c.sol - START_SOL), 4)} SOL`), kv("You have", bag ? many(bag) : "none"));
  if (to58(c.maker) === mine() && c.fees) { if (!v.fees.firstChild) { const s = el("p", { className: "say", role: "status" }), b = el("button", { type: "button", className: "b wide2", style: "margin-top:16px" }); b.onclick = () => act(b, s, async k => { await send(k, [{ program: PROGRAM, accounts: [W(k.me), W(from58(c.at))], data: [3] }]); return ["They’re in your wallet."] }); v.fees.append(b, s); v.take = b } v.take.textContent = `Take your ${sol(c.fees, 6)} SOL of fees`; v.take.hidden = false } else if (v.take) v.take.hidden = true;
  v.form.tell();
}
let listing = false, listed = -1;
async function list(c) {
  if (listing || listed === c.trades) return; listing = true; const v = view, before = new Set([...v.rows.children].map(r => r.dataset.id)), first = !before.size || before.has(undefined);
  try {
    await trades(c.at, ID, (l, whole) => {
      if (view !== v) return; if (!l.length) { if (whole) v.rows.replaceChildren(el("tr", {}, el("td", { colSpan: 5, textContent: "No trades yet. Be the first.", style: "text-align:left" }))); return }
      const me = mine(); v.rows.replaceChildren(...l.map(t => { const r = el("tr", { className: !first && !before.has(t.id) ? "fresh" : "" }, el("td", { textContent: ago(t.time) }), el("td", {}, el("a", { href: see(t.id), target: "_blank", rel: "noopener", title: "See it on Solana", textContent: t.who === me ? "you" : brief(t.who) })), el("td", { className: t.buy ? "up" : "down", textContent: t.buy ? "Buy" : "Sell", style: "font-weight:700" }), el("td", { textContent: sol(t.sol, 5) }), el("td", { textContent: many(t.tokens) })); r.dataset.id = t.id; return r }));
    }, () => view === v); listed = c.trades;
  } catch (e) { console.warn(e) } finally { listing = false }
}
/** Runs something that Solana has to do, and then shows the coin as it is now. */
async function act(button, out, work) {
  button.disabled = true; button.classList.add("work"); say(out, "");
  try { const k = await key(), done = await work(k, w => say(out, w)); button.classList.remove("work"); button.classList.add("done"); confetti(button); setTimeout(() => button.classList.remove("done"), 1500); await fresh().catch(() => {}); say(out, done[0], false, ...done.slice(1)); return true }
  catch (e) { say(out, why(e), true); console.warn(e) } finally { button.disabled = false; button.classList.remove("work"); refill() }
}
function trader() {
  const input = el("input", { id: "amount", inputMode: "decimal", autocomplete: "off", placeholder: "0", ariaLabel: "Amount" }), got = el("output"), go = el("button", { type: "submit", className: "b go wide2" }), out = el("p", { className: "say", role: "status" }), quick = el("div", { className: "quick" }), have = el("span"), effect = el("span"), pay = el("div", { className: "unit" }), get = el("div", { className: "unit" });
  const seg = el("div", { className: "seg", style: "display:grid;grid-template-columns:1fr 1fr" }, ...["buy", "sell"].map(s => el("button", { type: "button", textContent: s === "buy" ? "Buy" : "Sell", onclick: () => { side = s; say(out, ""); turn() } }))); let whole = null;
  /** What the form asks for: the tokens, and the SOL that goes in or out. */
  const wants = () => {
    const c = open, t = input.value.trim().replace(",", "."); if (!/^\d*\.?\d*$/.test(t) || !(+t > 0) || +t > 1e13) return null;
    if (side === "buy") { const tokens = tokensFor(c, BigInt(Math.round(+t * 1e9))); return tokens ? { tokens, lamports: cost(c, tokens), full: !c.pool && tokens === c.tokens - END } : null }
    const tokens = whole !== null && input.value === whole ? bag : BigInt(Math.round(+t * 1e6)); return tokens ? { tokens, lamports: tokens > bag ? 0n : pays(c, tokens), more: tokens > bag } : null;
  };
  const tell = () => {
    const w = wants(), c = open; have.textContent = side === "buy" ? `Balance ${sol(purse.has)}` : `Balance ${bag ? many(bag) : 0}`; got.textContent = !w || w.more ? "0" : side === "buy" ? many(w.tokens) : sol(w.lamports, 6); effect.textContent = "";
    if (w && !w.more) { const n = side === "buy" ? { sol: c.sol + w.lamports * 100n / 101n, tokens: c.tokens - w.tokens } : { sol: c.sol - w.lamports * 100n / 99n, tokens: c.tokens + w.tokens }; effect.textContent = `Price ${sign((cap(n) / cap(c) - 1) * 100)}` }
    go.textContent = w?.more ? `You have ${many(bag)} ${c.ticker}` : w?.full ? "Buy the rest" : `${side === "buy" ? "Buy" : "Sell"} ${c.ticker}`; for (const b of quick.children) b.disabled = side === "sell" && !bag;
  };
  function turn() {
    const c = open, s = [html(MARK), "SOL"], t = [html(rat(c.mint, 22)), c.ticker]; [...seg.children].forEach((b, i) => b.setAttribute("aria-pressed", (i ? "sell" : "buy") === side)); input.value = ""; whole = null; pay.replaceChildren(...side === "buy" ? s : t); get.replaceChildren(...side === "buy" ? t : s);
    quick.replaceChildren(...(side === "buy" ? [["0.0005"], ["0.001"], ["0.002"], ["0.005"]] : [["25%", 4n], ["50%", 2n], ["All", 1n]]).map(([label, part]) => el("button", { type: "button", textContent: label, onclick: () => { if (part) { input.value = String(Number(bag / part) / 1e6); whole = part === 1n ? input.value : null } else input.value = label; tell() } }))); tell();
  }
  input.oninput = tell; const f = el("form", { className: "panel" }, seg, el("div", { className: "pay" }, el("div", { className: "r1" }, el("span", { textContent: "You pay" }), have), el("div", { className: "r2" }, input, pay), quick), el("div", { className: "pay" }, el("div", { className: "r1" }, el("span", { textContent: "You get" }), effect), el("div", { className: "r2" }, got, get)), go, out);
  f.onsubmit = async e => {
    e.preventDefault(); const c = open, w = wants(), what = side; if (!w) return input.focus(); if (w.more) return;
    const done = await act(go, out, async (k, tell) => {
      const at = await wallet(k.me, c.mint), pair = [W(k.me), W(from58(c.at)), W(c.vault), W(at), R(TOKEN)]; let id;
      if (what === "buy") {
        // The price may go up by 3 percent before this gets in, and no more.
        const most = w.lamports + w.lamports * 3n / 100n, join = !(await account(to58(at))); await need(k, Number(most) + (join ? RENT : 0) + 335_000, tell); say(out, "");
        id = await send(k, [...join ? [{ program: ASSOCIATED, accounts: [W(k.me), W(at), R(k.me), R(c.mint), R(SYSTEM), R(TOKEN)], data: [1] }] : [], { program: PROGRAM, accounts: [...pair, R(SYSTEM)], data: [1, ...pad(w.tokens), ...pad(most)] }]);
      } else { await need(k, 10_000, tell); say(out, ""); id = await send(k, [{ program: PROGRAM, accounts: pair, data: [2, ...pad(w.tokens), ...pad(w.lamports * 97n / 100n)] }]) }
      return [what === "buy" ? `You bought ${many(w.tokens)} ${c.ticker}.` : `You sold ${many(w.tokens)} ${c.ticker}.`, ["See it", see(id)]];
    });
    if (done) { input.value = ""; tell() }
  };
  f.turn = turn; f.tell = tell; return f;
}
function show() {
  $("one").hidden = !open; $("home").hidden = !!open; if (!open) { view = null; document.title = "Launch a coin with your own rat on it"; return board() }
  document.title = `${open.name} (${open.ticker})`; if (view?.at !== open.at) { listed = -1; view = build(open); view.form.turn() } paint(); list(open);
}
async function fresh() {
  if (!open) return; const was = open.at, [a, b] = await Promise.all([account(was), has(open)]); if (open?.at !== was || !a) return;
  const c = read(a); if (!c || c.trades < open.trades) return; open = c; bag = b; const i = coins.findIndex(c => c.at === was); if (i >= 0) coins[i] = open; else coins.push(open); show();
}
async function route() {
  const m = location.hash.match(/^#coin=([1-9A-HJ-NP-Za-km-z]{32,44})$/), mint = m && from58(m[1]);
  if (!mint) { open = null; return show() }
  let c = coins.find(c => same(c.mint, mint)); if (!c) { const a = await account(to58(await own(PROGRAM, text("coin"), mint))); c = a && read(a) }
  if (!c || hidden.has(m[1]) || !decent(c.name, c.ticker)) { open = null; return show() }
  open = c; bag = 0n; side = "buy"; show(); scrollTo(0, 0); await fresh();
}
addEventListener("hashchange", () => route().catch(console.warn)); addEventListener("resize", () => { if (open) chart(open) });

// ---- the wallet ----
const pill = $("pill"), menu = $("menu"), shut = () => { menu.hidden = true; pill.setAttribute("aria-expanded", false) };
pill.onclick = () => { menu.hidden = !menu.hidden; pill.setAttribute("aria-expanded", !menu.hidden) }; addEventListener("pointerdown", e => { if (!$("wallet").contains(e.target)) shut() }); addEventListener("keydown", e => { if (e.key === "Escape") shut() });
addEventListener("purse", () => { $("pill-sol").textContent = sol(purse.has, 3); if (view) view.form.tell() });

// ---- a new coin ----
let id = 0, first = 1_000_000;
async function shuffle() { id = crypto.getRandomValues(new Uint32Array(1))[0]; const k = await key(), mint = await own(PROGRAM, text("mint"), k.me, number(id, 4)), f = $("face"); f.style.setProperty("--h", hueOf(mint)); f.firstElementChild.replaceWith(html(rat(mint, 100, true))); f.classList.remove("new"); void f.offsetWidth; f.classList.add("new") }
const start = () => { $("make").showModal(); say($("make-say"), ""); shuffle(); $("name").focus() }; $("new").onclick = $("new2").onclick = start; $("shut").onclick = () => $("make").close(); $("shuffle").onclick = shuffle; $("make").onclick = e => { if (e.target === $("make")) $("make").close() };
picks($("first"), b => { first = +b.dataset.n }); $("ticker").oninput = () => { $("ticker").value = $("ticker").value.toUpperCase().replace(/[^A-Z0-9]/g, "") };
$("form").onsubmit = async e => {
  e.preventDefault(); const name = $("name").value.trim().replace(/\s+/g, " "), ticker = $("ticker").value, out = $("make-say"), go = $("form").querySelector(".go");
  if (!name) return $("name").focus(); if (!ticker) return $("ticker").focus(); if (!/^[A-Za-z0-9][A-Za-z0-9 ]{0,23}$/.test(name)) return say(out, WHY[16], true); if (!decent(name, ticker)) return say(out, "Pick another name. That one hurts people.", true);
  go.disabled = $("shuffle").disabled = true; go.classList.add("work"); say(out, "");
  try {
    const k = await key(), n = number(id, 4), m = await own(PROGRAM, text("mint"), k.me, n), [c, v, at] = await Promise.all([own(PROGRAM, text("coin"), m), own(PROGRAM, text("vault"), m), wallet(k.me, m)]), tokens = first ? tokensFor({ sol: START_SOL, tokens: START_TOKENS, pool: false }, BigInt(first)) : 0n;
    await need(k, 2_480_000 + (first ? first + RENT : 0) + 340_000, w => say(out, w)); say(out, "");
    const list = [{ program: PROGRAM, accounts: [W(k.me), W(m), W(c), W(v), R(TOKEN), R(SYSTEM)], data: [0, ...n, ...words(name, 24), ...words(ticker, 8)] }];
    if (first) list.push({ program: ASSOCIATED, accounts: [W(k.me), W(at), R(k.me), R(m), R(SYSTEM), R(TOKEN)], data: [1] }, { program: PROGRAM, accounts: [W(k.me), W(c), W(v), W(at), R(TOKEN), R(SYSTEM)], data: [1, ...pad(tokens), ...pad(first)] });
    await send(k, list, 180_000); confetti(go); $("form").reset(); $("make").close(); location.hash = `coin=${to58(m)}`; look().catch(() => {});
  } catch (e) { say(out, why(e), true); console.warn(e) } finally { go.disabled = $("shuffle").disabled = false; go.classList.remove("work"); refill() }
};

// ---- on mainnet, with the visitor's own wallet ----
if (MAIN) {
  const w = await import("./wallet.js"), box = $("pick"), list = $("wallets"); let wait = null;
  const take = got => { net.wallet = got && { me: Uint8Array.from(got.account.publicKey), at: got.account.address, sign: tx => w.sign(got, tx) }; $("pill").lastChild.textContent = got ? " SOL" : ""; refill(); if (open) { bag = 0n; fresh().catch(() => {}) } board() };
  const use = async (one, quiet) => { const got = await w.connect(one, quiet, take); localStorage.setItem("launch-wallet", one.name); take(got); return net.wallet };
  mainnet(CONFIG.ways, () => new Promise((yes, no) => {
    wait?.(Error("No wallet picked.")); wait = no; const found = w.wallets(); say($("pick-say"), found.length ? "" : "I can’t find a wallet in this browser. Install one and reload.");
    list.replaceChildren(...found.map(one => el("button", { type: "button", className: "b", onclick: () => use(one).then(k => { wait = null; box.close(); yes(k) }, e => { console.warn(e); say($("pick-say"), "It didn’t connect. Try again.", true) }) }, /^data:image\//.test(one.icon) ? el("img", { src: one.icon, alt: "", width: 24, height: 24 }) : null, one.app ? "Use my wallet app" : one.name)));
    $("make").close(); box.showModal(); box.onclose = () => { wait?.(Error("No wallet picked.")); wait = null };
  }));
  $("where").textContent = "Real SOL. Experimental and not audited, so only use what you can lose";
  const name = localStorage.getItem("launch-wallet"); if (name) (async () => { for (let i = 0; i < 10; i++) { const one = w.wallets().find(x => x.name === name); if (one) return use(one, true).catch(() => {}); await new Promise(r => setTimeout(r, 100)) } })();
}

refill();
await Promise.allSettled([look().catch(e => { $("coins").replaceChildren(el("p", { className: "empty", textContent: e.message })) }), location.hash && route()]);
let beat = 0; setInterval(() => { if (document.hidden) return; if (open) fresh().catch(() => {}); if (++beat % 2 === 0) look().catch(() => {}) }, 8000);
