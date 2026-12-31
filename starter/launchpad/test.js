// Trades on the launchpad in LiteSVM, a Solana runtime on your own machine.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  AccountRole, address, appendTransactionMessageInstructions, createTransactionMessage, generateKeyPairSigner, getAddressDecoder, getAddressEncoder,
  getProgramDerivedAddress, lamports, pipe, setTransactionMessageFeePayerSigner, signTransactionMessageWithSigners,
} from "@solana/kit";
import { FailedTransactionMetadata, LiteSVM } from "litesvm";

const SYSTEM = "11111111111111111111111111111111";
const svm = new LiteSVM();
const program = (await generateKeyPairSigner()).address;
svm.addProgramFromFile(program, "target/deploy/my_program.so");

const bytes = (where) => new Uint8Array(getAddressEncoder().encode(where));
const text = (raw) => getAddressDecoder().decode(raw);
const number = (value, size) => Array.from({ length: size }, (_, i) => Number((BigInt(value) >> BigInt(8 * i)) & 255n));
const own = async (...seeds) => (await getProgramDerivedAddress({ programAddress: program, seeds }))[0];
const signs = (who) => ({ address: who.address, role: AccountRole.WRITABLE_SIGNER, signer: who });
const plain = (where) => ({ address: where.address ?? where, role: AccountRole.WRITABLE });
const reads = (where) => ({ address: where, role: AccountRole.READONLY });
const payer = await person();

async function person(sol = 1_000n) {
  const who = await generateKeyPairSigner();
  svm.airdrop(who.address, lamports(sol * 1_000_000_000n));
  return who;
}
/** Sends instructions. Returns the compute units they used, or the error code as `{ code }`. `payer` pays the fee, so that balances stay easy to check. */
async function send(...instructions) {
  svm.expireBlockhash();
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(payer, m),
    (m) => svm.setTransactionMessageLifetimeUsingLatestBlockhash(m),
    (m) => appendTransactionMessageInstructions(instructions, m),
  );
  const result = svm.sendTransaction(await signTransactionMessageWithSigners(message));
  if (!(result instanceof FailedTransactionMetadata)) return Number(result.computeUnitsConsumed());
  const error = result.err();
  return { code: typeof error.err === "function" ? error.err().code : undefined };
}
const call = (tag, accounts, data = []) => ({ programAddress: program, accounts, data: Uint8Array.from([tag, ...data]) });
const worked = (used) => assert.equal(typeof used, "number", JSON.stringify(used));
const failed = (result) => assert.equal(typeof result, "object", `it worked, with ${result} compute units`);
const balance = (where) => svm.getBalance(where.address ?? where) ?? 0n;
let seed = 5;
const random = (n) => { seed = Math.imul(seed ^ (seed >>> 15), 2246822519) + 0x9e37 >>> 0; return Math.floor(seed / 2 ** 32 * n); };

const TOKEN = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", ASSOCIATED = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL";
const [NOT_SIGNED, NOT_MAKER, WRONG_ACCOUNT, BAD_NUMBER, TOO_MUCH, BAD_PRICE, BAD_NAME] = [10, 11, 12, 13, 14, 15, 16];
const START_SOL = 30_000_000n, START_TOKENS = 1_073_000_000_000_000n, END = 279_900_000_000_000n, POOL = 206_900_000_000_000n, LEAST = 141_000_000_000_000n, SUPPLY = 10n ** 15n, MAX = 2n ** 64n - 1n;

