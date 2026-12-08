#!/usr/bin/env python3
"""Conservative principal-part crosscheck against explicitly stored WORDS stems.

The fourth part is a lexical stem, not proof of an ancient supine occurrence.
Never certify from conjugation regularity or from a participle alone.
"""
import argparse
import collections
import hashlib
import json
import pathlib
import re
from certify_verbs import BLOCKERS, CONJ, exact_suffix, choose_form, graphemes
from certify_supplements import extended_gaffiot, matching, source_header, unique_source, load_elementary
from crosscheck_verbs import MODELS, DEPONENTS, CELLS, PASSIVE_INF, DEP_END, lemma, norm, quantity_ok, read_index, gaffiot_index, explicitly_nonverbal
from crosscheck_lewis_short import load_ls, nonverb

CLASS={(1,1):"1",(2,1):"2",(3,1):"3",(3,4):"4"}
REGULAR_KINDS={"X","TRANS","INTRANS","DAT","ABL","DEP"}
def words_index(path):
    out=collections.defaultdict(list)
    with pathlib.Path(path).open(encoding="ascii",errors="strict") as f:
        for number,line in enumerate(f,1):
            # DICTLINE.GEN has four 19-column stems, then POS and class.
            if len(line)<100:
                continue
            fields=line[76:100].split()
            if len(fields)!=4 or fields[0]!="V":
                continue
            _,c,v,kind=fields
            if (int(c),int(v)) not in CLASS:
                continue
            stems=tuple(line[i:i+19].strip() for i in (0,19,38,57))
            if not all(re.fullmatch(r"[a-z]+",s) for s in stems[:2]):
                continue
            cls=CLASS[(int(c),int(v))]
            dep=kind=="DEP"
            present=stems[0]+("eo" if cls=="2" else "o")+("r" if dep else "")
            inf=stems[1]+({"1":"ari","2":"eri","3":"i","4":"iri"} if dep else
                           {"1":"are","2":"ere","3":"ere","4":"ire"})[cls]
            if cls=="3" and stems[0].endswith("i") and stems[0]==stems[1]+"i":
                cls="mx"
            # Retain missing/defective fields as blockers, not as defaults.
            out[norm(present)].append((number,cls,kind,stems,norm(inf)))
    return out

def lexical_negative(g):
    # Explicit restrictive remarks are blockers. Mere omission is never absence.
    return bool(re.search(r"(?:sans|pas de|dépourvu de)\s+(?:parfait|supin)|"
                          r"(?:parfait|supin)\s+(?:inusit[ée]|inexist[ae]nt)|"
                          r"d[ée]fectif|impers\.",g["french"],re.I))

def elementary_fourth(e,model,dep):
    """Elementary often cites -us in the fourth slot, not -um.

    A dash explicitly denies a listed part; never infer that it is supplied.
    Treat -us only as corroboration of the stored fourth stem.
    """
    if nonverb(e) or not e["itype"]:
        return None
    chunks=[s.strip().rstrip(".") for s in ",".join(e["itype"]).strip().rstrip(",").split(",")]
    if len(chunks)!=3 or dep:
        return None
    p,f,inf=chunks
    if not norm(inf).endswith("re"):
        return None
    if not (quantity_ok(inf,model) or inf.endswith("ere") and model in {"lego","dico","capio","facio"}):
        return {"conflict":True}
    if p in {"—","–","-"} or f in {"—","–","-"}:
        return {"negative":True}
    if graphemes(p) is None or graphemes(f) is None or not norm(p).endswith("i") or not norm(f).endswith(("us","um")):
        return None
    return {"perfect":p,"fourth":f}

