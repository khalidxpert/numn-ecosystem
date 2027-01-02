#!/bin/bash
# Opens every screen on the emulator and takes pictures. Its battery is set to 5%, and the app never mines below 15%, so nothing is mined here.
set -x; mkdir -p shots; P=us.digitalbloomco.miner; A=nu54rzgTEo2FgoLryfH6VDKozruU61Bs8WSUTM4eUXdrqhrhL
shot() { sleep 2; adb exec-out screencap -p > shots/$1.png; }
find_tap() { adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1; adb shell cat /sdcard/u.xml | python3 -c "
import re,sys
for n in re.findall(r'<node[^>]*>',sys.stdin.read()):
    if 'text=\"$1' in n:
        x=list(map(int,re.findall(r'\d+',re.search(r'bounds=\"([^\"]*)',n).group(1)))); print((x[0]+x[2])//2,(x[1]+x[3])//2); break" > /tmp/xy; read -r x y < /tmp/xy && adb shell input tap $x $y; }
adb shell dumpsys battery unplug; adb shell dumpsys battery set level 5; adb install -r numn-miner.apk; adb logcat -c
adb shell am start -W -n $P/.Main; shot 1-setup
find_tap nu; sleep 1; adb shell input text nu54wrong; adb shell input keyevent 111; find_tap Continue; shot 2-wrong-address
find_tap nu54wrong; sleep 1; for i in $(seq 12); do adb shell input keyevent 67; done; adb shell input text $A; adb shell input keyevent 111; sleep 1; find_tap Continue; sleep 6; shot 3-home
find_tap "Start mining"; sleep 3; shot 4-permission; find_tap Allow; sleep 2; shot 5-background; find_tap "Not now"; sleep 1; find_tap "NOT NOW"; sleep 2; shot 5-waiting
adb shell dumpsys activity services $P | grep -E "isForeground|types=" | head; adb shell dumpsys notification --noredact | grep -E "android.title=|android.text=" | grep -iE "battery|mining" | head -3
adb shell input keyevent 3; sleep 3; adb shell pidof $P; adb shell am start -n $P/.Main
for i in 1 2 3; do adb shell input swipe 300 1100 300 300 400; shot 6-scroll-$i; done
adb shell input swipe 300 300 300 2000 200; adb shell input swipe 300 300 300 2000 200; sleep 1; find_tap Stop; sleep 2; shot 7-stopped
adb shell dumpsys activity services $P | grep -c ServiceRecord
adb logcat -d | grep -E "FATAL|AndroidRuntime|numnminer" | head -40 | tee shots/crash.txt; if adb shell dumpsys notification --noredact | grep -qE "android.title=.*(Connecting|\(Mining\))"; then echo "must not mine here"; exit 1; fi; ! grep -q "FATAL" shots/crash.txt
