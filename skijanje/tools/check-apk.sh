#!/usr/bin/env bash
# Provjerava potpis, poravnanje, manifest i nativne knjižnice APK-a. Prekida se na prvoj pogrešci.
set -euo pipefail
apk=${1:?Uporaba: check-apk.sh <datoteka.apk>}
BT=${ANDROID_SDK_ROOT_VR:-/opt/android-sdk}/build-tools/36.1.0
unset JAVA_TOOL_OPTIONS _JAVA_OPTIONS
fail() { echo "NEUSPJEH: $*" >&2; exit 1; }
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT

"$BT/apksigner" verify --verbose --min-sdk-version 32 "$apk" > "$tmp/sig" 2>&1 || { cat "$tmp/sig" >&2; fail potpis; }
grep -E 'Verified using v[23] ' "$tmp/sig"
grep -q 'v2 scheme.*true\|v3 scheme.*true' "$tmp/sig" || fail "nema potpisa v2/v3"
"$BT/zipalign" -c -P 16 4 "$apk" || fail zipalign

"$BT/aapt2" dump badging "$apk" > "$tmp/badging"
"$BT/aapt2" dump xmltree --file AndroidManifest.xml "$apk" > "$tmp/manifest"
grep -E "^(package|minSdk|targetSdk|sdkVersion|native-code|application:|application-debuggable|uses-permission)" "$tmp/badging"
for s in "package: name='hr.bijelirub.vr'" "native-code: 'arm64-v8a'" "application-label:'Bijeli rub'"; do
  grep -qF "$s" "$tmp/badging" || fail "badging: $s"
done
for s in com.oculus.intent.category.VR org.khronos.openxr.intent.category.IMMERSIVE_HMD com.oculus.supportedDevices 'quest2|questpro|quest3|quest3s' android.hardware.vr.headtracking com.oculus.ossplash; do
  grep -qF "$s" "$tmp/manifest" || fail "manifest: $s"
done
grep -A3 'android.hardware.vr.headtracking' "$tmp/manifest" | grep -q 'required.*=true' || fail "headtracking nije obavezan"
grep -E 'resizeableActivity|screenOrientation' "$tmp/manifest" | sort -u
if grep -E 'permission.(INTERNET|RECORD_AUDIO|CAMERA|.*STORAGE)|HAND_TRACKING' "$tmp/manifest"; then fail "nepotrebna dozvola"; fi

unzip -Z1 "$apk" > "$tmp/list"
for f in lib/arm64-v8a/libgodot_android.so lib/arm64-v8a/libopenxr_loader.so lib/arm64-v8a/libc++_shared.so assets/project.binary assets/vr_splash.png assets/podaci/visine.bin assets/podaci/planina.json classes.dex; do
  grep -qxF "$f" "$tmp/list" || fail "nedostaje $f"
done
if grep -E '^assets/(tests/|.*pricuva)' "$tmp/list"; then fail "u APK su dospjeli testovi ili pričuvni zvukovi"; fi
if grep '^lib/' "$tmp/list" | grep -v '^lib/arm64-v8a/'; then fail "višak arhitektura"; fi

# Sve što knjižnice traže mora biti u APK-u ili među javnim knjižnicama Androida.
public=" libc.so libm.so libdl.so liblog.so libandroid.so libEGL.so libGLESv1_CM.so libGLESv2.so libGLESv3.so libOpenSLES.so libaaudio.so libz.so libvulkan.so libjnigraphics.so libmediandk.so libcamera2ndk.so libnativewindow.so "
unzip -qo "$apk" 'lib/*' -d "$tmp/x"
for so in "$tmp"/x/lib/arm64-v8a/*.so; do
  readelf -h "$so" 2>/dev/null | grep -q AArch64 || fail "$(basename "$so") nije AArch64"
  for need in $(readelf -d "$so" | sed -n 's/.*(NEEDED).*\[\(.*\)\]/\1/p'); do
    [ -f "$tmp/x/lib/arm64-v8a/$need" ] || [[ $public == *" $need "* ]] || fail "$(basename "$so") traži $need"
  done
  align=$(readelf -lW "$so" | awk '$1=="LOAD"{print $NF}' | sort -u | tr '\n' ' ')
  echo "$(basename "$so"): $(du -k "$so" | cut -f1) kB, poravnanje segmenata $align"
done
echo "APK je ispravan ($(wc -l < "$tmp/list") datoteka)."
