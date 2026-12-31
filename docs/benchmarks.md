# Benchmarks

## The SOL vault

The same SOL vault, written with rat-sdk and with Pinocchio 0.12, built as SBPF v3 with platform-tools v1.59 and run in LiteSVM 0.18.5. Lower is better.

| | rat-sdk | Pinocchio, r2 entrypoint | Pinocchio, standard entrypoint |
|---|---:|---:|---:|
| Open | 57 | 61 | 82 |
| Deposit | 1,202 | 1,213 | 1,234 |
| Withdraw | 64 | 66 | 87 |
| Program size, bytes | 1,872 | 1,896 | 2,336 |

[`vault-close`](../vault-close/src/lib.rt) is the same vault with a way to close it, for 61 compute units. It has 2,080 bytes, and opens in 60 and withdraws in 66.

The r2 entrypoint is Pinocchio's fastest. The same tricks would work in a Pinocchio program, and this is one small program, so expect others to differ. [The website](https://ratsdk.fun/) also compares Anchor, Steel, Quasar, solana-program and Rootbit. [CI](../.github/workflows/check.yml) prints these numbers on each push.

### A bigger program

A [bonding curve launchpad](../launchpad), like pump.fun, with the same price rules in each framework:

| | rat-sdk | Pinocchio, r2 entrypoint | Pinocchio, standard entrypoint | Anchor 1.2.2 |
|---|---:|---:|---:|---:|
| Create a coin | 8,319 | 8,346 | 8,409 | 21,427 |
| Buy | 3,568 | 3,567 | 3,637 | 9,521 |
| Sell | 1,266 | 1,256 | 1,326 | 6,459 |
| Program size, bytes | 9,792 | 9,984 | 12,520 | 190,048 |

Against Pinocchio's r2 entrypoint this is a tie. Anchor's version finds the addresses and rent itself when it creates a coin, which the others leave to the caller. The launchpad is only an example. [Its price rules are proven](proofs.md#what-is-proven), but the rest of it isn't, it is unaudited, and its fees go to a test address.

