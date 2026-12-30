//! The runtime's input, built by hand.

pub struct Acc { pub flags: [bool; 3], pub key: [u8; 32], pub owner: [u8; 32], pub lamports: u64, pub data: Vec<u8> }

pub fn serialize(accounts: &[Acc], ix: &[u8], program: &[u8; 32]) -> Vec<u64> {
    let mut b = (accounts.len() as u64).to_le_bytes().to_vec();
    for a in accounts {
        b.push(0xff);
        b.extend(a.flags.map(u8::from));
        b.extend([0; 4]);
        b.extend(a.key);
        b.extend(a.owner);
        b.extend(a.lamports.to_le_bytes());
        b.extend((a.data.len() as u64).to_le_bytes());
        b.extend(&a.data);
        b.resize((b.len() + 10240).next_multiple_of(8), 0);
        b.extend(u64::MAX.to_le_bytes());
    }
    b.extend((ix.len() as u64).to_le_bytes());
    b.extend(ix);
    b.extend(program);
    // Miri then reports any read past the real end, up to the last word.
    b.resize(b.len().next_multiple_of(8), 0);
    b.chunks(8).map(|c| u64::from_ne_bytes(c.try_into().unwrap())).collect()
}

/// What the runtime passes as the second argument.
pub fn data_start(accounts: &[Acc]) -> usize {
    8 + accounts.iter().map(|a| 88 + (a.data.len() + 10240).next_multiple_of(8) + 8).sum::<usize>() + 8
}

/// Appends the list of addresses, as the runtime does. `from[i]` is the first copy of account `i`.
/// It writes pointers, not numbers, so that Miri knows what they point into.
pub fn list(buffer: &mut Vec<u64>, end: usize, from: &[usize]) {
    buffer.truncate(end.div_ceil(8));
    let at = buffer.len();
    buffer.resize(at + from.len(), 0);
    let base = buffer.as_mut_ptr() as *mut u8;
    base.expose_provenance();
    for (i, f) in from.iter().enumerate() {
        unsafe { (base as *mut *mut u8).add(at + i).write(base.add(*f)) };
    }
}

pub fn starts(accounts: &[Acc]) -> Vec<usize> {
    (0..accounts.len()).map(|i| data_start(&accounts[..i]) - 8).collect()
}
