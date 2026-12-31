# An allowance in coins

The same as [`allowance`](../allowance), but it holds coins instead of SOL. An agent's own key can move so many coins a day and no more, and only the owner can change that. It works with coins of both token programs, and refuses Token-2022 coins that can take a fee or be taken back.

| Call | Who signs | What it does |
|---|---|---|
| `open` | the owner | makes the allowance and sets its daily limit |
| `pay` | the agent | pays someone, if there's enough left for today |
| `set` | the owner | changes the limit. 0 stops the agent |
| `close` | the owner | takes everything back |

[`src/rules.rt`](src/rules.rt) has the rules for who may pay, how much and when. They're the same ones as in `allowance`, and Rattle proves them for every possible input. The rest is tested, not proven, and nobody has audited it.

```
cargo build-sbf --arch v3 --tools-version v1.59
npm install && npm test
```
