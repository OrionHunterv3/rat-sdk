// npx rat-sdk add: puts a proven rule into src/rules.rt, and says how to use it.
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";

const folder = new URL("parts/", import.meta.url);
const RULES = "src/rules.rt";

/** A part: the lines after `//!` say what it is and how to use it, and the rest is its code. */
export function part(name) {
  const text = readFileSync(new URL(`${name}.rt`, folder), "utf8");
  const about = {};
  for (const [, key, value] of text.matchAll(/^\/\/! (\w+): (.*)$/gm)) (about[key] ??= []).push(value);
  return { name, what: about[name][0], remember: about.remember[0], ask: about.ask, note: about.note[0], code: text.replace(/^\/\/!.*\n/gm, "").trim() };
}
export const parts = () => readdirSync(folder).filter((file) => file.endsWith(".rt")).map((file) => part(file.slice(0, -3)));

const named = (code) => [...code.matchAll(/^pub (fn|const) (\w+)(?:: u64 = (\d+))?/gm)].map(([, kind, name, value]) => ({ kind, name, value }));

export function add(names) {
  const all = parts();
  const list = all.map(({ name, what }) => `  ${name.padEnd(9)}${what}`).join("\n");
  if (!names.length) return `Rules that are already proven. Pick one, or more:\n\n${list}\n\n  npx rat-sdk add limit`;
  const picked = [...new Set(names)].map((name) => all.find((p) => p.name === name) ?? fail(`There's no part called ${name}. There are:\n\n${list}`));
  if (!existsSync(RULES)) fail(`There's no ${RULES} here. Run this in a project that npx rat-sdk new made.`);
  let rules = readFileSync(RULES, "utf8");
  for (const { name, code } of picked) {
    const there = named(rules);
    for (const { kind, name: item, value } of named(code)) {
      if (there.some((t) => t.name === item)) fail(`${RULES} already has ${item}, so ${name} wasn't added. Nothing changed.`);
      const same = kind === "const" && there.find((t) => t.kind === "const" && t.value === value);
      if (same) fail(`${RULES} already uses ${value} for ${same.name}. Give that another number, so that each error means one thing. Nothing changed.`);
    }
    rules = `${rules.trimEnd()}\n\n${code}\n`;
  }
  writeFileSync(RULES, rules);
  const how = picked.map(({ name, what, remember, ask, note, code }) => {
    const use = named(code).filter((i) => i.kind === "fn").map((i) => i.name);
    return `${name}: ${what}

  In src/lib.rt, bring it in:
    use rules::${use.length > 1 ? `{${use.join(", ")}}` : use[0]};
  Remember this in your state!:
    ${remember}
  Ask before anything leaves. Here s is that state:
    ${ask.join("\n    ")}

  ${note}`;
  });
  return `Added to ${RULES}. Push to GitHub, and Rattle proves it there again, with your own rules.\n\n${how.join("\n\n")}`;
}
function fail(message) {
  throw new Error(message);
}
