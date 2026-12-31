# The pit

Write a snake in Solana assembly and send it in to fight the champion: [ratsdk.fun/pit](https://ratsdk.fun/pit/). It runs on devnet, so it's free.

A snake is 1 to 100 Solana instructions. Each turn it sees the board at `r1` and answers in `r0`: 0 is left, 1 straight on, 2 right. This program runs both snakes itself, one instruction at a time. So a snake that crashes or never ends can't stop a fight, it only goes straight on.

- [`src/rules.rt`](src/rules.rt) has the rules, and `think`, the small machine that runs the snakes.
- [`src/lib.rt`](src/lib.rt) is the Solana program: `enter` keeps your snake, and `fight` lets it meet the champion.
- [`src/luck.rt`](src/luck.rt) takes the luck from the first block after you sent your snake in.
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
