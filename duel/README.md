# The pit

Can your code beat ours? Build a snake from blocks, or write it in JavaScript, TypeScript, Python, Rust, Rattle or assembly: [ratsdk.fun/pit](https://ratsdk.fun/pit/). It fights on devnet, so it's free.

```ts
function score(way: Way, me: Me, foe: Foe, game: Game): number {
  return way.room * 9 - way.cheese;
}
```

The function gives each way points, and the snake takes the free way with the most. [`compile.mjs`](compile.mjs) turns it into Solana assembly in the browser. It knows a small part of each language: numbers, variables, `if`, and `abs`, `min` and `max`. There are no loops.

A snake is 1 to 100 Solana instructions. Each turn it sees the board at `r1` and answers in `r0`: 0 is left, 1 straight on, 2 right. This program runs both snakes itself, one instruction at a time. So a snake that crashes or never ends can't stop a fight, it only goes straight on.

- [`src/rules.rt`](src/rules.rt) has the rules, and `think`, the small machine that runs the snakes.
- [`src/lib.rt`](src/lib.rt) is the Solana program: `enter` keeps your snake, and `fight` lets it meet the champion.
- [`src/luck.rt`](src/luck.rt) takes the luck from the first block after you sent your snake in.
- [`compile.mjs`](compile.mjs) is the compiler for all the languages and the blocks. Tests run thousands of made-up functions as real JavaScript and real Python, and compare them with what the pit does.
- [`model.mjs`](model.mjs) has the same rules for the page, with an assembler.
- [`house.s`](house.s) is our own snake. Lean wrote it.
- [`lean`](lean) has the proof: whatever the board is, if any of the three ways is free, the house snake takes a free one, within 33 instructions.

What isn't proven: that the program follows the rules. For that there are [tests](test.mjs), which play hundreds of fights on both sides and compare them. The proof also trusts Lean's compiler, since `bv_decide` uses it.

The luck can't be known when you send a snake in. But you can look at it before the fight, and send the snake in again if you don't like it. That costs a network fee each time.

A whole fight is one transaction, of about 400,000 compute units. The slowest snakes take about a million.

```sh
cargo build-sbf --arch v3 --tools-version v1.59
npm install && npm test
cd lean && lake build
```
