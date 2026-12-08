#!/usr/bin/env python3
"""Exhaustive final disposition of the verbal inventory; not a production release.

Certified records remain immutable. A formatting decision is not a new
philological certification. Missing, contradicted and absent parts differ.
"""
import argparse
import collections
import itertools
import json
import pathlib
import re
from close_remaining_verbs import (
    make_gaffiot, gaffiot_options, parse_header, header_class, nonverbal,
    lexical_negative, matching, quantity_overlay, stem_explicit, select_present,
    motor_classes, SUM_MODELS, source_parts, norm, lemma, plain
)
from crosscheck_verbs import CELLS, PASSIVE_INF, read_index, word
from crosscheck_lewis_short import load_ls, nonverb
from certify_supplements import load_elementary, source_header
from certify_whitaker import words_index, REGULAR_KINDS
from certify_verbs import CONJ, exact_suffix
from convert_existing_verbs import digest, load

MODELS = dict(CONJ)
MODELS["irr"] = "irr."
BLOCKED_FLAGS = {"engine-parity-difference", "duplicate-source", "generated-present-differs-from-head"}
EXPLICIT_CONFLICTS = {"external-explicit-conflict", "gaffiot-perfect-unresolved",
                      "gaffiot-supine-unresolved", "unresolved-principal-part-variants"}
RESTRICTIONS = {"external-explicit-restriction", "gaffiot-restricted",
                "restricted-or-motor-identity", "special-layout"}
HOMOGRAPHS = {"same-model-homograph", "partial-homograph", "external-homograph"}
REGULAR_DEFAULT = {"amo", "imitor"}
NAMES = ("present", "perfect", "supine")
REGISTRIES = ["auto-certified-paradigms.json", "auto-certified-supplements.json",
              "auto-certified-words.json", "auto-certified-closure.json"]

def part(form=None, state=None, evidence=None):
    return {"form": form, "state": state or ("available" if form else "unknown"),
            "evidence": evidence}

def f(row, code):
    return row["forms"].get(str(code), [])

def existing(row, code, field, suffix, default=False):
    """Use a stored lexical theme or a normal first-conjugation model only.

    A non-first default such as influavi from influo is NOT a lexical part.
    """
    for form in f(row, code):
        if word(form) and norm(form).endswith(suffix) and stem_explicit(row, field, form, suffix):
            return part(form, evidence="collatinus-explicit-stem")
    if default and row["model"] in REGULAR_DEFAULT:
        for form in f(row, code):
            if word(form) and norm(form).endswith(suffix):
                return part(form, evidence="collatinus-existing-first-conjugation-model")
    return part()

def external_words(row, cls, dep, ww):
    """Use only the explicit, unique lexical stem tuple of the same word/class."""
    h = lemma(row["head"])
    infs = {norm(x) for x in f(row, 187)}
    entries = [w for w in ww.get(h, []) if w[1] == cls and w[4] in infs]
    if not entries or any(w[2] not in REGULAR_KINDS or (w[2] == "DEP") != dep for w in entries):
        return None
    if len({w[3] for w in entries}) != 1:
        return None
    n, _, _, stems, _ = entries[0]
    def get(i, ending):
        s = stems[i]
        return s + ending if s != "zzz" and word(s) else None
    return (get(3,"us") if dep else get(2,"i"), None if dep else get(3,"um"), n)

def source_entries(index, h):
    return [e for e in index.get(h, []) if not nonverb(e)]

