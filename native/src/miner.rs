use std::collections::HashSet;
use std::io::{ErrorKind, Read, Write};
use std::net::{TcpStream, ToSocketAddrs};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering::Relaxed};
use std::sync::mpsc::{Receiver, Sender, channel};
use std::sync::{Arc, Mutex, MutexGuard};
use std::thread::JoinHandle;
use std::time::{Duration, Instant};

use numen_kernel::host::Scanner;
use numen_kernel::meets;
use serde_json::{Value, json};

/// Silence after which a connection counts as dead. Jobs come every few seconds.
const QUIET: Duration = Duration::from_secs(120);

#[derive(Clone)]
struct Job {
    /// The connection it came over. Its extranonce is worth nothing on another.
    link: u64,
    id: String,
    pre_hash: [u8; 32],
    threshold: [u8; 32],
    extranonce: u64,
}

struct Share {
    link: u64,
    job: String,
    nonce: [u64; 4],
    work: [u8; 32],
}

#[derive(Default)]
struct Shared {
    stop: AtomicBool,
    connected: AtomicBool,
    /// Moves on with every new job, and when there is none.
    turn: AtomicU64,
    job: Mutex<Option<Arc<Job>>>,
    done: AtomicU64,
    accepted: AtomicU64,
    refused: AtomicU64,
    problem: Mutex<String>,
}

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

impl Shared {
    fn set(&self, job: Option<Job>) {
        *lock(&self.job) = job.map(Arc::new);
        self.turn.fetch_add(1, Relaxed);
    }

    fn stopped(&self) -> bool {
        self.stop.load(Relaxed)
    }
}

pub struct Miner {
    shared: Arc<Shared>,
    workers: Vec<JoinHandle<()>>,
}

impl Miner {
    /// `pool` is host:port and `user` is ADDRESS.worker.
    pub fn start(pool: String, user: String, threads: usize) -> Miner {
        let shared = Arc::new(Shared::default());
        let (out, found) = channel();
        let workers = (0..threads as u64)
            .map(|t| {
                let (shared, out) = (shared.clone(), out.clone());
                std::thread::spawn(move || work(&shared, t, &out))
            })
            .collect();
        let net = shared.clone();
        // Not joined on stop: a name lookup may hang longer than anyone wants to wait.
        std::thread::spawn(move || link(&net, &pool, &user, &found));
        Miner { shared, workers }
    }

    pub fn stats(&self) -> String {
        let s = &self.shared;
        let problem = lock(&s.problem).replace(['|', '\n'], " ");
        format!("{}|{}|{}|{}|{problem}", s.connected.load(Relaxed) as u8, s.done.load(Relaxed), s.accepted.load(Relaxed), s.refused.load(Relaxed))
    }
}

impl Drop for Miner {
    fn drop(&mut self) {
        self.shared.stop.store(true, Relaxed);
        for w in self.workers.drain(..) {
            let _ = w.join();
        }
    }
}

fn work(shared: &Shared, thread: u64, out: &Sender<Share>) {
    let mut scanner = Scanner::new();
    // A random middle keeps two runs on one job from repeating each other.
    let mut seed = [0u8; 8];
    let _ = getrandom::fill(&mut seed);
    let run = u64::from_le_bytes(seed);
    let mut counter = 0u64;
    let mut turn = u64::MAX;
    let mut job: Option<Arc<Job>> = None;
    while !shared.stopped() {
        let now = shared.turn.load(Relaxed);
        if now != turn {
            turn = now;
            job = lock(&shared.job).clone();
        }
        let Some(j) = &job else {
            std::thread::sleep(Duration::from_millis(100));
            continue;
        };
        let nonce = [counter, thread, run, j.extranonce];
        counter += 1;
        let result = scanner.work(&j.pre_hash, &nonce);
        shared.done.fetch_add(1, Relaxed);
        if let Some(work) = result
            && meets(&work, &j.threshold)
        {
            let _ = out.send(Share { link: j.link, job: j.id.clone(), nonce, work });
        }
    }
}

/// The largest work value a share of `difficulty` may have, (2^256 - 1) / difficulty.
fn threshold(difficulty: u64) -> [u8; 32] {
    let d = difficulty.max(1) as u128;
    let mut out = [0u8; 32];
    let mut rest = 0u128;
    for limb in out.chunks_mut(8) {
        let n = rest << 64 | u64::MAX as u128;
        limb.copy_from_slice(&((n / d) as u64).to_be_bytes());
        rest = n % d;
    }
    out
}

fn unhex<const N: usize>(s: &str) -> Option<[u8; N]> {
    let s = s.strip_prefix("0x").unwrap_or(s);
    if s.len() != 2 * N || !s.is_ascii() {
        return None;
    }
    let mut out = [0; N];
    for (i, b) in out.iter_mut().enumerate() {
        *b = u8::from_str_radix(&s[2 * i..2 * i + 2], 16).ok()?;
    }
    Some(out)
}

fn hex(b: &[u8]) -> String {
    b.iter().map(|b| format!("{b:02x}")).collect()
}

fn link(shared: &Shared, pool: &str, user: &str, found: &Receiver<Share>) {
    let (mut number, mut wait) = (0, 3);
    while !shared.stopped() {
        number += 1;
        let began = Instant::now();
        let end = session(shared, pool, user, found, number);
        shared.connected.store(false, Relaxed);
        shared.set(None);
        if let Err(e) = end {
            *lock(&shared.problem) = e;
        }
        wait = if began.elapsed() > QUIET { 3 } else { (wait * 2).min(60) };
        for _ in 0..wait * 10 {
            if shared.stopped() {
                return;
            }
            std::thread::sleep(Duration::from_millis(100));
        }
    }
}

