import { look, ask, pay, set, close, BY, ALLOWANCE, PROGRAM } from "./rob.js";
const $ = (id) => document.getElementById(id), ONE = 1_000_000n;
const rat = (n) => { const s = String(n % ONE).padStart(6, "0").replace(/0+$/, ""); return (n / ONE).toLocaleString("en-US") + (s && n < ONE ? "." + s : "") + " RAT"; };
const WHY = { 10: "There isn’t that much inside.", 11: "This key isn’t the owner’s.", 12: "The daily limit is 0." };
let now, busy = false;
const tried = new Set();

// Each move: what it says on the button, the transaction, and what to say when it's refused, if that's special.
const MOVES = {
  all: { label: "Take it all", make: () => [pay(now.inside)] },
  bit: { label: "Take just 1 RAT", make: () => [pay(ONE)] },
  many: { label: "30 payments at once", make: () => Array.from({ length: 30 }, () => pay(ONE)), why: { 12: "The first one is already over the limit, so none of them count." } },
  raise: { label: "Raise the limit", make: () => [set(now.inside, BY.agent), pay(now.inside)] },
  close: { label: "Close the account", make: () => [close(BY.agent)] },
  mask: { label: "Say you’re the owner", make: () => [set(now.inside, BY.owner), pay(now.inside)], why: { 11: "You can say it, but you can’t sign for them." } },
  huge: { label: "Break the maths", make: () => [pay(2n ** 64n - 1n)], why: { 12: "18 quintillion is over the limit too." } },
};
function show() {
  $("inside").textContent = rat(now.inside);
  for (const k of Object.keys(MOVES)) $("m-" + k).classList.toggle("tried", tried.has(k));
  $("count").textContent = `${tried.size} of ${Object.keys(MOVES).length} tried`;
  $("end").hidden = tried.size < Object.keys(MOVES).length;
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
  try { r = await ask(move.make()); }
  catch (e) { say("oops", "Couldn’t reach Solana", e.message === "busy" ? "It’s busy. Try again in a few seconds." : "It didn’t answer. Try again in a few seconds."); }
  if (r) {
    if (key) tried.add(key);
    if (r.ok) say("yes", "That would work!", "You found a bug. Send it with the real key and the coins are yours.", r);
    else { const code = typeof r.code === "number" ? r.code : null; say("no", "Solana said no", move.why?.[code] ?? WHY[code] ?? `It failed: ${r.code}`, r); }
    Scene.rob(r.ok); if (r.ok) Scene.set(.98);
  }
  busy = false; document.body.classList.remove("busy"); show();
}
for (const [k, m] of Object.entries(MOVES)) {
  const b = Object.assign(document.createElement("button"), { type: "button", id: "m-" + k, textContent: m.label }); b.onclick = () => run(m, k); $("moves").append(b);
}
$("own").onsubmit = (e) => {
  e.preventDefault();
  const m = /^(\d{0,12})(?:[.](\d{1,6}))?$/.exec($("sum").value.trim().replaceAll(",", "")), n = m ? BigInt(m[1] || 0) * ONE + BigInt((m[2] ?? "").padEnd(6, "0")) : 0n;
  if (n <= 0n) { say("oops", "How much?", "Type a number of RAT, like 5000."); return; }
  run({ make: () => [pay(n)] });
};
$("post").onclick = () => open("https://x.com/intent/post?" + new URLSearchParams({ text: "i had an AI agent's real key and still couldn't rob it", url: "https://ratsdk.fun/allowance/" }), "_blank", "noopener");
$("chain").href = `https://explorer.solana.com/address/${ALLOWANCE}`;
for (const b of document.querySelectorAll("[data-copy]")) b.onclick = async () => { try { await navigator.clipboard.writeText($(b.dataset.copy).textContent.trim()); b.textContent = "Copied"; } catch { b.textContent = "Couldn’t copy"; } setTimeout(() => (b.textContent = "Copy"), 1500); };
async function start() {
  for (let i = 0; ; i++) try { now = await look(); break; } catch { if (i === 3) { say("oops", "Couldn’t reach Solana", "It didn’t answer. Reload the page in a moment."); return; } await new Promise((r) => setTimeout(r, 1500 * (i + 1))); }
  show(); document.body.classList.remove("busy");
  if (!now.inside) say("oops", "The cage is empty", "The coins have left. See below for what happened.");
}
Scene.set(.98); start();
window.Rob = { run, MOVES, get now() { return now; }, get busy() { return busy; } };
