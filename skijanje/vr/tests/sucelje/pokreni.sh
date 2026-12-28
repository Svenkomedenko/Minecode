#!/usr/bin/env bash
# pokreni.sh <test_izbornik|test_hud|test_zvuk> [mapa za snimke]
# PROJEKT pokazuje na drugu kopiju projekta.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
out=${2:-}
[ -z "$out" ] || { mkdir -p "$out"; export SID_EXTRA_BINDS="$out"; }
exec timeout 300 "$here/../../../tools/godot.sh" --xvfb --path "${PROJEKT:-$here/../..}" --xr-mode off --rendering-method mobile --fixed-fps 72 --disable-vsync --quit-after 6000 --script "res://tests/sucelje/$1.gd" -- ${out:+"--out=$out"}
