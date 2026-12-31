import { assemble, begin, move, think, CODE, BANK, TURNS } from "./model.js";
import { LANGS, SEES, WHEN, DO, parse, compile, print, build } from "./compile.js";
import { scene } from "./scene.js";
import { to58, from58, to64, from64, same, own } from "../run/chain.js";

if (top !== self) { document.body.textContent = "Open this page by itself."; throw new Error("framed") }
const $ = id => document.getElementById(id), CONFIG = await (await fetch("config.json")).json(), still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const say = (id, words, bad, ...links) => { const e = $(id); e.textContent = words; e.classList.toggle("bad", !!bad); for (const [label, href] of links) { const a = document.createElement("a"); a.href = href; a.target = "_blank"; a.rel = "noopener"; a.textContent = label; e.append(" ", a) } };
const pause = ms => new Promise(r => setTimeout(r, ms)), brief = a => `${a.slice(0, 4)}…${a.slice(-4)}`, luck = () => crypto.getRandomValues(new Uint32Array(1))[0], many = n => n.toLocaleString("en-US");

// ---- the snakes to start from ----
const RULES = [{ when: "always", what: "cheese", much: 2 }, { when: "always", what: "room", much: 1 }], HUE = { cheese: "#b98500", room: "#2f7fd6", walls: "#8a6fd1", hunt: "#de4826", flee: "#1f9d8b" };
const HOUSE = assemble([1, 0, 2].reduce((s, t) => s + `ldxb r2, [r1 + ${t}]\njeq r2, 0, +8\nldxb r3, [r1 + ${6 + t}]\nlsh64 r3, 2\nadd64 r3, 300\nldxb r5, [r1 + ${3 + t}]\nsub64 r3, r5\njle r3, r4, +2\nmov64 r4, r3\nmov64 r0, ${t}\n`, "mov64 r0, 1\nmov64 r4, 0\n") + "exit");
let champion = { name: "rat-sdk’s snake", code: HOUSE };

