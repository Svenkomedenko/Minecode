#!/usr/bin/env bash
# Pokreće VR projekt kroz pravi OpenXR: Monado sa simuliranim naočalama i ručicama, programski Vulkan.
# Uz svaku snimku sprema i <ime>-oci.png: lijevo i desno oko kako ih je složio kompozitor.
#   run-xr-sim.sh [scenarij.json] [izlazna mapa] [dodatni argumenti za Godot…]
# Varijable: XR_SCALE (postotak od 960x1080 po oku, 60), FPS (okvira po sekundi igre, 72), MSAA (0|2|4),
#   KOMPOZITOR (xcb|null), KOMPOZITOR_HZ (20), MONADO_PORT (prvi slobodan), SCENE, RENDERER,
#   VANJSKO=1 (ručice i glavu vodi xr-remote.py na priključku MONADO_PORT, scenarij daje samo trajanje i snimke)
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
if [ "${1:-}" != --unutar-chroota ]; then
  scenario=$(realpath "${1:-$here/sim/osnovno.json}")
  out=$(realpath -m "${2:-/tmp/bijeli-rub-snimke/xr}")
  shift $(( $# < 2 ? $# : 2 ))
  mkdir -p "$out"
  runtime=$(mktemp -d /tmp/monado.XXXX)
  trap 'rm -rf "$runtime"' EXIT
  SID_XDG_RUNTIME_DIR=$runtime SID_EXTRA_BINDS="$(dirname "$scenario") $out" \
    "$here/sid-run.sh" xvfb-run -a -s "-screen 0 ${XVFB_SCREEN:-1920x1080x24} -nolisten tcp" \
    "$here/run-xr-sim.sh" --unutar-chroota "$scenario" "$out" "$@"
  exit
fi
shift
scenario=$1 out=$2; shift 2

# Vlastiti priključak omogućuje usporedna pokretanja.
port=${MONADO_PORT:-$(python3 -c 'import socket; s = socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1])')}
export VK_DRIVER_FILES=/usr/share/vulkan/icd.d/lvp_icd.json LIBGL_ALWAYS_SOFTWARE=1
export XR_RUNTIME_JSON=/usr/share/openxr/1/openxr_monado.json
export XDG_CONFIG_HOME=$XDG_RUNTIME_DIR/config
mkdir -p "$XDG_CONFIG_HOME/monado"
echo "{\"active\":\"remote\",\"remote\":{\"version\":0,\"port\":$port,\"view_count\":2}}" > "$XDG_CONFIG_HOME/monado/config_v0.json"

compositor=(XRT_COMPOSITOR_FORCE_XCB=1 XRT_COMPOSITOR_XCB_FULLSCREEN=1) window=--compositor-window
if [ "${KOMPOZITOR:-xcb}" = null ]; then
  compositor=(XRT_COMPOSITOR_NULL=1) window=
fi
env "${compositor[@]}" XRT_COMPOSITOR_SCALE_PERCENTAGE="${XR_SCALE:-60}" P_OVERRIDE_ACTIVE_CONFIG=remote XRT_NO_STDIN=1 \
  XRT_DEBUG_GUI=0 XRT_COMPOSITOR_DEFAULT_FRAMERATE="${KOMPOZITOR_HZ:-20}" monado-service > "$out/monado.log" 2>&1 &
service=$!
# Uz prozor xcb Monado 25.0.1 zna zastati pri urednom gašenju, pa se nakon dvije sekunde prekida silom.
stop_service() {
  kill $service 2>/dev/null || return 0
  for _ in $(seq 20); do kill -0 $service 2>/dev/null || return 0; sleep 0.1; done
  kill -9 $service 2>/dev/null || true
}
trap stop_service EXIT
for _ in $(seq 100); do
  [ -S "$XDG_RUNTIME_DIR/monado_comp_ipc" ] && break
  kill -0 $service 2>/dev/null || { cat "$out/monado.log" >&2; echo "Monado se nije pokrenuo." >&2; exit 1; }
  sleep 0.1
done

godot --audio-driver Dummy --path "$here/../vr" --xr-mode on --rendering-method "${RENDERER:-mobile}" --fixed-fps "${FPS:-72}" "$@" \
  --script "${RUNNER:-$here/sim/sim_runner.gd}" -- "--scenario=$scenario" "--out=$out" "--remote-port=$port" $window ${SCENE:+"--scene=$SCENE"} ${MSAA:+"--msaa=$MSAA"} ${VANJSKO:+--external-control}
