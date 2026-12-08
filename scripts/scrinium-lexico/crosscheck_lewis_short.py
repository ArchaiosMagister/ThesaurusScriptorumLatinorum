#!/usr/bin/env python3
"""Independent, conservative Lewis & Short contrast. Never edits production."""
import argparse
import collections
import json
import pathlib
import re
from html.parser import HTMLParser
from crosscheck_verbs import MODELS, CELLS, CODES, lemma, norm, word, expand, quantity_ok, read_index, IDENTITY_BLOCKERS

class LexicalHeaders(HTMLParser):
    """Streaming TEI header extraction. Does not load the external DTD."""
    def __init__(self, targets):
        super().__init__(convert_charrefs=True)
        self.targets=targets
        self.index=collections.defaultdict(list)
        self.entry=None
        self.capture=None
        self.parts=[]
        self.invalid=False
        self.stopped=False

    def handle_starttag(self,tag,attrs):
        if tag=="entryfree":
            self.entry=None
            self.capture=None
            self.stopped=False
            a=dict(attrs)
            h=lemma(a.get("key","")).replace("-","")
            if h in self.targets:
                self.entry={"id":a.get("id",""),"head":h,"orth":[],"itype":[],"pos":[],"gen":[]}
            return
        if self.entry is None or self.stopped:
            return
        if self.capture:
            self.invalid=True
            return
        if tag in {"sense","cit","etym","bibl","quote","trans"}:
            self.stopped=True
            return
        if tag in {"orth","itype","pos","gen"}:
            self.capture=tag
            self.parts=[]
            self.invalid=False

    def handle_data(self,data):
        if self.capture:
            self.parts.append(data)

    def handle_endtag(self,tag):
        if self.entry is None:
            return
        if tag=="entryfree":
            e=self.entry
            # A normalized key alone is insufficient to identify an entry.
            if e["orth"] and lemma(e["orth"][0]).replace("-","")==e["head"]:
                self.index[e["head"]].append(e)
            self.entry=None
            self.capture=None
            return
        if tag==self.capture:
            if not self.invalid:
                self.entry[tag].append("".join(self.parts).strip())
            self.capture=None
            self.parts=[]

def load_ls(path,targets):
    parser=LexicalHeaders(targets)
    with pathlib.Path(path).open(encoding="utf-8") as f:
        for line in f:
            parser.feed(line)
    parser.close()
    return parser.index

def nonverb(e):
    return bool(e["gen"]) or any(re.search(r"\b(?:adj|adv|prep|subst|pron)\.",x,re.I) for x in e["pos"])

def ls_parts(e,model):
    if nonverb(e) or len(e["itype"])!=1 or len(e["orth"])!=1:
        return None
    if e["pos"] and not any(re.search(r"\bv\.",x,re.I) for x in e["pos"]):
        return None
    parts=[p.strip().rstrip(".") for p in e["itype"][0].strip().rstrip(",").split(",")]
    if not parts:
        return None
    conj=parts[-1]
    numeric=conj in {"1","2","3","4"}
    expected="3" if MODELS[model]=="mx" else MODELS[model]
    if numeric:
        if conj!=expected:
            return None
        parts.pop()
    elif word(conj) and norm(conj).endswith("re") and quantity_ok(conj,model):
        parts.pop()
    else:
        return None
    if numeric and parts and word(parts[-1]) and norm(parts[-1]).endswith("re"):
        if not quantity_ok(parts.pop(),model):
            return None
    if len(parts)>2 or any(not word(x) for x in parts):
        return None
    perfect=parts[0] if parts else None
    supine=parts[1] if len(parts)==2 else None
    if perfect and not norm(perfect).endswith("i"):
        return None
    if supine and not norm(supine).endswith("um"):
        return None
    return {"perfect":perfect,"supine":supine}

