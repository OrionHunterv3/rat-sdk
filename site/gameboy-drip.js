// The worker at ratsdk.fun/gameboy/drip: 0.005 test SOL for a new Game Boy or a rat runner, the same for everyone. Its key only has devnet SOL, which is worth nothing.
// Solana's devnet doesn't answer Cloudflare, so the page brings the blockhash, this signs one fixed transfer, and the page sends it.
const GIFT = 5_000_000, asking = new Set(), LETTERS = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function from58(text) {
  if (typeof text !== "string" || text.length > 44 || ![...text].every(c => LETTERS.includes(c))) return null;
  const out = [];
  for (const c of text) { let n = LETTERS.indexOf(c); for (let i = 0; i < out.length; i++) { n += out[i] * 58; out[i] = n & 255; n >>= 8 } while (n) { out.push(n & 255); n >>= 8 } }
  for (const c of text) { if (c !== "1") break; out.push(0) }
  return out.length === 32 ? out.reverse() : null;
}
const answer = (status, body) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

export default {
  async fetch(request, env) {
    if (request.method !== "POST" || !["https://ratsdk.fun", "https://launch.ratsdk.fun"].includes(request.headers.get("origin"))) return answer(403, { error: "Only from the page." });
    const { to, blockhash } = await request.json().catch(() => ({})), address = from58(to), hash = from58(blockhash);
    if (!address || !hash) return answer(400, { error: "That isn’t an address and a blockhash." });
    const seen = [request.headers.get("cf-connecting-ip") ?? "", to].map(x => new Request(`https://ratsdk.fun/gameboy/drip/${encodeURIComponent(x)}`));
    // Asked before anything waits, so two questions at once can't both get through here. The note for the hour is written before anything is signed.
    // It holds for one Cloudflare location. That's enough for SOL that is worth nothing.
    const names = seen.map(s => s.url), again = () => answer(429, { error: "You had some already. Come back in an hour." });
    if (names.some(n => asking.has(n))) return again();
    for (const n of names) asking.add(n);
    try {
      for (const s of seen) if (await caches.default.match(s)) return again();
      for (const s of seen) await caches.default.put(s, new Response("1", { headers: { "cache-control": "max-age=3600" } }));
    } finally { for (const n of names) asking.delete(n) }
    const [seed, me] = env.KEY.split(" ").map(t => [...atob(t)].map(c => c.charCodeAt(0)));
    const data = new Uint8Array(12); data[0] = 2; new DataView(data.buffer).setUint32(4, GIFT, true);
    const message = Uint8Array.from([1, 0, 1, 3, ...me, ...address, ...new Array(32).fill(0), ...hash, 1, 2, 2, 0, 1, 12, ...data]);
    const key = await crypto.subtle.importKey("pkcs8", Uint8Array.from([48, 46, 2, 1, 0, 48, 5, 6, 3, 43, 101, 112, 4, 34, 4, 32, ...seed]), "Ed25519", false, ["sign"]);
    const sig = new Uint8Array(await crypto.subtle.sign("Ed25519", key, message));
    return answer(200, { transaction: btoa(String.fromCharCode(1, ...sig, ...message)) });
  },
};
