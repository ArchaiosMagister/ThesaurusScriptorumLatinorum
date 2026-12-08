#!/usr/bin/env python3
"""Exhaustive final-pass census: explicit dictionary headers, variants, lexical stems.

The prior manual and automatic snapshots are immutable. Every remaining identity
receives exactly one decision. Unresolved is a valid outcome, never an invented part.
"""
import argparse
import collections
import hashlib
import json
import pathlib
import re
import unicodedata as ud
from certify_verbs import CONJ, exact_suffix, graphemes
from certify_supplements import load_elementary, source_header
from certify_whitaker import words_index, lexical_negative
from crosscheck_verbs import (
    MODELS, DEPONENTS, CELLS, PASSIVE_INF, DEP_END, IDENTITY_BLOCKERS,
    header_variants, explicitly_nonverbal, lemma, norm, quantity_ok, read_index
)
from crosscheck_lewis_short import load_ls, nonverb

SUM_MODELS={"sum","absum","prosum","possum"}
REGULAR_WORDS={"X","TRANS","INTRANS","DAT","ABL","DEP"}
RULES={"closure-gaffiot-direct","closure-gaffiot-variant","closure-gaffiot-quantity",
       "closure-gaffiot-sum-absence","closure-ls-complete","closure-elementary-fourth",
       "closure-words-fourth","closure-explicit-motor-stems"}
NO_G_RULES={"closure-ls-complete","closure-elementary-fourth","closure-words-fourth"}

def plain(s):
    return "".join(c for c in ud.normalize("NFD",str(s).lower()) if not ud.combining(c))

def form_norm(s):
    # Collatinus sometimes explicitly marks consonantal u. The mark is not a vowel quantity.
    return norm(s)

def nonverbal(g):
    text=g["french"].lstrip()
    if explicitly_nonverbal(g) or re.match(r"^(?:adv|prép|conj|interj|subst|adj)\.",text,re.I):
        return True
    # Nominal endings which cannot be the listed infinitive of a Latin verb.
    return bool(re.match(r"^\\des\{(?:[ōŏo]nis|[ĭi]nis|[ōo]ris|[ăa]tis|[āa]dis|[īi]dis),?\}",text))

def strip_variants(text):
    """Recognize only bounded editorial variant syntax before grammatical fields.

    Parentheses can contain more than one es group; no definitions or citations.
    """
    s=text.lstrip()
    variants=[]
    for _ in range(6):
        # Examples: (\es{adp-}), (arch. \es{...}), (qqf. \es{...} mss)
        m=re.match(r"^\((?:(?:arch\.|qqf\.)\s+)?((?:\\es\{[^{}\\]+\}(?:\s+(?:ou|et)\s+)?)+)(?:\s+mss)?\)\s*,?\s*",s)
        if m:
            variants.extend(re.findall(r"\\es\{([^{}\\]+)\}",m[1]))
            s=s[m.end():]
            continue
        m=re.match(r"^(?:(?:ou|et|mieux|plutôt)\s+)?\\es\{([^{}\\]+)\}\s*,?\s*",s)
        if m:
            variants.append(m[1])
            s=s[m.end():]
            continue
        # The opening '(' may be inside the first es group, the closing one
        # inside the second. The explicit ou/et connector is still obligatory.
        m=re.match(r"^(?:ou|et)\s+\\es\{([^{}\\]+)\}\s*,?\s*",s)
        if m:
            variants.append(m[1])
            s=s[m.end():]
            continue
        break
    return s,variants

def variant_names(head,variants):
    h=lemma(head)
    out=set()
    for raw in variants:
        v=raw.strip().strip("(), ").strip()
        if v.endswith("-") and graphemes(v[:-1]) is not None:
            prefix=norm(v[:-1])
            if 1<len(prefix)<len(h)-1:
                out.add(prefix+h[len(prefix):])
        elif v.startswith("-") and graphemes(v[1:]) is not None:
            suffix=norm(v[1:])
            if 1<len(suffix)<len(h)-1:
                out.add(h[:-len(suffix)]+suffix)
        elif graphemes(v) is not None:
            out.add(norm(v))
    out.discard(h)
    return out

