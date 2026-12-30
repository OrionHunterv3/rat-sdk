// Runs the built program in LiteSVM, a Solana runtime on your own machine.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  AccountRole, appendTransactionMessageInstruction, createTransactionMessage, generateKeyPairSigner, lamports, pipe,
  setTransactionMessageFeePayerSigner, signTransactionMessageWithSigners,
} from "@solana/kit";
import { FailedTransactionMetadata, LiteSVM } from "litesvm";

const SYSTEM = { address: "11111111111111111111111111111111", role: AccountRole.READONLY };
const [NOT_SIGNED, NOT_OWNER, TOO_MUCH] = [10, 11, 12];
const svm = new LiteSVM();
const [program, payer, owner, thief, vault] = await Promise.all([1, 2, 3, 4, 5].map(() => generateKeyPairSigner()));
svm.addProgramFromFile(program.address, "target/deploy/my_program.so");
for (const who of [payer, owner, thief]) svm.airdrop(who.address, lamports(10_000_000_000n));

const signs = (who) => ({ address: who.address, role: AccountRole.WRITABLE_SIGNER, signer: who });
const plain = (who) => ({ address: who.address, role: AccountRole.WRITABLE });

/** Calls the program. Returns the compute units it used, or its error code as `{ code }`. */
async function call(tag, accounts, amount) {
  const data = new Uint8Array(amount === undefined ? 1 : 9);
  data[0] = tag;
  if (amount !== undefined) new DataView(data.buffer).setBigUint64(1, amount, true);
  svm.expireBlockhash();
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(payer, m),
    (m) => svm.setTransactionMessageLifetimeUsingLatestBlockhash(m),
    (m) => appendTransactionMessageInstruction({ programAddress: program.address, accounts, data }, m),
  );
  const result = svm.sendTransaction(await signTransactionMessageWithSigners(message));
  return result instanceof FailedTransactionMetadata ? { code: result.err().err().code } : Number(result.computeUnitsConsumed());
}
const open = (who = owner, at = vault) => call(0, [signs(who), signs(at), SYSTEM]);
const deposit = (amount, who = owner, at = vault) => call(1, [signs(who), plain(at), SYSTEM], amount);
const withdraw = (amount, who = signs(owner), at = vault) => call(2, [who, plain(at)], amount);
const worked = (used) => assert.equal(typeof used, "number", JSON.stringify(used));
const held = (at = vault) => svm.getBalance(at.address);

worked(await open());
const rent = held();

test("puts SOL in and takes it out", async (t) => {
  const used = [await deposit(5_000n), await withdraw(2_000n)];
  used.forEach(worked);
  assert.equal(held(), rent + 3_000n);
  worked(await withdraw(3_000n));
  assert.equal(held(), rent);
  t.diagnostic(`compute units: deposit ${used[0]}, withdraw ${used[1]}`);
});

test("refuses thieves", async () => {
  worked(await deposit(1_000n));
  assert.deepEqual(await withdraw(1n, signs(thief)), { code: NOT_OWNER });
  assert.deepEqual(await withdraw(1n, plain(owner)), { code: NOT_SIGNED });
  assert.deepEqual(await withdraw(1_001n), { code: TOO_MUCH });
  assert.deepEqual(await withdraw(2n ** 64n - 1n), { code: TOO_MUCH });
  assert.equal(typeof (await withdraw(1n, signs(owner), thief)), "object", "an account that isn't a vault");
  assert.equal(typeof (await open(thief)), "object", "opened twice");
  assert.equal(held(), rent + 1_000n);
  worked(await withdraw(1_000n));
});

test("200 random calls never lose a lamport", async () => {
  let balance = 0n;
  for (let i = 0; i < 200; i++) {
    const amount = BigInt(Math.floor(Math.random() * 1_000_000));
    const [putsIn, steals] = [Math.random() < 0.5, Math.random() < 0.3];
    const result = putsIn ? await deposit(amount, steals ? thief : owner) : await withdraw(amount, signs(steals ? thief : owner));
    if (putsIn) balance += amount;
    else if (!steals && amount <= balance) balance -= amount;
    else assert.equal(typeof result, "object", "this had to be refused");
    assert.equal(held(), rent + balance);
  }
});
