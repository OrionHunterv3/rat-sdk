"use strict";
const $ = (id) => document.getElementById(id);
const VAULT = "8bySeA2y2rwwjaJWZVFWWp3kqKTxXLWcYQGaqpEmL63h", FULL = 1_000_432_600, END = Date.UTC(2027, 1, 28, 23, 59, 59);

// What the vault holds, from Solana. If that can't be read, it says so instead of guessing.
async function look() {
  try {
    const r = await fetch("https://api.devnet.solana.com", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getBalance", params: [VAULT, { commitment: "confirmed" }] }) });
    const now = (await r.json()).result.value;
    if (typeof now !== "number") throw 0;
    const open = now < FULL;
    $("left").textContent = (Math.max(0, now - 432_600) / 1e9).toLocaleString("en-US", { maximumFractionDigits: 4 }) + " test SOL";
    $("left").classList.toggle("lost", open);
    $("by").textContent = open ? "Someone. We’re checking" : "Nobody yet";
  } catch { $("left").textContent = "Can’t reach devnet"; $("by").textContent = "Check the vault below"; }
}
function clock() {
  const s = Math.floor((END - Date.now()) / 1000), two = (n) => String(n).padStart(2, "0");
  $("time").textContent = s < 0 ? "It’s over" : `${Math.floor(s / 86400)}d ${two(Math.floor(s / 3600) % 24)}h ${two(Math.floor(s / 60) % 60)}m ${two(s % 60)}s`;
}
look(); setInterval(() => { if (!document.hidden) look(); }, 30_000);
clock(); setInterval(clock, 1000);

Scene.set({ lock: 1 });
if (Scene.on && !calm) (async () => {
  for (;;) {
    await new Promise((r) => setTimeout(r, 1200));
    await Scene.act({ key: false, got: false, coins: 1 }, () => {});
  }
})();