def parse_header(g):
    text,variants=strip_variants(g["french"])
    # The tingo entry uses lat rather than des for a strictly positional
    # initial grammatical header. Never search arbitrary lat fields in definitions.
    if variants and text.startswith("\\lat{"):
        text="\\des{"+text[len("\\lat{"):]
    h=header_variants(dict(g,french=text))
    if h is not None:
        return h
    # Future participles occupy a distinct slot; preserve the perfect but do
    # not turn -turus into -tum. Likewise an explicit dash is not a supine.
    m=re.match(r"^\\des\{([^{}\\]+)\}",text)
    if not m:
        return None
    parts=[p.strip() for p in m[1].strip().rstrip(",").split(",")]
    if len(parts)==3 and graphemes(parts[0]) and norm(parts[0]).endswith("i") and graphemes(parts[2]):
        if norm(parts[1]).endswith("urus") and graphemes(parts[1]):
            return {"inf":parts[2],"perfect":[parts[0]],"supine":None,"kind":"active","future":parts[1]}
    if len(parts)==2 and graphemes(parts[0]) and norm(parts[0]).endswith("i") and norm(parts[1]).endswith("esse"):
        return {"inf":parts[1],"perfect":[parts[0]],"supine":None,"kind":"sum"}
    # A preference explicitly stated by Gaffiot overrides enumeration order.
    m=re.match(r"^\\des\{([^{}\\]+)\}\s+et plus souvent\s+\\des\{([^{}\\]+)\}",text)
    if m:
        # Keep the more frequent perfect first; retain the earlier variant.
        parts=[p.strip() for p in m[2].strip().rstrip(",").split(",")]
        old=m[1].strip().rstrip(",")
        if len(parts)==3 and all(graphemes(p) for p in parts+[old]) and norm(parts[0]).endswith("i") and norm(old).endswith("i") and norm(parts[1]).endswith("um"):
            return {"inf":parts[2],"perfect":[parts[0],old],"supine":parts[1],"kind":"active"}
    return None

def redirect(g):
    text=g["french"].strip()
    # Pure dictionary redirects, not "cf." references or examples.
    for pattern in (
        r"^v\.\s+\\latv\{([^{}\\]+)\}\.?\s*$",
        r"^forme usuelle des inscr\. et des mss pour\s+\\lat\{([^{}\\]+)\}\.?\s*$",
        r"^\\des\{[^{}\\]+\}\s+v\.\s+\\latv\{([^{}\\]+)\}\.?\s*$",
        r"^\\des\{[^{}\\]+\}\s+c\.\s+\\lat\{([^{}\\;]+)\s*;\}\s+sur l'orth\."
    ):
        m=re.match(pattern,text)
        if m:
            target=m[1].strip().strip(".,;: ")
            if graphemes(target) is not None:
                return norm(target)
    return None

def spelling_variant(h,target):
    # Only spelling equivalence, not a semantic synonym or derivation.
    return h==target or h.replace("ii","i")==target.replace("ii","i")

def make_gaffiot(entries):
    direct=collections.defaultdict(list)
    aliases=collections.defaultdict(list)
    ids=collections.Counter()
    for g in entries:
        h=lemma(g["latin_raw"])
        direct[h].append(g)
        ids[g["id"]]+=1
        tail,vs=strip_variants(g["french"])
        for v in variant_names(g["latin_raw"],vs):
            aliases[v].append(g)
    return direct,aliases,ids

def motor_classes(row):
    model=row["model"]
    if model in MODELS:
        return MODELS[model],False
    if model in DEPONENTS:
        return DEPONENTS[model],True
    if model in SUM_MODELS:
        return "irr",False
    if model in {"eo","fero"}:
        return "irr",False
    return None,None

