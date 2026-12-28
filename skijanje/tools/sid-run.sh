#!/usr/bin/env bash
# Pokreće naredbu u Debian sid chrootu. Priključci i procesi žive u vlastitim imenskim prostorima:
# postavljaju se pri svakom pozivu (i nakon ponovnog pokretanja stroja) i nestaju zajedno s naredbom,
# pa nakon prekida ne ostaje ni mount ni zaostali Monado.
set -euo pipefail

SID=${SID_ROOT:-/opt/sid}
SDK=${ANDROID_SDK_ROOT_VR:-/opt/android-sdk}
REPO=$(cd "$(dirname "$0")/../.." && pwd)
[ -x "$SID/usr/bin/godot" ] || { echo "Nedostaje $SID. Najprije pokrenite $(dirname "$0")/setup-toolchain.sh." >&2; exit 1; }

if [ -z "${SID_RUN_INNER:-}" ]; then
  export SID_RUN_INNER=1 SID_RUN_CWD=$PWD
  unshare --mount --propagation private --pid --fork --kill-child=KILL "$0" "$@" <&0 &
  child=$!
  trap 'kill -KILL $child 2>/dev/null; exit 143' TERM INT HUP
  wait $child
  exit
fi
unset SID_RUN_INNER

bind() { # izvor [odredište]
  local dst="$SID${2:-$1}"
  [ -e "$1" ] || return 0
  if [ -d "$1" ]; then mkdir -p "$dst"; else mkdir -p "$(dirname "$dst")"; [ -e "$dst" ] || : > "$dst"; fi
  mount --rbind "$1" "$dst"
}
mount -t proc proc "$SID/proc"; bind /sys; bind /dev; bind /tmp; bind /run
bind "$REPO"
bind "$SDK" /opt/android-sdk
# Gradle i JDK dolaze s domaćina jer već imaju podešen posrednik i pohranu certifikata.
bind /usr/lib/jvm; bind /etc/java-21-openjdk; bind /etc/ssl/certs; bind /opt/gradle /opt/gradle; bind /root/.gradle; bind /root/.ccr; bind "$HOME/.keys" /root/.keys
bind /etc/resolv.conf
for p in ${SID_EXTRA_BINDS:-}; do bind "$p"; done

cwd=$SID_RUN_CWD
[ -d "$SID$cwd" ] || cwd=/
unset SID_RUN_CWD
export HOME=/root PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
export XDG_RUNTIME_DIR=${SID_XDG_RUNTIME_DIR:-/tmp/runtime-sid}
mkdir -p -m 700 "$XDG_RUNTIME_DIR"
chroot "$SID" /usr/bin/env -C "$cwd" "$@"
