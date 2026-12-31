# rat-sdk

Starts a Solana program written in Rattle with [rat-sdk](https://github.com/fwmu/rat-sdk), with its tests and a first proof.

```sh
npx rat-sdk new my-program
cd my-program
npm install
npm test
```

You get a vault for SOL that works, to try out and change. For your own idea, add `--blank` and start from one small instruction.

The rules are in `src/rules.rt`, with what must always be true written next to them. Push to GitHub, and Rattle's compiler proves them there, for every possible input. Break a rule, and the check turns red.

This package makes the starting files and the TypeScript client. The library itself is `rat-sdk` on crates.io. You need Node 20.18 or newer, Rust and the Solana CLI to build.

Experimental and unaudited. Don't use it with real funds.

## Make a safe with your own rules

```sh
npx rat-sdk new my-safe --with limit,heir
```

You get a whole safe for SOL that follows the rules you picked from the table below, with its tests and its proofs.

## Add a proven rule

Already have a project? Put a rule in it:

```sh
npx rat-sdk add limit
```

| Part | What it does |
| --- | --- |
| `limit` | only so much may leave in a day |
| `friends` | two of three people have to sign |
| `lock` | nothing leaves before a day you pick |
| `heir` | someone you pick gets it if you go quiet |

This puts the rule in your `src/rules.rt` with its promises, and shows the lines that call it. It becomes your code, and it's proven again on each push. The proof covers the rule. Your program still has to pass it the right facts, so test that. A safe made with `--with` shows how it all fits together.

## Change a program without breaking it

```sh
npx rat-sdk twin old.so new.so
```

This runs your own tests with both programs side by side. After each transaction, both must have accepted or refused it, with the same error, events and return data, and left every account that it names the same, byte for byte. If not, it shows the first difference.

Use it when you move a program from Anchor or Pinocchio, or make it faster. It works with any two builds of a Solana program, whatever they are written in, if the tests are in JavaScript or TypeScript and use [LiteSVM](https://github.com/LiteSVM/litesvm). It runs `npm test`. For another command, add it at the end: `-- bun test`.

It covers what your tests send, and nothing else. It isn't a proof.

## Put it on devnet

Put it on devnet with one command. You don't need SOL or a wallet:

```sh
npx rat-sdk deploy
```

[Draft](https://0tx.io/draft) lends the SOL, and anyone can see the program. It stays up for about a week. Run the command again to update it at the same address, as long as you keep `target/deploy/draft.json`, which holds the key to it. Don't share that file.

## Call it from TypeScript

```sh
npx rat-sdk client src/lib.rt client.ts
```

This writes a typed function for each instruction and a reader for each `state!`, to use with [`@solana/kit`](https://github.com/anza-xyz/kit). It needs two comment lines above each instruction:

```rust
/// accounts: [from: signer mut, to: mut, system]
/// data: [lamports: u64]
fn send(input: Input<3>) -> Result<(), u64> {
```

It refuses to run if the names, the number of accounts or the data differ from the code. It can't check `signer` and `mut`, so take care with those. It reads one file, and data that is always read in the same order.
