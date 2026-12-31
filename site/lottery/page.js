import { from58, own, same, to58 } from "../run/chain.js";
import { R, SYSTEM, W, account, all, brief, code, key, mine, number, pause, poor, see, seen, send, sol, text } from "../play/pocket.js";
import { need, refill } from "../play/purse.js";
import { HUES, drum } from "./drum.js";
import { SIZE, luck, read, winner } from "./read.js";

if (top !== self) { document.body.textContent = "Open this page by itself."; throw new Error("framed") }
const $ = id => document.getElementById(id), CONFIG = await (await fetch("config.json")).json(), PROGRAM = from58(CONFIG.devnet), HASHES = "SysvarS1otHashes111111111111111111111111111";
const el = (tag, more = {}, ...inside) => { const e = Object.assign(document.createElement(tag), more); e.append(...inside); return e };
const say = (words, bad, ...links) => tell($("say"), words, bad, ...links), tell = (e, words, bad, ...links) => { e.textContent = words; e.classList.toggle("bad", !!bad); for (const [label, href] of links) e.append(" ", el("a", { href, target: "_blank", rel: "noopener", textContent: label })) };
const link = (at, words) => el("a", { href: seen(at), target: "_blank", rel: "noopener", textContent: words }), name = k => to58(k) === mine() ? "you" : brief(to58(k)), plural = n => `${n} ticket${n === 1 ? "" : "s"}`;
const WHY = { 13: "One player can have up to 1,000 tickets.", 14: "Sales for that round just ended.", 15: "The time isn’t up yet.", 16: "This round is full. The next one starts right after the draw.", 18: "TOO_LATE" };
const why = e => WHY[code(e)] ?? (poor(e) ? "There isn’t enough test SOL in your wallet for that." : e.message === "refused" ? "Solana refused that. Try again." : e.message);

