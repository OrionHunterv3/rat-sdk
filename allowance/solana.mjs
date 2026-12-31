// The parts of Solana that the agent's side and the owner's side both need, without any dependencies.
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const RPC = process.env.SOLANA_RPC || "https://api.devnet.solana.com", LETTERS = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
export function to58(bytes) { let n = 0n, s = ""; for (const b of bytes) n = n * 256n + BigInt(b); for (; n; n /= 58n) s = LETTERS[Number(n % 58n)] + s; for (const b of bytes) { if (b) break; s = "1" + s; } return s; }
/** The 32 bytes of an address, or null. */
export function from58(text) {
  if (typeof text !== "string" || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(text)) return null;
  let n = 0n; for (const c of text) n = n * 58n + BigInt(LETTERS.indexOf(c));
  if (n >> 256n) return null;
  const bytes = Uint8Array.from(Buffer.from(n.toString(16).padStart(64, "0"), "hex"));
  return to58(bytes) === text ? bytes : null;
}
/** "0.25" to lamports, exactly. */
export function lamportsOf(sol) {
  const m = /^(\d{1,9})(?:\.(\d{1,9}))?$/.exec(String(sol).trim());
  const n = m ? BigInt(m[1]) * 1_000_000_000n + BigInt((m[2] ?? "").padEnd(9, "0")) : 0n;
  if (n <= 0n) throw new Error("The amount has to be a number of SOL above 0, like 0.05.");
  return n;
}
export const inSol = (n) => { const s = String(n).padStart(10, "0"); return `${s.slice(0, -9)}.${s.slice(-9)}`.replace(/\.?0+$/, "") + " SOL"; };
export const u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(n); return b; };

export async function keyOf(FILE, who) {
  if (!existsSync(FILE)) throw new Error(`There's no key in ${FILE}. Run \`node ${who}.mjs key\` first.`);
  const all = Uint8Array.from(JSON.parse(readFileSync(FILE, "utf8")));
  const secret = await crypto.subtle.importKey("pkcs8", Uint8Array.from([48, 46, 2, 1, 0, 48, 5, 6, 3, 43, 101, 112, 4, 34, 4, 32, ...all.slice(0, 32)]), "Ed25519", false, ["sign"]);
  return { address: all.slice(32), sign: async (m) => new Uint8Array(await crypto.subtle.sign("Ed25519", secret, m)) };
}
export async function makeKey(FILE) {
  if (!existsSync(FILE)) {
    const pair = await crypto.subtle.generateKey("Ed25519", true, ["sign", "verify"]);
    const seed = new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey)).slice(-32), address = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
    mkdirSync(dirname(FILE), { recursive: true, mode: 0o700 });
    writeFileSync(FILE, JSON.stringify([...seed, ...address]), { mode: 0o600, flag: "wx" }); chmodSync(FILE, 0o600);
  }
  return to58((await keyOf(FILE)).address);
}

export async function rpc(method, ...params) {
  const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(20_000) });
  const j = await r.json();
  if (j.error) throw Object.assign(new Error(j.error.message), { code: j.error.code, data: j.error.data });
  return j.result;
}

const P = 2n ** 255n - 19n, D = 37095705934669439343138083508754565189542113879843219016388785533085940283555n;
function power(b, e) { let r = 1n; for (b %= P; e; e >>= 1n) { if (e & 1n) r = r * b % P; b = b * b % P; } return r; }
/** Whether these 32 bytes are a point of the curve, so that somebody could have the key to them. */
function onCurve(bytes) {
  let y = 0n; for (let i = 31; i >= 0; i--) y = y << 8n | BigInt(i === 31 ? bytes[i] & 127 : bytes[i]);
  y %= P;
  const xx = (y * y + P - 1n) % P * power((D * y % P * y + 1n) % P, P - 2n) % P;
  return xx === 0n ? !(bytes[31] & 128) : power(xx, (P - 1n) / 2n) === 1n;
}
/** The address that belongs to a program and these seeds. */
export async function own(program, ...seeds) {
  for (let bump = 255; bump >= 0; bump--) {
    const h = new Uint8Array(await crypto.subtle.digest("SHA-256", Buffer.concat([...seeds, Uint8Array.of(bump), program, Buffer.from("ProgramDerivedAddress")])));
    if (!onCurve(h)) return h;
  }
}
/** Sends one instruction that `key` pays for and signs. The last `reads` addresses are only read. */
export async function send(key, reads, addresses, instruction) {
  const { value } = await rpc("getLatestBlockhash", { commitment: "confirmed" });
  const message = Uint8Array.from([1, 0, reads, addresses.length, ...addresses.flatMap((a) => [...a]), ...from58(value.blockhash), 1, ...instruction]);
  const signature = await key.sign(message), id = to58(signature);
  await rpc("sendTransaction", Buffer.from([1, ...signature, ...message]).toString("base64"), { encoding: "base64", preflightCommitment: "confirmed" });
  for (let i = 0; i < 60; i++) {
    await new Promise((go) => setTimeout(go, 1000));
    const s = (await rpc("getSignatureStatuses", [id])).value[0];
    if (s?.err) throw new Error(`Solana refused it: ${JSON.stringify(s.err)}`);
    if (s && s.confirmationStatus !== "processed") return id;
  }
  throw new Error(`I don't know yet whether it went through. Look at transaction ${id} before you try again.`);
}
