import { test } from "node:test"; import assert from "node:assert/strict"; import { readFileSync } from "node:fs";
import { LiteSVM, FailedTransactionMetadata } from "litesvm"; import * as k from "@solana/kit";
import { fight, begin, move, think, assemble, decode, BANK } from "./model.mjs"; import { SNAKES } from "./snakes.mjs"; import { LANGS, SEES, parse, compile, print, build, WHEN, DO } from "./compile.mjs"; import { execFileSync } from "node:child_process";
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
const some = l => l[rnd(l.length)], rules = () => Array.from({ length: 1 + rnd(4) }, () => ({ when: some(Object.keys(WHEN)), what: some(Object.keys(DO)), much: 1 + rnd(9) }));
code.Senses = assemble(compile(build([{ when: "always", what: "cheese", much: 1 }, { when: "always", what: "walls", much: 3 }, { when: "longer", what: "hunt", much: 2 }, { when: "always", what: "room", much: 4 }])));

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
    const who = people[rnd(6)], c = Object.values(code)[rnd(5)].slice(); if (i % 3 === 0) c[rnd(c.length)] = rnd(256);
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
    const c = Object.values(code), g = begin(c[1 + rnd(4)], c[1 + rnd(4)], rnd(2 ** 32));
    while (g.winner === null) { const free = [], took = []; move(g, (s, seen, j) => { const t = think(s, seen); free[j] = seen[t]; took[j] = t; return t }); assert.notEqual(g.s[0].body.at(-1), g.s[1].body.at(-1)); g.out.forEach((o, j) => { if (free[j]) assert.ok(!o, "took a free way and crashed") }) }
    assert.ok(g.turn <= 112); assert.ok(g.s.every(s => s.bank >= 0 && s.bank <= BANK));
  }
});
test("the assembler", () => {
  for (const [t, why] of [["mov64 r0", /line 1.*takes 2/], ["mov64 r0, 1\nfly r1", /line 2.*fly/], ["ja home", /home/], ["mov64 r11, 1", /r11/], ["ldxb r1, r2", /memory/], ["a: exit\na: exit", /twice/], ["", /no instructions/], ["exit\n".repeat(101), /100/], ["mov64 r1, 99999999999", /too big/]]) assert.throws(() => assemble(t), why);
  assert.deepEqual([...assemble("ldxb r2, [r1 + 3]\nexit")], [0x71, 0x12, 3, 0, 0, 0, 0, 0, 0x95, 0, 0, 0, 0, 0, 0, 0]);
});
test("the page has the same rules and the same house snake", () => {
  assert.equal(readFileSync("../site/pit/model.js", "utf8"), readFileSync("model.mjs", "utf8")); assert.equal(readFileSync("../site/pit/compile.js", "utf8"), readFileSync("compile.mjs", "utf8"));
  const page = readFileSync("../site/pit/page.js", "utf8"), house = page.match(/const HOUSE = assemble\((.*)\);\n/)[1];
  assert.deepEqual(new Function("assemble", `return assemble(${house})`)(assemble), assemble(readFileSync("house.s", "utf8")));
});

