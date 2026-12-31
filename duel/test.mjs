import { test } from "node:test"; import assert from "node:assert/strict"; import { readFileSync } from "node:fs";
import { LiteSVM, FailedTransactionMetadata } from "litesvm"; import * as k from "@solana/kit";
import { fight, begin, move, think, assemble, BANK } from "./model.mjs"; import { SNAKES } from "./snakes.mjs";
const svm = new LiteSVM(), R = k.AccountRole, SYSTEM = "11111111111111111111111111111111", prog = (await k.generateKeyPairSigner()).address, bytes = a => new Uint8Array(k.getAddressEncoder().encode(a));
svm.addProgramFromFile(prog, "target/deploy/snakepit.so");
const person = async () => { const s = await k.generateKeyPairSigner(); svm.airdrop(s.address, k.lamports(10n ** 10n)); return s };
const pda = async (...seeds) => (await k.getProgramDerivedAddress({ programAddress: prog, seeds }))[0], entryOf = p => pda("snake", bytes(p.address)), PIT = await pda("pit");
let x = 7; const rnd = n => { x = Math.imul(x ^ x >>> 15, 2246822519) + 0x9e37 >>> 0; return Math.floor(x / 2 ** 32 * n) };
let slot = 1000n, hashes = [];
/** Time goes on by some slots. `skip` says which of them have no block. */
function go(n = 2, skip = () => false) {
  for (let i = 0; i < n; i++) { slot++; if (!skip(i)) hashes.unshift({ slot, hash: k.getAddressDecoder().decode(Uint8Array.from({ length: 32 }, () => rnd(256))) }) }
  hashes = hashes.slice(0, 512); const c = svm.getClock(); c.slot = slot + 1n; c.unixTimestamp = 1_800_000_000n + slot; svm.setClock(c); svm.setSlotHashes(hashes);
}
go(20);
const luckAfter = s => { const h = hashes.filter(h => h.slot > s).at(-1); return new DataView(bytes(h.hash).buffer).getUint32(0, true) };
async function send(who, data, accounts) {
  svm.expireBlockhash();
  const tx = await k.signTransactionMessageWithSigners(k.pipe(k.createTransactionMessage({ version: "legacy" }), m => k.setTransactionMessageFeePayerSigner(who, m), m => svm.setTransactionMessageLifetimeUsingLatestBlockhash(m), m => k.appendTransactionMessageInstructions([{ programAddress: "ComputeBudget111111111111111111111111111111", accounts: [], data: Uint8Array.from([2, 0xc0, 0x5c, 0x15, 0]) }, { programAddress: prog, accounts, data: Uint8Array.from(data) }], m)));
  const r = svm.sendTransaction(tx), size = k.getTransactionEncoder().encode(tx).length;
  if (r instanceof FailedTransactionMetadata) { let code; try { code = r.err().err().code } catch {} return { code: code ?? String(r.err()), size } }
  return { cu: Number(r.computeUnitsConsumed()), size };
}
const me = s => ({ address: s.address, role: R.WRITABLE_SIGNER, signer: s }), w = address => ({ address, role: R.WRITABLE }), sys = { address: SYSTEM, role: R.READONLY };
const enter = async (who, code) => send(who, [0, ...code], [me(who), w(await entryOf(who)), sys]);
const battle = async (who, payer = who) => send(payer, [1], [me(payer), w(await entryOf(who)), w(PIT), sys]);
function pit() {
  const a = svm.getAccount(PIT); if (!a?.exists && !a?.data?.length) return null; const d = Buffer.from(a.data); assert.equal(d[0], 2); let o = 1; const take = n => d.subarray(o, o += n), u = n => Number(take(n).readUIntLE(0, Math.min(n, 6)));
  const who = [take(32), take(32)].map(b => k.getAddressDecoder().decode(b)), size = [u(2), u(2)], code = [take(800), take(800)].map((c, i) => Uint8Array.from(c.subarray(0, size[i])));
  return { who, code, top: u(2), was: u(2), luck: u(4), turns: u(4), held: u(8), since: u(8), record: u(8), recordWho: k.getAddressDecoder().decode(take(32)), fights: u(8), end: o === d.length };
}
const code = Object.fromEntries(Object.entries(SNAKES).map(([n, t]) => [n, assemble(t)]));

