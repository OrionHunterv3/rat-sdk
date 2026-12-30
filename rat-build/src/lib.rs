//! Builds a Rattle crate for Solana. Call `solana()` from `build.rs`, and copy
//! `vault-rat/solana.rs`, which includes what this makes.
//!
//! Rattle's compiler only makes programs for x86-64 Linux. But code in its Rust dialect means
//! the same as in Rust, so this takes out what only Rattle reads, such as contracts, and
//! Solana's own compiler builds the rest. For SBPF v3 it also makes calls to the runtime go by
//! number. It changes no other code.
use std::{env, fs, path::Path};

/// Attributes that only Rattle reads.
const MARKS: [&str; 4] = ["#[total]", "#![dialect(", "#![targets(", "#![confined"];
/// The words that start a clause of a contract. Rattle reserves both, so no other code starts with one.
const CLAUSES: [&str; 2] = ["requires", "ensures"];

pub fn solana() {
    let out = env::var("OUT_DIR").unwrap();
    println!("cargo:rerun-if-changed=src");
    let program = fs::read_to_string("Cargo.toml").unwrap().contains("cdylib");
    let on_solana = env::var("CARGO_CFG_TARGET_OS").is_ok_and(|os| os == "solana");
    let by_numbers = on_solana && env::var("CARGO_CFG_TARGET_FEATURE").is_ok_and(|f| f.split(',').any(|f| f == "static-syscalls"));
    for entry in fs::read_dir("src").unwrap() {
        let path = entry.unwrap().path();
        if path.extension().is_none_or(|e| e != "rt") {
            panic!("{} isn't a .rt file, and this doesn't look inside folders", path.display());
        }
        println!("cargo:rerun-if-changed={}", path.display());
        let mut code = to_rust(&fs::read_to_string(&path).unwrap()).unwrap_or_else(|e| panic!("{}: {e}", path.display()));
        let name = path.file_stem().unwrap().to_str().unwrap();
        if name == "lib" {
            // A file that `include!` reads can't have these.
            code = code.replace("//!", "//");
            if on_solana && program {
                code += PANIC;
            }
        }
        if by_numbers {
            code = by_number(&code).unwrap_or_else(|e| panic!("{}: {e}", path.display()));
        }
        fs::write(Path::new(&out).join(name).with_extension("rs"), code).unwrap();
    }
}

const PANIC: &str = r#"
#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    unsafe extern "C" {
        fn abort() -> !;
    }
    unsafe { abort() }
}
"#;

/// Programs for SBPF v3, which is all that the networks let you deploy, call the runtime by
/// number instead of by name. This turns each function in an `unsafe extern "C"` block into one
/// that does. Rattle has no way to say it, since its code can't depend on the target.
fn by_number(code: &str) -> Result<String, String> {
    let mut out = String::new();
    let mut within = false;
    for (i, line) in code.lines().enumerate() {
        let text = line.trim();
        if !within && text == "unsafe extern \"C\" {" {
            within = true;
        } else if within && text == "}" {
            within = false;
        } else if !within && !text.starts_with("//") && text.split_whitespace().collect::<String>().contains("extern\"C\"{") {
            return Err(format!("line {}: write this as `unsafe extern \"C\" {{`, with nothing after it", i + 1));
        } else if within && !text.is_empty() && !text.starts_with("//") {
            out += &call(text).ok_or(format!("line {}: in an `extern` block, write each function on its own line, as `fn name(..);`", i + 1))?;
        } else {
            out += line;
        }
        out += "\n";
    }
    Ok(out)
}

/// The function that calls the number, for a line like `fn sol_log_(text: *const u8, len: u64);`.
fn call(line: &str) -> Option<String> {
    let head = line.strip_suffix(';')?;
    let (name, rest) = head.trim_start_matches("pub ").strip_prefix("fn ")?.split_once('(')?;
    // Its number comes from exactly these letters, so a stray space would call something else.
    if name.is_empty() || !name.bytes().all(|c| c == b'_' || c.is_ascii_alphanumeric()) { return None; }
    let (args, returns) = rest.rsplit_once(')')?;
    let (mut names, mut types, mut depth) = (String::new(), String::new(), 0);
    for arg in args.split_inclusive(|c| {
        depth += matches!(c, '[' | '(' | '<') as i32 - matches!(c, ']' | ')' | '>') as i32;
        c == ',' && depth == 0
    }) {
        if arg.trim().is_empty() { continue; }
        let (name, of) = arg.trim().trim_end_matches(',').split_once(": ")?;
        names += &format!("{name}, ");
        types += &format!("{of}, ");
    }
    let number = murmur3(name.as_bytes());
    Some(format!("#[allow(improper_ctypes_definitions)] #[inline(always)] unsafe {head} {{ let call: extern \"C\" fn({types}){returns} = unsafe {{ core::mem::transmute({number:#x}usize) }}; call({names}) }}"))
}

