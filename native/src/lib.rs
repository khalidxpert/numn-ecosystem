//! Counts how many work values the phone computes. It has no network code and holds no address.
use std::ffi::c_void;
use std::sync::atomic::{AtomicI32, AtomicI64, Ordering::Relaxed};

use numen_kernel::host::Scanner;

/// A run goes on while its number is the current one, so an old thread can never join a new run.
static RUN: AtomicI32 = AtomicI32::new(0);
static COUNT: AtomicI64 = AtomicI64::new(0);

fn start(threads: i32) {
    let run = RUN.fetch_add(1, Relaxed) + 1;
    COUNT.store(0, Relaxed);
    for t in 0..threads.clamp(1, 32) as u64 {
        std::thread::spawn(move || {
            let mut scanner = Scanner::new();
            let mut nonce = [0u64, t, 0, 0];
            while RUN.load(Relaxed) == run {
                std::hint::black_box(scanner.work(&[7; 32], &nonce));
                nonce[0] += 1;
                if RUN.load(Relaxed) == run {
                    COUNT.fetch_add(1, Relaxed);
                }
            }
        });
    }
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_us_digitalbloomco_numnspeed_Main_start(_: *mut c_void, _: *mut c_void, threads: i32) {
    start(threads);
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_us_digitalbloomco_numnspeed_Main_stop(_: *mut c_void, _: *mut c_void) {
    RUN.fetch_add(1, Relaxed);
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_us_digitalbloomco_numnspeed_Main_count(_: *mut c_void, _: *mut c_void) -> i64 {
    COUNT.load(Relaxed)
}

#[test]
fn counts_then_stops() {
    start(2);
    std::thread::sleep(std::time::Duration::from_millis(1500));
    RUN.fetch_add(1, Relaxed);
    std::thread::sleep(std::time::Duration::from_millis(300));
    let n = COUNT.load(Relaxed);
    assert!(n > 0);
    std::thread::sleep(std::time::Duration::from_millis(300));
    assert_eq!(n, COUNT.load(Relaxed));
}
