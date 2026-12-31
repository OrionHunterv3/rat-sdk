# What changed

## rat-sdk 0.4.0, not released yet

For programs that use many accounts, such as ones that swap through Jupiter. [hopSOL](https://github.com/hopsol-labs/hopsol) is the first.

- `InputRest`: any number of accounts after the named ones. They may repeat, and the compiler makes sure that this is safe.
- `rest.forward` passes up to 64 of them on to another program.
- `part!`, for lists in a state, and `U16`.
- `start` fills in a new account in place, for a state that is too big for the stack.
- `address("…")`: addresses as text, worked out when you build.
- `hash::sha256`.
- `system::transfer_signed` sends SOL out of an address of your program, such as a vault.
- `rest.close` closes an account into one that may be named twice, such as a shop's owner who is also the customer.

## The examples, 31 December 2026

- [A vault that opens with hashes](starter/quantum) and not with an ordinary key, for the day that a quantum computer can break those. Its safety rule is proven.
- The escrow's taker says which coins they pay and get, so the maker can't swap them for others at the last moment. Found by [User311003](https://github.com/fwmu/rat-sdk/issues/20).
- The launchpad says that its fee account needs SOL before the first small trade, and a test shows it. Found by [esp-qa](https://github.com/fwmu/rat-sdk/issues/19).
- The check of the vault's bytes against Solana uses today's rent, and tries balances on both sides of the minimum. Found by [awfyfatahillah12](https://github.com/fwmu/rat-sdk/issues/18).

## A launchpad and a lottery, 31 December 2026

- [Launch](https://launch.ratsdk.fun/): make a play coin on devnet, buy it and sell it. The curve becomes a pool that nobody can empty. [The program](starter/launchpad)'s price rules are proven, and its tests make 3,000 random trades.
- [The lottery](https://ratsdk.fun/lottery/): it runs by itself on devnet, and anyone can start their own. [The program](starter/lottery)'s rules are proven, and its tests play 1,300 rounds.
- With the next version of the npm package, `npx rat-sdk new NAME --launchpad` and `--lottery` make you a project of your own.

## The pit, 31 December 2026

- [The pit](https://ratsdk.fun/pit/): build a snake from blocks, or write it in JavaScript, TypeScript, Python, Rust, Rattle or assembly, and a program on devnet runs it against the champion. The house snake's assembly comes from Lean, with a proof that it takes a free way whenever there is one.

## Rat Run, 31 December 2026

The page and the test SOL are live. The program is on devnet, and mainnet gets it with the next upgrade.

- A day's list is final at 00:00 UTC. A run that arrives later still counts for the player and for the best of all time. Found by [alwanali22](https://github.com/fwmu/rat-sdk/issues/21).
- The program refuses runs of more than 3,600 rows. Found by [alwanali22](https://github.com/fwmu/rat-sdk/issues/22).
- Transfers to a player's record can't hide their best run from Watch. Found by [alwanali22](https://github.com/fwmu/rat-sdk/issues/23).
- Everyone gets the same amount of test SOL, and asking many times at once gives it once. Found by [alwanali22](https://github.com/fwmu/rat-sdk/issues/24).
- The page sends what a wallet gives back only if it is your run, a fee and the wallet's own guard, with nothing else in it. Found by [alwanali22](https://github.com/fwmu/rat-sdk/issues/25).

## The npm package 0.6.0, 31 December 2026

- `npx rat-sdk new my-safe --with limit,heir` makes a whole safe for SOL with the rules you pick: the program, its tests and its proofs. There are 15 of them, and CI builds and tests every one.
- `npx rat-sdk add` puts a proven rule in your program, and shows how to call it: a limit for each day, two of three signers, a day before which nothing leaves, or an heir.

## The npm package 0.5.0

- `npx rat-sdk twin old.so new.so` runs your tests against two builds of a program at once, and shows the first thing that they do differently.

## The npm package 0.4.0

- `npx rat-sdk new` makes a vault for SOL, with its tests and a first proof that runs on GitHub. `--blank` starts smaller.
- `npm test` builds the program first.


## rat-sdk 0.3.0 and rat-build 0.1.2, 31 December 2026

Most of the fixes come from people who tried to break [the vault](https://ratsdk.fun/bounty/). Nobody got its SOL, but they found real mistakes around it. Thank you.

**Update rat-build.** Up to 0.1.1 it could leave code out of the program without an error, if a contract had a brace in a string or a comment, or if a statement started with a variable called `invariant` or `decreases`. No program in this repository was affected.

New:

- `rat_sdk::anchor`: programs that work with an Anchor program's accounts, clients and error codes. [Four are rebuilt with it](ports#readme).
- `U32`, and `log::numbers`.
- [`vault-close`](vault-close/src/lib.rt), a vault that its owner can close, proven on its compiled bytes.

Fixed:

- rat-build knows strings, comments and characters, and stops with an error where it isn't sure. Found by [thisALL](https://github.com/fwmu/rat-sdk/issues/7) and [frhn2525](https://github.com/fwmu/rat-sdk/issues/11).
- rat-build refuses a runtime function whose name isn't plain, instead of calling something else. Found by [jrmaine0](https://github.com/fwmu/rat-sdk/issues/4).
- `tokens::mint_to` and `create_associated` check the coin's extensions, and `anchor_state!` refuses a tag of zeros. Found by [thisALL](https://github.com/fwmu/rat-sdk/issues/8).
- The proof of the vault's bytes moves the lamports of a deposit, and follows a transfer that fails. Before, what it said about them meant nothing. What it said about taking SOL out was right. Found by [albincsergo](https://github.com/fwmu/rat-sdk/issues/14).
- `same.py`, which checks that the proven code is the code that ships, could be fooled. Found by [alwanali22](https://github.com/fwmu/rat-sdk/issues/9) and [jrmaine0](https://github.com/fwmu/rat-sdk/issues/5).
- The bounty page finds the winner after more than 1,000 transactions. Found by [frhn2525](https://github.com/fwmu/rat-sdk/issues/12).

## rat-build 0.1.1

- Builds for SBPF v3, which devnet and mainnet need.

## rat-sdk 0.2.0

- `tokens`: the same calls for SPL Token and Token-2022, which refuse coins with extensions that can take a fee or take tokens. Its check is proven.
