"""Changes the shipped code in ways that must not get past `same.py`. Most come from issues 5 and 9."""
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

root = Path(__file__).parent.parent
checks, rules, lib = "vault-rat/src/checks.rt", "rules.rt", "vault-rat/src/lib.rt"
shipped = (root / checks).read_text()
at = shipped.index("pub fn may_use")
real = shipped[at:]
fake = "pub fn may_use(data: &[u8], user: &[u8]) -> u64 {\n    0\n}\n"
withdraw = "pub fn after_withdraw(balance: u64, amount: u64) -> Option<u64> {"


def swap(name, old, new):
    def change(to):
        text = (to / name).read_text()
        assert old in text, (name, old)
        (to / name).write_text(text.replace(old, new, 1))
    return change


def link(to):
    (to / "evil.rt").write_text((to / rules).read_text().replace("amount <= balance", "true"))
    (to / "vault-rat/src/rules.rt").unlink()
    (to / "vault-rat/src/rules.rt").symlink_to("../../evil.rt")


BROKEN = {
    "a rule that differs": swap(checks, real, fake),
    "the proven rule in a comment": swap(checks, real, f"{fake}/*\n{real}*/\n"),
    "the proven rule in a string": swap(checks, real, f'{fake}const OLD: &str = r#"\n{real}"#;\n'),
    "the proven rule for another target": swap(rules, withdraw, f"#[cfg(any())]\n{withdraw}"),
    "two of one rule": swap(checks, real, fake + real),
    "a rule with the same name in another file": swap("sdk/src/lib.rt", "pub type Address", f"{fake}\npub type Address"),
    "a constant with the same name in another file": swap("sdk/src/lib.rt", "pub type Address", "pub const WRONG_OWNER: u64 = 13;\npub type Address"),
    "a constant that differs": swap(rules, "WRONG_OWNER: u64 = 13", "WRONG_OWNER: u64 = 0"),
    "a link to other rules": link,
    "a module from another file": swap(lib, "mod checks;", '#[path = "evil.rt"]\nmod checks;'),
    "rules that aren't used": swap(lib, "mod checks;", ""),
    "a trusted read that differs": swap(checks, "unsafe { same(&*a.as_ptr().cast(), &*b.as_ptr().cast()) }", "true"),
    "what a trusted read uses": swap("sdk/src/lib.rt", "at(a, 3) == at(b, 3)", "true"),
    "code after a brace in the first column": swap("launchpad/curve.rt", "pub fn sell(", "pub fn sell2() {\n{\n}\n}\npub fn sell("),
}


def refused(to):
    r = subprocess.run([sys.executable, root / "proofs/same.py", to], capture_output=True, text=True)
    assert r.returncode in (0, 1) and "Traceback" not in r.stderr, r.stderr
    return r.stderr.strip().split("\n")[0]


wrong = 0
for name, change in {"nothing changed": None, **BROKEN}.items():
    with tempfile.TemporaryDirectory() as folder:
        to = Path(folder).resolve()
        for f in subprocess.run(["git", "ls-files", "*.rt"], cwd=root, capture_output=True, text=True, check=True).stdout.split():
            (to / f).parent.mkdir(parents=True, exist_ok=True)
            shutil.copy(root / f, to / f, follow_symlinks=False)
        if change:
            change(to)
        why = refused(to)
    # A harmless extra function is fine, and so is nothing at all.
    fine = bool(why) == (change is not None and name != "code after a brace in the first column")
    wrong += not fine
    print("ok   " if fine else "WRONG", name, "->", why or "accepted")
sys.exit(wrong > 0)