// ---- your snake: blocks, code or assembly ----
const code = $("code"), marks = $("marks"), kept = (() => { try { return JSON.parse(localStorage.getItem("pit-snake")) } catch { return null } })();
// `from` is what you made it with last: the blocks, a language or assembly. The other tabs show the same snake.
let mine = { from: "blocks", rules: RULES, lang: "ts", text: "" }, tab = "blocks", rows = [], ran = new Set(), wrong = 0, foe = null;
const good = m => m && (m.from === "blocks" ? Array.isArray(m.rules) && m.rules.length <= 8 && m.rules.every(r => Object.hasOwn(WHEN, r.when) && Object.hasOwn(DO, r.what) && Number.isInteger(r.much) && r.much > 0 && r.much < 10) : (m.from === "asm" || Object.hasOwn(LANGS, m.from)) && typeof m.text === "string" && m.text.length < 6000);
if (good(kept)) mine = kept;
const TABS = { blocks: "Blocks", ...LANGS, asm: "Assembly" }, tree = m => m.from === "blocks" ? build(m.rules) : parse(m.text, m.from), asm = m => m.from === "asm" ? m.text : compile(tree(m)), saved = () => { try { localStorage.setItem("pit-snake", JSON.stringify(mine)) } catch {} };
/** Which line each instruction is on. */
const places = text => text.split("\n").flatMap((l, i) => l.replace(/(;|\/\/|#).*$/, "").replace(/^\s*[a-z_]\w*:/i, "").trim() ? [i] : []);
function mark() { marks.replaceChildren(...code.value.split("\n").map((_, i) => { const s = document.createElement("span"); s.textContent = i + 1; s.className = i + 1 === wrong ? "bad" : ran.has(i) ? "ran" : ""; return s })); marks.scrollTop = code.scrollTop }
function read(m = mine) {
  wrong = 0;
  try { const c = assemble(asm(m)); say("note", `${c.length / 8} of ${CODE} Solana instructions`); return c }
  catch (e) { const l = e.message.match(/^line (\d+)/); if (l && m.from === tab) wrong = +l[1]; say("note", /100 is the most/.test(e.message) ? "That’s more than 100 Solana instructions. Make it a little shorter." : e.message[0].toUpperCase() + e.message.slice(1) + ".", true); return null }
  finally { mark() }
}
function open(to) {
  let text = "";
  if (to !== "blocks") { if (to === mine.from) text = mine.text; else if (mine.from === "asm") return say("note", "Assembly can’t turn back into other code. Start from the blocks, or stay here.", true); else try { text = to === "asm" ? asm(mine) : print(tree(mine), to) } catch (e) { return read() } }
  else if (mine.from !== "blocks") { if (mine.text.trim()) try { localStorage.setItem("pit-mine", JSON.stringify(mine)) } catch {} mine = { from: "blocks", rules: mine.rules ?? RULES }; saved() }
  tab = to; ran = new Set(); $("blocks").hidden = to !== "blocks"; $("edit").hidden = to === "blocks"; if (to !== "blocks") { code.value = text; code.scrollTop = 0 } else cards();
  for (const b of $("tabs").children) b.setAttribute("aria-pressed", b.dataset.to === to); $("lang").textContent = LANGS[to] ?? (to === "asm" ? "assembly" : "snake"); read(); back();
}
/** Your own code stays, behind a button, when you go back to the blocks. */
function back() { let m; try { m = JSON.parse(localStorage.getItem("pit-mine")) } catch {} $("tab-mine")?.remove(); if (!good(m) || tab !== "blocks") return; const b = document.createElement("button"); b.type = "button"; b.id = "tab-mine"; b.textContent = "Back to my code"; b.onclick = () => { mine = m; saved(); open(m.from) }; $("tabs").append(b) }
for (const to in TABS) { const b = document.createElement("button"); b.type = "button"; b.dataset.to = to; b.textContent = TABS[to]; b.onclick = () => open(to); $("tabs").append(b) }
code.onscroll = () => { marks.scrollTop = code.scrollTop };
code.oninput = () => { ran = new Set(); mine = { ...mine, from: tab, text: code.value }; saved(); read(); $("score").hidden = true };
code.onkeydown = e => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); $("fight").click() } if (e.key === "Tab" && !e.shiftKey && !e.altKey && code.selectionStart !== code.value.length) { e.preventDefault(); document.execCommand("insertText", false, tab === "js" || tab === "ts" || tab === "asm" ? "  " : "    ") } };
function cards() {
  const change = () => { saved(); read(); $("score").hidden = true };
  $("rules").replaceChildren(...mine.rules.map((r, i) => {
    const li = document.createElement("li"), pickOne = (all, key, label, small) => { const s = document.createElement("select"); s.ariaLabel = label; if (small) s.className = "w"; for (const k in all) s.add(new Option(all[k][0], k, false, r[key] === k)); s.onchange = () => { r[key] = s.value; li.style.setProperty("--hue", HUE[r.what]); change() }; return s };
    const l = document.createElement("label"), n = document.createElement("input"), o = document.createElement("output"), x = document.createElement("button"); n.type = "range"; n.min = 1; n.max = 9; n.value = r.much; n.ariaLabel = "How much"; o.textContent = r.much; n.oninput = () => { r.much = +n.value; o.textContent = n.value; change() }; l.append(n, o);
    x.type = "button"; x.className = "x"; x.textContent = "×"; x.ariaLabel = "Take this block away"; x.onclick = () => { mine.rules = mine.rules.filter((_, j) => j !== i); change(); cards() }; li.style.setProperty("--hue", HUE[r.what]); li.append(pickOne(DO, "what", "What it does"), pickOne(WHEN, "when", "When", true), l, x); return li;
  })); $("more").hidden = mine.rules.length >= 6;
}
$("more").onclick = () => { const free = Object.keys(DO).find(k => !mine.rules.some(r => r.what === k)) ?? "cheese"; mine.rules = [...mine.rules, { when: "always", what: free, much: 2 }]; saved(); cards(); read(); $("score").hidden = true };
mine.rules = structuredClone(mine.rules ?? RULES);
for (const f in SEES) { const tr = $("sees").tBodies[0].insertRow(); tr.insertCell().textContent = f; tr.insertCell().textContent = SEES[f][2] }

