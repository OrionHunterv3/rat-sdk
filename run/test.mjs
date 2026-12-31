// Plays games in LiteSVM, and checks every answer against model.mjs.
import assert from "node:assert/strict";
import { test } from "node:test";
import { AccountRole, appendTransactionMessageInstructions, createTransactionMessage, generateKeyPairSigner, getAddressEncoder, getProgramDerivedAddress, getTransactionEncoder, lamports, pipe, setTransactionMessageFeePayerSigner, signTransactionMessageWithSigners } from "@solana/kit";
import { FailedTransactionMetadata, LiteSVM } from "litesvm";
import { games, from58, only } from "../site/run/chain.js";
import { readFileSync } from "node:fs";
import { Run, replay, robot, seedOf, tapeOf } from "./model.mjs";

const svm = new LiteSVM(), DAY = 20_818;
const [program, ann, bob] = await Promise.all([1, 2, 3].map(() => generateKeyPairSigner()));
svm.addProgramFromFile(program.address, process.env.SO || "target/deploy/ratrun.so");
for (const who of [ann, bob]) svm.airdrop(who.address, lamports(10_000_000_000n));
const clock = (day, second = 0) => { const c = svm.getClock(); c.unixTimestamp = BigInt(day) * 86_400n + BigInt(second); svm.setClock(c); };
clock(DAY, 500);
const bytes = (a) => new Uint8Array(getAddressEncoder().encode(a));
const recordOf = async (who) => (await getProgramDerivedAddress({ programAddress: program.address, seeds: ["run", getAddressEncoder().encode(who.address)] }))[0];
const boardAt = (await getProgramDerivedAddress({ programAddress: program.address, seeds: ["board"] }))[0];
const SYSTEM = "11111111111111111111111111111111", BUDGET = "ComputeBudget111111111111111111111111111111";
const random = ((x) => () => (x = Math.imul(x ^ x >>> 15, 2246822519) + 1 >>> 0, x / 2 ** 32))(12345);
const seed = (who, day = DAY) => seedOf(bytes(who.address), day);

async function send(who, tape, { day = DAY, record, data, accounts, payer = who } = {}) {
  svm.expireBlockhash();
  record ??= await recordOf(who);
  data ??= Uint8Array.from([0, day & 255, day >> 8, ...tape]);
  accounts ??= [{ address: who.address, role: AccountRole.WRITABLE_SIGNER, signer: who }, { address: record, role: AccountRole.WRITABLE }, { address: boardAt, role: AccountRole.WRITABLE }, { address: SYSTEM, role: AccountRole.READONLY }];
  const limit = Uint8Array.from([2, 0x40, 0x77, 0x1b, 0]);   // 1,800,000 is capped at 1,400,000
  const tx = await signTransactionMessageWithSigners(pipe(createTransactionMessage({ version: "legacy" }), (m) => setTransactionMessageFeePayerSigner(payer, m), (m) => svm.setTransactionMessageLifetimeUsingLatestBlockhash(m), (m) => appendTransactionMessageInstructions([{ programAddress: BUDGET, data: limit }, { programAddress: program.address, accounts, data }], m)));
  const r = svm.sendTransaction(tx), wire = new Uint8Array(getTransactionEncoder().encode(tx)), size = wire.length;
  if (r instanceof FailedTransactionMetadata) { const e = r.err(); let code; try { code = e.err().code; } catch {} return { code: code ?? String(e) }; }
  counted(who, day, replay(seed(who, day), tape));
  return { used: Number(r.computeUnitsConsumed()), size, wire };
}
async function read(who) {
  const a = svm.getAccount(await recordOf(who));
  if (!a?.exists) return null;
  const v = new DataView(a.data.buffer, a.data.byteOffset), u = (i) => Number(v.getBigUint64(33 + i * 8, true));
  return { best: u(0), bestDay: u(1), day: u(2), today: u(3), games: u(4) };
}
const hex = (b) => Buffer.from(b).toString("hex");
function board() {
  const d = Buffer.from(svm.getAccount(boardAt).data), list = (at) => Array.from({ length: 10 }, (_, i) => [hex(d.subarray(at + i * 32, at + i * 32 + 32)), Number(d.readBigUInt64LE(at + 320 + i * 8))]).filter(([, s]) => s);
  assert.equal(d.length, 809); assert.equal(d[0], 2);
  return { day: Number(d.readBigUInt64LE(1)), today: list(9), ever: list(409) };
}
// The board once more, from every game that counted
let lists = { day: 0, today: [], ever: [] };
const climb = (list, who, score) => {
  const old = list.find(([w]) => w === who);
  if (old && old[1] >= score) return list;
  const rest = list.filter((x) => x !== old), i = rest.findIndex(([, s]) => s < score);
  rest.splice(i < 0 ? rest.length : i, 0, [who, score]); return rest.slice(0, 10);
};
function counted(who, day, score) {
  const w = hex(bytes(who.address));
  const now = Number(svm.getClock().unixTimestamp / 86_400n);
  if (day === now && day > lists.day) Object.assign(lists, { day, today: [] });
  if (day === now && day === lists.day) lists.today = climb(lists.today, w, score);
  lists.ever = climb(lists.ever, w, score); assert.deepEqual(board(), lists);
}
const WHY = { crate: 21, trap: 22, tape: 20 };