// ---- the languages ----
/** A made-up function, as the compiler has it. */
function made() {
  const vars = [], see = () => ({ k: "see", f: some(Object.keys(SEES)) }), num = () => ({ k: "num", n: rnd(60) - 15 }), leaf = () => rnd(3) ? see() : vars.length && rnd(2) ? { k: "var", v: some(vars) } : num();
  const val = d => !d || !rnd(4) ? leaf() : rnd(6) ? { k: "bin", op: some(["+", "-", "*"]), a: val(d - 1), b: leaf() } : rnd(2) ? { k: some(["min", "max"]), a: val(d - 1), b: leaf() } : rnd(2) ? { k: "abs", a: val(d - 1) } : { k: "pick", c: ask(0), a: leaf(), b: leaf() };
  const ask = d => d && !rnd(3) ? { k: some(["and", "or"]), a: ask(d - 1), b: ask(d - 1) } : !rnd(6) ? { k: "not", a: ask(0) } : { k: "cmp", op: some(["<", ">", "<=", ">=", "==", "!="]), a: leaf(), b: leaf() };
  const body = []; for (const n of ["a", "b"].slice(0, 1 + rnd(2))) { const e = val(2), v = { n }; body.push({ k: "let", v, e }); vars.push(v) }
  const set = () => { const v = some(vars); return { k: "set", v, e: rnd(3) ? { k: "bin", op: some(["+", "-", "*"]), a: { k: "var", v }, b: leaf() } : val(1) } };
  for (let i = rnd(3); i; i--) body.push(rnd(2) ? set() : { k: "if", c: ask(1), a: rnd(4) ? [set()] : [{ k: "return", e: val(1) }], b: rnd(2) ? [set()] : [] });
  body.push({ k: "return", e: val(1) }); return body;
}
const sight = () => { const s = new Uint8Array(288); for (let i = 0; i < 32; i++) s[i] = rnd(3) ? rnd(16) : rnd(256); for (let t = 0; t < 3; t++) s[t] = rnd(4) ? 1 : 0; return s };
const objects = (s, t) => { const o = { way: {}, me: {}, foe: {}, game: {} }; for (const f in SEES) { const [a, b] = f.split("."), [at, each] = SEES[f]; o[a][b] = s[at + (each ? t : 0)] } return o };
const best = (s, points) => { let r = 1, top = -Infinity; for (const t of [1, 0, 2]) if (s[t] && points[t] > top) top = points[t], r = t; return r };
const answer = (c, s) => { const m = { code: c, bank: 2000 }; return think(m, s) };
test("JavaScript means the same in the pit as in a browser", () => {
  let n = 0, big = 0;
  for (let i = 0; i < 1500; i++) {
    const text = print(made(), "js"); let c; try { c = decode(assemble(compile(parse(text, "js")))) } catch (e) { assert.match(e.message, /too many values|100 is the most/, text); big++; continue }
    const f = new Function(text + "; return score")(); for (let k = 0; k < 12; k++) { const s = sight(), p = [0, 1, 2].map(t => { const o = objects(s, t); return f(o.way, o.me, o.foe, o.game) }); assert.equal(answer(c, s), best(s, p), text); n++ }
  }
  console.log(`# ${n} answers, ${big} functions too big`); assert.ok(n > 9000);
});
test("Python means the same in the pit as in Python", () => {
  const jobs = []; while (jobs.length < 250) { const text = print(made(), "py"); let c; try { c = decode(assemble(compile(parse(text, "py")))) } catch { continue } for (let k = 0; k < 4; k++) { const s = sight(); jobs.push({ text, c, s, o: [0, 1, 2].map(t => objects(s, t)) }) } }
  const said = JSON.parse(execFileSync("python3", ["-I", "-c", `import json,sys
from types import SimpleNamespace as N
out=[]
for text,ways in json.load(sys.stdin):
    e={}; exec(text,e); out.append([str(e["score"](*[N(**o[k]) for k in ("way","me","foe","game")])) for o in ways])
print(json.dumps(out))`], { input: JSON.stringify(jobs.map(j => [j.text, j.o])) }).toString());
  jobs.forEach((j, i) => assert.equal(answer(j.c, j.s), best(j.s, said[i].map(Number)), j.text));
});
test("every language gives the same instructions", () => {
  for (let i = 0; i < 700; i++) { const b = i % 2 ? made() : build(rules()); let want; try { want = compile(b) } catch { continue } for (const l in LANGS) { const text = print(b, l); const got = compile(parse(text, l)); if (got !== want) { assert.match(text, /^    if .* else .*\n}/m); const [g, w] = [got, want].map(x => decode(assemble(x))); for (let k = 0; k < 20; k++) { const s = sight(); assert.equal(answer(g, s), answer(w, s), text) } continue }   // Rust can end with an if, which is two returns
    assert.equal(print(parse(text, l), l).replace(/^.*?(\/\/|#).*\n/gm, ""), text.replace(/^\s*(\/\/|#).*\n/gm, "")) } }
  for (let i = 0; i < 300; i++) assert.ok(assemble(compile(build(rules()))).length <= 800);
});
test("mistakes get an answer with their line", () => {
  for (const [l, t, why] of [["js", "function score(way) {\n  return way.chese;\n}", /line 2.*way\.chese/], ["js", "function score(way) {\n  for (;;) {}\n}", /line 2.*no loops/], ["js", "function score(way) {\n  way.room;\n}", /line 2/], ["ts", "function score(way: Way): number { return way.room / 2 }", /divide/], ["ts", "function score(way: Way): number { return 1.5 }", /whole/], ["js", "function score(way) { if (way.room) return 1; return 2 }", /ask something/], ["js", "function score(way) { if (way.room > 1) { return 1 } }", /end by returning/], ["js", "const x = 1", /line 1/], ["js", "", /line 1/], ["py", "def score(way):\n    x = y\n    return x", /line 2.*y/], ["py", "def score(way):\n  a = 1\n return a", /line 3/], ["rs", "fn score(way: &Way) -> i64 { let a: i64 = 1; b }", /b/], ["rs", "fn score(way: &Way) -> i64 { let a = way.room > 1; a }", /true or false/], ["js", "function score(way) { return x", /line 1/], ["js", "function other() { return 1 }", /called score/], ["js", "function score(way) { return way.room } }", /line 1/]]) assert.throws(() => compile(parse(t, l)), e => why.test(e.message), t);
});
