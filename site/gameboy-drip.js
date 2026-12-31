// The worker at ratsdk.fun/gameboy/drip: 0.02 test SOL for a new Game Boy, or 0.003 for a rat runner. Its key only has devnet SOL, which is worth nothing.
// Solana's devnet doesn't answer Cloudflare, so the page brings the blockhash, this signs one fixed transfer, and the page sends it.
const GIFT = 20_000_000, SMALL = 3_000_000, LETTERS = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function from58(text) {
  if (typeof text !== "string" || text.length > 44 || ![...text].every(c => LETTERS.includes(c))) return null;
  const out = [];
  for (const c of text) { let n = LETTERS.indexOf(c); for (let i = 0; i < out.length; i++) { n += out[i] * 58; out[i] = n & 255; n >>= 8 } while (n) { out.push(n & 255); n >>= 8 } }
  for (const c of text) { if (c !== "1") break; out.push(0) }
  return out.length === 32 ? out.reverse() : null;
}
const answer = (status, body) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

export default {
  async fetch(request, env, context) {
    if (request.method !== "POST" || request.headers.get("origin") !== "https://ratsdk.fun") return answer(403, { error: "Only from the page." });
    const { to, blockhash, small } = await request.json().catch(() => ({})), address = from58(to), hash = from58(blockhash);
    if (!address || !hash) return answer(400, { error: "That isn’t an address and a blockhash." });
    const seen = [request.headers.get("cf-connecting-ip") ?? "", to].map(x => new Request(`https://ratsdk.fun/gameboy/drip/${encodeURIComponent(x)}`));
    for (const s of seen) if (await caches.default.match(s)) return answer(429, { error: "You had some already. Come back in an hour." });
    const [seed, me] = env.KEY.split(" ").map(t => [...atob(t)].map(c => c.charCodeAt(0)));
    const data = new Uint8Array(12); data[0] = 2; new DataView(data.buffer).setUint32(4, small === true ? SMALL : GIFT, true);
    const message = Uint8Array.from([1, 0, 1, 3, ...me, ...address, ...new Array(32).fill(0), ...hash, 1, 2, 2, 0, 1, 12, ...data]);
    const key = await crypto.subtle.importKey("pkcs8", Uint8Array.from([48, 46, 2, 1, 0, 48, 5, 6, 3, 43, 101, 112, 4, 34, 4, 32, ...seed]), "Ed25519", false, ["sign"]);
    const sig = new Uint8Array(await crypto.subtle.sign("Ed25519", key, message));
    for (const s of seen) context.waitUntil(caches.default.put(s, new Response("1", { headers: { "cache-control": "max-age=3600" } })));
    return answer(200, { transaction: btoa(String.fromCharCode(1, ...sig, ...message)) });
  },
};
