#!/usr/bin/env node
// The owner's side: opens an allowance for an agent, changes its limit, or takes everything back. Devnet only, since nobody has audited the program.
//   node owner.mjs key                              makes your key, and prints its address
//   node owner.mjs open <agent> <a day> <inside>    like: open 7Xk… 0.05 1
//   node owner.mjs limit <allowance> <a day>        0 stops the agent
//   node owner.mjs close <allowance>                takes everything back
import { homedir } from "node:os";
import { join } from "node:path";
import { from58, inSol, keyOf, lamportsOf, makeKey, own, rpc, send, to58, u64 } from "./solana.mjs";

const FILE = process.env.OWNER_KEY || join(homedir(), ".config", "rat-allowance", "owner.json"), PROGRAM = from58("Eao9Us6zWtFNVtSSRj6Jh2DzaztFPsMEcxAS3MftA6qW"), SYSTEM = new Uint8Array(32);
const [what, ...args] = process.argv.slice(2);
const address = (text, name) => from58(text) ?? stop(`${name} has to be a Solana address.`);
const limit = (text) => /^0(\.0*)?$/.test(text ?? "") ? 0n : lamportsOf(text);
function stop(why) { console.error(why); process.exit(1); }

try {
  if (what === "key") console.log(await makeKey(FILE));
  else if (what === "open" && args.length === 3) {
    const agent = address(args[0], "The agent"), most = limit(args[1]), inside = lamportsOf(args[2]), key = await ready();
    const at = await own(PROGRAM, Buffer.from("allowance"), key.address, agent);
    await send(key, 2, [key.address, at, agent, SYSTEM, PROGRAM], [4, 4, 0, 1, 2, 3, 17, 0, ...u64(most), ...u64(inside)]);
    console.log(`Opened with ${inSol(inside)}. The agent can spend ${inSol(most)} a day.\nALLOWANCE=${to58(at)}`);
  } else if (what === "limit" && args.length === 2) {
    const at = address(args[0], "The allowance"), most = limit(args[1]), key = await ready();
    await send(key, 1, [key.address, at, PROGRAM], [2, 2, 0, 1, 9, 2, ...u64(most)]);
    console.log(most ? `The agent can spend ${inSol(most)} a day now.` : "The agent is stopped.");
  } else if (what === "close" && args.length === 1) {
    const at = address(args[0], "The allowance"), key = await ready();
    await send(key, 1, [key.address, at, PROGRAM], [2, 2, 0, 1, 1, 3]);
    console.log("Closed. Everything is back with you.");
  } else stop("node owner.mjs key | open <agent> <SOL a day> <SOL inside> | limit <allowance> <SOL a day> | close <allowance>");
} catch (e) { stop(e.message); }

async function ready() {
  const key = await keyOf(FILE, "owner");
  if (await rpc("getGenesisHash") !== "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG") stop("This isn't devnet. The program only runs there.");
  if (!(await rpc("getBalance", to58(key.address), { commitment: "confirmed" })).value) stop(`Your key is empty. Get free test SOL for ${to58(key.address)} at https://faucet.solana.com`);
  return key;
}
