// The page around port.js. Nothing you paste leaves your browser, and links are only read from GitHub.
import { port } from "./port.js";
import { zip } from "./zip.js";

const $ = (id) => document.getElementById(id);
const EXAMPLES = "https://github.com/solana-foundation/program-examples/tree/dbda10716155e8a00ca2023d8660c32035bf17c4/";
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
let made, link = "", turn = 0;

const say = (text, bad = false) => (($("say").textContent = text), $("say").classList.toggle("bad", bad));
class Told extends Error {}

/** `owner/repo`, or any link to a repo, a folder or a file in it. */
function place(text) {
  const m = /^(?:https?:\/\/)?(?:www\.)?(?:github\.com\/)?([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:\/(?:tree|blob)\/([^/?#]+)(?:\/([^?#]*))?)?\/?(?:[?#].*)?$/.exec(text.trim());
  if (!m || /^(https?:|github\.com)$/.test(m[1])) throw new Told("That isn’t a GitHub link. Try one like github.com/you/your-program.");
  return { repo: `${m[1]}/${m[2]}`, ref: m[3] ?? "HEAD", path: decodeURIComponent(m[4] ?? "").replace(/\/$/, "") };
}
async function get(url) {
  let r;
  try {
    r = await fetch(url);
  } catch {
    throw new Told("I couldn’t reach GitHub. Are you online?");
  }
  if (r.ok) return r;
  if (r.status === 404 || r.status === 409) throw new Told("GitHub has no public repo or branch there. For a private one, paste the code.");
  if (r.status === 403 || r.status === 429) {
    const at = Number(r.headers.get("x-ratelimit-reset")) * 1000;
    throw new Told(`GitHub only allows so many lookups an hour. Paste the code, or try again${at ? ` at ${new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` : " later"}.`);
  }
  throw new Told(`GitHub said no (${r.status}). Try again in a minute, or paste the code.`);
}

/** The programs in a repo: each one's folder, and its files. */
async function programs({ repo, ref, path }, read) {
  const { tree, truncated } = await (await get(`https://api.github.com/repos/${repo}/git/trees/${encodeURIComponent(ref)}?recursive=1`)).json();
  const files = tree.filter((f) => f.type === "blob" && f.path.endsWith(".rs") && f.size < 400_000).map((f) => f.path);
  const all = files.filter((f) => /(^|\/)src\/lib\.rs$/.test(f)).map((f) => f.slice(0, -"src/lib.rs".length));
  // A link to a file means the program that it's in.
  const inside = all.filter((d) => d.startsWith(path ? `${path}/` : "") || `${path}/`.startsWith(d || "\0"));
  const likely = inside.filter((d) => /(^|\/)programs\//.test(d));
  const some = (likely.length ? likely : inside).slice(0, 60);
  const libs = await Promise.all(some.map((d) => read(`${d}src/lib.rs`)));
  const found = some.filter((_, i) => libs[i].includes("#[program]")).map((d) => ({ dir: d, files: files.filter((f) => f.startsWith(`${d}src/`)) }));
  if (!found.length) throw new Told(truncated ? "That repo is too big to look through. Link to the program’s folder, or paste the code." : "I found no Anchor program there. Link to the folder with its Cargo.toml, or paste the code.");
  return found;
}

async function load(text) {
  const mine = ++turn;
  $("choose").replaceChildren();
  $("go").disabled = true;
  say("Looking through the repo…");
  try {
    const where = place(text);
    const raw = `https://raw.githubusercontent.com/${where.repo}/${encodeURIComponent(where.ref)}/`;
    const read = async (file) => (await get(raw + file.split("/").map(encodeURIComponent).join("/"))).text();
    const found = await programs(where, read);
    if (mine !== turn) return;
    const open = async ({ dir, files }) => {
      const own = ++turn;
      say("Reading the program…");
      try {
        const lib = `${dir}src/lib.rs`;
        const texts = await Promise.all([lib, ...files.filter((f) => f !== lib)].slice(0, 200).map(read));
        if (own !== turn) return;
        link = `https://github.com/${where.repo}/tree/${where.ref}/${dir}`.replace(/\/$/, "");
        show(texts.join("\n\n"));
      } catch (e) {
        if (own === turn) fail(e);
      }
    };
    if (found.length === 1) return await open(found[0]);
    say(`There are ${found.length} Anchor programs in there. Which one?`);
    // Its folder's name, or the example's name where several folders are called the same.
    const last = found.map((p) => p.dir.replace(/\/$/, "").split("/").at(-1) || where.repo);
    const titles = last.map((t, i) => (last.indexOf(t) === last.lastIndexOf(t) ? t : found[i].dir.replace(/(\/anchor)?\/programs\/.*$/, "").split("/").at(-1) || t));
    $("choose").replaceChildren(...found.map((p, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "pick";
      b.textContent = titles[i];
      b.title = p.dir;
      b.onclick = () => {
        for (const x of $("choose").children) x.setAttribute("aria-pressed", String(x === b));
        open(p);
      };
      return b;
    }));
  } catch (e) {
    if (mine === turn) fail(e);
  } finally {
    $("go").disabled = false;
  }
}
function fail(e) {
  if (!(e instanceof Told)) console.error(e);
  say(e.message, true);
}

/** Colours code. It only ever makes text, so nothing in a program can become part of the page. */
const PARTS = /(\/\/[^\n]*)|(b?"(?:\\.|[^"\\])*")|\b(use|pub|mod|fn|let|mut|struct|enum|impl|const|return|if|else|match|for|in|as|self|crate|super|Ok|Err)\b|\b(\d[\d_]*)\b/g;
function paint(pre, code) {
  const made = document.createDocumentFragment();
  let at = 0, todo = false;
  for (const m of code.matchAll(PARTS)) {
    made.append(code.slice(at, m.index));
    const span = document.createElement("span");
    if (m[1]) todo = m[1].startsWith("// STILL TO DO") || (todo && m[1].startsWith("// - "));
    span.className = m[1] ? (todo ? "t" : "c") : m[2] ? "s" : m[3] ? "k" : "n";
    span.textContent = m[0];
    made.append(span);
    at = m.index + m[0].length;
  }
  made.append(code.slice(at));
  pre.replaceChildren(made);
  pre.scrollTo(0, 0);
}
function look(which) {
  $("stage").dataset.show = which;
  for (const b of document.querySelectorAll(".swap button")) b.setAttribute("aria-pressed", String(b.dataset.show === which));
}
const soft = (t) => (t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) ** 2);

/** The rat runs down the window, and what it has passed is ported. */
function run(done) {
  const stage = $("stage"), own = turn;
  if (calm) return look("after"), done(1);
  look("run");
  const start = performance.now(), LONG = 2600;
  const step = (now) => {
    if (own !== turn) return;
    const t = Math.min(1, Math.max(0, (now - start) / LONG)), rat = $("rat");
    const lap = t * 3, back = Math.floor(lap) % 2 === 1, x = back ? 1 - (lap % 1) : lap % 1;
    stage.style.setProperty("--y", `${soft(t) * stage.clientHeight}px`);
    rat.style.setProperty("--x", `${x * (stage.clientWidth - 74)}px`);
    rat.style.transform = `translateY(${-Math.abs(Math.sin(now / 55)) * 5}px) scaleX(${back ? -1 : 1}) rotate(${Math.sin(now / 55) * 4}deg)`;
    done(soft(t));
    if (t < 1) requestAnimationFrame(step);
    else look("after");
  };
  requestAnimationFrame(step);
}

function show(source) {
  try {
    made = port(source);
  } catch (e) {
    return fail(e);
  }
  turn++;
  $("choose").querySelector("[aria-pressed=true]") ?? $("choose").replaceChildren();
  say("");
  $("file").textContent = made.name;
  paint($("before"), source);
  paint($("after"), made.code);
  const RING = 2 * Math.PI * 9, rings = [];
  $("each").replaceChildren(...made.each.map((it) => {
    const li = document.createElement("li"), b = document.createElement("button");
    b.type = "button";
    const share = it.checks + it.left.length ? it.checks / (it.checks + it.left.length) : 1;
    b.classList.toggle("full", !it.left.length);
    b.innerHTML = `<svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><circle cx="11" cy="11" r="9"/><circle cx="11" cy="11" r="9" stroke-dasharray="${RING}" stroke-dashoffset="${RING}"/></svg><span class="name"></span><small></small>`;
    rings.push([b.querySelector("circle + circle"), RING * (1 - share)]);
    b.querySelector(".name").textContent = it.name;
    b.querySelector("small").textContent = it.left.length ? `${it.left.length} left` : "all checks";
    b.onclick = () => {
      look("after");
      const after = $("after"), walk = document.createTreeWalker(after, NodeFilter.SHOW_TEXT);
      // The name follows the word `fn`, which is a span of its own.
      for (let n; (n = walk.nextNode()); ) {
        if (n.data.startsWith(` ${it.name}(`) && n.previousSibling?.textContent === "fn") {
          const spot = document.createRange();
          spot.selectNode(n);
          after.scrollBy({ top: spot.getBoundingClientRect().top - after.getBoundingClientRect().top - 18, behavior: calm ? "auto" : "smooth" });
          break;
        }
      }
    };
    li.append(b);
    return li;
  }));
  $("result").classList.add("on");
  $("share").hidden = !link;
  if (link) history.replaceState(null, "", `?p=${encodeURIComponent(link.replace("https://github.com/", "")).replaceAll("%2F", "/")}`);
  else history.replaceState(null, "", location.pathname);
  const top = $("result").getBoundingClientRect().top;
  if (top > innerHeight * 0.45 || top < 0) scrollBy({ top: top - 90, behavior: calm ? "auto" : "smooth" });
  run((t) => {
    $("checks").textContent = Math.round(made.checks * t);
    $("left").textContent = Math.round(made.left * t);
    if (t > 0.3) for (const [ring, to] of rings) ring.style.strokeDashoffset = to;
  });
}

$("ask").onsubmit = (e) => {
  e.preventDefault();
  if ($("link").value.trim()) load($("link").value);
  else $("link").focus();
};
for (const b of document.querySelectorAll("[data-try]")) b.onclick = () => (($("link").value = EXAMPLES + b.dataset.try), load($("link").value));
$("open-paste").onclick = () => {
  const on = $("paste").classList.toggle("on");
  $("open-paste").setAttribute("aria-expanded", String(on));
  if (on) $("source").focus();
};
$("go-paste").onclick = () => {
  turn++;
  link = "";
  $("choose").replaceChildren();
  if ($("source").value.trim()) show($("source").value);
  else say("Paste the program’s code first.", true);
};
for (const b of document.querySelectorAll(".swap button")) b.onclick = () => (turn++, look(b.dataset.show), ($("checks").textContent = made.checks), ($("left").textContent = made.left));

async function copied(button, text) {
  const was = button.textContent;
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = "Copied";
  } catch {
    button.textContent = "Couldn’t copy";
  }
  setTimeout(() => (button.textContent = was), 1400);
}
$("copy").onclick = () => copied($("copy"), made.code);
$("share").onclick = () => copied($("share"), location.href);
$("zip").onclick = async () => {
  const name = made.name.replaceAll("_", "-"), get = async (f) => (await fetch(f)).text();
  const [manifest, build, solana] = await Promise.all([get("Cargo.toml.txt"), get("build.rs.txt"), get("solana.rs.txt")]);
  const readme = `# ${made.name}\n\nPorted from Anchor${link ? ` (${link})` : ""} by https://ratsdk.fun/port.\n\nThis is a start. Each instruction in \`src/lib.rt\` refuses to run until you write it, and lists what couldn't be ported.\n\nBuild it with Solana's tools (3.0.13 or later):\n\n    cargo build-sbf --arch v3 --tools-version v1.59\n`;
  const blob = zip({ "Cargo.toml": manifest.replace("NAME", name), "build.rs": build, "solana.rs": solana, "src/lib.rt": made.code, "README.md": readme }, name);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${name}-rat.zip`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
};

const asked = new URLSearchParams(location.search).get("p");
if (asked) ($("link").value = `github.com/${asked}`), load(asked);
