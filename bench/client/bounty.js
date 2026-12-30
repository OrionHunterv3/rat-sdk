// Random calls at a copy of the vault from https://ratsdk.fun/bounty, for 50 seconds: node bounty.js <seed>. Build vault-rat first.
import { readFileSync } from "node:fs"
import * as k from "@solana/kit"
import { FailedTransactionMetadata, LiteSVM } from "litesvm"
import { getCreateAccountInstruction, getTransferSolInstruction } from "@solana-program/system"
const seed = +process.argv[2]; let s = seed >>> 0 || 1; const r = n => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) % n }, pick = a => a[r(a.length)]
const gen = () => k.generateKeyPairSigner(), svm = new LiteSVM(), sys = k.address("11111111111111111111111111111111"), L = 1_000_000_000n, enc = a => k.getAddressEncoder().encode(a)
const [program, owner, vault, thief, mule, mine, mine2, empty] = await Promise.all(Array.from({ length: 8 }, gen))
svm.addProgramFromFile(program.address, "../../vault-rat/target/deploy/vault_rat.so")
const u64 = n => { const b = Buffer.alloc(8); b.writeBigUInt64LE(n); return b }, state = (who, n) => new Uint8Array([...enc(who), ...u64(n)])
const put = (a, data, lam, by) => svm.setAccount({ address: a, data, executable: false, lamports: k.lamports(lam), programAddress: by, space: BigInt(data.length) })
const reset = () => { put(vault.address, state(owner.address, L), 432_600n + L, program.address); put(mine.address, state(thief.address, L), 2n * L, program.address); put(mine2.address, state(mule.address, 0n), 5_000_000n, program.address); put(empty.address, new Uint8Array(40), 5_000_000n, program.address); for (const w of [thief, mule]) svm.airdrop(w.address, k.lamports(100n * L)) }
reset(); svm.airdrop(owner.address, k.lamports(L))
const signers = [thief, mule, mine, mine2, empty], places = [vault.address, vault.address, owner.address, thief.address, mule.address, mine.address, mine2.address, empty.address, sys, program.address]
const amounts = [0n, 1n, L, L - 1n, L + 1n, L + 432_600n, 2n ** 63n, 2n ** 64n - 1n, 2n ** 64n - L]
const R = k.AccountRole, meta = (a, w, sg) => { const q = signers.find(x => x.address === a); return sg && q ? { address: a, role: w ? R.WRITABLE_SIGNER : R.READONLY_SIGNER, signer: q } : { address: a, role: w ? R.WRITABLE : R.READONLY } }
function data() { const t = r(12) ? r(3) : r(256); const b = Buffer.concat([Buffer.from([t]), t === 0 && r(4) ? Buffer.alloc(0) : u64(r(3) ? pick(amounts) : BigInt(r(2 ** 31)))]); return new Uint8Array(r(10) ? b : Buffer.concat([b.subarray(0, r(b.length + 1)), Buffer.from(Array.from({ length: r(5) }, () => r(256)))])) }
const vaultCall = () => { let a = [pick(places), r(2) ? vault.address : pick(places), r(6) ? sys : pick(places)]; if (!r(8)) a = Array.from({ length: r(6) }, () => pick(places)); return { programAddress: program.address, data: data(), accounts: a.map(x => meta(x, r(5) > 0, r(5) > 0)) } }
async function send(who, ins) { svm.expireBlockhash(); const tx = await k.signTransactionMessageWithSigners(k.pipe(k.createTransactionMessage({ version: 0 }), m => k.setTransactionMessageFeePayerSigner(who, m), m => svm.setTransactionMessageLifetimeUsingLatestBlockhash(m), m => k.appendTransactionMessageInstructions(ins, m))); return svm.sendTransaction(tx) }
// The real owner can take it out, so this does find a withdrawal when there is one.
const w = await send(owner, [{ programAddress: program.address, data: new Uint8Array([2, ...u64(L)]), accounts: [{ address: owner.address, role: R.WRITABLE_SIGNER, signer: owner }, { address: vault.address, role: R.WRITABLE }, { address: sys, role: R.READONLY }] }])
if (w instanceof FailedTransactionMetadata || svm.getAccount(vault.address).lamports !== 432_600n) throw Error("the control failed")
reset(); let tried = 0, went = 0, floor = svm.getAccount(vault.address).lamports; const until = Date.now() + 50_000
while (Date.now() < until) {
  const ins = Array.from({ length: 1 + r(4) }, () => r(6) ? vaultCall() : getTransferSolInstruction({ source: pick([thief, mule]), destination: pick(places.slice(0, 8)), amount: BigInt(r(1e6)) }))
  let res; try { res = await send(pick([thief, mule]), ins) } catch (e) { continue }
  tried++; if (!(res instanceof FailedTransactionMetadata)) went++
  const v = svm.getAccount(vault.address), d = Buffer.from(v.data)
  if (v.lamports < floor || v.programAddress !== program.address || !d.subarray(0, 32).equals(Buffer.from(enc(owner.address)))) { console.log("BROKEN", seed, tried, ins); process.exit(1) }
  floor = v.lamports; if (tried % 500 === 0) { reset(); floor = svm.getAccount(vault.address).lamports }
}
console.log(`seed ${seed}: ${tried} tries, ${went} went through, the prize never moved`)
