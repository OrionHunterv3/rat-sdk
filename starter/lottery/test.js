// Plays the lottery in LiteSVM, a Solana runtime on your own machine.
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

const [NOT_SIGNED, NOT_MAKER, BAD_NUMBER, SALES_OVER, STILL_OPEN, FULL, TOO_SOON, TOO_LATE, NOT_WINNER] = [10, 11, 13, 14, 15, 16, 17, 18, 19];
const PRICE = 1_000_000n, SEATS = 24;
let slot = 1_000n, time = 1_800_000_000n, blocks = [];
/** Time goes on by some slots, each with a block unless `skip` says no. */
function pass(slots = 2, seconds = slots, skip = () => false) {
  for (let i = 0; i < slots; i++) {
    slot++;
    if (!skip(i)) blocks.unshift({ slot, hash: text(Uint8Array.from({ length: 32 }, () => random(256))) });
  }
  blocks = blocks.slice(0, 512);
  time += BigInt(seconds);
  const clock = svm.getClock();
  clock.slot = slot + 1n;
  clock.unixTimestamp = time;
  svm.setClock(clock);
  svm.setSlotHashes(blocks);
}
pass(20);

function read(where) {
  const d = svm.getAccount(where).data, v = new DataView(d.buffer, d.byteOffset, d.length);
  let at = 1;
  const u32 = () => v.getUint32((at += 4) - 4, true), u64 = () => v.getBigUint64((at += 8) - 8, true), who = () => text(d.slice(at, at += 32));
  const l = { maker: who(), id: u32(), price: u64(), minutes: u32(), cut: u32(), kept: u64(), round: u32(), ends: u64(), closed: u64(), tickets: u32(), players: u32() };
  l.who = Array.from({ length: SEATS }, who);
  l.count = Array.from({ length: SEATS }, u32);
  Object.assign(l, { lastWinner: who(), lastPrize: u64(), lastTickets: u32(), lastSlot: u64(), lastLuck: u64() });
  assert.equal(at, d.length);
  return l;
}
/** Who has to win, worked out here from the same blocks. */
function winner(l) {
  const luck = new DataView(bytes(blocks.filter((b) => b.slot > l.closed).at(-1).hash).buffer).getBigUint64(0, true);
  let ticket = Number(luck % BigInt(l.tickets));
  const seat = l.count.findIndex((n) => (ticket -= n) < 0);
  return l.who[seat];
}
const at = (maker, id = 0) => own("lottery", bytes(maker.address), Uint8Array.from(number(id, 4)));
const open = async (maker, { id = 0, price = PRICE, minutes = 5, cut = 0, where } = {}) => send(call(0, [signs(maker), plain(where ?? await at(maker, id)), reads(SYSTEM)], [...number(id, 4), ...number(price, 8), ...number(minutes, 4), ...number(cut, 4)]));
const buy = (who, where, tickets = 1, round = read(where).round) => send(call(1, [signs(who), plain(where), reads(SYSTEM)], [...number(round, 4), ...number(tickets, 8)]));
const close = (where) => send(call(2, [plain(where)]));
const draw = (where, who) => send(call(3, [plain(where), plain(who)]));
const take = (who, where) => send(call(4, [signs(who), plain(where)]));
const shut = (who, where) => send(call(5, [signs(who), plain(where)]));
async function lottery(options) {
  const maker = await person(), where = await at(maker, options?.id);
  worked(await open(maker, options));
  return { maker, where };
}

test("a round, from the first ticket to the prize", async (t) => {
  const { where } = await lottery(), [ann, bob] = [await person(), await person()], rent = balance(where);
  const used = [await buy(ann, where, 3), await buy(bob, where, 2), await buy(ann, where, 1)];
  used.forEach(worked);
  let l = read(where);
  assert.deepEqual([l.tickets, l.players, l.count[0], l.count[1]], [6, 2, 4, 2]);
  assert.equal(l.ends, time + 300n, "the first ticket starts the clock");
  assert.equal(balance(where), rent + 6n * PRICE);
  assert.deepEqual(await close(where), { code: STILL_OPEN });
  assert.deepEqual(await draw(where, ann), { code: STILL_OPEN });
  pass(400, 300);
  assert.deepEqual(await buy(bob, where, 100), { code: SALES_OVER });
  worked(await close(where));
  l = read(where);
  assert.deepEqual(await draw(where, ann), { code: TOO_SOON }, "nobody knows the luck yet");
  assert.deepEqual(await buy(bob, where, 100), { code: SALES_OVER });
  pass();
  const won = winner(l), lost = won === ann.address ? bob : ann, before = balance(won);
  assert.deepEqual(await draw(where, lost), { code: NOT_WINNER });
  used.push(await draw(where, won));
  worked(used.at(-1));
  assert.equal(balance(won), before + 6n * PRICE);
  assert.equal(balance(where), rent);
  assert.deepEqual(await draw(where, won), { code: STILL_OPEN }, "paid twice");
  l = read(where);
  assert.deepEqual([l.round, l.tickets, l.players, l.ends, l.closed, l.lastWinner, l.lastPrize, l.lastTickets], [2, 0, 0, 0n, 0n, won, 6n * PRICE, 6]);
  assert.deepEqual(await buy(ann, where, 1, 1), { code: SALES_OVER }, "a ticket for the round before");
  t.diagnostic(`compute units: first ticket ${used[0]}, another ${used[2]}, draw ${used[3]}`);
});

