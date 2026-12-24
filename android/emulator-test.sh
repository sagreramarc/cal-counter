#!/bin/bash
# Prueba en el emulador: tests de los widgets, arranque de la app y capturas.
set -ex
OUT="$1"
APK=android/app/build/outputs/apk
PKG=com.sagreramarc.calcounter
adb install -r $APK/debug/app-debug.apk
adb install -r $APK/androidTest/debug/app-debug-androidTest.apk
adb shell am instrument -w $PKG.test/androidx.test.runner.AndroidJUnitRunner | tee "$OUT/tests.txt"
adb pull /sdcard/Android/data/$PKG/files/. "$OUT/" || true
grep -q "^OK" "$OUT/tests.txt"
adb shell pm clear $PKG
adb logcat -c
adb shell am start -W -n $PKG/.MainActivity
sleep 25; adb exec-out screencap -p > "$OUT/app-diario.png"
adb shell am start -n $PKG/.MainActivity --es tab cardio
sleep 5; adb exec-out screencap -p > "$OUT/app-cardio.png"
adb shell input keyevent 4; sleep 2; adb exec-out screencap -p > "$OUT/app-atras.png"
adb logcat -d | grep -E "CalCounter|chromium|AndroidRuntime|$PKG" | tail -150 > "$OUT/logcat.txt" || true
adb shell pidof $PKG
