#!/bin/bash
# Builds numn-speed-test.apk. Needs the Android SDK, the NDK, Java and Rust, all present on GitHub's ubuntu-latest.
set -euo pipefail
cd "$(dirname "$0")"
BT=$(ls -d "$ANDROID_HOME"/build-tools/*/ | grep -v rc | sort -V | tail -1); PLATFORM=$ANDROID_HOME/platforms/android-35/android.jar
[ -f "$PLATFORM" ] || PLATFORM=$(ls "$ANDROID_HOME"/platforms/android-[0-9]*/android.jar | sort -V | tail -1)
NDK=${ANDROID_NDK_LATEST_HOME:-$ANDROID_NDK_HOME}; export CARGO_TARGET_AARCH64_LINUX_ANDROID_LINKER=$NDK/toolchains/llvm/prebuilt/linux-x86_64/bin/aarch64-linux-android24-clang
export CARGO_TARGET_AARCH64_LINUX_ANDROID_RUSTFLAGS="-C link-arg=-Wl,-z,max-page-size=16384"
rm -rf out; mkdir -p out/classes out/apk/lib/arm64-v8a
cargo build --release --target aarch64-linux-android --manifest-path native/Cargo.toml --target-dir out/rust
cp out/rust/aarch64-linux-android/release/libnumnspeed.so out/apk/lib/arm64-v8a/
javac -Xlint:-options -source 8 -target 8 -classpath "$PLATFORM" -d out/classes $(find app/src -name '*.java')
"$BT/d8" --release --min-api 24 --lib "$PLATFORM" --output out/apk $(find out/classes -name '*.class')
"$BT/aapt2" compile --dir app/res -o out/res.zip
"$BT/aapt2" link -I "$PLATFORM" --manifest app/AndroidManifest.xml -o out/base.apk out/res.zip
(cd out/apk && zip -q -r ../base.apk classes.dex lib)
"$BT/zipalign" -f -P 16 4 out/base.apk out/aligned.apk 2>/dev/null || "$BT/zipalign" -f 4 out/base.apk out/aligned.apk
# A throwaway key: this is only a test app. A new build needs the old one removed first.
keytool -genkeypair -keystore out/test.jks -storepass testtest -keypass testtest -alias t -keyalg RSA -keysize 2048 -validity 3650 -dname "CN=NUMN speed test" >/dev/null 2>&1
"$BT/apksigner" sign --ks out/test.jks --ks-pass pass:testtest --out numn-speed-test.apk out/aligned.apk
"$BT/apksigner" verify --min-sdk-version 24 numn-speed-test.apk; "$BT/aapt2" dump badging numn-speed-test.apk | grep -E "^package|native-code|uses-permission" ; ls -l numn-speed-test.apk
