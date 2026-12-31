import Snake
import Std.Tactic.BVDecide

/-- If any of the three ways is free, the snake takes a free one, and 33 instructions are enough for it.
It holds for everything that a snake can see, and for these exact instructions. -/
theorem never_into_a_wall (seen : Nat → BitVec 8) (more : Nat)
    (h : seen 0 ≠ 0 ∨ seen 1 ≠ 0 ∨ seen 2 ≠ 0) :
    ∃ way, way < 3 ∧ seen way ≠ 0 ∧ run snake seen (more + 33) 0 {} = some (BitVec.ofNat 64 way) := by
  have wide (n : Nat) : ((seen n).setWidth 64 = 0#64) = (seen n = 0#8) := by
    apply propext; constructor <;> intro e <;> bv_decide
  by_cases h0 : seen 0 = 0#8 <;> by_cases h1 : seen 1 = 0#8 <;> by_cases h2 : seen 2 = 0#8 <;>
    simp [run, snake, look, Regs.get, Regs.set, wide, h0, h1, h2] at h ⊢ <;>
    (repeat' split) <;>
    first
      | exact ⟨0, by decide, h0, rfl⟩
      | exact ⟨1, by decide, h1, rfl⟩
      | exact ⟨2, by decide, h2, rfl⟩
      | (exfalso; bv_decide)

#print axioms never_into_a_wall
