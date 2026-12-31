//! Instructions that take any number of accounts, big states, and addresses as text.
mod input;
use input::*;
use rat_sdk::{ERR_ACCOUNTS, ERR_DUPLICATE};

mod with_rest {
    use rat_sdk::{instructions, part, refuse, state, InputRest, U16, U64};

    part! {
        pub struct Row { a: U16, b: U64 }
    }
    state! {
        pub struct Table = 7 { rows: [Row; 3], last: U16 }
    }
    instructions! {
        0 => sum,
        1 => start,
        2 => close,
    }

    /// Accounts: one to write the sum to, one more, then any number to add up.
    fn sum(mut input: InputRest<2>) -> Result<(), u64> {
        let (mut sum, mut i) = (0, 0);
        while i < input.rest.len() {
            // Both are borrowed at once, and may be the same account.
            let (named, a) = (&input.accounts[0], input.rest.get(&input.accounts, i)?);
            sum += a.lamports() + a.data()[0] as u64 + named.data()[0] as u64;
            i += 1;
        }
        assert_eq!(input.rest.get(&input.accounts, i).err(), Some(rat_sdk::ERR_ACCOUNTS));
        assert_eq!(input.rest.is_empty(), i == 0);
        input.accounts[0].set_lamports(sum);
        input.accounts[0].data_mut()[0] = 9;
        // A change to a named account shows in the rest.
        if i > 0 && input.rest.get(&input.accounts, 0)?.key() == input.accounts[0].key() && input.rest.get(&input.accounts, 0)?.data()[0] != 9 {
            return Err(refuse(10));
        }
        Ok(())
    }
    /// Data: which named account to close, and which of the rest gets its lamports.
    fn close(mut input: InputRest<2>) -> Result<(), u64> {
        let (n, to) = (input.data[0] as usize, input.data[1] as usize);
        input.rest.close(&mut input.accounts, n, to)
    }
    fn start(mut input: InputRest<1>) -> Result<(), u64> {
        let t = input.accounts[0].start::<Table>(input.program)?;
        t.rows[2].b.set(0x0102030405060708);
        t.last.set(0x0a0b);
        Ok(())
    }
}

/// `from[i]` is the account that number `i` is, and any of them can repeat.
fn call_rest(accounts: &[Acc], from: &[usize], ix: &[u8], id: &[u8; 32]) -> (u64, Vec<u64>, Vec<usize>) {
    let mut b = serialize(accounts, ix, id);
    let (at, s) = (data_start(accounts), starts(accounts));
    b[0] = from.len() as u64;
    list(&mut b, at + ix.len() + 32, &from.iter().map(|i| s[*i]).collect::<Vec<_>>());
    let p = b.as_mut_ptr() as *mut u8;
    (unsafe { with_rest::entrypoint(p, p.add(at)) }, b, s)
}

#[test]
fn the_rest_may_repeat() {
    let id = [9; 32];
    let new = |key: u8| Acc { flags: [true; 3], key: [key; 32], owner: id, lamports: 100 * key as u64, data: vec![key; 3] };
    let a = [new(1), new(2), new(3)];
    for (from, sum) in [(&[0, 1][..], 0), (&[0, 1, 2], 304), (&[0, 1, 2, 2], 608), (&[0, 1, 0], 102), (&[0, 1, 1, 0, 2, 2, 1], 102 + 2 * 203 + 2 * 304)] {
        let (code, b, s) = call_rest(&a, from, &[0], &id);
        assert_eq!((code, b[(s[0] + 72) / 8]), (0, sum), "{from:?}");
    }
    assert_eq!(call_rest(&a, &[0, 0, 1], &[0], &id).0, ERR_DUPLICATE, "the named ones may not");
    assert_eq!(call_rest(&a, &[0], &[0], &id).0, ERR_ACCOUNTS);
    assert_eq!(call_rest(&a, &[], &[0], &id).0, ERR_ACCOUNTS);
}

#[test]
fn closes_into_one_that_may_repeat() {
    let id = [9; 32];
    let new = |key: u8| Acc { flags: [true; 3], key: [key; 32], owner: id, lamports: 100 * key as u64, data: vec![key; 3] };
    let a = [new(1), new(2), new(3)];
    // Named 0 and 1, then the rest: account 2, account 0 again, account 1 again.
    let from = [0, 1, 2, 0, 1];
    let run = |n: u8, to: u8| {
        let (code, b, s) = call_rest(&a, &from, &[2, n, to], &id);
        (code, s.iter().map(|s| b[(s + 72) / 8]).collect::<Vec<_>>(), s.iter().map(|s| b[(s + 80) / 8]).collect::<Vec<_>>())
    };
    assert_eq!(run(1, 0), (0, vec![100, 0, 500], vec![3, 0, 3]));
    assert_eq!(run(1, 1), (0, vec![300, 0, 300], vec![3, 0, 3]), "it gets the lamports once");
    assert_eq!(run(0, 2), (0, vec![0, 300, 300], vec![0, 3, 3]));
    let same = (vec![100, 200, 300], vec![3, 3, 3]);
    for (n, to, code) in [(1, 2, ERR_DUPLICATE), (0, 1, ERR_DUPLICATE), (2, 0, ERR_ACCOUNTS), (0, 3, ERR_ACCOUNTS)] {
        assert_eq!(run(n, to), (code, same.0.clone(), same.1.clone()), "{n} into {to} changes nothing");
    }
}

#[test]
fn starts_a_state_in_place() {
    let id = [9; 32];
    let empty = |space| [Acc { flags: [true; 3], key: [1; 32], owner: id, lamports: 1, data: vec![0; space] }];
    let (code, b, s) = call_rest(&empty(33), &[0], &[1], &id);
    let bytes: Vec<u8> = b.iter().flat_map(|w| w.to_ne_bytes()).collect();
    let mut want = vec![0; 33];
    want[0] = 7;
    want[23..31].copy_from_slice(&[8, 7, 6, 5, 4, 3, 2, 1]);
    want[31..].copy_from_slice(&[11, 10]);
    assert_eq!((code, &bytes[s[0] + 88..s[0] + 121]), (0, &want[..]));
    let mut used = empty(33);
    used[0].data = want;
    assert_eq!(call_rest(&used, &[0], &[1], &id).0, rat_sdk::ERR_STATE, "it's in use");
    assert_eq!(call_rest(&empty(32), &[0], &[1], &id).0, rat_sdk::ERR_STATE);
    assert_eq!(call_rest(&empty(33), &[0], &[1], &[8; 32]).0, rat_sdk::ERR_OWNER);
}

#[test]
fn reads_addresses_as_text() {
    use rat_sdk::address;
    const TOKEN: rat_sdk::Address = address("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
    assert_eq!(TOKEN, rat_sdk::token::TOKEN);
    assert_eq!(address("TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"), rat_sdk::tokens::TOKEN_2022);
    assert_eq!(address("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL"), rat_sdk::token::ASSOCIATED);
    assert_eq!(address("11111111111111111111111111111111"), rat_sdk::system::SYSTEM);
    for wrong in ["", "1", "1111111111111111111111111111111", "111111111111111111111111111111111", "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5D", "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DAA",
        "0okenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", "zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz"] {
        assert!(std::panic::catch_unwind(|| address(wrong)).is_err(), "{wrong}");
    }
}