def independent_support(row, form, field, dep, ls, elementary, pp):
    """Corroboration only: do not redistribute PrinParLat data."""
    h = lemma(row["head"])
    for label, index in (("ls",ls),("elementary",elementary)):
        entries = source_entries(index,h)
        if len(entries) != 1:
            continue
        p = source_parts(entries[0], row["model"], dep)
        if not p or p.get("negative"):
            continue
        tokens = p["perfect"] if field=="perfect" else (
            [p["fourth"]] if p["fourth"] and p["kind"]=="supine" else [])
        if any(exact_suffix(form,t,h,2 if field=="perfect" else 3,False) for t in tokens):
            return label+":"+str(entries[0]["id"])
    pool = pp.get(h,{})
    if len({k[0] for k in pool}) == 1:
        infs = {norm(x) for x in f(row,187)}
        cell = CELLS[2] if dep or field=="supine" else CELLS[1]
        target = norm(form)[:-2]+"um" if dep else norm(form)
        # A neuter participle is not independent proof of a supine.
        if field=="supine":
            return None
        if any(infs & cells.get(PASSIVE_INF if dep else CELLS[0],set()) and
               target in cells.get(cell,set()) for cells in pool.values()):
            return "prinparlat-corroboration"
    return None

def choose_token(row, token, code, external=None):
    """Anchor a dictionary ending in a real full lexical form.

    A WORDS candidate can correct the motor only if Gaffiot explicitly agrees.
    No unconstrained expansion from a one-letter suffix.
    """
    h = lemma(row["head"])
    m = matching(row, str(code), token, h, 1 if str(code)=="139" else 3, True)
    if m:
        return part(m,evidence="gaffiot-explicit-part+collatinus")
    if external and exact_suffix(external,token,h,1 if str(code)=="139" else 3,False):
        corrected = quantity_overlay(external,token)
        if corrected:
            return part(corrected,evidence="gaffiot-explicit-part+words")
    return part()

def unanimous_header(row, gi, aliases, gids, heads):
    """Different senses may share the same paradigm; do not equate their IDs."""
    g, hd, inf = gaffiot_options(row, gi, aliases, gids, heads)
    if g is not False:
        return g,hd,inf,False
    h = lemma(row["head"])
    if len(heads[h]) != 1:
        return False,None,None,False
    options = []
    entries = gi.get(h,[]) or aliases.get(h,[])
    for item in entries:
        if nonverbal(item):
            continue
        header = parse_header(item)
        if not header or gids[item["id"]]!=1 or lexical_negative(item):
            return False,None,None,False
        infs = [x for x in f(row,187) if exact_suffix(x,header["inf"],h,1,False) and header_class(header,row,x)]
        if len(infs)!=1:
            return False,None,None,False
        options.append((item,header,infs[0]))
    if len(options)<2 or any(x[1]!=options[0][1] for x in options[1:]):
        return False,None,None,False
    return options[0][0],options[0][1],options[0][2],True

def explicit_no_supine(row, g, hd, perfect, ls, elementary):
    """Only an explicit lexical restriction or a positional dash, never omission."""
    if not perfect or (hd and hd.get("supine")):
        return None
    if g:
        # Only the initial grammatical preamble; avoid remarks inside definitions.
        text = g["french"].lstrip()
        match = re.match(r"^(?:(?:\\des\{[^{}]{1,120}\}|[,; ]|ou\b|et\b){1,30})",text)
        if match:
            tail = text[match.end():].lstrip(" ,;")
            if re.match(r"^(?:sans|pas de|dépourvu de)\s+supin\b|^supin\s+inexistant\b",tail,re.I):
                return "gaffiot-explicit-no-supine"
    h = lemma(row["head"])
    cls, dep = motor_classes(row)
    if dep or cls not in CONJ:
        return None
    for label,index in (("ls",ls),("elementary",elementary)):
        es=source_entries(index,h)
        if len(es)!=1:
            continue
        chunks=[x.strip().rstrip(".") for x in ",".join(es[0]["itype"]).strip().rstrip(",").split(",")]
        if len(chunks)!=3 or chunks[1] not in {"—","–","-"}:
            continue
        if chunks[-1]!=("3" if cls=="mx" else cls):
            continue
        if exact_suffix(perfect,chunks[0],h,2,False):
            return label+":explicit-fourth-part-dash:"+str(es[0]["id"])
    return None

