# Write a Solana program in Rattle with rat-sdk

You are helping someone build a Solana program. Read all of this first: rat-sdk is new, so what you remember about Solana, Anchor or Pinocchio code won't compile here. Use only the functions listed below.

The same guide for people: https://ratsdk.fun/learn/

## Start

Needs Node 20.18 or newer, Rust and the Solana CLI.

```sh
npx -y rat-sdk new NAME --blank   # small letters, digits and dashes
npx -y rat-sdk new NAME --with limit,heir   # or a whole safe for SOL: limit, friends, lock, heir
cd NAME
npm install
npm test                          # builds the program, then runs test.js in LiteSVM
npx rat-sdk add limit             # later: puts one of those rules in src/rules.rt, and prints how to call it
```

Without `--blank` you get a working SOL vault instead.

- `src/lib.rt`: the program. Accounts, data and moving money.
- `src/rules.rt`: the decisions, as plain functions with promises that Rattle proves.
- `test.js`: runs the built program.
- `prove.sh`: the proof. It only runs on x86-64 Linux with Bazel. Elsewhere, `.github/workflows/prove.yml` runs it on GitHub after a push.

## How to work

1. Ask what the program must never allow, and what must always work, if the user hasn't said.
2. Write those as `ensures` lines in `src/rules.rt`, then the function under them.
3. Write `src/lib.rt`. It collects facts, calls the rule, and does what the rule says. Keep it short.
4. In `test.js`, test each thing that should work, and each way that it shouldn't: the wrong person, no signature, too much, too early, twice. Check the exact error code. 0 is also an error, from Solana: "already in use".
5. Run `npm test` until it passes.
6. Tell the user what is proven, what is only tested, and what is neither.

## Rules

- Files end in `.rt` and keep `#![dialect(Rust)]` and `#![targets("x86_64-linux")]` at the top. The code is `no_std` Rust: no `String`, `Vec`, `format!` or `println!`.
- An instruction is `fn name(input: Input<N>) -> Result<(), u64>`. `N` is the exact number of accounts, and all must be different.
- The first byte of the data picks the instruction. Read the rest with `Args`, and always finish with `args.end()?`.
- The caller picks every account. Check who signed with `is_signer()`. Compare addresses with `same`. `load` and `load_mut` check that this program owns the account and what kind it holds.
- Use `checked_add`, `checked_sub` and `checked_mul` for money, and return an error if they fail.
- Return your own errors as `Err(refuse(CODE))`, with codes from 10 up.
- Keep the `/// accounts:` and `/// data:` lines above each instruction right. `npx rat-sdk client src/lib.rt client.ts` makes a TypeScript client from them.
- Never make a promise weaker, or delete it, to get a proof or a test to pass. Say that it fails, and why.
- Always promise something that must work too, like `never_stuck` below. Else a function that refuses everything keeps every promise.
- A proof covers a rule in `src/rules.rt`, not the whole program. Never call the program itself proven, safe or audited. Until `prove.sh` or the Prove check has passed, say that the rules aren't proven yet.
- rat-sdk is experimental and unaudited. Don't put a program on mainnet, and don't use real money.
- Ask before you push to GitHub, or run `npm run deploy`. That one puts the program on devnet, where anyone can see it.

## Promises

| Write | Meaning |
| --- | --- |
| `result` | what the function returns |
| `≡` | is equal to |
| `→` | if this, then that |
| `×` | and |
| `⊎` | or |
| `(left : _) → result ≡ Ok left → …` | whenever the answer is `Ok(left)` |
| `<` `≤` `+` | for `u64` |
| `<ℤ` `≤ℤ` `-ℤ` | for `i64` |

Each looks like `ensures name { … }`, between the signature and the body. Put `#[total]` above the function. Rules that only compare and add numbers are proven without help. Loops and slices need lemmas in `proofs.antt`: see https://github.com/fwmu/rat-sdk/tree/main/proofs

## A whole program

A jar for SOL that stays shut until a day its owner picked. It is built, tested and proven whenever it changes.

`src/rules.rt`:

```rust
{{jar/src/rules.rt}}
```

`src/lib.rt`:

```rust
{{jar/src/lib.rt}}
```

`test.js`. Change `my_program` to the name of the project, with `_` for each `-`:

```js
{{jar/test.js}}
```

## Everything you can call

`use rat_sdk::{instructions, refuse, same, state, state::State, system, sysvar, token, tokens, pda, log, Account, Address, Args, Input, I64, U32, U64};`

`Address` is `[u8; 32]`. An `Input<N>` has `accounts: [Account; N]`, `data: &[u8]` and `program: &Address`. `signers` is for addresses that this program controls: `&[&[b"seed", &[bump]]]`, or `&[]` if there are none.

```rust
{{API}}
```

## Error codes from rat-sdk

1 wrong number of accounts, 2 the same account twice, 3 another program owns the account, 4 the account holds something else or nothing yet, 5 bad data or no such instruction, 6 not a token account that can be used, 7 the rent couldn't be worked out, 8 too many seeds, 9 the coin has an extension that isn't allowed.

## More to read

- Swapping coins without trust: https://github.com/fwmu/rat-sdk/blob/main/escrow/src/lib.rt
- Limits, friends and heirs, proven: https://github.com/fwmu/rat-sdk/blob/main/proofs/piggy/src/lib.rt
- Moving an Anchor program: https://ratsdk.fun/port/
