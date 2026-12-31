// The rules of the pit, the same as src/rules.rt: two snakes, and the machine that runs their Solana instructions.
export const CODE = 100, BANK = 10_000, TURNS = 112, CALM = 40, CLOSE = 12, HUNGRY = 24, LONGEST = 60, SEEN = 288;
const WALL = 255, STEP = [240, 1, 16, 255], M = (1n << 64n) - 1n, VIEW = 0x400000000n, OWN = 0x200000f00n;
const apart = (a, b) => Math.abs((a >> 4) - (b >> 4)) + Math.abs((a & 15) - (b & 15));

/** Runs one snake on what it sees. `trace` gets every instruction that runs. */
export function think(s, seen, trace) {
  const r = Array(16).fill(0n), own = new Uint8Array(256); r[1] = VIEW; r[10] = 0x200001000n;
  let pc = 0, answer = 1;
  while (s.bank && pc >= 0 && pc < s.code.length) {
    s.bank--; const w = s.code[pc]; trace?.(pc, r); pc++;
    const op = w.op, d = w.dst, from = r[w.src], to = r[d], by = op & 8 ? from : w.imm;
    if ((op & 7) === 7) {
      if (d > 9) break;
      let v; switch (op & 0xf0) { case 0: v = to + by; break; case 0x10: v = to - by; break; case 0x20: v = to * by; break; case 0x40: v = to | by; break; case 0x50: v = to & by; break; case 0x60: v = to << (by & 63n); break; case 0x70: v = to >> (by & 63n); break; case 0xa0: v = to ^ by; break; case 0xb0: v = by; break }
      if (v === undefined) break; r[d] = v & M;
    } else if ((op & 7) === 5) {
      let j; switch (op & 0xf0) { case 0: j = true; break; case 0x10: j = to === by; break; case 0x20: j = to > by; break; case 0x30: j = to >= by; break; case 0x40: j = (to & by) !== 0n; break; case 0x50: j = to !== by; break; case 0xa0: j = to < by; break; case 0xb0: j = to <= by; break }
      if (j === undefined) { if (op === 0x95 && r[0] <= 2n) answer = Number(r[0]); break }
      if (j) pc += w.off;
    } else if (op === 0x71 && d < 10) {
      const at = from + BigInt(w.off) & M, i = at - VIEW & M, j = at - OWN & M;
      if (i < 288n) r[d] = BigInt(seen[Number(i)]); else if (j < 256n) r[d] = BigInt(own[Number(j)]); else break;
    } else if (op === 0x73) { const j = to + BigInt(w.off) - OWN & M; if (j >= 256n) break; own[Number(j)] = Number(from & 255n) } else break;
  }
  return answer;
}
export function decode(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.length), out = [];
  for (let i = 0; i + 8 <= bytes.length && out.length < CODE; i += 8) out.push({ op: v.getUint8(i), dst: v.getUint8(i + 1) & 15, src: v.getUint8(i + 1) >> 4, off: v.getInt16(i + 2, true), imm: BigInt.asUintN(64, BigInt(v.getInt32(i + 4, true))) });
  return out;
}
const snake = (code, at, way) => ({ code: decode(code), bank: BANK, body: [at, at + STEP[way] & 255, at + 2 * STEP[way] & 255], way, since: 0, ate: 0 });
export function begin(a, b, luck) {
  const g = { s: [snake(a, 129, 1), snake(b, 142, 3)], seen: new Uint8Array(SEEN), luck: (luck | 1) >>> 0, cheese: 0, turn: 0, wall: 0, next: CALM, winner: null };
  for (let i = 0; i < 256; i++) if (i < 16 || i >= 240 || !(i & 15) || (i & 15) === 15) g.seen[32 + i] = WALL;
  g.s.forEach((s, i) => { for (const c of s.body) g.seen[32 + c] = i + 1 }); return g;
}
/** One turn. `ask` answers for the snakes: by default their own instructions do. */
export function move(g, ask = (s, seen) => think(s, seen)) {
  const { s, seen } = g;
  if (g.turn === g.next && g.wall < 5) { const lo = ++g.wall, hi = 15 - lo; g.next += CLOSE; for (let c = lo; c <= hi; c++) for (const x of [lo << 4 | c, hi << 4 | c, c << 4 | lo, c << 4 | hi]) seen[32 + x] = WALL }
  if (!g.cheese || seen[32 + g.cheese] === WALL) {
    g.cheese = 0; const lo = g.wall + 2, wide = 12 - 2 * g.wall;
    for (let n = 8; n && !g.cheese; n--) { let x = g.luck; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; g.luck = x >>> 0; const at = lo + ((g.luck >>> 8 & 255) * wide >> 8) << 4 | lo + ((g.luck >>> 16 & 255) * wide >> 8); if (!seen[32 + at]) g.cheese = at }
  }
  const to = s.map((me, i) => {
    const at = me.body.at(-1), foe = s[1 - i];
    for (let t = 0; t < 3; t++) {
      const cell = at + STEP[me.way + t + 3 & 3] & 255, free = !seen[32 + cell]; seen[t] = +free; seen[3 + t] = free && g.cheese ? apart(cell, g.cheese) : 255;
      const row = cell >> 4, col = cell & 15; seen[20 + t] = free ? apart(cell, foe.body.at(-1)) : 255; seen[23 + t] = free ? Math.min(row, 15 - row, col, 15 - col) - g.wall : 0;
      seen[6 + t] = free ? STEP.reduce((n, d) => n + !seen[32 + (cell + d & 255)], 0) : 0;
    }
    [at, me.way, me.body.length, foe.body.at(-1), foe.way, foe.body.length, g.cheese, g.wall, g.turn, g.wall < 5 ? g.next - g.turn : 255, i + 1].forEach((x, k) => seen[9 + k] = x);
    me.way = me.way + ask(me, seen, i) + 3 & 3; return at + STEP[me.way] & 255;
  });
  s.forEach((me, i) => {
    let less = 1;
    if (g.cheese && to[i] === g.cheese) { me.ate++; me.since = 0; if (me.body.length < LONGEST) less = 0 } else if (++me.since === HUNGRY) { me.since = 0; if (me.body.length > 2) less = 2 }
    while (less--) { const c = 32 + me.body.shift(); if (seen[c] !== WALL) seen[c] = 0 }
  });
  const out = to.map(c => seen[32 + c] !== 0);
  s.forEach((me, i) => { if (!out[i]) { me.body.push(to[i]); seen[32 + to[i]] = i + 1; if (to[i] === g.cheese) g.cheese = 0 } });
  g.turn++; g.out = out; const [a, b] = s.map(x => x.body.length);
  if (out[0] !== out[1]) g.winner = +out[0]; else if (out[0] || g.turn === TURNS) g.winner = a > b ? 0 : b > a ? 1 : 2;
  return g;
}
export function fight(a, b, luck) { const g = begin(a, b, luck); while (g.winner === null) move(g); return g }