def corroborated_citation_gap(row, g, hd, perfect, ww, ls, elementary, pp):
    """Two dictionaries agree on the citation with no fourth part.

    This documents the *lexicographic citation*, not the universal historical
    nonexistence of a form. No dash if another source offers a fourth stem.
    """
    if not g or not hd or not perfect or not hd.get("perfect") or hd.get("supine") or hd.get("future"):
        return None
    if hd["kind"]!="active" or f(row,265) or not word(perfect):
        return None
    h=lemma(row["head"])
    cls,dep=motor_classes(row)
    if dep or cls not in CONJ:
        return None
    # Any documented fourth theme, even a participle, warrants caution.
    if any(w[1]==cls and w[3][3]!="zzz" and word(w[3][3]) for w in ww.get(h,[])):
        return None
    if any(cells.get(CELLS[2]) for cells in pp.get(h,{}).values()):
        return None
    confirmations=[]
    for label,index in (("ls",ls),("elementary",elementary)):
        entries=source_entries(index,h)
        if len(entries)>1:
            return None
        if not entries:
            continue
        e=entries[0]
        if len(e["itype"])==0:
            continue
        full=source_parts(e,row["model"],False)
        if full and not full.get("negative") and full.get("fourth"):
            return None
        parts=source_header(e,row["model"],False)
        if not parts or parts.get("conflict"):
            # A non-interpretable header is not a confirmation.
            continue
        if parts["supine"]:
            return None
        if parts["perfect"]:
            if not any(exact_suffix(perfect,t,h,2,False) for t in parts["perfect"]):
                return None
            confirmations.append(label+":"+str(e["id"]))
    return "citation-gap-gaffiot+"+"+".join(confirmations) if confirmations else None

def common_motor_citation(row, gi, aliases, gids, heads):
    """Homographic motor IDs stay separate; identical citations may be displayed.

    Require at least one full Gaffiot header consistent with this motor tuple,
    and no explicit conflicting principal part for any compatible head.
    """
    h=lemma(row["head"])
    cls,dep=motor_classes(row)
    if cls not in CONJ:
        return None
    p=existing(row,375 if dep else 139,3 if dep else 2,"us" if dep else "i",True)
    s=part(state="not-applicable",evidence="periphrastic-layout") if dep else existing(row,265,3,"um",True)
    if not p["form"] or not dep and not s["form"]:
        return None
    support=[]
    for g in gi.get(h,[]) or aliases.get(h,[]):
        if nonverbal(g):
            continue
        hd=parse_header(g)
        if not hd or gids[g["id"]]!=1 or lexical_negative(g):
            return None
        def compatible(r):
            return any(exact_suffix(x,hd["inf"],h,1,False) and header_class(hd,r,x) for x in f(r,187))
        if not compatible(row):
            if any(other["key"]!=row["key"] and compatible(other) for other in heads[h]):
                continue
            return None
        if hd.get("future"):
            return None
        if hd.get("perfect") and not exact_suffix(p["form"],hd["perfect"][0],h,1 if not dep else 3,False):
            return None
        if not dep and hd.get("supine") and not exact_suffix(s["form"],hd["supine"],h,3,False):
            return None
        if hd.get("perfect") and (dep or hd.get("supine")):
            # Keep Gaffiot's explicit vowel quantities.
            pp=choose_token(row,hd["perfect"][0],375 if dep else 139)
            ss=part(state="not-applicable",evidence="periphrastic-layout") if dep else choose_token(row,hd["supine"],265)
            if not pp["form"] or not dep and not ss["form"]:
                return None
            support.append((g["id"],pp,ss))
    if not support or len({(x[1]["form"],x[2]["form"]) for x in support})!=1:
        return None
    p,s=support[0][1:]
    if dep:
        p["form"]+=" sum"
    return {"key":row["key"],"model":row["model"],"sourceLine":row["line"],"uid":row["uid"],
            "kind":"periphrastic" if dep else "active","conjugation":MODELS[cls],
            "parts":{"present":part(row["head"],evidence="collatinus-head"),"perfect":p,"supine":s},
            "gaffiotId":None,"gaffiotCandidateIds":[x[0] for x in support],
            "gaffiotConsensus":True,"reviewMethod":"format-only","externallyCertified":False}

