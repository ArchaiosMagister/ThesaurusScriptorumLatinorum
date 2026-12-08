#!/usr/bin/env python3
"""Format-only pass. Reuse the existing Collatinus citation forms, not invented stems.

This registry is intentionally separate from independently certified paradigms.
It neither writes production assets nor turns missing data into a proven absence.
"""
import argparse
import collections
import hashlib
import json
import pathlib

from close_remaining_verbs import (
    make_gaffiot, gaffiot_options, lemma, select_present, matching,
    motor_classes, stem_explicit, lexical_negative, IDENTITY_BLOCKERS,
    SUM_MODELS, norm
)
from certify_verbs import CONJ

# The previous exhaustive audit already tested explicit restrictions and conflicts.
# An unparseable/ambiguous Gaffiot identity is not treated as absence of conflict.
PERMITTED = {"no-complete-documented-tuple"}
BLOCKERS = IDENTITY_BLOCKERS | {"gaffiot-periphrastic-discrepancy", "periphrastic-source"}

def first(row, code):
    forms = row["forms"].get(str(code), [])
    return forms[0] if forms else None

def origin(row, field, form, suffix, gaffiot_form=None):
    if gaffiot_form is not None:
        return "gaffiot-explicit-part"
    if stem_explicit(row, field, form, suffix):
        return "collatinus-explicit-stem"
    if not row["source"][field]:
        return "collatinus-existing-model-form"
    return "collatinus-existing-form"

def convert(row, reason, gi, aliases, gids, heads):
    """Return a separate display record, or a specific reason to retain legacy."""
    def reject(why):
        return None, why
    if reason not in PERMITTED:
        return reject(reason)
    cls, dep = motor_classes(row)
    if cls is None or cls == "irr" or row["model"] in SUM_MODELS:
        return reject("special-layout")
    if set(row["flags"]) & BLOCKERS or row.get("duplicates"):
        return reject("motor-identity-or-restriction")
    h = lemma(row["head"])
    if len(heads[h]) != 1 or not select_present(row):
        return reject("motor-head-ambiguous")
    g, hd, inf = gaffiot_options(row, gi, aliases, gids, heads)
    if g is False:
        return reject("gaffiot-identity-or-header")
    if g and lexical_negative(g):
        return reject("gaffiot-restricted")
    if hd and hd.get("future"):
        return reject("gaffiot-future-not-supine")
    if not inf and not first(row, 187):
        return reject("no-existing-infinitive")
    # Same first active perfect and supine selected by legacy enunciadoParts.
    # For deponents the actual participle cell, not a fabricated supine, is used.
    code = "375" if dep else "139"
    legacy_p = first(row, code)
    legacy_s = None if dep else first(row, 265)
    if not legacy_p:
        return reject("no-existing-perfect")
    if not dep and not legacy_s:
        return reject("no-existing-supine")
    p, s = legacy_p, legacy_s
    gp = gs = None
    if hd:
        if hd["perfect"]:
            gp = matching(row, code, hd["perfect"][0], h, 3 if dep else 2, True)
            if gp is None:
                return reject("gaffiot-perfect-unresolved")
            p = gp
        if not dep and hd["supine"]:
            gs = matching(row, "265", hd["supine"], h, 3, True)
            if gs is None:
                return reject("gaffiot-supine-unresolved")
            s = gs
    if not norm(p).endswith("us" if dep else "i") or not dep and not norm(s).endswith("um"):
        return reject("unexpected-existing-ending")
    if not dep and hd and hd["kind"] not in {"active", "infinitive-only"}:
        return reject("gaffiot-layout-conflict")
    if dep and hd and hd["kind"] not in {"periphrastic", "infinitive-only"}:
        return reject("gaffiot-layout-conflict")
    conj = CONJ[cls]
    perfect = p + " sum" if dep else p
    forms = [row["head"], perfect] + ([] if dep else [s])
    source = {"present": "collatinus-head",
              "perfect": origin(row, 3 if dep else 2, p, "us" if dep else "i", gp),
              "supine": "not-applicable" if dep else origin(row, 3, s, "um", gs)}
    result = {
        "key": row["key"], "model": row["model"], "sourceLine": row["line"], "uid": row["uid"],
        "kind": "periphrastic" if dep else "active", "conjugation": conj,
        "parts": {"present": row["head"], "perfect": perfect, "supine": s},
        "source": source, "gaffiotId": g["id"] if g else None,
        "reviewMethod": "format-only", "externallyCertified": False,
        "gaffiotPreferenceApplied": p != legacy_p or s != legacy_s,
        "text": ", ".join(forms) + " (" + conj + ")",
    }
    return result, None

