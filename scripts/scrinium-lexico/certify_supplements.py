#!/usr/bin/env python3
"""Second, additive audit pass. Never replace the first snapshot or manual decisions."""
import argparse
import collections
import hashlib
import json
import pathlib
import re
import unicodedata as ud
from certify_verbs import exact_suffix, choose_form, graphemes, BLOCKERS, CONJ
from crosscheck_verbs import (
    MODELS, DEPONENTS, CELLS, PASSIVE_INF, DEP_END, lemma, norm,
    gaffiot_index, explicitly_nonverbal, header_variants, quantity_ok, read_index
)
from crosscheck_lewis_short import load_ls, nonverb, LexicalHeaders
from html import unescape


class ElementaryHeaders(LexicalHeaders):
    """The P4 elementary edition uses entry, not entryFree, and named entities."""
    def __init__(self, targets):
        super().__init__(targets)
        self.convert_charrefs=False

    def handle_starttag(self,tag,attrs):
        super().handle_starttag("entryfree" if tag=="entry" else tag,attrs)

    def handle_endtag(self,tag):
        super().handle_endtag("entryfree" if tag=="entry" else tag)

    def handle_entityref(self,name):
        if not self.capture:
            return
        m=re.fullmatch(r"([AEIOUYaeiouy])(macr|breve|brev)",name)
        if m:
            self.handle_data(ud.normalize("NFC",m[1]+("\u0304" if m[2]=="macr" else "\u0306")))
        else:
            self.handle_data(unescape("&"+name+";"))

    def handle_charref(self,name):
        if self.capture:
            self.handle_data(unescape("&#"+name+";"))

def load_elementary(path,targets):
    parser=ElementaryHeaders(targets)
    with pathlib.Path(path).open(encoding="utf-8") as f:
        for line in f:
            parser.feed(line)
    parser.close()
    if not parser.index:
        raise ValueError("Elementary dictionary has no matched lexical headers")
    return parser.index

def extended_gaffiot(g):
    """Allow a leading parenthesized orthographic variant, not a cross-reference."""
    h=header_variants(g)
    if h is not None:
        return h
    m=re.match(r"^\s*\\es\{\(([\w\u0304\u0306]+)\),?\}\s*(?:,\s*)?(?=\\des\{)",g["french"])
    if not m or graphemes(m[1]) is None:
        return None
    return header_variants(dict(g,french=g["french"][m.end():]))

def source_header(e,model,dep):
    """Read only positionally unambiguous principal parts from TEI header cells."""
    if nonverb(e) or not e["orth"] or not e["itype"]:
        return None
    if e["pos"] and not any(re.search(r"\bv\.",p,re.I) for p in e["pos"]):
        return None
    # Variant orthographies are permitted only when the first is the exact head.
    if lemma(e["orth"][0]).replace("-","")!=e["head"]:
        return None
    chunks=[s.strip().rstrip(".") for s in ",".join(e["itype"]).strip().rstrip(",").split(",")]
    if not chunks or any(not s for s in chunks):
        return None
    expected=(DEPONENTS if dep else MODELS)[model]
    expected="3" if expected=="mx" else expected
    conj=False
    if chunks[-1] in {"1","2","3","4"}:
        if chunks.pop()!=expected:
            return {"conflict":True}
        conj=True
    if chunks:
        end=chunks[-1]
        isinf=(dep and graphemes(end) is not None and end.endswith(DEP_END[DEPONENTS[model]])) or (not dep and quantity_ok(end,model))
        # A deponent perfect in -ī cannot be mistaken for an infinitive:
        # only consume a deponent infinitive following an explicit participle.
        if isinf and (not dep or len(chunks)>1):
            chunks.pop()
            conj=True
    if not chunks:
        return {"conj":conj,"perfect":[],"supine":None}
    if len(chunks)>(1 if dep else 2):
        return None
    p=chunks[0]
    if dep:
        # A bare -us participle is insufficient without an explicit deponent
        # model marker in the source or a stated sum.
        if not (p.endswith(" sum") or any(re.search(r"\bdep\.",x,re.I) for x in e["pos"])):
            return None
        p=p.removesuffix(" sum")
    perfect=re.split(r"\s+(?:or|and)\s+",p)
    if not perfect or any(graphemes(f) is None or not norm(f).endswith("us" if dep else "i") for f in perfect):
        return None
    sup=chunks[1] if len(chunks)==2 else None
    if sup is not None and (graphemes(sup) is None or not norm(sup).endswith("um")):
        return None
    return {"conj":conj,"perfect":perfect,"supine":sup}

def unique_source(entries,model,dep):
    parsed=[(e,source_header(e,model,dep)) for e in entries if not nonverb(e)]
    if len(parsed)==1 and parsed[0][1] is not None:
        return parsed[0]
    return None

def matching(row,code,token,h,minimum):
    choices=[f for f in row["forms"].get(code,[]) if exact_suffix(f,token,h,minimum,False)]
    if len(choices)!=1 or not exact_suffix(choices[0],token,h,minimum):
        return None
    return choices[0]