def disposition(row, reason, gi, aliases, gids, heads, ww, ls, elementary, pp):
    h = lemma(row["head"])
    cls, dep = motor_classes(row)
    if row["model"] == "edo":
        cls,dep="irr",False
    # Retain exact identity; never equate numbered homographs across engines.
    if set(row["flags"]) & BLOCKED_FLAGS or row.get("duplicates"):
        return "blocked", None, "motor-identity"
    if cls is None or cls not in MODELS or "impersonal" in row["flags"] or "periphrastic-source" in row["flags"]:
        return "blocked", None, "special-layout"
    if not select_present(row):
        return "blocked", None, "present-not-unique"
    g, hd, inf, consensus = unanimous_header(row,gi,aliases,gids,heads)
    ambiguous_gaffiot=g is False
    if ambiguous_gaffiot:
        g=None
    unique = len(heads[h])==1
    ext = external_words(row,cls,dep,ww) if unique and cls in CONJ else None
    ep,es,en = ext or (None,None,None)
    present=part(row["head"],evidence="collatinus-head")
    # Ambiguity across same-model homographs is not solved by a guessed stem.
    ambiguous_entries=[x for x in (gi.get(h,[]) or aliases.get(h,[])) if not nonverbal(x)] if ambiguous_gaffiot else []
    # The format-only fallback may preserve existing regular forms, but never
    # do so over an explicit restriction in an unparsed dictionary entry.
    if any(lexical_negative(x) for x in ambiguous_entries):
        reason="gaffiot-restricted"
    allow_defaults=unique and reason not in EXPLICIT_CONFLICTS | RESTRICTIONS | HOMOGRAPHS
    p=existing(row,375 if dep else 139,3 if dep else 2,"us" if dep else "i",allow_defaults)
    s=part(state="not-applicable",evidence="periphrastic-layout") if dep else existing(row,265,3,"um",allow_defaults)
    g_p=g_s=False
    if hd:
        if hd.get("perfect"):
            p=choose_token(row,hd["perfect"][0],375 if dep else 139,ep)
            g_p=bool(p["form"])
            if not g_p:
                return "blocked",None,"gaffiot-perfect-not-expanded"
        if not dep and hd.get("supine"):
            s=choose_token(row,hd["supine"],265,es)
            g_s=bool(s["form"])
            if not g_s:
                return "blocked",None,"gaffiot-supine-not-expanded"
        if hd.get("future") and not g_s:
            s=part(evidence="gaffiot-future-is-not-a-supine")
    if not unique and not (g_p and (dep or g_s)):
        shared=common_motor_citation(row,gi,aliases,gids,heads) if reason not in EXPLICIT_CONFLICTS | RESTRICTIONS else None
        if shared:
            shared["priorReason"]=reason
            return "complete",shared,None
        return "blocked",None,"homograph-without-common-parts"
    # If Gaffiot was not parseable, retain existing explicit motor parts only
    # as a presentation decision. Do not claim that Gaffiot has been checked.
    if reason in EXPLICIT_CONFLICTS and not (g_p and (dep or g_s)):
        return "blocked",None,"unresolved-explicit-conflict"
    if (reason in RESTRICTIONS or g and lexical_negative(g)) and not (g_p and (dep or g_s)):
        if not g_p:
            p=part(evidence="unresolved-restriction")
        if not dep:
            s=part(evidence="unresolved-restriction")
    # Fill an absent motor theme only with a real independent lexical theme
    # and a second source, never with the default -avi of a non-first model.
    if not p["form"] and ep and reason not in RESTRICTIONS and not (hd and hd.get("perfect")):
        other=independent_support(row,ep,"perfect",dep,ls,elementary,pp)
        if other:
            p=part(ep,evidence="words:"+str(en)+"+"+other)
    if not dep and not s["form"] and es and reason not in RESTRICTIONS and not (hd and (hd.get("supine") or hd.get("future"))):
        other=independent_support(row,es,"supine",dep,ls,elementary,pp)
        if other:
            s=part(es,evidence="words:"+str(en)+"+"+other)
    if row["model"] in SUM_MODELS and p["form"] and norm(row["head"]).endswith("sum") and not f(row,265):
        s=part(state="absent",evidence="structural-sum-family")
    if not dep and not s["form"] and s["state"]!="absent":
        missing=explicit_no_supine(row,g,hd,p["form"],ls,elementary)
        if not missing and unique and g_p:
            missing=corroborated_citation_gap(row,g,hd,p["form"],ww,ls,elementary,pp)
        if missing:
            s=part(state="absent",evidence=missing)
    if dep and p["form"]:
        p["form"]+=" sum"
    # A known conflict or an unparsed sense cannot license a new model-based
    # form outside the safe first-conjugation family.
    complete=bool(p["form"] and (dep or s["form"] or s["state"]=="absent"))
    status="complete" if complete else "partial"
    record={"key":row["key"],"model":row["model"],"sourceLine":row["line"],"uid":row["uid"],
            "kind":"periphrastic" if dep else "active","conjugation":MODELS[cls],
            "parts":{"present":present,"perfect":p,"supine":s},
            "gaffiotId":g["id"] if g else None,"gaffiotConsensus":consensus,
            "reviewMethod":"format-only","externallyCertified":False,
            "priorReason":reason}
    return status,record,None if complete else "unknown-principal-part"

