<div align="center">

<img src="assets/logo.svg" width="112" alt="rat-sdk logo: a white rat running on a red square">

# rat-sdk

**Solana programs in [Rattle](https://github.com/anthropics/rattle), with rules a machine has proven.**

[![check](https://github.com/fwmu/rat-sdk/actions/workflows/check.yml/badge.svg?branch=main)](https://github.com/fwmu/rat-sdk/actions/workflows/check.yml) [![crates.io](https://img.shields.io/crates/v/rat-sdk?color=e8432e&label=crates.io)](https://crates.io/crates/rat-sdk) [![npm](https://img.shields.io/npm/v/rat-sdk?color=e8432e&label=npm)](https://www.npmjs.com/package/rat-sdk) [![license](https://img.shields.io/badge/license-Apache--2.0-555)](LICENSE)

[Website](https://ratsdk.fun) · [Beginner's guide](https://ratsdk.fun/learn/) · [Proofs](docs/proofs.md) · [Benchmarks](docs/benchmarks.md) · [Changelog](CHANGELOG.md)

</div>

```sh
npx rat-sdk new my-program      # a working SOL vault, its tests and its first proof
cd my-program && npm install
npm test                        # builds it and runs it in LiteSVM
```

Push it to GitHub, and Rattle's compiler checks its rules there for every possible input. Break a rule, and the check turns red.

> [!WARNING]
> Experimental and unaudited. Some of it is proven and some is only tested, and [the docs say which is which](docs/proofs.md). Don't use it with real funds.

## Why

| | |
|---|---|
| **Proven** | You write what must always be true next to the code. A compiler checks it for every input, not only for the ones that you thought to test. |
| **Small** | The same vault is 1,872 bytes here and 118,120 in Anchor. More bytes lock up more SOL. [Weigh yours](https://ratsdk.fun/fat/). |
| **Fast** | It takes about as much compute as Pinocchio's fastest entrypoint, and a fraction of Anchor's. |
| **Strict** | A missing, extra or repeated account is refused before your code runs. |

## A whole program

```rust
#![dialect(Rust)]
#![targets("x86_64-linux")]
use rat_sdk::{instructions, refuse, same, state, state::State, system, Address, Input, U64};

state! {
    struct Counter = 1 { owner: Address, count: U64 }
}

instructions! {
    0 => open,
    1 => add,
}

/// [user, counter, system program], and both sign.
fn open(input: Input<3>) -> Result<(), u64> {
    let [mut user, mut counter, _system] = input.accounts;
    let owner = *user.key();
    system::create(&mut user, &mut counter, Counter::SPACE, input.program, &[])?;
    counter.store(input.program, Counter { owner, count: U64::new(0) })
}

/// [user, counter], and the user signs.
fn add(input: Input<2>) -> Result<(), u64> {
    let [user, mut counter] = input.accounts;
    let c = counter.load_mut::<Counter>(input.program)?;
    if !user.is_signer() || !same(&c.owner, user.key()) { return Err(refuse(10)); }
    c.count.set(c.count.get() + 1);
    Ok(())
}
```

There is no `unsafe` code in it. `load_mut` refuses an account that another program owns or that holds something else, and `store` refuses one that is already set up.

This is a daily limit, from [the parts](starter/parts/limit.rt) that `npx rat-sdk add` gives you. The `ensures` lines are its promises, and Rattle refuses the function unless it can prove them for every input:

```rust
/// What has left today once `amount` leaves too, or why it can't. `most` is the limit.
#[total]
pub fn after_spend(now: i64, day: i64, spent: u64, amount: u64, most: u64) -> Result<u64, u64>
    ensures never_over { (after : _) → result ≡ Ok after → after ≤ most }
    ensures counts_it { (after : _) → result ≡ Ok after → amount ≤ after }
    ensures never_stuck { (code : _) → result ≡ Err code → most < spent + amount }
{
    let today = if now.saturating_sub(day) >= 86_400 { 0 } else { spent };
    if today > most || amount > most - today { return Err(OVER_LIMIT); }
    Ok(today + amount)
}
```

## The command line

| Command | What it does |
|---|---|
| `npx rat-sdk new NAME` | Makes a SOL vault to change. `--blank` starts from one small instruction instead. |
| `npx rat-sdk new NAME --with limit,heir` | Makes a whole safe with [the rules you pick](https://ratsdk.fun/parts/): `limit`, `friends`, `lock`, `heir` |
| `npx rat-sdk add limit` | Puts one of those proven rules in a program that you already have |
| `npx rat-sdk twin old.so new.so` | Runs your tests on two builds at once, and shows [the first thing that they do differently](https://ratsdk.fun/twin/) |
| `npx rat-sdk client src/lib.rt client.ts` | Writes a typed TypeScript client for [`@solana/kit`](https://github.com/anza-xyz/kit) |
| `npm run deploy`, in a project | Puts it on devnet for about a week, with no SOL and no wallet. [Draft](https://0tx.io/draft) lends the SOL, when it has room. |

[More about each one](docs/commands.md). Or give this to your coding agent:

```
Read https://ratsdk.fun/learn/agent.md and build me a Solana program with rat-sdk. First ask me what it should do.
```

## Benchmarks

The same SOL vault in each, built as SBPF v3 and run in LiteSVM. Lower is better.

| | Open | Deposit | Withdraw | Bytes |
|---|---:|---:|---:|---:|
| **rat-sdk** | **57 CU** | **1,202 CU** | **64 CU** | **1,872** |
| Blood | 47 | 1,187 | 63 | 1,736 |
| Pinocchio 0.12, r2 entrypoint | 61 | 1,213 | 66 | 1,896 |
| Lean, `lean-svm` | 82 | 1,305 | 96 | 3,016 |
| Quasar | 136 | 1,242 | 95 | 5,528 |
| Anchor 1.2.2 | 2,266 | 3,365 | 1,857 | 118,120 |

Blood's version is the smallest and fastest. Ours also refuses extra and repeated accounts. [All ten versions](https://ratsdk.fun/) are on the website, and [a bigger program](docs/benchmarks.md) is in the docs. CI measures them again on each push.

<a id="what-is-proven"></a>

## Proofs

```mermaid
flowchart LR
  A["your .rt file"] --> B{"Rattle"}
  B -- "a promise can be false" --> X["no build"]
  B -- "true for every input" --> C["rat-build and<br>cargo build-sbf"]
  C --> E["program.so"]
```

The SOL vault goes one step further. Its finished `program.so` is proven too, all 163 instructions.

| What | Checked by | Where |
|---|---|---|
| The SOL vault's compiled bytes, every path and every input | Z3 | [`proofs/bytes`](proofs/bytes/vault.py) |
| Finding the accounts in the runtime's input | Rattle | [`proofs/walk`](proofs/walk/src/lib.rt) |
| The vaults' money rules, and who may use them | Rattle | [`proofs/rules`](proofs/rules/src/lib.rt), [`proofs/checks`](proofs/checks/src/lib.rt) |
| The launchpad's prices, the swap pool's math and the staking rewards | Rattle | [`curve`](proofs/curve/src/lib.rt), [`swap`](proofs/swap/src/lib.rt), [`staking`](proofs/staking/src/lib.rt) |
| The escrow's checks, and which Token-2022 coins are refused | Rattle | [`escrow`](proofs/escrow/src/lib.rt), [`extensions`](proofs/extensions/src/lib.rt) |
| The rules that `new` and `add` give you | Rattle | [`starter`](starter) |

These are proofs of rules, not of whole programs, except for the SOL vault's bytes. CI also breaks the source on purpose, and each broken version has to be refused. <a id="what-is-trusted-or-only-tested"></a>[What each proof says, what it assumes, and what is only tested](docs/proofs.md).

## The library

| Part | What it does |
|---|---|
| `instructions!` | Makes the entrypoint. The first byte of the data picks the function, and its `Input<N>` says how many accounts it takes. |
| `state!` | Declares what an account stores. `load`, `load_mut` and `store` check the owner, the size and the kind. |
| `Args` | Reads numbers and addresses from the instruction's data, and refuses data of the wrong length |
| `Account::close` | Deletes an account and returns its lamports. The account can't be used afterwards, or the code doesn't compile. |
| `system` | Transfers lamports and creates accounts, with the exact rent if you use `create` |
| `token` | Reads token accounts and mints. Creates, mints, transfers, burns and closes. Makes associated accounts. For SPL Token only. |
| `tokens` | The same for both SPL Token and Token-2022. It refuses coins with [extensions](sdk/src/extensions.rt) that can take a fee, run another program, freeze or take tokens, or change a balance. |
| `anchor` | Anchor's instruction tags, account tags and error codes, so that an Anchor program can move here and keep its accounts and clients |
| `pda` | Finds and checks program addresses |
| `cpi` | Calls any program, with signer seeds |
| `sysvar`, `log` | The time and what rent costs, and text and events in the log |
| `refuse` | Returns an error code without slowing down the calls that succeed |
| `parse_listed`, `parse` | What `instructions!` uses to read accounts, if you write your own entrypoint |

`instructions!` needs [SIMD-0449](https://github.com/anza-xyz/pinocchio/releases/tag/pinocchio%40v0.12.0), which is live on mainnet and devnet. An old `solana-test-validator`, such as 3.0, doesn't have it.

Version 0.4.0 isn't on crates.io yet. It adds [any number of accounts, lists in a state and more](CHANGELOG.md).

## Programs to read

| Program | What it is |
|---|---|
| [`vault-rat`](vault-rat) | The SOL vault, 1,872 bytes. It's [on devnet with a $500 bounty](https://ratsdk.fun/bounty/): the first to get any SOL out by 28 February 2027 wins. |
| [`escrow`](escrow/src/lib.rt) | Two people swap coins without trusting each other, with a time limit. It [refuses 26 attacks](bench/src/escrow.rs). |
| [`staking`](staking/src/lib.rt) | Locks SOL for a time and pays a reward coin for it, in 160 lines. It [refuses 13 attacks](bench/src/staking.rs). |
| [`launchpad`](launchpad) | A bonding curve, like pump.fun. A buy takes 3,568 CU, and 9,521 in Anchor. |
| [`amm`](amm) | A pool that swaps two coins |
| [`ports`](ports) | Anchor programs, rebuilt for the same clients and accounts. The counter went from 118,112 bytes to 2,776. |
| [hopSOL](https://github.com/hopsol-labs/hopsol) | Liquid staking that hops between pools. A real program built with this, live on mainnet and unaudited. |

## In this repository

```
sdk/          the library                        starter/   what npx rat-sdk makes
rat-build/    builds .rt files for Solana        learn/     the program from the guide
rat-check/    fails if the stack is too small    ports/     Anchor programs, rebuilt
proofs/       every proof, and how to break it   bench/     benchmarks and attacks
```

[How it's built, how to run everything here, and how to deploy](docs/building.md).

## Help

- **Found a mistake?** [Open an issue](https://github.com/fwmu/rat-sdk/issues).
- **Think you can break it?** [Win the $500](https://ratsdk.fun/bounty/), or [get the cheese](CHALLENGE.md).
- **Have an Anchor program you'd like to move?** Open an issue with a link to it.

Follow [@ratsdk](https://x.com/ratsdk) for what's next. [Apache-2.0](LICENSE).
