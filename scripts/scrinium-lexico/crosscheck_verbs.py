#!/usr/bin/env python3
"""Second independent screening. No production writes or automatic certification."""
import argparse
import collections
import csv
import json
import pathlib
import re
import unicodedata

MODELS = {"amo":"1", "moneo":"2", "lego":"3", "dico":"3",
          "capio":"mx", "facio":"mx", "audio":"4", "scio":"4", "do":"1"}
CELLS = ("prs.act.inf", "prf.act.ind.1.sg", "prf.pass.ptcp.nom.n.sg")
PASSIVE_INF = "prs.pass.inf"
ALL_CELLS = CELLS + (PASSIVE_INF,)
CODES = ("187", "139", "265")
FIELDS = ("infinitive", "perfect", "supine")
INF_END = {"1":"āre", "2":"ēre", "3":"ĕre", "mx":"ĕre", "4":"īre"}

def norm(s):
    s = str(s).lower().replace("æ","ae").replace("œ","oe").replace("v","u").replace("j","i")
    return "".join(c for c in unicodedata.normalize("NFD", s) if not unicodedata.combining(c))

def lemma(s):
    # Numbered homographs are grouped, never equated by their number across sources.
    return norm(re.sub(r"^\d+\s+|\d+$", "", str(s).strip()))

def word(s):
    return bool(re.fullmatch(r"[a-z]+", norm(s)))

def read_index(directory):
    directory = pathlib.Path(directory)
    with (directory/"lexemes.csv").open(encoding="utf-8-sig", newline="") as f:
        lexemes = {r["lexeme_id"]:r for r in csv.DictReader(f) if r["POS"]=="verb"}
    with (directory/"flexemes.csv").open(encoding="utf-8-sig", newline="") as f:
        flexemes = {r["flexeme_id"]:r for r in csv.DictReader(f)}
    index = collections.defaultdict(dict)
    with (directory/"forms.csv").open(encoding="utf-8-sig", newline="") as f:
        for r in csv.DictReader(f):
            if r["lexeme"] not in lexemes or r["cell"] not in ALL_CELLS:
                continue
            # Paralex allows a single form to be shared by several flexemes.
            # Register the attestation in each explicitly referenced flexeme.
            for flexeme in r["flexeme"].split(";"):
                if flexeme not in flexemes:
                    raise ValueError("Unknown flexeme: "+flexeme)
                h = lemma(lexemes[r["lexeme"]]["label"])
                k = (r["lexeme"],flexeme)
                item = index[h].setdefault(k, {c:set() for c in ALL_CELLS})
                if word(r["orth_form"]):
                    item[r["cell"]].add(norm(r["orth_form"]))
    return index

def gaffiot_index(entries):
    index = collections.defaultdict(list)
    for g in entries:
        index[lemma(g["latin_raw"])].append(g)
    return index

def simple_header(g):
    # Only the unambiguous three-field convention: perfect, supine, infinitive.
    # No guessing when there are alternatives, cross-references, or other markup.
    m = re.match(r"^\s*\\des\{([^{}\\]+)\}(.*)",g["french"],re.S)
    if not m:
        return None
    if re.match(r"^\s*(?:[,;]?\s*\\des\b|(?:ou|et|v\.)\b|\[)",m[2],re.I):
        return None
    parts = [x.strip() for x in m[1].strip().rstrip(",").split(",")]
    if len(parts)!=3 or not all(word(x) for x in parts):
        return None
    p,s,i=parts
    if not norm(p).endswith("i") or not norm(s).endswith("um") or not norm(i).endswith("re"):
        return None
    return (i,p,s)

def quantity_ok(token, model):
    # Distinguish the three quantities rather than treating every -ere alike.
    t=unicodedata.normalize("NFC",token)
    ending=INF_END[MODELS[model]]
    return t.endswith(ending) or t.endswith(ending[:-1]+"ĕ")

def expand(token, forms, minimum, head=None):
    """Match only known full words; never generate a principal part from a suffix."""
    t=norm(token)
    if len(t)<minimum:
        return set()
    return {f for f in forms if f==t or (f.endswith(t) and
            (head is None or head.startswith(f[:-len(t)])))}

