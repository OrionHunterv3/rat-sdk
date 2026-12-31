# The command line

`npx rat-sdk` makes the starting files and the TypeScript client. The library itself is [`rat-sdk` on crates.io](https://crates.io/crates/rat-sdk). You need Node 20.18 or newer, Rust and the Solana CLI.

## Start a program

```sh
npx rat-sdk new my-program
npx rat-sdk new my-program --blank
npx rat-sdk new my-safe --with limit,heir
```

The first makes a SOL vault to try out and change, and the second starts from one small instruction. The third makes a safe with the rules you pick. When you push any of them to GitHub, Rattle's compiler proves its rules, in the same file that ships.

## Add a proven rule

```sh
npx rat-sdk add limit
```

This adds the rule to `src/rules.rt` and prints how to call it. If a name or an error code is already taken, it changes nothing and says so.

| Rule | What it promises |
|---|---|
| `limit` | No more than so much leaves in a day |
| `friends` | Any two of three signers are enough, and one never is |
| `lock` | Nothing leaves before a day, and after it nothing is stuck |
| `heir` | One person can take it, only after the owner has been quiet for long enough |

The proof covers the rule. Giving it the right time, signers and addresses is up to your program.

## Change a program without breaking it

```sh
npx rat-sdk twin old.so new.so
```

This runs your own LiteSVM tests against two builds at once, such as one in Anchor and one in rat-sdk, and shows the first thing that they do differently. [How it helped us move hopSOL](https://ratsdk.fun/twin/). It covers what your tests send, and isn't a proof.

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
