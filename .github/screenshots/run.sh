#!/bin/bash
# Runs inside the emulator step: the test prints "SHOT:name" when a screen is ready, and the screen is captured here.
set -eo pipefail
demo() { adb shell am broadcast -a com.android.systemui.demo -e command "$@" > /dev/null; }
adb shell settings put global sysui_demo_allowed 1
demo enter; demo clock -e hhmm 0900; demo battery -e level 100 -e plugged false
demo network -e wifi show -e level 4; demo notifications -e visible false
out=play-store-assets/screenshots; rm -rf "$out"; mkdir -p "$out"
cd app
flutter test integration_test/screenshots_test.dart -d emulator-5554 --dart-define=API_BASE_URL=http://10.0.2.2:8080 2>&1 | while IFS= read -r line; do
  echo "$line"
  case "$line" in *SHOT:*) name=${line##*SHOT:}; sleep 1; adb exec-out screencap -p > "../$out/${name//[^a-z0-9-]/}.png" ;; esac
done
cd ..; ls -l "$out"; [ "$(ls "$out" | wc -l)" -ge 7 ]
