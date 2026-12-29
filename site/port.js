// Turns the source of an Anchor program into the start of the same program in rat-sdk.
//
// It writes the accounts' layouts, the tags, the arguments and the checks. It can't write what an
// instruction does, so each one refuses to run until someone has. Whatever else it didn't
// understand is listed in that instruction, never dropped.

/** SHA-256 of a short ASCII text, for Anchor's tags. `crypto.subtle` would make everything async. */
export function sha256(text) {
  const primes = [];
  for (let n = 2; primes.length < 64; n++) if (primes.every((p) => n % p)) primes.push(n);
  // The first 32 bits after the point. `root` is exact to more than that for primes this small.
  const part = (x) => Math.floor((x - Math.floor(x)) * 2 ** 32) | 0;
  const k = primes.map((p) => part(Math.cbrt(p)));
  let h = primes.slice(0, 8).map((p) => part(Math.sqrt(p)));
  const size = (((text.length + 8) >> 6) + 1) << 6, bytes = new Uint8Array(size);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  bytes[text.length] = 128;
  const view = new DataView(bytes.buffer);
  view.setUint32(size - 4, text.length * 8);
  const turn = (x, n) => (x >>> n) | (x << (32 - n));
  for (let at = 0; at < size; at += 64) {
    const w = [];
    let [a, b, c, d, e, f, g, last] = h;
    for (let i = 0; i < 64; i++) {
      if (i < 16) w[i] = view.getInt32(at + i * 4);
      else {
        const x = w[i - 15], y = w[i - 2];
        w[i] = (w[i - 16] + (turn(x, 7) ^ turn(x, 18) ^ (x >>> 3)) + w[i - 7] + (turn(y, 17) ^ turn(y, 19) ^ (y >>> 10))) | 0;
      }
      const t = (last + (turn(e, 6) ^ turn(e, 11) ^ turn(e, 25)) + ((e & f) ^ (~e & g)) + k[i] + w[i]) | 0;
      const u = ((turn(a, 2) ^ turn(a, 13) ^ turn(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      [a, b, c, d, e, f, g, last] = [(t + u) | 0, a, b, c, (d + t) | 0, e, f, g];
    }
    h = h.map((x, i) => (x + [a, b, c, d, e, f, g, last][i]) | 0);
  }
  return h.flatMap((x) => [24, 16, 8, 0].map((n) => (x >>> n) & 255));
}
const tag = (space, name) => `[${sha256(`${space}:${name}`).slice(0, 8).join(", ")}]`;
const snake = (name) => name.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();
const line = (text) => text.replace(/\s+/g, " ").trim();

/** The source without comments, and without what is inside strings. Every index stays the same. */
function blank(source) {
  const token = /\/\/[^\n]*|\/\*[\s\S]*?\*\/|b?r(#*)"[\s\S]*?"\1|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[^\n]{1,8}?|[^'\\\n])'/g;
  const hide = (s) => s.replace(/[^\n]/g, " ");
  const code = source.replace(token, (t) => (t.startsWith("/") ? hide(t) : t));
  const bones = code.replace(token, (t) => (t.length > 1 ? t[0] + hide(t.slice(1, -1)) + t.at(-1) : t));
  return { code, bones };
}
/** Where the bracket at `from` closes. */
function closes(bones, from) {
  let depth = 0;
  for (let i = from; i < bones.length; i++) {
    if ("([{".includes(bones[i])) depth++;
    else if (")]}".includes(bones[i]) && --depth === 0) return i;
  }
  throw new Error("A bracket is never closed. Is the whole file here?");
}
/** Splits at the commas that aren't inside brackets or strings. */
function split(code) {
  const { bones } = blank(code), out = [], open = [];
  let start = 0;
  for (let i = 0; i < bones.length; i++) {
    const c = bones[i];
    if ("([{".includes(c)) open.push(c);
    else if (")]}".includes(c)) while (open.length && open.pop() === "<");
    // `Vec<u8>` is a bracket, and `a < b`, `->` and `=>` aren't.
    else if (c === "<" && /[\w:]/.test(bones[i - 1] ?? "") && !/[\s=<]/.test(bones[i + 1] ?? " ")) open.push(c);
    else if (c === ">" && open.at(-1) === "<" && !"-=".includes(bones[i - 1])) open.pop();
    else if (c === "," && !open.length) out.push(code.slice(start, i)), (start = i + 1);
  }
  return [...out, code.slice(start)].map((s) => s.trim()).filter(Boolean);
}
/** `#[a] #[b] rest` as its attributes and the rest. */
function attributes(code) {
  const found = [];
  for (code = code.trim(); code.startsWith("#["); ) {
    const end = closes(blank(code).bones, 1);
    found.push(code.slice(2, end).trim());
    code = code.slice(end + 1).trim();
  }
  return [found, code];
}

const NUMBERS = { u8: 1, i8: 1, u16: 2, i16: 2, u32: 4, i32: 4, u64: 8, i64: 8, u128: 16, i128: 16 };
const ADDRESS = /^(anchor_lang::prelude::)?Pubkey$/;
/** How rat-sdk stores a field, or nothing if its size isn't fixed or isn't known. */
function stored(type) {
  if (ADDRESS.test(type)) return "Address";
  if (type === "u8") return "u8";
  if (type === "bool") return "[u8; 1]";
  if (["u32", "u64", "i64"].includes(type)) return type.toUpperCase();
  if (NUMBERS[type]) return `[u8; ${NUMBERS[type]}]`;
  const list = /^\[\s*(\w+)\s*;\s*(\d[\d_]*)\s*\]$/.exec(type);
  const each = list && (ADDRESS.test(list[1]) ? 32 : NUMBERS[list[1]]);
  return each ? `[u8; ${each * Number(list[2].replaceAll("_", ""))}]` : undefined;
}
/** Reads an argument of this type from `args`. */
function argument(type) {
  if (ADDRESS.test(type)) return "*read.address().map_err(|_| anchor::BAD_ARGUMENTS)?";
  if (["u8", "u64", "i64"].includes(type)) return `read.${type}().map_err(|_| anchor::BAD_ARGUMENTS)?`;
  if (NUMBERS[type]) return `${type}::from_le_bytes(*read.bytes().map_err(|_| anchor::BAD_ARGUMENTS)?)`;
  if (type === "bool") return "match read.u8() { Ok(0) => false, Ok(1) => true, _ => return Err(refuse(anchor::BAD_ARGUMENTS)) }";
  const bytes = /^\[\s*u8\s*;\s*(\d+)\s*\]$/.exec(type);
  return bytes ? `*read.bytes::<${bytes[1]}>().map_err(|_| anchor::BAD_ARGUMENTS)?` : undefined;
}

function read(source) {
  const { code, bones } = blank(source);
  const program = /#\[program\]\s*(?:pub\s+)?mod\s+(\w+)\s*\{/.exec(bones);
  if (!program) throw new Error("There is no #[program] here. Paste the program's lib.rs, or a link to its repo.");
  if (/#\[program\]/.test(bones.slice(program.index + 5))) throw new Error("There are several programs here. Paste one at a time.");

  const structs = new Map(), contexts = new Map(), errors = new Map();
  // Attributes, then `struct Name<..> {`. Macros can hide a struct, and then its instruction says so.
  for (const m of bones.matchAll(/((?:#\[[^\n]*?\]\s*|#\[(?:[^\[\]]|\[[^\[\]]*\])*\]\s*)*)(?:pub(?:\([^)]*\))?\s+)?struct\s+(\w+)\s*(<[^{;(]*>)?[^{;(]*\{/g)) {
    const open = m.index + m[0].length - 1;
    const above = code.slice(m.index, m.index + m[1].length);
    const fields = split(code.slice(open + 1, closes(bones, open))).map((f) => {
      const [marks, rest] = attributes(f);
      const [, name, type] = /^(?:pub(?:\([^)]*\))?\s+)?(\w+)\s*:\s*([\s\S]+)$/.exec(rest) ?? [];
      return { marks, name, type: type && line(type) };
    });
    const [marks] = attributes(above + "_");
    if (marks.some((a) => /^derive\s*\([^)]*\bAccounts\b/.test(a))) contexts.set(m[2], fields);
    else {
      const account = marks.find((a) => /^account\b/.test(a));
      if (account) structs.set(m[2], { fields, plain: account === "account" });
    }
  }
  for (const m of bones.matchAll(/#\[error_code\]\s*(?:pub\s+)?enum\s+\w+\s*\{/g)) {
    const open = m.index + m[0].length - 1;
    split(code.slice(open + 1, closes(bones, open))).forEach((v, i, all) => {
      const name = attributes(v)[1];
      if (!all.some((x) => attributes(x)[1].includes("="))) errors.set(name, 6000 + i);
    });
  }

  // Seeds are often constants. A name that means two things is left alone.
  const constants = new Map();
  for (const [, name, value] of code.matchAll(/\bconst\s+(\w+)\s*:\s*&[^=;]*(?:;[^=;]*)?=\s*(b?"[^"\\]*")\s*;/g)) {
    const bytes = value.startsWith("b") ? value : `b${value}`;
    constants.set(name, constants.has(name) && constants.get(name) !== bytes ? undefined : bytes);
  }

  const open = program.index + program[0].length - 1, end = closes(bones, open), instructions = [];
  for (const m of bones.slice(open, end).matchAll(/((?:#\[[^\]]*\]\s*)*)pub\s+fn\s+(\w+)\s*(<[^(]*>)?\s*\(/g)) {
    const at = open + m.index + m[0].length - 1, close = closes(bones, at);
    const [context, ...args] = split(code.slice(at + 1, close));
    const body = bones.indexOf("{", close);
    // The last type in `Context<'_, '_, 'info, 'info, Make<'info>>`.
    const inside = /Context\s*<([\s\S]*)>\s*$/.exec(context ?? "");
    instructions.push({
      name: m[2],
      marks: m[1],
      context: inside ? /^(?:\w+::)*(\w+)/.exec(split(inside[1]).at(-1))?.[1] : undefined,
      args: args.map((a) => /^(?:mut\s+)?(\w+)\s*:\s*([\s\S]+)$/.exec(a)?.slice(1).map(line) ?? [line(a), ""]),
      body: source.slice(body + 1, closes(bones, body)),
    });
  }
  // `lib.rs` often only calls a handler in another file, so that is shown too. Ones that share a name
  // are told apart by their context.
  const outside = [...bones.matchAll(/\bfn\s+(\w+)\s*(?:<[^(]*>)?\s*\(/g)].filter((m) => m.index < program.index || m.index > end).map((m) => {
    const at = m.index + m[0].length - 1, close = closes(bones, at), body = bones.indexOf("{", close), semi = bones.indexOf(";", close);
    if (body < 0 || (semi >= 0 && semi < body)) return;
    return { name: m[1], takes: code.slice(at, close), text: source.slice(m.index, closes(bones, body) + 1) };
  }).filter(Boolean);
  for (const it of instructions) {
    const calls = new Set([...blank(it.body).bones.matchAll(/\b(\w+)\s*(?:::<[^(]*>)?\(/g)].map((m) => m[1]));
    it.calls = outside.filter((f) => calls.has(f.name) && new RegExp(`\\b${it.context}\\b`).test(f.takes)).map((f) => f.text);
  }
  if (!instructions.length) throw new Error("This program has no instructions that I can find.");
  return { name: program[1], id: /declare_id!\s*\(\s*"(\w+)"/.exec(code)?.[1], structs, contexts, errors, constants, instructions };
}

/** Writes one instruction. */
function instruction(it, program, states, uses, count) {
  const out = [], left = [], end = [], docs = [], before = count.checks;
  const say = (...lines) => out.push(...lines);
  const check = (...lines) => (count.checks++, say(...lines));
  const use = (name) => (uses.add(name), name);
  const refuseUnless = (test, code) => check(`if !${test} {`, `    return Err(${use("refuse")}(${code}));`, "}");
  const fields = program.contexts.get(it.context);

  if (!fields) left.push(`${it.context ?? "The accounts"}: I couldn't find this struct, so none of its accounts are here.`);
  if (/discriminator/.test(it.marks)) left.push("It sets its own discriminator. Put that in `anchor_instructions!`.");
  if (/remaining_accounts/.test(it.body + it.calls)) left.push("It uses remaining_accounts. An instruction here takes a fixed number of accounts.");

  const args = [];
  let readable = true;
  for (const [name, type] of it.args) {
    const from = readable && argument(type);
    if (from) args.push(`let ${name} = ${from};`);
    else (readable = false), left.push(`Read the argument ${name}: ${type}`);
  }
  if (args.length) say(`let mut read = ${use("Args")}::new(input_data);`, ...args);
  const known = new Set(it.args.slice(0, args.length).map(([name, type]) => (NUMBERS[type] ? name : "")));

  const addresses = new Set(it.args.slice(0, args.length).filter(([, type]) => ADDRESS.test(type)).map(([name]) => name));

  const accounts = (fields ?? []).map((f, i) => {
    let type = f.type ?? "", optional = false;
    for (let m; (m = /^(Box|Option)\s*<([\s\S]*)>$/.exec(type)); type = m[2].trim()) optional ||= m[1] === "Option";
    const [, kind, inside] = /^(?:\w+::)*(\w+)\s*(?:<([\s\S]*)>)?$/.exec(type) ?? [];
    const of = split(inside ?? "").filter((t) => !t.startsWith("'")).at(-1)?.replace(/^.*::/, "");
    const rules = f.marks.filter((a) => /^account\s*\(/.test(a)).flatMap((a) => split(a.slice(a.indexOf("(") + 1, -1)));
    const rule = (name) => rules.find((r) => new RegExp(`^${name}\\s*=`).test(r))?.replace(/^[\w:]+\s*=\s*/, "").trim();
    return { name: f.name ?? `account_${i}`, type, kind, of, optional, rules, rule, init: rules.includes("init") };
  });
  const find = (name) => accounts.find((a) => a.name === name);
  const holds = (a) => a?.kind === "Account" && states.get(a.of);

  // An account, or an address that one stores, as a reference to it.
  const address = (text) => {
    const [, name, field] = /^(\w+)(?:\.(?!key)(\w+)|\.key\(\))?$/.exec(text) ?? [];
    const a = find(name);
    if (a && !a.optional && !field) return `${name}.key()`;
    if (holds(a) && !a.optional && !a.init && !a.rules.includes("init_if_needed") && states.get(a.of).get(field) === "Address") return `&${name}_state.${field}`;
  };
  const programs = accounts.filter((a) => !a.optional && ((a.kind === "Interface" && a.of === "TokenInterface") || (a.kind === "Program" && a.of === "Token")));
  // With Token-2022 beside it, an account could belong to either.
  const both = accounts.some((a) => a.kind === "Program" && /^Token(Program)?2022$/.test(a.of));
  /** Which token program an account must belong to: how to call it, and its address. */
  const belongs = (a) => {
    if (a.kind === "Account") return { call: "token::", key: "&token::TOKEN" };
    const said = a.rules.map((r) => /^\w+::token_program\s*=\s*(\w+)$/.exec(r)?.[1]).find(Boolean) ?? (programs.length === 1 && !both ? programs[0].name : "");
    if (programs.some((p) => p.name === said)) return { call: `tokens::program(&${said})?.`, key: `${said}.key()`, said };
  };
  const isToken = (a) => ["Account", "InterfaceAccount"].includes(a.kind) && !program.structs.has(a.of) && ["Mint", "TokenAccount"].includes(a.of) && belongs(a);

  // What each account must be.
  for (const a of accounts) {
    const token = use;
    if (a.optional) {
      left.push(`${a.name} is optional: ${a.type}. Here every account must be given.`);
      continue;
    }
    const spl = a.rules.some((r) => /^(token|mint|associated_token)::/.test(r));
    const makes = a.init || a.rules.includes("init_if_needed");
    if (a.kind === "Signer" || (a.rules.includes("signer"))) check(`anchor::signer(&${a.name})?;`);
    if (a.kind === "Signer") continue;
    if (a.kind === "SystemAccount") check(`anchor::system_account(&${a.name})?;`);
    else if (a.kind === "Program" && a.of === "System") check(`anchor::system_program(&${a.name})?;`);
    else if (a.kind === "Program" && a.of === "Token") refuseUnless(`${token("same")}(${a.name}.key(), &${token("token")}::TOKEN)`, "anchor::WRONG_PROGRAM");
    else if (a.kind === "Program" && a.of === "AssociatedToken") refuseUnless(`${token("same")}(${a.name}.key(), &${token("token")}::ASSOCIATED)`, "anchor::WRONG_PROGRAM");
    else if (a.kind === "Interface" && a.of === "TokenInterface") check(`${token("tokens")}::program(&${a.name})?;`);
    else if (["UncheckedAccount", "AccountInfo"].includes(a.kind)) docs.push(`${a.name} isn't checked in the original either, beyond what is below.`);
    else if (makes) {
      if (a.rules.includes("init_if_needed") || spl || !holds(a)) left.push(`Create ${a.name}: ${a.type}`);
    } else if (holds(a)) check(`let ${a.name}_state = *${a.name}.load_anchor::<${a.of}>(program_id)?;`);
    else if (a.kind === "Account" && program.structs.has(a.of)) {
      refuseUnless(`${use("same")}(${a.name}.owner(), program_id)`, "anchor::NOT_THIS_PROGRAM");
      left.push(`Check that ${a.name} holds a ${a.of}, whose tag is ${tag("account", a.of)}, and read it`);
    } else if (isToken(a)) {
      const { call, said } = isToken(a);
      use(call.startsWith("tokens") ? "tokens" : "token");
      if (a.of === "Mint") check(`${call}coin(&${a.name})?;`);
      else check(`let ${a.name}_holds = ${call}holding(&${a.name})?;`);
      if (said && !a.rules.some((r) => /::token_program/.test(r))) docs.push(`${a.name} must belong to ${said} here.`);
    } else left.push(`Check ${a.name}: ${a.type}`);
  }

  // The seeds, as slices. Undefined if one of them is anything but the usual.
  const seeds = (list) => {
    if (!/^\[[\s\S]*\]$/.test(list ?? "")) return;
    const parts = split(list.slice(1, -1)).map((s) => {
      let m;
      const to = s.replace(/^&/, "").replace(/(\.as_ref\(\)|\.as_bytes\(\)|\.to_bytes\(\)|\[\.\.\])+$/, "");
      if ((m = /^b?("[^"\\]*")$/.exec(to))) return `b${m[1]}`;
      if ((m = /^(?:\w+::)*(\w+)$/.exec(to)) && program.constants.get(m[1])) return program.constants.get(m[1]);
      if (addresses.has(to)) return `&${to}`;
      if ((m = /^(\w+)\.key(\(\))?$/.exec(to)) && find(m[1])) return `&${m[1]}_key`;
      if ((m = /^(\w+)\.to_le_bytes\(\)$/.exec(to)) && known.has(m[1])) return `&${to}`;
      if ((m = /^(\w+)\.(\w+)(\.to_le_bytes\(\))?$/.exec(to)) && holds(find(m[1])) && !find(m[1]).init) {
        const type = states.get(find(m[1]).of).get(m[2]);
        if (!m[3] && type === "Address") return `&${m[1]}_state.${m[2]}`;
        if (m[3] && ["U32", "U64", "I64"].includes(type)) return `&${m[1]}_state.${m[2]}.get().to_le_bytes()`;
      }
    });
    return parts.every(Boolean) ? parts : undefined;
  };
  const keys = new Set();
  const copyKeys = (parts) => {
    for (const p of parts) {
      const name = /^&(\w+)_key$/.exec(p)?.[1];
      if (name && !keys.has(name)) keys.add(name), say(`let ${name}_key = *${name}.key();`);
    }
  };

  // What the constraints ask.
  const makes = [];
  for (const a of accounts.filter((a) => !a.optional)) {
    const handled = new Set(["signer"]), done = (name) => handled.add(name);
    const makesIt = a.init || a.rules.includes("init_if_needed");
    if (a.rules.includes("mut") || makesIt) check(`anchor::writable(&${a.name})?;`), done("mut");
    for (const r of a.rules) {
      const [, other, error] = /^has_one\s*=\s*(\w+)\s*(?:@\s*([\s\S]+))?$/.exec(r) ?? [];
      const code = error ? program.errors.get(error.split("::").at(-1).trim()) : 2001;
      if (other && find(other) && holds(a) && !makesIt && states.get(a.of).get(other) === "Address" && code) {
        refuseUnless(`${use("same")}(&${a.name}_state.${other}, ${other}.key())`, code);
        done(r);
      }
      if (/^owner\s*=\s*(crate::)?(id\(\)|ID)$/.test(r)) refuseUnless(`${use("same")}(${a.name}.owner(), program_id)`, "anchor::WRONG_OWNER"), done(r);
    }
    if (!makesIt && isToken(a)) {
      const { key, said } = isToken(a), associated = {};
      for (const r of a.rules) {
        const [, space, what, value] = /^(token|associated_token|mint)::(\w+)\s*=\s*([\w.()]+)$/.exec(r) ?? [];
        const to = value && address(value);
        if (what === "token_program" && value === said) done(r);
        else if (a.of === "TokenAccount" && to && (what === "mint" || what === "authority")) {
          refuseUnless(`${use("same")}(${a.name}_holds.${what}, ${to})`, what === "mint" ? 2014 : 2015);
          if (space === "associated_token") associated[what] = to;
          done(r);
        }
      }
      if (associated.mint && associated.authority) {
        use("pda"), use("token");
        refuseUnless(`${use("same")}(${a.name}.key(), &pda::find(&[${associated.authority}, ${key}, ${associated.mint}], &token::ASSOCIATED)?.0)`, 2009);
      }
    }
    // `Program<Token>` has checked this already.
    if (a.kind === "Program" && a.of === "Token") for (const r of a.rules) if (/^address\s*=\s*(\w+::)*(token::ID|spl_token::id\(\))$/.test(r)) done(r);
    const fixed = a.rules.find((r) => /^address\s*=/.test(r));
    const [, at, wrong] = /^address\s*=\s*([\w.()]+)\s*(?:@\s*([\s\S]+))?$/.exec(fixed ?? "") ?? [];
    const why = wrong ? program.errors.get(wrong.split("::").at(-1).trim()) : 2012;
    if (at && address(at) && why) refuseUnless(`${use("same")}(${a.name}.key(), ${address(at)})`, why), done(fixed);
    const list = a.rules.find((r) => /^seeds\s*=/.test(r)), parts = seeds(a.rule("seeds"));
    const bump = a.rules.find((r) => /^bump\b/.test(r)), from = a.rule("bump");
    const own = holds(a) && !makesIt;
    const kept = own && from === `${a.name}.bump` && ["u8", "[u8; 1]"].includes(states.get(a.of).get("bump"));
    let signs = "&[]";
    if (list && parts && bump && !a.rules.some((r) => /^seeds::program/.test(r)) && (bump === "bump" || kept)) {
      copyKeys(parts);
      use("pda");
      if (kept) {
        const last = states.get(a.of).get("bump") === "u8" ? `&[${a.name}_state.bump]` : `&${a.name}_state.bump`;
        // `hash` is enough, because `load_anchor` checked that this program owns the account.
        refuseUnless(`${use("same")}(${a.name}.key(), &pda::hash(&[${[...parts, last].join(", ")}], program_id)?)`, "anchor::WRONG_SEEDS");
      } else {
        say(`let (${a.name}_address, ${a.name}_bump) = pda::find(&[${parts.join(", ")}], program_id)?;`);
        refuseUnless(`${use("same")}(${a.name}.key(), &${a.name}_address)`, "anchor::WRONG_SEEDS");
        signs = `&[&[${[...parts, `&[${a.name}_bump]`].join(", ")}]]`;
      }
      done(list), done(bump);
    }
    const to = a.rule("close");
    if (to && find(to)) {
      end.push(`${a.name}.close(&mut ${to});`);
      done(a.rules.find((r) => /^close\s*=/.test(r)));
    }
    const payer = a.rule("payer"), space = a.rule("space");
    const usual = space && new RegExp(`^(8|${a.of}::DISCRIMINATOR\\.len\\(\\)|\\w*DISCRIMINATOR\\w*)\\s*\\+\\s*(${a.of}::(INIT_SPACE|LEN|SIZE|SPACE)|(std::mem::)?size_of::<${a.of}>\\(\\))$`).test(space);
    if (a.init && holds(a) && find(payer) && (!list || handled.has(list))) {
      makes.push({ a, payer, signs, list });
      for (const r of a.rules) if (r === "init" || /^payer\s*=/.test(r) || (usual && /^space\s*=/.test(r))) done(r);
    }
    const rest = a.rules.filter((r) => !handled.has(r)).map(line);
    const same = left.findIndex((l) => l.startsWith(`Create ${a.name}: `));
    if (same >= 0) left[same] += `, with ${rest.join(", ")}`;
    else if (rest.length) left.push(`On ${a.name}: ${rest.join(", ")}`);
  }
  for (const { a, payer, signs, list } of makes) {
    if (!list) check(`anchor::signer(&${a.name})?;`);
    check(`${use("system")}::create(&mut ${payer}, &mut ${a.name}, ${a.of}::SPACE, program_id, ${signs})?;`);
    const values = [...states.get(a.of).keys()].map((f) => `${f}: ..`).join(", ");
    end.unshift(`${a.name}.store_anchor(program_id, ${a.of} { ${values} })?;`);
  }

  // Only what the code below needs is taken out of the input.
  const names = accounts.map((a) => (out.some((l) => l.includes(`&mut ${a.name},`)) ? `mut ${a.name}` : a.name));
  const pick = [`accounts: [${names.join(", ")}]`];
  if (args.length || !readable) pick.push("data: input_data");
  if (out.some((l) => /\bprogram_id\b/.test(l))) pick.push("program: program_id");
  // Moves it all left, by as much as the line that is furthest left.
  const quote = (text) => {
    const lines = text.replace(/^\s*\n/, "").trimEnd().split("\n");
    const margin = Math.min(...lines.filter((l) => l.trim()).map((l) => l.search(/\S/)));
    return lines.map((l) => `    //     ${l.slice(margin)}`.trimEnd());
  };
  count.left += left.length;
  count.each.push({ name: it.name, accounts: accounts.length, checks: count.checks - before, left });
  return [
    ...docs.map((d) => `/// ${d}`),
    `fn ${it.name}(input: Input<${accounts.length}>) -> Result<(), u64> {`,
    `    let Input { ${pick.join(", ")}, .. } = input;`,
    ...out.map((l) => `    ${l}`),
    ...(left.length ? ["", "    // STILL TO DO. I couldn't port these, and leaving one out can make the program unsafe:", ...left.map((l) => `    // - ${line(l)}`)] : []),
    "",
    "    // Your code goes here. The original:",
    ...quote(it.body),
    ...it.calls.flatMap((f) => ["    //", ...quote(f)]),
    ...(end.length ? ["    // and at the end, as Anchor does for you:", ...end.map((l) => `    //     ${l}`)] : []),
    `    Err(${use("refuse")}(NOT_PORTED))`,
    "}",
  ].join("\n");
}

/** The program in rat-sdk, and how much of it is done. */
export function port(source) {
  const program = read(source);
  const count = { instructions: program.instructions.length, checks: 0, left: 0, each: [] };
  const states = new Map(), layouts = [], notes = [], uses = new Set(), types = new Set();
  for (const [name, { fields, plain }] of program.structs) {
    const kept = fields.map((f) => [f.name, f.type && stored(f.type)]);
    const hard = fields.filter((f, i) => !kept[i][1]).map((f) => `${f.name}: ${f.type}`);
    if (!plain || hard.length) {
      notes.push(`${name} isn't here, because ${plain ? `I can't lay out ${hard.join(", ")}` : "its #[account(..)] has options that I don't know"}.`);
      continue;
    }
    states.set(name, new Map(kept));
    for (const [, type] of kept) if (/^(Address|U32|U64|I64)$/.test(type)) types.add(type);
    const field = ([f, type], i) => `        ${f}: ${type},${type === fields[i].type || /^(Address|U32|U64|I64)$/.test(type) ? "" : ` // ${fields[i].type}`}`;
    layouts.push([`anchor_state! {`, `    struct ${name} = ${tag("account", name)}; {`, ...kept.map(field), "    }", "}"].join("\n"));
  }
  const functions = program.instructions.map((it) => instruction(it, program, states, uses, count));
  const list = program.instructions.map((it) => `    ${tag("global", it.name)} => ${it.name},`);
  const space = functions.some((f) => f.includes("::SPACE"));
  const names = [...(layouts.length ? ["anchor_state"] : []), ...uses, ...types].sort();
  const code = [
    `//! ${program.name}, ported from Anchor by ratsdk.fun/port. This is a start, not a finished program:`,
    "//! every instruction refuses to run until you write what it does. Review it all before you use it.",
    ...notes.map((n) => `//!\n//! ${n}`),
    "#![dialect(Rust)]",
    '#![targets("x86_64-linux")]',
    `use rat_sdk::{${[space ? "anchor::{self, AnchorState}" : "anchor", "anchor_instructions", "Input", ...names].sort((a, b) => (a.toLowerCase() < b.toLowerCase() ? -1 : 1)).join(", ")}};`,
    "",
    "/// What an instruction returns until you have written it.",
    "const NOT_PORTED: u64 = 9999;",
    "",
    ...layouts.flatMap((l) => [l, ""]),
    "anchor_instructions! {",
    ...list,
    "}",
    "",
    functions.join("\n\n"),
    "",
  ].join("\n");
  return { name: program.name, id: program.id, code, notes, ...count };
}