def header_class(header,row,inf):
    cls,dep=motor_classes(row)
    if not cls:
        return False
    token=header["inf"]
    if cls=="irr":
        expected={"sum":"esse","absum":"esse","prosum":"esse","possum":"posse","eo":"ire","fero":"ferre"}[row["model"]]
        return norm(token).endswith(expected) and form_norm(inf).endswith(expected)
    if header["kind"] not in ({"periphrastic","infinitive-only"} if dep else {"active","infinitive-only"}):
        return False
    if dep:
        return token.endswith(DEP_END[cls]) and inf.endswith(DEP_END[cls])
    # A genuinely unmarked infinitive can be aligned with the actual motor
    # class. Never override an explicitly conflicting long/short class vowel.
    if quantity_ok(token,row["model"]):
        return quantity_ok(inf,row["model"])
    bare=plain(token)
    return bare==token and bare.endswith("ere") and cls in {"2","3","mx"} and quantity_ok(inf,row["model"])

def select_present(row):
    h=lemma(row["head"])
    a=[f for f in row["forms"].get("121",[]) if form_norm(f)==h]
    if len(a)==1:
        return a[0]
    # Orthography of the actual engine head disambiguates i/j and u/v only.
    b=[f for f in a if plain(f)==plain(row["head"])]
    return b[0] if len(b)==1 else None

def quantity_overlay(form,token):
    """Replace only quantities expressly given by Gaffiot, keeping motor spelling."""
    def clusters(s):
        a=[]
        for c in ud.normalize("NFD",s):
            if ud.combining(c):
                if not a:
                    return None
                a[-1]+=c
            else:
                a.append(c)
        return a
    f,t=clusters(form),clusters(token)
    if f is None or t is None or len(t)>len(f):
        return None
    for i,chunk in enumerate(t):
        idx=len(f)-len(t)+i
        if norm(chunk)!=norm(f[idx]):
            return None
        marks=[x for x in chunk[1:] if x in "\u0304\u0306"]
        if marks:
            if len(set(marks))!=1 or any(x not in "\u0304\u0306" for x in f[idx][1:]):
                return None
            f[idx]=f[idx][0]+marks[0]
    return ud.normalize("NFC","".join(f))

def matching(row,code,token,h,minimum,allow_quantity=False):
    a=[f for f in row["forms"].get(code,[]) if exact_suffix(f,token,h,minimum,False)]
    if len(a)!=1:
        return None
    f=a[0]
    if exact_suffix(f,token,h,minimum):
        return f
    if allow_quantity:
        return quantity_overlay(f,token)
    return None

def motor_exact(row,code,target):
    a=[f for f in row["forms"].get(code,[]) if form_norm(f)==target]
    return a[0] if len(a)==1 else None

def gaffiot_options(row,direct,aliases,ids,heads):
    h=lemma(row["head"])
    source_entries=direct.get(h,[])
    if not source_entries:
        source_entries=aliases.get(h,[])
    if not source_entries:
        return None,None,None
    selected=[]
    ambiguous=False
    for g in source_entries:
        if nonverbal(g):
            continue
        candidate=g
        link=redirect(g)
        if link:
            if not spelling_variant(h,link):
                ambiguous=True
                continue
            targets=[x for x in direct.get(link,[]) if parse_header(x) is not None and not nonverbal(x)]
            if len(targets)!=1:
                ambiguous=True
                continue
            candidate=targets[0]
        hd=parse_header(candidate)
        if not hd or ids[candidate["id"]]!=1:
            ambiguous=True
            continue
        inf=matching(row,"187",hd["inf"],h,1 if row["model"] in DEPONENTS else 2)
        if inf and header_class(hd,row,inf):
            selected.append((candidate,hd,inf))
        else:
            # Exclude an explicitly different conjugation/voice only when the
            # competing model actually exists for this head. Otherwise ambiguous.
            other_models=heads.get(h,[])
            is_other=False
            for other in other_models:
                if other["key"]==row["key"]:
                    continue
                oi=matching(other,"187",hd["inf"],h,1 if other["model"] in DEPONENTS else 2)
                if oi and header_class(hd,other,oi):
                    is_other=True
            if not is_other:
                ambiguous=True
    # Repeated explicit redirects to the same entry are not separate senses.
    selected=list({g["id"]:(g,hd,inf) for g,hd,inf in selected}.values())
    if len(selected)!=1 or ambiguous:
        return False,None,None
    g,hd,inf=selected[0]
    return g,hd,inf