const bowl = drum($("drum"), matchMedia("(prefers-reduced-motion: reduce)").matches);
let at = CONFIG.house, now = null, want = 1, busy = false, filled = "", tried = 0, showing = false, skew = 0;
const left = () => now.ends - Date.now() / 1000 - skew, over = () => now.ends && left() <= 0;
const seat = () => { const me = mine(); return me && now.seats.find(s => to58(s.key) === me) };
function clock() {
  if (!now) return; const s = Math.max(0, Math.ceil(left())), wait = !now.ends;
  $("clock-is").textContent = wait ? "Starts" : over() ? "Time’s up" : "Draw in"; $("clock").textContent = wait ? "with ticket 1" : over() ? "0:00" : s >= 3600 ? `${Math.floor(s / 3600)}h ${Math.floor(s % 3600 / 60)}m` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; $("clock").style.fontSize = wait ? "15px" : "";
  $("buying").hidden = over() || now.closed; $("draw").hidden = !$("buying").hidden;
}
function show() {
  if (!now) return; const me = seat(), cost = now.price * BigInt(want);
  $("which").textContent = at === CONFIG.house ? `Round ${now.round}: in the pot` : `${same(now.maker, from58(mine() ?? "") ?? []) ? "Your" : brief(to58(now.maker)) + "’s"} lottery, round ${now.round}: in the pot`;
  $("pot").textContent = sol(now.pot); $("sold").textContent = now.tickets; $("chance").textContent = me ? `${(me.count / now.tickets * 100).toFixed(me.count === now.tickets ? 0 : 1)}%` : "0%";
  $("tickets").textContent = plural(want); $("enter").textContent = `Buy for ${sol(cost)} test SOL`; $("less").disabled = want < 2 || busy; $("more").disabled = want > 99 || busy;
  $("folk").replaceChildren(...now.seats.map((s, i) => { const dot = el("i"); dot.style.background = HUES[i % HUES.length]; return el("li", {}, dot, `${name(s.key)}, ${s.count}`) }));
  const stamp = `${now.round}:${now.seats.map(s => s.count)}`; if (stamp !== filled && !showing) { bowl.fill(now.seats.map(s => s.count), filled.split(":")[0] !== String(now.round)); filled = stamp }
  if (now.last) {
    const l = now.last, ticket = Number(l.luck % BigInt(l.tickets));
    $("last").replaceChildren(el("strong", { textContent: name(l.who) === "you" ? "You" : brief(to58(l.who)) }), ` won ${sol(l.prize)} test SOL in round ${now.round - 1}, with ticket ${ticket + 1} of ${l.tickets}. `, link(to58(l.who), "See the winner"));
    $("proof").replaceChildren(el("details", {}, el("summary", { textContent: "Check it yourself" }), el("p", {}, `Sales closed in slot ${l.slot.toLocaleString("en-US")}. The first 8 bytes of the next block’s hash are the number `, el("code", { textContent: l.luck.toString() }), `. Divide it by ${l.tickets}, and ${ticket} is left over. Counting from 0, that’s ticket ${ticket + 1}.`)));
  } else { $("last").textContent = "Nobody has won yet."; $("proof").replaceChildren() }
  const old = $("maker"); old?.remove();
  if (now.maker && to58(now.maker) === mine() && at !== CONFIG.house) {
    const row = el("div", { className: "row", id: "maker" }), copy = el("button", { type: "button", className: "b s", textContent: "Copy the link", onclick: async () => { try { await navigator.clipboard.writeText(location.href); copy.textContent = "Copied" } catch { copy.textContent = "Copy it from the address bar" } } }); row.append(copy);
    if (now.kept) row.append(el("button", { type: "button", className: "b s", textContent: `Take your ${sol(now.kept, 6)}`, onclick: () => run(async k => { await send(k, [{ program: PROGRAM, accounts: [W(k.me), W(from58(at))], data: [4] }]); say("It’s in your wallet.") }) }));
    if (!now.tickets) row.append(el("button", { type: "button", className: "b s", textContent: "Close it", onclick: async () => { let shut = false; await run(async k => { await send(k, [{ program: PROGRAM, accounts: [W(k.me), W(from58(at))], data: [5] }]); shut = true }); if (shut) { history.replaceState(null, "", location.pathname); await route(true).catch(() => {}); say("Your lottery is closed, and its test SOL is back in your wallet. This is the main one.") } } }));
    $("say").after(row);
  }
  clock();
}
async function look() {
  const asked = at, a = await account(asked); if (asked !== at) return; const l = a && read(a);
  if (!l) { now = null; $("maker")?.remove(); $("folk").replaceChildren(); bowl.fill([], true); $("which").textContent = "This lottery is closed"; $("buying").hidden = $("draw").hidden = true; $("pot").textContent = "0"; return }
  // An answer from a node that is behind doesn't take the page back.
  if (now?.at === l.at && (l.round < now.round || (l.round === now.round && l.tickets < now.tickets))) return;
  // Somebody else sent the draw: everyone who is watching sees it too.
  const drawn = now?.at === l.at && l.round === now.round + 1 && !showing; now = l; if (drawn) { showing = true; won(null).catch(() => { showing = false }) } show();
}
async function run(work) {
  if (busy) return; busy = true; for (const b of ["enter", "draw", "less", "more"]) $(b).disabled = true; say("One moment…");
  try { await work(await key()) } catch (e) { bowl.spin(false); showing = false; say(why(e), true); console.warn(e) } finally { busy = false; for (const b of ["enter", "draw", "less", "more"]) $(b).disabled = false; await look().catch(() => {}); refill(); others().catch(() => {}) }
}
$("less").onclick = () => { want--; show() }; $("more").onclick = () => { want++; show() };
$("enter").onclick = () => run(async k => {
  const n = want, first = !now.ends; await need(k, Number(now.price) * n + 345_000, say); say("Buying…");
  const id = await send(k, [{ program: PROGRAM, accounts: [W(k.me), W(from58(at)), R(SYSTEM)], data: [1, ...number(now.round, 4), ...number(n, 8)] }]);
  want = 1; say(`You bought ${plural(n)}.${first ? " Your ticket started the clock." : ""}`, false, ["See it on Solana", see(id)]);
});
/** Closes the sales, waits for the block with the luck, and pays the winner. */
async function finish(k) {
  const lottery = from58(at), round = now.round; showing = true; bowl.spin(true);
  await need(k, 350_000, say);
  for (let i = 0; !now.closed; i++) { say("Closing the sales…"); try { await send(k, [{ program: PROGRAM, accounts: [W(lottery)], data: [2] }]) } catch (e) { if (code(e) === 15) { await look(); if (now.round !== round) return won(null) } if (code(e) === 15 && i < 8) { skew = Math.min(30, skew + 3); await pause(3000); continue } if (code(e) !== 14) throw e } await look(); if (now.round !== round) return won(null) }
  say("Waiting for the block that picks the winner…"); let who = null;
  for (let i = 0; i < 25 && !who; i++) {
    const a = await account(HASHES), n = luck(a.data, now.closed);
    if (n === false) { await send(k, [{ program: PROGRAM, accounts: [W(lottery)], data: [2] }]).catch(e => { if (code(e) === 14) throw Error("That block is too old. Try again in a minute."); throw e }); await look(); if (now.round !== round) return won(null); continue }
    if (n !== null) who = winner(now, n); else await pause(1200);
  }
  if (!who) throw Error("Solana is slow to make a block. Try again.");
  let id = null; for (let i = 0; ; i++) { try { id = await send(k, [{ program: PROGRAM, accounts: [W(lottery), W(who.key)], data: [3] }]); break } catch (e) { await look(); if (now.round !== round) break; if ((code(e) === 17 || code(e) === 19) && i < 4) { await pause(2000); const n = luck((await account(HASHES)).data, now.closed); if (n) who = winner(now, n); continue } throw e } }
  await won(id);
}
async function won(id) {
  for (let i = 0; i < 6 && !(now.last && !now.closed); i++) { await pause(900); await look() }
  const l = now.last; if (!l) { bowl.spin(false); showing = false; return }
  bowl.win(Number(l.luck % BigInt(l.tickets))); const me = name(l.who) === "you";
  say(me ? `You won ${sol(l.prize)} test SOL!` : `${brief(to58(l.who))} won ${sol(l.prize)} test SOL.`, false, ...id ? [["See the draw", see(id)]] : []);
  await pause(6000); showing = false; filled = ""; show();
}
$("draw").onclick = () => run(finish);

