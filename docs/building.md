# Building, testing and deploying

## How it's built

Rattle's compiler can only make programs for x86-64 Linux so far, so building for Solana takes two steps:

1. **Rattle checks the source.** On each push, its compiler has to accept the library and every example program. They use [its Rust dialect](https://github.com/anthropics/rattle/tree/main/rattle/tests/dialect), where ordinary Rust means the same as in Rust.
2. **Solana's compiler builds it.** [`rat-build`](../rat-build/src/lib.rs) takes out what only Rattle reads, such as contracts, and gives the rest to `cargo build-sbf`.

Being accepted by the compiler isn't a proof. Only [what is listed here](proofs.md#what-is-proven) is proven, from copies with contracts that CI checks are the same code.

## Deploy yours

Devnet and mainnet only take new programs built as SBPF v3, so build with `cargo build-sbf --arch v3 --tools-version v1.59`. This needs `rat-build` 0.1.1 or newer. The Solana CLI 3.0.13 can't deploy the result, so use a newer one.

`instructions!` needs [SIMD-0449](https://github.com/anza-xyz/pinocchio/releases/tag/pinocchio%40v0.12.0), which is live on mainnet and devnet. An old `solana-test-validator`, such as 3.0, doesn't have it, and every call there fails with an access violation. CI uses 4.5. LiteSVM works too.

## Build and measure everything here

You need Rust 1.97.1 or newer and the Solana CLI.

```sh
for v in vault-rat vault-pinocchio vault-token escrow staking amm bench/probe; do (cd $v && cargo build-sbf --arch v3 --tools-version v1.59); done
(cd vault-pinocchio && cargo build-sbf --arch v3 --tools-version v1.59 --features r2 --sbf-out-dir target/r2)
for f in native anchor steel quasar; do (cd frameworks/$f && cargo build-sbf --arch v3 --tools-version v1.59); done
for f in rat pinocchio anchor; do (cd launchpad/$f && cargo build-sbf --arch v3 --tools-version v1.59); done
(cd launchpad/pinocchio && cargo build-sbf --arch v3 --tools-version v1.59 --features r2 --sbf-out-dir target/r2)
(cd bench && cargo run)
(cd sdk && cargo test)
(cd rat-build && cargo test)
```

## Try it on devnet

The [escrow](../escrow) is deployed on devnet at [`CfY7ZCyQZnUZFgDoo9xbqFzdySXU9gvbG1f8ZRSBYCCn`](https://explorer.solana.com/address/CfY7ZCyQZnUZFgDoo9xbqFzdySXU9gvbG1f8ZRSBYCCn?cluster=devnet). With [free devnet SOL](https://faucet.solana.com) in a keypair of its own, you can run a swap on it:

```sh
cd bench/client && npm ci
npm run swap -- CfY7ZCyQZnUZFgDoo9xbqFzdySXU9gvbG1f8ZRSBYCCn my-devnet-key.json
```

It makes two coins, offers one for the other, and takes the offer. It refuses to run on mainnet, since the escrow is unaudited.