def source_parts(entry,model,dep):
    """Return a single explicit lexical tuple from a parseable dictionary header."""
    p=source_header(entry,model,dep)
    if p and p.get("conflict"):
        return {"negative":True}
    if p and p["perfect"] and (dep or p["supine"]):
        return {"perfect":p["perfect"],"fourth":p["supine"],"kind":"supine","conj":p["conj"]}
    # Elementary's editorial fourth part is usually a participle in -us;
    # explicitly distinguish this citation stem from a direct supine.
    if nonverb(entry) or dep or not entry["itype"]:
        return None
    parts=[s.strip().rstrip(".") for s in ",".join(entry["itype"]).strip().rstrip(",").split(",")]
    if len(parts)<3:
        return None
    a,b,i=parts[:3]
    if not norm(i).endswith("re"):
        return None
    if a in {"—","–","-"} or b in {"—","–","-"}:
        return {"negative":True}
    if not graphemes(a) or not graphemes(b) or not norm(a).endswith("i") or not norm(b).endswith(("us","um")):
        return None
    if not (quantity_ok(i,model) or plain(i)==i and i.endswith("ere") and MODELS.get(model) in {"3","mx"}):
        return {"negative":True}
    return {"perfect":[a],"fourth":b,"kind":"participle" if norm(b).endswith("us") else "supine","conj":True}

def stem_explicit(row,field,form,suffix):
    if not form:
        return False
    vals=[norm(x.strip()) for x in str(row["source"][field] or "").split(",")]
    return any(re.fullmatch("[a-z]+",s) and norm(form)==s+suffix for s in vals)

def pp_agrees(pool,inf,p,s,dep):
    if len({k[0] for k in pool})!=1:
        return False
    return any(norm(inf) in cells.get(PASSIVE_INF if dep else CELLS[0],set()) and
               (norm(p)[:-2]+"um" in cells.get(CELLS[2],set()) if dep else
                norm(p) in cells.get(CELLS[1],set()) and norm(s) in cells.get(CELLS[2],set()))
               for cells in pool.values())