test("a game counts, and only the best one stays", async () => {
  const good = robot(seed(ann), 1200, .004, random), r = await send(ann, good.tape);
  assert.ok(r.used, JSON.stringify(r));
  assert.deepEqual(await read(ann), { best: good.score, bestDay: DAY, day: DAY, today: good.score, games: 1 });
  const short = Uint8Array.from([0, ...good.tape.slice(1, -8)]);
  assert.ok((await send(ann, short)).used);
  assert.deepEqual(await read(ann), { best: good.score, bestDay: DAY, day: DAY, today: good.score, games: 2 });
  console.log(`# ${good.score} points in ${good.steps} rows: ${r.used} CU, ${r.size} bytes`);
});
test("days", async () => {
  clock(DAY + 1, 5);
  const late = robot(seed(ann), 1200, .004, random), before = await read(ann);
  assert.ok((await send(ann, late.tape)).used, "yesterday's game still counts");
  const next = robot(seed(ann, DAY + 1), 40, 0, random);
  assert.ok((await send(ann, next.tape, { day: DAY + 1 })).used);
  let r = await read(ann);
  assert.equal(r.day, DAY + 1); assert.equal(r.today, next.score); assert.equal(r.best, Math.max(before.best, late.score));
  assert.ok((await send(ann, late.tape)).used);   // late again, after a game of the new day
  r = await read(ann); assert.equal(r.day, DAY + 1); assert.equal(r.today, next.score);
  clock(DAY + 2, 0);
  assert.equal((await send(ann, late.tape)).code, 12);
  assert.equal((await send(ann, robot(seed(ann, DAY + 3), 50, 0, random).tape, { day: DAY + 3 })).code, 12);
  clock(DAY, 500);
});
test("nobody can take someone else's game or record", async () => {
  const mine = robot(seed(ann), 1200, .004, random).tape;
  const stolen = replay(seed(bob), mine), r = await send(bob, mine);
  if (typeof stolen === "string") assert.equal(r.code, WHY[stolen]); else if (!stolen) assert.equal(r.code, 13); else assert.equal((await read(bob)).best, stolen);
  assert.notEqual(stolen, replay(seed(ann), mine));
  const was = await read(bob), ok = robot(seed(bob), 1200, .004, random).tape, sys = { address: SYSTEM, role: AccountRole.READONLY }, brd = { address: boardAt, role: AccountRole.WRITABLE };
  const me = { address: bob.address, role: AccountRole.WRITABLE_SIGNER, signer: bob }, rec = { address: await recordOf(bob), role: AccountRole.WRITABLE };
  assert.equal((await send(bob, ok, { record: await recordOf(ann) })).code, 11);
  assert.equal((await send(bob, ok, { accounts: [{ address: ann.address, role: AccountRole.WRITABLE }, { address: await recordOf(ann), role: AccountRole.WRITABLE }, brd, sys] })).code, 10);
  for (const [other, code] of [[await recordOf(ann), 14], [ann.address, 14], [await recordOf(bob), 2], [bob.address, 2], [SYSTEM, 2]]) assert.equal((await send(bob, ok, { accounts: [me, rec, { address: other, role: AccountRole.WRITABLE }, sys] })).code, code);
  for (const accounts of [[me, rec], [me, rec, brd], [me, rec, sys], [me, rec, sys, brd], [me, me, brd, sys], [me, brd, rec, sys], [me, rec, brd, sys, { address: ann.address, role: AccountRole.READONLY }], []]) assert.ok("code" in await send(bob, ok, { accounts }));
  assert.deepEqual(await read(bob), was);
});
test("a record that someone sent SOL to first", async () => {
  svm.airdrop(await recordOf(bob), lamports(1_000_000n));
  const eve = await generateKeyPairSigner(); svm.airdrop(eve.address, lamports(1_000_000_000n)); svm.airdrop(await recordOf(eve), lamports(1_000_000n));
  const g = robot(seed(eve), 1200, .004, random);
  assert.ok((await send(eve, g.tape)).used); assert.equal((await read(eve)).best, g.score);
});
test("tapes that aren't runs", async () => {
  let odd = 0;
  for (const tape of [[], [0], [3], [4, 0], [255, 0], [0, 0], [3, 0], [3, 1], [2, 5], [3, 2], [2, 10], [3, 3], [2, 15], [2, 3], [1, 51], [0, 195], [0, 255], [0, 0, 0, 0, 0, 0, 0, 0, 0]]) {
    const say = replay(seed(ann), Uint8Array.from(tape)), r = await send(ann, tape);
    if (typeof say === "string") { assert.equal(r.code, WHY[say], `${tape}: ${say}`); odd++; } else assert.ok(r.used, `${tape} ${JSON.stringify(r)}`);
  }
  assert.ok(odd > 8);
  for (const data of [[], [0], [0, 1], [1, 82, 81, 0], [255]]) assert.ok("code" in await send(ann, [], { data: Uint8Array.from(data) }));
});
test("the board: one place each, the best first, and a new day starts empty", async () => {
  const many = await Promise.all(Array.from({ length: 14 }, () => generateKeyPairSigner()));
  for (const w of many) svm.airdrop(w.address, lamports(1_000_000_000n));
  for (const day of [DAY + 1, DAY + 2]) {
    clock(day, 9);
    for (let i = 0; i < 45; i++) { const w = many[Math.floor(random() * 14)]; assert.ok((await send(w, robot(seed(w, day), 3 + Math.floor(random() * 90), .02, random).tape, { day })).used !== 0); }
    assert.equal(board().day, day); assert.equal(board().today.length, 10);
  }
  const w = many[0], was = board().today; await send(w, robot(seed(w, DAY + 1), 200, 0, random).tape, { day: DAY + 1 });   // yesterday's game leaves today's list alone
  assert.deepEqual(board().today, was);
});
test("at midnight the day's list is final", async () => {
  const [ed, flo] = await Promise.all([1, 2].map(() => generateKeyPairSigner())); for (const w of [ed, flo]) svm.airdrop(w.address, lamports(1_000_000_000n));
  clock(DAY + 5, 86_000); assert.ok((await send(ed, robot(seed(ed, DAY + 5), 60, 0, random).tape, { day: DAY + 5 })).used);
  const last = board().today; assert.equal(last.length, 1);
  clock(DAY + 6, 5);   // nobody has played on the new day yet, and a better game of the old one arrives
  const late = robot(seed(flo, DAY + 5), 900, 0, random); assert.ok((await send(flo, late.tape, { day: DAY + 5 })).used);
  assert.equal(board().day, DAY + 5); assert.deepEqual(board().today, last); assert.equal((await read(flo)).best, late.score); assert.ok(board().ever.some(([w]) => w === hex(bytes(flo.address))));
  assert.ok((await send(ed, robot(seed(ed, DAY + 6), 9, 0, random).tape, { day: DAY + 6 })).used);
  assert.equal(board().day, DAY + 6); assert.equal(board().today.length, 1);
  const raw = Buffer.from(svm.getAccount(boardAt).data); assert.ok(raw.subarray(9 + 32, 9 + 320).every((b) => b === 0), "yesterday's names are gone");
  clock(DAY, 9);
});
test("random games and broken ones get the model's answer", async () => {
  let games = 0, refused = {}, most = 0;
  for (let i = 0; i < 700; i++) {
    const who = await generateKeyPairSigner(), day = DAY - (i & 1); clock(DAY, 9); svm.airdrop(who.address, lamports(1_000_000_000n));
    const g = robot(seed(who, day), 1 + Math.floor(random() * (i % 9 ? 300 : 3600)), i % 5 / 200, random), tape = g.tape.slice();
    if (i % 3) for (let k = i % 3; k; k--) { const at = Math.floor(random() * tape.length); if (random() < .5) tape[at] ^= 1 << Math.floor(random() * 8); else tape[at] = Math.floor(random() * 256); }
    const say = replay(seed(who, day), tape), r = await send(who, tape, { day });
    if (typeof say === "string") { assert.equal(r.code, WHY[say], `${say} ${JSON.stringify(r)}`); refused[say] = (refused[say] || 0) + 1; }
    else if (!say) assert.equal(r.code, 13);
    else { assert.ok(r.used, JSON.stringify(r)); assert.equal((await read(who)).best, say); games++; most = Math.max(most, r.used); }
  }
  console.log(`# ${games} games, refused ${JSON.stringify(refused)}, at most ${most} CU`);
});
test("the longest run fits", async () => {
  clock(DAY, 9);
  let who, g; do { who = await generateKeyPairSigner(); g = robot(seed(who), 3600, 0, random); } while (g.steps < 3600);
  svm.airdrop(who.address, lamports(1_000_000_000n));
  const r = await send(who, g.tape);
  console.log(`# ${g.steps} rows, ${g.score} points: ${r.used} CU, ${r.size} bytes`);
  assert.ok(r.used, JSON.stringify(r)); assert.ok(r.size <= 1232);
});
test("a run can't be longer than that", async () => {
  // On an empty stretch any step is fine, so the robot can go on: 3,601 rows and more are refused, however good they are.
  let who, g; do { who = await generateKeyPairSigner(); g = robot(seed(who), 3604, 0, random); } while (g.steps < 3604);
  svm.airdrop(who.address, lamports(1_000_000_000n));
  for (const less of [0, 3]) { const tape = g.tape.slice(); tape[0] = less; assert.equal(replay(seed(who), tape), "tape"); const r = await send(who, tape); assert.ok(r.size > 1232 || r.code === 20, JSON.stringify(r)); }
});
test("the robot always finds a way through", () => { for (let i = 1; i < 120; i++) assert.equal(robot(i * 541 & 0xffff || 1, 900, 0).steps, 900, `seed ${i}`); });
test("a wallet can give back the run, a fee and its guard, and nothing else", async () => {
  const me = Uint8Array.from({ length: 32 }, (_, i) => i + 1), prog = me.map((b) => b + 50), run = Uint8Array.from([0, 82, 81, 0, ...new Uint8Array(200)]), thief = me.map((b) => b + 90);
  const GUARD = from58("L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95"), COST = from58("ComputeBudget111111111111111111111111111111"), system = new Uint8Array(32), size = (n) => n < 128 ? [n] : [n & 127 | 128, n >> 7];
  const make = (list, { signers = 1, payer = me, v0 = false, tables = 0 } = {}) => {
    const keys = [payer, me.map((b) => b + 9), prog.map((b) => b + 9), system, COST, prog, GUARD, thief], at = (k) => keys.findIndex((x) => Buffer.compare(x, k) === 0);
    return Uint8Array.from([signers, ...new Uint8Array(64 * signers), ...v0 ? [128] : [], signers, 0, 5, keys.length, ...keys.flatMap((k) => [...k]), ...new Uint8Array(32), list.length, ...list.flatMap(([who, accounts, data]) => [at(who), accounts.length, ...accounts, ...size(data.length), ...data]), ...v0 ? [tables] : []]);
  };
  const play = [prog, [0, 1, 2, 3], run], limit = [COST, [], [2, 0xc0, 0x5c, 0x15, 0]], fee = (n) => [COST, [], [3, ...new Uint8Array(new BigUint64Array([n]).buffer)]], ok = (w) => only(w, prog, me, run);
  for (const w of [make([play]), make([limit, play]), make([limit, fee(3_500_000n), play]), make([limit, [GUARD, [0], [1, 2]], play, [GUARD, [0], [3]]]), make([limit, play], { v0: true })]) assert.ok(ok(w));
  const pay = [system, [0, 7], [2, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0]], other = run.slice(); other[50] ^= 1;
  const bad = { "a payment": make([limit, play, pay]), "a payment first": make([pay, limit, play]), "no run": make([limit]), "two runs": make([play, play]), "another run": make([[prog, [0, 1, 2, 3], other]]), "a shorter run": make([[prog, [0, 1, 2, 3], run.slice(0, -1)]]), "another player": make([[prog, [7, 1, 2, 3], run]]), "another payer": make([play], { payer: thief }), "two signers": make([play], { signers: 2 }), "a big fee": make([limit, fee(90_000_000_000n), play]), "a big fee without a limit": make([fee(4_000_000_000n), play]), "a table": make([play], { v0: true, tables: 1 }), "more at the end": Uint8Array.from([...make([play]), 0]) };
  for (const [name, w] of Object.entries(bad)) assert.equal(ok(w), false, name);
});
test("the page has the same rules, and finds the run in a transaction", async () => {
  assert.equal(readFileSync("../site/run/model.js", "utf8"), readFileSync("model.mjs", "utf8"));
  clock(DAY, 9);
  for (const rows of [3, 400, 2000]) {
    const who = await generateKeyPairSigner(), g = robot(seed(who), rows, 0, random); svm.airdrop(who.address, lamports(1_000_000_000n));
    const { wire } = await send(who, g.tape), found = games(wire, bytes(program.address));
    assert.equal(found.length, 1); assert.equal(found[0].day, DAY); assert.deepEqual([...found[0].player], [...bytes(who.address)]); assert.deepEqual([...found[0].tape], [...g.tape]);
    assert.deepEqual(games(wire, bytes(who.address)), []);
  }
});
