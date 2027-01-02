//! The phone path must give the same work as the AVX path of the official miner on nearly every nonce.
use numen_kernel::host::Scanner;

#[test]
fn agrees_with_x86() {
    let want: Vec<&str> = include_str!("../vectors.txt").lines().collect();
    let mut s = Scanner::new();
    let t = std::time::Instant::now();
    let got: Vec<String> = (0..want.len() as u64)
        .map(|i| s.work(&[7; 32], &[i, 0, 0, 0]).map_or("none".into(), |w| w[..8].iter().map(|b| format!("{b:02x}")).collect()))
        .collect();
    let same = want.iter().zip(&got).filter(|(a, b)| **a == b.as_str()).count();
    println!("{same} of {} the same, {:.0} H/s on one core", want.len(), want.len() as f64 / t.elapsed().as_secs_f64());
    assert!(same * 100 >= want.len() * 95);
}