const MATH = { add64: 0, sub64: 0x10, mul64: 0x20, or64: 0x40, and64: 0x50, lsh64: 0x60, rsh64: 0x70, xor64: 0xa0, mov64: 0xb0 }, JUMP = { jeq: 0x10, jgt: 0x20, jge: 0x30, jset: 0x40, jne: 0x50, jlt: 0xa0, jle: 0xb0 };
/** Turns Solana assembly into bytes. Throws with the line's number if it can't. */
export function assemble(text) {
  const names = {}, lines = []; let n = 0;
  text.split("\n").forEach((raw, i) => { let l = raw.replace(/(;|\/\/|#).*$/, "").trim(); const m = l.match(/^([a-z_][\w]*):\s*/i); if (m) { if (m[1] in names) throw Error(`line ${i + 1}: ${m[1]} is there twice`); names[m[1]] = n; l = l.slice(m[0].length) } if (l) { lines.push([i + 1, l]); n++ } });
  if (!n) throw Error("there are no instructions"); if (n > CODE) throw Error(`${n} instructions, and ${CODE} is the most`);
  const out = new Uint8Array(n * 8), v = new DataView(out.buffer);
  lines.forEach(([at, l], i) => {
    const no = why => { throw Error(`line ${at}: ${why}`) }, [, op, rest] = l.match(/^(\w+)\s*(.*)$/) ?? no("this isn't an instruction"), a = rest ? rest.split(",").map(x => x.trim()) : [];
    const reg = x => /^r(\d|10)$/.test(x ?? "") ? +x.slice(1) : no(`${x ?? "nothing"} isn't a register`), num = x => /^-?(0x[\da-f]+|\d+)$/i.test(x ?? "") ? (x[0] === "-" ? -Number(x.slice(1)) : Number(x)) : no(`${x ?? "nothing"} isn't a number`);
    const need = k => a.length === k || no(`${op} takes ${k} of them, with commas between`), put = (o, d, s, off, imm) => { if (off < -32768 || off > 32767 || imm < -(2 ** 31) || imm >= 2 ** 31) no("that number is too big"); v.setUint8(i * 8, o); v.setUint8(i * 8 + 1, d | s << 4); v.setInt16(i * 8 + 2, off, true); v.setInt32(i * 8 + 4, imm, true) };
    const place = x => /^[+-]\d+$/.test(x ?? "") ? +x : x in names ? names[x] - i - 1 : no(`there's no ${x}`), cell = x => { const m = (x ?? "").match(/^\[\s*(r\d+)\s*(?:([+-])\s*(\w+))?\s*\]$/) ?? no("write memory as [r1 + 4]"); return [reg(m[1]), m[3] ? (m[2] === "-" ? -1 : 1) * num(m[3]) : 0] };
    if (op in MATH) { need(2); const isReg = /^r/.test(a[1]); put(MATH[op] | 7 | (isReg ? 8 : 0), reg(a[0]), isReg ? reg(a[1]) : 0, 0, isReg ? 0 : num(a[1])) }
    else if (op in JUMP) { need(3); const isReg = /^r/.test(a[1]); put(JUMP[op] | 5 | (isReg ? 8 : 0), reg(a[0]), isReg ? reg(a[1]) : 0, place(a[2]), isReg ? 0 : num(a[1])) }
    else if (op === "ja") { need(1); put(5, 0, 0, place(a[0]), 0) } else if (op === "exit") { need(0); put(0x95, 0, 0, 0, 0) }
    else if (op === "ldxb") { need(2); const [s, o] = cell(a[1]); put(0x71, reg(a[0]), s, o, 0) } else if (op === "stxb") { need(2); const [d, o] = cell(a[0]); put(0x73, d, reg(a[1]), o, 0) }
    else no(`${op} isn't one of the pit's instructions`);
  });
  return out;
}