def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def load(path):
    return json.loads(path.read_text(encoding="utf-8"))

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("records", "gaffiot", "audit", "output"):
        parser.add_argument(name, type=pathlib.Path)
    a = parser.parse_args()
    records = [json.loads(x) for x in a.records.read_text(encoding="utf-8").splitlines() if x]
    bykey = {r["key"]: r for r in records}
    if len(records) != 9673 or len(bykey) != len(records):
        raise ValueError("Unexpected lexical census")
    manual_path = a.audit / "reviewed-paradigms.json"
    manual = load(manual_path)["records"]
    manual_sha = digest(manual_path)
    certified = {}
    def bind(key, model, line, uid):
        r = bykey.get(key)
        if not r or (model, line, uid) != (r["model"], r["line"], r["uid"]):
            raise ValueError("Stale lexical identity: " + key)
        if key in certified:
            raise ValueError("Duplicate certified identity: " + key)
        certified[key] = True
    for key, r in manual.items():
        bind(key, r["model"], r["sourceLine"], r["uid"])
    files = ["auto-certified-paradigms.json", "auto-certified-supplements.json",
             "auto-certified-words.json", "auto-certified-closure.json"]
    for file in files:
        registry = load(a.audit / file)
        if registry["manualSha256"] != manual_sha:
            raise ValueError("Stale certified registry: " + file)
        for key, model, line, uid, *_ in registry["rows"]:
            bind(key, model, line, uid)
    previous = load(a.audit / "remaining-verb-identities.json")
    pending = previous["rows"]
    pkeys = {r[0] for r in pending}
    if len(pkeys) != len(pending) or pkeys & certified.keys() or pkeys | certified.keys() != bykey.keys():
        raise ValueError("Prior audit is not an exhaustive partition")
    gi, aliases, gids = make_gaffiot(load(a.gaffiot))
    heads = collections.defaultdict(list)
    for r in records:
        heads[lemma(r["head"])].append(r)
    accepted, remaining = [], []
    unique_pau = 0
    defaults = 0
    explicit = 0
    bymodel = collections.Counter()
    reasons = collections.Counter()
    for key, model, line, uid, why, unique, possible in pending:
        r = bykey[key]
        if (model, line, uid) != (r["model"], r["line"], r["uid"]):
            raise ValueError("Stale pending identity: " + key)
        candidate, new_reason = convert(r, why, gi, aliases, gids, heads)
        if candidate is not None:
            accepted.append(candidate)
            bymodel[model] += 1
            unique_pau += unique
            if "collatinus-existing-model-form" in candidate["source"].values():
                defaults += 1
            elif "collatinus-existing-form" not in candidate["source"].values():
                explicit += 1
        else:
            remaining.append([key, model, line, uid, new_reason, unique, possible])
            reasons[new_reason] += 1
    if len(certified) + len(accepted) + len(remaining) != len(records):
        raise ValueError("Conversion census mismatch")
    old = load(a.audit / "auto-closure-summary.json")
    if old["pending"] != len(pending) or old["identities"] != len(records):
        raise ValueError("Stale summary")
    summary = {
        "status": "format-only-audit-not-release",
        "identities": len(records), "previous_certified": len(certified),
        "processed_pending": len(pending), "new_format_only": len(accepted),
        "new_using_model_forms": defaults, "new_with_explicit_parts": explicit,
        "new_other_existing_forms": len(accepted) - defaults - explicit,
        "new_with_gaffiot_preference": sum(r["gaffiotPreferenceApplied"] for r in accepted),
        "total_formattable": len(certified) + len(accepted), "still_pending": len(remaining),
        "by_model": dict(bymodel), "remaining_reasons": dict(reasons),
        "pau": {"previous_certified_unique": old["pau"]["unique_total_covered"],
                "new_format_only_unique": unique_pau,
                "total_formattable_unique": old["pau"]["unique_total_covered"] + unique_pau,
                "unique_total": old["pau"]["unique_total"]},
    }
    if summary["pau"]["total_formattable_unique"] > summary["pau"]["unique_total"]:
        raise ValueError("PAU coverage mismatch")
    a.output.mkdir(parents=True, exist_ok=False)
    def write(name, value):
        (a.output / name).write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    write("registry.json", {"schema": "scrinium-format-only-v1",
                            "inputsSha256": {file: digest(a.audit / file) for file in
                            ["reviewed-paradigms.json", *files, "remaining-verb-identities.json"]},
                            "rows": sorted(accepted, key=lambda x: x["key"])})
    write("remaining.json", {"fields": previous["fields"], "rows": remaining})
    write("summary.json", summary)
    print("FORMAT_ONLY_SUMMARY " + json.dumps(summary, ensure_ascii=False, separators=(",", ":")))

if __name__ == "__main__":
    main()