def assess(row, gi, pi, multiplicity):
    key=row["key"]
    h=lemma(row["head"])
    out={"key":key,"uid":row["uid"],"model":row["model"],"line":row["line"]}
    g=gi.get(h,[])
    pp=pi.get(h,{})
    out["gaffiot_ids"]=[x["id"] for x in g]
    out["prinparlat_lexeme_count"]=len({x[0] for x in pp})
    out["prinparlat_flexeme_count"]=len(pp)
    def finish(state, reason):
        return dict(out,state=state,reason=reason)
    if row["model"] not in MODELS or set(row["flags"]) & {
        "impersonal","periphrastic-source","defective-or-restricted-source",
        "deponent-model","irregular-model","engine-parity-difference","duplicate-source",
        "generated-present-differs-from-head"
    }:
        return finish("review","special-or-identity")
    if multiplicity[h]!=1 or len(g)>1 or out["prinparlat_lexeme_count"]>1:
        return finish("review","homograph")
    if not g:
        return finish("review","no-gaffiot")
    if not pp:
        return finish("review","no-prinparlat")
    tokens=simple_header(g[0])
    if not tokens:
        return finish("review","gaffiot-header-not-three-unambiguous-parts")
    if not quantity_ok(tokens[0],row["model"]):
        return finish("review","conjugation-not-confirmed")
    c=[{norm(x) for x in row["forms"].get(code,[]) if word(x)} for code in CODES]
    # The infinitive is the independent lexical anchor: no merging flexemes.
    candidates=[]
    for ids, cells in pp.items():
        if not (cells[CELLS[0]] & c[0]):
            continue
        supported=[expand(t,cells[cell],m,h) for t,cell,m in zip(tokens,CELLS,(2,2,3))]
        supported[0] &= c[0]
        if all(len(x)==1 for x in supported):
            candidates.append((ids,tuple(next(iter(x)) for x in supported)))
    choices={x[1] for x in candidates}
    if len(choices)!=1:
        return finish("review","no-unique-complete-gaffiot-prinparlat-paradigm")
    choice=next(iter(choices))
    # A short ending can also support a different form from Collatinus; this is
    # ambiguous rather than a verdict in favor of either analyzer.
    ambiguity=[field for field,t,forms,value,m in zip(FIELDS,tokens,c,choice,(2,2,3))
               if expand(t,forms,m,h)-{value}]
    if ambiguity:
        out["ambiguous_fields"]=ambiguity
        return finish("review","gaffiot-abbreviation-supports-alternatives")
    out["prinparlat_matches"]=[list(ids) for ids,forms in candidates if forms==choice]
    out["candidate"]={field:value for field,value in zip(FIELDS,choice)}
    out["gaffiot_id"]=g[0]["id"]
    out["collatinus_disagreement_fields"]=[field for field,value,forms in zip(FIELDS,choice,c) if value not in forms]
    # The PrinParLat third slot is a neuter participle, NOT a direct supine attestation.
    # Gaffiot supplies the explicit third principal part in the dictionary convention.
    # These are proposals; reviewed-paradigms.json is intentionally untouched.
    return finish("gaffiot-preferred-candidate" if out["collatinus_disagreement_fields"] else "three-source-candidate",
                  "gaffiot-positional-header-and-single-prinparlat-paradigm")

DEPONENTS = {"imitor":"1","uereor":"2","sequor":"3","patior":"mx","morior":"mx","potior":"4"}
IDENTITY_BLOCKERS = {"engine-parity-difference","duplicate-source","generated-present-differs-from-head",
                     "impersonal","defective-or-restricted-source"}
DEP_END = {"1":"ārī","2":"ērī","3":"ī","mx":"ī","4":"īrī"}

def header_variants(entry):
    """Read only initial grammatical descriptions, never examples or definitions."""
    text=entry["french"].lstrip()
    first=re.match(r"\\des\{([^{}\\]+)\}",text)
    if not first:
        return None
    groups=[first[1]]
    tail=text[first.end():]
    while True:
        m=re.match(r"^\s*(?:ou|et)\s+\\des\{([^{}\\]+)\}",tail,re.I)
        if not m:
            break
        groups.append(m[1])
        tail=tail[m.end():]
    if re.match(r"^\s*(?:[,;]?\s*\\(?:des|es)\b|(?:ou|et|v\.)\b|\[)",tail,re.I):
        return None
    if re.match(r"^\s*,?\s*\\gen\b",tail):
        return None
    parts=[x.strip() for x in groups[-1].strip().rstrip(",").split(",")]
    if not 1<=len(parts)<=3 or not word(parts[-1]):
        return None
    inf=parts[-1]
    if not (norm(inf).endswith("re") or norm(inf).endswith("i")):
        return None
    if len(parts)==1:
        if len(groups)!=1:
            return None
        return {"inf":inf,"perfect":[],"supine":None,"kind":"infinitive-only"}
    first_parts=[x.strip().rstrip(",") for x in groups[:-1]]
    perfect=parts[0]
    peri=perfect.endswith(" sum")
    # Handle a single explicit parenthesized alternative in the perfect slot.
    alt=re.fullmatch(r"([^\s()]+)\s+\(([^\s()]+)\)(?:\s+sum)?",perfect)
    choices=([alt[1],alt[2]] if alt else [perfect.removesuffix(" sum")])
    earlier=[]
    for item in first_parts:
        if item.endswith(" sum"):
            if not peri:
                return None
            item=item.removesuffix(" sum")
        if not word(item):
            return None
        earlier.append(item)
    choices=earlier+choices
    if not all(word(x) and norm(x).endswith("us" if peri else "i") for x in choices):
        return None
    sup=parts[1] if len(parts)==3 else None
    if sup and (peri or not word(sup) or not norm(sup).endswith("um")):
        return None
    return {"inf":inf,"perfect":choices,"supine":sup,"kind":"periphrastic" if peri else "active"}

