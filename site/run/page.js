import { stage, levelOf, LANE } from "./draw.js";
import { Track, Run, seedOf, replay, tapeOf, movesOf, robot, CHEESE, CRATE, LEVEL, MOST } from "./model.js";
import { to58, from58, to64, from64, same, own, games, lists, record } from "./chain.js";

if (top !== self) { document.body.textContent = "Open this page by itself."; throw new Error("framed") }

const $ = id => document.getElementById(id), CONFIG = await (await fetch("config.json")).json();
// The keys are the Pocket Signer's, so what's left in one can be sent on from the other.
const NETS = {
  mainnet: { url: "https://solana-rpc.publicnode.com", store: "pocket-signer-mainnet", link: "" },
  devnet: { url: "https://api.devnet.solana.com", store: "pocket-signer-key", link: "?cluster=devnet" },
};
for (const n in NETS) NETS[n].program = CONFIG[n] ? from58(CONFIG[n]) : null;
const live = !!NETS.mainnet.program;
let net = !live || localStorage.getItem("run-net") === "devnet" ? "devnet" : "mainnet";
if (!live) document.querySelector(".nets").hidden = true;
const FEE = 5000, CLOCK = "SysvarC1ock11111111111111111111111111111111", BUDGET = from58("ComputeBudget111111111111111111111111111111");
const text = s => new TextEncoder().encode(s), many = n => n.toLocaleString("en-US"), clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const brief = address => `${address.slice(0, 4)}…${address.slice(-4)}`;
function write(where, words, bad, ...links) {
  where.textContent = words; where.classList.toggle("bad", !!bad);
  for (const [label, href] of links) { const a = document.createElement("a"); a.href = href; a.target = "_blank"; a.rel = "noopener"; a.textContent = label; where.append(" ", a) }
}
const say = (...a) => write($("say"), ...a), tell = (...a) => write($("tell"), ...a);

// ---- the key: made in this browser and kept in it ----
let seed, me = null, checker, mine = null, table = null, day = Math.floor(Date.now() / 864e5), skew = 0;
async function key() {
  const { store } = NETS[net];
  const stored = await navigator.locks.request(store, async () => {
    if (!localStorage.getItem(store)) {
      const pair = await crypto.subtle.generateKey("Ed25519", true, ["sign", "verify"]);
      localStorage.setItem(store, to64(new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey)).slice(-32)) + " " + to64(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey))));
    }
    return localStorage.getItem(store);
  });
  [seed, me] = stored.split(" ").map(from64);
  checker = await crypto.subtle.importKey("raw", me, "Ed25519", false, ["verify"]);
}

