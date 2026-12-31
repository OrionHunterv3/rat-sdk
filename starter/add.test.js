// What `npx rat-sdk add` writes and says. The safe in this folder is built from it, and tested in CI.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { parts, pick } from "./npm/add.js";

const cli = fileURLToPath(new URL("npm/new.js", import.meta.url));
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
function project() {
  const cwd = mkdtempSync(join(tmpdir(), "add-"));
  mkdirSync(join(cwd, "src"));
  writeFileSync(join(cwd, "src/rules.rt"), read("blank/src/rules.rt"));
  return {
    rules: () => readFileSync(join(cwd, "src/rules.rt"), "utf8"),
    write: (text) => writeFileSync(join(cwd, "src/rules.rt"), text),
    add: (...names) => { const r = spawnSync("node", [cli, "add", ...names], { cwd, encoding: "utf8" }); return { ok: r.status === 0, text: r.stdout + r.stderr }; },
  };
}

test("the safe uses every part just as add says", () => {
  const safe = read("safe/src/lib.rt").replace(/\s+/g, " ");
  assert.equal(parts().length, 4);
  for (const { name, remember, ask } of parts())
    for (const line of [remember, ...ask]) assert.ok(safe.includes(line), `${name}: ${line}`);
});

test("a safe has what its rules need, and nothing else", () => {
  const text = read("safe/src/lib.rt");
  const friends = pick(text, ["friends"]), limit = pick(text, ["limit"]);
  for (const made of [friends, limit]) assert.doesNotMatch(made, /\/\/[{}]|ACCOUNTS|COUNT|DATA/);
  assert.match(friends, /two_of_three/);
  assert.doesNotMatch(friends, /owner_signed|sysvar|after_spend/);
  assert.match(limit, /owner_signed[^]*after_spend/);
  assert.doesNotMatch(limit, /two_of_three|may_inherit|is_open/);
});

test("adds to your rules, and changes none of them", () => {
  const { add, rules } = project();
  const before = rules();
  const { ok, text } = add("limit", "lock");
  assert.ok(ok, text);
  assert.ok(rules().startsWith(before.trimEnd()));
  assert.match(rules(), /pub fn after_spend[^]*pub fn is_open/);
  assert.doesNotMatch(rules(), /^\/\/! (remember|ask|note)/m);
  assert.match(text, /use rules::\{after_spend, day_after\};/);
});

test("changes nothing when it can't add all of it", () => {
  const { add, rules, write } = project();
  assert.ok(add("lock").ok);
  const before = rules();
  assert.match(add("limit", "lock").text, /already has STILL_SHUT/);
  assert.match(add("limit", "nope").text, /no part called nope/);
  write(before.replace("NOT_SIGNED: u64 = 10", "NOT_SIGNED: u64 = 20"));
  assert.match(add("limit").text, /already uses 20 for NOT_SIGNED/);
  assert.equal(rules(), before.replace("NOT_SIGNED: u64 = 10", "NOT_SIGNED: u64 = 20"));
});

test("says what there is, and where to run it", () => {
  assert.match(project().add().text, /limit[^]*only so much/);
  const { ok, text } = { ...(() => { const r = spawnSync("node", [cli, "add", "limit"], { cwd: tmpdir(), encoding: "utf8" }); return { ok: r.status === 0, text: r.stderr }; })() };
  assert.ok(!ok);
  assert.match(text, /no src\/rules\.rt here/);
});
