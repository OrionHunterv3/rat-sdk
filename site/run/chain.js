// The parts of Solana that the page needs: base58, the addresses of a program's own accounts, and reading a game out of a transaction.
const LETTERS = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function change(digits, from, to) {
  const out = [];
  for (let n of digits) { for (let i = 0; i < out.length; i++) { n += out[i] * from; out[i] = n % to; n = Math.floor(n / to) } while (n) { out.push(n % to); n = Math.floor(n / to) } }
  for (const n of digits) { if (n) break; out.push(0) }
  return out.reverse();
}
export const to58 = bytes => change(bytes, 256, 58).map(i => LETTERS[i]).join("");
export const from58 = text => [...text].every(c => LETTERS.includes(c)) ? Uint8Array.from(change([...text].map(c => LETTERS.indexOf(c)), 58, 256)) : null;
export const to64 = bytes => { let s = ""; for (const b of bytes) s += String.fromCharCode(b); return btoa(s) };
export const from64 = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));
export const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

const P = 2n ** 255n - 19n, D = 37095705934669439343138083508754565189542113879843219016388785533085940283555n;
function power(b, e) { let r = 1n; for (b %= P; e; e >>= 1n) { if (e & 1n) r = r * b % P; b = b * b % P } return r }
/** Whether these 32 bytes are a point of the curve, so that somebody could have the key to them. */
function onCurve(bytes) {
  let y = 0n;
  for (let i = 31; i >= 0; i--) y = y << 8n | BigInt(i === 31 ? bytes[i] & 127 : bytes[i]);
  y %= P;
  const u = (y * y + P - 1n) % P, v = (D * y % P * y + 1n) % P, xx = u * power(v, P - 2n) % P;
  return xx === 0n ? !(bytes[31] & 128) : power(xx, (P - 1n) / 2n) === 1n;
}
/** The address that belongs to a program and these seeds. */
export async function own(program, ...seeds) {
  for (let bump = 255; bump >= 0; bump--) {
    const h = new Uint8Array(await crypto.subtle.digest("SHA-256", Uint8Array.from([...seeds.flatMap(s => [...s]), bump, ...program, ...new TextEncoder().encode("ProgramDerivedAddress")])));
    if (!onCurve(h)) return h;
  }
}
/** The games in a transaction: { player, day, tape } for each `play` of this program. */
export function games(wire, program) {
  let i = 0;
  const size = () => { let n = 0; for (let s = 0; ; s += 7) { const b = wire[i++]; n |= (b & 127) << s; if (!(b & 128)) return n } };
  const signatures = size();
  i += 64 * signatures;
  if (wire[i] & 128) i++;
  i += 3;
  const keys = Array.from({ length: size() }, () => wire.subarray(i, i += 32)), out = [];
  i += 32;
  for (let n = size(); n; n--) {
    const who = keys[wire[i++]], accounts = Array.from({ length: size() }, () => wire[i++]), long = size(), data = wire.subarray(i, i += long);
    if (who && same(who, program) && data[0] === 0 && data.length > 3 && keys[accounts[0]]) out.push({ player: keys[accounts[0]], day: data[1] | data[2] << 8, tape: data.slice(3) });
  }
  return out;
}
const text32 = t => from58(t), BUDGET = text32("ComputeBudget111111111111111111111111111111"), GUARD = text32("L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95");
/**
 * Whether a wallet gave back this run and nothing else. It may set a fee, and it may add Lighthouse, whose checks can only
 * make a transaction fail. Anything else in there would be signed for too, so then it's no.
 */
export function only(wire, program, me, run, most = 5_000_000) {
  let i = 0, plays = 0, units = 1_400_000, price = 0n;
  const size = () => { let n = 0; for (let s = 0; ; s += 7) { const b = wire[i++]; n |= (b & 127) << s; if (!(b & 128)) return n } };
  if (size() !== 1) return false;   // one signature: nobody else has a part in it
  i += 64;
  const fresh = wire[i] & 128;
  if (fresh && wire[i++] !== 128) return false;
  if (wire[i] !== 1) return false;
  i += 3;
  const keys = Array.from({ length: size() }, () => wire.subarray(i, i += 32));
  if (!keys.length || !same(keys[0], me)) return false;
  i += 32;
  for (let n = size(); n; n--) {
    const who = keys[wire[i++]], accounts = Array.from({ length: size() }, () => keys[wire[i++]]), long = size(), data = wire.subarray(i, i += long);
    if (!who) return false;
    if (same(who, BUDGET)) {
      const v = new DataView(data.buffer, data.byteOffset, data.length);
      if (data[0] === 2 && long === 5) units = Math.min(units, v.getUint32(1, true)); else if (data[0] === 3 && long === 9) price = v.getBigUint64(1, true); else if (data[0] !== 1 && data[0] !== 4) return false;
    } else if (same(who, program)) {
      if (long !== run.length || !same(data, run) || accounts.length !== 4 || !accounts[0] || !same(accounts[0], me)) return false;
      plays++;
    } else if (!same(who, GUARD)) return false;
  }
  if (fresh && size()) return false;   // accounts from a table, which can't be seen here
  return i === wire.length && plays === 1 && price * BigInt(units) / 1_000_000n <= BigInt(most);
}
/** The two lists of the board account. */
export function lists(data) {
  const v = new DataView(data.buffer, data.byteOffset), list = at => Array.from({ length: 10 }, (_, i) => ({ who: data.slice(at + i * 32, at + i * 32 + 32), score: Number(v.getBigUint64(at + 320 + i * 8, true)) })).filter(p => p.score);
  return { day: Number(v.getBigUint64(1, true)), today: list(9), ever: list(409) };
}
export function record(data) {
  const v = new DataView(data.buffer, data.byteOffset), [best, bestDay, day, today, games] = [33, 41, 49, 57, 65].map(i => Number(v.getBigUint64(i, true)));
  return { best, bestDay, day, today, games };
}