def render(rec):
    """Audit preview; unknown is omitted, whereas a proven absence is a dash."""
    parts=rec["parts"]
    forms=[parts[x].get("form") for x in NAMES if parts[x].get("form")]
    text=", ".join(forms)
    if parts["supine"]["state"]=="absent":
        text+=" –"
    return text+" ("+rec["conjugation"]+")"

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    for name in ("records","gaffiot","prinparlat","ls","elementary","words","audit","output"):
        parser.add_argument(name,type=pathlib.Path)
    a=parser.parse_args()
    records=[json.loads(line) for line in a.records.read_text(encoding="utf-8").splitlines() if line]
    bykey={r["key"]:r for r in records}
    if len(records)!=9673 or len(bykey)!=len(records):
        raise ValueError("Unexpected motor census")
    manual_path=a.audit/"reviewed-paradigms.json"
    manual=load(manual_path)["records"]
    accepted={}
    def bind(rec,status):
        key=rec["key"]
        r=bykey[key]
        if (rec["model"],rec["sourceLine"],rec["uid"])!=(r["model"],r["line"],r["uid"]) or key in accepted:
            raise ValueError("Duplicate or stale identity "+key)
        rec=dict(rec,status=status)
        rec["text"]=render(rec)
        accepted[key]=rec
    for k,m in manual.items():
        bind(dict(m,reviewMethod="manual",externallyCertified=True),"certified")
    for name in REGISTRIES:
        reg=load(a.audit/name)
        if reg["manualSha256"]!=digest(manual_path):
            raise ValueError("Stale registry "+name)
        for k,m,line,uid,gid,conj,kind,pres,perf,sup,rule,source in reg["rows"]:
            parts={"present":part(pres,"verified",rule),"perfect":part(perf,"verified",rule),
                   "supine":part(sup,"verified" if sup else "not-applicable" if kind=="periphrastic" else "absent",rule)}
            bind({"key":k,"model":m,"sourceLine":line,"uid":uid,"kind":kind,
                  "conjugation":conj,"parts":parts,"gaffiotId":gid,"rule":rule,
                  "reviewMethod":"automatic","externallyCertified":True},"certified")
    pending=load(a.audit/"remaining-verb-identities.json")["rows"]
    if {r[0] for r in pending} & accepted.keys() or {r[0] for r in pending} | accepted.keys()!=bykey.keys():
        raise ValueError("Invalid previous partition")
    gi,aliases,gids=make_gaffiot(load(a.gaffiot))
    heads=collections.defaultdict(list)
    for r in records:
        heads[lemma(r["head"])].append(r)
    ww=words_index(a.words)
    pp=read_index(a.prinparlat)
    ls=load_ls(a.ls,set(heads))
    elementary=load_elementary(a.elementary,set(heads))
    tally=collections.Counter()
    reasons=collections.Counter()
    evidence=collections.Counter()
    pau=collections.Counter()
    blocked=[]
    for key,model,line,uid,why,unique,possible in pending:
        r=bykey[key]
        if (model,line,uid)!=(r["model"],r["line"],r["uid"]):
            raise ValueError("Stale pending identity "+key)
        status,rec,reason=disposition(r,why,gi,aliases,gids,heads,ww,ls,elementary,pp)
        tally[status]+=1
        pau[status]+=unique
        if rec is not None:
            bind(rec,status)
            for x in rec["parts"].values():
                evidence[x["evidence"] or "unknown"]+=1
        else:
            blocked.append({"key":key,"model":model,"sourceLine":line,"uid":uid,
                            "status":"blocked","reason":reason,"priorReason":why,
                            "uniquePau":unique,"possiblePau":possible})
        if reason:
            reasons[reason]+=1
    if set(accepted)&{r["key"] for r in blocked} or set(accepted)|{r["key"] for r in blocked}!=bykey.keys():
        raise ValueError("Final disposition is not an exhaustive partition")
    previous=load(a.audit/"auto-closure-summary.json")
    certified=previous["identities"]-previous["pending"]
    if certified!=sum(r["status"]=="certified" for r in accepted.values()):
        raise ValueError("Certified baseline mismatch")
    prior_pau=previous["pau"]["unique_total_covered"]
    summary={"status":"final-audit-disposition-not-production","identities":len(records),
             "certified":certified,"new_complete_format_only":tally["complete"],
             "partial":tally["partial"],"blocked":tally["blocked"],
             "complete_total":certified+tally["complete"],"processed":len(records),
             "remaining_reasons":dict(reasons),"source_counts":dict(collections.Counter(
                 {k:v for k,v in evidence.items() if not k.startswith(("words:","ls:","elementary:"))})),
             "words_corroborated_parts":sum(v for k,v in evidence.items() if k.startswith("words:")),
             "documented_citation_gaps":sum(v for k,v in evidence.items() if k.startswith("citation-gap-gaffiot+")),
             "shared_homograph_citations":sum(bool(r.get("gaffiotCandidateIds")) for r in accepted.values()),
             "pau":{"certified":prior_pau,"complete_format_only":pau["complete"],
                    "partial":pau["partial"],"blocked":pau["blocked"],
                    "total":previous["pau"]["unique_total"]}}
    if sum(summary["pau"][k] for k in ("certified","complete_format_only","partial","blocked"))!=summary["pau"]["total"]:
        raise ValueError("PAU partition mismatch")
    a.output.mkdir(parents=True,exist_ok=False)
    def write(name,obj):
        (a.output/name).write_text(json.dumps(obj,ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8")
    final=sorted([*accepted.values(),*blocked],key=lambda r:r["key"])
    write("registry.json",{"schema":"scrinium-final-audit-v1","inputsSha256":{
        name:digest(a.audit/name) for name in ["reviewed-paradigms.json",*REGISTRIES,"remaining-verb-identities.json"]},
        "records":final})
    write("summary.json",summary)
    write("exceptions.json",sorted([r for r in final if r["status"] in ("partial","blocked")],key=lambda r:r["key"]))
    # Small, durable summary plus compact rows for the new records. Only
    # original motor and lexical principal parts, no dictionary definitions.
    print("FINAL_VERB_SUMMARY "+json.dumps(summary,ensure_ascii=False,separators=(",",":")))
    for r in final:
        if r["status"]!="certified":
            print("FINAL_VERB_ROW "+json.dumps(r,ensure_ascii=False,separators=(",",":")))

if __name__=="__main__":
    main()