def assess(row,gi,aliases,gids,heads,pp,ls,elementary,ww):
    h,model,key=lemma(row["head"]),row["model"],row["key"]
    def reject(s): return None,s
    cls,dep=motor_classes(row)
    if not cls:
        return reject("special-model")
    if set(row["flags"]) & IDENTITY_BLOCKERS:
        return reject("restricted-or-motor-identity")
    if not dep and "periphrastic-source" in row["flags"]:
        return reject("special-layout")
    if sum(x["model"]==model for x in heads[h])!=1:
        return reject("same-model-homograph")
    present=select_present(row)
    if not present:
        return reject("present-not-unique")
    g,hd,inf=gaffiot_options(row,gi,aliases,gids,heads)
    if g is False:
        return reject("gaffiot-identity-or-header")
    if g and lexical_negative(g):
        return reject("gaffiot-restricted")
    if not g:
        if len(heads[h])!=1:
            return reject("no-gaffiot-homograph")
        infs=row["forms"].get("187",[])
        if len(infs)!=1:
            return reject("infinitive-not-unique")
        inf=infs[0]
        if cls=="irr" or (dep and not inf.endswith(DEP_END[cls])) or (not dep and not quantity_ok(inf,model)):
            return reject("no-gaffiot-class")
    conj="irr." if cls=="irr" else CONJ[cls]
    code="375" if dep else "139"
    minimum=3 if dep else 2
    gperf=[]
    gsup=None
    if hd:
        gperf=[matching(row,code,t,h,minimum,True) for t in hd["perfect"]]
        if any(f is None for f in gperf):
            return reject("gaffiot-perfect-unresolved")
        if hd["supine"]:
            gsup=matching(row,"265",hd["supine"],h,3,True)
            if not gsup:
                return reject("gaffiot-supine-unresolved")
    def record(p,s,rule,source=None):
        return [key,model,row["line"],row["uid"],g["id"] if g else None,conj,
                "periphrastic" if dep else "active",present,p+(" sum" if dep else ""),s,rule,source]
    if model in SUM_MODELS:
        if not g or hd["kind"]!="sum" or not gperf or row["forms"].get("265"):
            return reject("sum-family-unresolved")
        # Supine is structurally inapplicable to sum and its genuine compounds.
        return record(gperf[0],None,"closure-gaffiot-sum-absence"),None
    if gperf and (dep or gsup):
        # Gaffiot is authoritative on explicit principal parts. A third
        # lexicon is not required when its complete header and the actual
        # Collatinus forms correspond. Explicit marked quantities win.
        correction=gperf[0] not in row["forms"].get(code,[]) or (not dep and gsup not in row["forms"].get("265",[]))
        variant=lemma(g["latin_raw"])!=h or bool(strip_variants(g["french"])[1])
        rule="closure-gaffiot-quantity" if correction else "closure-gaffiot-variant" if variant else "closure-gaffiot-direct"
        return record(gperf[0],gsup,rule),None
    if cls=="irr":
        return reject("irregular-incomplete-header")
    # No Gaffiot override for partial or omitted parts. Every proposed tuple
    # must come from a real explicit header/stem source and agree with any
    # part Gaffiot has stated. Do not mix unrelated lexemes or flexemes.
    if len(heads[h])!=1:
        return reject("partial-homograph")
    candidates=[]
    restrictions=False
    conflict=False
    pool=pp.get(h,{})
    for label,index in (("ls",ls),("elementary",elementary)):
        entries=[e for e in index.get(h,[]) if not nonverb(e)]
        if len(entries)>1:
            return reject("external-homograph")
        if not entries:
            continue
        e=entries[0]
        if re.search(r"\b(?:no\s+(?:perf|sup)|without\s+(?:perf|sup)|defect)",",".join(e["itype"]),re.I):
            restrictions=True
            continue
        part=source_parts(e,model,dep)
        if not part:
            continue
        if part.get("negative"):
            restrictions=True
            continue
        if not g and not part["conj"]:
            continue
        forms=[matching(row,code,t,h,minimum) for t in part["perfect"]]
        if any(f is None for f in forms):
            conflict=True
            continue
        fourth=part["fourth"]
        if dep:
            s=None
        elif part["kind"]=="participle":
            # Preserve the fourth lexical stem: only the motor may supply
            # the supine spelling, and a second lexical source must support it.
            s=matching(row,"265",fourth[:-2]+"um",h,3)
        else:
            s=matching(row,"265",fourth,h,3)
        if not dep and not s:
            conflict=True
            continue
        for p in forms:
            if gperf and norm(p)!=norm(gperf[0]) or gsup and norm(s)!=norm(gsup):
                continue
            explicit=stem_explicit(row,3,p if dep else s,"us" if dep else "um")
            if part["kind"]=="participle" and not (explicit and pp_agrees(pool,inf,p,s,dep)):
                continue
            # A complete L&S supine header plus matching motor is already
            # independent lexicographic evidence. If PrinParLat is present
            # it must corroborate the same paradigm; absence is not conflict.
            if pool and not pp_agrees(pool,inf,p,s,dep):
                continue
            candidates.append((p,s,"closure-ls-complete" if label=="ls" else "closure-elementary-fourth",label+":"+e["id"]))
    # WORDS stores four lexical stems. Missing zzz is unknown, never absence.
    wmatches=[w for w in ww.get(h,[]) if w[1]==cls and w[4]==norm(inf)]
    if wmatches and all(w[2] in REGULAR_WORDS and (w[2]=="DEP")==dep for w in wmatches):
        for number,_,_,stems,_ in wmatches:
            if stems[3]=="zzz" or not re.fullmatch("[a-z]+",stems[3]) or (not dep and (stems[2]=="zzz" or not re.fullmatch("[a-z]+",stems[2]))) or (dep and stems[2]!="zzz"):
                continue
            p=motor_exact(row,code,norm(stems[3]+"us" if dep else stems[2]+"i"))
            s=None if dep else motor_exact(row,"265",norm(stems[3]+"um"))
            if not p or not dep and not s:
                continue
            if gperf and norm(p)!=norm(gperf[0]) or gsup and norm(s)!=norm(gsup):
                continue
            if pp_agrees(pool,inf,p,s,dep):
                candidates.append((p,s,"closure-words-fourth","words:"+str(number)))
    # An explicitly stored Collatinus stem is lexical evidence, not a
    # regular-conjugation default. Require a Gaffiot identity/conjugation
    # and a complete corroborating PrinParLat flexeme.
    if g:
        ps=[f for f in row["forms"].get(code,[]) if stem_explicit(row,3 if dep else 2,f,"us" if dep else "i")]
        ss=[None] if dep else [f for f in row["forms"].get("265",[]) if stem_explicit(row,3,f,"um")]
        for p in ps:
            for s in ss:
                if gperf and norm(p)!=norm(gperf[0]) or gsup and norm(s)!=norm(gsup):
                    continue
                if pp_agrees(pool,inf,p,s,dep):
                    candidates.append((p,s,"closure-explicit-motor-stems","collatinus+prinparlat"))
    if restrictions:
        return reject("external-explicit-restriction")
    if conflict:
        return reject("external-explicit-conflict")
    if not candidates:
        return reject("no-complete-documented-tuple")
    tuples={(norm(p),norm(s) if s else None) for p,s,_,_ in candidates}
    if len(tuples)!=1:
        return reject("unresolved-principal-part-variants")
    # Choose the strongest provenance, not merely the first lexical variant.
    order={"closure-ls-complete":0,"closure-elementary-fourth":1,"closure-words-fourth":2,"closure-explicit-motor-stems":3}
    p,s,rule,source=min(candidates,key=lambda x:(order[x[2]],x[3]))
    # Quantities explicitly indicated by Gaffiot must remain visible, even
    # when a secondary source supplied the other part.
    if gperf and gperf[0] not in row["forms"].get(code,[]) or gsup and gsup not in row["forms"].get("265",[]):
        return reject("partial-gaffiot-quantity-conflict")
    return record(gperf[0] if gperf else p,gsup if gsup else s,rule,source),None