// ---- a fight, recorded turn by turn ----
function record(a, b, seed, names, mine = 1) {
  const g = begin(a, b, seed), shots = [], shot = (to, lines) => shots.push({ bodies: g.s.map(s => s.body.slice()), ways: g.s.map(s => s.way), banks: g.s.map(s => s.bank), cheese: g.cheese, wall: g.wall, soon: g.wall < 5 ? g.next - g.turn : 99, out: g.out ? g.out.slice() : null, to, lines });
  shot([], new Set());
  while (g.winner === null) { const lines = new Set(), heads = g.s.map(s => s.body.at(-1)); move(g, (s, seen, i) => think(s, seen, i === mine ? pc => lines.add(pc) : null)); shot(g.s.map((s, i) => heads[i] + [240, 1, 16, 255][s.way] & 255), lines) }
  // The cheese that a turn begins with is what you should see while it runs.
  return { shots, winner: g.winner, names, turns: g.turn, seed };
}
/** Your name in the pit says what you wrote it in. */
const called = () => tab === "blocks" ? "Your snake" : `Your ${tab === "asm" ? "assembly" : TABS[tab]}`;
const show = scene($("stage"), () => document.documentElement.dataset.theme === "dark" ? "dark" : "light");
let film = null, t = 0, over = 0, going = true, rate = 1, before = 0, lined = -1, live = false;
function play(f, on = true) { film = f; t = 0; over = 0; going = on; lined = -1; $("seek").max = f.turns; $("king").textContent = f.names[0]; $("mine").textContent = f.names[1]; $("result").classList.remove("on"); $("pause").textContent = on ? "Pause" : "Play" }
function verdict(f) { const [a, b] = f.shots.at(-1).bodies.map(x => x.length), crashed = f.shots.at(-1).out, why = crashed[0] && crashed[1] ? "Both crashed" : crashed[0] || crashed[1] ? "The other one crashed" : "Time is up"; return f.winner === 2 ? ["A draw", "The champion stays"] : [`${f.names[f.winner]} won`, why === "The other one crashed" ? why : `${why}, ${a} against ${b}`] }
function frame(now) {
  const dt = Math.min(.1, (now - before) / 1000 || 0); before = now;
  if (film) {
    if (going) { if (t < film.turns) t = Math.min(film.turns, t + dt * 7 * rate); else over += dt }
    const n = Math.min(film.turns, Math.floor(t)), i = Math.min(film.turns, n + 1), is = film.shots[i], f = t >= film.turns ? 1 : t - n, was = film.shots[t >= film.turns ? film.turns - 1 : n];
    show.draw(was, { ...is, cheese: f < .8 ? was.cheese || is.cheese : is.cheese }, f, still ? 0 : now, over, over > 0 ? film.winner : null);
    if (lined !== i) {
      lined = i; ran = new Set(live ? [...is.lines].map(pc => rows[pc]) : []); [...marks.children].forEach((s, j) => { if (!s.classList.contains("bad")) s.className = ran.has(j) ? "ran" : "" });
      const turn = document.createElement("strong"); turn.textContent = Math.min(film.turns, n + 1); $("turn").replaceChildren(turn, "turn");
      ["king", "mine"].forEach((id, k) => { const far = document.createElement("span"); far.className = "far"; far.textContent = " instructions"; $(id + "-is").replaceChildren(`${is.bodies[k].length} long, ${many(is.banks[k])}`, far, " left") });
    }
    if (document.activeElement !== $("seek") || going) $("seek").value = t;
    if (over > .5 && !$("result").classList.contains("on")) { const [a, b] = verdict(film), s = document.createElement("small"); s.textContent = b; $("result").replaceChildren(a, s); $("result").classList.add("on"); $("pause").textContent = "Again" }
  }
  requestAnimationFrame(frame);
}
$("pause").onclick = () => { if (!film) return; if (t >= film.turns) return play(film); going = !going; $("pause").textContent = going ? "Pause" : "Play" };
$("seek").oninput = () => { going = false; over = 0; t = +$("seek").value; $("result").classList.remove("on"); $("pause").textContent = "Play" };
$("speed").onclick = () => { rate = rate === 1 ? 2 : rate === 2 ? 4 : rate === 4 ? .5 : 1; $("speed").textContent = rate + "x" };
new ResizeObserver(show.fit).observe($("stage"));

