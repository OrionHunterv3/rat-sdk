// `rat-sdk twin` on a vault that the starter made: `PROGRAM=hello-vault node --test starter/twin.test.js`
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";

const program = resolve(process.env.PROGRAM), folder = mkdtempSync(join(tmpdir(), "twin-test-"));
const built = join(program, "target/deploy", `${program.split("/").at(-1).replaceAll("-", "_")}.so`);
const old = join(folder, "old.so");
copyFileSync(built, old);

/** Builds the vault with one edit, and puts the source back. */
function edited(name, file, from, to) {
  const path = join(program, "src", file), source = readFileSync(path, "utf8"), so = join(folder, `${name}.so`);
  assert(source.includes(from), `${from} isn't in ${file}`);
  try {
    writeFileSync(path, source.replace(from, to));
    const run = spawnSync("npm", ["run", "build"], { cwd: program, encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr);
    copyFileSync(built, so);
  } finally {
    writeFileSync(path, source);
    copyFileSync(old, built);
  }
  assert(!readFileSync(so).equals(readFileSync(old)), "the edit did nothing");
  return so;
}
function twin(...files) {
  const env = { ...process.env };
  // Else the tests inside would report to this one.
  delete env.NODE_TEST_CONTEXT;
  const run = spawnSync("node", [resolve(import.meta.dirname, "npm/new.js"), "twin", ...files, "--", "node", "--test"], { cwd: program, encoding: "utf8", env });
  return { ok: run.status === 0, said: run.stdout + run.stderr };
}

test("a harmless edit is the same", () => {
  const { ok, said } = twin(old, edited("same", "lib.rt", "let balance = v.balance", "if lamports > u64::MAX / 2 { return Err(refuse(TOO_MUCH)); }\n    let balance = v.balance"));
  assert(ok, said);
  assert.match(said, /^Same\. 2\d\d transactions/m);
});
test("a missing check is found", () => {
  const { ok, said } = twin(old, edited("thief", "rules.rt", "if !is_owner { return Err(NOT_OWNER); }", ""));
  assert(!ok);
  assert.match(said, /^Different\. .*only the new program accepts it\. The other one says error 11/m);
});
test("a payout that is a little short is found", () => {
  const { ok, said } = twin(old, edited("short", "lib.rt", "owner.lamports().checked_add(lamports)", "owner.lamports().checked_add(lamports - lamports / 1000)"));
  assert(!ok);
  assert.match(said, /^Different\. /m);
});
test("another error code is listed", () => {
  const { ok, said } = twin(old, edited("code", "rules.rt", "TOO_MUCH: u64 = 12", "TOO_MUCH: u64 = 13"));
  assert(!ok);
  assert.match(said, /error 12 became error 13/);
});
test("it says so when nothing was compared", () => {
  const [a, b] = ["a.so", "b.so"].map((f) => join(folder, f));
  writeFileSync(a, "one");
  writeFileSync(b, "two");
  const { ok, said } = twin(a, b);
  assert(!ok);
  assert.match(said, /^Nothing was compared: your tests load a program that is neither/m);
});
