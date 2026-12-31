import Snake

/-- `emit asm` writes the snake's assembly, `emit bytes` its bytes, and `emit runs` what it answers to 3,000 made-up boards. -/
def main (args : List String) : IO Unit := do
  match args with
  | ["asm"] => for i in snake do IO.println i.asm
  | ["bytes"] => IO.println (" ".intercalate ((snake.flatMap Instr.bytes).map toString))
  | ["runs"] =>
    let mut x : UInt32 := 77
    for _ in [0:3000] do
      let mut l : List Nat := []
      for k in [0:9] do
        x := x ^^^ (x <<< 13); x := x ^^^ (x >>> 17); x := x ^^^ (x <<< 5)
        l := l ++ [if k < 3 then (x >>> 9).toNat % 2 else (x >>> 9).toNat % 256]
      let a := l.toArray
      let r := run snake (fun n => BitVec.ofNat 8 (a.getD n 0)) 33 0 {}
      IO.println (" ".intercalate (l.map toString) ++ " " ++ toString ((r.map BitVec.toNat).getD 99))
  | _ => IO.println "asm, bytes or runs"
