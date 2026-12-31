/-! The part of Solana's machine that our snake uses, as `think` in src/rules.rt runs it. -/

/-- Registers r0 to r5. The snake uses no other one. -/
structure Regs where
  r0 : BitVec 64 := 0
  r1 : BitVec 64 := 0
  r2 : BitVec 64 := 0
  r3 : BitVec 64 := 0
  r4 : BitVec 64 := 0
  r5 : BitVec 64 := 0

inductive Reg | r0 | r1 | r2 | r3 | r4 | r5
  deriving Repr, DecidableEq

def Reg.num : Reg → Nat
  | .r0 => 0 | .r1 => 1 | .r2 => 2 | .r3 => 3 | .r4 => 4 | .r5 => 5

def Regs.get (s : Regs) : Reg → BitVec 64
  | .r0 => s.r0 | .r1 => s.r1 | .r2 => s.r2 | .r3 => s.r3 | .r4 => s.r4 | .r5 => s.r5

def Regs.set (s : Regs) (d : Reg) (v : BitVec 64) : Regs :=
  match d with
  | .r0 => { s with r0 := v } | .r1 => { s with r1 := v } | .r2 => { s with r2 := v }
  | .r3 => { s with r3 := v } | .r4 => { s with r4 := v } | .r5 => { s with r5 := v }

inductive Instr
  | movI (d : Reg) (n : Nat)
  | mov (d s : Reg)
  | addI (d : Reg) (n : Nat)
  | sub (d s : Reg)
  | lshI (d : Reg) (n : Nat)
  /-- Loads byte `n` of what the snake sees. The machine keeps its address in r1. -/
  | see (d : Reg) (n : Nat)
  /-- Skips `off` instructions if the register is `n`. -/
  | jeqI (d : Reg) (n off : Nat)
  | jle (d s : Reg) (off : Nat)
  | exit
  deriving Repr

/-- Runs at most `fuel` instructions from `pc`. `none` means that it didn't get to `exit`. -/
def run (code : List Instr) (seen : Nat → BitVec 8) : Nat → Nat → Regs → Option (BitVec 64)
  | 0, _, _ => none
  | fuel + 1, pc, s =>
    match code[pc]? with
    | none => none
    | some .exit => some s.r0
    | some (.movI d n) => run code seen fuel (pc + 1) (s.set d (BitVec.ofNat 64 n))
    | some (.mov d x) => run code seen fuel (pc + 1) (s.set d (s.get x))
    | some (.addI d n) => run code seen fuel (pc + 1) (s.set d (s.get d + BitVec.ofNat 64 n))
    | some (.sub d x) => run code seen fuel (pc + 1) (s.set d (s.get d - s.get x))
    | some (.lshI d n) => run code seen fuel (pc + 1) (s.set d (s.get d <<< n))
    | some (.see d n) => run code seen fuel (pc + 1) (s.set d ((seen n).setWidth 64))
    | some (.jeqI d n off) => if s.get d = BitVec.ofNat 64 n then run code seen fuel (pc + 1 + off) s else run code seen fuel (pc + 1) s
    | some (.jle d x off) => if s.get d ≤ s.get x then run code seen fuel (pc + 1 + off) s else run code seen fuel (pc + 1) s

/-- The 8 bytes of one instruction, as Solana has them. -/
def Instr.bytes (i : Instr) : List Nat :=
  let one (op d s off imm : Nat) := [op, d + 16 * s, off % 256, off / 256, imm % 256, imm / 256 % 256, 0, 0]
  match i with
  | .movI d n => one 0xb7 d.num 0 0 n
  | .mov d s => one 0xbf d.num s.num 0 0
  | .addI d n => one 0x07 d.num 0 0 n
  | .sub d s => one 0x1f d.num s.num 0 0
  | .lshI d n => one 0x67 d.num 0 0 n
  | .see d n => one 0x71 d.num 1 n 0
  | .jeqI d n off => one 0x15 d.num 0 off n
  | .jle d s off => one 0xbd d.num s.num off 0
  | .exit => one 0x95 0 0 0 0

def Instr.asm : Instr → String
  | .movI d n => s!"mov64 r{d.num}, {n}"
  | .mov d s => s!"mov64 r{d.num}, r{s.num}"
  | .addI d n => s!"add64 r{d.num}, {n}"
  | .sub d s => s!"sub64 r{d.num}, r{s.num}"
  | .lshI d n => s!"lsh64 r{d.num}, {n}"
  | .see d n => s!"ldxb r{d.num}, [r1 + {n}]"
  | .jeqI d n off => s!"jeq r{d.num}, {n}, +{off}"
  | .jle d s off => s!"jle r{d.num}, r{s.num}, +{off}"
  | .exit => "exit"
