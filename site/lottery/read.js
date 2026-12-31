// What the program keeps about a lottery, and who a round's winner has to be.
export const SEATS = 24, SIZE = 1013;
export function read({ at, data, lamports }) {
  if (data.length !== SIZE || data[0] !== 1) return null;
  const v = new DataView(data.buffer, data.byteOffset, data.length); let o = 1;
  const u32 = () => v.getUint32((o += 4) - 4, true), u64 = () => v.getBigUint64((o += 8) - 8, true), key = () => data.slice(o, o += 32);
  const l = { at, lamports, maker: key(), id: u32(), price: u64(), minutes: u32(), cut: u32(), kept: u64(), round: u32(), ends: Number(u64()), closed: Number(u64()), tickets: u32(), players: u32() };
  const who = Array.from({ length: SEATS }, key), count = Array.from({ length: SEATS }, u32);
  l.seats = who.slice(0, l.players).map((key, i) => ({ key, count: count[i] })); l.pot = l.price * BigInt(l.tickets);
  l.last = l.round > 1 ? { who: key(), prize: u64(), tickets: u32(), slot: Number(u64()), luck: u64() } : null;
  return l;
}
/** The luck in Solana's list of its last 512 blocks: the first one after `slot`. null if it isn't there yet, false if it's gone. */
export function luck(data, slot) {
  const v = new DataView(data.buffer, data.byteOffset, data.length), n = Number(v.getBigUint64(0, true)); let at = -1;
  for (let i = 0; i < n && Number(v.getBigUint64(8 + 40 * i, true)) > slot; i++) at = i;
  if (at < 0) return null;
  if (at === n - 1) return false;
  return v.getBigUint64(16 + 40 * at, true);
}
export function winner(l, luck) { const ticket = Number(luck % BigInt(l.tickets)); let left = ticket; for (const s of l.seats) { if (left < s.count) return { ticket, key: s.key }; left -= s.count } }