test("the first snake gets the pit, and then the better one stays", async () => {
  const ann = await person(), bob = await person();
  assert.ok((await enter(ann, code.Shy)).cu); assert.equal((await battle(ann)).code, 13, "the luck isn't known yet");
  go(); const r = await battle(ann); assert.ok(r.cu, JSON.stringify(r)); let p = pit(); assert.ok(p.end); assert.equal(p.who[p.top], ann.address); assert.equal(p.fights, 0);
  for (let i = 0; i < 40 && pit().who[pit().top] !== bob.address; i++) { await enter(bob, code.Miser); go(); assert.ok((await battle(bob)).cu) }
  p = pit(); assert.equal(p.who[p.top], bob.address); assert.equal(p.held, 0); assert.deepEqual(p.code[p.top], code.Miser);
});
test("300 fights have the page's result, with the luck of the first block after", async () => {
  const people = await Promise.all(Array.from({ length: 6 }, person)); let held = pit().held, record = pit().record, changes = 0, most = 0, fights = pit().fights;
  for (let i = 0; i < 300; i++) {
    const who = people[rnd(6)], c = Object.values(code)[rnd(4)].slice(); if (i % 3 === 0) c[rnd(c.length)] = rnd(256);
    const at = slot + 1n; await enter(who, c); const quiet = 1 + rnd(4); go(2 + quiet + rnd(60), j => j < quiet || rnd(5) === 0 && j > quiet);
    const luck = luckAfter(at), was = pit(), r = await battle(who, people[rnd(6)]); assert.ok(r.cu, JSON.stringify(r)); most = Math.max(most, r.cu);
    const g = fight(was.code[was.top], c, luck), p = pit(), won = g.winner === 1;
    assert.equal(p.luck, luck); assert.equal(p.turns, g.turn); assert.equal(p.was, was.top); assert.equal(p.who[p.top], won ? who.address : was.who[was.top]); assert.deepEqual(p.code[p.top], won ? c : was.code[was.top]); assert.deepEqual(p.code[1 - p.was], c);
    held = won ? 0 : held + 1; record = Math.max(record, held); changes += won; assert.equal(p.held, held); assert.equal(p.record, record); assert.equal(p.fights, ++fights);
  }
  console.log(`# ${changes} new champions, the longest held ${record}, at most ${most} CU`); assert.ok(changes > 10);
});
test("a snake fights once, and not too late", async () => {
  const cat = await person(); await enter(cat, code.Miser); go(); assert.ok((await battle(cat)).cu); assert.equal((await battle(cat)).code, 15);
  await enter(cat, code.Miser); go(505); assert.ok((await battle(cat)).cu); await enter(cat, code.Miser); go(520); assert.equal((await battle(cat)).code, 14); await enter(cat, code.Shy); go(); assert.ok((await battle(cat)).cu, "sent in again");
  await enter(cat, code.Miser); go(31, i => i < 30); assert.ok((await battle(cat)).cu, "29 slots without a block"); assert.equal((await battle(await person())).code !== undefined, true, "no snake");
});
test("what isn't a snake, and accounts that aren't right", async () => {
  const dan = await person(), eve = await person();
  for (const c of [[], [1], new Uint8Array(7), new Uint8Array(9), new Uint8Array(808)]) assert.equal((await enter(dan, c)).code, 12);
  const big = await enter(dan, new Uint8Array(800).fill(7)); assert.ok(big.cu); assert.ok(big.size <= 1232); console.log(`# the biggest snake: ${big.size} bytes to send`);
  const mine = await entryOf(dan), hers = await entryOf(eve);
  assert.equal((await send(eve, [0, ...code.Shy], [me(eve), w(mine), sys])).code, 11);
  assert.equal((await send(eve, [0, ...code.Shy], [w(dan.address), w(mine), sys])).code, 10);
  assert.equal((await send(eve, [1], [me(eve), w(mine), w(hers), sys])).code, 11);
  go(); const was = pit();
  for (const a of [[me(eve), w(PIT), w(PIT), sys], [me(eve), w(eve.address), w(PIT), sys], [me(eve), w(hers), w(PIT), sys], [me(eve), w(PIT), w(mine), sys], [me(eve), w(mine), w(PIT)], [w(mine), w(PIT)], []]) assert.ok("code" in await send(eve, [1], a));
  for (const d of [[], [2], [9, 1], [255]]) assert.ok("code" in await send(eve, d, [me(eve), w(mine), w(PIT), sys]));
  assert.deepEqual(pit(), was);
});
test("the slowest snakes still fit in one transaction", async () => {
  const spins = ["top: ldxb r2, [r1 + 40]\nadd64 r3, r2\njne r3, 999999, top", "top: mul64 r3, r2\nstxb [r10 - 3], r3\nldxb r2, [r10 - 3]\njlt r3, 9, top\nja top", "top: jset r3, 1, top\nxor64 r4, r5\nrsh64 r4, r5\nja top", "top: ldxb r2, [r10 - 256]\nldxb r3, [r10 - 1]\nja top"].map(assemble), who = await person(); let most = 0;
  for (let i = 0; i < 60; i++) { await enter(who, spins[rnd(4)]); go(); const r = await battle(who); assert.ok(r.cu, JSON.stringify(r)); most = Math.max(most, r.cu) }
  console.log(`# at most ${most} CU`); assert.ok(most < 1_300_000);
});
test("the board never lies: a free way is safe, and heads never meet", () => {
  for (let i = 0; i < 400; i++) {
    const c = Object.values(code), g = begin(c[1 + rnd(3)], c[1 + rnd(3)], rnd(2 ** 32));
    while (g.winner === null) { const free = [], took = []; move(g, (s, seen, j) => { const t = think(s, seen); free[j] = seen[t]; took[j] = t; return t }); assert.notEqual(g.s[0].body.at(-1), g.s[1].body.at(-1)); g.out.forEach((o, j) => { if (free[j]) assert.ok(!o, "took a free way and crashed") }) }
    assert.ok(g.turn <= 112); assert.ok(g.s.every(s => s.bank >= 0 && s.bank <= BANK));
  }
});
test("the assembler", () => {
  for (const [t, why] of [["mov64 r0", /line 1.*takes 2/], ["mov64 r0, 1\nfly r1", /line 2.*fly/], ["ja home", /home/], ["mov64 r11, 1", /r11/], ["ldxb r1, r2", /memory/], ["a: exit\na: exit", /twice/], ["", /no instructions/], ["exit\n".repeat(101), /100/], ["mov64 r1, 99999999999", /too big/]]) assert.throws(() => assemble(t), why);
  assert.deepEqual([...assemble("ldxb r2, [r1 + 3]\nexit")], [0x71, 0x12, 3, 0, 0, 0, 0, 0, 0x95, 0, 0, 0, 0, 0, 0, 0]);
});
test("the page has the same rules and the same house snake", () => {
  assert.equal(readFileSync("../site/pit/model.js", "utf8"), readFileSync("model.mjs", "utf8"));
  const page = readFileSync("../site/pit/page.js", "utf8"), house = page.match(/const HOUSE = assemble\((.*)\);\n/)[1];
  assert.deepEqual(new Function("assemble", `return assemble(${house})`)(assemble), assemble(readFileSync("house.s", "utf8")));
});
