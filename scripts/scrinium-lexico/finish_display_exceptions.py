#!/usr/bin/env python3
"""Last display supplement. No invented principal parts, no new certification."""
import argparse, collections, json, pathlib, re
from finalize_verb_audit import (part, f, existing, external_words, source_entries,
    unanimous_header, choose_token, explicit_no_supine, independent_support,
    MODELS, BLOCKED_FLAGS, NAMES)
from close_remaining_verbs import (make_gaffiot, motor_classes, norm, lemma,
    quantity_overlay, stem_explicit, select_present, parse_header, nonverbal)
from certify_verbs import CONJ, exact_suffix
from certify_supplements import load_elementary, source_header
from certify_whitaker import words_index
from crosscheck_verbs import read_index, CELLS, word
from crosscheck_lewis_short import load_ls
from convert_existing_verbs import load

def restore(p,manifest):
    return part(p[0],manifest["stateCodes"][p[1]],
                manifest["evidence"][p[2]] if p[2] is not None else None) if p else part()

def slot_match(row,field,token,candidates,dep):
    h=lemma(row["head"])
    n=3 if field=="supine" or dep else 2
    matches={norm(x):x for x in candidates if x and exact_suffix(x,token,h,n,False)}
    if len(matches)!=1:
        return None
    return quantity_overlay(next(iter(matches.values())),token)

