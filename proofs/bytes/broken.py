"""Breaks the vault one instruction at a time, and checks that the proof notices.

    python proofs/bytes/broken.py [vault_rat.so [part parts]]

A change can also make no difference to what's proven. A person has looked at each of those in the
bounty's vault, and `HARMLESS` says why it can't lose SOL. Any other one fails the check.
"""
import multiprocessing
import struct
import sys
from pathlib import Path as File
from sbpf import Refused, load_elf
from vault import prove

HARMLESS = {
    **dict.fromkeys((45, 47, 49, 51, 53, 88, 90, 107), "only which error a refusal gives"),
    **dict.fromkeys((141, 143), "a field that Solana ignores in a call"),
    160: "where the seeds are, when there are none",
    12: "whether the third account can be one of the others. It's never read",
}
NOP = struct.pack("<BBhi", 0x05, 0, 0, 0)


def changes(so):
    text, _ = load_elf(so)
    base, k = so.index(text), 0
    while k < len(text) // 8:
        op, r, off, imm = struct.unpack_from("<BBhi", text, 8 * k)
        new = {}
        if op & 7 == 5 and op not in (0x05, 0x85, 0x95):
            new = {"never jumps": NOP, "always jumps": struct.pack("<BBhi", 0x05, 0, off, 0)}
            other = {1: 5, 5: 1, 11: 10, 10: 11, 2: 3}[op >> 4]
            new["compares wrongly"] = struct.pack("<BBhi", other << 4 | op & 15, r, off, imm)
            if not op & 8:
                new["another number"] = struct.pack("<BBhi", op, r, off, imm + 1)
        elif op & 7 in (2, 3):
            new = {"doesn't write": NOP, "writes elsewhere": struct.pack("<BBhi", op, r, off + 8, imm)}
            if op & 7 == 2:
                new["another number"] = struct.pack("<BBhi", op, r, off, imm + 1)
        elif op & 7 == 1:
            new = {"reads elsewhere": struct.pack("<BBhi", op, r, off + 8, imm)}
        elif op & 7 == 7:
            new = {"skipped": NOP}
            if op & 8 and op >> 4 in (0, 1):
                new["adds for subtracts, or the other way"] = struct.pack("<BBhi", op ^ 0x10, r, off, imm)
            if not op & 8:
                new["another number"] = struct.pack("<BBhi", op, r, off, imm + 1)
        for what, b in new.items():
            yield k, what, so[:base + 8 * k] + b + so[base + 8 * k + 8:]
        k += 2 if op == 0x18 else 1


def attempt(change):
    k, what, so = change
    try:
        prove(so, say=lambda _: None)
        return k, what, None
    except Refused as e:
        return k, what, str(e)


if __name__ == "__main__":
    so = File(sys.argv[1] if len(sys.argv) > 1 else File(__file__).with_name("bounty.so")).read_bytes()
    prove(so, say=lambda _: None)
    part, parts = map(int, sys.argv[2:4]) if len(sys.argv) > 3 else (0, 1)
    todo = list(changes(so))[part::parts]
    with multiprocessing.Pool() as pool:
        got = pool.map(attempt, todo, chunksize=1)
    why = {}
    for k, what, e in got:
        if e:
            e = e.split(": ", 1)[-1]
            why[e] = why.get(e, 0) + 1
    print(f"{len(got)} broken vaults, {sum(why.values())} refused")
    for e, n in sorted(why.items(), key=lambda x: -x[1]):
        print(f"  {n:3} {e}")
    left = [(k, what) for k, what, e in got if not e]
    for k, what in left:
        print(f"  harmless: {k} {what}: {HARMLESS.get(k, 'NOBODY HAS LOOKED AT THIS ONE')}")
    sys.exit(any(k not in HARMLESS for k, _ in left))
