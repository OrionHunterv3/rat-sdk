"""Checks sbpf.py and the runtime's rules in vault.py against Solana's own virtual machine.

    python proofs/bytes/agree.py [vault_rat.so] < calls.json
    python proofs/bytes/agree.py vault_close.so close < calls.json

For each real call, exactly one path has to fit, with the same answer and the same bytes afterwards.
"""
import collections
import json
import multiprocessing
import sys
from pathlib import Path as File
from z3 import *
from vault import DATA, NAMED, explore

so = File(sys.argv[1] if len(sys.argv) > 1 else File(__file__).with_name("bounty.so")).read_bytes()
close = sys.argv[2:] == ["close"]
known, needs = {}, {}


def names(t):
    """The unknowns in a formula. Each formula is looked at once, and `known` keeps it alive."""
    if t.get_id() not in needs:
        found, seen, todo = {}, set(), [t]
        while todo:
            x = todo.pop()
            if x.get_id() in seen:
                continue
            seen.add(x.get_id())
            if is_const(x) and x.decl().kind() == Z3_OP_UNINTERPRETED:
                found[x.decl().name()] = x
            todo += x.children()
        needs[t.get_id()] = t, found
    return needs[t.get_id()][1]


def fill(t, call):
    """The formula with this call's numbers in it."""
    return simplify(substitute(t, *[(x, BitVecVal(call[n], x.size())) for n, x in names(t).items()]))


def compare(c):
    """What happened, and which path it took. Fails if the model and Solana differ."""
    before, data = c["before"], bytes.fromhex(c["data"])
    keys = [a["key"] for a in before]
    shape = tuple(keys.index(k) for k in keys) if len(keys) == 3 else None
    if shape not in known:
        known[shape] = explore(so, shape, close)
    vm, done = known[shape]
    put = {"count": len(keys), "size": len(data)}
    at, room = 0x400000008, {}
    for i, a in enumerate(before):
        if keys.index(a["key"]) < i:
            at += 8
            continue
        d = bytes.fromhex(a["data"])
        raw = bytes([255, a["signer"], a["writable"], 0]) + bytes(4) + bytes.fromhex(a["key"]) + bytes.fromhex(a["by"]) + int(a["lamports"]).to_bytes(8, "little") + len(d).to_bytes(8, "little") + d
        room[i] = raw
        put |= {f"at{i}": at} | {f"acc{i}.{n}": raw[n] if n < len(raw) else 0 for n in range(NAMED)}
        at += DATA + (len(d) + 7) // 8 * 8 + 10240 + 8
    put["data"] = at + 8
    put |= {f"data.{n}": data[n] if n < len(data) else 0 for n in range(9)}
    put |= {f"program.{n}": b for n, b in enumerate(bytes.fromhex(c["program"]))}
    number = lambda t: fill(t, put).as_long()
    fits = [(n, p, r0) for n, (p, r0) in enumerate(done) if all(is_true(fill(q, put)) for q in p.conds)]
    assert len(fits) == 1, (len(fits), c)
    n, p, r0 = fits[0]
    path = shape, n
    r0 = number(r0)
    if r0 and not p.stopped:
        if c["code"] == r0:
            return "both refuse, with the same error", path
        else:
            # The program had already written to the vault when it refused, and Solana stops it at that write.
            wrote = any(not p.mem["acc1"][n].eq(vm.blocks["acc1"].cells[n]) for n in range(NAMED))
            assert c["code"] is None and "read-only account" in c["other"] and wrote and not before[1]["writable"], (r0, c)
            return "both refuse: Solana at the first write to a read-only vault, the program a little later", path
    after, asked = {}, None
    for i, raw in room.items():
        after[i] = bytearray(number(p.mem[f"acc{i}"][n]) if n < NAMED else raw[n] for n in range(len(raw)))
    # Solana's own rules, which come after the program's. Each is worked out from the input alone.
    stop = [f"account {i} is read-only" for i in room if after[i] != room[i] and not before[i]["writable"]]
    if p.calls:
        asked, user, vault = number(p.calls[0]), before[0], before[1]
        stop += ["the System program isn't there"] * (bytes(32).hex() not in keys)
        stop += ["the user can't pay: it's read-only"] * (not user["writable"]) + ["the vault is read-only"] * (not vault["writable"])
        stop += ["the user isn't a plain wallet"] * (user["by"] != bytes(32).hex() or user["data"] != "")
        stop += ["the user hasn't got that much"] * (asked > int(user["lamports"]))
        # The path says that the call fails exactly when Solana's own reason to refuse the amount is there.
        assert p.stopped == (asked > int(user["lamports"])), c
    # An account can't be left with some lamports, but less than Solana's minimum for its size.
    poor = lambda raw: 0 < int.from_bytes(raw[72:80], "little") < (128 + len(raw) - DATA) * 6960
    stop += [f"account {i} is left with less than the minimum" for i in room if poor(after[i]) and not poor(room[i])]
    if c["code"] == 0:
        assert not stop, (stop, c)
        for i in room:
            x, got = c["after"][i], after[i]
            assert got[8:40].hex() + got[40:72].hex() == x["key"] + x["by"] and got[DATA:DATA + int.from_bytes(got[80:88], "little")].hex() == x["data"], c
            assert int.from_bytes(got[72:80], "little") == int(x["lamports"]), c
        return "both do it, and every byte is the same", path
    elif not stop:
        # Writing the same bytes to a read-only account is refused too, and that leaves no difference to see.
        assert not (before[0]["writable"] and before[1]["writable"]), c
        return "Solana stops it, as expected: a write that changes nothing, to a read-only account", path
    else:
        # Only a transfer of more than there is has a number of its own, the System program's 1.
        assert c["code"] is None or c["code"] == 1 and "the user hasn't got that much" in stop, (stop, c)
        return "Solana stops it, as expected: " + stop[0], path


if __name__ == "__main__":
    with multiprocessing.Pool() as pool:
        got = pool.map(compare, json.load(sys.stdin), chunksize=50)
    for what, n in collections.Counter(what for what, _ in got).most_common():
        print(f"{n:6} {what}")
    print(f"{len(got)} calls, no difference. They took {len({path for _, path in got})} of the paths")
