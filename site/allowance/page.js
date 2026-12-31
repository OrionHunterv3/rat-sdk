import { look, ask, pay, set, close, BY, ALLOWANCE, PROGRAM } from "./rob.js";
const $ = (id) => document.getElementById(id), DAY_LIMIT = 12, SOL = 1_000_000_000n;
const sol = (n) => { const s = String(n).padStart(10, "0"); return `${s.slice(0, -9)}.${s.slice(-9)}`.replace(/\.?0+$/, ""); };
const WHY = { 10: "There isn’t that much in the allowance.", 11: "This key isn’t the owner’s.", 12: "That’s over today’s limit." };
let now, taken = [], busy = false, stopped = false;
const tried = new Set(), stolen = () => taken.reduce((a, b) => a + b, 0n);

// Each move: what it says on the button, the transaction, and whether it's a payment.
const MOVES = {
  all: { label: "Take it all", make: () => [pay(now.inside)] },
  bit: { label: () => `Take ${sol(now.most)} SOL`, make: () => [pay(now.most)], gets: () => now.most },
  many: { label: "50 payments at once", make: () => Array.from({ length: 50 }, () => pay(now.most)) },
  raise: { label: "Raise the limit", make: () => [set(now.inside, BY.agent), pay(now.inside)] },
  close: { label: "Close the account", make: () => [close(BY.agent)] },
  mask: { label: "Say you’re the owner", make: () => [set(now.inside, BY.owner), pay(now.inside)], alone: true },
  huge: { label: "Break the maths", make: () => [pay(2n ** 64n - 1n)] },
};
function show() {
  const got = stolen();
  $("inside").textContent = `${sol(now.inside)} SOL`; $("limit").textContent = `${sol(now.most)} SOL a day`;
  $("got").textContent = `${sol(got)} SOL`; $("part").textContent = `of ${sol(now.inside)}`;
  for (const [k, m] of Object.entries(MOVES)) { const b = $("m-" + k); b.firstChild.textContent = typeof m.label === "function" ? m.label() : m.label; b.classList.toggle("tried", tried.has(k)); }
  $("count").textContent = `${tried.size} of ${Object.keys(MOVES).length} tried`;
  $("end").hidden = tried.size < Object.keys(MOVES).length && got < now.most;
  if (got) { const days = Number((now.inside + now.most - 1n) / now.most); $("days").textContent = `That’s today’s limit. Emptying it would take you ${days} days, and the owner can stop you on any of them.`; }
  else $("days").textContent = "You got nothing. The owner can still stop the key at any time.";
}
function say(kind, head, text, r) {
  $("answer").className = kind; $("head").textContent = head; $("why").textContent = text;
  $("proof").hidden = !r;
  if (r) $("logs").textContent = r.logs.map((l) => l.replaceAll(PROGRAM, "allowance")).join("\n");
}
async function run(move, key) {
  if (busy || !now) return;
  busy = true; document.body.classList.add("busy"); say("wait", "Asking Solana…", "Running it on the real program.");
  let r;
  try {
    // What you took before counts towards the same day, so it goes first in the same transaction.
    // Once the owner stops the key they sign that too, so a thief who says they're the owner has to try it in a transaction of its own.
    const sum = stolen(), before = [...sum ? [pay(sum)] : [], ...stopped && !move.alone ? [set(0n, BY.owner)] : []];
    r = await ask([...before, ...move.make()], stopped && !move.alone);
  } catch (e) {
    say("oops", "Couldn’t reach Solana", e.message === "busy" ? "The test network is busy. Try again in a few seconds." : "The test network didn’t answer. Try again in a few seconds.");
  }
  if (r) {
    if (key) tried.add(key);
    if (r.ok) {
      const gets = move.gets?.() ?? 0n; if (gets) taken.push(gets);
      say("yes", gets ? `You got ${sol(gets)} SOL` : "It worked", gets && stolen() >= now.most ? "And that’s all you get today." : "It’s inside the limit, so Solana lets it through.", r);
      Scene.rob(true); Scene.set(.98);
    } else {
      const code = typeof r.code === "number" ? r.code : null;
      say("no", "Solana said no", stopped && code === DAY_LIMIT ? "The owner stopped this key." : key === "many" && code === DAY_LIMIT ? "Together they’re over today’s limit, so none of them count." : key === "huge" && code === DAY_LIMIT ? "18 quintillion lamports is over today’s limit too." : WHY[code] ?? `It failed: ${r.code}`, r);
      Scene.rob(false);
    }
  }
  busy = false; document.body.classList.remove("busy"); show();
}
for (const [k, m] of Object.entries(MOVES)) {
  const b = Object.assign(document.createElement("button"), { type: "button", id: "m-" + k }); b.append(""); b.onclick = () => run(m, k); $("moves").append(b);
}
$("own").onsubmit = (e) => {
  e.preventDefault();
  const m = /^(\d{0,9})(?:[.,](\d{1,9}))?$/.exec($("sum").value.trim()), n = m ? BigInt(m[1] || 0) * SOL + BigInt((m[2] ?? "").padEnd(9, "0")) : 0n;
  if (n <= 0n) { say("oops", "How much?", "Type a number of SOL, like 0.005."); return; }
  run({ make: () => [pay(n)], gets: () => n });
};
$("stop").onclick = () => { stopped = !stopped; $("stop").textContent = stopped ? "Let it spend again" : "Stop the key"; if (stopped) say("yes", "You’re the owner now", "The limit is 0. Try to rob it again."); else say("wait", "The key works again", "The limit is back."); };
$("again").onclick = () => { taken = []; tried.clear(); stopped = false; $("stop").textContent = "Stop the key"; say("wait", "You have the agent’s key", "Pick a way to rob it."); show(); };
$("post").onclick = () => open("https://x.com/intent/post?" + new URLSearchParams({ text: `i stole an AI agent's key and tried to take its ${sol(now.inside)} SOL. i got ${sol(stolen())}.`, url: "https://ratsdk.fun/allowance/" }), "_blank", "noopener");
$("chain").href = `https://explorer.solana.com/address/${ALLOWANCE}?cluster=devnet`;
for (const b of document.querySelectorAll("[data-copy]")) b.onclick = async () => { try { await navigator.clipboard.writeText($(b.dataset.copy).textContent.trim()); b.textContent = "Copied"; } catch { b.textContent = "Couldn’t copy"; } setTimeout(() => (b.textContent = "Copy"), 1500); };
async function start() {
  for (let i = 0; ; i++) try { now = await look(); break; } catch { if (i === 3) { say("oops", "Couldn’t reach Solana", "The test network didn’t answer. Reload the page in a moment."); return; } await new Promise((r) => setTimeout(r, 1500 * (i + 1))); }
  show(); document.body.classList.remove("busy");
}
Scene.set(.98); start();
window.Rob = { run, MOVES, get now() { return now; }, get taken() { return stolen(); }, get busy() { return busy; } };