// ---- Solana ----
async function rpc(on, method, ...params) {
  let answer;
  try { answer = await (await fetch(NETS[on].url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json() }
  catch { throw "I can’t reach Solana. Try again in a moment." }
  if (answer.error) { const e = new Error(answer.error.message); e.code = answer.error.code; e.data = answer.error.data; throw e }
  return answer.result;
}
const quietly = f => f().catch(() => {}), pause = ms => new Promise(r => setTimeout(r, ms));
const inSol = n => (n / 1e9).toFixed(9).replace(/\.?0+$/, "");
const program = on => NETS[on].program, today = () => Math.floor((Date.now() / 1000 + skew) / 86400);
let lamports = null, board = null, list = "today", busy = false;
/** Everything the page shows, in one question: the balance, this player's record, the board and Solana's clock. */
async function look() {
  const on = net, who = me;
  const { value } = await rpc(on, "getMultipleAccounts", [to58(table), CLOCK, ...me ? [to58(me), to58(mine)] : []], { encoding: "base64", commitment: "confirmed" });
  if (on !== net || who !== me) return;
  const [b, clock, wallet, rec] = value, bytes = a => from64(a.data[0]), ours = a => a && a.owner === to58(program(on));
  if (clock) skew = Number(new DataView(bytes(clock).buffer).getBigInt64(32, true)) - Date.now() / 1000;
  board = ours(b) ? lists(bytes(b)) : { day: 0, today: [], ever: [] }; board.there = !!ours(b); board.mine = ours(rec) ? record(bytes(rec)) : null;
  if (me) { lamports = wallet?.lamports ?? 0; $("balance").textContent = `${inSol(lamports)} SOL` }
  showlist(); marks();
}
function showlist() {
  if (!board) return;
  const rows = list === "today" ? board.day === today() ? board.today : [] : board.ever;
  $("none").hidden = !!rows.length; $("none").textContent = list === "today" ? "Nobody has run today. Be the first." : "No scores yet. Be the first.";
  $("list").replaceChildren(...rows.map((p, i) => {
    const li = document.createElement("li"), n = document.createElement("i"), who = document.createElement("span"), score = document.createElement("b"), go = document.createElement("button"), address = to58(p.who);
    n.textContent = i + 1; score.textContent = many(p.score); go.type = "button"; go.textContent = "Watch";
    if (me && same(p.who, me)) { li.className = "you"; who.textContent = "You" } else { const c = document.createElement("code"); c.textContent = brief(address); c.title = address; who.append(c) }
    go.setAttribute("aria-label", `Watch the run in place ${i + 1}`); go.onclick = () => watch(p.who, p.score, list === "today" ? board.day : null);
    li.append(n, who, score, go); return li;
  }));
}

// ---- a run ----
const draw = stage($("stage")), still = matchMedia("(prefers-reduced-motion: reduce)").matches;
if (!draw) $("how").textContent = "This browser can’t draw it. The game needs WebGL 2.", $("play").disabled = true;
/** How many rows go by in a second. */
const pace = at => 7.5 + 8.5 * (1 - Math.exp(-at / 750));
let g = null, mode = "menu", queue = [], best = 0;
const lookahead = .4;   // a row counts this much before the rat gets there, so a late turn still looks like a turn
/** `moves` makes it a film: the rat does those, and nothing else. */
function fresh(player, on, moves) {
  g = { player, day: on, run: new Run(seedOf(player, on)), p: -3, x: 0, lane: 1, jump: null, moves, eaten: new Set(), crumbs: [], shake: 0, dead: 0, combo: 0, last: -9, slow: 1, lean: 0, squash: 0 };
  queue = []; $("banner").classList.remove("go");
}
const nobody = new Uint8Array(32);
function menu() { mode = "menu"; const s = me ?? nobody, on = today(); fresh(s, on, [...movesOf(robot(seedOf(s, on), 500).tape)]); g.p = 0; panes("ready") }
function panes(...show) { for (const id of ["ready", "over", "paused", "film"]) $(id).hidden = !show.includes(id); $("game").classList.toggle("on", mode === "run") }
function play() {
  if (!draw || busy) return;
  search++; day = today(); fresh(me ?? nobody, day); mode = "run"; panes(); marks(); sound(); music(true); banner(levelOf(0).name); document.activeElement?.blur(); $("game").scrollIntoView({ block: "end", behavior: "instant" });
}
function banner(words) { const b = $("banner"); b.textContent = words; b.classList.remove("go"); void b.offsetWidth; b.classList.add("go") }
const marks = () => { best = Math.max(best, board?.mine?.best ?? 0); $("mark").textContent = best ? `Best ${many(best)}` : "" };
/** What a button does. A move waits for the next row, and one more can wait behind it. */
function act(move) {
  if (mode !== "run" || g.dead) return;
  if (move < 3) { const lane = queue.reduce((l, m) => l + [0, -1, 1, 0][m], g.run.lane) + (move === 1 ? -1 : 1); if (lane < 0 || lane > 2) return }
  if (queue.length < 2) queue.push(move); else queue[1] = move;
  aim();
}
function aim() { const m = g.moves ? g.moves[g.run.at] : queue[0]; g.lane = g.run.lane + (m === 1 && g.run.lane > 0 ? -1 : m === 2 && g.run.lane < 2 ? 1 : 0) }
function row() {
  const r = g.run, i = r.at;
  let move = 0;
  if (g.moves) { if (i >= g.moves.length) return finish(); move = g.moves[i] }
  else if (queue.length && r.can(queue[0])) move = queue.shift();
  else if (queue.length && queue[0] < 3) queue.shift();
  if (i >= MOST) return finish();
  const why = r.step(move);
  if (move === 3) { g.jump = Math.min(g.p, i - lookahead); if (mode !== "menu") note([[300, 0], [620, .06]], "triangle", .12, .16) }
  g.lane = r.lane;
  if (why) return crash(why, i);
  if (r.ate) {
    g.eaten.add(i * 3 + r.lane); g.combo = i - g.last < 3 ? Math.min(g.combo + 1, 14) : 0; g.last = i;
    if (mode !== "menu") { const hz = 660 * 2 ** ([0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28, 31, 33][g.combo] / 12); note([[hz, 0], [hz * 1.335, .045]], "sine", .1, .13) }
    for (let n = 0; n < 7; n++) g.crumbs.push({ row: i, x: (r.lane - 1) * LANE, y: .8, z: 0, vx: (Math.random() - .5) * 6, vy: 2 + Math.random() * 4, vz: -Math.random() * 6, age: 0, size: .06 + Math.random() * .07 });
  }
  if (r.at % LEVEL === 0 && mode === "run") { banner(levelOf(r.at).name); note([[523, 0], [659, .08], [784, .16], [1046, .24]], "square", .05, .3) }
}
function crash(why, i) {
  g.dead = 1e-6; g.why = why; g.at = i; g.shake = still ? 0 : .5; g.slow = .0; g.combo = 0; if (why === "trap") g.snapped = i;
  for (let n = 0; n < 26; n++) g.crumbs.push({ x: g.x, y: .8, z: -.4, vx: (Math.random() - .5) * 11, vy: 2 + Math.random() * 7, vz: Math.random() * 5 - 1, age: 0, size: .06 + Math.random() * .1, colour: n % 3 ? undefined : [1, 1, 1] });
  if (mode !== "menu") { music(false); note([[190, 0], [120, .07], [60, .15]], "sawtooth", .16, .4); hiss(.35, .3); navigator.vibrate?.(60) }
}
/** The end of a run: a crash, or the end of the road. */
function finish() {
  if (mode === "menu") return menu();
  if (mode === "film") { if (!g.over) { g.over = true; g.slow = 0; $("whose").textContent += " That was the whole run." } return }
  if (g.over) return; g.over = true; g.slow = 0; music(false);
  const score = g.run.score, was = best; mode = "over"; best = Math.max(best, score); marks();
  if (score > 0) keep({ player: to58(g.player), day: g.day, tape: to64(tapeOf(g.run.moves)), score });
  $("got").textContent = many(score); $("gap").classList.toggle("new", score > was);
  $("gap").textContent = g.run.at >= MOST ? "You got to the end of the road!" : score > was ? was ? `New best! ${many(score - was)} more than before.` : "Your first run." : `${many(was - score + 1)} more to beat your best.`;
  offer(score); panes("over"); if (!$("say").contains(document.activeElement)) $("again").focus({ preventScroll: true });
}

// ---- putting a score on Solana ----
let ready = null;
/** The run that can be sent. It's kept, so that closing the page to get SOL doesn't lose it. */
function keep(r) { ready = r; try { const old = JSON.parse(localStorage.getItem("run-kept")); if (old && old.player === r.player && old.day === r.day && old.score >= r.score) return } catch {} localStorage.setItem("run-kept", JSON.stringify(r)) }
function offer(score) { tell(""); $("put").hidden = !me || !score; $("put").disabled = false; $("put").textContent = "Put it on Solana" }
const OUR = { 12: "That run is too old. Solana takes today’s and yesterday’s.", 13: "Run a bit first.", 20: "Solana couldn’t read that run.", 21: "Solana says that you hit a crate.", 22: "Solana says that you hit a trap." };
function wrong(e, to = say) {
  if (typeof e === "string") return to(e, true);
  const code = e.data?.err?.InstructionError?.[1]?.Custom;
  if (OUR[code]) return to(OUR[code], true);
  if (/blockhash not found/i.test(e.message)) return to("That took too long. Try again.", true);
  if (/rent|debit|insufficient/i.test(e.message)) return to("There isn’t enough SOL in it.", true);
  console.error(e); to(`It didn’t work: ${e.message}`, true);
}
/** What this score will cost, and what has to stay behind: Solana wants an address to be empty or to hold a little. */
async function price(on) {
  const need = size => rpc(on, "getMinimumBalanceForRentExemption", size), [least, rec, all] = await Promise.all([need(0), board.mine ? 0 : need(73), board.there ? 0 : need(809)]);
  return { cost: FEE + rec + all, least };
}
function message(hash, run) {
  const tape = from64(run.tape), data = [0, run.day & 255, run.day >> 8, ...tape], size = data.length < 128 ? [data.length] : [data.length & 127 | 128, data.length >> 7];
  return Uint8Array.from([1, 0, 3, 6, ...me, ...mine, ...table, ...new Uint8Array(32), ...BUDGET, ...program(net), ...hash, 2, 4, 0, 5, 2, 0xc0, 0x5c, 0x15, 0, 5, 4, 0, 1, 2, 3, ...size, ...data]);
}
$("put").onclick = async () => {
  if (busy || !ready || !me || ready.player !== to58(me)) return;
  const on = net, run = ready; busy = true; $("put").disabled = $("again").disabled = true; tell("Asking Solana…");
  try {
    if (replay(seedOf(me, run.day), from64(run.tape)) !== run.score) throw "That run doesn’t add up, so I didn’t send it.";
    await look();
    const { cost, least } = await price(on), left = lamports - cost;
    if (left < 0 || (left > 0 && left < least)) {
      $("mine").scrollIntoView({ block: "center", behavior: "smooth" });
      throw on === "devnet" ? "You need some free test SOL first. It’s below. Your run is kept." : `This one costs ${inSol(cost)} SOL. ${$("mine").hidden ? "Save your key below, then send" : "Send"} ${inSol(Math.ceil((cost + least) / 1e5) * 1e5)} SOL to ${$("mine").hidden ? "the address you get" : "your address below"}. Your run is kept.`;
    }
    const { value } = await rpc(on, "getLatestBlockhash", { commitment: "confirmed" }), m = message(from58(value.blockhash), run);
    const secret = await crypto.subtle.importKey("pkcs8", Uint8Array.from([48, 46, 2, 1, 0, 48, 5, 6, 3, 43, 101, 112, 4, 34, 4, 32, ...seed]), "Ed25519", false, ["sign"]);
    const sig = new Uint8Array(await crypto.subtle.sign("Ed25519", secret, m)), whole = to64([1, ...sig, ...m]), id = to58(sig), see = ["See it on chain", `https://explorer.solana.com/tx/${id}${NETS[on].link}`], was = board.mine?.best ?? 0;
    tell("Solana is replaying your run…");
    // Only -32002 says for sure that it went nowhere. After anything else, like a lost connection, it may be on its way.
    try { await rpc(on, "sendTransaction", whole, { encoding: "base64", preflightCommitment: "confirmed" }) } catch (e) { if (e.code === -32002) throw e }
    const end = await landed(on, id, whole, value.lastValidBlockHeight);
    if (end === "refused") tell("Solana refused it.", true, see);
    else if (end === "late") tell("It didn’t get in on time. Try again.", true);
    else if (end === "unknown") tell("I lost the connection. It may still have counted:", true, see);
    else {
      localStorage.removeItem("run-kept"); ready = null; await pause(400); await quietly(look);
      const place = board.day === run.day ? board.today.findIndex(p => same(p.who, me)) : -1;
      tell(`Solana counted ${many(run.score)}${run.score > was ? ", your best yet!" : "."}${place >= 0 ? ` You’re number ${place + 1} today.` : ""}`, false, see, ["Post it", `https://x.com/intent/post?${new URLSearchParams({ text: `${many(run.score)} on rat run. solana replayed every move, so it’s real`, url: "https://ratsdk.fun/run/" + (on === "mainnet" ? "#" + to58(me) : "") })}`]);
      note([[523, 0], [659, .09], [784, .18], [1046, .27], [1318, .36]], "square", .05, .35); $("put").hidden = true;
    }
  } catch (e) { wrong(e, tell) } finally { busy = false; $("put").disabled = $("again").disabled = false }
};
/** Waits until it is in, or can never be, and sends the same bytes again meanwhile. */
async function landed(on, id, whole, last) {
  for (const from = Date.now(); Date.now() < from + 180000; await pause(1500)) {
    try {
      const height = last && await rpc(on, "getBlockHeight", { commitment: "confirmed" });   // asked first, so that a status after it is newer
      const { value: [s] } = await rpc(on, "getSignatureStatuses", [id], { searchTransactionHistory: true });
      if (s?.err) return "refused";
      if (s && s.confirmationStatus !== "processed") return "in";
      if (!s && last && height > last + 5) return "late";
      if (whole) rpc(on, "sendTransaction", whole, { encoding: "base64", skipPreflight: true, maxRetries: 0 }).catch(() => {});
    } catch {}
  }
  return "unknown";
}

// ---- watching a run from the chain ----
const found = new Map(); let search = 0;
/** The tape of a run with this score. It looks through the player's transactions, since the board only has the score. */
async function find(on, player, score, when) {
  const name = [on, to58(player), score, when].join();
  if (found.has(name)) return found.get(name);
  const all = await rpc(on, "getSignaturesForAddress", to58(await own(program(on), text("run"), player)), { limit: 200, commitment: "confirmed" });
  for (const { signature } of all.filter(s => !s.err).slice(0, 60)) {
    const t = await rpc(on, "getTransaction", signature, { encoding: "base64", maxSupportedTransactionVersion: 0, commitment: "confirmed" });
    if (!t || t.meta?.err) continue;
    for (const g of games(from64(t.transaction[0]), program(on))) if (same(g.player, player) && (when === null || g.day === when) && replay(seedOf(player, g.day), g.tape) === score) { found.set(name, g); return g }
  }
  throw "I can’t find that run any more.";
}
async function watch(player, score, when) {
  if (busy) return;
  const mine = ++search; for (const b of $("list").querySelectorAll("button")) b.disabled = true;
  try {
    say("Getting the run from Solana…");
    const t = await find(net, player, score, when);
    if (mine !== search) return;
    say(""); mode = "film"; fresh(player, t.day, movesOf(t.tape)); $("whose").textContent = `${me && same(player, me) ? "Your" : brief(to58(player))} run for ${many(score)}, straight from Solana.`; panes("film"); music(true); $("mark").textContent = "";
    scrollTo({ top: 0, behavior: "smooth" });
  } catch (e) { if (mine === search) wrong(e) } finally { for (const b of $("list").querySelectorAll("button")) b.disabled = false }
}
$("stop").onclick = () => { search++; music(false); menu(); marks() };

// ---- the panel ----
$("save").onclick = () => {
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify([...seed, ...me])], { type: "application/json" }));
  a.download = `pocket-signer-${to58(me).slice(0, 6)}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  localStorage.setItem(NETS[net].store + "-saved", to58(me)); navigator.storage?.persist?.(); wallet();
  say("Saved. Whoever has that file has the SOL, so keep it to yourself.");
};
/** On mainnet the address only shows once the key is saved: what comes in must be able to go out. */
function wallet() {
  const test = net === "devnet", ok = test || localStorage.getItem(NETS[net].store + "-saved") === to58(me);
  $("mine").textContent = ok ? to58(me) : ""; $("mine").hidden = $("copy").hidden = !ok; $("drop").hidden = !test; $("save").hidden = test;
  $("why").textContent = test ? "Your rat’s address. Test SOL is free and worth nothing." : ok ? "Send a little SOL here to put your scores on Solana. 0.004 is plenty to start." : "To send scores, first save your key. If this browser forgets it, that file is the only way to your SOL.";
  $("copy").classList.toggle("main", !test); $("drop").classList.toggle("main", test); $("save").classList.toggle("main", !ok); $("save").textContent = ok ? "Save key again" : "Save my key";
}
$("copy").onclick = async () => { try { await navigator.clipboard.writeText(to58(me)); say("Copied.") } catch { getSelection().selectAllChildren($("mine")); say("Press Ctrl+C or Command+C to copy it.") } };
$("drop").onclick = async () => {
  const who = me; $("drop").disabled = true; say("Getting you some free test SOL…");
  try {
    const { value } = await rpc("devnet", "getLatestBlockhash", { commitment: "confirmed" });
    const r = await fetch("/gameboy/drip", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ to: to58(who), blockhash: value.blockhash }) });
    const id = r.ok ? await rpc("devnet", "sendTransaction", (await r.json()).transaction, { encoding: "base64", preflightCommitment: "confirmed" }) : await rpc("devnet", "requestAirdrop", to58(who), 1e9);
    const end = await landed("devnet", id);
    if (who === me) { await quietly(look); say(end === "in" ? "You have free test SOL." : "The faucet is slow. It may still come.") }
  } catch { if (who === me) say("No free test SOL right now. Copy your address, and ask at", true, ["faucet.solana.com", "https://faucet.solana.com"]) }
  finally { $("drop").disabled = false }
};
for (const b of document.querySelectorAll("[data-net]")) b.onclick = () => { if (b.dataset.net !== net && !busy && mode !== "run") { net = b.dataset.net; localStorage.setItem("run-net", net); open() } };
const tabs = [$("tab-today"), $("tab-ever")];
function choose(tab) { list = tab.id.slice(4); for (const t of tabs) { t.setAttribute("aria-selected", t === tab); t.tabIndex = t === tab ? 0 : -1 } $("scores").setAttribute("aria-labelledby", tab.id); showlist() }
for (const t of tabs) { t.onclick = () => choose(t); t.onkeydown = e => { if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); e.stopPropagation(); const o = tabs[1 - tabs.indexOf(t)]; choose(o); o.focus() } } }


// ---- sound ----
let loud = localStorage.getItem("run-sound") !== "off", audio = null, out = null, beat = null;
$("mute").setAttribute("aria-pressed", loud);
$("mute").onclick = () => { loud = !loud; localStorage.setItem("run-sound", loud ? "on" : "off"); $("mute").setAttribute("aria-pressed", loud); if (loud) sound(); if (out) out.gain.value = loud ? .8 : 0; $("mute").blur() };
function sound() { if (!loud && !audio) return; if (!audio) { audio = new AudioContext(); out = audio.createGain(); out.gain.value = .8; const c = audio.createDynamicsCompressor(); out.connect(c).connect(audio.destination) } if (audio.state === "suspended") audio.resume(); out.gain.value = loud ? .8 : 0 }
function note(notes, type, volume, long, when = 0) { if (!audio || !loud) return; for (const [hz, after] of notes) { const o = audio.createOscillator(), v = audio.createGain(), t = (when || audio.currentTime) + after; o.type = type; o.frequency.value = hz; v.gain.setValueAtTime(volume, t); v.gain.exponentialRampToValueAtTime(.0004, t + long); o.connect(v).connect(out); o.start(t); o.stop(t + long + .02) } }
let white = null;
function hiss(volume, long, when = 0) { if (!audio || !loud) return; if (!white) { white = audio.createBuffer(1, 24000, 48000); const d = white.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1 } const s = audio.createBufferSource(), v = audio.createGain(), t = when || audio.currentTime; s.buffer = white; v.gain.setValueAtTime(volume, t); v.gain.exponentialRampToValueAtTime(.0004, t + long); s.connect(v).connect(out); s.start(t); s.stop(t + long) }
const music = on => { beat = on && audio ? { next: audio.currentTime + .05, i: 0 } : null };
/** A bass, a drum and a hat, which get faster with the rat. */
function tune() {
  if (!beat || !audio) return;
  if (beat.next < audio.currentTime - .5) beat.next = audio.currentTime + .03;
  while (beat.next < audio.currentTime + .12) {
    const i = beat.i++, t = beat.next, hz = n => 440 * 2 ** ((n - 69) / 12), root = [45, 41, 43, 40][Math.floor(i / 16) % 4], n = root + [0, 0, 12, 0, 3, 0, 12, 7][i % 8];
    note([[hz(n), 0]], "square", .055, .13, t); if (i % 2) note([[hz(n + 24), 0]], "sine", .035, .12, t);
    if (i % 4 === 0) { const o = audio.createOscillator(), v = audio.createGain(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(44, t + .1); v.gain.setValueAtTime(loud ? .3 : 0, t); v.gain.exponentialRampToValueAtTime(.0005, t + .2); o.connect(v).connect(out); o.start(t); o.stop(t + .22) }
    if (i % 4 === 2) hiss(.09, .09, t); hiss(.028, .03, t);
    beat.next += 60 / (138 + 5 * (pace(g.p) - 7.5)) / 2;
  }
}

// ---- the buttons ----
const KEYS = { ArrowLeft: 1, a: 1, ArrowRight: 2, d: 2, ArrowUp: 3, w: 3, " ": 3 };
addEventListener("keydown", e => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.("input, textarea")) return;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (mode === "run") { if (k === "Escape" || k === "p") { e.preventDefault(); return hold() } if (KEYS[k]) { e.preventDefault(); if (!e.repeat) act(KEYS[k]) } else if (k === "ArrowDown") e.preventDefault(); return }
  if (e.repeat || e.target.closest?.("a, button") && e.target.id !== "again" && e.target.id !== "play") return;
  if (k === " " || k === "Enter") { if (scrollY > innerHeight * .6) return; e.preventDefault(); if (mode === "paused") resume(); else if (mode === "menu" || mode === "over") play() }
});
let finger = null;
$("game").addEventListener("pointerdown", e => { if (e.target.closest("button, a")) return; finger = { id: e.pointerId, x: e.clientX, y: e.clientY, done: false }; if (mode === "run") e.preventDefault() });
addEventListener("pointermove", e => {
  if (!finger || e.pointerId !== finger.id || mode !== "run") return;
  const x = e.clientX - finger.x, y = e.clientY - finger.y;
  if (Math.max(Math.abs(x), Math.abs(y)) < 24) return;
  const m = Math.abs(x) > Math.abs(y) ? x > 0 ? 2 : 1 : y < 0 ? 3 : 0;
  if (m && m !== finger.last) act(m);
  finger = { id: finger.id, x: e.clientX, y: e.clientY, done: true, last: m };
});
addEventListener("pointerup", e => { if (finger && e.pointerId === finger.id) { if (!finger.done && mode === "run") act(3); finger = null } }); addEventListener("pointercancel", () => { finger = null });
$("game").oncontextmenu = e => e.preventDefault();
const touch = matchMedia("(pointer: coarse)").matches;
if (draw) $("how").textContent = touch ? "Swipe to change lanes. Tap to jump." : "";
if (draw && !touch) $("how").innerHTML = "<kbd>←</kbd> <kbd>→</kbd> change lanes, <kbd>space</kbd> jumps";
$("play").onclick = $("again").onclick = play; $("resume").onclick = () => resume();
function hold() { if (mode !== "run" || g.dead) return; mode = "paused"; music(false); panes("paused"); $("resume").focus({ preventScroll: true }) }
function resume() { mode = "run"; panes(); music(true); document.activeElement?.blur() }
addEventListener("blur", hold); document.addEventListener("visibilitychange", () => { if (document.hidden) { hold(); if (mode === "film") music(false) } });

// ---- it runs ----
let before = performance.now(), time = 0;
function tick(now) {
  const d = Math.min((now - before) / 1000, .05); before = now;
  if (mode !== "paused") move(d);
  tune(); requestAnimationFrame(tick);
}
function move(d) {
  time += d;
  const v = pace(Math.max(0, g.p));
  if (!g.dead) { if (!g.over) g.p += v * d; aim(); while (!g.dead && !g.over && g.run.at <= g.p + lookahead) row() }
  else { g.dead += d; if (g.dead > (still ? .3 : .85)) finish() }
  const want = (g.lane - 1) * LANE, x = g.x; g.x += (want - g.x) * (1 - Math.exp(-d * 19)); const dx = d ? (g.x - x) / d / 60 : 0;
  g.lean += (clamp(dx * 2.5, -1, 1) - g.lean) * (1 - Math.exp(-d * 12)); g.shake *= Math.exp(-d * 6);
  let y = 0, q = 0; if (g.jump !== null) { q = (g.p - g.jump) / 2.2; if (q >= 1) { g.jump = null; g.squash = 1; q = 0 } else y = 1.75 * 4 * q * (1 - q) } g.squash *= Math.exp(-d * 11);
  for (const c of g.crumbs) { c.age += d; c.vy -= 17 * d; c.x += c.vx * d; c.y = Math.max(.05, c.y + c.vy * d); c.z += (c.vz + (g.dead || g.over ? 0 : v * .9)) * d } g.crumbs = g.crumbs.filter(c => c.age < .6 + (g.dead ? .6 : 0));
  const rat = { x: g.x, y, air: y, pace: g.over ? 0 : v * 1.55, roll: -clamp(dx * .9, -.3, .3), turn: -clamp(dx * 1.3, -.42, .42), pitch: q ? (.5 - q) * .5 : 0, wide: 1 + g.squash * .14, tall: 1 - g.squash * .2 };
  if (g.dead) { const t = Math.min(g.dead, .7); rat.pace = 0; rat.hurt = true; if (g.why === "crate") { rat.y = Math.max(0, y + 5 * t - 11 * t * t); rat.pitch = -t * 5; rat.x += g.lean * -t * .6 } else { rat.tall = 1 - Math.min(t * 6, .55); rat.wide = 1 + Math.min(t * 6, .35); rat.y = 0 } }
  $("score").textContent = mode === "menu" || mode === "over" ? "" : many(g.run.score);
  draw?.({ at: g.p + (g.dead && g.why === "crate" ? -Math.min(g.dead * 2.2, .9) : 0), track: g.run.track, time, rat, crumbs: g.crumbs.map(c => ({ at: [c.x, c.y, c.z], size: c.size * clamp((.6 - c.age) * 4 + (g.dead ? 2 : 0)), colour: c.colour })), eaten: (i, lane) => g.eaten.has(i * 3 + lane), snapped: g.snapped, shake: g.shake, speed: clamp((v - 7.5) / 8), lean: still ? 0 : g.lean });
}
async function open() {
  search++; lamports = null; board = null; me = null; best = 0; $("balance").textContent = "…"; $("list").replaceChildren(); $("none").hidden = false; $("none").textContent = "Loading…"; say("");
  for (const b of document.querySelectorAll("[data-net]")) b.setAttribute("aria-pressed", b.dataset.net === net);
  table = await own(program(net), text("board"));
  try { await key(); mine = await own(program(net), text("run"), me); wallet() } catch {
    me = null; say("This browser can’t make a Solana key. You can still play and watch.", true); $("balance").textContent = "No key"; for (const id of ["copy", "drop", "save"]) $(id).disabled = true;
  }
  music(false); menu(); ready = null;
  try { await look() } catch { $("none").textContent = "I can’t reach Solana right now." }
  // A run from before that never got sent
  try { const k = JSON.parse(localStorage.getItem("run-kept")); if (mode === "menu" && me && k && k.player === to58(me) && k.day >= today() - 1 && replay(seedOf(me, k.day), from64(k.tape)) === k.score && k.score > (board?.mine?.best ?? 0)) { ready = k; mode = "over"; best = Math.max(best, k.score); $("got").textContent = many(k.score); $("gap").textContent = "Your last run isn’t on Solana yet."; $("gap").classList.remove("new"); offer(k.score); panes("over") } } catch {}
}
/** ratsdk.fun/run/#ADDRESS plays that player's best run. */
async function shared() {
  const who = from58(location.hash.slice(1));
  if (!who || who.length !== 32) return;
  try {
    const { value } = await rpc(net, "getAccountInfo", to58(await own(program(net), text("run"), who)), { encoding: "base64", commitment: "confirmed" });
    if (!value) return say("That player has no scores yet.");
    const r = record(from64(value.data[0])); await watch(who, r.best, r.bestDay);
  } catch (e) { wrong(e) }
}
window.Game = { get g() { return g }, get mode() { return mode }, get busy() { return busy }, get me() { return me && to58(me) }, get board() { return board }, act, robot, move, draw };
menu(); requestAnimationFrame(tick); await open(); shared(); addEventListener("hashchange", shared);
setInterval(() => { if (!document.hidden && !busy && mode !== "run") quietly(look) }, 20000);
