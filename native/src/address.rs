use blake2::{Blake2b512, Digest};

const B58: &[u8] = b"123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

/// Whether `s` is a Numen address with a right checksum.
pub fn valid(s: &str) -> bool {
    if !s.starts_with("nu") || !(48..=50).contains(&s.len()) {
        return false;
    }
    let mut n = [0u8; 36];
    for c in s.bytes() {
        let Some(mut carry) = B58.iter().position(|&b| b == c) else { return false };
        for b in n.iter_mut().rev() {
            carry += *b as usize * 58;
            *b = carry as u8;
            carry >>= 8;
        }
        if carry != 0 {
            return false;
        }
    }
    let sum = Blake2b512::new().chain_update(b"SS58PRE").chain_update(&n[..34]).finalize();
    sum[..2] == n[34..]
}

#[test]
fn checks() {
    assert!(valid("nu4jZCRDWQBwdWijzBMS6atiJQr3aJUgf2AotxAUnx1XbHNNV"));
    assert!(valid("nu54rzgTEo2FgoLryfH6VDKozruU61Bs8WSUTM4eUXdrqhrhL"));
    for bad in ["", "nu", "nu4jZCRDWQBwdWijzBMS6atiJQr3aJUgf2AotxAUnx1XbHNNW", "0xfc8094c14ce09fd492faf5c1bafb2b81aa109c58", "nu4jZCRDWQBwdWijzBMS6atiJQr3aJUgf2AotxAUnx1XbHNN0"] {
        assert!(!valid(bad), "{bad}");
    }
}
