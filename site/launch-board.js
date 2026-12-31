// Lists the coins on mainnet for launch.ratsdk.fun/board, at most once every 5 seconds. The RPC's address is the secret RPC, and stays in here.
const SIZE = 327;
export default {
  async fetch(request, env, context) {
    const url = new URL(request.url); if (request.method !== "GET" || url.pathname !== "/board" || !env.RPC || !env.PROGRAM) return new Response("no", { status: 404 });
    const at = new Request("https://launch.ratsdk.fun/board"), kept = await caches.default.match(at); if (kept) return kept;
    try {
      const r = await fetch(env.RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getProgramAccounts", params: [env.PROGRAM, { encoding: "base64", commitment: "confirmed", filters: [{ dataSize: SIZE }] }] }) }), { result } = await r.json();
      const answer = Response.json(result.map(x => [x.pubkey, x.account.data[0]]), { headers: { "cache-control": "public, max-age=5" } }); context.waitUntil(caches.default.put(at, answer.clone())); return answer;
    } catch { return new Response("Solana didn’t answer", { status: 502 }) } // never the error itself, since it may hold the RPC's address
  },
};
