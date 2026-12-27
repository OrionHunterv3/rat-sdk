//! What rat-check is for. `big` needs more than 4 KB of stack, and `cargo build-sbf` builds it anyway.
#![no_std]
use core::hint::black_box;

const SIZE: usize = if cfg!(feature = "fixed") { 3000 } else { 5000 };

#[inline(never)]
fn big(n: usize) -> u64 {
    let mut numbers = [n as u8; SIZE];
    black_box(&mut numbers);
    numbers[n % SIZE] as u64
}

/// The compiler complains about this one too, but nothing calls it, so it isn't in the program.
#[inline(never)]
pub fn never_called(n: usize) -> u64 {
    let mut numbers = [n as u8; 6000];
    black_box(&mut numbers);
    numbers[n % 6000] as u64
}

/// # Safety
/// Only Solana calls this.
#[no_mangle]
pub unsafe extern "C" fn entrypoint(input: *const u8) -> u64 {
    black_box(big(unsafe { *input } as usize));
    0
}

#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    loop {}
}
