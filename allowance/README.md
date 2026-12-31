# An allowance for AI agents

Give an AI agent its own key and so much SOL a day. If it gets tricked, or someone steals the key, they get what's left of that day's limit and nothing more, until you stop it.

The limit isn't in a prompt or on a server. It's in this program on Solana, which refuses the payment.

- The agent can `pay` up to the limit. A day starts with the first payment, and lasts 24 hours.
- The owner can `set` a new limit, where 0 stops the agent, or `close` the allowance and take everything back.
- Anyone can add SOL with a plain transfer to its address.

[`src/rules.rt`](src/rules.rt) has the rules, with what they promise written next to them. Rattle checks each promise for every possible input. The rest of the program is tested, not proven, in [`test.mjs`](test.mjs).

It's new and nobody has audited it. It runs on devnet, so try it with test SOL.

## Connect an agent

[`agent.mjs`](agent.mjs) is an MCP server with two tools, `allowance` and `pay`. It has no dependencies.

```sh
node agent.mjs key    # makes the agent's key, and prints its address
```

Open an allowance for that address, and send the address itself a little SOL for network fees. Then add the server to your agent:

```json
{
  "mcpServers": {
    "allowance": {
      "command": "node",
      "args": ["/path/to/agent.mjs"],
      "env": { "ALLOWANCE": "the allowance's address" }
    }
  }
}
```

The limit counts SOL that leaves the allowance. The little SOL that the agent holds for fees is outside it. Two days in a row can meet, so somebody with the key could spend one day's limit right before a new day starts and another right after.
