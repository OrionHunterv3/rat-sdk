// Runs the built program in LiteSVM, a Solana runtime on your own machine.
import assert from "node:assert/strict";
import { test } from "node:test";
import { AccountRole, appendTransactionMessageInstruction, createTransactionMessage, generateKeyPairSigner, getAddressEncoder, getProgramDerivedAddress, lamports, pipe, setTransactionMessageFeePayerSigner, signTransactionMessageWithSigners } from "@solana/kit";
import { FailedTransactionMetadata, LiteSVM } from "litesvm";

const svm = new LiteSVM(), SYSTEM = "11111111111111111111111111111111", SOL = 1_000_000_000n, DAY = 86_400n, T = 1_800_000_000n;
const [TOO_MUCH, NOT_ALLOWED, OVER_LIMIT, WRONG_ADDRESS] = [10, 11, 12, 13];
const key = () => generateKeyPairSigner(), [program, payer] = await Promise.all([key(), key()]);
svm.addProgramFromFile(program.address, process.env.SO || "target/deploy/allowance.so");
svm.airdrop(payer.address, lamports(1000n * SOL));
const signs = (who) => ({ address: who.address, role: AccountRole.WRITABLE_SIGNER, signer: who });
const plain = (who) => ({ address: who.address ?? who, role: AccountRole.WRITABLE });
const setTime = (t) => { const c = svm.getClock(); c.unixTimestamp = t; svm.setClock(c); };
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
const encode = (a) => getAddressEncoder().encode(a), balance = (a) => svm.getBalance(a.address ?? a) ?? 0n;
const placeOf = async (owner, agent) => (await getProgramDerivedAddress({ programAddress: program.address, seeds: ["allowance", encode(owner.address), encode(agent.address)] }))[0];
async function fresh(most = SOL, put = 10n * SOL) {
  const [owner, agent, thief, shop] = await Promise.all([key(), key(), key(), key()]);
  for (const w of [owner, agent, thief, shop]) svm.airdrop(w.address, lamports(100n * SOL));
  setTime(T);
  const at = await placeOf(owner, agent), open = (who = owner, where = at) => call(0, [signs(who), plain(where), { address: agent.address, role: AccountRole.READONLY }, { address: SYSTEM, role: AccountRole.READONLY }], most, put);
  assert.equal(await open(), "ok");
  const least = balance(at) - put;
  return { owner, agent, thief, shop, at, open, left: () => balance(at) - least, pay: (n, who = signs(agent), to = shop) => call(1, [who, plain(at), plain(to)], n), set: (n, who = signs(owner)) => call(2, [who, plain(at)], n), close: (who = signs(owner)) => call(3, [who, plain(at)]) };
}

