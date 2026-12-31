// Runs the built program in LiteSVM, a Solana runtime on your own machine, with coins of both token programs.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { AccountRole, appendTransactionMessageInstruction, createTransactionMessage, generateKeyPairSigner, getAddressEncoder, getProgramDerivedAddress, lamports, pipe, setTransactionMessageFeePayerSigner, signTransactionMessageWithSigners } from "@solana/kit";
import { FailedTransactionMetadata, LiteSVM } from "litesvm";

const svm = new LiteSVM(), SYSTEM = "11111111111111111111111111111111", TOKEN = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", TOKEN_2022 = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const DAY = 86_400n, T = 1_800_000_000n, M = 1_000_000n, [TOO_MUCH, NOT_ALLOWED, OVER_LIMIT, WRONG_ADDRESS] = [10, 11, 12, 13];
const key = () => generateKeyPairSigner(), [program, payer] = await Promise.all([key(), key()]);
svm.addProgramFromFile(program.address, process.env.SO || "target/deploy/allowance_coins.so");
svm.airdrop(payer.address, lamports(1_000_000_000_000n));
const signs = (who) => ({ address: who.address, role: AccountRole.WRITABLE_SIGNER, signer: who }), plain = (who) => ({ address: who.address ?? who, role: AccountRole.WRITABLE }), reads = (who) => ({ address: who.address ?? who, role: AccountRole.READONLY });
const setTime = (t) => { const c = svm.getClock(); c.unixTimestamp = t; svm.setClock(c); }, encode = (a) => getAddressEncoder().encode(a);
let used = 0;
async function call(tag, accounts, ...numbers) {
  const data = new Uint8Array(1 + 8 * numbers.length); data[0] = tag;
  numbers.forEach((n, i) => new DataView(data.buffer).setBigUint64(1 + 8 * i, n, true));
  svm.expireBlockhash();
  const m = pipe(createTransactionMessage({ version: 0 }), (m) => setTransactionMessageFeePayerSigner(payer, m), (m) => svm.setTransactionMessageLifetimeUsingLatestBlockhash(m), (m) => appendTransactionMessageInstruction({ programAddress: program.address, accounts, data }, m));
  const r = svm.sendTransaction(await signTransactionMessageWithSigners(m));
  if (r instanceof FailedTransactionMetadata) { const e = r.err(); try { return e.err().code ?? String(e); } catch { return String(e); } }
  used = Number(r.computeUnitsConsumed()); return "ok";
}
const put = (address, data, owner) => svm.setAccount({ address, data, executable: false, lamports: lamports(5_000_000n), programAddress: owner, space: BigInt(data.length) });
/** A mint. `extension` is a Token-2022 one, as its number and how long it is. */
async function coin(by, extension) {
  const at = (await key()).address, d = new Uint8Array(extension ? 166 + 4 + extension[1] : 82), v = new DataView(d.buffer);
  v.setBigUint64(36, 10n ** 15n, true); d[44] = 6; d[45] = 1;
  if (extension) { d[165] = 1; v.setUint16(166, extension[0], true); v.setUint16(168, extension[1], true); }
  put(at, d, by); return at;
}
async function holder(by, mint, owner, amount) {
  const at = (await key()).address, d = new Uint8Array(165); d.set(encode(mint)); d.set(encode(owner.address ?? owner), 32); new DataView(d.buffer).setBigUint64(64, amount, true); d[108] = 1;
  put(at, d, by); return at;
}
const held = (at) => { const a = svm.getAccount(at); return a?.data?.length >= 165 ? new DataView(a.data.buffer, a.data.byteOffset).getBigUint64(64, true) : 0n; };
async function fresh(by, most = 100n * M, inside = 1000n * M, mint) {
  mint ??= await coin(by); const [owner, agent, thief] = await Promise.all([key(), key(), key()]);
  for (const w of [owner, agent, thief]) svm.airdrop(w.address, lamports(1_000_000_000n));
  setTime(T);
  // The coins' address goes into the allowance's, so it's made first and then given to it.
  const coins = (await key()).address, at = (await getProgramDerivedAddress({ programAddress: program.address, seeds: ["allowance", encode(owner.address), encode(agent.address), encode(coins)] }))[0];
  const fill = (who) => { const d = new Uint8Array(165); d.set(encode(mint)); d.set(encode(who), 32); new DataView(d.buffer).setBigUint64(64, inside, true); d[108] = 1; put(coins, d, by); };
  const open = (who = owner, where = at) => call(0, [signs(who), plain(where), reads(agent), reads(coins), reads(by), reads(SYSTEM)], most);
  fill(owner.address); assert.equal(await open(), WRONG_ADDRESS, "the coins have to belong to it");
  fill(at); assert.equal(await open(owner, thief.address), WRONG_ADDRESS, "it only opens at its own address"); assert.equal(await open(), "ok");
  const [shop, loot, mine] = await Promise.all([holder(by, mint, await key(), 0n), holder(by, mint, thief, 0n), holder(by, mint, owner, 0n)]);
  return { by, mint, owner, agent, thief, coins, at, open, shop, loot, mine, left: () => held(coins),
    pay: (n, { who = signs(agent), to = shop, from = coins, of = mint, token = by } = {}) => call(1, [who, plain(at), plain(from), plain(to), reads(of), reads(token)], n),
    set: (n, who = signs(owner)) => call(2, [who, plain(at)], n),
    close: ({ who = signs(owner), to = mine, from = coins } = {}) => call(3, [who, plain(at), plain(from), plain(to), reads(mint), reads(by)]) };
}
for (const [name, by] of [["SPL Token", TOKEN], ["Token-2022", TOKEN_2022]]) {
  test(`${name}: the agent pays up to its limit, and a new day starts again`, async () => {
    const w = await fresh(by);
    assert.equal(await w.pay(60n * M), "ok"); console.log(`# a payment takes ${used} CU`);
    assert.equal(await w.pay(40n * M + 1n), OVER_LIMIT); assert.equal(await w.pay(40n * M), "ok"); assert.equal(await w.pay(1n), OVER_LIMIT);
    setTime(T + DAY - 1n); assert.equal(await w.pay(1n), OVER_LIMIT); setTime(T + DAY); assert.equal(await w.pay(100n * M), "ok");
    assert.equal(held(w.shop), 200n * M); assert.equal(w.left(), 800n * M);
  });
  test(`${name}: with a limit of 0, whoever has the key gets nothing`, async () => {
    const w = await fresh(by, 0n), me = signs(w.agent), other = await fresh(by, 100n * M, 1000n * M, w.mint);
    for (const n of [1n, 1000n * M, 2n ** 64n - 1n, 2n ** 63n]) assert.equal(await w.pay(n, { to: w.loot }), OVER_LIMIT);
    for (let d = 0n; d < 40n; d++) { setTime(T + d * DAY); assert.equal(await w.pay(1n, { to: w.loot }), OVER_LIMIT); }
    assert.equal(await w.set(1000n * M, me), NOT_ALLOWED); assert.equal(await w.set(1000n * M, plain(w.owner)), NOT_ALLOWED);
    assert.equal(await w.close({ who: me, to: w.loot }), NOT_ALLOWED); assert.equal(await w.close({ who: plain(w.owner), to: w.loot }), NOT_ALLOWED); assert.equal(await w.close({ who: signs(w.thief), to: w.loot }), NOT_ALLOWED);
    assert.notEqual(await w.open(), "ok"); assert.equal(await w.open(w.thief), WRONG_ADDRESS);
    // Another allowance, with a limit, can't reach these coins either.
    assert.equal(await other.pay(1n, { from: w.coins, to: other.loot }), WRONG_ADDRESS); assert.equal(await other.close({ from: w.coins }), WRONG_ADDRESS);
    assert.equal(held(w.loot), 0n); assert.equal(w.left(), 1000n * M);
  });
  test(`${name}: the owner changes the limit, and takes everything back`, async () => {
    const w = await fresh(by, 0n); assert.equal(await w.set(5n), "ok"); assert.equal(await w.pay(5n), "ok"); assert.equal(await w.pay(1n), OVER_LIMIT);
    assert.equal(await w.set(5000n * M), "ok"); assert.equal(await w.pay(1000n * M), TOO_MUCH);
    assert.equal(await w.close(), "ok"); assert.equal(held(w.mine), 1000n * M - 5n); assert.equal(svm.getBalance(w.at) ?? 0n, 0n); assert.notEqual(await w.pay(1n), "ok");
  });
  test(`${name}: wrong accounts are refused`, async () => {
    const w = await fresh(by), fake = await coin(by), wrong = await holder(by, fake, w.thief, 0n), no = async (p) => assert.notEqual(await p, "ok");
    await no(w.pay(1n, { of: fake })); await no(w.pay(1n, { to: wrong })); await no(w.pay(1n, { token: by === TOKEN ? TOKEN_2022 : TOKEN })); await no(w.pay(1n, { token: program.address })); await no(w.pay(1n, { to: w.thief.address }));
    for (const who of [signs(w.thief), plain(w.agent), signs(w.owner)]) assert.equal(await w.pay(1n, { who }), NOT_ALLOWED);
    await no(call(1, [signs(w.agent), plain(w.at), plain(w.coins), plain(w.loot), reads(w.mint), reads(by)])); await no(call(1, [signs(w.agent), plain(w.at), plain(w.coins), plain(w.loot), reads(w.mint), reads(by)], 1n, 1n)); await no(call(9, [signs(w.agent), plain(w.at)], 1n));
    assert.equal(w.left(), 1000n * M);
  });
}
test("a coin that can take a fee or be taken back is refused", async () => {
  for (const extension of [[1, 108], [12, 32], [14, 64], [99, 8]]) { const w = await fresh(TOKEN_2022, 100n * M, 1000n * M, await coin(TOKEN_2022, extension)); assert.notEqual(await w.pay(1n), "ok", `extension ${extension[0]}`); }
});
// MINT is a file with the answer to getAccountInfo for a real coin, to try the program with that one.
if (process.env.MINT) test("the real coin", async () => {
  const { value } = JSON.parse(readFileSync(process.env.MINT, "utf8")).result, mint = (await key()).address; put(mint, new Uint8Array(Buffer.from(value.data[0], "base64")), value.owner);
  const w = await fresh(value.owner, 0n, 5_000_000n * M, mint);
  assert.equal(await w.pay(1n, { to: w.loot }), OVER_LIMIT); assert.equal(await w.set(7n), "ok"); assert.equal(await w.pay(7n), "ok"); assert.equal(held(w.shop), 7n); assert.equal(await w.close(), "ok"); assert.equal(held(w.mine), 5_000_000n * M - 7n);
});
