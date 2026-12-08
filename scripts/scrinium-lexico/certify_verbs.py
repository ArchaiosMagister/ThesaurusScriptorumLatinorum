#!/usr/bin/env python3
"""Deterministic, conservative certification of the audit registry, not production."""
import argparse
import collections
import hashlib
import json
import pathlib
import re
import unicodedata as ud
from crosscheck_verbs import (
    MODELS, DEPONENTS, IDENTITY_BLOCKERS, gaffiot_index, header_variants,
    explicitly_nonverbal, lemma, norm, quantity_ok, DEP_END, expand,
)
from crosscheck_lewis_short import load_ls, ls_parts, nonverb

RULE_VERSION = 1
RULES = {"all-four", "gaffiot-collatinus-prinparlat", "gaffiot-collatinus-ls"}
CONJ = {"1":"1ª","2":"2ª","3":"3ª","mx":"mx.","4":"4ª"}
MARKS = {"\u0304":"long","\u0306":"short"}
BLOCKERS = IDENTITY_BLOCKERS | {"irregular-model","gaffiot-homograph-unresolved",
                               "gaffiot-periphrastic-discrepancy"}

def graphemes(text):
    """Align spelling and only the explicitly marked quantities. Reject other marks."""
    result = []
    for c in ud.normalize("NFD", str(text).lower()):
        if ud.combining(c):
            if not result or c not in MARKS or result[-1][0] not in "aeiouy":
                return None
            result[-1][1].add(MARKS[c])
        else:
            c = {"v":"u","j":"i","æ":"ae","œ":"oe"}.get(c,c)
            if not re.fullmatch("[a-z]+",c):
                return None
            result.extend([v,set()] for v in c)
    return result or None

def exact_suffix(form, token, head, minimum=2, quantities=True):
    """Expand only a dictionary suffix of an actual full form, anchored in the lemma."""
    f,t = graphemes(form),graphemes(token)
    if f is None or t is None or len(t)<minimum or len(t)>len(f):
        return False
    prefix = "".join(x[0] for x in f[:-len(t)])
    if not norm(head).startswith(prefix):
        return False
    for (a,aq),(b,bq) in zip(f[-len(t):],t):
        if a!=b or quantities and bq and aq!=bq:
            return False
    return True

def choose_form(row, code, target):
    matches = [f for f in row["forms"].get(code,[]) if graphemes(f) and norm(f)==target]
    return matches[0] if len(matches)==1 else None

