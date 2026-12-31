// The wallets in this browser, through the official Wallet Standard library, which wallets/ builds.
import { getWallets } from "../run/lib/app.js";
const CHAIN = "solana:mainnet", CONNECT = "standard:connect", SIGN = "solana:signTransaction", SEND = "solana:signAndSendTransaction", EVENTS = "standard:events", MOBILE = "Mobile Wallet Adapter";
const { get } = getWallets();
if (/android/i.test(navigator.userAgent)) import("../run/lib/mobile.js").then(m => m.start(async () => {})).catch(console.error);

const usable = accounts => accounts.find(a => a.chains.some(c => c.startsWith("solana:")) && a.publicKey.length === 32);
/** Those that can sign for Solana. `app` says that it's an app on this phone, and not an extension. */
export const wallets = () => get().filter(w => w.chains.includes(CHAIN) && w.features[CONNECT] && (w.features[SIGN] || w.features[SEND])).map(w => ({ wallet: w, name: w.name, icon: w.icon, app: w.name === MOBILE }));
let quiet = null;
/** Asks for an account. `silent` only gives one that already said yes. `change` hears of a new account, or of none. */
export async function connect({ wallet }, silent, change) {
  const { accounts } = await wallet.features[CONNECT].connect(silent ? { silent: true } : undefined), account = usable(accounts);
  if (!account) throw new Error("no Solana account");
  quiet?.(); let now = account.address;
  quiet = wallet.features[EVENTS]?.on("change", e => { if (!e.accounts) return; const a = usable(e.accounts); if (a?.address !== now) { now = a?.address; change(a ? { wallet, account: a } : null) } }) ?? null;
  return { wallet, account };
}
/** The same transaction, signed: { bytes }. Some wallet apps only sign what they send themselves, and then it's { signature }. */
export async function sign({ wallet, account }, transaction) {
  const own = wallet.features[SIGN], input = { account, transaction, chain: CHAIN };
  try {
    if (own) { const [answer] = await own.signTransaction(input); return { bytes: Uint8Array.from(answer.signedTransaction) } }
    const [answer] = await wallet.features[SEND].signAndSendTransaction(input); return { signature: Uint8Array.from(answer.signature) };
  } catch (e) { console.warn(e); throw Error("Your wallet didn’t sign it. Nothing was sent.") }
}