def supplement(row, old, manifest, gi, aliases, gids, heads, ww, ls, elementary, pp):
    h=lemma(row["head"])
    model=row["model"]
    if set(row["flags"]) & {"engine-parity-difference","duplicate-source"} or row.get("duplicates"):
        return None
    key=row["key"]
    status=manifest["statusCodes"][old[4]]
    if status=="complete":
        return None
    parts=dict(zip(NAMES,[restore(p,manifest) for p in old[7:10]]))
    cls,dep=motor_classes(row)
    kind=old[6] or ("periphrastic" if dep else "active")
    def result():
        complete=all(parts[x]["state"]!="unknown" for x in NAMES)
        return {"key":key,"uid":row["uid"],"model":model,"sourceLine":row["line"],
            "kind":kind,"conjugation":MODELS[cls],"parts":parts,
            "status":"complete" if complete else "partial",
            "reviewMethod":"display-supplement","externallyCertified":False}
    # The explicitly defective aio has no independent perfect or supine.
    if model=="aio" and h=="aio" and len(heads[h])==1 and any(g["id"]==2830 for g in gi.get(h,[])):
        cls="irr"; kind="defective-present"
        parts={"present":part(row["head"],evidence="gaffiot:2830-defective-aio"),
               "perfect":part(state="absent",evidence="defective-aio"),
               "supine":part(state="absent",evidence="defective-aio")}
        return result()
    if model=="fio":
        # The lexically stored participle of a compound of fio is the perfect;
        # use no regular synthetic perfect and no analogically created stem.
        if len(heads[h])!=1 or not select_present(row):
            return None
        forms={norm(x):x for code in (303,375) for x in f(row,code)
               if word(x) and stem_explicit(row,3,x,"us")}
        if len(forms)!=1:
            return None
        # A conflicting explicit Gaffiot perfect disqualifies this shortcut.
        for g in gi.get(h,[]):
            hd=parse_header(g)
            if hd and hd.get("perfect") and not any(
                exact_suffix(next(iter(forms.values())),t,h,3,False) for t in hd["perfect"]):
                return None
        cls="irr"; kind="periphrastic"
        parts={"present":part(row["head"],evidence="collatinus-head"),
               "perfect":part(next(iter(forms.values()))+" sum",evidence="collatinus-explicit-fio-participle"),
               "supine":part(state="not-applicable",evidence="periphrastic-layout")}
        return result()
    if cls not in CONJ or len(heads[h])!=1 or not select_present(row) or set(row["flags"]) & BLOCKED_FLAGS:
        return None
    if "impersonal" in row["flags"] or "periphrastic-source" in row["flags"]:
        return None
    g,hd,_,_=unanimous_header(row,gi,aliases,gids,heads)
    if g is False:
        return None
    if hd and hd.get("future"):
        return None
    # Use explicit stems from the unique matching lexical record, never
    # non-first default -avi. Supplement only missing fields.
    ext=external_words(row,cls,dep,ww)
    ep,es,en=ext or (None,None,None)
    headers=[]
    for label,index in (("ls",ls),("elementary",elementary)):
        entries=source_entries(index,h)
        if len(entries)>1:
            return None
        if entries:
            p=source_header(entries[0],model,dep)
            if p and p.get("conflict"):
                return None
            if p:
                headers.append((label+":"+str(entries[0]["id"]),p))
    if not hd and not any(p["conj"] for _,p in headers):
        return None
    if hd and hd["kind"] not in ({"periphrastic","infinitive-only"} if dep else {"active","infinitive-only"}):
        return None
    # Respect real grammatical restrictions at the start of the dictionary
    # entry. Do not equate occurrences in a translated example with a label.
    if g and re.search(r"\b(?:sans|pas de|dépourvu de)\s+(?:parfait|supin)\b",
                       g["french"].split("\\text",1)[0][:160],re.I):
        return None
    before=tuple((x["form"],x["state"]) for x in parts.values())
    if not parts["present"]["form"]:
        parts["present"]=part(row["head"],evidence="collatinus-head")
    if dep:
        kind="periphrastic"
        parts["supine"]=part(state="not-applicable",evidence="periphrastic-layout")
    for field,code,stemfield,suffix,external in [
            ("perfect",375 if dep else 139,3 if dep else 2,"us" if dep else "i",ep),
            ("supine",265,3,"um",es)]:
        if field=="supine" and dep or parts[field]["state"]!="unknown":
            continue
        motor=[x for x in f(row,code) if word(x) and stem_explicit(row,stemfield,x,suffix)]
        candidates=motor+([external] if external else [])
        explicit=(hd.get("perfect",[]) if field=="perfect" else [hd["supine"]] if hd.get("supine") else []) if hd else []
        if explicit:
            chosen=choose_token(row,explicit[0],code,external)
            if not chosen["form"]:
                continue
        else:
            constraints=[(label,p["perfect"] if field=="perfect" else [p["supine"]] if p["supine"] else [])
                         for label,p in headers]
            constraints=[(label,tokens) for label,tokens in constraints if tokens]
            matches=[]
            for label,tokens in constraints:
                hit=slot_match(row,field,tokens[0],candidates,dep)
                if hit:
                    matches.append((hit,label))
                else:
                    matches=[];break
            if constraints:
                if len(matches)!=len(constraints) or len({norm(x[0]) for x in matches})!=1:
                    continue
                chosen=part(matches[0][0],evidence="+".join(x[1] for x in matches)+"+lexical-stem")
            elif external and hd:
                # The exact Gaffiot identity/class is established and it
                # does not supply or contradict this part. WORDS gives an
                # explicit lexical stem, not a generated principal part.
                if motor and any(norm(x)!=norm(external) for x in motor):
                    continue
                chosen=part(next((x for x in motor if norm(x)==norm(external)),external),
                            evidence="words:"+str(en)+"+gaffiot-identity")
            else:
                continue
        if dep and field=="perfect":
            chosen["form"]+=" sum"
        parts[field]=chosen
    if not dep and parts["supine"]["state"]=="unknown" and parts["perfect"]["form"]:
        missing=explicit_no_supine(row,g,hd,parts["perfect"]["form"],ls,elementary)
        # Exact Gaffiot citation and a matching WORDS entry explicitly lacking
        # its fourth lexical slot; the dash denotes the citation gap only.
        if (not missing and hd and hd.get("perfect") and not hd.get("supine") and
            ext and ep and not es and norm(ep)==norm(parts["perfect"]["form"]) and
            not any(cells.get(CELLS[2]) for cells in pp.get(h,{}).values()) and
            not any(stem_explicit(row,3,x,"um") for x in f(row,265)) and
            not any(p["supine"] for _,p in headers)):
            missing="citation-gap-gaffiot+words:"+str(en)
        if missing:
            parts["supine"]=part(state="absent",evidence=missing)
    if tuple((x["form"],x["state"]) for x in parts.values())==before:
        return None
    # Do not downgrade any known slot, or promote a bare head to a paradigm.
    if not parts["perfect"]["form"] and not parts["supine"]["form"]:
        return None
    return result()

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    for name in ("records","gaffiot","prinparlat","ls","elementary","words","audit","output"):
        parser.add_argument(name,type=pathlib.Path)
    a=parser.parse_args()
    records=[json.loads(line) for line in a.records.read_text(encoding="utf-8").splitlines() if line]
    bykey={r["key"]:r for r in records}
    if len(bykey)!=9673: raise ValueError("Invalid motor inventory")
    heads=collections.defaultdict(list)
    for r in records: heads[lemma(r["head"])].append(r)
    gi,aliases,gids=make_gaffiot(load(a.gaffiot))
    ww=words_index(a.words); pp=read_index(a.prinparlat)
    ls=load_ls(a.ls,set(heads)); elementary=load_elementary(a.elementary,set(heads))
    root=a.audit/"disposicion-final"; m=load(root/"manifest.json")
    rows=[]; tally=collections.Counter(); pau=collections.Counter(); processed=0
    for name in m["shards"]:
        for old in load(root/name):
            if old[4]==0: continue
            processed+=1
            r=bykey[old[0]]
            if (r["model"],r["line"],r["uid"])!=tuple(old[1:4]): raise ValueError("Stale identity")
            rec=supplement(r,old,m,gi,aliases,gids,heads,ww,ls,elementary,pp)
            if rec:
                rows.append(rec); tally[rec["status"]]+=1
                if rec["status"]=="complete": pau["additional_complete"]+=old[15]
                print("OVERLAY_ROW "+json.dumps(rec,ensure_ascii=False,separators=(",",":")))
    if processed!=2725 or len({r["key"] for r in rows})!=len(rows): raise ValueError("Invalid supplement census")
    summary={"processed":processed,"improved":len(rows),"complete":tally["complete"],
             "partial":tally["partial"],"complete_total":6948+tally["complete"],
             "remaining":2725-tally["complete"],"pau_complete":7223+pau["additional_complete"],"pau_total":7382}
    a.output.mkdir(parents=True,exist_ok=False)
    (a.output/"display-exceptions.json").write_text(json.dumps({"schema":"scrinium-display-exceptions-v1","rows":rows},ensure_ascii=False)+"\n",encoding="utf-8")
    (a.output/"summary.json").write_text(json.dumps(summary)+"\n",encoding="utf-8")
    print("OVERLAY_SUMMARY "+json.dumps(summary,separators=(",",":")))

if __name__=="__main__": main()
