"""Every small change to the money rules: one operator or one number at a time.

python3 proofs/sneak.py write    # Makes a crate for each change, in proofs/sneak.
python3 proofs/sneak.py run      # What each change does, next to the real code. Needs rustc.
python3 proofs/sneak.py read events.json...  # What Rattle said, from Bazel's build events. Writes sneak.json.
"""
import json, re, shutil, subprocess, sys, tempfile
from pathlib import Path
from urllib.parse import unquote, urlparse

here = Path(__file__).parent
RULES = {
    "rules": ["after_deposit", "after_withdraw"],
    "escrow": ["may_make", "are_right", "may_take"],
    "staking": ["may_open", "may_stake", "time_staked", "reward"],
    "swap": ["quick"],
    "curve": ["fee", "buy", "sell"],
}
OTHER = {
    "<": ["<=", ">"], "<=": ["<", ">="], ">": [">=", "<"], ">=": [">", "<="], "==": ["!="], "!=": ["=="],
    "+": ["-"], "-": ["+"], "*": ["+"], "/": ["*"], "%": ["/"], "||": ["&&"], "&&": ["||"], "<<": [">>"], ">>": ["<<"], "!": [""],
}
TOKEN = re.compile(r"//.*|[A-Za-z_]\w*|0x[0-9a-f_]+|\d[\d_]*|<=|>=|==|!=|<<|>>|&&|\|\||->|=>|::|\S")

def others(token, before):
    if token[0].isdigit():
        if before == "." or token.startswith("0x"):
            return []
        n = int(token.replace("_", ""))
        return [str(n + 1)] + ([str(n - 1)] if n else [])
    return OTHER.get(token, [])

def changes():
    found = []
    for crate, names in RULES.items():
        text = (here / crate / "src/lib.rt").read_text()
        for name in names:
            start = re.search(rf"^(?:pub )?fn {name}\(.*?^\{{\n", text, flags=re.S | re.M).end()
            before = ""
            for t in TOKEN.finditer(text, start, text.index("\n}\n", start)):
                if t[0].startswith("//"):
                    continue
                for new in others(t[0], before):
                    found.append({"id": f"c{len(found):03}", "crate": crate, "fn": name, "at": t.start() - start, "old": t[0], "new": new,
                                  "text": text[:t.start()] + new + text[t.end():]})
                before = t[0]
    return found

def write():
    shutil.rmtree(here / "sneak", ignore_errors=True)
    for c in changes():
        to = here / "sneak" / c["id"]
        shutil.copytree(here / c["crate"], to)
        build = to / "BUILD.bazel"
        build.write_text(build.read_text().replace(f'"{c["crate"]}"', f'"{c["id"]}"'))
        for f in to.rglob("*.antt"):
            f.write_text(f.read_text().replace(f'Rattle.{c["crate"]}.', f'Rattle.{c["id"]}.'))
        (to / "src/lib.rt").write_text(c["text"])
    print(len(changes()), "changes")

def plain(text):
    """The code without its contracts, which is what Rust compiles."""
    text = re.sub(r"^\s*(ensures|requires)\b.*\}\s*$", "", text, flags=re.M)
    text = re.sub(r"^(//!.*|#\[total\]|#!\[.*)$", "", text, flags=re.M)
    return text.replace("pub struct Trade", "#[derive(Debug)] pub struct Trade").replace("\nfn ", "\npub fn ")

def run():
    """Tries every change on a grid of inputs, everyday ones first, and keeps the first where it differs."""
    cs = changes()
    code = ["#![allow(warnings)]"]
    for crate in RULES:
        code.append(f"mod {crate} {{ {plain((here / crate / 'src/lib.rt').read_text())} }}")
    code += [f"mod {c['id']} {{ {plain(c['text'])} }}" for c in cs]
    code.append(Path(here / "sneak.rs").read_text())
    code.append("fn main() { std::panic::set_hook(Box::new(|_| {}));")
    code += [f"{c['fn']}!({c['id']}, {c['crate']});" for c in cs]
    code.append("}")
    with tempfile.TemporaryDirectory() as d:
        (Path(d) / "main.rs").write_text("\n".join(code))
        subprocess.run(["rustc", "--edition=2021", "-Copt-level=1", "-Coverflow-checks=off", "-o", f"{d}/main", f"{d}/main.rs"], check=True)
        lines = subprocess.run([f"{d}/main"], check=True, capture_output=True, text=True).stdout.splitlines()
    does = {i: json.loads(r) for i, r in (l.split(" ", 1) for l in lines)}
    assert set(does) == {c["id"] for c in cs}
    return does

def read(files):
    said, errors = {}, {}
    for file in files:
        for line in Path(file).read_text().splitlines():
            e = json.loads(line)
            if "targetCompleted" in e["id"]:
                label = e["id"]["targetCompleted"]["label"]
                if "/sneak/" in label:
                    said[label.split("/")[-1].split(":")[0]] = e.get("completed", {}).get("success", False)
            if "actionCompleted" in e["id"] and not e.get("action", {}).get("success"):
                label = e["id"]["actionCompleted"]["label"]
                if "/sneak/" in label and "stderr" in e["action"]:
                    log = Path(unquote(urlparse(e["action"]["stderr"]["uri"]).path)).read_text(errors="replace")
                    errors[label.split("/")[-1].split(":")[0]] = re.sub(r"\x1b\[[0-9;]*m", "", log)
    does, out = run(), []
    for c in changes():
        i = c["id"]
        assert i in said, f"Rattle never tried {i}"
        assert said[i] or i in errors, f"{i} failed without saying why"
        c.pop("text")
        out.append(c | {"accepted": said[i], "error": errors.get(i, "")[:4000], "does": does[i]})
    (here / "sneak.json").write_text(json.dumps(out, indent=1))
    for c in out:
        print("ACCEPTED" if c["accepted"] else "refused ", c["id"], c["fn"], repr(c["old"]), "->", repr(c["new"]), "at", c["at"], json.dumps(c["does"]))

if __name__ == "__main__":
    {"write": write, "run": lambda: print("\n".join(f"{k} {json.dumps(v)}" for k, v in run().items())), "read": lambda: read(sys.argv[2:])}[sys.argv[1]]()