const wallet = async (who, mint) => (await getProgramDerivedAddress({ programAddress: ASSOCIATED, seeds: [bytes(who.address), bytes(TOKEN), bytes(mint)] }))[0];
const words = (name, size) => [...new TextEncoder().encode(name), ...new Array(size)].slice(0, size).map((c) => c ?? 0);
async function places(maker, id = 0) {
  const mint = await own("mint", bytes(maker.address), Uint8Array.from(number(id, 4)));
  return { maker, id, mint, coin: await own("coin", bytes(mint)), vault: await own("vault", bytes(mint)) };
}
const make = (c, name = "Big Cheese", ticker = "BRIE") => send({ programAddress: "ComputeBudget111111111111111111111111111111", data: Uint8Array.from([2, ...number(400_000, 4)]) }, call(0, [signs(c.maker), plain(c.mint), plain(c.coin), plain(c.vault), reads(TOKEN), reads(SYSTEM)], [...number(c.id, 4), ...words(name, 24), ...words(ticker, 8)]));
async function join(who, mint) {
  const to = await wallet(who, mint);
  worked(await send({ programAddress: ASSOCIATED, accounts: [signs(who), plain(to), reads(who.address), reads(mint), reads(SYSTEM), reads(TOKEN)], data: Uint8Array.of(1) }));
  return to;
}
const buy = async (c, who, amount, most = MAX, to) => send(call(1, [signs(who), plain(c.coin), plain(c.vault), plain(to ?? await wallet(who, c.mint)), reads(TOKEN), reads(SYSTEM)], [...number(amount, 8), ...number(most, 8)]));
const sell = async (c, who, amount, least = 0n, from) => send(call(2, [signs(who), plain(c.coin), plain(c.vault), plain(from ?? await wallet(who, c.mint)), reads(TOKEN)], [...number(amount, 8), ...number(least, 8)]));
const take = (c, who = c.maker) => send(call(3, [signs(who), plain(c.coin)]));
const held = (where) => { const d = svm.getAccount(where).data; return new DataView(d.buffer, d.byteOffset).getBigUint64(64, true); };
function read(c) {
  const d = svm.getAccount(c.coin).data, v = new DataView(d.buffer, d.byteOffset, d.length), u64 = (at) => v.getBigUint64(at, true), name = (from, to) => new TextDecoder().decode(d.slice(from, to)).replace(/\0+$/, "");
  assert.equal(d.length, 327);
  return { maker: text(d.slice(1, 33)), mint: text(d.slice(33, 65)), vault: text(d.slice(65, 97)), pool: d[98] === 1, name: name(99, 123), ticker: name(123, 131), sol: u64(139), tokens: u64(147), fees: u64(155), trades: v.getUint32(163, true), prices: Array.from({ length: 40 }, (_, i) => v.getUint32(167 + 4 * i, true)) };
}
/** The SOL that has to be in the coin's account, besides its rent. */
const owed = (s) => s.sol - (s.pool ? 0n : START_SOL) + s.fees;
const percent = (n) => (n + 99n) / 100n;
/** What a trade costs or pays, and its fee, worked out with big numbers. */
const cost = (s, amount) => { const n = (amount * s.sol) / (s.tokens - amount) + 1n; return [n, percent(n)]; };
const pays = (s, amount) => { const n = (amount * s.sol) / (s.tokens + amount); return [n, percent(n)]; };
async function coin() {
  const c = await places(await person());
  worked(await make(c));
  return { ...c, rent: balance(c.coin) };
}

test("makes a coin, buys it and sells it", async (t) => {
  const c = await places(await person()), made = await make(c), ann = await person();
  worked(made);
  let s = read(c);
  assert.deepEqual([s.maker, s.mint, s.vault, s.name, s.ticker, s.pool, s.sol, s.tokens], [c.maker.address, c.mint, c.vault, "Big Cheese", "BRIE", false, START_SOL, START_TOKENS]);
  assert.equal(held(c.vault), SUPPLY);
  const mint = svm.getAccount(c.mint).data;
  assert.deepEqual([mint[0], mint[46]], [0, 0], "nobody can mint more, or freeze it");
  const rent = balance(c.coin), to = await join(ann, c.mint), amount = 10n ** 13n, [price, fee] = cost(s, amount), before = balance(ann);
  assert.deepEqual(await buy(c, ann, amount, price + fee - 1n), { code: BAD_PRICE });
  const used = [await buy(c, ann, amount, price + fee)];
  assert.equal(before - balance(ann), price + fee);
  assert.equal(held(to), amount);
  s = read(c);
  assert.equal(balance(c.coin), rent + owed(s));
  const [back, less] = pays(s, amount);
  assert.deepEqual(await sell(c, ann, amount, back - less + 1n), { code: BAD_PRICE });
  used.push(await sell(c, ann, amount, back - less));
  used.forEach(worked);
  assert.ok(balance(ann) < before, "nobody gets rich from going in and out");
  assert.equal(balance(c.coin), rent + owed(read(c)));
  const [had, fees] = [balance(c.maker), read(c).fees];
  assert.equal(fees, fee + less);
  assert.deepEqual(await take(c, ann), { code: NOT_MAKER });
  worked(await take(c));
  assert.equal(balance(c.maker), had + fees);
  worked(await take(c));
  assert.equal(balance(c.maker), had + fees, "once");
  t.diagnostic(`compute units: make ${made}, buy ${used[0]}, sell ${used[1]}`);
});

test("sells out, and becomes a pool at the same price that can pay everyone", async () => {
  const c = await coin(), [ann, bob] = [await person(), await person()], to = await join(ann, c.mint);
  await join(bob, c.mint);
  assert.deepEqual(await buy(c, ann, START_TOKENS - END + 1n), { code: TOO_MUCH });
  worked(await buy(c, ann, START_TOKENS - END));
  const s = read(c), last = s.prices[1];
  assert.deepEqual([s.pool, s.tokens], [true, POOL]);
  assert.equal(held(c.vault), POOL);
  assert.equal(balance(c.coin), c.rent + owed(s));
  const now = Number((s.sol * SUPPLY) / s.tokens);
  assert.ok(Math.abs(now / last - 1) < 0.002, `the price went from ${last} to ${now}`);
  assert.deepEqual(await buy(c, bob, POOL - LEAST + 1n), { code: TOO_MUCH });
  worked(await buy(c, bob, POOL - LEAST));
  worked(await sell(c, bob, POOL - LEAST));
  worked(await sell(c, ann, held(to)));
  const end = read(c);
  assert.equal(end.tokens, SUPPLY);
  assert.ok(end.sol > 0n);
  assert.equal(balance(c.coin), c.rent + owed(end));
});

