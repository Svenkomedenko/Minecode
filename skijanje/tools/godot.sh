#!/usr/bin/env bash
# Godot iz Debian sida, s projektom vidljivim na istoj putanji.
#   godot.sh [argumenti]          bez prikaza (--headless)
#   godot.sh --xvfb [argumenti]   u virtualnom zaslonu, s programskim Vulkanom (lavapipe)
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
if [ "${1:-}" = --xvfb ]; then
  shift
  exec "$here/sid-run.sh" xvfb-run -a -s "-screen 0 ${XVFB_SCREEN:-1280x720x24} -nolisten tcp" \
    env VK_DRIVER_FILES=/usr/share/vulkan/icd.d/lvp_icd.json LIBGL_ALWAYS_SOFTWARE=1 godot --audio-driver Dummy "$@"
fi
exec "$here/sid-run.sh" godot --headless "$@"
