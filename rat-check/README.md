# rat-check

If a function in your Solana program needs more than 4 KB of stack, `cargo build-sbf` prints an error. Then it finishes, exits with 0 and leaves you a program you can deploy.

Most of the time that program just crashed. Since [SIMD-0460](https://github.com/anza-xyz/llvm-project/issues/225) mainnet lets more of them run on and write over the data of the function that called it.

rat-check fails instead.

```
cargo install --git https://github.com/fwmu/rat-sdk rat-check
rat-check
```

```
example.so: _RNvCs3xZ_7example3big needs 5056 bytes of stack, and 4096 is the limit
1 more the compiler complained about never made it into the program. Ignore them.
```

It works on any program you build with `cargo build-sbf`: Anchor, Pinocchio, plain Rust, or Rattle. Whatever you add goes to `cargo build-sbf`, such as `rat-check --arch v3 -- --features mine`. It exits with 1 if it found something, and 2 if it couldn't check, so you can put it in CI.

## Why not just look for the error?

The compiler also complains about functions nothing calls, often deep in some dependency. They aren't in your program, so they do no harm, and people learn to scroll past. rat-check reads the finished program and keeps only the ones that are in it.

## What it can't do

- It needs your source code. It can't check a program that is already deployed.
- It says a function is in your program, not that anything calls it. Old code that no instruction reaches any more still counts, so look before you worry.
- It trusts the compiler's number for each function.
- It looks at the size of each function's stack, and at nothing else. An ok here doesn't mean your program is safe.

It builds in `target/rat-check`, so your own build stays as it is.
