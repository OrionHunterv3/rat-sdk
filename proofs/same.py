"""Checks that the proven rules are the same code as the rules that ship.

It splits each file into tokens and items, so a comment or a string can't pass for code. Whatever
could make the compiler use other code than what is compared here is an error: two items with one
name, `#[cfg]`, `#[path]`, or a file that is somewhere else than it should be.

It compares code, not what is proven about it. The contracts are in `proofs`, for people to read.
"""
import re
import sys
from pathlib import Path

root = Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).parent.parent).resolve()
OPEN, CLOSE = "([{", ")]}"
TOKEN = re.compile(r"""(?P<skip>\s+|//[^\n]*)|(?P<block>/\*)|(?P<raw>\b[bc]?r(?P<marks>\#*)".*?"(?P=marks))|[bc]?"(?:\\.|[^"\\])*"|b?'(?:\\[^\n]+?|[^\\'\n])'|'\w+|\w+|.""", re.S | re.X)

# The functions that the proofs trust instead of proving, exactly as they ship. If one changes, somebody has to read it again.
TRUSTED = """
fn byte(input: Raw, at: usize) -> u8 { unsafe { *input.add(at) } }
fn word(input: Raw, at: usize) -> usize { unsafe { *(input.add(at) as *const u64) as usize } }
fn equal(a: &[u8], b: &[u8]) -> bool { unsafe { same(&*a.as_ptr().cast(), &*b.as_ptr().cast()) } }
fn zero(a: &[u8]) -> bool { unsafe { is_empty(&*a.as_ptr().cast()) } }
fn is_empty(state: &[u8; STATE]) -> bool {
    let word = |i: usize| unsafe { (state.as_ptr() as *const u64).add(i).read_unaligned() };
    word(0) | word(1) | word(2) | word(3) | word(4) == 0
}
fn refuse(code: u64) -> u64 {
    core::sync::atomic::compiler_fence(core::sync::atomic::Ordering::SeqCst);
    code
}
fn same(a: &Address, b: &Address) -> bool {
    let (a, b) = (a.as_ptr() as *const u64, b.as_ptr() as *const u64);
    let at = |p: *const u64, i| unsafe { p.add(i).read_unaligned() };
    at(a, 0) == at(b, 0) && at(a, 1) == at(b, 1) && at(a, 2) == at(b, 2) && at(a, 3) == at(b, 3)
}
"""


def tokens(text, name):
    out, at = [], 0
    while at < len(text):
        m = TOKEN.match(text, at)
        at = m.end()
        if m["block"]:
            depth = 1
            while depth:
                n = re.compile(r"/\*|\*/").search(text, at)
                if not n:
                    sys.exit(f"{name}: a comment never ends")
                depth, at = depth + (1 if n[0] == "/*" else -1), n.end()
        elif not m["skip"]:
            out.append(m[0])
    return out


def items(name, text=None):
    """Every function, constant and struct outside of other items, as its tokens."""
    t = tokens((root / name).read_text() if text is None else text, name)
    found, i = {}, 0

    def end(i):
        """Just after the bracket that closes the one at `i`."""
        depth = 0
        while i < len(t):
            depth += (t[i] in OPEN) - (t[i] in CLOSE)
            i += 1
            if depth == 0:
                return i
        sys.exit(f"{name}: a bracket never closes")

    def until(i, stops):
        while i < len(t) and t[i] not in stops:
            i = end(i) if t[i] in OPEN else i + 1
        if i == len(t):
            sys.exit(f"{name}: an item never ends")
        return i

    for a, b in zip(t, t[1:]):
        if a == "[" and b in ("cfg", "cfg_attr", "path"):
            sys.exit(f"{name}: `#[{b}]` could make the compiler use other code")
    while i < len(t):
        start = i
        if t[i] == "#":
            i = end(i + 1 + (t[i + 1] == "!"))
            continue
        if t[i] == "pub":
            i = end(i + 1) if t[i + 1] == "(" else i + 1
            continue
        while t[i] in ("unsafe", "extern", "async") or t[i][0] == '"' or t[i] == "const" and t[i + 1] in ("fn", "unsafe", "extern"):
            i += 1
        what = t[i]
        if what == "fn":
            key = t[i + 1]
            i = until(i, ("{", ";", "requires", "ensures"))
            code = t[start:i]
            while t[i] in ("requires", "ensures"):  # Only in a proof. The build takes these out as well.
                i = end(until(i, "{"))
            if t[i] != "{":
                sys.exit(f"{name}: {key} has no body")
            j = end(i)
            code, i = (code, t[i:j]), j
        elif what in ("const", "static", "struct"):
            key = t[i + 1]
            i = until(i, "{;") if what == "struct" else until(i, ";")
            i = end(i) if t[i] == "{" else i + 1
            code = t[start:i]
        else:
            i = until(i, "{;")
            i = end(i) if t[i] == "{" else i + 1
            continue
        if key in found:
            sys.exit(f"{name}: there are two of {key}")
        found[key] = code
    return found


