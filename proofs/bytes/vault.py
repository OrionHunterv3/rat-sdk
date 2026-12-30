"""What the deployed vault can and can't do, proven on its bytes, for every input.

    python proofs/bytes/vault.py [vault_rat.so]
    python proofs/bytes/vault.py vault_close.so close

What this trusts: Z3, the meaning of each instruction in sbpf.py, and how Solana lays out
the input and carries out a call to the System program, which are both written down here.
It doesn't trust rat-sdk, Rattle's compiler, LLVM or rat-build.
"""
import hashlib
import sys
from pathlib import Path as File
from z3 import *
from sbpf import Block, Machine, Refused, bv, load_elf, murmur3

SHA = "4d9a05be15e72d6ac8c61e81c782ec082c3ea19c4c47711fc8cefe70a501584b"
OWNER = "BxJPzSPzezhGV1zZBA1Vzg1h3iHQP2BAzkewgQvRptig"
MAX = 10 << 20  # No account, and no instruction's data, is bigger than 10 MiB.
KEY, HELD_BY, LAMPORTS, LEN, DATA = 8, 40, 72, 80, 88
NAMED = DATA + 40  # The bytes of an account that the vault has any business with.
# Which of the three places hold the same account. The runtime lists a repeat at its first copy.
SHAPES = {"three accounts": (0, 1, 2), "1st = 2nd": (0, 0, 2), "1st = 3rd": (0, 1, 0), "2nd = 3rd": (0, 1, 1), "all the same": (0, 0, 0)}

word = lambda cells, at: Concat(*[cells[at + i] for i in reversed(range(8))])
same = lambda a, i, b, j, n: And(*[a[i + k] == b[j + k] for k in range(n)])
b58 = lambda s: sum("123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz".index(c) * 58 ** i for i, c in enumerate(reversed(s))).to_bytes(32, "big")


def world(shape, ro):
    """Everything the runtime can hand to the program, as blocks of unknown bytes."""
    top, data, size = BitVecVal(0x200001000, 64), BitVec("data", 64), BitVec("size", 64)
    start = BitVecVal(0x400000000, 64)
    fresh = lambda name, n: {i: BitVec(f"{name}.{i}", 8) for i in range(n)}
    blocks = [Block("rodata", bv(0), bv(len(ro)), {i: BitVecVal(b, 8) for i, b in enumerate(ro)}),
              Block("stack", top - 4096, bv(4096), fresh("stack", 4096), True)]
    count = BitVec("count", 64)
    if shape is None:  # Any other number of accounts. Then nothing but the count is modelled, so nothing else may be read.
        blocks.append(Block("count", start, bv(8), {i: Extract(8 * i + 7, 8 * i, count) for i in range(8)}))
        return blocks, [count != 3], {1: start, 2: data, 10: top}
    blocks.append(Block("count", start, bv(8), {i: BitVecVal(3 if i == 0 else 0, 8) for i in range(8)}))
    assume, end, at = [], start + 8, {}
    for i in sorted(set(shape)):
        # Only their order and that they don't overlap: how far apart they are isn't assumed.
        at[i], cells = BitVec(f"at{i}", 64), fresh(f"acc{i}", NAMED)
        n = word(cells, LEN)
        assume += [ULE(end, at[i]), ULE(at[i], bv(1 << 40)), ULE(n, MAX)]
        end = at[i] + DATA + n
        blocks.append(Block(f"acc{i}", at[i], DATA + n, cells, True))
    assume += [ULE(end + 8, data), ULE(data, bv(1 << 40)), data & 7 == 0, ULE(size, MAX)]
    # The data has its length before it. After it are the program's own address and, eight-aligned, the list.
    blocks += [Block("size", data - 8, bv(8), {i: Extract(8 * i + 7, 8 * i, size) for i in range(8)}),
               Block("data", data, size, fresh("data", 9)),
               Block("program", data + size, bv(32), fresh("program", 32)),
               Block("list", (data + size + 39) & bv(-8), bv(24),
                     {8 * k + i: Extract(8 * i + 7, 8 * i, at[shape[k]]) for k in range(3) for i in range(8)})]
    return blocks, assume, {1: start, 2: data, 10: top}


