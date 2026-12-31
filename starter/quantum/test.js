// Signs with hashes, and tries to cheat, in LiteSVM, a Solana runtime on your own machine.
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { test } from "node:test";
import {
  AccountRole, address, appendTransactionMessageInstructions, createTransactionMessage, generateKeyPairSigner, getAddressDecoder, getAddressEncoder,
  getProgramDerivedAddress, getTransactionEncoder, lamports, pipe, setTransactionMessageFeePayerSigner, signTransactionMessageWithSigners,
} from "@solana/kit";
import { FailedTransactionMetadata, LiteSVM } from "litesvm";

const SYSTEM = "11111111111111111111111111111111", BUDGET = "ComputeBudget111111111111111111111111111111", BYTES = 28, CHAINS = 30;
const svm = new LiteSVM();
const program = (await generateKeyPairSigner()).address;
svm.addProgramFromFile(program, "target/deploy/my_program.so");
const payer = await generateKeyPairSigner();
svm.airdrop(payer.address, lamports(1_000_000_000_000n));

const raw = (where) => new Uint8Array(getAddressEncoder().encode(where));
const sha = (...parts) => { const h = createHash("sha256"); for (const p of parts) h.update(p); return new Uint8Array(h.digest()) };
const number = (value, size) => Uint8Array.from({ length: size }, (_, i) => Number((BigInt(value) >> BigInt(8 * i)) & 255n));
const has = (where) => svm.getBalance(where) ?? 0n;
const fresh = async () => getAddressDecoder().decode(randomBytes(32));

/** Hashes a value from one step up to another. */
function climb(chain, from, to, value) {
  for (let step = from; step < to; step++) value = sha(Uint8Array.of(chain, step), value).slice(0, BYTES);
  return value;
}
/** A new key: 30 secrets, and the vault that they open. */
async function vault() {
  const secrets = Array.from({ length: CHAINS }, () => new Uint8Array(randomBytes(BYTES)));
  const key = sha(...secrets.map((s, i) => climb(i, 0, 255, s)));
  const [at, bump] = await getProgramDerivedAddress({ programAddress: program, seeds: ["quantum", key] });
  return { secrets, at, bump };
}
/** The 30 bytes that get signed: 28 of the hash, and the count. */
function digits(from, to, next, amount, salt) {
  const m = [...sha("rat-sdk quantum vault", raw(program), raw(from), raw(to), raw(next), number(amount, 8), number(salt, 4)).slice(0, BYTES)];
  const sum = m.reduce((n, b) => n + 255 - b, 0);
  return [...m, sum >> 8, sum & 255];
}
/** Tries some salts, and signs the message that is the cheapest to check. */
function sign(v, to, next, amount, tries = 2000) {
  let salt = 0, best = 0;
  for (let s = 0; s < tries; s++) { const n = digits(v.at, to, next, amount, s).reduce((a, b) => a + b); if (n > best) { best = n; salt = s } }
  return { salt, signature: digits(v.at, to, next, amount, salt).map((b, i) => climb(i, 0, b, v.secrets[i])) };
}
async function spend(v, to, next, amount, { salt, signature }, bump = v.bump) {
  svm.expireBlockhash();
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(payer, m),
    (m) => svm.setTransactionMessageLifetimeUsingLatestBlockhash(m),
    (m) => appendTransactionMessageInstructions([
      { programAddress: BUDGET, data: Uint8Array.from([2, ...number(1_400_000, 4)]) },
      { programAddress: program, accounts: [...[v.at, to, next].map((a) => ({ address: address(a), role: AccountRole.WRITABLE })), { address: SYSTEM, role: AccountRole.READONLY }],
        data: Uint8Array.from([0, bump, ...number(salt, 4), ...number(amount, 8), ...signature.flatMap((s) => [...s])]) },
    ], m),
  );
  const signed = await signTransactionMessageWithSigners(message), size = getTransactionEncoder().encode(signed).length;
  const result = svm.sendTransaction(signed);
  return result instanceof FailedTransactionMetadata ? { error: String(result.err()), logs: result.meta().logs().join("\n") } : { units: Number(result.computeUnitsConsumed()), size };
}
const SOL = 1_000_000_000n;

