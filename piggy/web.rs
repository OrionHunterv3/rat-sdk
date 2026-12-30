//! The proven rules, for the page: rustc --target wasm32-unknown-unknown --crate-type cdylib piggy/web.rs
#[path = "rules.rt"] mod rules;
#[no_mangle] pub extern "C" fn spent_today(now: i64, day: i64, spent: u64) -> u64 { rules::spent_today(now, day, spent) }
#[no_mangle] pub extern "C" fn may_take(owner: bool, needs_friend: bool, friend: bool, now: i64, opens: i64, amount: u64, balance: u64, spent: u64, most: u64) -> u64 { rules::may_take(owner, needs_friend, friend, now, opens, amount, balance, spent, most) }
#[no_mangle] pub extern "C" fn may_inherit(heir: bool, now: i64, seen: i64, quiet: i64) -> u64 { rules::may_inherit(heir, now, seen, quiet) }