def transfer(vm, p):
    """The one syscall: `sol_invoke_signed_c`. The call has to be a plain transfer from the user to the vault."""
    if any(p.regs[r] is None for r in range(1, 6)):
        raise Refused("a call with a register that was never set")
    R, rd = p.regs, lambda at, n=8: vm.read(p, at, n)
    acc = [vm.blocks[n].at for n in ("acc0", "acc1") if n in vm.blocks]
    if len(acc) != 2:
        raise Refused("a call when the user is the vault")
    i, infos = R[1], R[2]
    metas, info = rd(i + 8), []
    program = [rd(rd(i) + k, 1) for k in range(32)]
    facts = [b == 0 for b in program]  # The System program's address is all zeros.
    facts += [rd(i + 16) == 2, rd(i + 32) == 12, R[3] == 2, R[5] == 0]
    facts += [rd(metas) == acc[0] + KEY, rd(metas + 8, 1) == 1, rd(metas + 9, 1) == 1]
    facts += [rd(metas + 16) == acc[1] + KEY, rd(metas + 24, 1) == 1, rd(metas + 25, 1) == 0]
    for k in (0, 1):
        at, n = infos + 56 * k, rd(acc[k] + LEN)
        facts += [rd(at) == acc[k] + KEY, rd(at + 8) == acc[k] + LAMPORTS, rd(at + 16) == n, rd(at + 24) == acc[k] + DATA, rd(at + 32) == acc[k] + HELD_BY]
    sent = rd(i + 24)
    facts.append(rd(sent, 4) == 2)
    if vm.can(p.conds + [Not(And(*facts))]):
        raise Refused("the call isn't a transfer from the user to the vault")
    amount = rd(sent + 4)
    p.calls.append(amount)
    # The runtime writes the new lamports into the program's input before it goes on. The transfer fails
    # if the user hasn't got that much, or if the vault's lamports wouldn't fit in 64 bits.
    has, held = rd(acc[0] + LAMPORTS), rd(acc[1] + LAMPORTS)
    vm.write(p, acc[0] + LAMPORTS, 8, has - amount)
    vm.write(p, acc[1] + LAMPORTS, 8, held + amount)
    # It can't change registers 6 to 10, and we forget 1 to 5.
    R[0] = bv(0)
    for r in range(1, 6):
        R.pop(r, None)
    p.regs = dict(R)
    return And(ULE(amount, has), ULE(held, bv(-1) - amount))


SYSCALLS = {murmur3(b"sol_invoke_signed_c"): transfer}


class Regs(dict):
    __missing__ = lambda self, k: None


def explore(so, shape, close=False):
    text, ro = load_elf(so)
    blocks, assume, regs = world(shape, ro)
    if close and shape and shape[0] != shape[1]:
        # Closing adds up all the lamports of two accounts. All the SOL there is fits in 64 bits.
        U, V = (word(b.cells, LAMPORTS) for b in blocks if b.name in ("acc0", "acc1"))
        assume.append(ULE(U, bv(-1) - V))
    vm = Machine(text, blocks, assume, SYSCALLS)
    return vm, vm.run(Regs(regs))


