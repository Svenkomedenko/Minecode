"""Iz dnevnika stvarnih izvođenja slaže TESTS.md. Redci se nikad ne upisuju rukom.

docs/testovi/*.jsonl   sva izvođenja, uključujući neuspjela
docs/testovi/nalazi.json   { "id testa": {"greska": "...", "ispravak": "..."} }: ono što je pronađeno i popravljeno
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LOG = ROOT / "docs" / "testovi"


def rows(name):
    path = LOG / f"{name}.jsonl"
    return [json.loads(line) for line in path.read_text().splitlines() if line.strip()] if path.exists() else []


def clean(text):
    return str(text or "").replace("|", "/").replace("\n", " ")


def table(name, title, fixes, out):
    runs = rows(name)
    by_id = {}
    for r in runs:
        by_id.setdefault(r["id"], []).append(r)
    passed = sum(1 for r in by_id.values() if r[-1]["prolaz"])
    out += [f"## {title}", "", f"Različitih testova: **{len(by_id)}**, zadnje izvođenje prošlo: **{passed}**, svih izvođenja: {len(runs)}.", "",
            "| Br. | Vrijeme (UTC) | Verzija | Što je testirano | Gdje | Rezultat | Mjerenje | Pronađene greške | Ispravak | Snimka |",
            "|---|---|---|---|---|---|---|---|---|---|"]
    for n, (key, r) in enumerate(sorted(by_id.items()), 1):
        last = r[-1]
        failed = [x for x in r if not x["prolaz"]]
        fix = fixes.get(key, {})
        found = fix.get("greska") or (f"{len(failed)} neuspjelih izvođenja; zadnje: {failed[-1]['greska']}" if failed else "nema")
        shot = f"[{Path(last['snimka']).name}]({last['snimka']})" if last.get("snimka") else ""
        out.append("| " + " | ".join([f"{n} ({key})", last["vrijeme"], last["verzija"], clean(last["naziv"]), clean(last["gdje"]),
                   "prošao" if last["prolaz"] else "**nije prošao**", clean(last["mjerenje"]), clean(found), clean(fix.get("ispravak", "")), shot]) + " |")
    tail = runs[-10:]
    out += ["", "Zadnjih deset izvođenja: " + ", ".join(f"{x['id']} {'✓' if x['prolaz'] else '✗'}" for x in tail) + ".", ""]


def main():
    path = LOG / "nalazi.json"
    fixes = json.loads(path.read_text()) if path.exists() else {}
    out = ["# Testovi", "",
           "Tablica nastaje naredbom `python3 tools/testovi.py` iz dnevnika stvarnih pokretanja igre (`docs/testovi/*.jsonl`).",
           "Oznaka `+` uz verziju znači da je u trenutku testa bilo još nespremljenih izmjena.",
           "Sva su izvođenja bila na računalu bez grafičke kartice; **izmjereni broj sličica nije mjera za prijenosno računalo ni za Quest**.", ""]
    table("preglednik", "Preglednik", fixes, out)
    table("vr", "VR", fixes, out)
    (ROOT / "TESTS.md").write_text("\n".join(out) + "\n")


main()
