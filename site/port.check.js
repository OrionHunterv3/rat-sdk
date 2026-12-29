// Ports every Anchor program under a folder, and writes each one as a crate for CI to build:
// `node site/port.check.js EXAMPLES OUT`
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { cpSync, existsSync, globSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { port, sha256 } from "./port.js";

const [from, to] = process.argv.slice(2);
for (const text of ["", "global:initialize", "a".repeat(55), "a".repeat(56), "b".repeat(200)]) {
  assert.equal(Buffer.from(sha256(text)).toString("hex"), createHash("sha256").update(text).digest("hex"));
}
assert.throws(() => port("fn main() {}"), /no #\[program\]/);
// A constraint that isn't understood must be listed, and the instruction must refuse to run.
const odd = port(`#[program] pub mod odd { pub fn go(ctx: Context<Go>) -> Result<()> { Ok(()) } }
#[derive(Accounts)] pub struct Go<'info> { #[account(mut, constraint = a.lamports() > 5, brand_new::rule = 7)] pub a: Signer<'info>, pub b: Account<'info, Unknown> }`);
assert.match(odd.code, /On a: constraint = a.lamports\(\) > 5, brand_new::rule = 7/);
assert.match(odd.code, /Check b: Account<'info, Unknown>/);
assert.equal(odd.left, 2);

// With both token programs there, nothing says which one the vault belongs to.
const either = port(`#[program] pub mod either { pub fn go(ctx: Context<Go>) -> Result<()> { Ok(()) } }
#[derive(Accounts)] pub struct Go<'info> { pub vault: InterfaceAccount<'info, TokenAccount>, pub token_program: Program<'info, Token>, pub token_program_2022: Program<'info, Token2022> }`);
assert.match(either.code, /- Check vault: InterfaceAccount/);

// What someone would write by hand in two of them, so that the originals' own tests can run.
const WRITTEN = {
  counter_anchor: {
    initialize_counter: ["counter.store_anchor(program_id, Counter { count: U64::new(0) })"],
    increment: [
      "let state = counter.load_anchor_mut::<Counter>(program_id)?;",
      "state.count.set(state.count.get().checked_add(1).ok_or_else(|| refuse(anchor::OVERFLOW))?);",
      "Ok(())",
    ],
  },
  program_derived_addresses_program: {
    create_page_visits: ["page_visits.store_anchor(program_id, PageVisits { page_visits: U32::new(0), bump: page_visits_bump })"],
    increment_page_visits: [
      "let state = page_visits.load_anchor_mut::<PageVisits>(program_id)?;",
      "state.page_visits.set(state.page_visits.get().checked_add(1).ok_or_else(|| refuse(anchor::OVERFLOW))?);",
      "Ok(())",
    ],
  },
};

const crate = (name, code) => {
  const at = join(to, name);
  mkdirSync(join(at, "src"), { recursive: true });
  const here = join(import.meta.dirname, "..");
  for (const file of ["build.rs", "solana.rs"]) cpSync(join(here, "ports/counter", file), join(at, file));
  const manifest = readFileSync(join(here, "ports/counter/Cargo.toml"), "utf8");
  writeFileSync(join(at, "Cargo.toml"), manifest.replace(/^name = .*$/m, `name = "${name}"`).replaceAll("../../", `${here}/`));
  writeFileSync(join(at, "src/lib.rt"), code);
};

let n = 0;
for (const lib of globSync(join(from, "**/anchor/programs/*/src/lib.rs"))) {
  const files = globSync(join(dirname(lib), "**/*.rs"));
  const made = port(files.map((f) => readFileSync(f, "utf8")).join("\n"));
  assert.equal(made.code.split("Err(refuse(NOT_PORTED))").length - 1, made.instructions, `${made.name}: each instruction refuses to run`);
  crate(`p${++n}-${made.name.replaceAll("_", "-")}`, made.code);
  console.log(`${made.name}: ${made.instructions} instructions, ${made.checks} checks written, ${made.left} things left`);
  const written = WRITTEN[made.name];
  if (!written) continue;
  let code = made.code;
  for (const [name, lines] of Object.entries(written)) {
    const start = code.indexOf(`fn ${name}(`), stop = code.indexOf("\n}", start);
    let text = code.slice(start, stop);
    if (lines[0].includes("load_anchor_mut")) text = text.replace(/(accounts: \[.*?)\b(counter|page_visits)\b/, "$1mut $2");
    text = text.replace("Err(refuse(NOT_PORTED))", lines.join("\n    "));
    code = code.slice(0, start) + text + code.slice(stop);
  }
  assert(!code.includes("Err(refuse(NOT_PORTED))"));
  crate(`done-${basename(dirname(dirname(lib))) === "counter_anchor" ? "counter" : "program-derived-addresses"}`, code);
}
assert(n >= 30, `only ${n} programs`);
assert(existsSync(join(to, "done-counter")) && existsSync(join(to, "done-program-derived-addresses")));