def assess(row,gi,counts,mult,pp,ls,elementary):
    h,model,key=lemma(row["head"]),row["model"],row["key"]
    def reject(why): return None,why
    if model not in MODELS and model not in DEPONENTS:
        return reject("special-model")
    if mult[h]!=1 or set(row["flags"]) & BLOCKERS:
        return reject("identity-or-restricted")
    dep=model in DEPONENTS
    if "periphrastic-source" in row["flags"] and not dep:
        return reject("special-layout")
    entries=gi.get(h,[])
    parsed=[(g,extended_gaffiot(g)) for g in entries]
    verbal=[(g,v) for g,v in parsed if v is not None]
    if len(verbal)!=1 or any(v is None and not explicitly_nonverbal(g) for g,v in parsed):
        return reject("gaffiot-unresolved")
    g,header=verbal[0]
    if counts[g["id"]]!=1:
        return reject("gaffiot-duplicate-id")
    if header["kind"] not in ({"periphrastic","infinitive-only"} if dep else {"active","infinitive-only"}):
        return reject("gaffiot-layout")
    sources=[]
    for label,index in (("ls",ls),("elementary",elementary)):
        match=unique_source(index.get(h,[]),model,dep)
        if match:
            e,parts=match
            if parts.get("conflict"):
                return reject("external-conjugation-conflict")
            sources.append((label,e,parts))
    # If Gaffiot leaves the conjugation vowel unmarked, require an explicit
    # external conjugation marker; never override a conflicting marked vowel.
    inf_token=header["inf"]
    g_conj=inf_token.endswith(DEP_END[DEPONENTS[model]]) if dep else quantity_ok(inf_token,model)
    if not g_conj:
        if dep or not any(p["conj"] for _,_,p in sources):
            return reject("gaffiot-conjugation-unconfirmed")
    present=choose_form(row,"121",h)
    inf=matching(row,"187",inf_token,h,1 if dep else 2)
    if not present or not inf:
        return reject("motor-identity-or-infinitive")
    # Require the correct, explicitly quantified motor infinitive too.
    if dep:
        if not inf.endswith(DEP_END[DEPONENTS[model]]):
            return reject("motor-conjugation")
    elif not quantity_ok(inf,model):
        return reject("motor-conjugation")
    code="375" if dep else "139"
    minimum=3 if dep else 2
    g_perfect=[matching(row,code,t,h,minimum) for t in header["perfect"]]
    if any(f is None for f in g_perfect):
        return reject("gaffiot-perfect-unresolved")
    g_sup=matching(row,"265",header["supine"],h,3) if header["supine"] else None
    if header["supine"] and not g_sup:
        return reject("gaffiot-supine-unresolved")
    primary=g_perfect[0] if g_perfect else None
    supine=g_sup
    supplying=[]
    # Explicit dictionary alternatives are resolved individually. The first
    # Gaffiot alternative has priority; external sources may only supplement.
    for label,e,p in sources:
        forms=[matching(row,code,t,h,minimum) for t in p["perfect"]]
        if any(f is None for f in forms):
            return reject("external-perfect-unresolved")
        s=matching(row,"265",p["supine"],h,3) if p["supine"] else None
        if p["supine"] and not s:
            return reject("external-supine-unresolved")
        if forms:
            if g_perfect:
                if not set(forms)&set(g_perfect):
                    return reject("gaffiot-perfect-conflict")
            elif primary and primary!=forms[0]:
                return reject("external-perfect-order-conflict")
            else:
                primary=forms[0]
        if s:
            if supine and s!=supine:
                return reject("external-supine-conflict")
            supine=s
        if forms or s:
            supplying.append((label,e,p,forms,s))
    if not primary or (not dep and not supine):
        return reject("explicit-principal-parts-incomplete")
    # For omitted parts, insist on an explicit complete supplementary header.
    # This avoids making a paradigm by combining unrelated incomplete entries.
    if not g_perfect or (not dep and not g_sup):
        complete=[(label,e) for label,e,p,forms,s in supplying
                  if primary in forms and (dep or s==supine)]
        if not complete:
            return reject("no-single-complete-supplement")
        rule="supplement-"+complete[0][0]+"-prinparlat"
        source_id=complete[0][0]+":"+complete[0][1]["id"]
    else:
        rule="expanded-gaffiot-prinparlat"
        source_id=None
    pool=pp.get(h,{})
    if len({ids[0] for ids in pool})!=1:
        return reject("prinparlat-identity")
    # All parts must coexist in one flexeme; no cross-flexeme products.
    def supported(cells):
        if norm(inf) not in cells.get(PASSIVE_INF if dep else CELLS[0],set()):
            return False
        neuters=cells.get(CELLS[2],set())
        if dep:
            return norm(primary)[:-2]+"um" in neuters
        return norm(primary) in cells.get(CELLS[1],set()) and norm(supine) in neuters
    if not any(supported(cells) for cells in pool.values()):
        return reject("prinparlat-paradigm-not-corroborated")
    if any(not any((norm(f)[:-2]+"um" in cells.get(CELLS[2],set()) if dep else norm(f) in cells.get(CELLS[1],set())) and
                       norm(inf) in cells.get(PASSIVE_INF if dep else CELLS[0],set()) and
                       (dep or norm(supine) in cells.get(CELLS[2],set()))
                       for cells in pool.values()) for f in g_perfect):
        return reject("gaffiot-alternative-not-corroborated")
    conj=CONJ[(DEPONENTS if dep else MODELS)[model]]
    return [key,model,row["line"],row["uid"],g["id"],conj,"periphrastic" if dep else "active",
            present,primary+(" sum" if dep else ""),supine,rule,source_id],None

