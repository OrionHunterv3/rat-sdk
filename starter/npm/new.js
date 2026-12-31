#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { add, parts, pick } from "./add.js";
import { client, made } from "./client.js";
import { deploy } from "./deploy.js";

if (process.argv[2] === "client" && process.argv.length > 3) {
  const [from, to] = process.argv.slice(3);
  try {
    if (process.argv.length !== 5) throw new Error("Usage: npx rat-sdk client src/lib.rt client.ts");
    const text = client(readFileSync(from, "utf8"));
    if (existsSync(to) && !made(readFileSync(to, "utf8"))) throw new Error(`${to} already exists, and this didn't make it.`);
    writeFileSync(to, text);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
  console.log(`Wrote ${to}.`);
  process.exit();
}

if (process.argv[2] === "add") {
  try {
    console.log(add(process.argv.slice(3)));
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
  process.exit();
}

if (process.argv[2] === "deploy" && process.argv.length < 5) {
  try {
    const { address, expires, page } = await deploy(process.argv[3]);
    console.log(`It's live on devnet until ${expires.toDateString()}.\n\n  ${address}\n  ${page}\n\nAnyone can see it. Run this again to update it.`);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
  process.exit();
}

if (process.argv[2] === "twin" && process.argv.length > 3) await import("./twin.js");

let words = process.argv.slice(2);
const blank = words.includes("--blank");
const whole = ["lottery", "launchpad", "quantum"].filter((kind) => words.includes(`--${kind}`));
words = words.filter((word) => !["--blank", "--lottery", "--launchpad", "--quantum"].includes(word));
const at = words.indexOf("--with");
if (whole.length + blank + (at >= 0) > 1) {
  console.error("Pick one: --blank, --with, --lottery, --launchpad or --quantum.");
  process.exit(1);
}
const rules = at < 0 ? null : (words.splice(at, 2)[1] ?? "").split(",").filter(Boolean);
const known = parts().map((part) => part.name);
const unknown = rules?.find((rule) => !known.includes(rule));
if (rules && (unknown || !rules.length)) {
  console.error(`${unknown ? `There's no rule called ${unknown}. ` : ""}Pick from ${known.join(", ")}, with a comma between them:\n\n  npx rat-sdk new my-safe --with limit,heir`);
  process.exit(1);
}
// `npx rat-sdk my-program` works too.
const name = words[0] === "new" ? words[1] ?? "my-program" : words[0] ?? "";
if (words.length > (words[0] === "new" ? 2 : 1) || !/^[a-z][a-z0-9-]*$/.test(name)) {
  console.error(`Usage: npx rat-sdk new my-program           a vault for SOL, to try out and change
       npx rat-sdk new my-program --blank   one small instruction, to start your own
       npx rat-sdk new my-safe --with limit,heir   a safe with the rules you pick
       npx rat-sdk new my-lottery --lottery         a lottery that runs by itself
       npx rat-sdk new my-launchpad --launchpad     coins on a curve that become a pool
       npx rat-sdk new my-vault --quantum           a vault that opens with hashes, not with an ordinary key
       npx rat-sdk add                      proven rules to put in your program
       npx rat-sdk client src/lib.rt client.ts
       npx rat-sdk deploy
       npx rat-sdk twin old.so new.so       your tests, on two builds at once
A name has small letters, digits and dashes, and starts with a letter.`);
  process.exit(1);
}
if (existsSync(name)) {
  console.error(`${name} already exists.`);
  process.exit(1);
}
const copy = (from) => cpSync(fileURLToPath(new URL(from, import.meta.url)), name, { recursive: true });
copy("template");
if (blank) copy("blank");
if (whole.length) {
  copy(whole[0]);
  // They keep lists in their accounts, which 0.4.0 is the first to do.
  writeFileSync(join(name, "Cargo.toml"), readFileSync(join(name, "Cargo.toml"), "utf8").replace('rat-sdk = "0.3.0"', 'rat-sdk = "0.4.0"'));
}
if (rules) {
  copy("safe");
  for (const file of ["src/lib.rt", "src/rules.rt", "test.js"]) writeFileSync(join(name, file), pick(readFileSync(join(name, file), "utf8"), rules));
  add(rules, join(name, "src/rules.rt"));
}
renameSync(join(name, "gitignore"), join(name, ".gitignore"));
for (const file of [".github/workflows/preview.yml", "Cargo.toml", "README.md", "package.json", "test.js"]) {
  const path = join(name, file);
  const text = readFileSync(path, "utf8").replaceAll("my-program", name).replaceAll("my_program", name.replaceAll("-", "_"));
  writeFileSync(path, text);
}
console.log(`Made ${name}: ${blank ? "one small instruction" : whole.length ? whole[0] === "quantum" ? "a vault that opens with hashes" : `a ${whole[0]}` : rules ? `a safe for SOL with ${rules.join(", ")}` : "a vault for SOL"}, its tests and its first proof.

  cd ${name}
  npm install
  npm test             builds it and runs its tests
  npm run deploy       puts it on devnet, with no SOL and no wallet

The proof runs when you push to GitHub. Your program is in src/lib.rt, and its rules are in src/rules.rt.`);

const works = (command, ...args) => spawnSync(command, args, { stdio: "ignore", shell: process.platform === "win32" }).status === 0;
const missing = [
  [works("cargo", "--version"), "Rust: https://rustup.rs"],
  [works("cargo", "build-sbf", "--version"), "the Solana CLI: https://solana.com/docs/intro/installation"],
].filter(([there]) => !there).map(([, what]) => `  ${what}`);
if (missing.length) console.log(`\nBefore npm test, install:\n${missing.join("\n")}`);
