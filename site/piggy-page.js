"use strict";
const $ = (id) => document.getElementById(id);
const SOL = 1_000_000_000, DAY = 86_400;
const show = (n) => (Number(n) / SOL).toLocaleString("en-US", { maximumFractionDigits: 2 }) + " SOL";
const WHY = {
  10: "They can’t sign as you.", 11: "Your friend never said yes.", 12: "It’s still locked.",
  13: "That’s more than there is.", 14: "It’s over your limit for the day.", 15: "You haven’t been gone long enough.",
};
const ready = WebAssembly.instantiateStreaming(fetch("rules.wasm")).then((w) => w.instance.exports);

// ---- What you picked, which is also what a link carries
const TICKS = ["lock", "most", "friend", "heir"];
const clamp = (id, low) => Math.min(1000, Math.max(low, Number($(id).value) || low));
function picked() {
  const on = Object.fromEntries(TICKS.map((t) => [t, $("r-" + t).checked]));
  return { holds: clamp("holds", 1), lock: on.lock ? +$("lock").value : 0, most: on.most ? clamp("most", 0.1) : 0, friend: on.friend, heir: on.heir ? +$("quiet").value : 0 };
}
function link() {
  const p = picked();
  return `${location.origin}${location.pathname}#${[p.holds, p.lock, p.most, +p.friend, p.heir].join("-")}`;
}
function load() {
  const m = location.hash.match(/^#(\d+(?:\.\d+)?)-(\d+)-(\d+(?:\.\d+)?)-([01])-(\d+)$/);
  if (!m) return;
  const [holds, lock, most, friend, heir] = m.slice(1).map(Number);
  $("holds").value = holds; $("holds").value = clamp("holds", 1);
  if ([7, 30, 365].includes(lock)) { $("r-lock").checked = true; $("lock").value = lock; }
  if (most) { $("r-most").checked = true; $("most").value = most; $("most").value = clamp("most", 0.1); }
  $("r-friend").checked = !!friend;
  if ([180, 365].includes(heir)) { $("r-heir").checked = true; $("quiet").value = heir; }
  $("title").innerHTML = "A friend dares you <em>to rob this.</em>";
  $("lead").textContent = "These are the rules they picked. Send in the thieves and see who gets away with it, then make your own.";
}

// ---- The bank. Every answer comes from the proven rules, and this only keeps the balance.
function bank(rules, p) {
  let balance = BigInt(Math.round(p.holds * SOL)), day = 0n, spent = 0n;
  const most = BigInt(Math.round(p.most * SOL)), opens = BigInt(p.lock * DAY);
  return {
    get balance() { return balance; },
    most,
    take({ owner = false, friend = false, at, amount }) {
      const now = BigInt(at), today = rules.spent_today(now, day, spent);
      const no = Number(rules.may_take(owner, p.friend, friend, now, opens, amount, balance, today, most));
      if (no) return no;
      if (now - day >= BigInt(DAY)) day = now;
      spent = today + amount;
      balance -= amount;
      return 0;
    },
    inherit({ heir = false, at }) {
      const no = Number(rules.may_inherit(heir, BigInt(at), 0n, BigInt(p.heir * DAY)));
      if (!no) balance = 0n;
      return no;
    },
  };
}

// ---- The thieves. Each one finds the bank full.
function thieves(rules, p) {
  const full = BigInt(Math.round(p.holds * SOL)), list = [];
  const add = (who, attack, why, key) => {
    const b = bank(rules, p), no = attack(b);
    list.push({ who, got: full - b.balance, why: why || WHY[no], key: !!key });
  };
  // With the key they ask for all of it, and then for as much as a day allows.
  const grab = (b, at) => { const no = b.take({ owner: true, at, amount: b.balance }); return no === 14 && b.most ? b.take({ owner: true, at, amount: b.most < b.balance ? b.most : b.balance }) || 0 : no; };
  add("A stranger asks for everything", (b) => b.take({ at: 60, amount: b.balance }));
  add("Someone steals your key, tonight", (b) => grab(b, 3600), "", true);
  add("They keep your key for a whole month", (b) => { let no = 0; for (let d = 0; d < 30 && b.balance; d++) no = grab(b, 3600 + d * DAY); return no; }, "", true);
  if (p.friend) add("Your friend goes behind your back", (b) => b.take({ friend: true, at: 400 * DAY, amount: b.balance }));
  if (p.heir) {
    add("A stranger says you left it to them", (b) => b.inherit({ at: 1000 * DAY }), "They aren’t the one you chose.");
    add("The person you chose comes a day early", (b) => b.inherit({ heir: true, at: (p.heir - 1) * DAY }));
  }
  return list;
}

let turn = 0;
const full = (p) => BigInt(Math.round(p.holds * SOL));
async function rob() {
  const id = ++turn, rules = await ready, p = picked(), list = thieves(rules, p);
  if (id !== turn) return;
  Scene.stop();
  $("sum").textContent = "";
  $("thieves").replaceChildren();
  if ($("stage").getBoundingClientRect().top < 0) $("stage").scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "center" });
  for (const { who, got, why, key } of list) {
    const row = () => {
      if (id !== turn) return;
      const make = (tag, textContent) => Object.assign(document.createElement(tag), { textContent });
      const li = make("li", ""), left = full(p) - got;
      li.className = got ? "lost" : "";
      li.append(make("b", who), make("i", got ? "−" + show(got) : "got nothing"), make("small", !got ? why : left ? `Your limit saved the other ${show(left)}.` : "It’s empty."));
      $("thieves").append(li);
      $("inside").textContent = show(left);
      $("inside").classList.toggle("lost", !!got);
    };
    $("who").textContent = who;
    $("inside").textContent = show(full(p));
    $("inside").classList.remove("lost");
    if (calm || !Scene.on) row();
    else await Scene.act({ key, got: !!got, coins: Math.max(1, Math.round(Number(got) / Number(full(p)) * 5)) }, row);
    if (id !== turn) return;
  }
  const worst = list.reduce((a, t) => (t.got > a ? t.got : a), 0n), all = worst === full(p);
  $("who").textContent = "";
  $("sum").textContent = !worst ? "Nobody got a thing." : all && !p.most && !p.lock && !p.friend ? `One stolen key and all ${show(worst)} is gone. Add a rule.` : all ? `It holds for a while, but in a month they get all ${show(worst)}. Add a rule.` : `The worst thief gets ${show(worst)} of your ${show(full(p))}.`;
  $("dare").classList.add("on");
}

function paint() {
  for (const t of TICKS) $("r-" + t).closest("li").classList.toggle("on", $("r-" + t).checked);
  turn++;
  Scene.stop();
  Scene.set(picked());
  $("who").textContent = "";
  $("inside").textContent = show(full(picked()));
  $("inside").classList.remove("lost");
  $("thieves").replaceChildren();
  $("sum").textContent = "";
}
for (const e of $("rules").querySelectorAll("input, select")) e.addEventListener("input", () => {
  if (["lock", "most"].includes(e.id)) $("r-" + e.id).checked = true;
  if (e.id === "quiet") $("r-heir").checked = true;
  paint();
});
$("rob").onclick = rob;
$("dare").onclick = async () => {
  const url = link();
  try {
    if (navigator.share && matchMedia("(pointer: coarse)").matches) await navigator.share({ title: "Rob my piggy bank", url });
    else { await navigator.clipboard.writeText(url); $("dare").textContent = "Link copied"; setTimeout(() => { $("dare").textContent = "Dare a friend"; }, 1800); }
  } catch {}
};
load();
paint();