def assess(row,gi,gcounts,mult,pp,ls,elementary,ww):
    h,model,key=lemma(row["head"]),row["model"],row["key"]
    def reject(s): return None,s
    if model not in MODELS and model not in DEPONENTS:
        return reject("special-model")
    if mult[h]!=1 or set(row["flags"]) & BLOCKERS:
        return reject("identity-or-restricted")
    dep=model in DEPONENTS
    if not dep and "periphrastic-source" in row["flags"]:
        return reject("special-layout")
    cls=(DEPONENTS if dep else MODELS)[model]
    entries=gi.get(h,[])
    parsed=[(g,extended_gaffiot(g)) for g in entries]
    verbal=[(g,v) for g,v in parsed if v is not None]
    if len(verbal)!=1 or any(v is None and not explicitly_nonverbal(g) for g,v in parsed):
        return reject("gaffiot-unresolved")
    g,header=verbal[0]
    if gcounts[g["id"]]!=1 or lexical_negative(g):
        return reject("gaffiot-restricted")
    if header["kind"] not in ({"periphrastic","infinitive-only"} if dep else {"active","infinitive-only"}):
        return reject("gaffiot-layout")
    # Keep Gaffiot's explicit conjugation, do not use WORDS to guess it.
    if not (header["inf"].endswith(DEP_END[cls]) if dep else quantity_ok(header["inf"],model)):
        return reject("gaffiot-conjugation")
    present=choose_form(row,"121",h)
    inf=matching(row,"187",header["inf"],h,1 if dep else 2)
    if not present or not inf:
        return reject("motor-identity-or-infinitive")
    matches=[w for w in ww.get(h,[]) if w[1]==cls and w[4]==norm(inf)]
    # Any other stem tuple or restricted kind for the same identity is a blocker.
    # Multiple gloss rows with an identical tuple are harmless.
    if not matches or any(w[2] not in REGULAR_KINDS or (w[2]=="DEP")!=dep for w in matches):
        return reject("words-no-exact-class-or-restricted")
    distinct={w[3] for w in matches}
    if len(distinct)!=1:
        return reject("words-ambiguous-stems")
    stems=next(iter(distinct))
    if not re.fullmatch(r"[a-z]+",stems[3]) or stems[3]=="zzz" or (dep and stems[2]!="zzz") or (not dep and (not re.fullmatch(r"[a-z]+",stems[2]) or stems[2]=="zzz")):
        return reject("words-missing-stem")
    p=choose_form(row,"375" if dep else "139",norm(stems[3]+"us" if dep else stems[2]+"i"))
    s=None if dep else choose_form(row,"265",norm(stems[3]+"um"))
    if not p or not dep and not s:
        return reject("words-motor-disagreement")
    # Do not silently override alternatives or a Gaffiot quantity.
    gp=[matching(row,"375" if dep else "139",t,h,3 if dep else 2) for t in header["perfect"]]
    if gp and (None in gp or p!=gp[0]):
        return reject("gaffiot-perfect-disagreement")
    if header["supine"] and matching(row,"265",header["supine"],h,3)!=s:
        return reject("gaffiot-supine-disagreement")
    # No other explicitly differing motor part may be suppressed by this rule.
    if not gp and len(row["forms"].get("375" if dep else "139",[]))!=1:
        return reject("motor-perfect-variants")
    if not dep and not header["supine"] and len(row["forms"].get("265",[]))!=1:
        return reject("motor-supine-variants")
    pool=pp.get(h,{})
    if len({ids[0] for ids in pool})!=1:
        return reject("prinparlat-identity")
    if not any(norm(inf) in cells.get(PASSIVE_INF if dep else CELLS[0],set()) and
               (norm(p)[:-2]+"um" in cells.get(CELLS[2],set()) if dep else
                norm(p) in cells.get(CELLS[1],set()) and norm(s) in cells.get(CELLS[2],set()))
               for cells in pool.values()):
        return reject("prinparlat-paradigm-not-corroborated")
    # Inspect any unambiguous principal-part headers, including negative
    # entries in the elementary edition. An omitted or unparsed field is not
    # itself corroboration; it also cannot be counted as an explicit conflict.
    source_checks=0
    for label,index in (("ls",ls),("elementary",elementary)):
        e=[e for e in index.get(h,[]) if not nonverb(e)]
        if len(e)>1:
            return reject("external-homograph")
        if not e:
            continue
        entry=e[0]
        if re.search(r"\b(?:no\s+(?:perf|sup)|without\s+(?:perf|sup)|defect)",",".join(entry["itype"]),re.I):
            return reject("external-restricted")
        parsed_source=source_header(entry,model,dep)
        if parsed_source:
            if parsed_source.get("conflict"):
                return reject("external-conjugation-conflict")
            if parsed_source["perfect"] and not any(exact_suffix(p,t,h,3 if dep else 2) for t in parsed_source["perfect"]):
                return reject("external-perfect-conflict")
            if parsed_source["supine"] and (dep or not exact_suffix(s,parsed_source["supine"],h,3)):
                return reject("external-supine-conflict")
            source_checks+=bool(parsed_source["perfect"] or parsed_source["supine"] or parsed_source["conj"])
        if label=="elementary":
            fourth=elementary_fourth(entry,model,dep)
            if fourth:
                if fourth.get("negative") or fourth.get("conflict"):
                    return reject("elementary-restricted-or-conflict")
                if not exact_suffix(p,fourth["perfect"],h,2):
                    return reject("elementary-perfect-conflict")
                # Compare the lexical fourth stem, not an actual supine claim.
                if not exact_suffix(s[:-2],fourth["fourth"][:-2],h,1):
                    return reject("elementary-fourth-conflict")
                source_checks+=1
    # Require explicit fourth-stem evidence from WORDS even when Gaffiot
    # omits it; distinguish this rule from the full-dictionary-header rules.
    rule="words-explicit-fourth-prinparlat"
    line=min(w[0] for w in matches)
    return [key,model,row["line"],row["uid"],g["id"],CONJ[cls],"periphrastic" if dep else "active",
            present,p+(" sum" if dep else ""),s,rule,"words:"+str(line)],None

