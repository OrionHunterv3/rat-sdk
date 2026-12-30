"""Runs a compiled Solana program on every input at once.

It reads the bytes that are deployed, not the source, and follows every path through them
with Z3. Each register and each byte of memory is a formula over the input. An instruction,
a syscall or a memory access that isn't modelled here stops the check: it never guesses.
"""
import struct
from z3 import *

M = 1 << 64
bv = lambda n: BitVecVal(n % M, 64)


class Refused(Exception):
    pass


def load_elf(e):
    """The program's instructions and its read-only data, from a strict SBPF v3 file."""
    need = lambda ok, why: None if ok else (_ for _ in ()).throw(Refused(why))
    need(e[:6] == b"\x7fELF\x02\x01", "not a little-endian 64-bit ELF")
    entry, ph = struct.unpack_from("<QQ", e, 24)
    need(struct.unpack_from("<I", e, 48)[0] == 3, "not SBPF v3")
    text = ro = None
    for k in range(struct.unpack_from("<H", e, 56)[0]):
        kind, flags, off, at, _, size, mem, _ = struct.unpack_from("<IIQQQQQQ", e, ph + 56 * k)
        if kind != 1:
            continue
        need(size == mem and off + size <= len(e), "a segment that isn't all in the file")
        if at == 1 << 32 and flags == 1:
            text = e[off:off + size]
        elif at == 0 and flags == 4:
            ro = e[off:off + size]
        else:
            raise Refused("an unknown segment")
    need(text and len(text) % 8 == 0 and entry == 1 << 32, "no code, or it doesn't start at the top")
    return text, ro or b""


class Block:
    """Some bytes in a row. `at` and `size` can be formulas, and `cells` holds the bytes we named."""

    def __init__(self, name, at, size, cells, writable=False):
        self.name, self.at, self.size, self.cells, self.writable = name, at, size, cells, writable


class Path:
    def __init__(self, pc, regs, conds, mem, calls, trail):
        self.pc, self.regs, self.conds, self.mem, self.calls, self.trail = pc, regs, conds, mem, calls, trail
        self.stopped = False  # Whether a call failed, which ends the program.

    def fork(self, pc, cond=None):
        return Path(pc, dict(self.regs), self.conds + ([cond] if cond is not None else []),
                    {k: dict(v) for k, v in self.mem.items()}, list(self.calls), list(self.trail))


