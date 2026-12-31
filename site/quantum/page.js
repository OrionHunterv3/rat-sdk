import { from58, from64, to58, to64 } from "../run/chain.js";
import { R, SYSTEM, W, balance, brief, code, key, mine, poor, see, seen, send, sol } from "../play/pocket.js";
import { need, purse, refill } from "../play/purse.js";
import { bars } from "./bars.js";
import { climb, data, digits, salted, sign, units, vault } from "./sign.js";

if (top !== self) { document.body.textContent = "Open this page by itself."; throw new Error("framed") }
const $ = id => document.getElementById(id), STORE = "quantum-vault", PROGRAM = from58((await (await fetch("config.json")).json()).devnet), LEAST = 400_000n, PUT = 2_000_000;
const say = (words, bad, link) => { $("say").textContent = words; $("say").classList.toggle("bad", !!bad); if (link) $("say").append(" ", Object.assign(document.createElement("a"), { href: link, target: "_blank", rel: "noopener", textContent: "See it on Solana" })) };
/** `signed` is the one message that this vault's key has signed. It never signs another. */
let kept; try { kept = JSON.parse(localStorage.getItem(STORE)) } catch { } if (!kept?.seed) kept = { seed: to64(crypto.getRandomValues(new Uint8Array(32))), index: 0, signed: null };
const keep = () => localStorage.setItem(STORE, JSON.stringify(kept)); keep();
const view = bars($("bars")); let now, next, has = 0n, d = null, busy = false;
const message = () => ({ from: now.at, to: from58(kept.signed.to), next: next.at, amount: BigInt(kept.signed.amount), salt: kept.signed.salt });
async function load() { [now, next] = await Promise.all([kept.index, kept.index + 1].map(i => vault(PROGRAM, from64(kept.seed), i))); d = kept.signed ? await digits(PROGRAM, message()) : null; d ? view.sign(d) : view.empty(); $("vault").textContent = to58(now.at); $("vault").href = seen(to58(now.at)); await look() }
async function look() { has = BigInt(await balance(to58(now.at))); paint() }
function paint() {
  $("has").textContent = sol(has, 5); $("number").textContent = `Vault ${kept.index + 1}`; for (const id of ["put", "sign", "send", "steal", "amount", "to"]) $(id).disabled = busy;
  $("step-put").hidden = has > 0n; $("step-sign").hidden = !has || !!d; $("step-send").hidden = !has || !d;
  if (d) $("signed").textContent = `Signed: ${sol(kept.signed.amount, 5)} SOL to ${kept.signed.to === mine() ? "your wallet" : brief(kept.signed.to)}, the rest to vault ${kept.index + 2}`;
}
const run = work => async () => { if (busy) return; busy = true; paint(); say(""); try { await work() } catch (e) { console.warn(e); say(poor(e) ? "There isn’t enough SOL for that." : e.message === "refused" ? "Solana refused that. Try again." : e.message, true) } finally { busy = false; paint(); refill() } };

$("put").onclick = run(async () => {
  const k = await key(); await need(k, PUT + 340_000, w => say(w)); say("Sending it…");
  const id = await send(k, [{ program: SYSTEM, accounts: [W(k.me), W(now.at)], data: [2, 0, 0, 0, ...new Uint8Array(new BigUint64Array([BigInt(PUT)]).buffer)] }]); await look(); say("It’s in. No ordinary key opens it now.", false, see(id));
});
$("sign").onclick = run(async () => {
  const t = $("amount").value.trim().replace(",", "."), typed = $("to").value.trim(), k = await key(), to = typed ? from58(typed) : k.me;
  if (!/^\d*\.?\d{0,9}$/.test(t) || !(+t > 0)) throw Error("Type an amount first."); if (to?.length !== 32) throw Error("That isn’t a Solana address.");
  const amount = BigInt(Math.round(+t * 1e9)), left = has - amount;
  if (left < 0n) throw Error(`There’s only ${sol(has, 5)} SOL in it.`); if (amount < LEAST) throw Error("Send at least 0.0004 SOL."); if (left && left < LEAST) throw Error("Leave at least 0.0004 SOL, or send all of it.");
  if ([now.at, next.at].some(a => to58(a) === to58(to))) throw Error("Pick an address that isn’t this vault.");
  const m = { from: now.at, to, next: next.at, amount }; kept.signed = { to: to58(to), amount: String(amount), salt: await salted(PROGRAM, m) }; keep();
  d = await digits(PROGRAM, message()); view.sign(d); say("Signed. Each bar shows how often that secret was hashed.");
});
$("send").onclick = run(async () => {
  const k = await key(), m = message(); await need(k, 10_000, w => say(w)); say("Solana is hashing every bar up to the top…"); view.top();
  let id; try { id = await send(k, [{ program: PROGRAM, accounts: [W(now.at), W(m.to), W(m.next), R(SYSTEM)], data: data(now.bump, m, await sign(now.secrets, d)) }], units(d)) } catch (e) { view.sign(d); await look(); throw e }
  const all = m.amount === has; kept = { seed: kept.seed, index: kept.index + 1, signed: null }; keep(); await new Promise(r => setTimeout(r, 1800)); await load();
  say(all ? "Sent. That key is used up, and your next vault is ready." : "Sent. That key is used up, and the rest moved to a vault with a new one.", false, see(id));
});
$("steal").onclick = run(async () => {
  // The thief sees the whole signature. They want the SOL to go to them, so they need other bytes, and can only hash on.
  const k = await key(), signature = await sign(now.secrets, d), thief = crypto.getRandomValues(new Uint8Array(32)), m = { ...message(), to: thief }, wants = await digits(PROGRAM, m), low = view.want(wants);
  say(`The black lines are what the thief needs. Trying it on Solana…`); await need(k, 10_000, w => say(w));
  const best = await Promise.all(signature.map((s, i) => wants[i] > d[i] ? climb(i, d[i], wants[i], s) : s));
  try { await send(k, [{ program: PROGRAM, accounts: [W(now.at), W(thief), W(m.next), R(SYSTEM)], data: data(now.bump, m, best) }], units(wants)) } catch (e) { if (code(e) !== 10) throw e; return say(`Refused. ${low} bars would have to go down, and nobody can undo a hash.`) }
  throw Error("That should not have worked. Please tell us on GitHub.");
});
$("copy").onclick = () => navigator.clipboard.writeText(to58(now.at)).then(() => { $("copy").textContent = "Copied"; setTimeout(() => { $("copy").textContent = "Copy" }, 1400) }, () => {});
refill(); await load().catch(e => say(e.message, true));
setInterval(() => { if (!document.hidden && !busy) look().catch(() => {}) }, 15000);