def run(records,gaffiot,pp,ls,elementary,ww,manual,baseline,queue):
    gi=gaffiot_index(gaffiot)
    counts=collections.Counter(g["id"] for g in gaffiot)
    mult=collections.Counter(lemma(r["head"]) for r in records)
    q={r["key"]:r for r in queue}
    base={r[0]:r for r in baseline}
    if len(base)!=len(baseline) or set(base)&set(manual):
        raise ValueError("Invalid baseline")
    holdout={"eligible":0,"same":0,"differences":[]}
    proposed=[]
    pending=collections.Counter()
    for r in records:
        k=r["key"]
        result,why=assess(r,gi,counts,mult,pp,ls,elementary,ww)
        if k in base or k in manual:
            if result:
                if k in base:
                    old=base[k][:10]
                else:
                    m=manual[k]
                    old=[k,m["model"],m["sourceLine"],m["uid"],m["gaffiotId"],m["conjugation"],m["kind"],
                         *[m["parts"][p].get("form") for p in ("present","perfect","supine")]]
                holdout["eligible"]+=1
                if result[:10]==old:
                    holdout["same"]+=1
                else:
                    holdout["differences"].append(k)
            continue
        if result:
            proposed.append(result)
        else:
            pending[why]+=1
    # Rule-level validation: preserve the baseline and quarantine the whole
    # class on a known discrepancy, or if the comparison sample is too small.
    accepted=proposed if holdout["eligible"]>=100 and not holdout["differences"] else []
    accepted.sort(key=lambda r:r[0])
    covered=set(manual)|set(base)|{r[0] for r in accepted}
    if len(covered)!=len(manual)+len(base)+len(accepted):
        raise ValueError("Registry overlap")
    coverage=lambda ks:sum(q.get(k,{}).get("unique",0) for k in ks)
    summary={"status":"lexical-fourth-part-audit","baseline":len(base),"manual":len(manual),
             "proposed":len(proposed),"new":len(accepted),"quarantined":len(proposed)-len(accepted),
             "pending":len(records)-len(covered),"holdout":holdout,"pending_reasons":dict(pending),
             "words_head_coverage":sum(lemma(r["head"]) in ww for r in records),
             "pau":{"identities_new":sum(r[0] in q for r in accepted),"unique_new":coverage(r[0] for r in accepted),
                    "unique_total_covered":coverage(covered),"unique_total":coverage(q)}}
    return accepted,summary

def main():
    p=argparse.ArgumentParser(description=__doc__)
    for name in ("records","gaffiot","prinparlat","ls","elementary","words","manual","baseline","queue","output"):
        p.add_argument(name,type=pathlib.Path)
    a=p.parse_args()
    lines=lambda path:[json.loads(s) for s in path.read_text(encoding="utf-8").splitlines() if s]
    records=lines(a.records)
    if len(records)!=9673 or len({r["key"] for r in records})!=9673:
        raise ValueError("Unexpected lexical census")
    baseline=json.loads(a.baseline.read_text(encoding="utf-8"))
    manual=json.loads(a.manual.read_text(encoding="utf-8"))["records"]
    if baseline["manualSha256"]!=hashlib.sha256(a.manual.read_bytes()).hexdigest():
        raise ValueError("Stale baseline")
    targets={lemma(r["head"]) for r in records}
    rows,summary=run(records,json.loads(a.gaffiot.read_text(encoding="utf-8")),read_index(a.prinparlat),
                     load_ls(a.ls,targets),load_elementary(a.elementary,targets),words_index(a.words),manual,baseline["rows"],lines(a.queue))
    registry={"schema":"scrinium-auto-verbs-words-v1","ruleVersion":1,"manualSha256":baseline["manualSha256"],
              "baselineSha256":hashlib.sha256(a.baseline.read_bytes()).hexdigest(),"rows":rows}
    a.output.mkdir(parents=True,exist_ok=False)
    (a.output/"registry.json").write_text(json.dumps(registry,ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8")
    (a.output/"combined.json").write_text(json.dumps(dict(baseline,rows=sorted(baseline["rows"]+rows,key=lambda r:r[0])),ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8")
    (a.output/"summary.json").write_text(json.dumps(summary,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    print("WORDS_SUMMARY "+json.dumps(summary,ensure_ascii=False,separators=(",",":")))
    print("WORDS_META "+json.dumps({k:v for k,v in registry.items() if k!="rows"},separators=(",",":")))
    for r in rows:
        print("WORDS_RECORD "+json.dumps(r,ensure_ascii=False,separators=(",",":")))
    print("WORDS_COUNT "+str(len(rows)))

if __name__=="__main__":
    main()
