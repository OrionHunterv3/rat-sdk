// The numbers that can be read live, and the filter. Without them the page keeps what it was built with.
import { own, from58, to58, from64 } from "../run/chain.js";
const $ = id => document.getElementById(id), many = n => n.toLocaleString("en-US");
const BOUNTY = "ApinRBLnZrwsqDDsxwfH7s3NRPjUXYhHiJbEqz3pqijU", PIT = "8ZHwk4XJDxw18Kre5SLuX8d9RAW2FZRaUfyVhVsGy4SX", VAULT = "8bySeA2y2rwwjaJWZVFWWp3kqKTxXLWcYQGaqpEmL63h", FULL = 1_000_432_600;
async function ask(method, ...params) { const r = await (await fetch("https://api.devnet.solana.com", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json(); if (r.result == null) throw Error(r.error?.message ?? "no answer"); return r.result }
const npm = async () => { const today = new Date().toISOString().slice(0, 10), r = await (await fetch(`https://api.npmjs.org/downloads/point/2026-12-22:${today}/rat-sdk`)).json(); if (r.downloads > 0) $("npm").textContent = many(r.downloads) };
const pit = async () => { const { value } = await ask("getAccountInfo", to58(await own(from58(PIT), new TextEncoder().encode("pit"))), { encoding: "base64", commitment: "confirmed" }), d = from64(value.data[0]); $("fights").textContent = many(Number(new DataView(d.buffer, d.byteOffset).getBigUint64(d.length - 8, true))) };
const vault = async () => {
  let n = 0, before; for (let page; !page || page.length === 1000; before = page.at(-1)?.signature) { page = await ask("getSignaturesForAddress", BOUNTY, { limit: 1000, before }); n += page.length }
  $("tries").textContent = many(n); if ((await ask("getBalance", VAULT)).value >= FULL) $("tries-is").textContent = "transactions on the $500 bounty, and nobody has got the SOL out";
};
for (const f of [npm, pit, vault]) f().catch(() => {});
$("pick").hidden = false;
$("pick").onclick = e => { const b = e.target.closest("button"); if (!b) return; for (const x of $("pick").children) x.setAttribute("aria-pressed", x === b); for (const c of document.querySelectorAll(".card")) c.hidden = !!b.dataset.k && c.dataset.k !== b.dataset.k };