def explicitly_nonverbal(entry):
    text=entry["french"].lstrip()
    m=re.match(r"\\des\{([^{}\\]+)\}(.*)",text,re.S)
    if not m:
        return False
    parts=tuple(norm(x.strip()) for x in m[1].strip().rstrip(",").split(","))
    return bool(re.match(r"^\s*,?\s*\\gen\{",m[2])) or parts in {("a","um"),("is","e")}

def advanced_assess(row,gi,pi,multiplicity,base):
    if base["state"]!="review":
        return base
    h=lemma(row["head"])
    model=row["model"]
    flags=set(row["flags"])
    if model not in MODELS and model not in DEPONENTS:
        return base
    if flags & IDENTITY_BLOCKERS or multiplicity[h]!=1:
        return base
    g=gi.get(h,[])
    pp=pi.get(h,{})
    # Select a unique verbal entry only when all other head matches are
    # explicitly nonverbal. Never identify homographs using their numbers.
    entries=[(x,header_variants(x)) for x in g]
    valid=[(x,v) for x,v in entries if v is not None]
    if len(valid)!=1 or any(v is None and not explicitly_nonverbal(x) for x,v in entries):
        return base
    if len({ids[0] for ids in pp})>1:
        return base
    entry,header=valid[0]
    dep=model in DEPONENTS
    peri=header["kind"]=="periphrastic"
    if dep and not peri and header["kind"]!="infinitive-only":
        return base
    if "periphrastic-source" in flags and not peri:
        return base
    if dep:
        ending=DEP_END[DEPONENTS[model]]
        if not unicodedata.normalize("NFC",header["inf"]).endswith(ending):
            return base
    elif not quantity_ok(header["inf"],model):
        return base
    def cforms(*codes):
        return {norm(f) for code in codes for f in row["forms"].get(code,[]) if word(f)}
    ci=cforms("187","188") if dep else cforms("187")
    cp=cforms("375") if dep else cforms("303") if peri else cforms("139")
    cs=cforms("265")
    infs=expand(header["inf"],ci,1 if dep else 2,h)
    if len(infs)!=1:
        return base
    inf=next(iter(infs))
    # Each flexeme is a separate possible paradigm; no cross-flexeme products.
    sources=list(pp.items()) if pp else [(None,None)]
    candidates=[]
    for ids,cells in sources:
        if cells is None:
            pi_inf=ci
            pi_perf=cp
            pi_sup=cs
        else:
            pi_inf=cells.get(PASSIVE_INF if dep else CELLS[0],set())
            neuters=cells.get(CELLS[2],set())
            pi_perf={f[:-2]+"us" for f in neuters if f.endswith("um")} if peri else cells.get(CELLS[1],set())
            pi_sup=neuters
        if inf not in pi_inf:
            continue
        if header["supine"] is not None:
            sup=expand(header["supine"],pi_sup,3,h)
            if len(sup)!=1:
                continue
        else:
            sup=set()
        matches=[expand(t,pi_perf,3 if peri else 2,h) for t in header["perfect"]]
        if any(len(x)>1 for x in matches):
            continue
        if header["perfect"] and not any(matches):
            continue
        candidates.append((ids,matches,sup,pi_perf & cp,pi_sup & cs))
    if not candidates:
        return base
    # Every explicitly listed variant must resolve uniquely; choose dictionary
    # order only after all the alternatives have been retained.
    variants=[set().union(*(c[1][i] for c in candidates)) for i in range(len(header["perfect"]))]
    if any(len(v)!=1 for v in variants):
        return dict(base,reason="gaffiot-variant-unresolved",gaffiot_id=entry["id"])
    vals=[next(iter(v)) for v in variants]
    sup_values=set().union(*(c[2] for c in candidates))
    if len(sup_values)>1:
        return base
    # An abbreviation which also fits a different Collatinus form is
    # ambiguous; a priority rule is not a license to choose an expansion.
    if any(expand(t,cp,3 if peri else 2,h)-{v} for t,v in zip(header["perfect"],vals)):
        return dict(base,reason="gaffiot-abbreviation-supports-alternatives")
    if header["supine"] and expand(header["supine"],cs,3,h)-sup_values:
        return dict(base,reason="gaffiot-abbreviation-supports-alternatives")
    # Verify a complete tuple exists in one flexeme for each accepted perfect.
    # Shared fields must never be assembled from unrelated flexemes.
    if vals and not all(any(v in c[1][i] and (not sup_values or c[2]==sup_values)
                            for c in candidates) for i,v in enumerate(vals)):
        return base
    out=dict(base,gaffiot_id=entry["id"],layout="periphrastic" if peri else "active",
             prinparlat_matches=[list(c[0]) for c in candidates if c[0] is not None],
             candidate={"infinitive":inf},collatinus_disagreement_fields=[])
    if vals:
        out["candidate"]["perfect"]=vals[0]+(" sum" if peri else "")
        out["perfect_variants"]=[v+(" sum" if peri else "") for v in dict.fromkeys(vals)]
        if vals[0] not in cp:
            out["collatinus_disagreement_fields"].append("perfect")
    if sup_values:
        sup=next(iter(sup_values))
        out["candidate"]["supine"]=sup
        if sup not in cs:
            out["collatinus_disagreement_fields"].append("supine")
    elif not peri:
        # Neither an omitted Gaffiot part nor an empty cell proves absence.
        out["supine_state"]="unknown"
        out["other_sources_agree_on_supine"]=bool(pp and set().union(*(c[4] for c in candidates)))
    if not vals:
        out["perfect_state"]="unknown"
        out["other_sources_agree_on_perfect"]=bool(pp and set().union(*(c[3] for c in candidates)))
        return dict(out,state="infinitive-only-candidate",reason="gaffiot-infinitive-only")
    if not peri and not sup_values:
        return dict(out,state="partial-gaffiot-candidate",reason="gaffiot-perfect-and-infinitive-no-explicit-supine")
    if not pp:
        return dict(out,state="two-source-gaffiot-candidate",reason="gaffiot-collatinus-without-prinparlat")
    return dict(out,state="gaffiot-preferred-candidate" if out["collatinus_disagreement_fields"] else "three-source-candidate",
                reason="gaffiot-periphrastic-paradigm" if peri else "gaffiot-extended-paradigm")

