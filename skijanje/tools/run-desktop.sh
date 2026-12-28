#!/usr/bin/env bash
# Varijable: FPS (72), MSAA (0|2|4), RENDERER, SCENE.
# Pokreće VR projekt bez OpenXR-a u virtualnom zaslonu (programski Vulkan) i sprema snimke.
#   run-desktop.sh [scenarij.json] [izlazna mapa] [dodatni argumenti za Godot…]
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
scenario=$(realpath "${1:-$here/sim/osnovno.json}")
out=$(realpath -m "${2:-/tmp/bijeli-rub-snimke/desktop}")
shift $(( $# < 2 ? $# : 2 ))
mkdir -p "$out"
SID_EXTRA_BINDS="$(dirname "$scenario") $out" exec "$here/godot.sh" --xvfb --path "$here/../vr" --xr-mode off --rendering-method "${RENDERER:-mobile}" \
  --fixed-fps "${FPS:-72}" --disable-vsync "$@" --script "$here/sim/sim_runner.gd" -- "--scenario=$scenario" "--out=$out" ${SCENE:+"--scene=$SCENE"} ${MSAA:+"--msaa=$MSAA"}
