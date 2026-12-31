#!/usr/bin/env node
// Lets an AI agent spend from its allowance, as an MCP server. The key it holds can only spend what the program on Solana allows.
//   node agent.mjs key       makes the agent's key, and prints its address
//   node agent.mjs           runs the server; it needs ALLOWANCE, the address of the allowance
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";

const RPC = process.env.SOLANA_RPC || "https://api.devnet.solana.com", FILE = process.env.AGENT_KEY || join(homedir(), ".config", "rat-allowance", "agent.json");
const LETTERS = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz", FEE = 5000;
function to58(bytes) { let n = 0n, s = ""; for (const b of bytes) n = n * 256n + BigInt(b); for (; n; n /= 58n) s = LETTERS[Number(n % 58n)] + s; for (const b of bytes) { if (b) break; s = "1" + s; } return s; }
/** The 32 bytes of an address, or null. */
function from58(text) {
  if (typeof text !== "string" || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(text)) return null;
  let n = 0n; for (const c of text) n = n * 58n + BigInt(LETTERS.indexOf(c));
  if (n >> 256n) return null;
  const bytes = Uint8Array.from(Buffer.from(n.toString(16).padStart(64, "0"), "hex"));
  return to58(bytes) === text ? bytes : null;
}
/** "0.25" to lamports, exactly. */
function lamportsOf(sol) {
  const m = /^(\d{1,9})(?:\.(\d{1,9}))?$/.exec(String(sol).trim());
  const n = m ? BigInt(m[1]) * 1_000_000_000n + BigInt((m[2] ?? "").padEnd(9, "0")) : 0n;
  if (n <= 0n) throw new Error("The amount has to be a number of SOL above 0, like 0.05.");
  return n;
}
const inSol = (n) => { const s = String(n).padStart(10, "0"); return `${s.slice(0, -9)}.${s.slice(-9)}`.replace(/\.?0+$/, "") + " SOL"; };

async function keyOf() {
  if (!existsSync(FILE)) throw new Error(`There's no key in ${FILE}. Run \`node agent.mjs key\` first.`);
  const all = Uint8Array.from(JSON.parse(readFileSync(FILE, "utf8")));
  const secret = await crypto.subtle.importKey("pkcs8", Uint8Array.from([48, 46, 2, 1, 0, 48, 5, 6, 3, 43, 101, 112, 4, 34, 4, 32, ...all.slice(0, 32)]), "Ed25519", false, ["sign"]);
  return { address: all.slice(32), sign: async (m) => new Uint8Array(await crypto.subtle.sign("Ed25519", secret, m)) };
}
async function makeKey() {
  if (!existsSync(FILE)) {
    const pair = await crypto.subtle.generateKey("Ed25519", true, ["sign", "verify"]);
    const seed = new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey)).slice(-32), address = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
    mkdirSync(dirname(FILE), { recursive: true, mode: 0o700 });
    writeFileSync(FILE, JSON.stringify([...seed, ...address]), { mode: 0o600, flag: "wx" }); chmodSync(FILE, 0o600);
  }
  return to58((await keyOf()).address);
}

