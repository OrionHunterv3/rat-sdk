/// Prints null if the two always gave the same answer, or the first input where they didn't.
fn differ<A: Copy + std::fmt::Debug>(id: &str, inputs: impl Iterator<Item = A>, new: impl Fn(A) -> String, old: impl Fn(A) -> String) {
    for a in inputs {
        let o = old(a);
        let n = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| new(a))).unwrap_or("crash".into());
        if o != n { println!("{id} {{\"in\": \"{a:?}\", \"was\": {o:?}, \"now\": {n:?}}}"); return; }
    }
    println!("{id} null");
}
fn two<A: Copy, B: Copy>(a: &[A], b: &[B]) -> Vec<(A, B)> { a.iter().flat_map(|&x| b.iter().map(move |&y| (x, y))).collect() }
const SOL: u64 = 1_000_000_000;
const NUMS: &[u64] = &[100, 40, 41, 39, 60, 250, 1, 0, 2, 5 * SOL, u64::MAX - 40, u64::MAX - 1, u64::MAX];
const DAY: i64 = 86_400;

macro_rules! rule { ($name:ident, $inputs:expr, |$m:ident, $a:ident| $call:expr) => {
    macro_rules! $name { ($n:ident, $o:ident) => { differ(stringify!($n), $inputs.into_iter(), |$a| { use $n as $m; format!("{:?}", $call) }, |$a| { use $o as $m; format!("{:?}", $call) }) } }
} }
rule!(after_deposit, two(NUMS, NUMS), |m, a| m::after_deposit(a.0, a.1));
rule!(after_withdraw, two(NUMS, NUMS), |m, a| m::after_withdraw(a.0, a.1));
rule!(may_make, two(&[true, false], &two(NUMS, NUMS)), |m, a| m::may_make(a.0, a.1.0, a.1.1));
rule!(are_right, two(&two(&[1u8, 2], &[1u8, 2]), &two(&[3u8, 4], &[3u8, 4])), |m, a| m::are_right(&[a.0.0; 32], &[a.0.1; 32], &[a.1.0; 32], &[a.1.1; 32]));
rule!(may_take, two(&two(&[100i64, 99, 101, 0, -1], &[100i64, 0]), &two(&two(&[50u64, 49, 51, 0], &[50u64, 0]), &two(&[70u64, 69, 71, 0], &[70u64, 0]))),
    |m, a| m::may_take(a.0.0, a.0.1, a.1.0.0, a.1.0.1, a.1.1.0, a.1.1.1));
rule!(may_open, two(&two(&[true, false], &[7 * DAY, 0, 1, -1, (1 << 27) - 1, 1 << 27, (1 << 27) + 1]), &two(&[100u64, 0, 1, 65_534, 65_535, 65_536], &[50u64, 0, 1, 65_534, 65_535, 65_536])),
    |m, a| m::may_open(a.0.0, a.1.0, a.1.1, a.0.1));
rule!(may_stake, two(&two(&[true, false], &[5 * SOL, 0, 1, 2, (1 << 60) - 1, 1 << 60, (1 << 60) + 1]), &two(&[7 * DAY, 7 * DAY - 1, 7 * DAY + 1, 0, 1, -1, (1 << 27) - 1, 1 << 27, (1 << 27) + 1], &[7 * DAY, 0, 1])),
    |m, a| m::may_stake(a.0.0, a.0.1, a.1.0, a.1.1));
rule!(time_staked, two(&[8 * DAY, 7 * DAY, 7 * DAY - 1, 7 * DAY + 1, DAY, 1, 0, -1, (1 << 30) - 1, 1 << 30, (1 << 30) + 1, i64::MAX], &two(&[0, 1, DAY, i64::MIN, i64::MAX], &[7 * DAY, 0, 1, -1])),
    |m, a| m::time_staked(a.0, a.1.0, a.1.1));
rule!(reward, two(&two(&[5 * SOL, 1, 0, 1 << 60], &[100u64, 1, 0, 65_535]), &two(&[50u64, 0, 1, 65_535], &two(&[30 * DAY as u64, 1, 0, 1 << 30], &[7 * DAY as u64, 0, 1, 1 << 27]))),
    |m, a| m::reward(a.0.0, a.0.1, a.1.0, a.1.1.0, a.1.1.1));
rule!(quick, two(&two(&[100 * SOL, 1_000, 1, 0, (1 << 43) - 1], &[100 * SOL, 1_000, 1, 0, 1 << 20, (1 << 20) - 1, (1 << 43) - 1]), &[SOL, 1_000, 999, 334, 333, 1, 2, (1 << 41) - 1]),
    |m, a| m::quick(a.0.0, a.0.1, a.1));
rule!(fee, [10_000u64, 100, 99, 101, 1, 0, 150, SOL, u64::MAX], |m, a| m::fee(a));
const LIMITS: &[u64] = &[u64::MAX, 0, 1, SOL, 28_239_000, 28_240_000];
fn curves() -> Vec<(u64, u64)> { vec![(35 * SOL, 919_800_000_000_000), (30 * SOL, 1_073_000_000_000_000), (30 * SOL + 1, 1_072_999_999_999_999), (115_005_359_057, 279_900_000_000_001), (115_005_359_057, 279_900_000_000_000), (30 * SOL, 1_073_000_000_000_001), (30 * SOL - 1, 1_000_000_000_000_000), ((1 << 39) - 1, 1_000_000_000_000_000), (1 << 39, 1_000_000_000_000_000), (0, 1_000_000_000_000_000)] }
const AMOUNTS: &[u64] = &[1_000_000_000_000, 0, 1, 2, 153_200_000_000_000, 153_200_000_000_001, 639_900_000_000_000, 639_900_000_000_001, 793_100_000_000_000, 793_100_000_000_001, 73_000_000_000_000, u64::MAX];
/// The limits to try, and also exactly what the trade costs or pays, and one more and one less.
macro_rules! trades { ($f:ident, $free:expr, $total:expr) => { two(&curves(), AMOUNTS).into_iter().flat_map(|((s, t), n)| {
    let mut l = vec![$free];
    if let Ok(x) = curve::$f(s, t, n, $free) { let e: u64 = $total(&x); l.extend([e, e + 1, e.saturating_sub(1)]); }
    l.extend(LIMITS); l.into_iter().map(move |l| (s, t, n, l)) }) } }
macro_rules! trade { ($m:ident, $f:ident, $a:ident) => { $m::$f($a.0, $a.1, $a.2, $a.3).map(|t| (t.sol, t.tokens, t.moved, t.fee)) } }
rule!(buy, trades!(buy, u64::MAX, |x: &curve::Trade| x.moved + x.fee), |m, a| trade!(m, buy, a));
rule!(sell, trades!(sell, 0, |x: &curve::Trade| x.moved - x.fee), |m, a| trade!(m, sell, a));