/// The 32-bit murmur3 hash, which is a runtime function's number.
fn murmur3(name: &[u8]) -> u32 {
    let mix = |k: u32| k.wrapping_mul(0xcc9e2d51).rotate_left(15).wrapping_mul(0x1b873593);
    let word = |bytes: &[u8]| bytes.iter().rev().fold(0, |k, b| k << 8 | *b as u32);
    let chunks = name.chunks_exact(4);
    let last = mix(word(chunks.remainder()));
    let mut h = chunks.fold(0u32, |h, k| (h ^ mix(word(k))).rotate_left(13).wrapping_mul(5).wrapping_add(0xe6546b64));
    h ^= last ^ name.len() as u32;
    h = (h ^ h >> 16).wrapping_mul(0x85ebca6b);
    h = (h ^ h >> 13).wrapping_mul(0xc2b2ae35);
    h ^ h >> 16
}

/// Which bytes are code, and not in a comment, a string or a character.
fn is_code(text: &str) -> Vec<bool> {
    let b = text.as_bytes();
    let mut code = vec![true; b.len()];
    let named = |at: usize| b[at] == b'_' || b[at].is_ascii_alphanumeric();
    let mut i = 0;
    while i < b.len() {
        let rest = &b[i..];
        let len = if rest.starts_with(b"//") {
            rest.iter().position(|c| *c == b'\n').unwrap_or(rest.len())
        } else if rest.starts_with(b"/*") {
            let (mut depth, mut n) = (1, 2);
            while depth > 0 && n < rest.len() {
                let two = &rest[n..rest.len().min(n + 2)];
                depth += (two == b"/*") as i32 - (two == b"*/") as i32;
                n += if two == b"/*" || two == b"*/" { 2 } else { 1 };
            }
            n
        } else if rest[0] == b'r' && (i == 0 || !named(i - 1) || matches!(b[i - 1], b'b' | b'c') && (i == 1 || !named(i - 2))) {
            // A raw string, unless no quote follows.
            let marks = rest[1..].iter().take_while(|c| **c == b'#').count();
            if rest.get(1 + marks) != Some(&b'"') { i += 1; continue; }
            let end = [b"\"", "#".repeat(marks).as_bytes()].concat();
            let from = marks + 2;
            rest[from..].windows(end.len()).position(|w| w == end).map_or(rest.len(), |n| from + n + end.len())
        } else if rest[0] == b'"' || rest.starts_with(b"'\\") {
            let mut n = 1;
            while n < rest.len() && rest[n] != rest[0] {
                n += if rest[n] == b'\\' { 2 } else { 1 };
            }
            (n + 1).min(rest.len())
        } else if rest[0] == b'\'' {
            // One character and a quote. Without that quote it's a lifetime, or a name in a proof.
            let one = text[i + 1..].chars().next().map_or(0, char::len_utf8);
            if one == 0 || rest.get(1 + one) != Some(&b'\'') { i += 1; continue; }
            one + 2
        } else {
            i += 1;
            continue;
        };
        code[i..i + len].fill(false);
        i += len;
    }
    code
}

