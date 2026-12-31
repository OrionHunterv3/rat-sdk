//! Sends the same transactions to an Anchor program and to its port, and checks that both accept
//! or refuse each one, for the same reason, and leave every account the same, byte for byte.
//!
//! `cargo run ORIGINALS PORTS`, two folders with a `.so` for each program. Add a name to run only that one.
use std::{fmt::Write, str::FromStr};

use litesvm::LiteSVM;
use solana_account::Account;
use solana_instruction::{AccountMeta, Instruction};
use solana_keypair::Keypair;
use solana_message::Message;
use solana_pubkey::Pubkey;
use solana_signer::Signer;
use solana_transaction::Transaction;

const SOL: u64 = 1_000_000_000;
const SYSTEM: Pubkey = Pubkey::new_from_array([0; 32]);

struct Env {
    svm: LiteSVM,
    id: Pubkey,
    /// What each step did: its name, compute units or the error, and the accounts afterwards.
    steps: Vec<(&'static str, Result<u64, String>, String)>,
}

/// The same key in both runs.
fn key(n: u8) -> Keypair {
    Keypair::new_from_array([n; 32])
}
fn new(k: Pubkey) -> AccountMeta { AccountMeta::new(k, false) }
fn signs(k: Pubkey) -> AccountMeta { AccountMeta::new(k, true) }
fn reads(k: Pubkey) -> AccountMeta { AccountMeta::new_readonly(k, false) }

impl Env {
    fn put(&mut self, at: Pubkey, owner: Pubkey, lamports: u64, data: Vec<u8>) {
        self.svm.set_account(at, Account { lamports, data, owner, executable: false, rent_epoch: u64::MAX }).unwrap();
    }
    fn step(&mut self, name: &'static str, tag: [u8; 8], args: &[u8], metas: Vec<AccountMeta>, signers: &[u8]) {
        self.svm.expire_blockhash();
        let data = [&tag, args].concat();
        let seen: Vec<_> = metas.iter().map(|m| m.pubkey).collect();
        let ix = Instruction { program_id: self.id, accounts: metas, data };
        // Key 1 pays the fee.
        let keys: Vec<_> = [1].iter().chain(signers.iter().filter(|n| **n != 1)).map(|n| key(*n)).collect();
        let message = Message::new(&[ix], Some(&key(1).pubkey()));
        let tx = Transaction::new(&keys.iter().collect::<Vec<_>>(), message, self.svm.latest_blockhash());
        let out = match self.svm.send_transaction(tx) {
            Ok(m) => Ok(m.compute_units_consumed),
            Err(f) => Err(format!("{:?}", f.err)),
        };
        let mut after = String::new();
        for k in seen {
            let a = self.svm.get_account(&k).unwrap_or_default();
            writeln!(after, "{k} {} {} {:?}", a.owner, a.lamports, a.data).unwrap();
        }
        self.steps.push((name, out, after));
    }
}

fn counter(e: &mut Env) {
    const INIT: [u8; 8] = [67, 89, 100, 87, 231, 172, 35, 124];
    const ADD: [u8; 8] = [11, 18, 104, 9, 104, 174, 59, 33];
    const STATE: [u8; 8] = [255, 176, 4, 245, 188, 253, 124, 25];
    let (payer, counter, id) = (key(1).pubkey(), key(2).pubkey(), e.id);
    e.step("add before it exists", ADD, &[], vec![new(counter)], &[]);
    e.step("open, unsigned counter", INIT, &[], vec![signs(payer), new(counter), reads(SYSTEM)], &[]);
    e.step("open, wrong system program", INIT, &[], vec![signs(payer), signs(counter), reads(id)], &[2]);
    e.step("open", INIT, &[], vec![signs(payer), signs(counter), reads(SYSTEM)], &[2]);
    e.step("open again", INIT, &[], vec![signs(payer), signs(counter), reads(SYSTEM)], &[2]);
    e.step("add", ADD, &[], vec![new(counter)], &[]);
    e.step("add again", ADD, &[], vec![new(counter)], &[]);
    e.step("add, read-only", ADD, &[], vec![reads(counter)], &[]);
    e.step("no such instruction", [9; 8], &[], vec![new(counter)], &[]);
    let holds = |tag: [u8; 8], n: u64| [tag, n.to_le_bytes()].concat();
    e.put(key(3).pubkey(), SYSTEM, SOL, holds(STATE, 5));
    e.step("add, another program's account", ADD, &[], vec![new(key(3).pubkey())], &[]);
    e.put(key(4).pubkey(), id, SOL, holds([7; 8], 5));
    e.step("add, another kind of account", ADD, &[], vec![new(key(4).pubkey())], &[]);
    e.put(key(5).pubkey(), id, SOL, vec![1; 4]);
    e.step("add, no room for a tag", ADD, &[], vec![new(key(5).pubkey())], &[]);
    e.put(key(6).pubkey(), id, SOL, STATE.to_vec());
    e.step("add, no room for the count", ADD, &[], vec![new(key(6).pubkey())], &[]);
    e.put(key(7).pubkey(), id, SOL, [holds(STATE, 5), vec![8; 9]].concat());
    e.step("add, longer account", ADD, &[], vec![new(key(7).pubkey())], &[]);
    e.put(key(8).pubkey(), id, SOL, holds(STATE, u64::MAX));
    e.step("add to the highest count", ADD, &[], vec![new(key(8).pubkey())], &[]);
    // Someone sent it lamports before it was opened.
    e.put(key(9).pubkey(), SYSTEM, 5000, vec![]);
    e.step("open, already has lamports", INIT, &[], vec![signs(payer), signs(key(9).pubkey()), reads(SYSTEM)], &[9]);
}

fn transfer_sol(e: &mut Env) {
    const ASK: [u8; 8] = [209, 108, 135, 67, 87, 217, 209, 143];
    const MOVE: [u8; 8] = [90, 191, 91, 67, 78, 171, 241, 208];
    let (payer, to, id) = (key(1).pubkey(), key(2).pubkey(), e.id);
    let one = SOL.to_le_bytes();
    e.step("ask", ASK, &one, vec![signs(payer), new(to), reads(SYSTEM)], &[]);
    e.step("ask for too much", ASK, &(1000 * SOL).to_le_bytes(), vec![signs(payer), new(to), reads(SYSTEM)], &[]);
    e.step("ask, no amount", ASK, &[], vec![signs(payer), new(to), reads(SYSTEM)], &[]);
    e.step("ask, wrong system program", ASK, &one, vec![signs(payer), new(to), reads(id)], &[]);
    e.step("ask, read-only recipient", ASK, &one, vec![signs(payer), reads(to), reads(SYSTEM)], &[]);
    let ours = key(3).pubkey();
    e.put(ours, id, 3 * SOL, vec![]);
    e.step("move, unsigned", MOVE, &one, vec![new(ours), new(to)], &[]);
    e.step("move", MOVE, &one, vec![signs(ours), new(to)], &[3]);
    e.step("move, someone else's account", MOVE, &one, vec![signs(payer), new(to)], &[]);
    e.step("move everything", MOVE, &(2 * SOL).to_le_bytes(), vec![signs(ours), new(to)], &[3]);
    e.put(key(4).pubkey(), id, SOL, vec![]);
    e.step("move too much", MOVE, &(SOL + 1).to_le_bytes(), vec![signs(key(4).pubkey()), new(to)], &[4]);
    e.step("move to a program's account", MOVE, &one, vec![signs(key(4).pubkey()), new(ours)], &[4]);
    e.put(key(5).pubkey(), id, SOL, vec![]);
    e.step("move to a program's account that exists", MOVE, &one, vec![signs(key(4).pubkey()), new(key(5).pubkey())], &[4]);
}

fn pda_rent_payer(e: &mut Env) {
    const FUND: [u8; 8] = [128, 44, 115, 145, 179, 116, 35, 71];
    const MAKE: [u8; 8] = [138, 117, 248, 207, 26, 90, 8, 105];
    let (payer, id) = (key(1).pubkey(), e.id);
    let vault = Pubkey::find_program_address(&[b"rent_vault"], &id).0;
    let (made, other) = (key(2).pubkey(), key(3).pubkey());
    let one = SOL.to_le_bytes();
    e.step("make, empty vault", MAKE, &[], vec![signs(made), new(vault), reads(SYSTEM)], &[2]);
    e.step("fund, wrong vault", FUND, &one, vec![signs(payer), new(other), reads(SYSTEM)], &[]);
    e.step("fund, no amount", FUND, &[], vec![signs(payer), new(vault), reads(SYSTEM)], &[]);
    e.step("fund", FUND, &one, vec![signs(payer), new(vault), reads(SYSTEM)], &[]);
    e.step("make, unsigned", MAKE, &[], vec![new(made), new(vault), reads(SYSTEM)], &[]);
    e.step("make, wrong vault", MAKE, &[], vec![signs(made), signs(other), reads(SYSTEM)], &[2, 3]);
    e.step("make", MAKE, &[], vec![signs(made), new(vault), reads(SYSTEM)], &[2]);
    e.step("make, wrong system program", MAKE, &[], vec![signs(other), new(vault), reads(id)], &[3]);
}

fn program_derived_addresses(e: &mut Env) {
    const OPEN: [u8; 8] = [166, 166, 63, 38, 255, 148, 221, 155];
    const VISIT: [u8; 8] = [36, 207, 212, 86, 137, 165, 58, 86];
    const STATE: [u8; 8] = [117, 2, 255, 90, 198, 180, 226, 195];
    let (payer, stranger, id) = (key(1).pubkey(), key(2).pubkey(), e.id);
    let (page, bump) = Pubkey::find_program_address(&[b"page_visits", payer.as_ref()], &id);
    let (theirs, their_bump) = Pubkey::find_program_address(&[b"page_visits", stranger.as_ref()], &id);
    e.step("visit before it exists", VISIT, &[], vec![reads(payer), new(page)], &[]);
    e.step("open someone else's", OPEN, &[], vec![signs(payer), new(theirs), reads(SYSTEM)], &[]);
    e.step("open", OPEN, &[], vec![signs(payer), new(page), reads(SYSTEM)], &[]);
    e.step("open again", OPEN, &[], vec![signs(payer), new(page), reads(SYSTEM)], &[]);
    e.step("visit", VISIT, &[], vec![reads(payer), new(page)], &[]);
    e.step("visit again", VISIT, &[], vec![reads(payer), new(page)], &[]);
    e.step("visit, wrong person", VISIT, &[], vec![reads(stranger), new(page)], &[]);
    e.step("visit, read-only", VISIT, &[], vec![reads(payer), reads(page)], &[]);
    e.put(key(3).pubkey(), id, SOL, [&STATE[..], &[0; 4], &[bump]].concat());
    e.step("visit, page at another address", VISIT, &[], vec![reads(payer), new(key(3).pubkey())], &[]);
    e.put(theirs, id, SOL, [&STATE[..], &[255; 4], &[their_bump]].concat());
    e.step("visit past the highest count", VISIT, &[], vec![reads(stranger), new(theirs)], &[]);
}

/// Sells vouchers for SOL. The shop, the buyer and a stranger are keys 1 to 3.
fn solv(e: &mut Env) {
    const OPEN: [u8; 8] = [63, 32, 98, 163, 253, 60, 197, 211];
    const BUY: [u8; 8] = [192, 240, 120, 12, 107, 44, 155, 88];
    const REDEEM: [u8; 8] = [96, 16, 230, 3, 2, 123, 136, 72];
    const REFUND: [u8; 8] = [234, 86, 236, 241, 216, 155, 25, 84];
    const TOGGLE: [u8; 8] = [51, 157, 191, 23, 239, 202, 160, 93];
    const CONFIG: [u8; 8] = [108, 175, 43, 22, 132, 228, 138, 40];
    const VOUCHER: [u8; 8] = [127, 176, 109, 139, 21, 224, 171, 45];
    const DAY: i64 = 86_400;
    let (shop, buyer, stranger, id) = (key(1).pubkey(), key(2).pubkey(), key(3).pubkey(), e.id);
    for k in [buyer, stranger] {
        e.put(k, SYSTEM, 100 * SOL, vec![]);
    }
    let set = |e: &mut Env, time: i64| {
        let mut c: solana_clock::Clock = e.svm.get_sysvar();
        c.unix_timestamp = time;
        e.svm.set_sysvar(&c);
    };
    set(e, 1000 * DAY);
    let pda = |seeds: &[&[u8]]| Pubkey::find_program_address(seeds, &id).0;
    let config = |name: &str| pda(&[b"config", name.as_bytes()]);
    let vault = |c: &Pubkey| pda(&[b"vault", c.as_ref()]);
    let held = |who: &Pubkey, c: &Pubkey| pda(&[b"user_voucher", who.as_ref(), c.as_ref()]);
    let terms = |price: u64, units: u16, last: i64| [&price.to_le_bytes()[..], &units.to_le_bytes(), &last.to_le_bytes()].concat();
    let texts = |all: [&[u8]; 6]| all.iter().flat_map(|t| [&(t.len() as u32).to_le_bytes()[..], t].concat()).collect::<Vec<u8>>();
    let about = |name: &str| texts([name.as_bytes(), "Кофе".as_bytes(), b"five cups", b"https://a.b/c.png", b"", b"https://a.b/terms"]);
    let open = |name: &str, price, units, last| [about(name), terms(price, units, last)].concat();
    let opens = |c: Pubkey| vec![new(c), new(vault(&c)), signs(shop), reads(SYSTEM)];
    let buys = |who: Pubkey, c: Pubkey| vec![signs(who), new(c), new(held(&who, &c)), new(vault(&c)), reads(SYSTEM)];
    let redeems = |by: Pubkey, who: Pubkey, c: Pubkey| vec![signs(by), new(c), new(held(&who, &c)), new(who), new(vault(&c)), reads(SYSTEM)];
    let n = |units: u16| units.to_le_bytes().to_vec();
    let of = |who: Pubkey, units: u16| [who.as_ref(), &units.to_le_bytes()].concat();
    // Changes one account of a list.
    let with = |mut all: Vec<AccountMeta>, i: usize, m: AccountMeta| { all[i] = m; all };

    let (price, last) = (SOL / 10, 1010 * DAY);
    let (a, b) = (config("a"), config("b"));
    e.step("buy before it exists", BUY, &n(1), buys(buyer, a), &[2]);
    e.step("open, no terms", OPEN, &about("a"), opens(a), &[]);
    e.step("open, text cut short", OPEN, &[9, 0, 0, 0, 65], opens(a), &[]);
    e.step("open, not text", OPEN, &[texts([b"a", &[255, 254], b"", b"", b"", b""]), terms(price, 5, last)].concat(), opens(a), &[]);
    e.step("open at another address", OPEN, &open("a", price, 5, last), opens(b), &[]);
    e.step("open, another vault", OPEN, &open("a", price, 5, last), with(opens(a), 1, new(vault(&b))), &[]);
    e.step("open, read-only vault", OPEN, &open("a", price, 5, last), with(opens(a), 1, reads(vault(&a))), &[]);
    e.step("open, wrong system program", OPEN, &open("a", price, 5, last), with(opens(a), 3, reads(id)), &[]);
    e.step("open, unsigned", OPEN, &open("a", price, 5, last), with(opens(a), 2, new(stranger)), &[]);
    e.step("open", OPEN, &open("a", price, 5, last), opens(a), &[]);
    e.step("open again", OPEN, &open("a", price, 5, last), opens(a), &[]);
    e.put(b, SYSTEM, 5000, vec![]);
    e.step("open, already has lamports", OPEN, &open("b", u64::MAX, 9, last), opens(b), &[]);
    let long = config("long");
    e.step("open, long texts", OPEN, &[texts([b"long", &[65; 100], &[66; 500], &[67; 100], b"", b""]), terms(price, 5, last)].concat(), opens(long), &[]);
    e.step("open, an empty id", OPEN, &open("", price, 5, last), opens(config("")), &[]);

    e.step("buy, unsigned", BUY, &n(1), with(buys(buyer, a), 0, new(buyer)), &[]);
    e.step("buy, no amount", BUY, &[1], buys(buyer, a), &[2]);
    e.step("buy too many", BUY, &n(6), buys(buyer, a), &[2]);
    e.step("buy, another's voucher", BUY, &n(1), with(buys(buyer, a), 2, new(held(&stranger, &a))), &[2]);
    e.step("buy, another vault", BUY, &n(1), with(buys(buyer, a), 3, new(vault(&b))), &[2]);
    e.step("buy, read-only config", BUY, &n(1), with(buys(buyer, a), 1, reads(a)), &[2]);
    e.step("buy, wrong system program", BUY, &n(1), with(buys(buyer, a), 4, reads(id)), &[2]);
    e.step("buy", BUY, &n(2), buys(buyer, a), &[2]);
    e.step("buy again", BUY, &n(1), buys(buyer, a), &[2]);
    e.step("buy none", BUY, &n(0), buys(buyer, a), &[2]);
    e.step("buy, another's voucher that exists", BUY, &n(1), with(buys(stranger, a), 2, new(held(&buyer, &a))), &[3]);
    e.step("buy, cost doesn't fit", BUY, &n(2), buys(buyer, b), &[2]);
    e.step("buy, not enough SOL", BUY, &n(1), buys(buyer, b), &[2]);
    let voucher = e.svm.get_account(&held(&buyer, &a)).unwrap().data;
    e.put(key(19).pubkey(), id, SOL, voucher);
    e.step("buy with a voucher as the config", BUY, &n(1), with(buys(buyer, a), 1, new(key(19).pubkey())), &[2]);

    e.step("pause, a stranger", TOGGLE, &[0], vec![new(a), signs(stranger)], &[3]);
    e.step("pause, unsigned", TOGGLE, &[0], vec![new(a), reads(shop)], &[]);
    e.step("pause, not yes or no", TOGGLE, &[2], vec![new(a), signs(shop)], &[]);
    e.step("pause, nothing said", TOGGLE, &[], vec![new(a), signs(shop)], &[]);
    e.step("pause, read-only", TOGGLE, &[0], vec![reads(a), signs(shop)], &[]);
    e.step("pause", TOGGLE, &[0], vec![new(a), signs(shop)], &[]);
    e.step("buy while paused", BUY, &n(1), buys(buyer, a), &[2]);
    e.step("sell again", TOGGLE, &[1], vec![new(a), signs(shop)], &[]);

    e.step("redeem, a stranger", REDEEM, &of(buyer, 1), redeems(stranger, buyer, a), &[3]);
    e.step("redeem, the buyer", REDEEM, &of(buyer, 1), with(redeems(buyer, buyer, a), 3, new(buyer)), &[2]);
    e.step("redeem, unsigned", REDEEM, &of(buyer, 1), with(redeems(shop, buyer, a), 0, new(stranger)), &[]);
    e.step("redeem too many", REDEEM, &of(buyer, 4), redeems(shop, buyer, a), &[]);
    e.step("redeem, rent to a stranger", REDEEM, &of(buyer, 3), with(redeems(shop, buyer, a), 3, new(stranger)), &[]);
    e.step("redeem, another owner", REDEEM, &of(stranger, 1), redeems(shop, buyer, a), &[]);
    e.step("redeem, another vault", REDEEM, &of(buyer, 1), with(redeems(shop, buyer, a), 4, new(vault(&b))), &[]);
    e.step("redeem from another shop's config", REDEEM, &of(buyer, 1), with(redeems(shop, buyer, a), 1, new(b)), &[]);
    e.step("redeem, read-only owner", REDEEM, &of(buyer, 1), with(redeems(shop, buyer, a), 3, reads(buyer)), &[]);
    e.step("redeem, read-only vault", REDEEM, &of(buyer, 1), with(redeems(shop, buyer, a), 4, reads(vault(&a))), &[]);
    e.step("redeem, wrong system program", REDEEM, &of(buyer, 1), with(redeems(shop, buyer, a), 5, reads(id)), &[]);
    e.step("redeem, no units given", REDEEM, buyer.as_ref(), redeems(shop, buyer, a), &[]);
    e.step("redeem one", REDEEM, &of(buyer, 1), redeems(shop, buyer, a), &[]);
    e.step("redeem none", REDEEM, &of(buyer, 0), redeems(shop, buyer, a), &[]);
    e.step("redeem the rest", REDEEM, &of(buyer, 2), redeems(shop, buyer, a), &[]);
    e.step("redeem after that", REDEEM, &of(buyer, 1), redeems(shop, buyer, a), &[]);
    e.step("the shop buys its own", BUY, &n(2), buys(shop, a), &[]);
    e.step("the shop redeems one of its own", REDEEM, &of(shop, 1), redeems(shop, shop, a), &[]);
    e.step("the shop redeems its last one", REDEEM, &of(shop, 1), redeems(shop, shop, a), &[]);

    let c = config("c");
    e.step("open another", OPEN, &open("c", price, 5, last), opens(c), &[]);
    e.step("buy there", BUY, &n(4), buys(buyer, c), &[2]);
    e.step("a stranger buys there", BUY, &n(1), buys(stranger, c), &[3]);
    e.step("buy when sold out", BUY, &n(1), buys(stranger, c), &[3]);
    let refunds = |who: Pubkey, c: Pubkey| buys(who, c);
    e.step("refund, unsigned", REFUND, &[], with(refunds(buyer, c), 0, new(buyer)), &[]);
    e.step("refund, another's voucher", REFUND, &[], with(refunds(buyer, c), 2, new(held(&stranger, &c))), &[2]);
    e.step("refund, another vault", REFUND, &[], with(refunds(buyer, c), 3, new(vault(&a))), &[2]);
    e.step("refund, another config", REFUND, &[], with(refunds(buyer, c), 1, new(a)), &[2]);
    e.step("refund, wrong system program", REFUND, &[], with(refunds(buyer, c), 4, reads(id)), &[2]);
    e.step("redeem one there", REDEEM, &of(buyer, 1), redeems(shop, buyer, c), &[]);
    e.step("refund", REFUND, &[], refunds(buyer, c), &[2]);
    e.step("refund again", REFUND, &[], refunds(buyer, c), &[2]);
    e.step("buy after a refund", BUY, &n(1), buys(buyer, c), &[2]);
    e.step("buy none, then", BUY, &n(0), buys(buyer, long), &[2]);
    e.step("refund none", REFUND, &[], refunds(buyer, long), &[2]);
    set(e, last - 1);
    e.step("buy in the last second", BUY, &n(1), buys(buyer, long), &[2]);
    set(e, last);
    e.step("buy too late", BUY, &n(1), buys(buyer, long), &[2]);
    e.step("refund after the last day", REFUND, &[], refunds(buyer, c), &[2]);

    // Accounts that aren't what they should be.
    let real = e.svm.get_account(&long).unwrap();
    for (n, name, owner, data) in [
        (20, "buy, another program's config", SYSTEM, real.data.clone()),
        (21, "buy, no room for a tag", id, vec![1; 4]),
        (22, "buy, another kind of account", id, vec![7; 1170]),
        (23, "buy, only a tag", id, CONFIG.to_vec()),
        (24, "buy, a text that is too long", id, [&real.data[..40], &[255; 1130]].concat()),
        (25, "buy, no room for the terms", id, real.data[..800].to_vec()),
    ] {
        let fake = key(n).pubkey();
        e.put(fake, owner, SOL, data);
        e.step(name, BUY, &1u16.to_le_bytes(), buys(buyer, fake), &[2]);
    }
    let full = |units: u16| [&VOUCHER[..], stranger.as_ref(), long.as_ref(), &units.to_le_bytes()].concat();
    set(e, last - 1);
    e.put(held(&stranger, &long), id, SOL, full(u16::MAX));
    e.step("buy past the most units", BUY, &n(1), buys(stranger, long), &[3]);
    e.put(held(&stranger, &long), id, SOL, [full(1), vec![0; 5]].concat());
    e.step("buy, longer voucher", BUY, &n(1), buys(stranger, long), &[3]);
    e.put(held(&stranger, &long), SYSTEM, 5000, vec![]);
    e.step("buy, voucher already has lamports", BUY, &n(1), buys(stranger, long), &[3]);
    e.step("no data", [0; 8], &[], buys(stranger, long), &[3]);
}

fn main() {
    let folders: Vec<String> = std::env::args().skip(1).collect();
    let programs: [(&str, &str, &str, fn(&mut Env)); 5] = [
        ("counter", "counter_anchor", "BmDHboaj1kBUoinJKKSRqKfMeRKJqQqEbUj1VgzeQe4A", counter),
        ("transfer_sol", "transfer_sol", "4fQVnLWKKKYxtxgGn7Haw8v2g2Hzbu8K61JvWKvqAi7W", transfer_sol),
        ("pda_rent_payer", "pda_rent_payer", "7Hm9nsYVuBZ9rf8z9AMUHreZRv8Q4vLhqwdVTCawRZtA", pda_rent_payer),
        ("program_derived_addresses", "program_derived_addresses_program", "oCCQRZyAbVxujyd8m57MPmDzZDmy2FoKW4ULS7KofCE", program_derived_addresses),
        ("solv", "rwa", "ADQjPmwcq7mTgW4FHuopimbKPzQrpcikAkpsNHT18p7K", solv),
    ];
    let mut wrong = 0;
    let only = folders.get(2);
    for (port, original, id, run) in programs {
        if only.is_some_and(|n| n != port) {
            continue;
        }
        let go = |path: String| {
            let so = std::fs::read(&path).expect(&path);
            let id = Pubkey::from_str(id).unwrap();
            let mut e = Env { svm: LiteSVM::new(), id, steps: vec![] };
            e.svm.add_program(id, &so).unwrap();
            // Set, not airdropped, so that both runs start with the same accounts.
            e.put(key(1).pubkey(), SYSTEM, 100 * SOL, vec![]);
            run(&mut e);
            (so.len(), e.steps)
        };
        let (theirs, ours) = (go(format!("{}/{original}.so", folders[0])), go(format!("{}/{port}.so", folders[1])));
        println!("\n{port}: {} bytes in Anchor, {} in rat-sdk", theirs.0, ours.0);
        for ((name, a, before), (_, b, after)) in theirs.1.into_iter().zip(ours.1) {
            // Where a sum doesn't fit, Anchor's code panics and the port returns the runtime's error for it.
            // It also runs out of memory on a text that claims to be longer than the account.
            let clean = |b: &str| ["ArithmeticOverflow)", "InsufficientFunds)", "Custom(3003))"].iter().any(|e| b.ends_with(e));
            let same = before == after && match (&a, &b) {
                (Ok(_), Ok(_)) => true,
                (Err(a), Err(b)) => a == b || a.ends_with("ProgramFailedToComplete)") && clean(b),
                _ => false,
            };
            println!("  {} {name}: {a:?} | {b:?}", if same { "same" } else { "DIFFERENT" });
            if before != after {
                println!("    Anchor:\n{before}    rat-sdk:\n{after}");
            }
            wrong += !same as u32;
        }
    }
    println!("\n{wrong} different");
    std::process::exit((wrong > 0) as i32);
}
