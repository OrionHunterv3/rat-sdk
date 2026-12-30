"""Checks sbpf.py and the runtime's rules in vault.py against Solana's own virtual machine.

    python proofs/bytes/agree.py [vault_rat.so] < calls.json

For each real call, exactly one path has to fit, with the same answer and the same bytes afterwards.
"""
import collections
import json
import sys
from pathlib import Path as File
from z3 import *
from vault import DATA, NAMED, explore, word

so = File(sys.argv[1] if len(sys.argv) > 1 else File(__file__).with_name("bounty.so")).read_bytes()
known, tally, used = {}, collections.Counter(), set()
number = lambda t: simplify(t).as_long()
for c in json.load(sys.stdin):
    before, data = c["before"], bytes.fromhex(c["data"])
    keys = [a["key"] for a in before]
    shape = tuple(keys.index(k) for k in keys) if len(keys) == 3 else None
    if shape not in known:
        known[shape] = explore(so, shape)
    vm, done = known[shape]
    put = [(BitVec("count", 64), BitVecVal(len(keys), 64)), (BitVec("size", 64), BitVecVal(len(data), 64))]
    at, room = 0x400000008, {}
    for i, a in enumerate(before):
        if keys.index(a["key"]) < i:
            at += 8
            continue
        d = bytes.fromhex(a["data"])
        raw = bytes([255, a["signer"], a["writable"], 0]) + bytes(4) + bytes.fromhex(a["key"]) + bytes.fromhex(a["by"]) + int(a["lamports"]).to_bytes(8, "little") + len(d).to_bytes(8, "little") + d
        room[i] = raw
        put += [(BitVec(f"at{i}", 64), BitVecVal(at, 64))] + [(BitVec(f"acc{i}.{n}", 8), BitVecVal(raw[n] if n < len(raw) else 0, 8)) for n in range(NAMED)]
        at += DATA + (len(d) + 7) // 8 * 8 + 10240 + 8
    put += [(BitVec("data", 64), BitVecVal(at + 8, 64))]
    put += [(BitVec(f"data.{n}", 8), BitVecVal(data[n] if n < len(data) else 0, 8)) for n in range(9)]
    put += [(BitVec(f"program.{n}", 8), BitVecVal(b, 8)) for n, b in enumerate(bytes.fromhex(c["program"]))]
    fits = [(n, p, r0) for n, (p, r0) in enumerate(done) if is_true(simplify(substitute(And(*p.conds, True), *put)))]
    assert len(fits) == 1, (len(fits), c)
    n, p, r0 = fits[0]
    used.add((shape, n))
    r0 = number(substitute(r0, *put))
    if r0:
        assert c["code"] == r0, (r0, c)
        tally["both refuse, with the same error"] += 1
    elif c["code"] == 0:
        for i, raw in room.items():
            got = bytearray(number(substitute(p.mem[f"acc{i}"][n], *put)) if n < NAMED else raw[n] for n in range(len(raw)))
            if p.calls and i < 2:  # What the System program then does with the call.
                amount = number(substitute(p.calls[0], *put))
                lamports = int.from_bytes(got[72:80], "little") + (amount if i else -amount)
                got[72:80] = lamports.to_bytes(8, "little")
            x = c["after"][i]
            assert got[8:40].hex() + got[40:72].hex() == x["key"] + x["by"] and got[DATA:].hex() == x["data"], c
            assert int.from_bytes(got[72:80], "little") == int(x["lamports"]), c
        tally["both do it, and every byte is the same"] += 1
    else:
        # The program was fine with it, and then Solana's own rules stopped it.
        assert c["code"] is None and any(w in c["other"] for w in ("insufficient", "read-only account", "readonly", "privilege", "spent", "custom program error: 0x1", "carries data", "invalid", "missing")), c
        tally["Solana itself stops it: " + c["other"].split(" failed: ")[-1]] += 1
for k, n in tally.most_common():
    print(f"{n:6} {k}")
print(f"{sum(tally.values())} calls, no difference. They took {len(used)} of the paths")
