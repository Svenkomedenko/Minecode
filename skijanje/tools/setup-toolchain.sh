#!/usr/bin/env bash
# Priprema alat za izgradnju VR inačice: Debian sid chroot (Godot, Monado, Mesa) i Android SDK.
# Sve ide u /opt, izvan repozitorija. Skripta se smije pokretati više puta.
set -euo pipefail

SID=${SID_ROOT:-/opt/sid}
SDK=${ANDROID_SDK_ROOT_VR:-/opt/android-sdk}
DL=${VR_DOWNLOADS:-/opt/dl}
MIRROR=https://deb.debian.org/debian
CA=${VR_CA_BUNDLE:-/etc/ssl/certs/ca-certificates.crt}
PACKAGES=godot,monado-service,monado-cli,libopenxr1-monado,libopenxr-loader1,openxr-layer-corevalidation,libopenxr-utils,mesa-vulkan-drivers,libgl1-mesa-dri,libegl-mesa0,libglx-mesa0,vulkan-tools,xvfb,xauth,x11-utils,xdotool,ca-certificates,fonts-dejavu-core,libfontconfig1,python3,libasound2t64,libpulse0,procps

[ "$(id -u)" = 0 ] || { echo "Potrebne su ovlasti roota." >&2; exit 1; }
mkdir -p "$DL"

if [ ! -x "$SID/usr/bin/godot" ]; then
  command -v mmdebstrap >/dev/null || { apt-get update; apt-get install -y mmdebstrap debian-archive-keyring; }
  # Ubuntuov keyring ne mora imati najnovije ključeve arhive, pa se svježi paket najprije provjerava starim ključevima.
  mmdebstrap --mode=root --variant=apt --include="$PACKAGES" \
    --aptopt='Acquire::Retries "5"' \
    --aptopt='APT::Install-Recommends "false"' \
    sid "$SID" "deb [signed-by=/usr/share/keyrings/debian-archive-keyring.gpg] $MIRROR sid main"
fi

fetch() { # naziv
  [ -s "$DL/$1" ] || { curl -fsSL --retry 4 -o "$DL/$1.part" "https://dl.google.com/android/repository/$1"; mv "$DL/$1.part" "$DL/$1"; }
}
unpack() { # zip, odredište (sadržaj jedine mape iz arhive postaje odredište)
  [ -d "$2" ] && return 0
  local tmp; tmp=$(mktemp -d "$DL/unpack.XXXX")
  unzip -q "$DL/$1" -d "$tmp"
  mkdir -p "$(dirname "$2")"
  mv "$tmp"/*/ "$2"
  rmdir "$tmp"
}
fetch platform-36_r02.zip;                unpack platform-36_r02.zip "$SDK/platforms/android-36"
fetch build-tools_r36.1_linux.zip;        unpack build-tools_r36.1_linux.zip "$SDK/build-tools/36.1.0"
fetch platform-tools_r37.0.4-linux.zip;   unpack platform-tools_r37.0.4-linux.zip "$SDK/platform-tools"
mkdir -p "$SDK/licenses"
printf '\n24333f8a63b6825ea9c5514f83c2829b004d1fee' > "$SDK/licenses/android-sdk-license"

# Verzija predloška mora točno odgovarati uređivaču iz Debiana, inače Godot odbija izvoz.
GODOT_VERSION=$("$(dirname "$0")/godot.sh" --version 2>/dev/null | tail -1 | grep -oE '^[0-9]+\.[0-9]+(\.[0-9]+)?')
TEMPLATE=${GODOT_ANDROID_TEMPLATE:-/opt/godot-android-template}
if [ "$(cat "$TEMPLATE/.version" 2>/dev/null)" != "$GODOT_VERSION" ]; then
  rm -rf "$TEMPLATE"; mkdir -p "$TEMPLATE/libs/debug" "$TEMPLATE/libs/release"
  RAW=https://cdn.jsdelivr.net/gh/godotengine/godot@$GODOT_VERSION-stable/platform/android/java/app
  for f in build.gradle config.gradle settings.gradle gradle.properties assetPackInstallTime/build.gradle \
           src/main/java/com/godot/game/GodotApp.java src/main/AndroidManifest.xml \
           res/values/godot_project_name_string.xml res/values/themes.xml; do
    curl -fsSL --retry 4 --create-dirs -o "$TEMPLATE/$f" "$RAW/$f"
  done
  # Maven uvijek bilježi tri broja (4.8 je ondje 4.8.0).
  MVN=$GODOT_VERSION; [[ $MVN == *.*.* ]] || MVN=$MVN.0
  REPO=https://repo.maven.apache.org/maven2/org/godotengine
  curl -fsSL --retry 4 -o "$TEMPLATE/libs/release/godot-lib.template_release.aar" "$REPO/godot/$MVN.stable/godot-$MVN.stable.aar"
  curl -fsSL --retry 4 -o "$TEMPLATE/libs/debug/godot-lib.template_debug.aar" "$REPO/godot-debug/$MVN.stable/godot-debug-$MVN.stable.aar"
  echo "$GODOT_VERSION" > "$TEMPLATE/.version"
fi

echo "Alat je spreman: Godot $GODOT_VERSION, SDK u $SDK, predložak u $TEMPLATE"
