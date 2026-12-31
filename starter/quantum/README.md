# my-program

A vault for SOL that opens with hashes and not with an ordinary key, written in Rattle with [rat-sdk](https://github.com/fwmu/rat-sdk). [Try one](https://ratsdk.fun/quantum/) on Solana's test network.

You need Node 20.18 or newer, Rust and the [Solana CLI](https://solana.com/docs/intro/installation).

```sh
npm install
npm test             # builds it, spends, and tries to cheat
npm run deploy       # puts it on devnet, with no SOL and no wallet
```

## Why

A big quantum computer could work out an ordinary Solana key from its address. No such computer exists today. Hashes hold up much better: the best attack known only halves their bits.

## How it works

The key is 30 secrets. Hash each of them 255 times, hash the 30 results together, and that gives the vault's address. There is nothing to set up. Send SOL to it.

To spend, you sign who gets how much, and the next vault, which gets all the rest. For each byte of what you sign, you show that secret after as many hashes as the byte says. The program hashes on to 255, and has to arrive at the vault's own address.

Anyone can hash on, and so raise a byte. The last two bytes count how far the others are from 255, so raising any of them lowers the count, and nobody can hash backwards. `src/rules.rt` has that arithmetic and `proofs.antt` the reason, and Rattle proves both. The hashing itself is tested, not proven. This is a Winternitz signature, from 1979.

## Know this before you use it

- **Each vault is for one spend.** A second signature from the same key shows more of its secrets, and someone could mix the two. SOL that arrives at a used vault can be sent on by anyone, the same way as the first time.
- Whoever sends the transaction pays its fee with an ordinary key. That one only ever risks the fee.
- It keeps your vault safe, not all of Solana.
- 224 bits of each hash are kept, so that a signature fits into one transaction.
- The program can be changed by whoever may upgrade it, with an ordinary key. Give that up before you put anything in.
- Nobody has audited it.