test("spends, and the rest moves on to a vault with a new key", async () => {
  let v = await vault(), units = 0, size = 0;
  svm.airdrop(v.at, lamports(5n * SOL));
  for (let i = 1; i <= 4; i++) {
    const next = await vault(), to = await fresh(), before = has(v.at), done = await spend(v, to, next.at, SOL, sign(v, to, next.at, SOL));
    assert.ok(done.units, done.logs);
    assert.deepEqual([has(v.at), has(to), has(next.at)], [0n, SOL, before - SOL]);
    units = Math.max(units, done.units); size = done.size; v = next;
  }
  const to = await fresh(), last = await spend(v, to, (await vault()).at, SOL, sign(v, to, (await vault()).at, SOL));
  assert.ok(last.error, "the signature names another next vault");
  const next = (await vault()).at;
  assert.ok((await spend(v, to, next, SOL, sign(v, to, next, SOL))).units);
  assert.equal(has(v.at) + has(next), 0n);
  console.log(`   at most ${units.toLocaleString("en-US")} compute units, ${size} of 1,232 bytes`);
});

test("any signature fits into one transaction, however long it takes to check", async () => {
  let most = 0;
  for (let i = 0; i < 12; i++) {
    const v = await vault(), to = await fresh(), next = (await vault()).at;
    svm.airdrop(v.at, lamports(SOL));
    const done = await spend(v, to, next, SOL / 2n, sign(v, to, next, SOL / 2n, 1));
    assert.ok(done.units, done.logs); most = Math.max(most, done.units);
  }
  console.log(`   without trying salts: at most ${most.toLocaleString("en-US")}`);
});

test("nobody can change what was signed", async () => {
  const v = await vault(), to = await fresh(), next = (await vault()).at, thief = await fresh(), good = sign(v, to, next, SOL);
  svm.airdrop(v.at, lamports(5n * SOL));
  const refused = async (...a) => { const r = await spend(...a); assert.ok(r.error, "it went through"); assert.equal(has(v.at), 5n * SOL) };
  await refused(v, thief, next, SOL, good);
  await refused(v, to, thief, SOL, good);
  await refused(v, to, next, 2n * SOL, good);
  await refused(v, to, next, SOL, { ...good, salt: good.salt + 1 });
  await refused(v, to, next, SOL, good, v.bump - 1);
  await refused(v, to, next, 0n, sign(v, to, next, 0n));
  await refused(v, to, next, 6n * SOL, sign(v, to, next, 6n * SOL));
  await refused(v, to, next, SOL, sign(await vault(), to, next, SOL));
  for (let i = 0; i < 40; i++) {
    const signature = good.signature.map((s) => Uint8Array.from(s)); signature[Math.floor(Math.random() * CHAINS)][Math.floor(Math.random() * BYTES)] ^= 1 << Math.floor(Math.random() * 8);
    await refused(v, to, next, SOL, { ...good, signature });
  }
  assert.ok((await spend(v, to, next, SOL, good)).units, "and the real one still works");
});

test("a thief who hashes on is always short of one byte", async () => {
  // They know the signature, and may raise any byte. They look for a message of theirs that has no lower byte.
  const v = await vault(), to = await fresh(), next = (await vault()).at, thief = await fresh(), { salt } = sign(v, to, next, SOL), signed = digits(v.at, to, next, SOL, salt);
  svm.airdrop(v.at, lamports(5n * SOL));
  let least = CHAINS;
  for (let s = 0; s < 100_000; s++) least = Math.min(least, digits(v.at, thief, thief, SOL, s).filter((b, i) => b < signed[i]).length);
  assert.ok(least > 0);
  // Every way to raise bytes makes the count lower.
  for (let n = 0; n < 100_000; n++) {
    const m = signed.slice(0, BYTES).map((b) => b + Math.floor(Math.random() * (256 - b))), sum = m.reduce((a, b) => a + 255 - b, 0);
    if (m.some((b, i) => b !== signed[i])) assert.ok(sum >> 8 < signed[28] || (sum & 255) < signed[29]);
  }
  console.log(`   in 100,000 tries, at least ${least} bytes were too low`);
});
