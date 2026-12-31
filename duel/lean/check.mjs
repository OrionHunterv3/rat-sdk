// What Lean wrote is what's in house.s, and Lean's machine answers like the one that the program runs.
import { readFileSync } from "node:fs"; import assert from "node:assert/strict"; import { assemble, decode, think } from "../model.mjs";
const [asm, bytes, runs] = process.argv.slice(2).map(f => readFileSync(f, "utf8").trim()), code = assemble(asm);
assert.equal(asm, readFileSync(new URL("../house.s", import.meta.url), "utf8").trim()); assert.equal(bytes, [...code].join(" "));
let n = 0; for (const l of runs.split("\n")) { const v = l.split(" ").map(Number), seen = new Uint8Array(288); seen.set(v.slice(0, 9)); assert.equal(think({ code: decode(code), bank: 33 }, seen), v[9], l); n++ }
assert.equal(n, 3000); console.log("Lean's snake is house.s, and both machines agree on", n, "boards");
