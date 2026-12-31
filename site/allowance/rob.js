// Asks Solana's test network what a stolen agent's key can do. It runs each transaction on the real program and tells us the answer, but keeps nothing.
import { from58, to64, from64 } from "../run/chain.js";
export const RPC = "https://api.devnet.solana.com";
export const PROGRAM = "Eao9Us6zWtFNVtSSRj6Jh2DzaztFPsMEcxAS3MftA6qW", ALLOWANCE = "HLBUN5RnUELCnFq8KFemUhydHqXkACxx6VYq1Pno5piW", OWNER = "5fE3kynUH3xSyAivBZeXbhkyKN2WJnYZtVzX8tiQKpT3", AGENT = "CKuKFHKQogvHTg3yXGFxPjbeEUr5N9TorT5bg9P2sDsG", THIEF = "7MdJEuMvBKBo5DFynXzYy4AHCt8ZPFVZNmrmuPpMJDSx";
const CLOCK = "SysvarC1ock11111111111111111111111111111111", keys = Object.fromEntries(Object.entries({ PROGRAM, ALLOWANCE, OWNER, AGENT, THIEF }).map(([k, v]) => [k, from58(v)]));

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

// Accounts: the thief pays the network fee, then the agent, the allowance, the owner and the program.
const T = 0, G = 1, A = 2, O = 3, P = 4;
const ix = (accounts, ...data) => [P, accounts.length, ...accounts, data.length, ...data];
export const pay = (lamports, by = G) => ix([by, A, T], 1, ...u64(lamports));
export const set = (most, by) => ix([by, A], 2, ...u64(most));
export const close = (by) => ix([by, A], 3);
export const BY = { agent: G, owner: O, thief: T };

/** What the allowance is now, from the chain. */
export async function look() {
  const [{ value: [a, clock] }, least] = await Promise.all([rpc("getMultipleAccounts", [ALLOWANCE, CLOCK], { encoding: "base64", commitment: "confirmed" }), rpc("getMinimumBalanceForRentExemption", 89)]);
  if (!a) throw new Error("gone");
  const d = from64(a.data[0]), v = new DataView(d.buffer), now = new DataView(from64(clock.data[0]).buffer).getBigInt64(32, true);
  return { inside: BigInt(a.lamports - least), most: v.getBigUint64(65, true), spent: now - v.getBigInt64(73, true) < 86400n ? v.getBigUint64(81, true) : 0n };
}
/** Runs these instructions in one transaction. `owner` says whether the owner signs too. */
export async function ask(list, owner = false) {
  const order = owner ? [T, G, O, A, P] : [T, G, A, O, P], name = { [T]: "THIEF", [G]: "AGENT", [A]: "ALLOWANCE", [O]: "OWNER", [P]: "PROGRAM" };
  const signs = owner ? 3 : 2, at = (i) => order.indexOf(i);
  const count = (n) => n < 128 ? [n] : [n & 127 | 128, n >> 7];
  const moved = list.map(([p, n, ...rest]) => [at(p), n, ...rest.slice(0, n).map(at), ...rest.slice(n)]);
  // The allowance and the thief are written to. The keys that sign come first, then those that are only read.
  const message = [signs, signs - 1, owner ? 1 : 2, order.length, ...order.flatMap((i) => [...keys[name[i]]]), ...new Uint8Array(32), ...count(moved.length), ...moved.flat()];
  const wire = Uint8Array.from([signs, ...new Uint8Array(64 * signs), ...message]);
  if (wire.length > 1232) throw new Error("too long");
  const { value } = await rpc("simulateTransaction", to64(wire), { encoding: "base64", sigVerify: false, replaceRecentBlockhash: true, commitment: "confirmed", accounts: { encoding: "base64", addresses: [ALLOWANCE] } });
  const bad = value.err?.InstructionError;
  if (value.err && !bad) throw new Error(JSON.stringify(value.err));
  return { ok: !value.err, code: bad?.[1]?.Custom ?? (bad ? JSON.stringify(bad[1]) : null), which: bad?.[0], logs: value.logs ?? [], units: value.unitsConsumed };
}
