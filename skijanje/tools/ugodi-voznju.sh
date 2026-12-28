#!/usr/bin/env bash
# Obnavlja sve što ovisi o planini i fizici: shared/provjera-fizike.json (referentne vožnje) i shared/medalje.json.
# Pokrenuti nakon svake promjene shared/planina ili shared/fizika.json.
set -euo pipefail
cd "$(dirname "$0")/../web"
GOLDEN=1 npx vitest run src/physics/golden.test.ts src/race/race.test.ts
