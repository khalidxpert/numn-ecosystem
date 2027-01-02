//! `run host:port ADDRESS.worker threads seconds`, for trying the miner against a local pool.
fn main() {
    let a: Vec<String> = std::env::args().collect();
    let m = numnminer::miner::Miner::start(a[1].clone(), a[2].clone(), a[3].parse().unwrap());
    for _ in 0..a[4].parse::<u32>().unwrap() / 5 {
        std::thread::sleep(std::time::Duration::from_secs(5));
        println!("{}", m.stats());
    }
    let t = std::time::Instant::now();
    drop(m);
    println!("stopped in {:?}", t.elapsed());
}
