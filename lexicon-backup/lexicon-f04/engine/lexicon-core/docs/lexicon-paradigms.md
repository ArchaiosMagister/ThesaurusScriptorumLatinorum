# Lexicon Paradigms 0.1.0 (optional add-on)

New hosts can install the [combined Lexicon Classicum package](lexicon-classicum.md) to use the same Collatinus worker for analysis and generation. The original Core 0.1.0 overlay remains available from its qualification revision.

Overlay the files next to the verified original Lexicon Core 0.1.0, in that application's own `lexicon-core` directory. No original file is replaced. Check `paradigms-assets.json` hashes and the required original manifest SHA-256; add its `shell` paths (under `./lexicon-core/`) to the host service worker. Never use a shared cross-app origin. Install the original engines with Core before use. No new corpus download or manual paradigm transcription required; no private data in the overlay. Greek automatically builds one inverse bucket on the first request for that bucket, reusing installed Eulexis data, caches it in a path-isolated derived IndexedDB, and keeps only one bucket in memory. A failed quota write leaves the in-memory result usable. Latin calls the native Collatinus formsOf function in a separate worker, using the original verified assets and cache; it preserves exclusions, irregulars and quantities. It does not create periphrases that the source does not generate.

```js
import {createLexiconCore} from './lexicon-core/lexicon-core.mjs';
import {createLexiconParadigms} from './lexicon-core/lexicon-paradigms.mjs';
const core=createLexiconCore(), paradigms=createLexiconParadigms();
const result=await core.analyze('ἔλαβον',{language:'grc'});
const tables=await Promise.all(result.candidates.map(c=>paradigms.forCandidate(c,{limit:100})));
```

Methods: `greek(sourceId,{offset,limit})`, `latin(sourceId)`, `latinMany(sourceIds)` (max 100), `forCandidate(candidate,options)`, `greekCatalogue(bucket,{offset,limit})` (buckets 0–31), `latinCatalogue({offset,limit})`, `status(language)`, `close()`. Always use the original `candidate.sourceId`, not its transient UI id or lemma spelling. All readings preserved with source location (Greek) or native morphology identifier (Latin). Greek `principalParts` and `genitives` group source rows without selecting a preferred variant; the `readings` page preserves all row occurrences and multiplicities. `no-readings` is different from `not-found` and `unavailable`. A compound remains a decomposition (`lemma:null`); no invented reconstruction. No cross-source homograph identity. Eulexis rows are engine records, not citations to ancient texts; Collatinus results are engine-generated, not independently attested. Both remain unselected and uncertified. Greek and Latin audits run with real pinned data via scripts/audit-*-paradigms.mjs. Morpheus generation is separate and experimental (requires Alpheios with gener.index; Perseids supports analysis only).
