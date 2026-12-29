/-
  The same vault in Lean 4, on lean-svm.

  Accounts: [user, vault, system program]. Data: a tag, then a u64 for 1 and 2.
  0 = open, 1 = deposit, 2 = withdraw. The vault holds its owner's address, then its balance.
-/
import LeanSVM

open LeanSVM

namespace Examples.RaceVault

@[inline] def openVault (user vault : AccountView) (tag : UInt8) : SolanaM Unit := do
  SolanaM.require (tag == 0) Err.invalidInstructionData
  let signed ← AccountView.isSigner vault
  SolanaM.require signed Err.missingRequiredSignature
  let a ← AccountView.readDataU64 vault 0
  let b ← AccountView.readDataU64 vault 8
  let c ← AccountView.readDataU64 vault 16
  let d ← AccountView.readDataU64 vault 24
  let e ← AccountView.readDataU64 vault 32
  SolanaM.require ((a ||| b ||| c ||| d ||| e) == 0) Err.invalidAccountData
  pubkeyCopy (AccountView.dataPtr vault) (AccountView.keyPtr user)

@[inline] def useVault (user vault system : AccountView) (tag : UInt8) (amount : UInt64) : SolanaM Unit := do
  let mine ← pubkeyEq (AccountView.dataPtr vault) (AccountView.keyPtr user)
  SolanaM.require mine Err.illegalOwner
  let balance ← AccountView.readDataU64 vault 32
  if tag == 1 then
    let next ← checkedAdd64 balance amount
    AccountView.writeDataU64 vault 32 next
    AccountView.requireNonDup system
    CPI.checkSystemProg system
    CPI.systemTransfer system user vault amount
  else if tag == 2 then
    let next ← checkedSub64 balance amount Err.insufficientFunds
    let have_ ← AccountView.lamports vault
    let left ← checkedSub64 have_ amount Err.insufficientFunds
    let had ← AccountView.lamports user
    let gained ← checkedAdd64 had amount
    AccountView.writeDataU64 vault 32 next
    AccountView.setLamports vault left
    AccountView.setLamports user gained
  else
    SolanaM.fail Err.invalidInstructionData

def entrypoint (input : Ptr) : SolanaM Unit := do
  let (user, vault, system, ix, progId) ← Input.parse3 input
  let signed ← AccountView.isSigner user
  SolanaM.require signed Err.missingRequiredSignature
  -- A repeated account has no header of its own to read.
  AccountView.requireNonDup vault
  let ours ← pubkeyEq (AccountView.ownerPtr vault) progId
  SolanaM.require ours Err.illegalOwner
  let size ← AccountView.dataLen vault
  SolanaM.require (size == 40) Err.invalidAccountData
  if ix.len == 9 then
    let tag ← loadU8 ix.ptr 0
    let amount ← loadU64 ix.ptr 1
    useVault user vault system tag amount
  else
    SolanaM.require (ix.len == 1) Err.invalidInstructionData
    let tag ← loadU8 ix.ptr 0
    openVault user vault tag

end Examples.RaceVault
