// The rules of the run once more, written on their own to check the program against. The page plays with them.
export const NOTHING = 0, CHEESE = 1, TRAP = 2, CRATE = 3, LEVEL = 200, WORTH = 10, MOST = 3600;
export const next = (x) => { x ^= x << 7 & 0xffff; x ^= x >> 9; return (x ^ x << 8) & 0xffff; };
export function seedOf(player, day) {
  let x = 0xffff;
  for (const b of [...player, day & 255, day >> 8]) x = next(x ^ b);
  return x || 1;
}
/** The track. `row(i)` is what's on its three lanes, that many rows down. It can be asked for ahead. */
export class Track {
  constructor(seed) { this.numbers = seed; this.rows = Array.from({ length: 14 }, () => [0, 1, 0]); }
  row(i) {
    while (this.rows.length <= i) {
      const x = this.numbers = next(this.numbers), level = Math.floor(this.rows.length / LEVEL), others = [x >> 4 & 3, x >> 6 & 3].map((k) => [NOTHING, TRAP, CRATE, CRATE][k]);
      this.rows.push([0, 1, 2].map((lane) => lane === x % 3 ? (level && !(x >> 2 & 3) ? TRAP : NOTHING) : others.shift()));
      const cheese = x >> 9 & 3 ? (x >> 11) % 3 : -1;
      for (let n = 8 - Math.min(level, 3) + (x >> 8 & 1); n; n--) this.rows.push([0, 1, 2].map((lane) => lane === cheese ? CHEESE : NOTHING));
    }
    return this.rows[i];
  }
}
/** A run in progress. `step(move)` goes one row on, and says what stopped it, if anything did. */
export class Run {
  constructor(seed) { this.track = new Track(seed); this.lane = 1; this.air = 0; this.at = 0; this.cheese = 0; this.moves = []; }
  get score() { return this.at + this.cheese * WORTH; }
  can(move) { return !(move === 1 && this.lane === 0 || move === 2 && this.lane === 2 || move === 3 && this.air); }
  step(move) {
    if (!this.can(move)) return "tape";
    const lane = this.lane + [0, -1, 1, 0][move], air = move === 3 ? 2 : this.air, thing = this.track.row(this.at)[lane];
    if (thing === CRATE || thing === TRAP && !air) { this.lane = lane; return thing === CRATE ? "crate" : "trap"; }
    this.lane = lane; this.air = Math.max(0, air - 1); this.at++; this.moves.push(move); this.ate = thing === CHEESE; if (this.ate) this.cheese++;
    return null;
  }
}
export function tapeOf(moves) {
  const tape = new Uint8Array(1 + Math.ceil(moves.length / 4)); tape[0] = tape.length * 4 - 4 - moves.length;
  moves.forEach((m, i) => { tape[1 + (i >> 2)] |= m << i % 4 * 2; }); return tape;
}
export function movesOf(tape) { const all = []; for (const b of tape.slice(1)) for (let k = 0; k < 8; k += 2) all.push(b >> k & 3); return all.slice(0, all.length - tape[0]); }
/** The score of a tape, or why it isn't a run. */
export function replay(seed, tape) {
  if (tape.length < 2 || tape[0] > 3 || (tape.length - 1) * 4 - tape[0] > MOST) return "tape";
  const run = new Run(seed);
  for (const m of movesOf(tape)) { const why = run.step(m); if (why) return why; }
  return run.score;
}
/** Runs by itself, looking some rows ahead. `careless` is how often it does something else. */
export function robot(seed, most = MOST, careless = 0, random = Math.random) {
  const run = new Run(seed);
  while (run.at < most) {
    // From the back: the best that each lane and height can still do, for the next rows
    const AHEAD = 12, value = (i, lane, air) => i === AHEAD ? 0 : (memo[i * 9 + lane * 3 + air] ??= Math.max(...[0, 1, 2, 3].map((m) => go(i, lane, air, m)))), memo = [];
    const go = (i, lane, air, m) => {
      if (m === 1 && !lane || m === 2 && lane === 2 || m === 3 && air) return -1e9;
      const l = lane + [0, -1, 1, 0][m], a = m === 3 ? 2 : air, t = run.track.row(run.at + i)[l];
      return t === CRATE || t === TRAP && !a ? -1e6 + i : (t === CHEESE ? 10 : 0) - (m ? .1 : 0) + value(i + 1, l, Math.max(0, a - 1));
    };
    let move = [0, 1, 2, 3].map((m) => [go(0, run.lane, run.air, m), m]).sort((a, b) => b[0] - a[0])[0][1];
    if (random() < careless) move = Math.floor(random() * 4);
    if (run.can(move) && run.step(move)) break;
  }
  return { tape: tapeOf(run.moves), score: run.score, steps: run.at };
}
