// The same signature as in starter/quantum/src/lib.rt: 30 secrets, hashed as often as each byte says.
import { own } from "../run/chain.js";
import { number, text } from "../play/pocket.js";
export const BYTES = 28, CHAINS = 30;
const sha = async (...parts) => new Uint8Array(await crypto.subtle.digest("SHA-256", Uint8Array.from(parts.flatMap(p => [...p]))));
/** Hashes a value from one step up to another. */
export async function climb(chain, from, to, value) {
  const block = new Uint8Array(BYTES + 2); block[0] = chain; block.set(value, 2);
  for (let step = from; step < to; step++) { block[1] = step; block.set(new Uint8Array(await crypto.subtle.digest("SHA-256", block)).subarray(0, BYTES), 2) }
  return block.slice(2);
}
/** The vault number `index` that comes from this seed. */
export async function vault(program, seed, index) {
  const secrets = await Promise.all(Array.from({ length: CHAINS }, async (_, i) => (await sha(text("secret"), seed, number(index, 4), [i])).slice(0, BYTES)));
  const key = await sha(...await Promise.all(secrets.map((s, i) => climb(i, 0, 255, s)))), at = await own(program, text("quantum"), key);
  for (let bump = 255; bump >= 0; bump--) if ((await sha(text("quantum"), key, [bump], program, text("ProgramDerivedAddress"))).every((b, i) => b === at[i])) return { secrets, at, bump };
}
/** The 30 bytes that get signed: 28 of a hash, and how far those are from 255. */
export async function digits(program, { from, to, next, amount, salt }) {
  const m = [...(await sha(text("rat-sdk quantum vault"), program, from, to, next, number(amount, 8), number(salt, 4))).slice(0, BYTES)], sum = m.reduce((n, b) => n + 255 - b, 0);
  return [...m, sum >> 8, sum & 255];
}
/** The salt, out of 800, whose signature takes Solana the least work. */
export async function salted(program, m) {
  const all = await Promise.all(Array.from({ length: 800 }, async (_, salt) => (await digits(program, { ...m, salt })).reduce((a, b) => a + b)));
  return all.indexOf(Math.max(...all));
}
export const sign = (secrets, d) => Promise.all(d.map((b, i) => climb(i, 0, b, secrets[i])));
export const data = (bump, { salt, amount }, signature) => [0, bump, ...number(salt, 4), ...number(amount, 8), ...signature.flatMap(s => [...s])];
/** About what the program uses to check it. */
export const units = d => 40_000 + 150 * d.reduce((n, b) => n + 255 - b, 0);
