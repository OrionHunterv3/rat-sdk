// Turns a small function in JavaScript, TypeScript, Python, Rust or Rattle into Solana assembly for the pit, and back into any of them.
// The function gives each way a score. The snake goes the free way with the most points, and straight on if two are the same.
export const LANGS = { js: "JavaScript", ts: "TypeScript", py: "Python", rs: "Rust", rt: "Rattle" };
/** What a function can look at: where the byte is, whether it's one for each way, and what it means. */
export const SEES = {
  "way.cheese": [3, 1, "steps from there to the cheese, 255 if there is none"], "way.room": [6, 1, "free cells around it, 0 to 3"], "way.foe": [20, 1, "steps from there to the other head"], "way.wall": [23, 1, "steps from there to the nearest wall"],
  "me.long": [11, 0, "how long you are"], "foe.long": [14, 0, "how long the other one is"], "game.turn": [17, 0, "the turn, 0 to 111"], "game.closing": [18, 0, "turns until the walls move, 255 if they’re done"],
};
const fail = (line, why) => { throw Object.assign(Error(`line ${line}: ${why}`), { line }) };

// ---- reading ----
function words(text, lang) {
  const out = [], put = (t, line, kind = "op") => out.push({ t, line, kind }), py = lang === "py", deep = [0]; let round = 0;
  if (!py) text = text.replace(/\/\*[\s\S]*?\*\//g, c => c.replace(/[^\n]/g, " "));
  text.split("\n").forEach((raw, i) => {
    const line = i + 1, l = raw.replace(py ? /#.*$/ : /\/\/.*$/, ""); if (!l.trim()) return;
    if (py && !round) { if (/^ *\t/.test(l)) fail(line, "use spaces, not tabs"); const n = l.match(/^ */)[0].length; if (n > deep.at(-1)) { deep.push(n); put("{", line, "in") } while (n < deep.at(-1)) { deep.pop(); put("}", line, "in") } if (n !== deep.at(-1)) fail(line, "these spaces don’t line up") }
    const re = /\s*(?:(\d[\d_]*(?:\.\d+)?)|([A-Za-z_]\w*)|(===|!==|==|!=|<=|>=|&&|\|\||->|=>|\+=|-=|\*=|[-+*/%<>=!(){},.;:?&|^]))/y; let at = 0;
    while (l.slice(at).trim()) { re.lastIndex = at; const m = re.exec(l); if (!m) fail(line, `I can’t read ${l.slice(at).trim()[0]}`); at = re.lastIndex; if (m[1]) { if (m[1].includes(".")) fail(line, "only whole numbers"); put(Number(m[1].replaceAll("_", "")), line, "num") } else if (m[2]) put(m[2], line, "name"); else { if (m[3] === "(") round++; if (m[3] === ")") round--; put(m[3], line) } }
    if (py && !round) put(";", line, "end");
  });
  if (py) while (deep.length > 1) { deep.pop(); put("}", out.at(-1)?.line ?? 1, "in") }
  put("the end", out.at(-1)?.line ?? 1, "eof"); return out;
}
export function parse(text, lang) {
  const w = words(text, lang), py = lang === "py", rusty = lang === "rs" || lang === "rt"; let i = 0, vars = [new Map()];
  const is = t => w[i].t === t && w[i].kind !== "num", no = why => fail(w[i].line, why ?? `I didn’t expect ${w[i].t === ";" ? "the line to end" : w[i].t} here`), eat = t => is(t) && (i++, true), need = t => eat(t) || no(`${t === "{" && py ? "a deeper line" : t} is missing before ${w[i].t}`);
  const name = () => w[i].kind === "name" ? w[i++].t : no(), known = n => vars.findLast(v => v.has(n))?.get(n);
  const JS = lang === "js" || lang === "ts";
  // The start: only the names are needed, so types are skipped.
  if (lang === "ts" || JS) eat("export"); if (rusty) eat("pub");
  need(py ? "def" : rusty ? "fn" : "function"); if (name() !== "score") fail(w[0].line, "the function has to be called score");
  need("("); let round = 1; while (round) { if (w[i].kind === "eof") no("the ) is missing"); if (is("(")) round++; if (is(")")) round--; i++ }
  while (!is("{") && !(py && is(":"))) { if (w[i].kind === "eof") no("the function’s body is missing"); i++ }
  function atom() {
    const line = w[i].line;
    if (w[i].kind === "num") { const n = w[i++].t; if (n > 1e6) fail(line, "numbers can go up to 1,000,000"); return { k: "num", n } }
    if (eat("(")) { const e = expr(); need(")"); return e }
    if (eat("-")) { const e = after(atom()); return e.k === "num" ? { k: "num", n: -e.n } : { k: "bin", op: "-", a: { k: "num", n: 0 }, b: e } }
    if (is("!") || py && is("not")) { i++; return { k: "not", a: py ? compare() : after(atom()) } }
    if (rusty && eat("if")) { const c = expr(); need("{"); const a = expr(); need("}"); if (!eat("else")) no("this if needs an else"); if (is("if")) return { k: "pick", c, a, b: atom() }; need("{"); const b = expr(); need("}"); return { k: "pick", c, a, b } }
    let n = name(); if (JS && n === "Math") { need("."); n = name() }
    if (["abs", "min", "max"].includes(n) && is("(")) { i++; const a = expr(); let b; if (n !== "abs") { need(","); b = expr() } need(")"); return { k: n, a, b } }
    if (["way", "me", "foe", "game"].includes(n) && is(".")) { i++; const f = `${n}.${name()}`; if (!SEES[f]) fail(line, `there’s no ${f}. You can use ${Object.keys(SEES).join(", ")}`); return { k: "see", f } }
    const v = known(n); if (!v) fail(line, `I don’t know ${n}`); return { k: "var", v };
  }
  function after(e) { for (;;) { if (rusty && eat("as")) { name(); continue } if (rusty && is(".")) { i++; const n = name(); if (!["abs", "min", "max"].includes(n)) no(`I don’t know .${n}()`); need("("); const b = n === "abs" ? undefined : expr(); need(")"); e = { k: n, a: e, b }; continue } return e } }
  const chain = (next, ops) => () => { let e = next(); while (w[i].kind === "op" && ops.includes(w[i].t)) { const op = w[i++].t; e = { k: "bin", op, a: e, b: next() } } return e };
  const times = () => { const e = chain(() => after(atom()), ["*"])(); if (is("/") || is("%")) no("Solana’s snakes can’t divide here. Multiply the other side"); return e }, sum = chain(times, ["+", "-"]);
  function compare() { const a = sum(), op = w[i].t; if (w[i].kind === "op" && ["<", ">", "<=", ">=", "==", "!=", "===", "!=="].includes(op)) { i++; return { k: "cmp", op: op.slice(0, 2).replace(/^([<>])$/, "$1"), a, b: sum() } } return a }
  const both = () => { let e = compare(); while (eat("&&") || py && eat("and")) e = { k: "and", a: e, b: compare() }; return e }, either = () => { let e = both(); while (eat("||") || py && eat("or")) e = { k: "or", a: e, b: both() }; return e };
  function expr() { const e = either(); if (JS && eat("?")) { const a = expr(); need(":"); return { k: "pick", c: e, a, b: expr() } } if (py && eat("if")) { const c = either(); if (!eat("else")) no("this if needs an else"); return { k: "pick", c, a: e, b: expr() } } return e }
  function block() { if (py) { need(":"); eat(";") } need("{"); vars.push(new Map()); const out = []; while (!is("}")) { if (w[i].kind === "eof") no("a } is missing"); if (eat(";")) continue; out.push(...line_()) } i++; vars.pop(); return out }
  const body = () => { if (JS && !is("{")) return line_(); return block() };
  function when() { const c = expr(), a = body(); while (eat(";") && !is("else") && !(py && is("elif"))) { i--; break } if (py && eat("elif")) return [{ k: "if", c, a, b: when() }]; if (eat("else")) return [{ k: "if", c, a, b: eat("if") ? when() : body() }]; return [{ k: "if", c, a, b: [] }] }
  function line_() {
    const line = w[i].line, end = () => { if (!is("}")) { if (!eat(";") && !JS) no(); } };
    if (eat("return")) { const e = expr(); end(); return [{ k: "return", e, line }] }
    if (eat("if")) { const s = when(); return s }
    if (["for", "while", "loop"].includes(w[i].t)) no("there are no loops here. The pit asks about each way by itself");
    if (JS && (is("let") || is("const") || is("var")) || rusty && is("let")) { i++; eat("mut"); const n = name(); if (eat(":")) name(); need("="); const e = expr(), v = { n }; vars.at(-1).set(n, v); end(); return [{ k: "let", v, e, line }] }
    if (w[i].kind === "name" && ["=", "+=", "-=", "*="].includes(w[i + 1].t)) { const n = name(), op = w[i++].t, e = expr(); let v = known(n), fresh = false; if (!v) { if (!py) fail(line, `${n} isn’t made yet`); v = { n }; vars[1].set(n, v); fresh = true; if (op !== "=") fail(line, `${n} has no value yet`) } end(); return [{ k: fresh ? "let" : "set", v, e: op === "=" ? e : { k: "bin", op: op[0], a: { k: "var", v }, b: e }, line, op }] }
    if (rusty) { const e = expr(); if (is("}")) return [{ k: "return", e, line }]; no("this line doesn’t do anything") }
    no();
  }
  const out = block(); while (eat(";")); if (w[i].kind !== "eof") no("only the score function goes here"); if (!ends(out)) fail(w[i].line, "it has to end by returning a number"); return out;
}
const ends = b => b.some(s => s.k === "return" || s.k === "if" && ends(s.a) && ends(s.b));

// ---- into assembly ----
export function compile(body) {
  const out = [], pool = ["r2", "r3", "r4", "r5", "r8"], used = new Set(); let label = 0, line = 1; const at = new Map();
  const put = s => out.push(s), take = () => { const r = pool.find(r => !used.has(r)); if (!r) fail(line, "too many values at the same time. Use fewer variables, or shorter sums"); used.add(r); return r }, drop = r => used.delete(r), fresh = () => `l${label++}`;
  // Solana's jumps compare numbers without a sign, so it has to know what can be below zero.
  const minus = new Set(), below = e => e.k === "num" ? e.n < 0 : e.k === "see" || e.k === "abs" ? false : e.k === "var" ? minus.has(e.v) : e.k === "bin" ? e.op === "-" || below(e.a) || below(e.b) : e.k === "pick" || e.k === "min" ? below(e.a) || below(e.b) : e.k === "max" ? below(e.a) && below(e.b) : false;
  const all = b => b.flatMap(s => s.k === "if" ? [...all(s.a), ...all(s.b)] : [s]); for (let n = -1; n !== minus.size;) { n = minus.size; for (const s of all(body)) if (s.v && below(s.e)) minus.add(s.v) }
  const logic = e => ["cmp", "and", "or", "not"].includes(e.k), number = e => { if (logic(e)) fail(line, "this is true or false, and a number has to go here"); return e };
  const small = e => e.k === "num";
  /** Puts the value in `r`, which nothing else uses. */
  function into(e, r) {
    number(e);
    if (e.k === "num") return put(`mov64 ${r}, ${e.n}`);
    if (e.k === "see") { const [o, each] = SEES[e.f]; return put(`ldxb ${r}, [${each ? "r6" : "r1"} + ${o}]`) }
    if (e.k === "var") return put(`mov64 ${r}, ${at.get(e.v)}`);
    if (e.k === "bin") { let { op, a, b } = e; if (small(a) && !small(b) && op !== "-") [a, b] = [b, a]; if (small(a) && small(b)) return put(`mov64 ${r}, ${op === "+" ? a.n + b.n : op === "-" ? a.n - b.n : a.n * b.n}`); into(a, r); const o = { "+": "add64", "-": "sub64", "*": "mul64" }[op]; number(b); if (small(b)) return put(`${o} ${r}, ${b.n}`); if (b.k === "var") return put(`${o} ${r}, ${at.get(b.v)}`); const t = take(); into(b, t); put(`${o} ${r}, ${t}`); return drop(t) }
    const done = fresh();
    if (e.k === "pick") { const no = fresh(); unless(e.c, no); into(e.a, r); put(`ja ${done}`); put(`${no}:`); into(e.b, r); return put(`${done}:`) }
    if (e.k === "abs") { into(e.a, r); if (below(e.a)) { const t = take(); put(`mov64 ${t}, ${r}`); put(`rsh64 ${t}, 63`); put(`jeq ${t}, 0, ${done}`); put(`mov64 ${t}, 0`); put(`sub64 ${t}, ${r}`); put(`mov64 ${r}, ${t}`); drop(t); put(`${done}:`) } return }
    into(e.a, r); const t = take(); into(e.b, t); const s = below(e.a) || below(e.b); if (s) { put(`add64 ${r}, r9`); put(`add64 ${t}, r9`) } put(`${e.k === "min" ? "jle" : "jge"} ${r}, ${t}, ${done}`); put(`mov64 ${r}, ${t}`); put(`${done}:`); if (s) put(`add64 ${r}, r9`); drop(t);
  }
  /** Goes to `no` unless the question is true. */
  function unless(e, no) {
    if (e.k === "and") { unless(e.a, no); return unless(e.b, no) }
    if (e.k === "or") { const yes = fresh(); when(e.a, yes); unless(e.b, no); return put(`${yes}:`) }
    if (e.k === "not") return when(e.a, no);
    if (e.k !== "cmp") fail(line, "ask something here, like way.room > 1"); jump(e, { "<": ">=", ">": "<=", "<=": ">", ">=": "<", "==": "!=", "!=": "==" }[e.op], no);
  }
  function when(e, yes) {
    if (e.k === "or") { when(e.a, yes); return when(e.b, yes) }
    if (e.k === "and") { const no = fresh(); unless(e.a, no); when(e.b, yes); return put(`${no}:`) }
    if (e.k === "not") return unless(e.a, yes);
    if (e.k !== "cmp") fail(line, "ask something here, like way.room > 1"); jump(e, e.op, yes);
  }
  function jump({ a, b }, op, to) {
    if (small(a) && !small(b)) { [a, b] = [b, a]; op = { "<": ">", ">": "<", "<=": ">=", ">=": "<=" }[op] ?? op } number(a); number(b);
    const j = { "<": "jlt", ">": "jgt", "<=": "jle", ">=": "jge", "==": "jeq", "!=": "jne" }[op], s = !/[=!]=/.test(op) && (below(a) || below(b)) , plain = a.k === "var" && !s, r = plain ? at.get(a.v) : take(); if (!plain) into(a, r);
    if (small(b) && !s) put(`${j} ${r}, ${b.n}, ${to}`); else if (b.k === "var" && !s) put(`${j} ${r}, ${at.get(b.v)}, ${to}`); else { const t = take(); into(b, t); if (s) { put(`add64 ${r}, r9`); put(`add64 ${t}, r9`) } put(`${j} ${r}, ${t}, ${to}`); drop(t) } if (!plain) drop(r);
  }
  function run(b) {
    const mine = [];
    for (const s of b) {
      line = s.line ?? line;
      if (s.k === "let") { const r = take(); into(s.e, r); at.set(s.v, r); mine.push(r) }
      else if (s.k === "set") { const r = at.get(s.v), e = s.e; if (e.k === "bin" && e.a.k === "var" && e.a.v === s.v) { number(e.b); const o = { "+": "add64", "-": "sub64", "*": "mul64" }[e.op]; if (small(e.b)) put(`${o} ${r}, ${e.b.n}`); else if (e.b.k === "var") put(`${o} ${r}, ${at.get(e.b.v)}`); else { const t = take(); into(e.b, t); put(`${o} ${r}, ${t}`); drop(t) } } else { const t = take(); into(e, t); put(`mov64 ${r}, ${t}`); drop(t) } }
      else if (s.k === "return") { const e = number(s.e), r = e.k === "var" ? at.get(e.v) : take(); if (e.k !== "var") { into(e, r); drop(r) } if (r !== "r2") put(`mov64 r2, ${r}`); put("ja scored"); break }
      else { const no = fresh(); unless(s.c, no); run(s.a); if (s.b.length) { const done = fresh(); if (!ends(s.a)) put(`ja ${done}`); put(`${no}:`); run(s.b); put(`${done}:`) } else put(`${no}:`); if (ends([s])) break }
    }
    mine.forEach(drop);
  }
  for (const s of ["mov64 r0, 1            ; the answer, straight on for now", "mov64 r7, 0            ; the best score so far", "mov64 r9, 1", "lsh64 r9, 63           ; so that scores below 0 compare well", "mov64 r6, r1", "add64 r6, 1            ; look straight on first", "look:", "ldxb r2, [r6 + 0]      ; is this way free?", "jeq r2, 0, next"]) put(s);
  run(body); if (out.at(-1) === "ja scored") out.pop();
  for (const s of ["scored:", "add64 r2, r9", "jle r2, r7, next", "mov64 r7, r2           ; the best one yet", "mov64 r0, r6", "sub64 r0, r1", "next:", "mov64 r2, r6", "sub64 r2, r1", "mov64 r6, r1", "jeq r2, 1, look         ; then left", "add64 r6, 2            ; then right", "jeq r2, 0, look", "exit"]) put(s);
  // A jump to the next line does nothing.
  return out.filter((s, i) => !(s.startsWith("ja ") && (() => { for (let j = i + 1; out[j]?.endsWith(":"); j++) if (out[j] === s.slice(3) + ":") return true })())).map(s => s.endsWith(":") ? s : "  " + s).join("\n") + "\n";
}

// ---- into any of the languages ----
export function print(body, lang) {
  const py = lang === "py", rusty = lang === "rs" || lang === "rt", ts = lang === "ts", pad = n => " ".repeat(n * (py || rusty ? 4 : 2)), rank = { or: 1, and: 2, not: 3, cmp: 4, "+": 5, "-": 5, "*": 6 };
  const changed = new Set(), scan = b => b.forEach(s => { if (s.k === "set") changed.add(s.v); if (s.k === "if") { scan(s.a); scan(s.b) } }); scan(body);
  const say = (e, over = 0) => { let s, r = 9; switch (e.k) {
    case "num": s = `${e.n}`; if (e.n < 0) r = 5; break; case "see": s = e.f; break; case "var": s = e.v.n; break;
    case "bin": r = rank[e.op]; s = `${say(e.a, r)} ${e.op} ${say(e.b, r + 1)}`; break; case "cmp": r = 4; s = `${say(e.a, 5)} ${lang === "js" || ts ? e.op.replace(/^([=!])=$/, "$1==") : e.op} ${say(e.b, 5)}`; break;
    case "and": case "or": r = rank[e.k]; s = `${say(e.a, r)} ${py ? e.k : e.k === "and" ? "&&" : "||"} ${say(e.b, r + 1)}`; break; case "not": r = py ? 3 : 8; s = py ? `not ${say(e.a, 4)}` : `!${say(e.a, 9)}`; break;
    case "pick": r = 0; s = rusty ? `if ${say(e.c)} { ${say(e.a)} } else { ${say(e.b)} }` : py ? `${say(e.a, 1)} if ${say(e.c, 1)} else ${say(e.b)}` : `${say(e.c, 1)} ? ${say(e.a)} : ${say(e.b)}`; if (rusty) over = Math.max(over, 0); break;
    default: s = rusty ? `${say(e.a, 9)}.${e.k}(${e.b ? say(e.b) : ""})` : `${py ? "" : "Math."}${e.k}(${say(e.a)}${e.b ? ", " + say(e.b) : ""})` } return r < over ? `(${s})` : s };
  const semi = py ? "" : ";", go = (b, n) => b.flatMap((s, i) => {
    const p = pad(n), note = s.note ? `${p}${py ? "#" : "//"} ${s.note}\n` : "";
    if (s.k === "let") return [note + p + (py ? "" : rusty ? `let ${changed.has(s.v) ? "mut " : ""}` : changed.has(s.v) ? "let " : "const ") + s.v.n + (rusty ? ": i64" : "") + ` = ${say(s.e)}${semi}`];
    if (s.k === "set") { const e = s.e, own = e.k === "bin" && e.a.k === "var" && e.a.v === s.v; return [note + p + (own ? `${s.v.n} ${e.op}= ${say(e.b)}` : `${s.v.n} = ${say(e)}`) + semi] }
    if (s.k === "return") return [note + p + (rusty && n === 1 && i === b.length - 1 ? say(s.e) : `return ${say(s.e)}${semi}`)];
    const c = say(s.c), head = py ? `if ${c}:` : rusty ? `if ${c} {` : `if (${c}) {`, lines = [note + p + head, ...go(s.a, n + 1)]; if (s.b.length) lines.push(p + (py ? "else:" : "} else {"), ...go(s.b, n + 1)); if (!py) lines.push(p + "}"); return lines });
  const head = { js: "function score(way, me, foe, game) {", ts: "function score(way: Way, me: Me, foe: Foe, game: Game): number {", py: "def score(way, me, foe, game):", rs: "fn score(way: &Way, me: &Me, foe: &Foe, game: &Game) -> i64 {", rt: "pub fn score(way: &Way, me: &Me, foe: &Foe, game: &Game) -> i64 {" }[lang];
  return `${py ? "#" : "//"} Points for one way. The most wins.\n${head}\n${go(body, 1).join("\n")}\n${py ? "" : "}\n"}`;
}

// ---- building blocks ----
const see = f => ({ k: "see", f }), num = n => ({ k: "num", n }), cmp = (a, op, b) => ({ k: "cmp", a: see(a), op, b: typeof b === "number" ? num(b) : see(b) });
export const WHEN = { always: ["always", null], longer: ["when I’m longer", cmp("me.long", ">", "foe.long")], shorter: ["when I’m not longer", cmp("me.long", "<=", "foe.long")], close: ["when the other one is close", cmp("way.foe", "<", 5)], far: ["when the other one is far", cmp("way.foe", ">", 8)], closing: ["when the walls are about to move", cmp("game.closing", "<", 6)], late: ["late in the fight", cmp("game.turn", ">", 60)] };
export const DO = { cheese: ["go for the cheese", "way.cheese", "-="], room: ["keep room around me", "way.room", "+="], walls: ["stay off the walls", "way.wall", "+="], hunt: ["hunt the other one", "way.foe", "-="], flee: ["keep away from it", "way.foe", "+="] };
/** Rules like { when: "always", what: "cheese", much: 3 }. */
export function build(rules) {
  const v = { n: "points" }, me = { k: "var", v };
  return [{ k: "let", v, e: num(0) }, ...rules.map(({ when, what, much }) => { const [say, f, op] = DO[what], e = much === 1 ? see(f) : { k: "bin", op: "*", a: see(f), b: num(much) }, s = { k: "set", v, e: { k: "bin", op: op[0], a: me, b: e } }, c = WHEN[when][1], note = `${say}${c ? " " + WHEN[when][0] : ""}`.replaceAll("’", "'"); return c ? { k: "if", c, a: [s], b: [], note } : { ...s, note } }), { k: "return", e: me }];
}
