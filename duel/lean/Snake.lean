import Machine
/-! The house snake. This writes its Solana assembly. -/

/-- One way it can go: 0 is left, 1 straight on, 2 right. It sees whether that way is free at `way`, the steps from there
to the cheese at `3 + way`, and the free cells around it at `6 + way`. The best way so far is in r0, and its score in r4. -/
def look (way : Nat) : List Instr :=
  [ .see .r2 way, .jeqI .r2 0 8,
    .see .r3 (6 + way), .lshI .r3 2, .addI .r3 300, .see .r5 (3 + way), .sub .r3 .r5,
    .jle .r3 .r4 2,
    .mov .r4 .r3, .movI .r0 way ]

def snake : List Instr := [.movI .r0 1, .movI .r4 0] ++ look 1 ++ look 0 ++ look 2 ++ [.exit]