def run(records,gaffiot,pp,ls,elementary,manual,baseline,queue):
    q={r["key"]:r for r in queue}
    gi=gaffiot_index(gaffiot)
    counts=collections.Counter(g["id"] for g in gaffiot)
    mult=collections.Counter(lemma(r["head"]) for r in records)
    base={r[0]:r for r in baseline}
    if len(base)!=len(baseline) or set(base)&set(manual):
        raise ValueError("Invalid baseline")
    holdout=collections.defaultdict(lambda:{"eligible":0,"same":0,"differences":[]})
    pending=collections.Counter()
    proposed=[]
    for r in records:
        k=r["key"]
        result,reason=assess(r,gi,counts,mult,pp,ls,elementary)
        if k in base or k in manual:
            if result:
                if k in base:
                    old=base[k]
                    expected=old[:10]
                else:
                    m=manual[k]
                    expected=[k,m["model"],m["sourceLine"],m["uid"],m["gaffiotId"],m["conjugation"],m["kind"],
                              *[m["parts"][p].get("form") for p in ("present","perfect","supine")]]
                score=holdout[result[10]]
                score["eligible"]+=1
                if result[:10]==expected:
                    score["same"]+=1
                else:
                    score["differences"].append(k)
            continue
        if result:
            proposed.append(result)
        else:
            pending[reason]+=1
    # A failed holdout quarantines an entire rule, not just its failing sample.
    # Require a nonempty holdout for every rule before promoting its output.
    blocked={r for r in {p[10] for p in proposed} if not holdout[r]["eligible"] or holdout[r]["differences"]}
    accepted=[r for r in proposed if r[10] not in blocked]
    quarantine=[r for r in proposed if r[10] in blocked]
    pending["rule-quarantined"]=len(quarantine)
    accepted.sort(key=lambda r:r[0])
    all_keys={r["key"] for r in records}
    covered=set(manual)|set(base)|{r[0] for r in accepted}
    if not covered<=all_keys or len(covered)!=len(manual)+len(base)+len(accepted):
        raise ValueError("Invalid additive partition")
    coverage=lambda keys:sum(q.get(k,{}).get("unique",0) for k in keys)
    summary={"status":"additive-rule-audit","baseline":len(base),"manual":len(manual),"new":len(accepted),
             "proposed":len(proposed),"quarantined":len(quarantine),"pending":len(all_keys-covered),
             "rules":dict(collections.Counter(r[10] for r in accepted)),
             "blocked_rules":sorted(blocked),"holdout":dict(holdout),"pending_reasons":dict(pending),
             "elementary_head_coverage":sum(lemma(r["head"]) in elementary for r in records),
             "pau":{"identities_new":sum(r[0] in q for r in accepted),"unique_new":coverage(r[0] for r in accepted),
                    "unique_total_covered":coverage(covered),"unique_total":coverage(q)}}
    return accepted,summary

def main():
    p=argparse.ArgumentParser(description=__doc__)
    for name in ("records","gaffiot","prinparlat","ls","elementary","manual","baseline","queue","output"):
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
                     load_ls(a.ls,targets),load_elementary(a.elementary,targets),manual,baseline["rows"],lines(a.queue))
    addition={"schema":"scrinium-auto-verbs-supplement-v1","ruleVersion":1,
              "manualSha256":baseline["manualSha256"],
              "baselineSha256":hashlib.sha256(a.baseline.read_bytes()).hexdigest(),"rows":rows}
    a.output.mkdir(parents=True,exist_ok=False)
    (a.output/"registry.json").write_text(json.dumps(addition,ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8")
    (a.output/"combined.json").write_text(json.dumps(dict(baseline,rows=sorted(baseline["rows"]+rows,key=lambda r:r[0])),ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8")
    (a.output/"summary.json").write_text(json.dumps(summary,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    print("SUPPLEMENT_SUMMARY "+json.dumps(summary,ensure_ascii=False,separators=(",",":")))
    print("SUPPLEMENT_META "+json.dumps({k:v for k,v in addition.items() if k!="rows"},separators=(",",":")))
    for r in rows:
        print("SUPPLEMENT_RECORD "+json.dumps(r,ensure_ascii=False,separators=(",",":")))
    print("SUPPLEMENT_COUNT "+str(len(rows)))

if __name__=="__main__":
    main()