/// Blanks out what only Rattle reads. Every other line stays as it is, at the same number.
///
/// A clause has to start its line. Its braces may go on for several lines, but nothing can follow
/// them. An attribute needs a line of its own. Anything else is an error, so no code gets lost.
pub fn to_rust(code: &str) -> Result<String, String> {
    let is = is_code(code);
    let mut out = String::new();
    let (mut depth, mut start) = (0, 0);
    for (i, whole) in code.split_inclusive('\n').enumerate() {
        let line = whole.trim_end_matches('\n').trim_end_matches('\r');
        let text = line.trim_start();
        let first = start + line.len() - text.len();
        let is_first = is.get(first) == Some(&true);
        // What is code in this line, and where.
        let marks = line.char_indices().filter(|(at, c)| is[start + at] && !c.is_whitespace());
        let clause = is_first && CLAUSES.iter().any(|c| text.strip_prefix(c).is_some_and(|rest| !rest.starts_with(|c: char| c == '_' || c.is_alphanumeric())));
        let mark = is_first && MARKS.iter().any(|m| text.starts_with(m));
        if depth > 0 || clause || mark {
            let (open, close) = if depth == 0 && mark { ('[', ']') } else { ('{', '}') };
            let (mut ended, mut opened) = (false, depth > 0);
            for (_, c) in marks {
                if ended {
                    return Err(format!("line {}: put what follows this {} on its own line", i + 1, if mark { "attribute" } else { "clause" }));
                }
                opened |= c == open;
                depth += (c == open) as i32 - (c == close) as i32;
                ended = opened && depth == 0;
                if depth < 0 {
                    return Err(format!("line {}: this closes what was never open", i + 1));
                }
            }
            if !opened {
                return Err(format!("line {}: a clause needs its {{ on the same line", i + 1));
            }
            if mark && depth != 0 {
                return Err(format!("line {}: keep this attribute on one line", i + 1));
            }
        } else {
            out += line;
        }
        out += "\n";
        start += whole.len();
    }
    if depth != 0 {
        return Err("a clause never ends".into());
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::{by_number, murmur3, to_rust};

    #[test]
    fn takes_out_only_what_rattle_reads() {
        let code = "#![dialect(Rust)]\n#[total]\n#[inline]\nfn half(n: u64) -> u64\n    requires { n > 0 }\n    ensures small {\n        (r : _) → { r < n }\n    }\n{\n    let ensures_it = n;\n    ensures_it / 2\n}\n";
        let rust = "\n\n#[inline]\nfn half(n: u64) -> u64\n\n\n\n\n{\n    let ensures_it = n;\n    ensures_it / 2\n}\n";
        assert_eq!(to_rust(code).unwrap(), rust);
    }

    #[test]
    fn calls_the_runtime_by_number() {
        // These are the numbers that Solana's own `solana-define-syscall` makes.
        for (name, number) in [("abort", 0xb6fc1a11), ("sol_log_", 0x207559bd), ("sol_sha256", 0x11f49d86), ("sol_invoke_signed_c", 0xa22b9c85),
            ("sol_get_rent_sysvar", 0xbf7188f6), ("sol_log_data", 0x7317b434), ("sol_try_find_program_address", 0x48504a38)] {
            assert_eq!(murmur3(name.as_bytes()), number, "{name}");
        }
        let code = "a\nunsafe extern \"C\" {\n    fn sol_log_(text: *const [u8; 2], len: u64) -> u64;\n}\nb\n";
        let made = by_number(code).unwrap();
        assert_eq!(made.lines().count(), 5);
        assert!(made.contains("extern \"C\" fn(*const [u8; 2], u64, ) -> u64 = unsafe { core::mem::transmute(0x207559bdusize) }; call(text, len, ) }"), "{made}");
        assert!(by_number("unsafe extern \"C\" {\n    fn split(\n    );\n}\n").is_err());
    }

    #[test]
    fn keeps_every_check() {
        // From issues 7 and 11: a brace in a string, and variables with a name that looks like a clause.
        let check = "    if !user.is_signer() { return Err(1); }\n";
        for clause in ["    ensures { msg == \"{\" }\n", "    ensures { a } // {\n", "    ensures { a /* { */ }\n", "    ensures { c == '{' }\n",
            "    ensures { s == r#\"\"{\"# }\n", "    ensures { c == '\\'' }\n", "    ensures{ a }\n"] {
            assert_eq!(to_rust(&format!("{clause}{check}")).as_deref(), Ok(&*format!("\n{check}")), "{clause}");
        }
        for code in ["    invariant = match equal(data, user) {\n        true => true,\n        false => false,\n    }\n", "    decreases = { 1 }\n",
            "/*\nensures { a }\n*/\n", "    let s = \"\nrequires { a }\n#[total]\n\";\n", "fn f<'a>(x: &'a u8) { g('}') }\n", "    let requires_it = 1;\n    requires_it;\n"] {
            assert_eq!(to_rust(code).as_deref(), Ok(code));
        }
        assert!(to_rust("#[total] fn f() { check() }\n").is_err());
        assert!(to_rust("    requires } {\n").is_err());
    }

    #[test]
    fn refuses_a_name_that_is_not_plain() {
        for line in ["fn  sol_log_(a: u64);", "fn sol_log_ (a: u64);", "fn (a: u64);"] {
            assert!(by_number(&format!("unsafe extern \"C\" {{\n    {line}\n}}\n")).is_err(), "{line}");
        }
        assert!(by_number("unsafe  extern \"C\" {\n    fn sol_log_(a: u64);\n}\n").is_err());
    }

    #[test]
    fn refuses_what_it_cannot_split() {
        assert!(to_rust("    requires { a } {\n").is_err());
        assert!(to_rust("    requires\n    { a }\n").is_err());
        assert!(to_rust("    requires { a\n").is_err());
    }
}
