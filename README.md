# NUMN phone speed test

A small Android app that measures how fast a phone computes Numen's PoScan work. It mines nothing, asks for no address and has no internet permission.

`kernel` is the mining kernel of [numen-miner](https://github.com/numen-network/numen-miner) 1.0.0 (MIT, see `LICENSE-numen-miner`). We added `kernel/src/cpu/neon.rs`, a path for 64-bit ARM processors. The test in `kernel/tests` checks that it agrees with the original x86 path.

GitHub Actions builds the APK and puts it on the releases page.

Independent community project by Digital Bloom, not run by the Numen team.
