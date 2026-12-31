// The prize on mainnet: what's still inside, and how long is left. Everything comes from Solana.
const COINS = "J75Jo1YuP3S7oTUL3o5BUqFd9UNXqqVtyb4BCngWKAzA", FULL = 348_847_541_434n, END = Date.UTC(2027, 0, 31, 23, 59, 59), $ = (id) => document.getElementById(id);
async function look() {
  try {
    const r = await fetch("https://solana-rpc.publicnode.com", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getAccountInfo", params: [COINS, { encoding: "jsonParsed", commitment: "confirmed" }] }), signal: AbortSignal.timeout(20000) });
    const { result } = await r.json(); if (!result) throw 0;
    const left = BigInt(result.value?.data.parsed.info.tokenAmount.amount ?? 0);
    $("prize").textContent = $("prize-top").textContent = `${(left / 1_000_000n).toLocaleString("en-US")} RAT`;
    const over = Date.now() > END, a = Object.assign(document.createElement("a"), { href: `https://explorer.solana.com/address/${COINS}`, textContent: over ? "It’s over" : "Coins have left" });
    $("taken").replaceChildren(left >= FULL ? "Nobody yet" : a);
  } catch { $("taken").textContent = "Can’t reach Solana"; }
}
function clock() {
  const s = Math.floor((END - Date.now()) / 1000), two = (n) => String(n).padStart(2, "0");
  $("left").textContent = s < 0 ? "It’s over" : `${Math.floor(s / 86400)}d ${two(Math.floor(s / 3600) % 24)}h ${two(Math.floor(s / 60) % 60)}m`;
}
look(); setInterval(() => { if (!document.hidden) look(); }, 30_000);
clock(); setInterval(clock, 10_000);
