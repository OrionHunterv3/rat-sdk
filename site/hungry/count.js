// Reads how much compute a Solana program uses, from the logs of its latest transactions.
// It sends the address to a public server (an RPC) and nothing else, and it can't change anything.
const Count = (() => {
  "use strict";
  const MAINNET = "https://solana-rpc.publicnode.com", DEVNET = "https://api.devnet.solana.com", ABC = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  class Oops extends Error {}
  async function rpc(url, method, params) {
    for (let i = 0; ; i++) {
      let wait = "The network didn’t answer. Try again in a moment.";
      try {
        const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(12000) });
        if (r.ok) { const j = await r.json(); if ("result" in j) return j.result; }
        if (r.status === 429) wait = "Too many people are asking at once. Try again in a minute.";
      } catch {}
      if (i === 2) throw new Oops(wait);
      await new Promise((go) => setTimeout(go, 500 * 2 ** i));
    }
  }
  function firstByte(text) {
    let n = 0n, ones = 0;
    for (const c of text) n = n * 58n + BigInt(ABC.indexOf(c));
    while (text[ones] === "1") ones++;
    if (ones || !n) return ones ? 0 : undefined;
    const hex = n.toString(16);
    return parseInt(hex.slice(0, hex.length % 2 || 2), 16);
  }
  /** The first byte of each instruction for this program, in the order that they ran. */
  function codes({ transaction: { message }, meta }, program) {
    const keys = [...message.accountKeys, ...(meta.loadedAddresses?.writable ?? []), ...(meta.loadedAddresses?.readonly ?? [])];
    const all = message.instructions.flatMap((x, i) => [x, ...(meta.innerInstructions ?? []).filter((g) => g.index === i).flatMap((g) => g.instructions)]);
    return all.filter((x) => keys[x.programIdIndex] === program).map((x) => firstByte(x.data));
  }
  /** What the program did in a transaction. `own` leaves out what other programs used, and `total` has it. A call that a program makes to itself, like Anchor's events, counts as a part of the one that made it. */
  function calls(t, program) {
    const stack = [], found = [];
    for (const line of t.meta.logMessages ?? []) {
      let m;
      if ((m = /^Program (\w{32,44}) invoke \[\d+\]$/.exec(line))) { const call = { id: m[1], inner: 0, self: stack.at(-1)?.id === m[1], nested: stack.some((c) => c.id === program) }; stack.push(call); if (call.id === program) found.push(call); }
      else if (!stack.length) continue;
      else if ((m = /^Program log: Instruction: (.{1,60})$/.exec(line))) stack.at(-1).name ??= m[1];
      else if ((m = /^Program (\w{32,44}) consumed (\d+) of \d+ compute units$/.exec(line)) && m[1] === stack.at(-1).id) stack.at(-1).total = +m[2];
      else if ((m = /^Program (\w{32,44}) (success$|failed)/.exec(line)) && m[1] === stack.at(-1).id) { const done = stack.pop(); if (stack.length) stack.at(-1).inner += done.self ? done.inner : done.total ?? 0; done.over = true; }
      else if (line === "Log truncated") break;
    }
    let bytes = []; try { bytes = codes(t, program); } catch {}
    const whole = bytes.length === found.length;
    const list = found.map((c, i) => ({ self: c.self, nested: c.nested, name: c.name ?? (whole && bytes[i] !== undefined ? "Instruction " + bytes[i] : "No name"), total: c.total, own: c.total - c.inner, over: c.over })).filter((c) => c.over && c.total !== undefined && !c.self);
    const add = (f) => list.reduce((n, c) => n + f(c), 0);
    return list.length ? { list, own: add((c) => c.own), total: add((c) => c.nested ? 0 : c.total) } : null;
  }
  const middle = (list) => { const s = [...list].sort((a, b) => a - b), h = s.length >> 1; return s.length % 2 ? s[h] : Math.round((s[h - 1] + s[h]) / 2); };
  function sum(meals) {
    const all = meals.flatMap((m) => m.list);
    const groups = new Map();
    for (const c of all) groups.set(c.name, [...(groups.get(c.name) ?? []), c]);
    return { calls: all.length, transactions: meals.length, own: middle(meals.map((m) => m.own)), total: middle(meals.map((m) => m.total)), most: Math.max(...meals.map((m) => m.own)),
      kinds: [...groups].map(([name, l]) => ({ name, calls: l.length, own: middle(l.map((c) => c.own)), total: middle(l.map((c) => c.total)), least: Math.min(...l.map((c) => c.own)), most: Math.max(...l.map((c) => c.own)) })).sort((a, b) => b.calls - a.calls || b.own - a.own) };
  }
  /** Looks at the latest transactions that went through. Null if there are none here. */
  async function count(url, program, want = 40) {
    const list = await rpc(url, "getSignaturesForAddress", [program, { limit: 200 }]);
    if (!list?.length) return null;
    const good = list.filter((s) => !s.err).slice(0, want), all = [];
    for (let i = 0; i < good.length; i += 10) {
      for (const t of await Promise.all(good.slice(i, i + 10).map((s) => rpc(url, "getTransaction", [s.signature, { encoding: "json", maxSupportedTransactionVersion: 1 }]).catch(() => null)))) {
        if (!t || t.meta?.err) continue;
        const c = calls(t, program); if (c) all.push(c);
      }
    }
    return all.length ? sum(all) : { calls: 0 };
  }
  return { count, calls, sum, Oops, MAINNET, DEVNET };
})();
