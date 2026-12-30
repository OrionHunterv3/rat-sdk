"use strict";
const $ = (id) => document.getElementById(id);
const VAULT = "8bySeA2y2rwwjaJWZVFWWp3kqKTxXLWcYQGaqpEmL63h", FULL = 1_000_432_600, END = Date.UTC(2027, 1, 28, 23, 59, 59);

async function ask(method, ...params) {
  const r = await fetch("https://api.devnet.solana.com", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  const { result } = await r.json();
  if (result === undefined || result === null) throw 0;
  return result;
}

// Who got in: the wallet that paid for the first transaction to leave the vault with less than before.
// It reads the vault's transactions oldest first, a few at a time, so devnet doesn't turn it away.
const seen = new Set();
let thief = null;
async function search() {
  const list = await ask("getSignaturesForAddress", VAULT, { limit: 1000, commitment: "confirmed" });
  const fresh = list.filter((t) => !t.err && !seen.has(t.signature)).reverse();
  for (const { signature } of fresh.slice(0, 5)) {
    const t = await ask("getTransaction", signature, { encoding: "jsonParsed", commitment: "confirmed", maxSupportedTransactionVersion: 0 });
    const keys = t.transaction.message.accountKeys, i = keys.findIndex((k) => k.pubkey === VAULT);
    seen.add(signature);
    if (i >= 0 && t.meta.postBalances[i] < t.meta.preBalances[i]) { thief = { wallet: keys[0].pubkey, signature }; return; }
  }
}

// Everything here comes from Solana. If that can't be read, it says so instead of guessing.
async function look() {
  const by = $("by");
  if (thief) return;
  try {
    const open = (await ask("getBalance", VAULT, { commitment: "confirmed" })).value < FULL;
    await search().catch(() => {});
    by.classList.toggle("lost", open || !!thief);
    if (!thief) { by.textContent = open ? "Someone. Finding their wallet" : "Nobody yet"; return; }
    const a = document.createElement("a");
    a.href = `https://explorer.solana.com/tx/${thief.signature}?cluster=devnet`;
    a.title = thief.wallet;
    a.textContent = `${thief.wallet.slice(0, 4)}…${thief.wallet.slice(-4)}`;
    by.replaceChildren(a);
  } catch { by.textContent = "Can’t reach devnet"; }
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
