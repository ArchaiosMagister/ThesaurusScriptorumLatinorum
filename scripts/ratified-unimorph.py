"""Contrasta paradigmas sin modificar formas, lecturas ni estados editoriales."""
import collections
import hashlib
import json
import pathlib
import sys
import unicodedata


def normalize(text):
    expanded = text.casefold().replace("æ", "ae").replace("œ", "oe")
    return "".join(c for c in unicodedata.normalize("NFD", expanded) if not unicodedata.combining(c))


def main():
    lexicon_file, collatinus_file, bank_file, output_prefix = sys.argv[1:]
    collatinus = [json.loads(line) for line in pathlib.Path(collatinus_file).read_text().splitlines()]
    texts = {text["id"]: text["latin"] for text in json.loads(pathlib.Path(bank_file).read_text())["bank"]["payload"]["corpus"]["texts"]}
    forms = {normalize(token["exact"]) for row in collatinus for token in row["tokens"]}
    lexicon = collections.defaultdict(set)
    with open(lexicon_file, encoding="utf-8") as source:
        for line in source:
            parts = line.rstrip("\n").split("\t")
            if len(parts) != 3:
                continue
            lemma, word, tags = parts
            key = normalize(word)
            if key in forms:
                lexicon[key].add((lemma, tags))

    counts = collections.Counter()
    by_category = collections.defaultdict(set)
    sample = {}
    with open(output_prefix + ".jsonl", "x", encoding="utf-8") as output:
        for row in collatinus:
            latin = texts[row["id"]]
            records = []
            for token in row["tokens"]:
                key = normalize(token["exact"])
                paradigms = sorted(lexicon[key])
                alternatives = token["candidates"]
                primary = {normalize(item["lemma"]) for item in alternatives if item.get("lemma")}
                secondary = {normalize(lemma) for lemma, _ in paradigms}
                if primary and secondary:
                    category = "lema_compartido" if primary & secondary else "sin_lema_compartido"
                elif primary:
                    category = "solo_collatinus"
                elif secondary:
                    category = "solo_unimorph"
                else:
                    category = "sin_candidatos"
                counts[category] += 1
                counts["con_paradigma_unimorph"] += bool(paradigms)
                counts["ambiguas_unimorph"] += len(paradigms) > 1
                by_category[category].add(key)
                item = {**token, "queryUniMorph": key, "paradigms": paradigms, "status": category}
                records.append(item)
                if category not in sample:
                    sample[category] = {"id": row["id"], "context": latin, **item}
            output.write(json.dumps({**row, "tokens": records}, ensure_ascii=False) + "\n")

    summary = {
        "source": "https://github.com/unimorph/lat/tree/050924c9f013e6aba4d7c87be243a1d79b6c5b10",
        "sha256": hashlib.sha256(pathlib.Path(lexicon_file).read_bytes()).hexdigest(),
        "occurrences": dict(counts), "forms": {
            "total": len(forms), "withParadigms": sum(bool(value) for value in lexicon.values()),
            "ambiguous": sum(len(value) > 1 for value in lexicon.values()),
            "byCategory": {key: len(value) for key, value in by_category.items()}
        },
        "samplesForContextualReview": sample,
        "productionCertified": False
    }
    with open(output_prefix + ".json", "x", encoding="utf-8") as output:
        json.dump(summary, output, ensure_ascii=False, indent=2)


if __name__ == "__main__":
    main()
