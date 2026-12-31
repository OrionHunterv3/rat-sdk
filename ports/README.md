# Anchor programs, rebuilt in rat-sdk

Each port stands in for an Anchor program. It takes the same instructions, keeps its accounts in the same bytes and gives the same error codes, so a client made for the original works with it. The goal is to do this for every public Anchor program.

The first four come from the Solana Foundation's [program-examples](https://github.com/solana-foundation/program-examples), at `dbda107`. This is our own work: the Foundation didn't ask for it or review it.

[`solv`](solv) is the first from someone's own project: the vouchers of [SolV](https://github.com/Segaoneboy/SolV), at `60ddec3`. Its owners didn't ask for it either. SolV's own tests are for an older version of it, so only `compare` checks this one, and we haven't measured its compute units.

| Program | Size in Anchor | Size here | One instruction | In Anchor | Here |
| --- | --: | --: | --- | --: | --: |
| [counter](counter) | 118,112 B | 2,776 B | add one | 1,241 CU | 39 CU |
| [transfer-sol](transfer-sol) | 94,912 B | 1,960 B | move from the program's account | 900 CU | 62 CU |
| [pda-rent-payer](pda-rent-payer) | 102,008 B | 3,240 B | make an account | 6,586 CU | 4,395 CU |
| [program-derived-addresses](program-derived-addresses) | 122,584 B | 4,120 B | count a visit | 3,166 CU | 266 CU |
| [solv](solv) | 226,504 B | 17,832 B | | | |

[CI](../.github/workflows/ports.yml) checks them in three ways:

- The original tests pass on the first four, with none of their code changed. They fail on a port with a check taken out.
- [`compare`](compare) sends the same transactions, good and bad, to both programs. Both must accept or refuse each one and leave every account the same, byte for byte.
- Both are built with the same compiler, for SBPF v3.

What differs:

- A port takes exactly its accounts, and refuses extra or repeated ones. Anchor allows them.
- Where a sum doesn't fit, Anchor's code panics, and a port returns an error.
- A port has no IDL instructions and doesn't log the instruction's name, which is part of the difference in size and cost.
- Nothing here is audited, and these ports aren't proven. The proofs cover [parts of rat-sdk](../docs/proofs.md).
