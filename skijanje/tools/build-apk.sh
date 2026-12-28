#!/usr/bin/env bash
# Gradi, potpisuje i provjerava APK za Meta Quest.
#   build-apk.sh [--release|--debug]      (zadano: --release)
# Rezultat: skijanje/builds/bijeli-rub-<verzija>.apk (uz --debug: …-debug.apk, koji nije u gitu)
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
root=$(dirname "$here")
vr=$root/vr
SDK=${ANDROID_SDK_ROOT_VR:-/opt/android-sdk}
TEMPLATE=${GODOT_ANDROID_TEMPLATE:-/opt/godot-android-template}
BT=$SDK/build-tools/36.1.0
KEYS=$HOME/.keys
KEYSTORE=$KEYS/bijelirub.keystore
mode=release
case "${1:---release}" in
  --release) ;;
  --debug) mode=debug ;;
  *) echo "Uporaba: $0 [--release|--debug]" >&2; exit 2 ;;
esac

[ -x /opt/sid/usr/bin/godot ] && [ -d "$BT" ] && [ -f "$TEMPLATE/.version" ] || "$here/setup-toolchain.sh"

# Ključ se stvara jednom; naočale odbijaju nadogradnju potpisanu drugim ključem, pa ga treba čuvati.
mkdir -p -m 700 "$KEYS"
if [ ! -f "$KEYSTORE" ]; then
  (umask 077; head -c 24 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' > "$KEYSTORE.pass")
  keytool -genkeypair -keystore "$KEYSTORE" -storetype PKCS12 -alias bijelirub -keyalg RSA -keysize 4096 \
    -validity 10950 -dname "CN=Bijeli rub" -storepass:file "$KEYSTORE.pass"
  chmod 600 "$KEYSTORE"
  echo "Stvoren je novi ključ za potpisivanje: $KEYSTORE"
fi
pass=$(cat "$KEYSTORE.pass")
export GODOT_ANDROID_KEYSTORE_RELEASE_PATH=/root/.keys/bijelirub.keystore GODOT_ANDROID_KEYSTORE_RELEASE_USER=bijelirub GODOT_ANDROID_KEYSTORE_RELEASE_PASSWORD=$pass
export GODOT_ANDROID_KEYSTORE_DEBUG_PATH=$GODOT_ANDROID_KEYSTORE_RELEASE_PATH GODOT_ANDROID_KEYSTORE_DEBUG_USER=bijelirub GODOT_ANDROID_KEYSTORE_DEBUG_PASSWORD=$pass

# Putanje do JDK-a i SDK-a Godot čita samo iz postavki uređivača (vrijede unutar chroota).
settings=/opt/sid/root/.config/godot/editor_settings-$(cut -d. -f1,2 "$TEMPLATE/.version").tres
if ! grep -qs 'android_sdk_path = "/opt/android-sdk"' "$settings"; then
  mkdir -p "$(dirname "$settings")"
  cat > "$settings" <<TRES
[gd_resource type="EditorSettings" format=3]

[resource]
export/android/java_sdk_path = "/usr/lib/jvm/java-21-openjdk-amd64"
export/android/android_sdk_path = "/opt/android-sdk"
export/android/shutdown_adb_on_exit = true
TRES
fi

# Predložak se svaki put slaže iznova, da u APK ne dospiju ostaci prijašnjih izgradnji.
build=$vr/android/build
rm -rf "$vr/android/build"
mkdir -p "$build"
cp -a "$TEMPLATE/." "$build/"
echo "$(cat "$TEMPLATE/.version").stable" > "$vr/android/.build_version"
touch "$build/.gdignore"
cp "$here/android/gradlew" "$build/gradlew"
cp "$here/android/AndroidManifest.xml" "$build/src/main/AndroidManifest.xml"
# Godot pri izvozu briše src/main/assets, zato slika za učitavanje stoji u izvoru vrste „standard“.
mkdir -p "$build/src/standard/assets"
cp "$here/android/vr_splash.png" "$build/src/standard/assets/"
# Previše usporednih preuzimanja posrednik odbija s 429, zato su radnici ograničeni, a pokušaji se ponavljaju.
cat >> "$build/gradle.properties" <<'PROPS'

org.gradle.daemon.idletimeout=60000
org.gradle.workers.max=2
systemProp.org.gradle.internal.repository.max.tentatives=8
systemProp.org.gradle.internal.repository.initial.backoff=1500
PROPS

version=$(sed -n 's/^version\/name="\(.*\)"/\1/p' "$vr/export_presets.cfg")
out=$(mktemp -d /tmp/bijeli-rub-apk.XXXX)
trap 'rm -rf "$out"' EXIT
log=$out/export.log

# Podatke planine igra čita iz vr/podaci; vr_podaci.py sam poziva i vr_teksture.py kad postoji.
python3 "$here/vr_podaci.py" >"$log" 2>&1 || { cat "$log" >&2; echo "Priprema podataka nije uspjela." >&2; exit 1; }
"$here/godot.sh" --path "$vr" --import >>"$log" 2>&1 || { cat "$log" >&2; exit 1; }
# Izvoz ide kroz xvfb jer --headless nema grafički uređaj, a bez njega „shader baker“ ne radi.
"$here/godot.sh" --xvfb --rendering-method mobile --path "$vr" "--export-$mode" Quest "$out/app.apk" >>"$log" 2>&1 || true
[ -s "$out/app.apk" ] || { cat "$log" >&2; echo "Izvoz nije uspio." >&2; exit 1; }
grep -E '^(ERROR|SCRIPT ERROR|WARNING)' "$log" | sort | uniq -c >&2 || true

if ! "$here/check-apk.sh" "$out/app.apk"; then
  mv "$out/app.apk" /tmp/bijeli-rub-neispravan.apk
  echo "Neispravan APK ostavljen je u /tmp/bijeli-rub-neispravan.apk" >&2; exit 1
fi

name=bijeli-rub-$version.apk
[ $mode = debug ] && name=bijeli-rub-$version-debug.apk
mkdir -p "$root/builds"
mv "$out/app.apk" "$root/builds/$name"
echo "Gotovo: $root/builds/$name ($(du -m "$root/builds/$name" | cut -f1) MB)"
