//! Sends the same transactions to an Anchor program and to its port, and checks that both accept
//! or refuse each one, for the same reason, and leave every account the same, byte for byte.
//!
//! `cargo run ORIGINALS PORTS`, two folders with a `.so` for each program.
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

fn main() {
    let folders: Vec<String> = std::env::args().skip(1).collect();
    let programs: [(&str, &str, &str, fn(&mut Env)); 4] = [
        ("counter", "counter_anchor", "BmDHboaj1kBUoinJKKSRqKfMeRKJqQqEbUj1VgzeQe4A", counter),
        ("transfer_sol", "transfer_sol", "4fQVnLWKKKYxtxgGn7Haw8v2g2Hzbu8K61JvWKvqAi7W", transfer_sol),
        ("pda_rent_payer", "pda_rent_payer", "7Hm9nsYVuBZ9rf8z9AMUHreZRv8Q4vLhqwdVTCawRZtA", pda_rent_payer),
        ("program_derived_addresses", "program_derived_addresses_program", "oCCQRZyAbVxujyd8m57MPmDzZDmy2FoKW4ULS7KofCE", program_derived_addresses),
    ];
    let mut wrong = 0;
    for (port, original, id, run) in programs {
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
            let clean = |b: &str| b.ends_with("ArithmeticOverflow)") || b.ends_with("InsufficientFunds)");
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