trusted = items("TRUSTED", TRUSTED)
trusted_for = {"zero": ["is_empty"], "equal": ["same"]}


def same(proof, code, reads, also=(), built=()):
    """`reads` are the functions whose bodies differ on purpose. `also` has the rest of the code, and `built` is where the
    compiler finds `code`, if that's a link to it."""
    proven, used = items(proof), {}
    for name in (code, *also):
        for key, item in items(name).items():
            if key in used:
                sys.exit(f"{code}: there are two of {key}, one of them in {name}")
            used[key] = item
    for name in (code, *also):
        if (root / name).is_symlink():
            sys.exit(f"{name} is a link to another file")
    for name in built:
        if (root / name).resolve() != root / code:
            sys.exit(f"{name} isn't {code}")
    for name in built or [code]:
        crate = root / Path(name).parent
        if crate.name == "src":
            lib = tokens((crate / "lib.rt").read_text(), f"{crate}/lib.rt")
            module = f" mod {Path(name).stem} ; "
            items((crate / "lib.rt").relative_to(root))  # No `#[path]` or `#[cfg]` there either.
            if name != "sdk/src/lib.rt" and module not in f" {' '.join(lib)} ":
                sys.exit(f"{crate}/lib.rt doesn't use {name}")
    if not any(isinstance(item, tuple) for item in proven.values()):
        sys.exit(f"{proof} proves nothing")
    for key, item in proven.items():
        if key not in used:
            sys.exit(f"{proof} proves what {code} doesn't have: {key}")
        given = used[key]
        if key in reads:
            for k in (key, *trusted_for.get(key, ())):
                if used[k] != trusted[k]:
                    sys.exit(f"{k} isn't the one that the proofs trust:\n  {' '.join(sum(used[k], []))}")
            item, given = item[0], given[0]
        if item != given:
            show = lambda x: " ".join(sum(x, []) if isinstance(x, tuple) else x)
            sys.exit(f"{key} differs:\n  proven: {show(item)}\n  used:   {show(given)}")
    functions = lambda x: {k for k, v in x.items() if isinstance(v, tuple)}
    print("same code:", ", ".join(k for k in proven if k not in reads and k in functions(proven)), "| trusted reads:", ", ".join(reads) or "none",
          "| not proven:", ", ".join(sorted(functions(items(code)) - set(proven))) or "none")


if __name__ == "__main__":
    same("proofs/rules/src/lib.rt", "rules.rt", [], built=["vault-rat/src/rules.rt", "vault-token/src/rules.rt", "vault-close/src/rules.rt"])
    same("proofs/walk/src/lib.rt", "sdk/src/walk.rt", ["byte", "word"])
    same("proofs/checks/src/lib.rt", "vault-rat/src/checks.rt", ["refuse", "equal", "zero"], ["rules.rt", "sdk/src/lib.rt"], built=["vault-rat/src/checks.rt", "vault-close/src/checks.rt"])
    same("proofs/curve/src/lib.rt", "launchpad/curve.rt", [], built=["launchpad/rat/src/curve.rt"])
    same("proofs/extensions/src/lib.rt", "sdk/src/extensions.rt", [])
    same("proofs/escrow/src/lib.rt", "escrow/src/checks.rt", ["refuse", "same"], ["sdk/src/lib.rt"])
    same("proofs/swap/src/lib.rt", "amm/src/rules.rt", [])
    same("proofs/staking/src/lib.rt", "staking/src/rules.rt", ["refuse"], ["sdk/src/lib.rt"])
    same("proofs/piggy/src/lib.rt", "piggy/rules.rt", [])