def run(records, gaffiot, prinparlat):
    multiplicity=collections.Counter(lemma(r["head"]) for r in records)
    gi=gaffiot_index(gaffiot)
    rows=[advanced_assess(r,gi,prinparlat,multiplicity,assess(r,gi,prinparlat,multiplicity)) for r in records]
    summary={
        "status":"automatic-screening-not-certified",
        "records":len(rows),
        "gaffiot_head_coverage":sum(bool(r["gaffiot_ids"]) for r in rows),
        "prinparlat_head_coverage":sum(bool(r["prinparlat_lexeme_count"]) for r in rows),
        "states":dict(collections.Counter(r["state"] for r in rows)),
        "reasons":dict(collections.Counter(r["reason"] for r in rows)),
        "disagreement_fields":dict(collections.Counter(f for r in rows for f in r.get("collatinus_disagreement_fields",[]))),
        "disagreement_keys":[{"key":r["key"],"fields":r["collatinus_disagreement_fields"],"state":r["state"]} for r in rows if r.get("collatinus_disagreement_fields")],
        "by_model":{m:dict(collections.Counter(r["state"] for r in rows if r["model"]==m))
                    for m in sorted({r["model"] for r in rows})}
    }
    return summary,rows

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("records",type=pathlib.Path)
    parser.add_argument("gaffiot",type=pathlib.Path)
    parser.add_argument("prinparlat",type=pathlib.Path)
    parser.add_argument("output",type=pathlib.Path)
    args=parser.parse_args()
    records=[json.loads(line) for line in args.records.read_text(encoding="utf-8").splitlines() if line]
    if len({r["key"] for r in records})!=len(records):
        raise ValueError("Duplicate Collatinus identities")
    summary,rows=run(records,json.loads(args.gaffiot.read_text(encoding="utf-8")),read_index(args.prinparlat))
    args.output.mkdir(parents=True,exist_ok=False)
    (args.output/"summary.json").write_text(json.dumps(summary,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    (args.output/"records.jsonl").write_text("".join(json.dumps(r,ensure_ascii=False)+"\n" for r in rows),encoding="utf-8")
    print(json.dumps(summary,ensure_ascii=False,indent=2))

if __name__=="__main__":
    main()
