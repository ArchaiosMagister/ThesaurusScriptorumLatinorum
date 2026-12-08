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
            if r["lexeme"] not in lexemes or r["cell"] not in CELLS:
                continue
            # Paralex allows a single form to be shared by several flexemes.
            # Register the attestation in each explicitly referenced flexeme.
            for flexeme in r["flexeme"].split(";"):
                if flexeme not in flexemes:
                    raise ValueError("Unknown flexeme: "+flexeme)
                h = lemma(lexemes[r["lexeme"]]["label"])
                k = (r["lexeme"],flexeme)
                item = index[h].setdefault(k, {c:set() for c in CELLS})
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

def expand(token, forms, minimum):
    """Match only known full words; never generate a principal part from a suffix."""
    t=norm(token)
    if len(t)<minimum:
        return set()
    return {f for f in forms if f==t or f.endswith(t)}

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
        supported=[expand(t,cells[cell],m) for t,cell,m in zip(tokens,CELLS,(2,2,3))]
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
               if expand(t,forms,m)-{value}]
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

def run(records, gaffiot, prinparlat):
    multiplicity=collections.Counter(lemma(r["head"]) for r in records)
    gi=gaffiot_index(gaffiot)
    rows=[assess(r,gi,prinparlat,multiplicity) for r in records]
    summary={
        "status":"automatic-screening-not-certified",
        "records":len(rows),
        "gaffiot_head_coverage":sum(bool(r["gaffiot_ids"]) for r in rows),
        "prinparlat_head_coverage":sum(bool(r["prinparlat_lexeme_count"]) for r in rows),
        "states":dict(collections.Counter(r["state"] for r in rows)),
        "reasons":dict(collections.Counter(r["reason"] for r in rows)),
        "disagreement_fields":dict(collections.Counter(f for r in rows for f in r.get("collatinus_disagreement_fields",[]))),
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
