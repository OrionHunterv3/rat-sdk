# my-program

A Solana program written in Rattle with [rat-sdk](https://github.com/fwmu/rat-sdk). Your program is in `src/lib.rt`, and its rules are in `src/rules.rt`.

[The guide](https://ratsdk.fun/learn/) explains every part of it.

You need Node 20.18 or newer, Rust and the [Solana CLI](https://solana.com/docs/intro/installation).

```sh
npm install
npm test
```

This builds `target/deploy/my_program.so`, and `test.js` runs it in LiteSVM, a Solana runtime on your own machine.

## The proof

Tests try some inputs. A proof covers all of them. In `src/rules.rt`, each `ensures` says something that must always be true. Push to GitHub, and [Rattle](https://github.com/anthropics/rattle)'s compiler proves them in the Prove check. It's the same file that your program is built from.

Try to break it: change a check in `src/rules.rt`, such as `!signed` to `false`, and push. The check turns red and says which rule failed.

On x86-64 Linux with Bazel, `npm run prove` does the same on your own machine. `proofs.antt` picks how Rattle looks for a proof. For harder rules you'll write some of the steps there, as [these do](https://github.com/fwmu/rat-sdk/tree/main/proofs).

It proves the rules, not the whole program. That `src/lib.rt` calls them with the right values is tested, not proven. `prove.sh` uses an unofficial build of Rattle, and accepts only that exact file.

## Devnet

Put it on devnet with one command. You don't need SOL or a wallet:

```sh
npm run deploy
```

[Draft](https://0tx.io/draft) lends the SOL, and anyone can see the program. It stays up for about a week. Run the command again to update it at the same address, as long as you keep `target/deploy/draft.json`, which holds the key to it. Don't share that file.

On GitHub, every pull request gets its own copy of the program on devnet, with the link in a comment. `.github/workflows/preview.yml` does that, with [Draft's action](https://github.com/0sumTX/draft-preview). It needs no secret. Delete the file if you don't want it.

To call it from TypeScript, run `npx rat-sdk client src/lib.rt client.ts`. It uses the comments above each instruction, so keep them up to date.

rat-sdk is experimental and unaudited. Don't use it with real funds.
