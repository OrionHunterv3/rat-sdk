# What is proven, and what isn't

The short version is in [the README](../README.md#proofs).

## What is proven

The first two are about compiled programs, and the first of those is the one that's deployed. Rattle checks the rest, in the source. Both run on each push.

- **[The SOL vault's compiled bytes](../proofs/bytes/vault.py)**: all 163 instructions, on every path and for every input. It's the file behind [the bounty](https://ratsdk.fun/bounty/).
  - A vault holds less only after a withdrawal that its owner signed, by exactly what they asked for, and all of it goes to them.
  - Only a vault that is empty and has signed can get an owner. After that, the owner never changes.
  - The recorded balance matches what moved. No other byte of any account changes, and nothing overflows.
  - It never reads or writes outside the accounts, the data and its own stack, and it always ends.
  - It never refuses its owner a deposit that they can pay and that fits in 64 bits, or a withdrawal of what the vault has recorded and holds.

  This doesn't rely on Rattle, Rust's compiler, `rat-build` or rat-sdk. It relies on [Z3](https://github.com/Z3Prover/z3), and on [our description](../proofs/bytes/sbpf.py) of Solana's instructions, input and System program. CI compares that description with Solana's own virtual machine on 4,000 random calls, and [breaks the vault](../proofs/bytes/broken.py) in 284 ways. The proof refuses 267 of them, and the other 17 can't lose SOL.

- **[The compiled bytes of the vault that can close](../proofs/bytes/vault.py)**: the same for [`vault-close`](../vault-close/src/lib.rt), all 189 instructions. Its owner can always close it. Then everything it holds goes to them, also its rent and SOL that was sent to it directly, and nobody else can do it. It assumes that all the lamports there are fit in 64 bits. [CI](../.github/workflows/close.yml) builds it, proves it and compares it with LiteSVM on 4,000 random calls.

- **[Finding the accounts](../proofs/walk/src/lib.rt)**, for any number of them:
  - `parse_listed` reads the runtime's list of account addresses without going past its end, returns exactly what is listed, and refuses the list if any two addresses are the same.
  - `parse` walks the input itself. Every read stays inside it, each account is found at its right place, and a repeated account is refused.

  Both assume that the runtime lays out its input [as described here](../proofs/walk/specs/Lib.antt). `parse_listed` also trusts the addresses in the list.
- **[The vaults' money rules](../proofs/rules/src/lib.rt)**: a withdrawal is allowed only up to the balance, and the balance after a deposit or a withdrawal is exact.
- **[Who may use the SOL vault](../proofs/checks/src/lib.rt)**: its checks pass only if the user signed and the program holds the vault. To open it, the vault must also have signed and be empty. To deposit or withdraw, it must belong to the user.
- **[The launchpad's price rules](../proofs/curve/src/lib.rt)**, for every trade they accept:
  - The curve's SOL times its tokens never falls, and nothing in the calculation overflows.
  - The new amounts match what moved, and the buyer's or seller's limit is kept.
  - A sale never takes the curve below the SOL it started with. While that product is at least its starting value, a sale is never refused because the curve is short of SOL.
- **[The swap pool's math](../proofs/swap/src/lib.rt)**, for reserves below 2^43 and payments below 2^41: what a trader gets is exact, nothing overflows, and the pool's `x * y` never falls. Larger pools use a slower path that isn't proven.
- **[The staking rules](../proofs/staking/src/lib.rt)**:
  - A stake can't come out before its lock is over. After that, the time check never refuses it.
  - The reward is exact, rounded down, and nothing overflows. If it's more than a `u64` holds, it is the most that one holds. A stake stops earning after about 34 years.
  - A pool opens, or a stake is made, only if the right person signed and the numbers are within the limits that the reward math needs. That `unstake` passes those same numbers on is tested, not proven.
- **[The escrow's checks](../proofs/escrow/src/lib.rt)**: they pass only if the maker signed and both amounts are more than zero, if both accounts are the ones in the offer, and if it isn't too late and the taker pays no more and gets no less than they said.
- **[Which Token-2022 coins are refused](../proofs/extensions/src/lib.rt)**: `tokens` accepts a mint only if every extension in its list is metadata or a group. This assumes that Token-2022 lists them [as described here](../proofs/extensions/specs/Lib.antt).
- **[The piggy bank's rules](../proofs/piggy/src/lib.rt)**: the owner gets SOL out only if they signed, a friend agreed if one is needed, the lock is over, there is enough, and it's within the day's limit. If all of that is true, it's never refused. The heir gets it only after the owner has been away long enough. [The page](https://ratsdk.fun/piggy/) that uses them is a game with play money. There is no Solana program for it yet.

- **[The starters' rules](../starter)**: what `npx rat-sdk new` gives you, with `--blank` too, and [the jar from the beginner's guide](../learn/jar). [CI](../.github/workflows/starter.yml) also breaks each one, and the proof has to refuse it.
- **[The parts that `npx rat-sdk add` puts in a program](../starter/parts)**: a limit for each day, two of three signers, a day before which nothing leaves, and an heir. They are proven together, as in the safe that has all four. That a program gives them the right time, signers and addresses is tested, for all 15 safes that `--with` can make.

CI also breaks the source on purpose in thirty-eight ways and checks that Rattle refuses each one.

## What is trusted or only tested

- **A few tiny functions**: `byte` and `word` in [`walk.rt`](../sdk/src/walk.rt), `equal` and `zero` in [`checks.rt`](../vault-rat/src/checks.rt), and `refuse` and `same` in [`lib.rt`](../sdk/src/lib.rt). The proofs use simple versions of them. [`same.py`](../proofs/same.py) checks that these are the ones we read, and that everything else in the proven functions is the same code that ships. CI [tries to fool it](../proofs/same_broken.py) in fourteen ways.
- **The rest of the unsafe code**: turning those places into accounts, reading the instruction data and program ID after them, account fields, and calls into other programs. The reader is tested with random inputs and under Miri. The calls are tested in LiteSVM.
- **`instructions!`, `state!`, `Args` and `close`.** They are tested, also under Miri. The clock, rent, logs, addresses and token functions are checked against LiteSVM's own answers.
- **How the token vault, the escrow and the staking program use their checks**, such as running them in the right order, and all of the token vault's own checks. For the launchpad, everything but its price rules: who may trade, and moving the SOL and tokens. These are tested against attacks in [`bench`](../bench/src).
- **The Solana bytecode**, except that of the two SOL vaults. `rat-build` and Solana's Rust compiler make the programs, and no proof here covers the others.
- **The Rattle compiler in CI** is an unofficial prebuilt one, pinned by its hash. We built the same bytes from Anthropic's source. [You can use your own](#check-the-proofs-with-your-own-compiler).

## Check the proofs with your own compiler

A proof is only as good as the compiler that checks it, and CI uses [one that someone else built](https://github.com/Decryptu/rattle-prebuilt). To trust only [Anthropic's source](https://github.com/anthropics/rattle), build it yourself. You need x86-64 Linux with AVX2, 32 GB of memory, gcc, [rustup](https://rustup.rs) and [Bazelisk](https://bazel.build/install/bazelisk) installed as `bazel`. Rattle's authors say that the build takes four to six hours on 12 cores.

From the root of this repository:

```sh
git clone https://github.com/anthropics/rattle .rattle/rattle
git -C .rattle/rattle checkout 3237c1496bb7566637d2bacf51c67d8c984d4e56
(cd .rattle/rattle/antt && rustup target add x86_64-unknown-linux-musl)
.rattle/rattle/rattle/bootstrap.sh
```

The proofs use whatever compiler is in `.rattle/rattle/rattle/build/rattle`, so nothing else has to change. The proofs themselves need 16 GB:

```sh
python3 proofs/same.py  # The proven code is the code that ships.
(cd proofs && bazel build //rules //walk //checks //curve //swap //staking //extensions //escrow)
```

[The workflow](../.github/workflows/check.yml) also has the thirty-eight ways to break them.

To compare your compiler with the one in CI, run `sha256sum .rattle/rattle/rattle/build/rattle`. CI's is `f33002fbf311d44a0c1d4df229dbcbed5bdb06e401a992fb12f615fdc35747e0`. Several people have [built this commit from source](https://github.com/anthropics/rattle/issues/13) and got the same bytes, one of them on a free GitHub runner. So did we, [on a free GitHub runner too](https://github.com/fwmu/rat-sdk/actions/runs/52249365062), in about five hours. CI does check that the source in that download is the same as Anthropic's at that commit, and that only `BOOTSTRAPPED.txt` and `rattle/build` are added.
