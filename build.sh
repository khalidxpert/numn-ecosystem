#!/bin/bash
# Builds numn-miner.apk with the Android SDK, the NDK, Java and Rust, all present on GitHub's ubuntu-latest.
#   ABIS="arm64-v8a x86_64" adds the emulator's processor. Released builds are arm64-v8a only.
#   KEYSTORE_B64 and KEYSTORE_PASS sign with our own key. Without them it is a throwaway test key.
set -euo pipefail
cd "$(dirname "$0")"
BT=$(ls -d "$ANDROID_HOME"/build-tools/*/ | grep -v rc | sort -V | tail -1); PLATFORM=$ANDROID_HOME/platforms/android-35/android.jar
[ -f "$PLATFORM" ] || { echo "Android 35 platform missing"; exit 1; }
CC=${ANDROID_NDK_LATEST_HOME:-$ANDROID_NDK_HOME}/toolchains/llvm/prebuilt/linux-x86_64/bin
rm -rf out; mkdir -p out/classes out/gen out/apk
for abi in ${ABIS:-arm64-v8a}; do
  case $abi in arm64-v8a) t=aarch64-linux-android;; x86_64) t=x86_64-linux-android;; esac
  v=$(echo $t | tr a-z- A-Z_); export CARGO_TARGET_${v}_LINKER=$CC/${t}24-clang CARGO_TARGET_${v}_RUSTFLAGS="-C link-arg=-Wl,-z,max-page-size=16384"
  cargo build --release --lib --target $t --manifest-path native/Cargo.toml --target-dir out/rust
  mkdir -p out/apk/lib/$abi; cp out/rust/$t/release/libnumnminer.so out/apk/lib/$abi/
done
"$BT/aapt2" compile --dir app/res -o out/res.zip
"$BT/aapt2" link -I "$PLATFORM" --manifest app/AndroidManifest.xml --java out/gen -o out/base.apk out/res.zip
javac -Xlint:-options -source 8 -target 8 -classpath "$PLATFORM" -d out/classes $(find app/src out/gen -name '*.java')
"$BT/d8" --release --min-api 24 --lib "$PLATFORM" --output out/apk $(find out/classes -name '*.class')
(cd out/apk && zip -q -r ../base.apk classes.dex lib)
"$BT/zipalign" -f -P 16 4 out/base.apk out/aligned.apk
if [ -n "${KEYSTORE_B64:-}" ]; then echo "$KEYSTORE_B64" | base64 -d > out/key.jks; export KP=$KEYSTORE_PASS; echo "signed with our own key"
else export KP=testtest; keytool -genkeypair -keystore out/key.jks -storepass $KP -keypass $KP -alias t -keyalg RSA -keysize 2048 -validity 3650 -dname "CN=NUMN Miner test" >/dev/null 2>&1; echo "signed with a throwaway test key"; fi
"$BT/apksigner" sign --ks out/key.jks --ks-pass env:KP --out numn-miner.apk out/aligned.apk; rm -f out/key.jks
"$BT/apksigner" verify --min-sdk-version 24 numn-miner.apk; "$BT/aapt2" dump badging numn-miner.apk | grep -E "^package|native-code|uses-permission"; ls -l numn-miner.apk