def assess(row, prior, ls_result, gi, id_counts, multiplicity, ls_index):
    """Return one compact accepted record or a precise exclusion reason."""
    h, model, key = lemma(row["head"]), row["model"], row["key"]
    def reject(reason):
        return None,reason
    if model not in MODELS and model not in DEPONENTS:
        return reject("special-model")
    if set(row["flags"]) & BLOCKERS or multiplicity[h]!=1:
        return reject("identity-or-restricted")
    if prior.get("state") not in {"three-source-candidate","two-source-gaffiot-candidate"}:
        return reject("screening-"+prior["state"])
    if prior.get("collatinus_disagreement_fields") or ls_result.get("mismatch_fields") or ls_result["state"]=="gaffiot-preserved-ls-differs":
        return reject("source-disagreement")
    entries=gi.get(h,[])
    parsed=[(g,header_variants(g)) for g in entries]
    verbal=[(g,v) for g,v in parsed if v is not None]
    if len(verbal)!=1 or any(v is None and not explicitly_nonverbal(g) for g,v in parsed):
        return reject("gaffiot-identity-or-header")
    g,header=verbal[0]
    if id_counts[g["id"]]!=1 or g["id"]!=prior.get("gaffiot_id"):
        return reject("gaffiot-id")
    dep=model in DEPONENTS
    peri=header["kind"]=="periphrastic"
    if dep!=peri or ("periphrastic-source" in row["flags"] and not peri):
        # Semideponents remain explicitly reviewed; do not infer them from a regular model.
        return reject("special-layout")
    if not header["perfect"] or (not peri and not header["supine"]):
        return reject("incomplete-explicit-header")
    conj=CONJ[(DEPONENTS if dep else MODELS)[model]]
    if dep:
        if not ud.normalize("NFC",header["inf"]).endswith(DEP_END[DEPONENTS[model]]):
            return reject("gaffiot-conjugation")
    elif not quantity_ok(header["inf"],model):
        return reject("gaffiot-conjugation")
    c=prior.get("candidate",{})
    if not c.get("infinitive") or not c.get("perfect") or (not peri and not c.get("supine")):
        return reject("incomplete-candidate")
    if peri!=c["perfect"].endswith(" sum"):
        return reject("candidate-layout")
    present=choose_form(row,"121",h)
    infinitive=choose_form(row,"187",c["infinitive"])
    perfect=choose_form(row,"375" if peri else "139",c["perfect"].removesuffix(" sum"))
    supine=None if peri else choose_form(row,"265",c["supine"])
    if not present or not infinitive or not perfect or (not peri and not supine):
        return reject("motor-form-not-unique")
    # Validate all explicit alternatives, in dictionary order, without silently
    # selecting a different spelling or an unmatched quantity.
    alternatives=prior.get("perfect_variants",[c["perfect"]])
    if not alternatives or alternatives[0]!=c["perfect"] or len(alternatives)!=len(header["perfect"]):
        return reject("variant-order-or-count")
    perf_forms=[]
    for token,target in zip(header["perfect"],alternatives):
        f=choose_form(row,"375" if peri else "139",target.removesuffix(" sum"))
        if not f or not exact_suffix(f,token,h,3 if peri else 2):
            return reject("perfect-quantity-or-expansion")
        candidates=[x for x in row["forms"].get("375" if peri else "139",[]) if exact_suffix(x,token,h,3 if peri else 2,False)]
        if len(candidates)!=1:
            return reject("perfect-ambiguous-expansion")
        perf_forms.append(f)
    if not exact_suffix(infinitive,header["inf"],h,1 if dep else 2):
        return reject("infinitive-quantity-or-expansion")
    if not peri and (not exact_suffix(supine,header["supine"],h,3) or
        len([x for x in row["forms"].get("265",[]) if exact_suffix(x,header["supine"],h,3,False)])!=1):
        return reject("supine-quantity-or-expansion")
    pp=prior["state"]=="three-source-candidate" and bool(prior.get("prinparlat_matches"))
    # Recheck parseable L&S entries against the actual, quantified motor forms.
    # An unparsed entry is not confirmation. A disagreement is never silently ignored.
    ls_ok=False
    ls_id=None
    if not dep:
        entries_ls=ls_index.get(h,[])
        parsed_ls=[(e,ls_parts(e,model)) for e in entries_ls]
        verbal_ls=[(e,p) for e,p in parsed_ls if p is not None]
        if len(verbal_ls)==1 and all(p is not None or nonverb(e) for e,p in parsed_ls):
            e,parts=verbal_ls[0]
            if parts["perfect"] and not any(exact_suffix(f,parts["perfect"],h,2) for f in perf_forms):
                return reject("ls-perfect-quantity-or-expansion")
            if parts["supine"] and not exact_suffix(supine,parts["supine"],h,3):
                return reject("ls-supine-quantity-or-expansion")
            ls_ok=bool(parts["perfect"] and parts["supine"] and ls_result["state"]=="ls-confirms-complete")
            if ls_ok:
                ls_id=e["id"]
    if not pp and not ls_ok:
        return reject("no-independent-complete-corroboration")
    rule="all-four" if pp and ls_ok else "gaffiot-collatinus-prinparlat" if pp else "gaffiot-collatinus-ls"
    # All published forms below are from Collatinus, never from PrinParLat.
    # No inferred missing principal part or invented absence.
    return [key,model,row["line"],row["uid"],g["id"],conj,"periphrastic" if peri else "active",
            present,perfect+(" sum" if peri else ""),supine,rule,ls_id],None

def exact_map(rows):
    out={r["key"]:r for r in rows}
    if len(out)!=len(rows):
        raise ValueError("Duplicate audit key")
    return out

