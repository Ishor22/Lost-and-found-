#!/bin/bash
# Runs inside the emulator step: the test prints "SHOT:name" when a screen is ready, and the screen is captured here.
set -eo pipefail
demo() { adb shell am broadcast -a com.android.systemui.demo -e command "$@" > /dev/null; }
adb shell settings put global sysui_demo_allowed 1
demo enter; demo clock -e hhmm 0900; demo battery -e level 100 -e plugged false
demo network -e wifi show -e level 4 -e fully true; demo network -e mobile hide; demo notifications -e visible false
out=play-store-assets/screenshots; rm -rf "$out"; mkdir -p "$out"
adb logcat -c
# The device log is live; the output of "flutter test" only arrives when the test is over.
adb logcat -v raw -s flutter:I | while IFS= read -r line; do
  case "$line" in SHOT:*) name=${line#SHOT:}; sleep 1; adb exec-out screencap -p > "$out/${name//[^a-z0-9-]/}.png"; echo "captured $name" ;; esac
done &
watcher=$!
(cd app && flutter test integration_test/screenshots_test.dart -d emulator-5554 --dart-define=API_BASE_URL=http://10.0.2.2:8080)
sleep 2; kill $watcher 2>/dev/null || true
ls -l "$out"
# Eight different pictures, or something went wrong.
[ "$(md5sum "$out"/*.png | cut -d' ' -f1 | sort -u | wc -l)" -eq 8 ]
