// The same math as the program's rules.rt, so that the page knows a price before it asks Solana.
export const START_SOL = 30_000_000n, START_TOKENS = 1_073_000_000_000_000n, END = 279_900_000_000_000n, LEAST = 141_000_000_000_000n, SUPPLY = 10n ** 15n;
const fee = n => (n + 99n) / 100n;
export const cost = (c, amount) => { const n = amount * c.sol / (c.tokens - amount) + 1n; return n + fee(n) };
export const pays = (c, amount) => { const n = amount * c.sol / (c.tokens + amount); return n - fee(n) };
/** The most tokens that `lamports` buy, with the fee in it. */
export function tokensFor(c, lamports) {
  let low = 0n, high = c.tokens - (c.pool ? LEAST : END);
  while (low < high) { const middle = (low + high + 1n) / 2n; if (cost(c, middle) <= lamports) low = middle; else high = middle - 1n }
  return low;
}
/** What a billion tokens cost, in lamports. */
export const cap = c => Number(c.sol * SUPPLY / c.tokens);
export const sold = c => c.pool ? 1 : Number(START_TOKENS - c.tokens) / Number(START_TOKENS - END);
export const SIZE = 327, PRICES = 40;
export function read({ at, data }) {
  const v = new DataView(data.buffer, data.byteOffset, data.length), word = (a, b) => new TextDecoder().decode(data.slice(a, b)).replace(/\0+$/, ""), n = i => v.getBigUint64(i, true);
  if (data.length !== SIZE || data[0] !== 1) return null;
  const c = { at, maker: data.slice(1, 33), mint: data.slice(33, 65), vault: data.slice(65, 97), pool: data[98] === 1, name: word(99, 123), ticker: word(123, 131), made: Number(n(131)), sol: n(139), tokens: n(147), fees: n(155), trades: v.getUint32(163, true) };
  if (!/^[A-Za-z0-9 ]{1,24}$/.test(c.name) || !/^[A-Z0-9]{1,8}$/.test(c.ticker)) return null;
  const from = Math.max(0, c.trades - PRICES + 1);
  c.prices = Array.from({ length: c.trades - from + 1 }, (_, i) => v.getUint32(167 + 4 * ((from + i) % PRICES), true));
  return c;
}
