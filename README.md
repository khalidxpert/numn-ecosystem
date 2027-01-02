# NUMN Miner for Android

Mines NUMN on the phone's processor to your own address, in the [Digital Bloom pool](https://numnpool.digitalbloomco.us/dashboard/) (fee 0.75%).

- It mines only after you press Start, on the charger and, if you leave that switch on, on battery. A notification with a Stop button stays visible.
- It pauses at 40 °C battery temperature and goes on at 37 °C. It pauses at 15% battery and goes on at 20%.
- It knows your public address and nothing else. It never asks for recovery words or keys.
- It talks to `numnpool.digitalbloomco.us` (pool) and `numn.digitalbloomco.us` (invites and the leaderboard).

`kernel` is the mining kernel of [numen-miner](https://github.com/numen-network/numen-miner) 1.0.0 (MIT, see `LICENSE-numen-miner`) with our added path for 64-bit ARM, `kernel/src/cpu/neon.rs`. `native` is the pool connection, `app` the screens.

GitHub Actions tests the code, opens the screens on an emulator without mining, and builds the APK.

Independent community project by Digital Bloomco LLC, not run by the Numen team.
