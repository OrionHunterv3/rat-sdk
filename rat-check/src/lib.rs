//! `cargo build-sbf` prints an error when a function needs more than 4 KB of stack, but it
//! prints it for functions that never reach your program too, and it builds the program either
//! way. This reads the build's output and the program, and keeps the ones that are really there.

use std::collections::{BTreeMap, BTreeSet};

/// Every function the compiler complained about, with the stack it needs.
/// Knows the wording of platform tools up to 1.51 and from 1.58 on.
pub fn warnings(log: &str) -> BTreeMap<String, u64> {
    let mut found = BTreeMap::new();
    for part in log.split("Error: Function ").skip(1) {
        let line = part.split("Error: Function ").next().unwrap();
        if !line.contains("large stack variables") {
            continue;
        }
        let name = line.split_whitespace().next().unwrap_or("").to_string();
        let size = line.split("function frame size: ").nth(1).and_then(|s| s.split(|c: char| !c.is_ascii_digit()).next()?.parse().ok());
        found.insert(name, size.unwrap_or(0));
    }
    found
}

fn number(elf: &[u8], at: usize, bytes: usize) -> Option<usize> {
    let mut n = [0; 8];
    n[..bytes].copy_from_slice(elf.get(at..at.checked_add(bytes)?)?);
    usize::try_from(u64::from_le_bytes(n)).ok()
}

/// The names of the functions in a program. `None` if the file isn't an ELF or has no names.
pub fn functions(elf: &[u8]) -> Option<BTreeSet<String>> {
    if !elf.starts_with(b"\x7fELF\x02\x01") {
        return None;
    }
    let (table, size, count) = (number(elf, 40, 8)?, number(elf, 58, 2)?, number(elf, 60, 2)?);
    let section = |i: usize, field: usize, bytes| number(elf, table.checked_add(i.checked_mul(size)?)?.checked_add(field)?, bytes);
    let mut names = BTreeSet::new();
    for i in 0..count {
        // 2 is the full symbol table
        if section(i, 4, 4)? != 2 {
            continue;
        }
        let symbols = elf.get(section(i, 24, 8)?..)?.get(..section(i, 32, 8)?)?;
        let text = elf.get(section(section(i, 40, 4)?, 24, 8)?..)?;
        for symbol in symbols.chunks_exact(24) {
            if symbol[4] & 15 == 2 {
                let name = text.get(number(symbol, 0, 4)?..)?;
                names.insert(String::from_utf8_lossy(&name[..name.iter().position(|b| *b == 0)?]).into_owned());
            }
        }
    }
    (!names.is_empty()).then_some(names)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn both_wordings() {
        let log = "   Compiling a\nError: Function _ZN1a overflows the maximum allowed frame space by accessing an offset 128 bytes greater than the maximum of 4096. Please, minimize large stack variables. Estimated function frame size: 4224 bytes. Exceeding\n\
                   Error: Function _ZN1b Stack offset of 5056 exceeded max offset of 4096 by 960 bytes, please minimize large stack variables. Estimated function frame size: 5056 bytes. Exceeding\n\
                   error: Function pointers are something else\n";
        assert_eq!(warnings(log), BTreeMap::from([("_ZN1a".into(), 4224), ("_ZN1b".into(), 5056)]));
    }

    /// Damaged files must give `None`, never a crash.
    #[test]
    fn damaged_files() {
        let mut elf = vec![0u8; 300];
        elf[..6].copy_from_slice(b"\x7fELF\x02\x01");
        for at in 6..elf.len() {
            for byte in [1, 2, 0x7f, 0xff] {
                let mut bad = elf.clone();
                bad[58] = 64;
                bad[60] = 3;
                bad[at] = byte;
                functions(&bad);
                functions(&bad[..at]);
            }
        }
        assert_eq!(functions(b"not a program"), None);
    }
}