def prove(so, say=print, close=False):
    """Raises `Refused` unless every statement below holds on every path. `close` is for the vault that has it."""
    paths = accesses = 0
    opened = deposited = withdrew = closed = False
    covered = set()
    for name, shape in [("not three accounts", None), *SHAPES.items()]:
        vm, done = explore(so, shape, close)
        paths, accesses = paths + len(done), accesses + vm.accesses

        def always(p, fact, why):
            if vm.can(p.conds + [Not(fact)]):
                raise Refused(f"{name}: {why}")

        total = 0
        for p, r0 in done:
            covered |= set(p.trail)
            if not vm.can(p.conds + [r0 == 0]):
                # Solana undoes everything a failed transaction did.
                continue
            always(p, r0 == 0, "a path that both works and fails")
            if shape is None:
                raise Refused("it works without three accounts")
            total += 1
            was = {i: vm.blocks[f"acc{i}"].cells for i in set(shape)}
            now = {i: p.mem[f"acc{i}"] for i in set(shape)}
            say(f"  works: {name}, {len(p.trail)} instructions")
            if shape[0] == shape[1]:
                raise Refused("it works with the vault as its own user")
            user, vault = shape[0], shape[1]
            U, V, u, v = was[user], was[vault], now[user], now[vault]
            d = vm.blocks["data"].cells
            size, amount = BitVec("size", 64), word(d, 1)
            signed = U[1] != 0
            owns = same(V, DATA, U, KEY, 32)
            lam = lambda c: word(c, LAMPORTS)
            left = lambda c: word(c, DATA + 32)
            always(p, signed, "it works without the user's signature")
            always(p, same(V, HELD_BY, p.mem["program"], 0, 32), "it works on a vault that isn't the program's")
            always(p, word(V, LEN) == 40, "it works on data that isn't a vault")

            if close and not v[LEN].eq(V[LEN]):
                # Closed: by its owner, who signed and asked for exactly that. All of it goes to them, and nothing is left.
                always(p, And(owns, size == 1, d[0] == 3, lam(u) == lam(U) + lam(V), ULE(lam(U), lam(u)), lam(v) == 0,
                              word(v, LEN) == 0, *[v[HELD_BY + i] == 0 for i in range(32)]), "a wrong close")
                for i in set(shape):
                    may = {vault: range(HELD_BY, DATA), user: range(LAMPORTS, LAMPORTS + 8)}.get(i, ())
                    for k in range(NAMED):
                        if k not in may and not now[i][k].eq(was[i][k]):
                            always(p, now[i][k] == was[i][k], f"byte {k} of account {i} can change")
                closed = True
                continue
            took, gave = ULT(lam(v), lam(V)), len(p.calls) == 1
            # 1. Less in the vault: only a withdrawal, by its owner, who signed, of what they asked for, to them.
            always(p, Implies(took, And(signed, owns, size == 9, d[0] == 2, lam(v) == lam(V) - amount, ULE(amount, lam(V)),
                                        lam(u) == lam(U) + amount, ULE(amount, left(V)), left(v) == left(V) - amount)), "the vault can lose SOL")
            # 2. Lamports move only between these two, one way, and none appear, vanish or wrap around.
            up, down = And(ULE(lam(U), lam(u)), ULE(lam(v), lam(V))), And(ULE(lam(u), lam(U)), ULE(lam(V), lam(v)))
            always(p, And(down if gave else up, lam(U) + lam(V) == lam(u) + lam(v),
                          lam(u) - lam(U) == lam(V) - lam(v)), "lamports don't add up")
            # 3. A new owner: only for a vault that was all zeros and signed. It becomes the user.
            empty = And(*[V[DATA + i] == 0 for i in range(40)])
            always(p, Or(same(v, DATA, V, DATA, 32), And(empty, V[1] != 0, size == 1, d[0] == 0, same(v, DATA, U, KEY, 32))), "the owner can change")
            # 4. The recorded balance: only a deposit raises it, by what the vault gets from the user, and it can't wrap.
            if gave:
                always(p, And(signed, owns, size == 9, d[0] == 1, p.calls[0] == amount, left(v) == left(V) + amount, ULE(left(V), left(v)),
                              ULE(amount, lam(U)), lam(u) == lam(U) - amount, lam(v) == lam(V) + amount), "a wrong deposit")
            else:
                always(p, left(V) - left(v) == lam(V) - lam(v), "the recorded balance is wrong")
            # 5. No other byte of any account changes.
            may = {vault: set(range(LAMPORTS, LAMPORTS + 8)) | set(range(DATA, DATA + 40)), user: set(range(LAMPORTS, LAMPORTS + 8))}
            for i in set(shape):
                for k in range(NAMED):
                    if k not in may.get(i, ()) and not now[i][k].eq(was[i][k]):
                        always(p, now[i][k] == was[i][k], f"byte {k} of account {i} can change")
            opened |= vm.can(p.conds + [Not(same(v, DATA, V, DATA, 32))])
            withdrew |= vm.can(p.conds + [took])
            deposited |= gave
        if shape == (0, 1, 2):
            # 6. It isn't safe just by refusing: the owner can always take out what the vault has recorded and holds.
            U, V = vm.blocks["acc0"].cells, vm.blocks["acc1"].cells
            d, size, amount = vm.blocks["data"].cells, BitVec("size", 64), word(vm.blocks["data"].cells, 1)
            asks = [U[1] == 1, same(V, HELD_BY, vm.blocks["program"].cells, 0, 32), word(V, LEN) == 40, same(V, DATA, U, KEY, 32), size == 9]
            fits = lambda a: ULE(amount, bv(-1) - a)
            out = asks + [d[0] == 2, ULE(amount, word(V, DATA + 32)), ULE(amount, word(V, LAMPORTS)), fits(word(U, LAMPORTS))]
            into = asks + [d[0] == 1, fits(word(V, DATA + 32)), ULE(amount, word(U, LAMPORTS)), fits(word(V, LAMPORTS))]
            for p, r0 in done:
                if vm.can(p.conds + out + [r0 != 0]):
                    raise Refused("the owner's withdrawal can fail")
                if vm.can(p.conds + into + [r0 != 0]):
                    raise Refused("the owner's deposit can fail")
                if close and vm.can(p.conds + asks[:-1] + [size == 1, d[0] == 3, r0 != 0]):
                    raise Refused("the owner can't always close it")
            # 7. The vault with the prize: its owner's key is known, so whoever takes from it signed with that key.
            key = [V[DATA + i] == b for i, b in enumerate(b58(OWNER))]
            for p, r0 in done:
                now = p.mem["acc1"]
                lost = Or(ULT(word(now, LAMPORTS), word(V, LAMPORTS)), *[now[DATA + i] != V[DATA + i] for i in range(32)])
                holder = And(U[1] != 0, *[U[KEY + i] == b for i, b in enumerate(b58(OWNER))])
                if vm.can(p.conds + key + [r0 == 0, lost, Not(holder)]):
                    raise Refused("the prize can be taken")
            # The paths cover every input: no input is left without one.
            if vm.can([Not(Or(*[And(*p.conds) for p, _ in done]))]):
                raise Refused("an input that no path covers")
    if not (opened and deposited and withdrew and closed == close):
        raise Refused("it can't open, deposit, withdraw or close at all")
    n = len(so and load_elf(so)[0]) // 8
    return dict(paths=paths, accesses=accesses, covered=covered, slots=n)


if __name__ == "__main__":
    so = File(sys.argv[1] if len(sys.argv) > 1 else File(__file__).with_name("bounty.so")).read_bytes()
    print("sha256", hashlib.sha256(so).hexdigest(), "= the bounty's vault" if hashlib.sha256(so).hexdigest() == SHA else "= NOT the bounty's vault")
    r = prove(so, close=sys.argv[2:] == ["close"])
    text = load_elf(so)[0]
    real = [k for k in range(r["slots"]) if not (k and text[8 * k - 8] == 0x18)]
    print(f"proven: {len(real)} instructions, {len(r['covered'])} of them reached, {r['paths']} paths, {r['accesses']} memory accesses")
    print("never reached:", sorted(set(real) - r["covered"]) or "none")
