use rat_check::{functions, warnings};
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{exit, Command, Stdio};
use std::{env, fs};

fn stop(why: &str) -> ! {
    eprintln!("rat-check: {why}");
    exit(2)
}

/// Every program in `target/sbp*/release`, the copy that still has its function names.
fn programs(target: &Path) -> Vec<PathBuf> {
    let folders = fs::read_dir(target).into_iter().flatten().flatten().map(|f| f.path());
    let sbf = folders.filter(|f| f.file_name().is_some_and(|n| n.to_string_lossy().starts_with("sbp")));
    let files = sbf.flat_map(|f| fs::read_dir(f.join("release")).into_iter().flatten().flatten().map(|f| f.path()));
    files.filter(|f| f.extension().is_some_and(|e| e == "so")).collect()
}

fn main() {
    let args: Vec<String> = env::args().skip(1).collect();
    if args.iter().any(|a| a == "-h" || a == "--help") {
        println!("Builds your Solana program with `cargo build-sbf` and fails if a function in it\nuses more than 4 KB of stack. Everything you add goes to `cargo build-sbf`.\n\n  rat-check\n  rat-check --arch v3 --tools-version v1.59 -- --features mine");
        return;
    }
    // Its own folder, so an old program of yours can't be mistaken for the new one.
    let target = env::current_dir().unwrap_or_else(|e| stop(&e.to_string())).join("target/rat-check");
    let _ = fs::create_dir_all(&target);
    for old in programs(&target) {
        fs::remove_file(&old).unwrap_or_else(|e| stop(&format!("{}: {e}", old.display())));
    }
    let mut build = Command::new("cargo")
        .arg("build-sbf")
        .arg("--sbf-out-dir")
        .arg(target.join("deploy"))
        .args(&args)
        .env("CARGO_TARGET_DIR", &target)
        .env("CARGO_PROFILE_RELEASE_STRIP", "false")
        .stderr(Stdio::piped())
        .spawn()
        .unwrap_or_else(|e| stop(&format!("can't run cargo: {e}")));
    let mut log = String::new();
    for line in BufReader::new(build.stderr.take().unwrap()).split(b'\n') {
        let line = String::from_utf8_lossy(&line.unwrap_or_else(|e| stop(&e.to_string()))).into_owned();
        // These are sorted out below. The rest is the build talking, so pass it on.
        if !line.contains("large stack variables") {
            let _ = writeln!(std::io::stderr(), "{line}");
        }
        log += &line;
        log.push('\n');
    }
    if !build.wait().is_ok_and(|s| s.success()) {
        stop("the build failed");
    }

    let warnings = warnings(&log);
    let programs = programs(&target);
    if programs.is_empty() {
        stop("the build made no program");
    }
    let mut bad = 0;
    for program in &programs {
        let name = program.file_name().unwrap().to_string_lossy();
        let elf = fs::read(program).unwrap_or_else(|e| stop(&format!("{name}: {e}")));
        let Some(there) = functions(&elf) else { stop(&format!("{name} has no function names, so I can't tell what is in it")) };
        for (function, size) in warnings.iter().filter(|(f, _)| there.contains(*f)) {
            bad += 1;
            println!("{name}: {function:#} needs {size} bytes of stack, and 4096 is the limit");
        }
    }
    let rest = warnings.len().saturating_sub(bad);
    if rest > 0 {
        println!("{rest} more the compiler complained about never made it into the program. Ignore them.");
    }
    if bad > 0 {
        println!("Fix these before you deploy: they can write over another function's data without an error.\nPut the big values in a Box, or pass them by reference.");
        exit(1);
    }
    println!("ok: every function in {} fits in its 4 KB of stack", if programs.len() == 1 { "your program" } else { "your programs" });
}
