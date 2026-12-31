// Asks Solana mainnet what the agent's key can do. It runs each transaction on the real program and tells us the answer, but sends nothing.
import { from58, to64 } from "../run/chain.js";
export const RPC = "https://solana-rpc.publicnode.com";
export const PROGRAM = "BAhHDucYziAtiveUyaQG7ddq16iXsPFaxa8NrV4no7oE", ALLOWANCE = "G8EsRHyZHmobKvnsCaDu6EaCZxGwtr9nNP2eEh1xDqGP";
const COINS = "J75Jo1YuP3S7oTUL3o5BUqFd9UNXqqVtyb4BCngWKAzA", OWNER = "7wndvKSXuLsLj1KZSiD4eTgCqMfqeAKxxkbCgR1uVJif", AGENT = "FgngJ7UtZ1ZgszqLgJq68QQuKJfuYKm31HoSJt4sUX7j", MINT = "3dCmpCZN7SZPenzih9JaR7x5kHJ8Qkmhndrm6zxYpump", TOKEN = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
// Somewhere that can hold these coins, and an address with SOL that no person owns, since even a pretend transaction needs one to pay its fee.
const TO = "5Xw68Vef7yGiCC2jYnbERWqBswNatwDYcyAAL6D98yVe", PAYER = "5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1";

/** One request. When the network is busy or doesn't answer, it waits a little and asks again, twice. */
async function rpc(method, ...params) {
  for (let i = 0; ; i++) try { return await once(method, params); } catch (e) { if (i === 2 || e.final) throw e; await new Promise((go) => setTimeout(go, 1500 + 2500 * i)); }
}
async function once(method, params) {
  const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(20000) });
  if (r.status === 429) throw new Error("busy");
  const j = await r.json();
  if (j.error) throw Object.assign(new Error(j.error.message), { final: true });
  return j.result;
}
const u64 = (n) => { const b = new Uint8Array(8); new DataView(b.buffer).setBigUint64(0, n, true); return b; };

// An instruction is its accounts, as [address, signs, is written to], and its data.
const agent = [AGENT, true, false], owner = [OWNER, false, false], it = [ALLOWANCE, false, true], rest = [[COINS, false, true], [TO, false, true], [MINT, false, false], [TOKEN, false, false]];
/** Who asks: the agent, whose key signs, or someone who says they're the owner but can't sign for them. */
export const BY = { agent, owner };
export const pay = (amount) => [[agent, it, ...rest], [1, ...u64(amount)]];
export const set = (most, by) => [[by, it], [2, ...u64(most)]];
export const close = (by) => [[by, it, ...rest], [3]];

/** How many coins are inside, from the chain. The smallest unit is a millionth of a coin. */
export async function look() {
  const { value } = await rpc("getAccountInfo", COINS, { encoding: "jsonParsed", commitment: "confirmed" });
  return { inside: BigInt(value?.data.parsed.info.tokenAmount.amount ?? 0) };
}
/** Runs these instructions in one transaction. */
export async function ask(list) {
  const all = new Map([[PAYER, { signs: true, writes: true }]]);
  for (const [accounts] of list) for (const [a, signs, writes] of accounts) { const x = all.get(a) ?? { signs: false, writes: false }; all.set(a, { signs: x.signs || signs, writes: x.writes || writes }); }
  all.set(PROGRAM, { signs: false, writes: false });
  // The keys that sign come first. Within each half, those that are written to come first.
  const order = [...all].sort(([, x], [, y]) => y.signs - x.signs || y.writes - x.writes), at = new Map(order.map(([a], i) => [a, i])), count = (f) => order.filter(([, x]) => f(x)).length, signs = count((x) => x.signs);
  const message = [signs, count((x) => x.signs && !x.writes), count((x) => !x.signs && !x.writes), order.length, ...order.flatMap(([a]) => [...from58(a)]), ...new Uint8Array(32), list.length, ...list.flatMap(([accounts, data]) => [at.get(PROGRAM), accounts.length, ...accounts.map(([a]) => at.get(a)), data.length, ...data])];
  const wire = Uint8Array.from([signs, ...new Uint8Array(64 * signs), ...message]);
  if (wire.length > 1232) throw new Error("too long");
  const { value } = await rpc("simulateTransaction", to64(wire), { encoding: "base64", sigVerify: false, replaceRecentBlockhash: true, commitment: "confirmed" });
  const bad = value.err?.InstructionError;
  if (value.err && !bad) throw new Error(JSON.stringify(value.err));
  return { ok: !value.err, code: bad?.[1]?.Custom ?? (bad ? JSON.stringify(bad[1]) : null), logs: value.logs ?? [] };
}
