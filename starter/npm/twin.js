// `rat-sdk twin old.so new.so [-- command]`: runs a project's own tests against two builds of a program
// at once, and says if they ever do something different.
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(3), split = args.indexOf("--");
const files = split < 0 ? args : args.slice(0, split), command = split < 0 ? ["npm", "test"] : args.slice(split + 1);
const stop = (why) => {
  console.error(why);
  process.exit(1);
};
if (files.length !== 2 || !command.length) stop("Usage: npx rat-sdk twin old.so new.so [-- npm test]");
for (const file of files) if (!existsSync(file)) stop(`There is no ${file}.`);
if (readFileSync(files[0]).equals(readFileSync(files[1]))) stop("Those two files are the same program.");

const folder = mkdtempSync(join(tmpdir(), "rat-twin-"));
const [old, fresh, out] = ["old.so", "new.so", "seen"].map((name) => join(folder, name));
let status, lines;
try {
  // Copies, since the tests may build the program again.
  copyFileSync(files[0], old);
  copyFileSync(files[1], fresh);
  mkdirSync(out);
  const hook = fileURLToPath(new URL("twin.cjs", import.meta.url));
  const env = {
    ...process.env, RAT_TWIN_OLD: old, RAT_TWIN_NEW: fresh, RAT_TWIN_OUT: out,
    NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --require ${JSON.stringify(hook)}`.trim(),
  };
  // Bun has no setting for this that `bun test` reads, so it has to be in the command itself.
  const bun = command.findIndex((word, i) => word === "test" && /(^|\/)bun$/.test(command[i - 1] ?? ""));
  if (bun > 0) command.splice(bun + 1, 0, "--preload", hook);
  const run = spawnSync(command[0], command.slice(1), { stdio: "inherit", env });
  if (run.error) stop(`I couldn't run ${command[0]}: ${run.error.message}`);
  status = run.status;
  lines = readdirSync(out).map((f) => JSON.parse(readFileSync(join(out, f), "utf8")));
} finally {
  rmSync(folder, { recursive: true, force: true });
}

const sum = (get) => lines.reduce((n, l) => n + get(l), 0), n = (x) => x.toLocaleString("en-US");
const [accepted, refused] = [sum((l) => l.accepted), sum((l) => l.refused)], different = lines.flatMap((l) => l.different);
const codes = {};
for (const l of lines) for (const [k, v] of Object.entries(l.codes)) codes[k] = (codes[k] ?? 0) + v;

console.log();
if (different.length) stop(`Different. ${different[0]}${different.length > 1 ? `\nAnd ${different.length - 1} more.` : ""}`);
if (!sum((l) => l.swapped)) {
  stop(
    lines.some((l) => l.others)
      ? "Nothing was compared: your tests load a program that is neither of these two files. Pass the file that they load as one of them. If the tests build it first, build it before you run this."
      : "Nothing was compared: I didn't see your tests load a program in LiteSVM. This works for tests in JavaScript or TypeScript that use the litesvm package. With Bun, end the command with: -- bun test",
  );
}
if (!accepted) stop("Nothing was compared: no transaction was accepted.");
const changed = Object.entries(codes);
if (changed.length) {
  console.log("Both refuse the same transactions, but not with the same error:");
  for (const [what, times] of changed) console.log(`  ${what} (${n(times)} times)`);
}
if (status) stop("The programs did the same things until your tests failed.");
const [before, after] = [0, 1].map((i) => sum((l) => l.units[i])), sizes = files.map((f) => statSync(f).size);
console.log(`${changed.length ? "\nThe rest is the same" : "Same"}. ${n(accepted + refused)} transactions: both programs accepted ${n(accepted)}, refused ${n(refused)}, and left every account the same, byte for byte.

                 old          new
  size           ${n(sizes[0]).padEnd(12)} ${n(sizes[1])} bytes
  compute units  ${n(before).padEnd(12)} ${n(after)} in all

This covers what your tests send, and nothing else.`);
process.exit(changed.length ? 1 : 0);