test("3,000 random trades match the math, and the coin always has its SOL", async (t) => {
  const c = await coin(), people = await Promise.all([1, 2, 3, 4].map(() => person())), bags = [];
  for (const who of people) bags.push(await join(who, c.mint));
  let [pools, refused, most] = [0, 0, 0];
  for (let i = 0; i < 3_000; i++) {
    const n = random(4), s = read(c), has = held(bags[n]), buys = random(100) < (i < 1_500 ? 62 : 45), end = s.pool ? LEAST : END;
    const some = BigInt(Math.floor(10 ** (random(1_500) / 100))) + BigInt(random(3)), amount = random(40) ? some : buys ? s.tokens - end : has, before = balance(people[n]);
    const used = buys ? await buy(c, people[n], amount) : await sell(c, people[n], amount), now = read(c);
    const possible = amount > 0n && (buys ? amount <= s.tokens - end : amount <= has), [moved, fee] = !possible ? [0n, 0n] : buys ? cost(s, amount) : pays(s, amount);
    if (!possible || (!buys && fee > moved)) {
      failed(used);
      refused++;
      assert.equal(balance(people[n]), before);
      assert.deepEqual(now, s);
    } else {
      worked(used);
      most = Math.max(most, used);
      assert.equal(balance(people[n]) - before, buys ? -moved - fee : moved - fee);
      assert.equal(held(bags[n]), buys ? has + amount : has - amount);
      assert.equal(now.fees, s.fees + fee);
      assert.equal(now.trades, s.trades + 1);
      if (now.pool === s.pool) assert.ok(now.sol * now.tokens >= s.sol * s.tokens);
    }
    assert.equal(balance(c.coin), c.rent + owed(now));
    assert.equal(bags.reduce((sum, bag) => sum + held(bag), held(c.vault)), SUPPLY);
    pools += now.pool;
  }
  assert.ok(pools > 100 && refused > 20, `${pools} trades in the pool, ${refused} refused`);
  t.diagnostic(`a trade takes at most ${most} compute units; ${refused} were refused, and ${pools} were in the pool`);
});

test("refuses cheats", async () => {
  const c = await coin(), other = await coin(), [ann, thief] = [await person(), await person()], to = await join(ann, c.mint), bag = await join(thief, c.mint);
  await join(thief, other.mint);
  const e6 = 10n ** 12n;
  worked(await buy(c, ann, e6));
  worked(await buy(other, thief, e6));
  assert.deepEqual(await buy(c, ann, 0n), { code: BAD_NUMBER });
  assert.deepEqual(await sell(c, ann, 0n), { code: BAD_NUMBER });
  assert.deepEqual(await buy(c, ann, MAX), { code: TOO_MUCH });
  assert.deepEqual(await sell(c, ann, MAX), { code: TOO_MUCH });
  failed(await sell(c, thief, e6, 0n, to));
  failed(await sell(c, thief, 1n, 0n, bag));
  failed(await sell(c, thief, e6, 0n, await wallet(thief, other.mint)));
  assert.deepEqual(await sell({ ...c, vault: other.vault }, thief, e6, 0n, await wallet(thief, other.mint)), { code: WRONG_ACCOUNT });
  assert.deepEqual(await buy({ ...c, vault: other.vault }, thief, e6), { code: WRONG_ACCOUNT });
  assert.deepEqual(await sell({ ...c, vault: bag }, ann, e6), { code: WRONG_ACCOUNT });
  failed(await buy(c, ann, e6, MAX, c.vault));
  failed(await buy({ ...c, coin: c.vault }, ann, e6));
  const accounts = [plain(ann), plain(c.coin), plain(c.vault), plain(to), reads(TOKEN)];
  assert.deepEqual(await send(call(2, accounts, [...number(e6, 8), ...number(0, 8)])), { code: NOT_SIGNED });
  assert.deepEqual(await send(call(1, [...accounts, reads(SYSTEM)], [...number(e6, 8), ...number(MAX, 8)])), { code: NOT_SIGNED });
  assert.deepEqual(await send(call(3, [plain(c.maker), plain(c.coin)])), { code: NOT_SIGNED });
  failed(await make(c));
  const next = await places(c.maker, 1);
  for (const [name, ticker] of [["", "A"], ["A", ""], [" A", "A"], ["A  B", "A"], ["A\nB", "A"], ["Ann\u0430", "A"], ["<b>", "A"], ["A", "a"], ["A", "A B"], ["A\0B", "A"]]) assert.deepEqual(await make(next, name, ticker), { code: BAD_NAME }, `${name}, ${ticker}`);
  assert.deepEqual(await make({ ...next, vault: c.vault }), { code: WRONG_ACCOUNT });
  svm.airdrop(next.mint, lamports(1n));
  svm.airdrop(next.coin, lamports(5_000_000n));
  worked(await make(next, "Twenty four letters long", "ABCDEFGH"));
  assert.equal(read(next).name, "Twenty four letters long");
});
