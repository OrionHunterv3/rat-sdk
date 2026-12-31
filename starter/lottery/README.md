# my-program

A lottery that runs by itself, round after round, written in Rattle with [rat-sdk](https://github.com/fwmu/rat-sdk). [Play one](https://ratsdk.fun/lottery/) on Solana's test network.

You need Node 20.18 or newer, Rust and the [Solana CLI](https://solana.com/docs/intro/installation).

```sh
npm install
npm test             # builds it, and plays 1,300 rounds
npm run deploy       # puts it on devnet, with no SOL and no wallet
```

## How it works

| Who | Instruction | What it does |
| --- | --- | --- |
| Anyone | `open` | Makes a lottery: the ticket's price, the minutes, and the percent that you keep, up to 10 |
| Anyone | `buy` | Buys tickets. The first one of a round starts its clock |
| Anyone | `close` | Ends the sales when the time is up, and writes down the slot |
| Anyone | `draw` | Picks the winner and pays them in the same transaction. The next round starts |
| The maker | `take` | Takes what they kept |
| The maker | `shut` | Deletes the lottery, only while nobody has a ticket |

A round has 24 players. `SEATS` in `src/lib.rt` changes that, and more of them make the account bigger.

## The luck

`draw` uses the hash of the first block after the sales closed, so it doesn't exist while tickets are sold. Whoever makes that block could skip it if they don't like the hash. For prizes worth that trouble, use a VRF such as ORAO or Switchboard.

If nobody draws within 600 slots, about four minutes, Solana has forgotten the block. Then anyone can close the round again, and a new block decides. Someone who is the only one watching could wait for that, so run a small bot that draws right away.

## What is proven

The rules in `src/rules.rt`, for every possible input: the prize and what you keep add up to the whole pot, you keep a tenth at most, the winning ticket is one that was sold, and nobody buys after the time is up. Push to GitHub, and [Rattle](https://github.com/anthropics/rattle)'s compiler checks them. That `src/lib.rt` uses them right is tested, not proven.

## Before real money

This is experimental and nobody outside has audited it. In most countries a lottery with real money needs a licence. Get both an audit and a lawyer first.