fn session(shared: &Shared, pool: &str, user: &str, found: &Receiver<Share>, number: u64) -> Result<(), String> {
    let err = |e: std::io::Error| e.to_string();
    let addresses: Vec<_> = pool.to_socket_addrs().map_err(err)?.collect();
    let mut stream = Err("no address".to_string());
    for a in addresses {
        stream = TcpStream::connect_timeout(&a, Duration::from_secs(10)).map_err(err);
        if stream.is_ok() {
            break;
        }
    }
    let mut stream = stream?;
    stream.set_nodelay(true).map_err(err)?;
    stream.set_write_timeout(Some(Duration::from_secs(10))).map_err(err)?;
    // Short, since the same thread also sends what the workers find.
    stream.set_read_timeout(Some(Duration::from_millis(150))).map_err(err)?;
    let send = |stream: &mut TcpStream, id: u64, method: &str, params: Value| {
        stream.write_all(format!("{}\n", json!({"id": id, "method": method, "params": params})).as_bytes()).map_err(err)
    };
    send(&mut stream, 0, "mining.subscribe", json!(["digitalbloom-android/1.0"]))?;

    let (mut extranonce, mut difficulty, mut logged_in) = (None, 1u64, false);
    let mut next_id = 2u64;
    let mut waiting = HashSet::new();
    let mut open: Vec<String> = Vec::new();
    let mut queued: Option<Job> = None;
    let mut buf: Vec<u8> = Vec::new();
    let mut heard = Instant::now();
    let mut chunk = [0u8; 4096];
    loop {
        if shared.stopped() {
            return Ok(());
        }
        while let Ok(s) = found.try_recv() {
            // A share of an earlier connection or a closed job would only count as refused.
            if s.link != number || !open.contains(&s.job) {
                continue;
            }
            let [a, b, c, d] = s.nonce;
            send(&mut stream, next_id, "mining.submit", json!([user, s.job, format!("{d:016x}{c:016x}{b:016x}{a:016x}"), hex(&s.work)]))?;
            waiting.insert(next_id);
            next_id += 1;
        }
        match stream.read(&mut chunk) {
            Ok(0) => return Err("the pool closed the connection".into()),
            Ok(n) => {
                heard = Instant::now();
                buf.extend_from_slice(&chunk[..n]);
                if buf.len() > 1 << 20 {
                    return Err("the pool sent too much".into());
                }
            }
            Err(e) if matches!(e.kind(), ErrorKind::WouldBlock | ErrorKind::TimedOut | ErrorKind::Interrupted) => {
                if heard.elapsed() > if logged_in { QUIET } else { Duration::from_secs(20) } {
                    return Err("the pool went quiet".into());
                }
                continue;
            }
            Err(e) => return Err(e.to_string()),
        }
        while let Some(end) = buf.iter().position(|&b| b == b'\n') {
            let line: Vec<u8> = buf.drain(..=end).collect();
            let m: Value = serde_json::from_slice(&line).map_err(|_| "the pool sent something unreadable")?;
            let id = m["id"].as_u64();
            match m["method"].as_str() {
                Some("mining.set_difficulty") => difficulty = m["params"][0].as_u64().ok_or("bad difficulty")?,
                Some("mining.notify") => {
                    let p = &m["params"];
                    let job = Job {
                        link: number,
                        id: p[0].as_str().ok_or("bad job")?.to_string(),
                        pre_hash: p[1].as_str().and_then(unhex).ok_or("bad job")?,
                        threshold: threshold(difficulty),
                        extranonce: extranonce.ok_or("job before subscribe")?,
                    };
                    if p[2] == true {
                        open.clear();
                    }
                    open.push(job.id.clone());
                    if open.len() > 8 {
                        open.remove(0);
                    }
                    if logged_in { shared.set(Some(job)) } else { queued = Some(job) }
                }
                Some(_) => {}
                None if id == Some(0) => {
                    extranonce = Some(u64::from_be_bytes(m["result"][1].as_str().and_then(unhex).ok_or("the pool refused the connection")?));
                    send(&mut stream, 1, "mining.authorize", json!([user, "x"]))?;
                }
                None if id == Some(1) => {
                    if m["result"] != true {
                        return Err(format!("the pool refused this address: {}", reason(&m)));
                    }
                    logged_in = true;
                    shared.connected.store(true, Relaxed);
                    lock(&shared.problem).clear();
                    if let Some(job) = queued.take() {
                        shared.set(Some(job));
                    }
                }
                None => {
                    if id.is_some_and(|id| waiting.remove(&id)) {
                        if m["result"] == true && m["error"].is_null() {
                            shared.accepted.fetch_add(1, Relaxed);
                        } else {
                            shared.refused.fetch_add(1, Relaxed);
                        }
                    }
                }
            }
        }
    }
}

fn reason(m: &Value) -> String {
    let e = &m["error"];
    e[1].as_str().or(e["message"].as_str()).unwrap_or("no reason given").chars().take(100).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn thresholds() {
        assert_eq!(threshold(1), [0xff; 32]);
        assert_eq!(hex(&threshold(4096)), format!("000f{}", "f".repeat(60)));
        assert_eq!(hex(&threshold(3)), "5".repeat(64));
        assert_eq!(hex(&threshold(10)), format!("{}", "19".to_string() + &"9".repeat(62)));
    }
}