class Machine:
    def __init__(self, text, blocks, assume, syscalls):
        self.text, self.blocks, self.assume, self.syscalls = text, {b.name: b for b in blocks}, assume, syscalls
        self.accesses = 0
        if not self.can([]):
            raise Refused("no input at all fits the description")
        for i, a in enumerate(blocks):
            for b in blocks[:i]:
                if self.can([Not(Or(ULE(a.at + a.size, b.at), ULE(b.at + b.size, a.at)))]):
                    raise Refused(f"{a.name} and {b.name} could overlap")

    def solver(self, conds):
        s = Solver()
        s.set("timeout", 60000)
        s.add(*self.assume, *conds)
        return s

    def can(self, conds):
        r = self.solver(conds).check()
        if r == unknown:
            raise Refused("Z3 gave up")
        return r == sat

    def find(self, p, at, n, write):
        """The one block and the one place in it that these bytes are, proven on this path."""
        s = self.solver(p.conds)
        if s.check() != sat:
            raise Refused("an access on a path that can't happen")
        m = s.model()
        here = m.eval(at, True).as_long()
        for b in self.blocks.values():
            start, size = m.eval(b.at, True).as_long(), m.eval(b.size, True).as_long()
            if start <= here and here + n <= start + size:
                off = here - start
                s.add(Not(And(at == b.at + off, UGE(b.size, off + n))))
                if s.check() != unsat:
                    raise Refused(f"instruction {p.pc}: this access isn't always {b.name}+{off}")
                if write and not b.writable:
                    raise Refused(f"instruction {p.pc}: writes to {b.name}")
                if any(off + i not in p.mem[b.name] for i in range(n)):
                    raise Refused(f"instruction {p.pc}: {b.name}+{off} isn't modelled")
                self.accesses += 1
                return b.name, off
        raise Refused(f"instruction {p.pc}: outside every account, the data and the stack")

    def read(self, p, at, n):
        name, off = self.find(p, at, n, False)
        cells = [p.mem[name][off + i] for i in range(n)]
        v = cells[0] if n == 1 else Concat(*reversed(cells))
        return simplify(ZeroExt(64 - 8 * n, v) if n < 8 else v)

    def write(self, p, at, n, v):
        name, off = self.find(p, at, n, True)
        for i in range(n):
            p.mem[name][off + i] = simplify(Extract(8 * i + 7, 8 * i, v))

    def run(self, regs):
        """Every path, as (path, r0). No instruction may come up twice on one, so they all end."""
        done, todo = [], [Path(0, regs, [], {b.name: dict(b.cells) for b in self.blocks.values()}, [], [])]
        while todo:
            p = todo.pop()
            while True:
                if not 0 <= p.pc < len(self.text) // 8:
                    raise Refused(f"runs off the end, at {p.pc}")
                if p.pc in p.trail:
                    raise Refused(f"a loop, at {p.pc}")
                p.trail.append(p.pc)
                op, rr, off, imm = struct.unpack_from("<BBhi", self.text, 8 * p.pc)
                d, s = rr & 15, rr >> 4
                R, I, kind = p.regs, bv(imm), op & 7
                if d > 10 or s > 10 or (d == 10 and kind in (0, 1, 4, 7)):
                    raise Refused(f"instruction {p.pc}: a bad register")
                if op == 0x95:
                    if R[0] is None:
                        raise Refused(f"instruction {p.pc}: ends without an answer")
                    done.append((p, simplify(R[0])))
                    break
                if op == 0x18:
                    lo, hi = struct.unpack_from("<4xi4xi", self.text, 8 * p.pc)
                    if self.text[8 * p.pc + 8] != 0:
                        raise Refused(f"instruction {p.pc}: half of a wide load")
                    R[d] = bv((hi % (1 << 32)) << 32 | lo % (1 << 32))
                    p.pc += 2
                    continue
                if op == 0x85:
                    if s != 0 or imm % (1 << 32) not in self.syscalls:
                        raise Refused(f"instruction {p.pc}: an unknown call")
                    works = self.syscalls[imm % (1 << 32)](self, p)
                    # If it can fail, that's a path of its own. It ends here, since the runtime ends the program too.
                    if works is not None:
                        if self.can(p.conds + [Not(works)]):
                            stop = p.fork(p.pc, Not(works))
                            stop.stopped = True
                            done.append((stop, bv(1)))
                        if not self.can(p.conds + [works]):
                            break
                        p.conds.append(works)
                elif kind == 7:
                    b, a = R[s] if op & 8 else I, R[d]
                    if a is None and op >> 4 != 11 or b is None:
                        raise Refused(f"instruction {p.pc}: reads a register that was never set")
                    f = {0: lambda: a + b, 1: lambda: a - b, 4: lambda: a | b, 5: lambda: a & b, 10: lambda: a ^ b, 11: lambda: b}.get(op >> 4)
                    # With a plain number on the right, `sub` is the one whose meaning changed between versions.
                    if f is None or op == 0x17:
                        raise Refused(f"instruction {p.pc}: opcode {op:#x} isn't modelled")
                    R[d] = simplify(f())
                elif op in (0x79, 0x71, 0x69, 0x61, 0x7b, 0x73, 0x6b, 0x63) and R[s] is None or op in (0x7a, 0x72, 0x6a, 0x62, 0x7b, 0x73, 0x6b, 0x63) and R[d] is None:
                    raise Refused(f"instruction {p.pc}: reads a register that was never set")
                elif op in (0x79, 0x71, 0x69, 0x61):
                    R[d] = self.read(p, R[s] + off, {0x79: 8, 0x71: 1, 0x69: 2, 0x61: 4}[op])
                elif op in (0x7a, 0x72, 0x6a, 0x62):
                    self.write(p, R[d] + off, {0x7a: 8, 0x72: 1, 0x6a: 2, 0x62: 4}[op], I)
                elif op in (0x7b, 0x73, 0x6b, 0x63):
                    self.write(p, R[d] + off, {0x7b: 8, 0x73: 1, 0x6b: 2, 0x63: 4}[op], R[s])
                elif kind == 5:
                    if op == 0x05:
                        p.pc += 1 + off
                        continue
                    a, b = R[d], R[s] if op & 8 else I
                    if a is None or b is None:
                        raise Refused(f"instruction {p.pc}: reads a register that was never set")
                    c = {1: lambda: a == b, 2: lambda: UGT(a, b), 3: lambda: UGE(a, b), 5: lambda: a != b,
                         10: lambda: ULT(a, b), 11: lambda: ULE(a, b)}.get(op >> 4)
                    if c is None:
                        raise Refused(f"instruction {p.pc}: opcode {op:#x} isn't modelled")
                    c = simplify(c())
                    yes, no = self.can(p.conds + [c]), self.can(p.conds + [Not(c)])
                    if yes and no:
                        todo.append(p.fork(p.pc + 1 + off, c))
                        p.conds.append(Not(c))
                        p.pc += 1
                    else:
                        p.pc += 1 + off if yes else 1
                    continue
                else:
                    raise Refused(f"instruction {p.pc}: opcode {op:#x} isn't modelled")
                p.pc += 1
        return done


def murmur3(b, h=0):
    """How the loader turns a syscall's name into the number in the instruction."""
    m, r = (1 << 32) - 1, lambda x, n: (x << n | x >> 32 - n) & (1 << 32) - 1
    mix = lambda k: r(k * 0xCC9E2D51 & m, 15) * 0x1B873593 & m
    n = len(b) // 4 * 4
    for i in range(0, n, 4):
        h = (r(h ^ mix(int.from_bytes(b[i:i + 4], "little")), 13) * 5 + 0xE6546B64) & m
    h ^= mix(int.from_bytes(b[n:], "little")) if b[n:] else 0
    h ^= len(b)
    h = (h ^ h >> 16) * 0x85EBCA6B & m
    h = (h ^ h >> 13) * 0xC2B2AE35 & m
    return h ^ h >> 16
