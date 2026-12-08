#!/usr/bin/env python3
"""Read only grammatical TEI headers for the selected manual-review queue."""
import json
import pathlib
import sys
from crosscheck_lewis_short import load_ls
from crosscheck_verbs import lemma

def review_ls_headers(rows, index):
    return [{"key":row["key"],"uid":row["uid"],"revisit":row.get("revisit",False),
             "entries":index.get(lemma(row["head"]).replace("-",""),[])}
            for row in rows]

def main():
    if len(sys.argv)!=3:
        raise SystemExit("Usage: review_ls_headers.py BATCH_LOG LEWIS_SHORT_XML")
    lines=pathlib.Path(sys.argv[1]).read_text(encoding="utf-8").splitlines()
    rows=[json.loads(line.removeprefix("VERB_REVIEW ")) for line in lines if line.startswith("VERB_REVIEW ")]
    if not rows or len(rows)>100 or len({r["key"] for r in rows})!=len(rows):
        raise ValueError("Invalid manual review queue")
    index=load_ls(sys.argv[2],{lemma(r["head"]).replace("-","") for r in rows})
    for row in review_ls_headers(rows,index):
        print("LS_REVIEW "+json.dumps(row,ensure_ascii=False))

if __name__=="__main__":
    main()
