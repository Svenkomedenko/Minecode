#!/usr/bin/env python3
"""Pokreće testove prave VR igre i svako izvođenje upisuje u docs/testovi/vr.jsonl.

  tools/run-vr-tests.py V01 V02 …        kroz OpenXR (Monado, simulirane naočale i ručice)
  tools/run-vr-tests.py --bez-xr V20     bez OpenXR-a, položaji idu izravno u XRServer (brže)
  FPS=36 SCALE=30                         okvira po sekundi igre i razlučivost oka u postocima
  --proba                                 ne upisuje u dnevnik (za razvoj samih testova)
"""
import json, os, re, shutil, subprocess, sys, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TOOLS = ROOT / "tools"


def main():
    args = sys.argv[1:]
    plain = "--bez-xr" in args
    trial = "--proba" in args
    ids = [a for a in args if not a.startswith("--")]
    out = Path(tempfile.mkdtemp(prefix="vrtest."))
    fps = os.environ.get("FPS", "36")
    env = dict(os.environ, SID_EXTRA_BINDS=str(out))
    script = str(ROOT / "vr/tests/igra/test_runner.gd")
    if plain:
        cmd = [str(TOOLS / "godot.sh"), "--xvfb", "--path", str(ROOT / "vr"), "--xr-mode", "off", "--rendering-method", "mobile",
               "--fixed-fps", fps, "--disable-vsync", "--resolution", os.environ.get("RES", "480x270"), "--script", script, "--",
               f"--ids={','.join(ids)}", f"--out={out}"]
    else:
        env["RUNNER"] = script
        env.update(XR_SCALE=os.environ.get("SCALE", "30"), FPS=fps, KOMPOZITOR=os.environ.get("KOMPOZITOR", "null"),
                   KOMPOZITOR_HZ=os.environ.get("KOMPOZITOR_HZ", "240"))
        cmd = [str(TOOLS / "run-xr-sim.sh"), str(TOOLS / "sim/osnovno.json"), str(out), f"--ids={','.join(ids)}"]
    git = lambda *a: subprocess.run(["git", *a], cwd=ROOT, capture_output=True, text=True).stdout.strip()
    version = git("rev-parse", "--short", "HEAD") + ("+" if git("status", "--porcelain", "--", "vr") else "")
    where = "igra na računalu bez OpenXR-a, položaji tijela simulirani, Vulkan lavapipe" if plain \
        else "simulator Monado kroz OpenXR, simulirane naočale i ručice, Vulkan lavapipe"
    log = open(out / "godot.log", "w", buffering=1)
    seen = set()
    process = subprocess.Popen(cmd, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, errors="replace")
    shots = ROOT / "docs/snimke/testovi-vr"
    errors = []
    for line in process.stdout:
        log.write(line)
        if re.search(r"SCRIPT ERROR|^ERROR|USER ERROR", line):
            errors.append(line.strip())
        if line.startswith("[vrijeme]"):
            print(line.strip())
        if not line.startswith("TEST {"):
            continue
        row = json.loads(line[5:])
        # Greška u skripti ruši test čak i kad su sve provjere prošle.
        bad = [e for e in errors if "SCRIPT ERROR" in e]
        errors.clear()
        if bad:
            row["prolaz"] = False
            row["greska"] = (row["greska"] + "; " if row["greska"] else "") + bad[0]
        row.update(verzija=version, gdje=where)
        seen.add(row["id"])
        if not trial:
            (ROOT / "docs/testovi").mkdir(parents=True, exist_ok=True)
            with open(ROOT / "docs/testovi/vr.jsonl", "a") as f:
                f.write(json.dumps(row, ensure_ascii=False) + "\n")
            shots.mkdir(parents=True, exist_ok=True)
            for jpg in out.glob("*.jpg"):
                shutil.copy(jpg, shots)
        print("✓" if row["prolaz"] else "✘", row["id"], row["naziv"], f"({row['trajanje']} s)", "|", row["mjerenje"], "|", row["greska"], flush=True)
    process.wait()
    missing = [i for i in ids if i not in seen]
    print("izlaz", process.returncode, out, "NEDOSTAJU: " + ",".join(missing) if missing else "")
    if missing:
        print("\n".join(errors[-12:]))
    sys.exit(1 if missing else 0)


main()