const OURS = { name: "rat-sdk’s snake", code: HOUSE }, rival = () => ({ ours: OURS, champion, friend: foe })[$("against").value] ?? OURS, lit = () => { rows = tab === "asm" ? places(code.value) : []; live = tab === "asm" };
$("against").onchange = () => { $("score").hidden = true; read() };
$("fight").onclick = () => { const c = read(); if (!c) return; lit(); play(record(rival().code, c, luck(), [rival().name, called()])); if (innerWidth < 941) $("king").scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" }) };
$("many").onclick = async () => {
  const c = read(); if (!c) return; $("many").disabled = true; let won = 0, drew = 0;
  try { for (let i = 0; i < 200; i++) { const g = begin(rival().code, c, luck()); while (g.winner === null) move(g); won += g.winner === 1; drew += g.winner === 2; if (i % 10 === 9) { say("note", `${i + 1} fights: ${won} won, ${i + 1 - won - drew} lost, ${drew} draws`); await pause(0) } }
    const share = Math.round(won / 2), beats = won > 200 - won - drew; $("score").hidden = false; $("score").firstChild.style.width = share + "%"; $("score").lastChild.textContent = `You win ${share}%${beats ? `. ${called()} beats ${rival().name === "rat-sdk’s snake" ? "ours!" : "it!"}` : ""}`;
    say("note", beats ? "Now take the pit, on Solana." : "Change something and try again.", false, ...beats ? [["Post it", post(`my ${tab === "blocks" ? "snake" : TABS[tab].toLowerCase() + " snake"} beats ${{ champion: "the champion", friend: "my friend’s" }[$("against").value] ?? "rat-sdk’s"} in ${share}% of fights. can yours?`)]] : []) } finally { $("many").disabled = false }
};

// ---- a dare: a link with your snake in it ----
const pack = async (bytes, way) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new way("deflate-raw"))).arrayBuffer()), safe = b => to64(b).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
const post = (words, link = "https://ratsdk.fun/pit/") => `https://x.com/intent/post?${new URLSearchParams({ text: words, url: link })}`;
$("dare").onclick = async () => { const c = read(); if (!c) return; const link = `${location.origin}/pit/#dare=${safe(await pack(c, CompressionStream))}`; try { await navigator.clipboard.writeText(link); say("note", "Copied a link to your snake. Whoever opens it has to beat it.", false, ["Post it", post("beat my snake", link)]) } catch { say("note", "Here’s a link to your snake:", false, ["open it", link]) } };
async function dared() { const m = location.hash.match(/^#dare=([\w-]{4,1400})$/); if (!m) return; try { const c = await pack(from64(m[1].replaceAll("-", "+").replaceAll("_", "/")), DecompressionStream); if (!c.length || c.length > CODE * 8 || c.length % 8) throw 0; foe = { name: "Your friend’s snake", code: c }; $("against").add(new Option("your friend’s snake", "friend", true, true)); say("chain", "Somebody dares you to beat their snake. ", false); const b = document.createElement("button"); b.type = "button"; b.className = "b"; b.textContent = "Fight ours instead"; b.onclick = () => { foe = null; $("against").value = "ours"; $("against").lastElementChild.remove(); history.replaceState(null, "", location.pathname); say("chain", ""); $("score").hidden = true }; $("chain").append(b) } catch { say("chain", "That link is broken, so you’re up against ours.", true) } }

// ---- Solana ----
const URL_ = "https://api.devnet.solana.com", PROGRAM = from58(CONFIG.devnet), BUDGET = from58("ComputeBudget111111111111111111111111111111"), text = s => new TextEncoder().encode(s), SYSTEM = new Uint8Array(32), see = id => ["See it on chain", `https://explorer.solana.com/tx/${id}?cluster=devnet`];
async function rpc(method, ...params) {
  let a; for (let i = 0; ; i++) { try { const r = await fetch(URL_, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }); if (r.status === 429 && i < 4) { await pause(2500); continue } a = await r.json(); break } catch { if (i > 2) throw Error("I can’t reach Solana. Try again in a moment."); await pause(1200) } }
  if (a.error) { const e = Error(a.error.message); e.code = a.error.code; e.data = a.error.data; throw e } return a.result;
}
/** The same key as Rat Run's free play and the Game Boy's test one. It's only for test SOL. */
async function key() {
  const store = "pocket-signer-key";
  const kept = await navigator.locks.request(store, async () => { if (!localStorage.getItem(store)) { const p = await crypto.subtle.generateKey("Ed25519", true, ["sign", "verify"]); localStorage.setItem(store, to64(new Uint8Array(await crypto.subtle.exportKey("pkcs8", p.privateKey)).slice(-32)) + " " + to64(new Uint8Array(await crypto.subtle.exportKey("raw", p.publicKey)))) } return localStorage.getItem(store) });
  const [seed, me] = kept.split(" ").map(from64); return { me, secret: await crypto.subtle.importKey("pkcs8", Uint8Array.from([48, 46, 2, 1, 0, 48, 5, 6, 3, 43, 101, 112, 4, 34, 4, 32, ...seed]), "Ed25519", false, ["sign"]) };
}
const PIT = await own(PROGRAM, text("pit")), size = n => n < 128 ? [n] : [n & 127 | 128, n >> 7];
async function pit() {
  const { value } = await rpc("getAccountInfo", to58(PIT), { encoding: "base64", commitment: "confirmed" }); if (!value) return null;
  const d = from64(value.data[0]), v = new DataView(d.buffer); let o = 1; const take = n => d.slice(o, o += n), u16 = () => v.getUint16((o += 2) - 2, true), u32 = () => v.getUint32((o += 4) - 4, true), u64 = () => Number(v.getBigUint64((o += 8) - 8, true));
  const who = [to58(take(32)), to58(take(32))], sizes = [u16(), u16()], codes = [take(800), take(800)].map((c, i) => c.slice(0, sizes[i]));
  return { who, codes, top: u16() & 1, was: u16() & 1, luck: u32(), turns: u32(), held: u64(), since: u64(), record: u64(), recordWho: to58(take(32)), fights: u64() };
}
const nameOf = (a, me) => a === CONFIG.house ? "rat-sdk’s snake" : a === me ? "Your snake" : brief(a);
let latest = null, mineAt = null; try { mineAt = to58(from64(localStorage.getItem("pocket-signer-key").split(" ")[1])) } catch {}
async function look() {
  latest = await pit(); const dl = $("stats"); dl.replaceChildren(); const row = (a, b) => { const x = document.createElement("dt"), y = document.createElement("dd"); x.textContent = a; y.textContent = b; dl.append(x, y) };
  if (!latest) { row("In the pit now", "nobody yet"); $("last").hidden = true; return }
  const p = latest; champion = { name: nameOf(p.who[p.top], mineAt), code: p.codes[p.top], who: p.who[p.top] }; if (champion.name === "Your snake") champion = { ...champion, name: "Your champion" };
  row("In the pit now", champion.name); row("Since", new Date(p.since * 1000).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })); row("Fights survived", many(p.held)); row("Most ever", p.record ? `${many(p.record)}, by ${nameOf(p.recordWho, mineAt).startsWith("rat-sdk") ? "rat-sdk’s snake" : nameOf(p.recordWho, mineAt)}` : "0"); row("Fights so far", many(p.fights)); $("last").hidden = !p.fights;
}
function rerun(p) { const a = p.was, b = 1 - a, f = record(p.codes[a], p.codes[b], p.luck, [p.who[a], p.who[b]].map(w => nameOf(w, mineAt))); if (f.names[0] === f.names[1]) f.names[0] = "The champion"; return f }
$("last").onclick = async () => { $("last").disabled = true; try { await look(); if (latest?.fights) { live = false; play(rerun(latest)); $("king").scrollIntoView({ behavior: still ? "auto" : "smooth", block: "center" }) } } catch (e) { say("chain", e.message, true) } finally { $("last").disabled = false } };
async function landed(id, whole, last) {
  for (const from = Date.now(); Date.now() < from + 90000; await pause(1500)) { const height = last ? await rpc("getBlockHeight", { commitment: "confirmed" }) : 0, { value: [s] } = await rpc("getSignatureStatuses", [id]); if (s?.err) { const e = Error("refused"); e.data = { err: s.err }; throw e } if (s && s.confirmationStatus !== "processed") return s.slot; if (last && height > last + 5) break; if (whole) rpc("sendTransaction", whole, { encoding: "base64", skipPreflight: true, maxRetries: 0 }).catch(() => {}) }
  throw Error("It didn’t get in on time. Try again.");
}
/** Signs and sends one call of our program. `writes` are the accounts it changes, after the player. */
async function call(k, writes, data) {
  const { value } = await rpc("getLatestBlockhash", { commitment: "confirmed" }), keys = [k.me, ...writes, SYSTEM, BUDGET, PROGRAM], n = keys.length, mine = [0, ...writes.map((_, i) => i + 1), n - 3];
  const m = Uint8Array.from([1, 0, 3, n, ...keys.flatMap(x => [...x]), ...from58(value.blockhash), 2, n - 2, 0, 5, 2, 0xc0, 0x5c, 0x15, 0, n - 1, mine.length, ...mine, ...size(data.length), ...data]), s = new Uint8Array(await crypto.subtle.sign("Ed25519", k.secret, m)), whole = to64(Uint8Array.from([1, ...s, ...m])), id = to58(s);
  try { await rpc("sendTransaction", whole, { encoding: "base64", preflightCommitment: "confirmed" }) } catch (e) { if (e.code === -32002) throw e }
  return { id, slot: await landed(id, whole, value.lastValidBlockHeight) };
}
const WHY = { 12: "That isn’t a snake the pit can take.", 13: "TOO_SOON", 14: "It waited too long for its fight. Send it again.", 15: "That snake has fought already." };
$("send").onclick = async () => {
  const c = read(); if (!c) return say("chain", "Fix that line first.", true); $("send").disabled = true;
  try {
    const k = await key(); mineAt = to58(k.me); const entry = await own(PROGRAM, text("snake"), k.me), balance = async () => (await rpc("getBalance", mineAt, { commitment: "confirmed" })).value;
    if (await balance() < 3_600_000) {
      say("chain", "Getting you free test SOL…"); const { value } = await rpc("getLatestBlockhash", { commitment: "confirmed" }), r = await fetch("/gameboy/drip", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ to: mineAt, blockhash: value.blockhash }) }).catch(() => null);
      if (!r?.ok) throw Error("The faucet has no test SOL for you right now. Your snake is kept, so try again in an hour."); await landed(await rpc("sendTransaction", (await r.json()).transaction, { encoding: "base64", preflightCommitment: "confirmed" }));
    }
    say("chain", "Sending your snake in…"); await call(k, [entry], [0, ...c]); say("chain", "It’s in. Waiting for a block to bring the luck…");
    let done; for (let i = 0; ; i++) { await pause(i ? 1500 : 2500); try { done = await call(k, [entry, PIT], [1]); break } catch (e) { if (e.data?.err?.InstructionError?.[1]?.Custom !== 13 || i > 12) throw e } }
    await pause(500); await look(); const p = latest, mine = p.who[1 - p.was] === mineAt, f = mine ? rerun(p) : null; lit();
    if (f) { if (f.winner === 1) f.names = [nameOf(p.who[p.was], null), called()]; else f.names[1] = called(); play(f) }
    if (f && !still) { say("chain", "Solana ran the fight. Here it is…", false, see(done.id)); while (film === f && over < .5 && going) await pause(150) }
    say("chain", !f ? "It fought, and somebody else’s fight came right after. See how it went:" : p.top !== p.was ? "Solana ran the fight. Your snake is the new champion!" : "Solana ran the fight. The champion stays.", false, see(done.id), ...f && p.top !== p.was ? [["Post it", post(`my ${tab === "blocks" ? "snake" : TABS[tab].toLowerCase() + " snake"} just took the pit on solana. come and get it`)]] : []);
  } catch (e) { const n = e.data?.err?.InstructionError?.[1]?.Custom; say("chain", WHY[n] && n !== 13 ? WHY[n] : n === 13 ? "Solana was slow to make a block. Try again." : /debit|insufficient|rent/i.test(e.message) ? "There isn’t enough test SOL in it. Try again in an hour." : e.message, true); console.error(e) } finally { $("send").disabled = false }
};

open(mine.from); await dared();
{ const c = read(); play(record(rival().code, c ?? HOUSE, 20261240, [rival().name, called()]), !still) }
requestAnimationFrame(frame); look().catch(() => say("stats", "I can’t reach Solana right now."));
if (new URLSearchParams(location.search).has("shot")) window.pit = { record, play, assemble, HOUSE, begin, move, seek: x => { going = false; t = x }, set: (a, b) => { t = a; over = b; going = false } };
