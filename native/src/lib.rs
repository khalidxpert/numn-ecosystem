//! Mines Numen work for a pool over plain Stratum. It knows a public address only, never a key.
pub mod address;
pub mod miner;

use std::sync::Mutex;

use jni::JNIEnv;
use jni::objects::{JClass, JString};
use jni::sys::{jboolean, jint, jstring};
use miner::Miner;

static MINER: Mutex<Option<Miner>> = Mutex::new(None);

fn text(env: &mut JNIEnv, s: &JString) -> String {
    env.get_string(s).map(Into::into).unwrap_or_default()
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_us_digitalbloomco_miner_Native_valid(mut env: JNIEnv, _: JClass, address: JString) -> jboolean {
    address::valid(&text(&mut env, &address)) as jboolean
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_us_digitalbloomco_miner_Native_start(mut env: JNIEnv, _: JClass, pool: JString, user: JString, threads: jint) {
    let (pool, user) = (text(&mut env, &pool), text(&mut env, &user));
    let mut slot = MINER.lock().unwrap_or_else(|e| e.into_inner());
    drop(slot.take());
    *slot = Some(Miner::start(pool, user, threads.clamp(1, 32) as usize));
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_us_digitalbloomco_miner_Native_stop(_: JNIEnv, _: JClass) {
    drop(MINER.lock().unwrap_or_else(|e| e.into_inner()).take());
}

/// `connected|work values computed|accepted|refused|last problem`, or nothing when stopped.
#[unsafe(no_mangle)]
pub extern "system" fn Java_us_digitalbloomco_miner_Native_stats(env: JNIEnv, _: JClass) -> jstring {
    let s = MINER.lock().unwrap_or_else(|e| e.into_inner()).as_ref().map(Miner::stats).unwrap_or_default();
    env.new_string(s).map(|s| s.into_raw()).unwrap_or(std::ptr::null_mut())
}
