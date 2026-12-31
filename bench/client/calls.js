// Random calls at a vault in LiteSVM, with everything before and after each, for proofs/bytes/agree.py:
// node calls.js <vault_rat.so> <seed> <how many> [4 for the vault that can close] > calls.json
import { readFileSync } from "node:fs"
import * as k from "@solana/kit"
import { FailedTransactionMetadata, LiteSVM } from "litesvm"
const [file, seed, many, kinds = 3] = process.argv.slice(2); let s = +seed >>> 0 || 1
const r = n => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) % n }, pick = a => a[r(a.length)]
const gen = () => k.generateKeyPairSigner(), L = 1_000_000_000n, enc = a => Buffer.from(k.getAddressEncoder().encode(a)), hex = b => Buffer.from(b).toString("hex")
const [payer, program, stranger, ...who] = await Promise.all(Array.from({ length: 9 }, gen)), sys = k.address("11111111111111111111111111111111")
const svm = new LiteSVM(); svm.addProgram(program.address, readFileSync(file))
const u64 = n => { const b = Buffer.alloc(8); b.writeBigUInt64LE(n); return b }, amounts = [0n, 1n, 5n, L, L - 1n, L + 1n, 2n ** 63n, 2n ** 64n - 1n, 2n ** 64n - L]
// Balances around Solana's minimum, which is 329,600 for an empty account and 432,600 for a vault, and amounts that cross it.
const edge = () => pick([1n, 1_100n, 329_599n, 329_600n, 329_601n, 432_599n, 432_600n, 432_601n, 500_000n, 891_000n, 1_169_280n]), few = [1n, 100n, 1_000n, 99_999n, 329_600n, 391_000n, 432_600n], some = () => r(4) ? BigInt(r(4)) * L + 5_000_000n : edge()
const put = (a, data, lam, by) => svm.setAccount({ address: a, data: new Uint8Array(data), executable: false, lamports: k.lamports(lam), programAddress: by, space: BigInt(data.length) })
const show = a => { const x = svm.getAccount(a); return x?.programAddress ? { key: hex(enc(a)), by: hex(enc(x.programAddress)), lamports: String(x.lamports), data: hex(x.data) } : { key: hex(enc(a)), by: "00".repeat(32), lamports: "0", data: "" } }
const [a, b, c, d, e, f] = who, out = []
while (out.length < +many) {
  svm.airdrop(payer.address, k.lamports(L)); for (const w of [a, b]) put(w.address, Buffer.alloc(r(4) ? 0 : r(60)), some(), sys)
  // Vaults: some fine, some empty, some too long, short, damaged or held by another program.
  for (const w of [c, d, e, f]) {
    let data = r(4) ? Buffer.concat([enc(pick([a, a, a, a, a, b, c]).address), u64(r(2) ? 3n * L : pick(r(3) ? amounts : few))]) : Buffer.alloc(40)
    if (!r(12)) data[r(40)] ^= 1 << r(8); if (!r(20)) data = Buffer.concat([data, Buffer.alloc(9)]).subarray(0, r(50))
    put(w.address, data, some(), r(16) ? program.address : pick([stranger.address, sys]))
  }
  const places = [a.address, b.address, c.address, d.address, e.address, f.address, sys], good = r(5)
  let list = [good ? a.address : pick(places), good ? pick(places.slice(2, 6)) : pick(places), r(10) ? sys : pick(places)]; if (!r(16)) list = Array.from({ length: r(6) }, () => pick(places))
  const t = r(9) ? r(+kinds) : r(256); let data = Buffer.concat([Buffer.from([t]), (t === 0 || t === 3) && r(5) ? Buffer.alloc(0) : u64(r(2) ? pick(r(2) ? amounts : few) : BigInt(r(2 ** 31)))]); if (!r(10)) data = data.subarray(0, r(data.length + 1)); if (!r(12)) data = Buffer.concat([data, Buffer.from([r(256)])])
  const signs = list.map(x => x !== sys && r(14) > 0), writes = list.map(x => x !== sys && r(20) > 0)
  const accounts = list.map((x, i) => { const w = who.find(w => w.address === x); return signs[i] ? { address: x, role: writes[i] ? k.AccountRole.WRITABLE_SIGNER : k.AccountRole.READONLY_SIGNER, signer: w } : { address: x, role: writes[i] ? k.AccountRole.WRITABLE : k.AccountRole.READONLY } })
  // A flag counts for an account wherever it's listed in the transaction.
  const any = (flags, x) => list.some((y, i) => y === x && flags[i]), before = list.map(x => ({ ...show(x), signer: any(signs, x), writable: any(writes, x) }))
  svm.expireBlockhash()
  const tx = await k.signTransactionMessageWithSigners(k.pipe(k.createTransactionMessage({ version: 0 }), m => k.setTransactionMessageFeePayerSigner(payer, m), m => svm.setTransactionMessageLifetimeUsingLatestBlockhash(m), m => k.appendTransactionMessageInstructions([{ programAddress: program.address, data: new Uint8Array(data), accounts }], m)))
  const res = svm.sendTransaction(tx); let code = 0, other = null
  if (res instanceof FailedTransactionMetadata) { let x = res.err(); try { code = x.err().code } catch { } if (!code) { code = null; other = String(res.meta().logs().at(-1)).slice(0, 160) } }
  out.push({ program: hex(enc(program.address)), data: hex(data), before, code, other, after: code === 0 ? list.map(show) : null })
}
console.log(JSON.stringify(out))