test("300 rounds always pay the right one, to the last lamport", async (t) => {
  const { maker, where } = await lottery({ cut: 7 }), rent = balance(where), people = await Promise.all(Array.from({ length: SEATS }, () => person())), wins = [0, 0];
  let kept = 0n, most = 0;
  for (let i = 0; i < 300; i++) {
    for (let n = 1 + random(5); n; n--) worked(await buy(people[random(SEATS)], where, 1 + random(9)));
    pass(2, 300);
    worked(await close(where));
    const quiet = random(5);
    pass(quiet + 2 + random(200), 5, (j) => j < quiet || (j > quiet && random(6) === 0));
    const l = read(where), won = winner(l), pot = BigInt(l.tickets) * PRICE, before = balance(won), mine = (pot / 100n) * 7n;
    const used = await draw(where, won);
    worked(used);
    most = Math.max(most, used);
    assert.equal(balance(won) - before, pot - mine);
    kept += mine;
    assert.equal(balance(where), rent + kept);
    wins[0] += l.count[0];
    wins[1] += l.tickets;
  }
  const before = balance(maker);
  assert.deepEqual(await take(people[0], where), { code: NOT_MAKER });
  worked(await take(maker, where));
  worked(await take(maker, where));
  assert.equal(balance(maker) - before, kept, "once");
  t.diagnostic(`a draw takes at most ${most} compute units`);
});

test("every ticket has the same chance", async () => {
  const { where } = await lottery(), [ann, bob] = [await person(), await person()];
  let wins = 0;
  for (let i = 0; i < 1_000; i++) {
    worked(await buy(ann, where, 1));
    worked(await buy(bob, where, 3));
    pass(1, 300);
    worked(await close(where));
    pass();
    const won = winner(read(where));
    worked(await draw(where, won));
    wins += won === ann.address;
  }
  assert.ok(wins > 200 && wins < 300, `one ticket of four won ${wins} of 1,000 rounds`);
});

test("a round that nobody drew can be closed again, and not before", async () => {
  const { where } = await lottery(), ann = await person();
  worked(await buy(ann, where));
  pass(2, 300);
  worked(await close(where));
  pass(500, 200);
  assert.deepEqual(await close(where), { code: SALES_OVER }, "no second luck while the first is known");
  pass(20, 10);
  assert.deepEqual(await draw(where, ann), { code: TOO_LATE });
  assert.deepEqual(await close(where), { code: SALES_OVER });
  pass(100, 40);
  worked(await close(where));
  pass();
  worked(await draw(where, ann));
});

test("a full round still takes tickets from those in it", async () => {
  const { where } = await lottery(), people = await Promise.all(Array.from({ length: SEATS + 1 }, () => person()));
  for (const who of people.slice(0, SEATS)) worked(await buy(who, where));
  assert.deepEqual(await buy(people[SEATS], where), { code: FULL });
  worked(await buy(people[SEATS - 1], where, 999));
  assert.deepEqual(await buy(people[SEATS - 1], where, 1), { code: BAD_NUMBER });
});

test("refuses cheats", async () => {
  const { maker, where } = await lottery(), [ann, thief] = [await person(), await person()], other = await lottery();
  for (const wrong of [{ price: 999_999n }, { price: 10n ** 13n }, { minutes: 0 }, { minutes: 43_201 }, { cut: 11 }, { where: await at(thief) }]) failed(await open(maker, { id: 1, ...wrong }));
  failed(await open(maker));
  assert.deepEqual(await buy(ann, where, 0), { code: BAD_NUMBER });
  assert.deepEqual(await buy(ann, where, 1_001), { code: BAD_NUMBER });
  assert.deepEqual(await buy(ann, where, 2n ** 64n - 1n), { code: BAD_NUMBER });
  assert.deepEqual(await send(call(1, [plain(ann), plain(where), reads(SYSTEM)], [...number(1, 4), ...number(1, 8)])), { code: NOT_SIGNED });
  worked(await buy(ann, where, 5));
  assert.deepEqual(await shut(maker, where), { code: STILL_OPEN }, "its maker can't run away with the pot");
  assert.deepEqual(await shut(thief, where), { code: NOT_MAKER });
  assert.deepEqual(await send(call(5, [plain(maker), plain(where)])), { code: NOT_SIGNED });
  assert.deepEqual(await send(call(4, [plain(maker), plain(where)])), { code: NOT_SIGNED });
  pass(2, 300);
  worked(await close(where));
  pass();
  failed(await draw(where, thief));
  failed(await draw(where, where));
  failed(await draw(thief.address, ann));
  failed(await send(call(3, [plain(where), plain(ann), plain(thief)])));
  failed(await send(call(9, [plain(where)])));
  worked(await draw(where, ann));
  const [before, inside] = [balance(maker), balance(where)];
  worked(await shut(maker, where));
  assert.equal(balance(maker), before + inside);
  assert.equal(balance(where), 0n);
  worked(await open(maker));
  assert.ok(balance(other.where) > 0n);
});
