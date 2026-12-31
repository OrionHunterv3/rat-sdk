"use strict";
(() => {
  const $ = (id) => document.getElementById(id), n = (x) => x.toLocaleString("en-US");
  const KNOWN = {
    hopSOL: "DcPSicnVHinGjScWvT3dARJcnw5q1pyUtdMSnf2hTGK8", Memo: "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr",
    Token: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", "Associated Token": "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL",
    "Token-2022": "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb", Metaplex: "metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s",
    Squads: "SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf", Marinade: "MarBmsSgKXdrN1egZf5sqe1TMai9K1rChYNDJgjq7aD",
    Phoenix: "PhoeNiXZ8ByJGLkxNfZRnkUfjvmuYqLR89jjFHGqdXY", Orca: "whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc",
    Raydium: "CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK", Meteora: "LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo",
    Kamino: "KLend2g3cP87fffoy8q1mQqGKjrxjC8boSyAYavgmjD", Jupiter: "JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4",
  };
  const NAMES = [[1e3, "Just a nibble"], [6e3, "Light eater"], [25e3, "Healthy appetite"], [7e4, "Hungry"], [15e4, "Very hungry"], [Infinity, "Eats everything"]];
  const call = (own) => NAMES.find(([most]) => own < most)[1];
  // From one wedge at 100 units to the whole pile at 400,000, on a log scale.
  const pile = (own) => Math.min(1, Math.max(.03, Math.log(own / 100) / Math.log(4000))) ** 1.5;
  const short = (a) => a.slice(0, 4) + "…" + a.slice(-4);
  const nameOf = (a) => Object.keys(KNOWN).find((k) => KNOWN[k] === a);
  const some = (x, one) => `${n(x)} ${one}${x === 1 ? "" : "s"}`;
  let now = null, turn = 0;

  function facts(w) {
    const li = (...parts) => { const e = document.createElement("li"); e.append(...parts); return e; }, b = (t) => { const e = document.createElement("b"); e.textContent = t; return e; };
    const list = [li("That’s what it eats in a usual transaction.")];
    if (w.total > w.own * 1.02) list.push(li("With the programs that it calls: ", b(n(w.total)), "."));
    if (w.most > w.own * 1.1) list.push(li("Its biggest meal was ", b(n(w.most)), "."));
    list.push(li("From its latest ", b(w.transactions === 1 ? "transaction" : some(w.transactions, "transaction")), "."));
    return list;
  }
  function show(w) {
    now = w;
    $("oops").hidden = true; $("weight").hidden = false;
    $("who").textContent = (w.name ? w.name + ", " : "") + short(w.address) + (w.devnet ? ", on devnet" : "");
    $("size").replaceChildren(n(w.own), Object.assign(document.createElement("small"), { textContent: "compute units" }));
    $("name").textContent = call(w.own) + ".";
    $("facts").replaceChildren(...facts(w));
    $("sample").textContent = `${some(w.calls, "call")} in ${some(w.transactions, "transaction")}, in compute units. The first numbers are the program’s own work. The last column adds the programs that it calls.`;
    $("kinds").replaceChildren(...w.kinds.slice(0, 12).map((k) => {
      const tr = document.createElement("tr"), th = document.createElement("th"), td = (t) => Object.assign(document.createElement("td"), { textContent: t });
      th.scope = "row"; th.textContent = th.title = k.name;
      tr.append(th, td(n(k.calls)), td(n(k.own)), td(k.least === k.most ? "always the same" : `${n(k.least)} to ${n(k.most)}`), td(n(k.total)));
      if (k.calls === 1) tr.children[3].textContent = "one call";
      return tr;
    }));
    $("known").hidden = false;
    Scene.set(pile(w.own));
  }
  function fail(text) { now = null; $("weight").hidden = $("known").hidden = true; $("oops").hidden = false; $("oops").textContent = text; Scene.set(0); }

  async function feed(text, quiet) {
    const mine = ++turn, address = Weigh.address(text);
    if (!address) { fail(text.trim() ? "That doesn’t look like a Solana address. It has 32 to 44 letters and numbers." : "Paste a program’s address first."); done(); return; }
    $("go").disabled = true; $("go").textContent = "Counting";
    try {
      let devnet = false, w = await Count.count(Count.MAINNET, address);
      if (!w && mine === turn) { devnet = true; w = await Count.count(Count.DEVNET, address); }
      if (mine !== turn) return;
      if (!w) throw new Count.Oops("Nobody has used that address yet, on mainnet or devnet.");
      if (!w.calls) throw new Count.Oops("Its latest transactions didn’t run it. Is it a program? If it is, try again after someone uses it.");
      show({ ...w, address, devnet, name: devnet ? undefined : nameOf(address) });
      if (!quiet) history.replaceState(null, "", "#" + address);
    } catch (e) {
      if (mine !== turn) return;
      if (!(e instanceof Count.Oops)) console.error(e);
      fail(e instanceof Count.Oops ? e.message : "Something went wrong. Try again.");
    }
    done();
  }
  function done() { $("go").disabled = false; $("go").textContent = "Feed it"; }

  $("form").onsubmit = (e) => { e.preventDefault(); $("where").blur(); feed($("where").value); };
  const put = (address) => { $("where").value = address; feed(address); };
  for (const b of document.querySelectorAll("[data-try]")) b.onclick = () => put(KNOWN[b.dataset.try]);

  const page = (w) => "https://ratsdk.fun/hungry/#" + w.address;
  $("post").onclick = () => {
    if (!now) return;
    const text = `${now.name || "this solana program"} eats ${n(now.own)} compute units in a usual transaction. the rat says: ${call(now.own).toLowerCase()}`;
    open("https://x.com/intent/post?" + new URLSearchParams({ text, url: page(now) }), "_blank", "noopener");
  };
  const flash = (b, text) => { const was = b.dataset.text ||= b.textContent; b.textContent = text; clearTimeout(b.timer); b.timer = setTimeout(() => (b.textContent = was), 1500); };
  $("link").onclick = async (e) => { const b = e.currentTarget; try { await navigator.clipboard.writeText(page(now)); flash(b, "Copied"); } catch { flash(b, "Couldn’t copy"); } };

  // The picture is what the scale shows now, with the numbers next to it.
  function picture(w) {
    const c = document.createElement("canvas"), g = c.getContext("2d"), css = getComputedStyle(document.documentElement), color = (k) => css.getPropertyValue(k).trim();
    c.width = 1600; c.height = 900;
    g.fillStyle = color("--back"); g.fillRect(0, 0, 1600, 900);
    if (Scene.on) {
      Scene.draw(); const s = $("stage"), k = Math.min(860 / s.width, 800 / s.height);
      const t = document.createElement("canvas"), f = t.getContext("2d"); t.width = Math.round(s.width * k); t.height = Math.round(s.height * k);
      f.drawImage(s, 0, 0, t.width, t.height);
      const fade = f.createLinearGradient(0, t.height * .82, 0, t.height); fade.addColorStop(0, "#000"); fade.addColorStop(1, "transparent");
      f.globalCompositeOperation = "destination-in"; f.fillStyle = fade; f.fillRect(0, 0, t.width, t.height);
      g.drawImage(t, 1590 - t.width, 450 - t.height / 2); }
    const write = (text, y, size, ink, weight = 400) => { let px = size; do { g.font = `${weight} ${px}px system-ui, -apple-system, sans-serif`; px -= 2; } while (g.measureText(text).width > 700); g.fillStyle = ink; g.fillText(text, 90, y); };
    write(w.name || short(w.address), 290, 44, color("--soft"));
    write(n(w.own), 430, 138, color("--strong"), 600);
    write("compute units in a usual transaction" + (w.devnet ? ", on devnet" : ""), 496, 38, color("--soft"));
    write(call(w.own) + ".", 600, 72, color("--red"), 600);
    write("ratsdk.fun/hungry", 800, 36, color("--strong"), 600);
    return c;
  }
  $("save").onclick = (e) => {
    const b = e.currentTarget, w = now;
    if (!w) return;
    picture(w).toBlob((blob) => {
      if (!blob) { flash(b, "Couldn’t save"); return; }
      const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `${w.name || short(w.address).replace("…", "-")}-hungry.png` });
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4); flash(b, "Saved");
    });
  };

  window.Hungry = { picture, facts, call, pile, get now() { return now; } };
  // The address is after a #, so it isn't sent to our server.
  function linked() { const asked = location.hash.slice(1, 200); if (asked) { $("where").value = asked; feed(asked, true); } }
  addEventListener("hashchange", linked);
  Scene.set(.45);
  linked();
})();
