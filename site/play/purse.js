// The line that shows this browser's test SOL, and gets more of it.
import { balance, brief, faucet, key, mine, net, seen, sol } from "./pocket.js";
export const purse = { has: 0 };
const box = document.getElementById("purse"), make = (tag, words, more = {}) => Object.assign(document.createElement(tag), { textContent: words }, more);
let note = "";
export async function refill(words = "") {
  note = words;
  const at = mine();
  if (at) purse.has = await balance(at).catch(() => purse.has);
  draw();
}
function draw(busy) {
  const at = mine(), get = make("button", busy ? "Getting it…" : "Get free test SOL", { type: "button", className: "b s", disabled: !!busy, onclick: more });
  const has = make("strong", sol(purse.has)), line = make("span", " test SOL");
  line.prepend(has);
  dispatchEvent(new Event("purse"));
  if (net.main) return box.replaceChildren(...at ? [make("strong", `${sol(purse.has)} SOL`), make("a", `Wallet ${brief(at)}`, { href: seen(at), target: "_blank", rel: "noopener" }), make("button", "Use another wallet", { type: "button", className: "a", onclick: () => net.connect(true).catch(e => refill(e.message)) })] : [make("button", "Connect a wallet", { type: "button", className: "b go", onclick: () => net.connect().catch(e => refill(e.message)) })], ...note ? [make("span", note)] : []);
  box.replaceChildren(line, ...purse.has < 20_000_000 ? [get] : []);
  if (at) box.append(make("a", `Wallet ${brief(at)}`, { href: seen(at), target: "_blank", rel: "noopener", title: "This wallet lives in this browser and is only for test SOL" }));
  if (note) box.append(make("span", note, { role: "status" }), make("a", "Solana’s own faucet gives more", { href: "https://faucet.solana.com", target: "_blank", rel: "noopener" }), make("button", "Copy my address", { type: "button", className: "a", onclick: e => navigator.clipboard.writeText(mine()).then(() => { e.target.textContent = "Copied" }, () => {}) }));
}
async function more() {
  note = ""; draw(true);
  try { await faucet(await key()); await refill() } catch (e) { await refill(e.message) }
}
/** Makes sure that there are this many lamports, and asks the faucet if there aren't. */
export async function need(k, lamports, say) {
  purse.has = await balance(k.at);
  if (purse.has >= lamports) return;
  if (net.main) { draw(); throw Error(`This needs ${sol(lamports)} SOL and you have ${sol(purse.has)}.`) }
  say("Getting you free test SOL…");
  try { await faucet(k) } catch (e) { throw Error(`This needs ${sol(lamports)} test SOL and you have ${sol(purse.has)}. ${e.message}`) }
  await refill();
  if (purse.has < lamports) throw Error(`This needs ${sol(lamports)} test SOL and you have ${sol(purse.has)}.`);
}
draw();
