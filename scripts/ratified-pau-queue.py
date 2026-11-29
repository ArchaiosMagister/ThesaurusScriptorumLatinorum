"""Busca páginas candidatas por metadatos en un corpus histórico de facsímiles."""
import argparse
import collections
import hashlib
import json
import pathlib
import re
import unicodedata


def load(path):
    return json.loads(path.read_text())


def normalized(text):
    expanded = text.casefold().replace("æ", "ae").replace("œ", "oe")
    return "".join(c for c in unicodedata.normalize("NFD", expanded) if c.isalpha())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("delivery", type=pathlib.Path)
    parser.add_argument("archive", type=pathlib.Path)
    parser.add_argument("output", type=pathlib.Path)
    parser.add_argument("--visual", type=pathlib.Path)
    parser.add_argument("--downloaded", type=pathlib.Path, help="Inventario de PDF recuperados junto a su ruta y SHA-256")
    args = parser.parse_args()
    bank = load(args.delivery / "entrega-revision-verbal-2/21-banco-ratificado.json")["bank"]["payload"]["corpus"]["texts"]
    queue = load(args.delivery / "entrega-contraste-externo/cotejo-pau.json")
    index = {row["id"]: row for row in bank}
    sources = {}
    for file in ["supplement-sources.json", "mirror-sources.json"]:
        for row in load(args.archive / file):
            if row["status"] == "pdf":
                sources[row["path"]] = row["url"]
    documents = collections.defaultdict(list)
    seen_documents = set()
    for folder in [args.archive, args.archive / "supplement-audit"]:
        inventory = load(folder / "inventory.json")
        extract = folder / inventory["extraction_cache"]
        for document in inventory["entries"]:
            relative = document["path"]
            digest = document["sha256"]
            cache = extract / (digest + ".txt")
            pdf = args.archive / "supplement" / relative
            if not (cache.is_file() and pdf.is_file()) or (relative, digest) in seen_documents:
                continue
            if hashlib.sha256(pdf.read_bytes()).hexdigest() != digest:
                continue
            seen_documents.add((relative, digest))
            pages = cache.read_text(errors="replace").split("\f")
            key = (normalized(document["region"]), document["year"])
            documents[key].append((document, sources.get(relative), [(i, normalized(page)) for i, page in enumerate(pages, 1)]))

    from pypdf import PdfReader

    links_by_session = {}
    aliases = {"regióndemurcia": "murcia", "principadodeasturias": "asturias",
               "comunidaddemadrid": "madrid", "comunidadforaldenavarra": "navarra",
               "cataluña": "catalunya", "islasbaleares": "baleares", "illesbalears": "baleares"}
    aliases = {normalized(k): normalized(v) for k, v in aliases.items()}
    for row in queue:
        meta = row["metadata"]
        region = normalized(meta.get("community") or "")
        session = normalized(meta.get("session") or ("modelo" if meta.get("model") == "Modelo orientativo" else ""))
        url = meta.get("sourceUrl") or row.get("url")
        if url and session and meta.get("year"):
            links_by_session.setdefault((aliases.get(region, region), meta["year"], session), set()).add(url)

    for part in ["current-models", "seed-review/sources", "contrast"]:
        for pdf in sorted((args.archive / part).glob("*.pdf")):
            fields = re.fullmatch(r"(.+?)-(\d{4})-(ordinaria|extraordinaria|modelo)", pdf.stem)
            if fields:
                region, year, session = fields.groups()
            else:
                fields = re.fullmatch(r"(.+?)-(ordinaria|extra|modelo)-(\d{4})", pdf.stem)
                if not fields:
                    continue
                region, session, year = fields.groups()
                if session == "extra":
                    session = "extraordinaria"
            key = (normalized(region), int(year))
            digest = hashlib.sha256(pdf.read_bytes()).hexdigest()
            if any(item[0]["sha256"] == digest for item in documents[key]):
                continue
            pages = [(i, normalized(page.extract_text(extraction_mode="layout") or ""))
                     for i, page in enumerate(PdfReader(pdf).pages, 1)]
            links = links_by_session.get((*key, session), set())
            documents[key].append(({"path": str(pdf.relative_to(args.archive)), "sha256": digest, "session": session},
                                   next(iter(links)) if len(links) == 1 else None, pages))
    attempts = collections.defaultdict(list)
    if args.downloaded:
        for entry in load(args.downloaded):
            key = (normalized(entry["region"]), entry["year"])
            attempts[key].append({k: v for k, v in entry.items() if k != "path"})
            if entry["status"] != "pdf":
                continue
            relative = pathlib.Path(entry["path"])
            if relative.is_absolute() or ".." in relative.parts:
                raise ValueError("Ruta inesperada para un facsímil descargado")
            pdf = args.downloaded.parent / relative
            if hashlib.sha256(pdf.read_bytes()).hexdigest() != entry["sha256"]:
                raise ValueError("Huella del PDF descargado incompatible: " + str(relative))
            pages = [(i, normalized(page.extract_text(extraction_mode="layout") or ""))
                     for i, page in enumerate(PdfReader(pdf).pages, 1)]
            documents[key].append((entry, entry["url"], pages))

    visual = load(args.visual) if args.visual else {}
    for id, review in visual.items():
        relative = pathlib.Path(review["path"])
        if review.get("localRoot") == "downloaded" and args.downloaded:
            pdf = args.downloaded.parent / relative
        else:
            pdf = args.archive / ("supplement" / relative if relative.parts[0] == "PAU_Latin" else relative)
        if not pdf.is_file() or hashlib.sha256(pdf.read_bytes()).hexdigest() != review["sha256"]:
            raise ValueError("Huella del facsímil incompatible: " + id)
    counts = collections.Counter()
    for row in queue:
        metadata = row["metadata"]
        text = index[row["id"]]
        if hashlib.sha256(text["latin"].encode()).hexdigest() != row["latinSha256"]:
            raise ValueError("Huella de texto incompatible: " + row["id"])
        context = normalized(metadata.get("community") or "")
        key = (aliases.get(context, context), metadata.get("year"))
        candidates = []
        if row["status"] == "coincide_cotejo_visual":
            review = "coincide_visual_entrega"
        elif row["id"] in visual:
            review = "coincide_visual_copia_local"
            finding = visual[row["id"]]
            if finding["latinSha256"] != row["latinSha256"]:
                raise ValueError("El cotejo visual corresponde a otra ficha: " + row["id"])
            row["facsimileReview"] = finding
        else:
            query = normalized(text["latin"])
            for document, url, pages in documents[key]:
                hits = [page for page, contents in pages if query and query in contents]
                candidates.append({"path": document["path"], "sha256": document["sha256"],
                    "session": document["session"], "url": url, "textLayerMatches": hits})
            review = "pendiente_visual_con_coincidencia_textual" if any(x["textLayerMatches"] for x in candidates) else (
                "pendiente_visual_con_pdf_de_region_y_ano" if candidates else ("pendiente_verificar_enlace" if metadata.get("sourceUrl") else "pendiente_fuente"))
        row["review"] = review
        if key in attempts:
            row["sourceAttempts"] = attempts[key]
        if candidates:
            row["candidateDocuments"] = sorted(candidates, key=lambda x: (not x["textLayerMatches"], x["path"]))
        counts[review] += 1
    with args.output.open("x", encoding="utf-8") as output:
        json.dump({"counts": counts, "scope": "La coincidencia en capa textual selecciona páginas para revisión visual.",
                   "productionCertified": False, "rows": queue}, output, ensure_ascii=False, indent=2)
    print(counts)


if __name__ == "__main__":
    main()