def contrast(row,base,ls,pp,multiplicity):
    key=row["key"]
    h=lemma(row["head"])
    model=row["model"]
    out={"key":key,"prior_state":base["state"]}
    def result(state,**kw):
        return dict(out,state=state,**kw)
    if model not in MODELS or set(row["flags"]) & (IDENTITY_BLOCKERS | {"periphrastic-source"}) or multiplicity[h]!=1:
        return result("special-or-identity")
    if base.get("layout")=="periphrastic":
        return result("special-or-identity")
    entries=ls.get(h,[])
    if not entries:
        return result("no-ls-entry")
    valid=[(e,ls_parts(e,model)) for e in entries]
    verbal=[(e,x) for e,x in valid if x is not None]
    if len(verbal)!=1 or any(x is None and not nonverb(e) for e,x in valid):
        return result("ls-ambiguous-or-unparsed")
    e,parts=verbal[0]
    out["ls_id"]=e["id"]
    existing=base.get("candidate",{})
    gaffiot_perfects=set(base.get("perfect_variants") or ([existing["perfect"]] if "perfect" in existing else []))
    # The complete Gaffiot result is never changed by Lewis & Short.
    if "perfect" in existing and "supine" in existing:
        checked=[f for f in ("perfect","supine") if parts[f]]
        mismatches=[f for f in checked if not expand(parts[f],gaffiot_perfects if f=="perfect" else {existing[f]},2 if f=="perfect" else 3,h)]
        return result("gaffiot-preserved-ls-differs" if mismatches else
                      "ls-confirms-complete" if len(checked)==2 else
                      "ls-confirms-partial" if checked else "ls-conjugation-only",
                      compared_fields=checked,mismatch_fields=mismatches)
    # Only supplement an unambiguous Gaffiot omission or an absent entry.
    # An ambiguous or unparsed Gaffiot entry is not permission to override it.
    if base["state"] not in {"infinitive-only-candidate","partial-gaffiot-candidate"} and base.get("gaffiot_ids"):
        return result("gaffiot-unresolved-no-override")
    if "perfect" in existing and parts["perfect"] and not expand(parts["perfect"],{existing["perfect"]},2,h):
        if expand(parts["perfect"],gaffiot_perfects,2,h):
            return result("ls-confirms-gaffiot-alternative-no-primary-supplement")
        return result("gaffiot-preserved-ls-differs",mismatch_fields=["perfect"])
    if not parts["perfect"] or not parts["supine"]:
        return result("ls-incomplete-no-absence-inference")
    ci,cp,cs=[{norm(f) for f in row["forms"].get(code,[]) if word(f)} for code in CODES]
    if existing.get("infinitive"):
        ci &= {existing["infinitive"]}
    if len(ci)!=1:
        return result("infinitive-unresolved")
    inf=next(iter(ci))
    pool=pp.get(h,{})
    if len({ids[0] for ids in pool})>1:
        return result("prinparlat-homograph")
    # Require same flexeme for both parts, and actual Collatinus support
    # for the L&S additions. A Gaffiot-supported perfect may differ from
    # Collatinus, but only when independently corroborated by PrinParLat.
    options=list(pool.items()) if pool else [(None,None)]
    candidates=[]
    for ids,cells in options:
        if cells is None:
            pinf,pperf,psup=ci,cp,cs
        else:
            pinf,pperf,psup=(cells.get(c,set()) for c in CELLS)
        if inf not in pinf:
            continue
        perfect=expand(parts["perfect"],pperf,2,h)
        supine=expand(parts["supine"],psup & cs,3,h)
        if "perfect" in existing:
            perfect &= {existing["perfect"]}
        else:
            perfect &= cp
        if len(perfect)==1 and len(supine)==1:
            candidates.append((ids,next(iter(perfect)),next(iter(supine))))
    choices={(p,s) for _,p,s in candidates}
    if len(choices)!=1:
        return result("ls-not-corroborated")
    perfect,supine=next(iter(choices))
    if expand(parts["perfect"],cp,2,h)-{perfect} or expand(parts["supine"],cs,3,h)-{supine}:
        return result("ls-abbreviation-ambiguous")
    return result("ls-supplement-gaffiot-candidate" if base.get("gaffiot_ids") else "ls-no-gaffiot-candidate",
                  candidate={"infinitive":inf,"perfect":perfect,"supine":supine},
                  gaffiot_perfect_preserved="perfect" in existing,
                  prinparlat_confirmed=bool(pool),prinparlat_matches=[list(i) for i,_,_ in candidates if i is not None])

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("records",type=pathlib.Path)
    p.add_argument("crosscheck",type=pathlib.Path)
    p.add_argument("prinparlat",type=pathlib.Path)
    p.add_argument("ls",type=pathlib.Path)
    p.add_argument("output",type=pathlib.Path)
    args=p.parse_args()
    rows=[json.loads(line) for line in args.records.read_text(encoding="utf-8").splitlines() if line]
    checked={r["key"]:r for r in map(json.loads,args.crosscheck.read_text(encoding="utf-8").splitlines())}
    if len(checked)!=len(rows) or any(r["key"] not in checked for r in rows):
        raise ValueError("Audit matrices do not match")
    mult=collections.Counter(lemma(r["head"]) for r in rows)
    ls=load_ls(args.ls,set(mult))
    pp=read_index(args.prinparlat)
    result=[contrast(r,checked[r["key"]],ls,pp,mult) for r in rows]
    summary={
        "status":"lewis-short-contrast-not-certified",
        "records":len(result),
        "ls_head_coverage":sum(lemma(r["head"]) in ls for r in rows),
        "states":dict(collections.Counter(r["state"] for r in result)),
        "previous_discrepancies":[{"key":r["key"],"ls_state":r["state"],"mismatch_fields":r.get("mismatch_fields",[])} for r in result if checked[r["key"]].get("collatinus_disagreement_fields")],
        "supplement_candidates_by_prior_state":dict(collections.Counter(r["prior_state"] for r in result if r["state"]=="ls-supplement-gaffiot-candidate")),
        "supplement_candidates_with_prinparlat":sum(bool(r.get("prinparlat_confirmed")) for r in result if r["state"].startswith("ls-") and "candidate" in r),
    }
    args.output.mkdir(parents=True,exist_ok=False)
    (args.output/"summary.json").write_text(json.dumps(summary,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    (args.output/"records.jsonl").write_text("".join(json.dumps(r,ensure_ascii=False)+"\n" for r in result),encoding="utf-8")
    print(json.dumps(summary,ensure_ascii=False,indent=2))

if __name__=="__main__":
    main()
