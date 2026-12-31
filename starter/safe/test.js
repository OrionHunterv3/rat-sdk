// Runs the built safe in LiteSVM, a Solana runtime on your own machine.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  AccountRole, appendTransactionMessageInstruction, createTransactionMessage, generateKeyPairSigner, lamports, pipe,
  setTransactionMessageFeePayerSigner, signTransactionMessageWithSigners,
} from "@solana/kit";
import { FailedTransactionMetadata, LiteSVM } from "litesvm";

const SYSTEM = { address: "11111111111111111111111111111111", role: AccountRole.READONLY };
const [TOO_MUCH, NOT_OWNER, OVER_LIMIT, NEEDS_TWO, STILL_SHUT, NOT_HEIR, STILL_HERE] = [10, 11, 20, 21, 22, 23, 24];
const OPENS = 2_000_000_000n, DAY = 86_400n, MOST = 1_000n, QUIET = 30n * DAY;

const svm = new LiteSVM();
const [program, payer, a, b, c, heir, thief, to] = await Promise.all(Array.from({ length: 8 }, () => generateKeyPairSigner()));
svm.addProgramFromFile(program.address, "target/deploy/my_program.so");
for (const who of [payer, a, b, c, heir, thief, to]) svm.airdrop(who.address, lamports(10_000_000_000n));

const signs = (who) => ({ address: who.address, role: AccountRole.WRITABLE_SIGNER, signer: who });
const plain = (who) => ({ address: who.address, role: AccountRole.WRITABLE });

/** Calls the program. Returns "ok", or the error code. 0 can be an error: Solana uses it for "already in use". */
async function call(tag, accounts, ...numbers) {
  const data = new Uint8Array(1 + 8 * numbers.length);
  data[0] = tag;
  numbers.forEach((n, i) => new DataView(data.buffer).setBigUint64(1 + 8 * i, n, true));
  svm.expireBlockhash();
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(payer, m),
    (m) => svm.setTransactionMessageLifetimeUsingLatestBlockhash(m),
    (m) => appendTransactionMessageInstruction({ programAddress: program.address, accounts, data }, m),
  );
  const result = svm.sendTransaction(await signTransactionMessageWithSigners(message));
  return result instanceof FailedTransactionMetadata ? result.err().err().code : "ok";
}
function setTime(time) {
  const clock = svm.getClock();
  clock.unixTimestamp = time;
  svm.setClock(clock);
}
// What `open` gets, after the first three accounts.
const EXTRA = [
  //{ friends
  plain(b), plain(c),
  //}
  //{ heir
  plain(heir),
  //}
];
const NUMBERS = [
  //{ lock
  OPENS,
  //}
  //{ limit
  MOST,
  //}
  //{ heir
  QUIET,
  //}
];
//{ !friends
const SIGNERS = [signs(a)];
//}
//{ friends
const SIGNERS = [signs(a), signs(b), plain(c)];
//}

/** A new safe with 10,000 lamports in it. */
async function newSafe() {
  const safe = await generateKeyPairSigner();
  setTime(OPENS - DAY);
  const open = (who) => call(0, [signs(who), signs(safe), SYSTEM, ...EXTRA], ...NUMBERS);
  assert.equal(await open(a), "ok");
  assert.equal(await call(1, [signs(a), plain(safe), SYSTEM], 10_000n), "ok");
  const start = svm.getBalance(safe.address);
  return {
    left: () => 10_000n - (start - svm.getBalance(safe.address)),
    take: (amount, who = SIGNERS) => call(2, [...who, plain(safe), plain(to)], amount),
    //{ heir
    inherit: (who = signs(heir)) => call(3, [who, plain(safe)]),
    //}
    open: () => open(thief),
  };
}

test("takes out what's there, and no more", async () => {
  const { take, left } = await newSafe();
  setTime(OPENS);
  assert.equal(await take(400n), "ok");
  assert.equal(left(), 9_600n);
  //{ !limit
  assert.equal(await take(9_601n), TOO_MUCH);
  assert.equal(await take(9_600n), "ok");
  assert.equal(left(), 0n);
  //}
});

//{ !friends
test("only the owner", async () => {
  const { take, left } = await newSafe();
  setTime(OPENS);
  assert.equal(await take(1n, [signs(thief)]), NOT_OWNER);
  assert.equal(await take(1n, [plain(a)]), NOT_OWNER);
  assert.equal(left(), 10_000n);
});

//}
//{ lock
test("lock: nothing leaves before it opens", async () => {
  const { take, left } = await newSafe();
  setTime(OPENS - 1n);
  assert.equal(await take(1n), STILL_SHUT);
  setTime(OPENS);
  assert.equal(await take(1n), "ok");
  assert.equal(left(), 9_999n);
});

//}
//{ friends
test("friends: any two of the three, and never one", async () => {
  const { take, left } = await newSafe();
  setTime(OPENS);
  assert.equal(await take(1n, [signs(a), signs(b), plain(c)]), "ok");
  assert.equal(await take(1n, [signs(a), plain(b), signs(c)]), "ok");
  assert.equal(await take(1n, [plain(a), signs(b), signs(c)]), "ok");
  assert.equal(await take(1n, [signs(a), plain(b), plain(c)]), NEEDS_TWO);
  assert.equal(await take(1n, [signs(a), signs(thief), plain(c)]), NEEDS_TWO, "a stranger doesn't count");
  assert.equal(await take(1n, [signs(b), signs(a), plain(c)]), NEEDS_TWO, "each has their own place");
  assert.equal(left(), 9_997n);
});

//}
//{ limit
test("limit: only so much in a day", async () => {
  const { take, left } = await newSafe();
  setTime(OPENS);
  assert.equal(await take(MOST + 1n), OVER_LIMIT);
  assert.equal(await take(600n), "ok");
  assert.equal(await take(401n), OVER_LIMIT);
  assert.equal(await take(400n), "ok");
  setTime(OPENS + DAY - 1n);
  assert.equal(await take(1n), OVER_LIMIT);
  setTime(OPENS + DAY);
  assert.equal(await take(MOST), "ok");
  assert.equal(await take(1n), OVER_LIMIT, "the new day has a limit too");
  assert.equal(left(), 8_000n);
});

//}
//{ heir
test("heir: only the heir, and only after a long silence", async () => {
  const { take, inherit, left } = await newSafe();
  setTime(OPENS);
  assert.equal(await take(100n), "ok");
  setTime(OPENS + QUIET - 1n);
  assert.equal(await inherit(), STILL_HERE);
  setTime(OPENS + QUIET);
  assert.equal(await inherit(signs(thief)), NOT_HEIR);
  assert.equal(await inherit(plain(heir)), NOT_HEIR);
  assert.equal(await inherit(), "ok");
  assert.equal(left(), 0n);
  assert.equal(await take(1n), TOO_MUCH, "it's empty");
});

//}
test("nobody can set a safe up again", async () => {
  const { open } = await newSafe();
  assert.equal(await open(), 0, "already in use");
});