def run(records,gaffiot,pp,ls,elementary,ww,manual,baseline,queue):
    gi,aliases,gids=make_gaffiot(gaffiot)
    heads=collections.defaultdict(list)
    for r in records:
        heads[lemma(r["head"])].append(r)
    q={r["key"]:r for r in queue}
    base={r[0]:r for r in baseline}
    all_keys={r["key"] for r in records}
    if len(base)!=len(baseline) or set(base)&set(manual) or not set(base)|set(manual)<=all_keys:
        raise ValueError("Invalid baseline")
    accepted=[]
    pending=[]
    holdout=collections.defaultdict(lambda:{"eligible":0,"same_plain":0,"same_quantified":0,"differences":[],"quantity_differences":[]})
    for r in records:
        k=r["key"]
        result,why=assess(r,gi,aliases,gids,heads,pp,ls,elementary,ww)
        if k in base or k in manual:
            if result:
                if k in base:
                    old=base[k][:10]
                else:
                    m=manual[k]
                    old=[k,m["model"],m["sourceLine"],m["uid"],m["gaffiotId"],m["conjugation"],m["kind"],
                         *[m["parts"][p].get("form") for p in ("present","perfect","supine")]]
                score=holdout[result[10]]
                score["eligible"]+=1
                # A Gaffiot spelling redirect may legitimately change the source
                # ID without changing the paradigm; compare identity, model and forms.
                same_plain=result[:4]==old[:4] and result[5:7]==old[5:7] and [norm(x) if x else None for x in result[7:10]]==[norm(x) if x else None for x in old[7:10]]
                if same_plain:
                    score["same_plain"]+=1
                    if result[7:10]==old[7:10]:
                        score["same_quantified"]+=1
                    else:
                        score["quantity_differences"].append(k)
                else:
                    score["differences"].append(k)
            continue
        if result:
            accepted.append(result)
        else:
            pending.append({"key":k,"uid":r["uid"],"model":r["model"],"sourceLine":r["line"],
                            "reason":why,"unique":q.get(k,{}).get("unique",0),"possible":q.get(k,{}).get("possible",0)})
    # A rule disagreeing with a prior plain paradigm is quarantined, not
    # globally relaxed. Explicit Gaffiot quantity overlays are logged separately.
    blocked={rule for rule,s in holdout.items() if s["differences"] or
             s["quantity_differences"] and rule!="closure-gaffiot-quantity"}
    quarantined=[r for r in accepted if r[10] in blocked]
    accepted=[r for r in accepted if r[10] not in blocked]
    for r in quarantined:
        pending.append({"key":r[0],"model":r[1],"sourceLine":r[2],"uid":r[3],"reason":"rule-quarantined:"+r[10],
                        "unique":q.get(r[0],{}).get("unique",0),"possible":q.get(r[0],{}).get("possible",0)})
    accepted.sort(key=lambda r:r[0])
    pending.sort(key=lambda r:(-r["unique"],-r["possible"],r["key"]))
    covered=set(manual)|set(base)|{r[0] for r in accepted}
    pendkeys={r["key"] for r in pending}
    if covered&pendkeys or covered|pendkeys!=all_keys or len(pendkeys)!=len(pending) or len(covered)!=len(manual)+len(base)+len(accepted):
        raise ValueError("Invalid exhaustive partition")
    coverage=lambda ks:sum(q.get(k,{}).get("unique",0) for k in ks)
    summary={"status":"exhaustive-closure-audit-only","identities":len(records),
             "manual":len(manual),"baseline_auto":len(base),"processed_pending":len(records)-len(manual)-len(base),
             "new":len(accepted),"quarantined":len(quarantined),"pending":len(pending),
             "rules":dict(collections.Counter(r[10] for r in accepted)),
             "blocked_rules":sorted(blocked),"holdout":dict(holdout),
             "pending_reasons":dict(collections.Counter(r["reason"] for r in pending)),
             "pau":{"identities_new":sum(r[0] in q for r in accepted),"unique_new":coverage(r[0] for r in accepted),
                    "unique_total_covered":coverage(covered),"unique_total":coverage(q),
                    "pending_identities":sum(k in q for k in pendkeys)},
             "top_pending":pending[:30]}
    return accepted,pending,summary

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
    rows,pending,summary=run(records,json.loads(a.gaffiot.read_text(encoding="utf-8")),read_index(a.prinparlat),
                            load_ls(a.ls,targets),load_elementary(a.elementary,targets),words_index(a.words),
                            manual,baseline["rows"],lines(a.queue))
    registry={"schema":"scrinium-auto-verbs-closure-v1","ruleVersion":1,"manualSha256":baseline["manualSha256"],
              "baselineSha256":hashlib.sha256(a.baseline.read_bytes()).hexdigest(),"rows":rows}
    a.output.mkdir(parents=True,exist_ok=False)
    (a.output/"registry.json").write_text(json.dumps(registry,ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8")
    (a.output/"pending.jsonl").write_text("".join(json.dumps(r,ensure_ascii=False,separators=(",",":"))+"\n" for r in pending),encoding="utf-8")
    (a.output/"combined.json").write_text(json.dumps(dict(baseline,rows=sorted(baseline["rows"]+rows,key=lambda r:r[0])),ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8")
    (a.output/"summary.json").write_text(json.dumps(summary,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    print("CLOSURE_SUMMARY "+json.dumps(summary,ensure_ascii=False,separators=(",",":")))
    print("CLOSURE_META "+json.dumps({k:v for k,v in registry.items() if k!="rows"},separators=(",",":")))
    for r in rows:
        print("CLOSURE_RECORD "+json.dumps(r,ensure_ascii=False,separators=(",",":")))
    for r in pending:
        # Compact census, no third-party lexical definitions or corpus texts.
        print("CLOSURE_PENDING "+json.dumps([r[k] for k in ("key","model","sourceLine","uid","reason","unique","possible")],ensure_ascii=False,separators=(",",":")))
    print("CLOSURE_COUNT "+str(len(rows)))

if __name__=="__main__":
    main()