async function rpc(method, ...params) {
  const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(20_000) });
  const j = await r.json();
  if (j.error) throw Object.assign(new Error(j.error.message), { code: j.error.code, data: j.error.data });
  return j.result;
}
/** What the allowance is now. */
async function look(at, me) {
  const [{ value: [a, clock, wallet] }, least] = await Promise.all([rpc("getMultipleAccounts", [at, "SysvarC1ock11111111111111111111111111111111", to58(me)], { encoding: "base64", commitment: "confirmed" }), rpc("getMinimumBalanceForRentExemption", 89)]);
  if (!a) throw new Error("The allowance is closed: its owner took everything back.");
  const d = Buffer.from(a.data[0], "base64");
  if (d.length !== 89 || d[0] !== 1) throw new Error("ALLOWANCE isn't the address of an allowance.");
  if (!d.subarray(33, 65).equals(Buffer.from(me))) throw new Error("That allowance is for another agent's key.");
  const most = d.readBigUInt64LE(65), day = d.readBigInt64LE(73), now = Buffer.from(clock.data[0], "base64").readBigInt64LE(32), same = now - day < 86_400n, spent = same ? d.readBigUInt64LE(81) : 0n;
  const inside = BigInt(Math.max(0, a.lamports - least)), today = most > spent ? most - spent : 0n;
  return { program: a.owner, most, spent, inside, can: today < inside ? today : inside, again: same && spent ? new Date(Number(day + 86_400n) * 1000).toISOString() : null, fees: BigInt(wallet?.lamports ?? 0) };
}
const REFUSED = { 10: "there isn't that much in the allowance", 11: "this key isn't the agent's", 12: "it's over today's limit" };
async function pay(at, key, to, lamports) {
  const target = from58(to), place = from58(at);
  if (!target) throw new Error("That isn't a Solana address.");
  if (to === at || to === to58(key.address)) throw new Error("The allowance can't pay itself or the agent.");
  const { program } = await look(at, key.address), { value } = await rpc("getLatestBlockhash", { commitment: "confirmed" });
  const amount = Buffer.alloc(8); amount.writeBigUInt64LE(lamports);
  const message = Uint8Array.from([1, 0, 1, 4, ...key.address, ...place, ...target, ...from58(program), ...from58(value.blockhash), 1, 3, 3, 0, 1, 2, 9, 1, ...amount]);
  const signature = await key.sign(message), id = to58(signature), wire = Buffer.from([1, ...signature, ...message]).toString("base64");
  try { await rpc("sendTransaction", wire, { encoding: "base64", preflightCommitment: "confirmed" }); }
  catch (e) {
    const code = e.data?.err?.InstructionError?.[1]?.Custom;
    if (REFUSED[code]) throw new Error(`Solana refused it: ${REFUSED[code]}. Nothing was paid.`);
    if (e.code === -32002) throw new Error(`Solana refused it: ${e.message}. Nothing was paid.`);
    // After anything else, like a lost connection, it may be on its way.
  }
  for (let i = 0; i < 60; i++) {
    await new Promise((go) => setTimeout(go, 1000));
    let s, height;
    try { s = (await rpc("getSignatureStatuses", [id])).value[0]; if (s?.err) throw Object.assign(new Error(), { final: true }); if (s && s.confirmationStatus !== "processed") return id; height = await rpc("getBlockHeight", { commitment: "confirmed" }); }
    catch (e) { if (e.final) throw new Error(`Solana refused it. Nothing was paid. Transaction: ${id}`); continue; }
    if (!s && height > value.lastValidBlockHeight + 20) throw new Error("It didn't get in on time. Nothing was paid.");
  }
  throw new Error(`I don't know yet whether it went through. Look at transaction ${id} before you try again.`);
}

const TOOLS = [
  { name: "allowance", description: "Shows how much SOL you can still spend today, and what is left in your allowance.", inputSchema: { type: "object", properties: {}, additionalProperties: false } },
  { name: "pay", description: "Pays SOL from your allowance to a Solana address. It can't be undone. A program on Solana refuses anything over the daily limit, and only the owner can change that limit.", inputSchema: { type: "object", properties: { to: { type: "string", description: "The Solana address to pay." }, sol: { type: "string", description: "How much SOL, like \"0.05\"." } }, required: ["to", "sol"], additionalProperties: false } },
];
let line = Promise.resolve();   // one payment at a time
async function use(name, args) {
  const at = process.env.ALLOWANCE, key = await keyOf();
  if (!from58(at)) throw new Error("ALLOWANCE has to be the address of the allowance.");
  if (name === "allowance") {
    const a = await look(at, key.address);
    return `You can spend ${inSol(a.can)} now. The limit is ${inSol(a.most)} a day and you've spent ${inSol(a.spent)} of it.${a.again ? ` The next day starts at ${a.again}.` : ""} There's ${inSol(a.inside)} in the allowance.${a.fees < FEE ? ` You can't pay network fees: ${to58(key.address)} needs a little SOL of its own.` : ""}`;
  }
  if (name === "pay") {
    const lamports = lamportsOf(args.sol), go = line.then(() => pay(at, key, args.to, lamports)); line = go.catch(() => {});
    return `Paid ${inSol(lamports)} to ${args.to}. Transaction: ${await go}`;
  }
  throw new Error("There's no such tool.");
}
function serve() {
  const say = (m) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...m }) + "\n");
  createInterface({ input: process.stdin }).on("line", async (text) => {
    let m; try { m = JSON.parse(text); } catch { return say({ id: null, error: { code: -32700, message: "That isn't JSON." } }); }
    if (m?.id === undefined) return;
    if (m.method === "initialize") return say({ id: m.id, result: { protocolVersion: m.params?.protocolVersion ?? "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "allowance", version: "0.1.0" } } });
    if (m.method === "ping") return say({ id: m.id, result: {} });
    if (m.method === "tools/list") return say({ id: m.id, result: { tools: TOOLS } });
    if (m.method !== "tools/call") return say({ id: m.id, error: { code: -32601, message: "There's no such method." } });
    try { say({ id: m.id, result: { content: [{ type: "text", text: await use(m.params?.name, m.params?.arguments ?? {}) }] } }); }
    catch (e) { say({ id: m.id, result: { content: [{ type: "text", text: e.message }], isError: true } }); }
  });
}
if (process.argv[2] === "key") console.log(await makeKey()); else serve();