test("the agent pays up to its limit, and a new day starts again", async () => {
  const w = await fresh(), had = balance(w.shop);
  assert.equal(await w.pay(6n * SOL / 10n), "ok"); console.log(`# a payment takes ${used} CU`);
  assert.equal(await w.pay(4n * SOL / 10n + 1n), OVER_LIMIT);
  assert.equal(await w.pay(4n * SOL / 10n), "ok");
  assert.equal(await w.pay(1n), OVER_LIMIT);
  setTime(T + DAY - 1n); assert.equal(await w.pay(1n), OVER_LIMIT);
  setTime(T + DAY); assert.equal(await w.pay(SOL), "ok");
  assert.equal(await w.pay(1n), OVER_LIMIT);
  assert.equal(balance(w.shop) - had, 2n * SOL); assert.equal(w.left(), 8n * SOL);
});
test("a stolen agent key gets one day's worth, and the owner can stop it", async () => {
  const w = await fresh();
  assert.equal(await w.pay(10n * SOL, signs(w.agent), w.thief), OVER_LIMIT);
  assert.equal(await w.set(100n * SOL, signs(w.agent)), NOT_ALLOWED); assert.equal(await w.close(signs(w.agent)), NOT_ALLOWED);
  let got = 0n; for (let i = 0; i < 30; i++) if (await w.pay(SOL / 7n, signs(w.agent), w.thief) === "ok") got += SOL / 7n;
  assert.ok(got <= SOL); assert.equal(w.left(), 10n * SOL - got);
  assert.equal(await w.set(0n), "ok"); setTime(T + 5n * DAY); assert.equal(await w.pay(1n), OVER_LIMIT);
  const before = balance(w.owner), all = balance(w.at);
  assert.equal(await w.close(), "ok"); assert.equal(balance(w.owner), before + all); assert.equal(balance(w.at), 0n);
  assert.notEqual(await w.pay(1n), "ok");
});
test("nobody else can use it", async () => {
  const w = await fresh();
  for (const who of [signs(w.thief), plain(w.agent), signs(w.owner)]) assert.equal(await w.pay(1n, who), NOT_ALLOWED);
  for (const who of [signs(w.thief), plain(w.owner)]) { assert.equal(await w.set(5n, who), NOT_ALLOWED); assert.equal(await w.close(who), NOT_ALLOWED); }
  assert.equal(w.left(), 10n * SOL);
  assert.notEqual(await w.open(), "ok", "it can't be opened twice"); assert.equal(await w.open(w.thief), WRONG_ADDRESS, "or by someone else at the same address");
});
test("it stays above what Solana needs, and gives a clear answer when it's empty", async () => {
  const w = await fresh(5n * SOL, 2n * SOL);
  assert.equal(await w.pay(2n * SOL + 1n), TOO_MUCH); assert.equal(await w.pay(2n * SOL), "ok"); assert.equal(w.left(), 0n);
  assert.equal(await w.pay(1n), TOO_MUCH);
  svm.airdrop(w.at, lamports(SOL)); assert.equal(await w.pay(SOL), "ok", "a plain transfer fills it up");
});
test("someone sent SOL to its address first", async () => {
  const [owner, agent] = await Promise.all([key(), key()]); svm.airdrop(owner.address, lamports(10n * SOL));
  const at = await placeOf(owner, agent); svm.airdrop(at, lamports(3n * SOL));
  assert.equal(await call(0, [signs(owner), plain(at), { address: agent.address, role: AccountRole.READONLY }, { address: SYSTEM, role: AccountRole.READONLY }], SOL, SOL), "ok"); assert.equal(balance(at), 4n * SOL);
});
test("random days: never more than the limit between two starts of a day", async () => {
  let x = 77; const random = () => (x = Math.imul(x ^ x >>> 15, 2246822519) + 1 >>> 0, x / 2 ** 32);
  for (let round = 0; round < 6; round++) {
    let most = BigInt(Math.floor(random() * 1e9)), w = await fresh(most, 50n * SOL), now = T, day = 0n, spent = 0n, left = 50n * SOL, ok = 0;
    for (let i = 0; i < 120; i++) {
      now += BigInt(Math.floor(random() ** 3 * 100_000)); setTime(now);
      if (random() < .06) { most = BigInt(Math.floor(random() * 1e9)); assert.equal(await w.set(most), "ok"); }
      const n = BigInt(Math.floor(random() ** 2 * 6e8)), today = now - day >= DAY ? 0n : spent, r = await w.pay(n);
      if (today + n > most) assert.equal(r, OVER_LIMIT); else if (n > left) assert.equal(r, TOO_MUCH); else { assert.equal(r, "ok"); if (now - day >= DAY) day = now; spent = today + n; left -= n; ok++; }
      assert.equal(w.left(), left);
    }
    assert.ok(ok > 5);
  }
});
test("broken calls are refused", async () => {
  const w = await fresh();
  assert.notEqual(await call(1, [signs(w.agent), plain(w.at), plain(w.shop)]), "ok"); assert.notEqual(await call(1, [signs(w.agent), plain(w.at), plain(w.shop)], 1n, 1n), "ok");
  assert.notEqual(await call(9, [signs(w.agent), plain(w.at), plain(w.shop)], 1n), "ok"); assert.notEqual(await call(1, [signs(w.agent), plain(w.shop), plain(w.at)], 1n), "ok");
  assert.notEqual(await call(1, [signs(w.agent), plain(w.at), plain(w.at)], 0n), "ok"); assert.equal(w.left(), 10n * SOL);
});
