"use strict";
(() => {
  const $ = (id) => document.getElementById(id), rows = JSON.parse($("data").textContent);
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  const CALLS = { deposit: "Put SOL in", withdraw: "Take SOL out", open: "Open a vault" };
  let call = "deposit", race = 0;

  // The lanes. The fastest takes 1.8 seconds, and the others as much longer as they really are.
  const FASTEST = 1800, LONGEST = 8000;
  $("lanes").innerHTML = rows.map((r) => `<li class="lane${r.ours ? " ours" : ""}"><span class="who">${r.label}<small>${r.with}</small></span><span class="road"><span class="trail"></span><span class="car"><img src="../${r.logo}" alt=""></span></span><span class="time"></span></li>`).join("");
  const lanes = [...$("lanes").children];
  const put = (i, p) => lanes[i].querySelector(".road").style.setProperty("--p", p);
  const time = (i, text, small = "") => { lanes[i].querySelector(".time").innerHTML = text + (small && `<small>${small}</small>`); };
  const ordinal = (n) => n + (["th", "st", "nd", "rd"][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || "th");
  const place = (i) => 1 + rows.filter((r) => r[call] < rows[i][call]).length;
  const best = () => Math.min(...rows.map((r) => r[call] ?? Infinity));
  const list = (names) => names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

  const reset = () => {
    race++;
    $("lights").className = "";
    $("say").textContent = "";
    rows.forEach((r, i) => {
      const missing = r[call] === undefined;
      lanes[i].classList.toggle("out", missing);
      lanes[i].classList.remove("first", "ready");
      put(i, 0);
      time(i, "", missing ? "can’t do this yet" : "");
    });
    $("start").textContent = "Start the race";
  };
  const finish = (i) => {
    lanes[i].classList.toggle("first", place(i) === 1);
    time(i, rows[i][call].toLocaleString("en"), ordinal(place(i)));
  };
  const end = () => {
    const running = rows.flatMap((r, i) => r[call] === undefined ? [] : [i]).sort((a, b) => rows[a][call] - rows[b][call]);
    const winners = running.filter((i) => place(i) === 1), last = running.at(-1);
    $("say").textContent = `${list(winners.map((i) => rows[i].label))} ${winners.length > 1 ? "tie" : "wins"} with ${best().toLocaleString("en")} compute units. ${rows[last].label} needed ${(rows[last][call] / best()).toFixed(1).replace(/\.0$/, "")} times as many.`;
    $("start").textContent = "Race again";
  };
  const go = async () => {
    reset();
    const mine = race, stopped = () => mine !== race, entered = rows.flatMap((r, i) => r[call] === undefined ? [] : [i]);
    if (!calm) {
      $("lights").className = "on";
      entered.forEach((i) => lanes[i].classList.add("ready"));
      const lights = [...$("lights").children];
      lights.forEach((l) => l.classList.remove("lit"));
      for (const light of lights) { light.classList.add("lit"); await wait(420); if (stopped()) return; }
      $("lights").className = "go";
      lanes.forEach((l) => l.classList.remove("ready"));
    }
    const least = best(), needs = (i) => rows[i][call] / least * FASTEST, done = new Set();
    let begin;
    const frame = (now) => {
      if (stopped()) return;
      begin ??= now;
      const at = calm ? LONGEST : now - begin;
      for (const i of entered) {
        if (done.has(i)) continue;
        const p = Math.min(1, at / needs(i));
        put(i, p);
        if (p === 1) { done.add(i); finish(i); }
      }
      if (done.size < entered.length && at < LONGEST) return requestAnimationFrame(frame);
      // The race stops here for whoever is still on the road.
      for (const i of entered) if (!done.has(i)) time(i, rows[i][call].toLocaleString("en"), `${Math.floor(LONGEST / needs(i) * 100)}% there`);
      end();
    };
    requestAnimationFrame(frame);
  };
  $("start").onclick = go;
  for (const [key, title] of Object.entries(CALLS)) {
    const b = document.createElement("button");
    b.type = "button"; b.className = "pick"; b.textContent = title;
    b.setAttribute("aria-pressed", String(key === call));
    b.onclick = () => { call = key; for (const o of $("calls").children) o.setAttribute("aria-pressed", String(o === b)); go(); };
    $("calls").append(b);
  }
  reset();

  // The attacks, in the words of someone who tries them.
  const ATTACKS = [
    ["someone else withdraws", "Take someone else’s money"],
    ["user did not sign", "Take it without a signature"],
    ["vault owned by another program", "Swap in a fake vault"],
    ["withdraw too much", "Take more than is in it"],
    ["withdraw u64::MAX", "Take the biggest number there is"],
    ["deposit u64::MAX", "Put in the biggest number there is"],
    ["deposit more than you have", "Put in more than you have"],
    ["open twice", "Open someone’s vault again"],
    ["unknown tag", "Call something that doesn’t exist"],
    ["short data", "Leave out the amount"],
    ["one account", "Leave out the vault"],
    ["extra", "Add an extra account"],
    ["repeated", "Send the same account twice"],
  ];
  const outcome = (r, key) => key === "extra" ? r.refuses_extra : key === "repeated" ? r.refuses_repeated : r.attacks.includes(key) ? true : undefined;
  const ICON = { yes: '<path d="m4 10.5 4 4 8-9"/>', open: '<circle cx="10" cy="10" r="5.5"/>', na: '<path d="M6 10h8"/>' }, WORD = { yes: "refused", open: "accepted", na: "not tried" };
  $("grid").innerHTML = `<thead><tr><th></th>${ATTACKS.map(([, title], a) => `<th scope="col" title="${title}"${a === 11 ? ' class="choice"' : ""}>${a + 1}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr><th scope="row">${r.label}</th>${ATTACKS.map(([key], a) => {
    const o = outcome(r, key), kind = o === undefined ? "na" : o ? "yes" : "open";
    return `<td class="${kind}${a === 11 ? " choice" : ""}"><svg viewBox="0 0 20 20" role="img" aria-label="${WORD[kind]}">${ICON[kind]}</svg></td>`;
  }).join("")}</tr>`).join("")}</tbody>`;
  const heads = [...$("grid").tHead.rows[0].cells].slice(1), body = [...$("grid").tBodies[0].rows];
  heads.forEach((h, a) => { h.onpointerenter = () => { if (!firing) $("now").textContent = `${a + 1}. ${ATTACKS[a][1]}`; }; });
  let firing = false;
  $("fire").onclick = async () => {
    if (firing) return;
    firing = true;
    $("fire").disabled = true;
    for (const c of $("grid").querySelectorAll(".shown")) c.classList.remove("shown");
    for (const [a, [, title]] of ATTACKS.entries()) {
      $("now").textContent = `${a + 1}. ${title}`;
      heads.forEach((h, n) => h.classList.toggle("hit", n === a));
      if (!calm) await wait(330);
      for (const row of body) { row.cells[a + 1].classList.add("shown"); if (!calm) await wait(28); }
      if (!calm) await wait(260);
    }
    heads.forEach((h) => h.classList.remove("hit"));
    const real = ATTACKS.slice(0, 11).map(([key]) => key), full = rows.filter((r) => real.every((key) => outcome(r, key)));
    $("now").textContent = `Nobody got robbed. ${full.length} of ${rows.length} vaults faced all 11 real attacks and refused every one.`;
    $("fire").textContent = "Fire them again";
    $("fire").disabled = firing = false;
  };
  // They start by themselves once the table is in view.
  const seen = new IntersectionObserver(([e]) => { if (e.isIntersecting) { seen.disconnect(); $("fire").click(); } }, { threshold: .6 });
  seen.observe($("grid"));
})();