def run(records,cross,ls,gaffiot,ls_index,manual,queue):
    cm,lm=exact_map(cross),exact_map(ls)
    if set(cm)!=set(lm) or set(cm)!=set(exact_map(records)) or set(manual)-set(cm):
        raise ValueError("Matrices or manual registry do not match")
    q=exact_map(queue)
    if set(q)-set(cm):
        raise ValueError("Corpus queue does not match")
    mult=collections.Counter(lemma(r["head"]) for r in records)
    ids=collections.Counter(g["id"] for g in gaffiot)
    gi=gaffiot_index(gaffiot)
    accepted,exceptions=[],[]
    rules=collections.Counter()
    rejected=collections.Counter()
    holdout={"eligible":0,"same_plain":0,"same_quantified":0,"differences":[]}
    for r in records:
        k=r["key"]
        c=cm[k]
        if (c["uid"],c["model"],c["line"])!=(r["uid"],r["model"],r["line"]):
            raise ValueError("Crosscheck identity mismatch: "+k)
        result,reason=assess(r,c,lm[k],gi,ids,mult,ls_index)
        if k in manual:
            m=manual[k]
            if (m["key"],m["uid"],m["model"],m["sourceLine"])!=(k,r["uid"],r["model"],r["line"]):
                raise ValueError("Manual identity mismatch: "+k)
            if result:
                holdout["eligible"]+=1
                forms=[m["parts"][p].get("form") for p in ("present","perfect","supine")]
                same=(m["gaffiotId"]==result[4] and m["conjugation"]==result[5] and m["kind"]==result[6])
                plain=same and [norm(f) if f is not None else None for f in forms]==[norm(f) if f is not None else None for f in result[7:10]]
                if plain:
                    holdout["same_plain"]+=1
                    if forms==result[7:10]:
                        holdout["same_quantified"]+=1
                else:
                    holdout["differences"].append(k)
            continue
        if result:
            accepted.append(result)
            rules[result[10]]+=1
        else:
            rejected[reason]+=1
            qq=q.get(k,{})
            exceptions.append({"key":k,"uid":r["uid"],"model":r["model"],"sourceLine":r["line"],
                               "reason":reason,"unique":qq.get("unique",0),"possible":qq.get("possible",0)})
    accepted.sort(key=lambda r:r[0])
    exceptions.sort(key=lambda r:(-r["unique"],-r["possible"],r["key"]))
    if len(records)!=len(manual)+len(accepted)+len(exceptions):
        raise ValueError("Incomplete partition")
    coverage=lambda keys:sum(q.get(k,{}).get("unique",0) for k in keys)
    pau_count=lambda keys:sum(k in q for k in keys)
    accepted_keys=[r[0] for r in accepted]
    summary={"status":"rule-certified-audit-only","rule_version":RULE_VERSION,
             "lexical_identities":len(records),"manual_preserved":len(manual),"new_auto":len(accepted),
             "pending":len(exceptions),"rules":dict(rules),"pending_reasons":dict(rejected),
             "holdout":holdout,
             "pau":{"identities":len(q),"manual_identities":pau_count(manual),"auto_identities":pau_count(accepted_keys),
                    "unique_total":coverage(q),"unique_manual":coverage(manual),"unique_auto":coverage(accepted_keys)},
             "top_pending":[{k:r[k] for k in ("key","reason","unique","possible")} for r in exceptions[:40]]}
    return accepted,exceptions,summary

def main():
    p=argparse.ArgumentParser(description=__doc__)
    for name in ("records","cross","ls","gaffiot","ls_xml","manual","queue","output"):
        p.add_argument(name,type=pathlib.Path)
    args=p.parse_args()
    lines=lambda path:[json.loads(s) for s in path.read_text(encoding="utf-8").splitlines() if s]
    records=lines(args.records)
    if len(records)!=9673:
        raise ValueError("Unexpected lexical census")
    gaffiot=json.loads(args.gaffiot.read_text(encoding="utf-8"))
    manual=json.loads(args.manual.read_text(encoding="utf-8"))["records"]
    index=load_ls(args.ls_xml,{lemma(r["head"]) for r in records})
    rows,pending,summary=run(records,lines(args.cross),lines(args.ls),gaffiot,index,manual,lines(args.queue))
    registry={"schema":"scrinium-auto-verbs-v1","ruleVersion":RULE_VERSION,
              "manualSha256":hashlib.sha256(args.manual.read_bytes()).hexdigest(),"rows":rows}
    args.output.mkdir(parents=True,exist_ok=False)
    (args.output/"registry.json").write_text(json.dumps(registry,ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8")
    (args.output/"pending.jsonl").write_text("".join(json.dumps(r,ensure_ascii=False)+"\n" for r in pending),encoding="utf-8")
    (args.output/"summary.json").write_text(json.dumps(summary,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    # Holdout discrepancies are not silently incorporated. Existing manual choices
    # stay authoritative; do not call the automated snapshot validated if they differ.
    print("AUTO_SUMMARY "+json.dumps(summary,ensure_ascii=False,separators=(",",":")))
    if summary["holdout"]["differences"]:
        raise ValueError("Automated rule disagrees with manually reviewed holdout")
    print("AUTO_META "+json.dumps({k:v for k,v in registry.items() if k!="rows"},separators=(",",":")))
    for r in rows:
        print("AUTO_RECORD "+json.dumps(r,ensure_ascii=False,separators=(",",":")))
    print("AUTO_COUNT "+str(len(rows)))

if __name__=="__main__":
    main()