// ---- your own, and everyone's ----
const id = () => crypto.getRandomValues(new Uint32Array(1))[0];
$("own").onsubmit = async e => {
  e.preventDefault(); const out = $("own-say"), go = $("own").querySelector("button"), price = Math.round(+$("price").value.trim().replace(",", ".") * 1e9), minutes = +$("minutes").value.trim(), cut = +$("cut").value;
  if (!(price >= 1_000_000 && price <= 1e12)) return tell(out, "A ticket costs at least 0.001 test SOL.", true); if (!Number.isInteger(minutes) || minutes < 1 || minutes > 43200) return tell(out, "Pick from 1 minute to 30 days, which is 43,200 minutes.", true);
  go.disabled = true; tell(out, "One moment…");
  try {
    const k = await key(), n = number(id(), 4), lottery = await own(PROGRAM, text("lottery"), k.me, n); await need(k, 3_300_000, w => tell(out, w)); tell(out, "Starting it on Solana…");
    const done = await send(k, [{ program: PROGRAM, accounts: [W(k.me), W(lottery), R(SYSTEM)], data: [0, ...n, ...number(price, 8), ...number(minutes, 4), ...number(cut, 4)] }]);
    tell(out, "It’s on Solana. Share this page’s link.", false, ["See the transaction", see(done)]); location.hash = `lottery=${to58(lottery)}`; others().catch(() => {});
  } catch (e) { tell(out, why(e), true); console.warn(e) } finally { go.disabled = false; refill() }
};
async function others() {
  const list = (await all(PROGRAM, SIZE)).map(read).filter(Boolean).sort((a, b) => (b.at === CONFIG.house) - (a.at === CONFIG.house) || Number(b.pot - a.pot) || b.round - a.round).slice(0, 8);
  $("others").replaceChildren(...list.length > 1 ? list.map(l => { const a = el("a", { href: l.at === CONFIG.house ? "#" : `#lottery=${l.at}` }, el("span", {}, el("strong", { textContent: l.at === CONFIG.house ? "The main one" : `By ${name(l.maker)}` }), ` · ${sol(l.price)} a ticket, ${l.minutes} min`), el("span", { textContent: l.tickets ? `${sol(l.pot)} in the pot` : "no tickets yet" })); if (l.at === at) a.setAttribute("aria-current", "true"); return a }) : []);
}
async function route(jump) {
  const m = location.hash.match(/^#lottery=([1-9A-HJ-NP-Za-km-z]{32,44})$/); at = m && from58(m[1])?.length === 32 ? m[1] : CONFIG.house;
  now = null; filled = ""; want = 1; say(""); await look(); others().catch(() => {}); if (jump) scrollTo({ top: 0, behavior: "smooth" });
}
addEventListener("hashchange", async () => { while (busy) await pause(300); route(true).catch(e => say(e.message, true)) });

refill(); await document.fonts.load("700 20px Figtree").catch(() => {}); await route(false).catch(e => say(e.message, true));
setInterval(clock, 500);
setInterval(() => {
  if (document.hidden || busy) return; look().catch(() => {});
  // Whoever has a ticket and this page open draws by themselves, a moment apart so that they don't all do it at once.
  if (now && over() && seat() && Date.now() > tried + 45000) { tried = Date.now(); const round = now.round, here = at; setTimeout(() => { if (now && at === here && now.round === round && over()) run(finish) }, 1500 + Math.random() * 6000) }
}, 7000);
