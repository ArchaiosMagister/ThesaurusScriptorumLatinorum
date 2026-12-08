import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {requiredPatch as patch} from './required-patch.mjs';
import {buildVerbHeads} from './build-verb-headwords.mjs';
import {integrateVocabularyCorrections} from './vocabulary-corrections.mjs';

export const switchCSS=String.raw`
/* One compact reversible switch. Incised meander-like frame and coin thumb,
   inherited type, current theme colours and no decorative images. */
.atl-verb-switch {
  display:inline-flex !important;align-items:center;gap:.45em;white-space:nowrap;
  font:inherit;line-height:1.2;min-height:32px;max-width:100%;
  border:1px solid currentColor;border-radius:4px;padding:.3em .55em;
  background:transparent;color:inherit;cursor:pointer;flex:none;
}
.atl-verb-switch .atl-verb-full,.atl-verb-switch .atl-verb-short {opacity:.55;}
.atl-verb-switch[aria-checked="false"] .atl-verb-full,
.atl-verb-switch[aria-checked="true"] .atl-verb-short {opacity:1;font-weight:600;}
.atl-verb-track {box-sizing:border-box;position:relative;width:2.35em;height:1.2em;flex:none;
  border:3px double currentColor;border-radius:2px;opacity:.9;}
.atl-verb-track::after {content:"";position:absolute;inset-block-start:50%;inset-inline-start:1px;
  transform:translateY(-50%);width:.75em;height:.75em;border-radius:50%;
  background:currentColor;box-shadow:inset 0 0 0 2px #c2a16b;
  transition:inset-inline-start .12s ease;}
.atl-verb-switch[aria-checked="true"] .atl-verb-track::after {inset-inline-start:calc(100% - .75em - 1px);}
.atl-verb-switch:focus-visible {outline:2px solid currentColor;outline-offset:3px;}
@media(prefers-reduced-motion:reduce){.atl-verb-track::after{transition:none;}}
`;

export function notebookEditor(source){
  source=patch(source,'        toolbar.append(modes);',`        toolbar.append(modes);
        const verbSwitch = globalThis.ScriniumVerbHeads.makeSwitch(document, p.vocabularyHeadwordMode, () => {
            const next = p.vocabularyHeadwordMode === 'dictionary' ? 'complete' : 'dictionary';
            apply((edition, at) => validateEdition({ ...edition, updatedAt: at,
                placements: edition.placements.map(x => x.id !== p.id ? x : { ...x, vocabularyHeadwordMode: next })
            }));
            paint();
            element.querySelector('.atl-verb-switch')?.focus({preventScroll:true});
        });
        toolbar.append(verbSwitch);`,'Interruptor verbal de Cuadernos');
  source=patch(source, /input\.value = key === 'headword' \? v\.headword :/, "input.value = key === 'headword' ? globalThis.ScriniumVerbHeads.notebookHead(p,v) :", 'Enunciado verbal en el editor de Cuadernos');
  source=patch(source, "item.append(node('em', '', v.headword));", `for (const part of globalThis.ScriniumVerbHeads.headRuns(v.headword,v.lexicalKind))
            item.append(part.italic ? node('em','',part.text) : document.createTextNode(part.text));`, 'Tipografía verbal de la vista previa');
  return "import '../../shared/scrinium-lexico/verb-headwords.js';\n"+source;
}
export function notebookValidator(source){
  source=patch(source, "'vocabularyQuantityMode', 'scriniumLexical'", "'vocabularyQuantityMode', 'vocabularyHeadwordMode', 'scriniumLexical'", 'Modo verbal en el esquema de Cuadernos');
  return patch(source,'text: sourceText,',`text: sourceText,
        ...(d.vocabularyHeadwordMode === undefined ? {} : {
            vocabularyHeadwordMode: choice(d.vocabularyHeadwordMode, path + '.vocabularyHeadwordMode', ['complete','dictionary'])
        }),`,'Persistencia del modo verbal');
}
export function notebookWord(source){
  source=patch(source,'run(entry.headword, { italic: true })', 'globalThis.ScriniumVerbHeads.headRuns(entry.headword,entry.lexicalKind).map(part=>run(part.text,{italic:part.italic})).join(\'\')','Enunciados verbales en Word');
  return "import '../../shared/scrinium-lexico/verb-headwords.js';\n"+source;
}
export function examEditor(source){
  source=patch(source,'</button></span>\n          <label class="inl">Cantidades',`</button></span>
          <button type="button" class="tbtn atl-verb-switch" data-act="atlVerbMode" role="switch" aria-label="Enunciado tipo diccionario" aria-checked="false"></button>
          <label class="inl">Cantidades`,'Interruptor verbal de Examinator');
  source=patch(source,"    if (b.closest('.vmode')) {",`    if (b.dataset.act === 'atlVerbMode') {
      S.vocabularyHeadwordMode = S.vocabularyHeadwordMode === 'dictionary' ? 'complete' : 'dictionary';
      renderVocab(); changed(); return;
    }
    if (b.closest('.vmode')) {`,'Cambio de formato verbal en Examinator');
  source=patch(source,"    const box = $('.vlist', ed);",`    globalThis.ScriniumVerbHeads.paintSwitch($('.atl-verb-switch',ed),S.vocabularyHeadwordMode);
    const box = $('.vlist', ed);`,'Estado del interruptor verbal');
  return patch(source,'class="vh" value="${esc(v.head)}"','class="vh" value="${esc(globalThis.ScriniumVerbHeads.examHead(S,v))}"','Enunciado verbal en el editor de Examinator');
}
export function examRender(source){
  source=patch(source,'    if (lexicalKind) return [{t:s,i:true},{t:\':\'}];',`    if (lexicalKind) return [{t:s,i:true},{t:':'}];
    const parts = globalThis.ScriniumVerbHeads.headRuns(s);
    if (parts.length > 1)
      return [...parts.map(part=>({t:part.text,i:part.italic})),{t:':'}];`,'Tipografía verbal de Examinator');
  return source;
}
export function projectVocabulary(source){
  // Keep the original grouping and teacher-protection logic intact. Project
  // only the final rows, never write the displayed form to the stored data.
  source=patch(source,'export function notebookVocabularyRows(placement) {','function originalNotebookVocabularyRows(placement) {','Proyección de Cuadernos');
  source=patch(source,'export function examVocabularyRows(exam, rows) {','function originalExamVocabularyRows(exam, rows) {','Proyección de Examinator');
  return source+`
export function notebookVocabularyRows(placement) {
  const rows=originalNotebookVocabularyRows(placement);
  return globalThis.ScriniumVerbHeads?.notebookRows(placement,rows) ?? rows;
}
export function examVocabularyRows(exam,rows) {
  const visible=originalExamVocabularyRows(exam,rows);
  return globalThis.ScriniumVerbHeads?.examRows(exam,visible) ?? visible;
}
`;
}
export async function integrateVerbHeadwords(root,notebook,exam,lexical){
  await buildVerbHeads(root,lexical);
  async function edit(path,fn){await writeFile(path,fn(await readFile(path,'utf8')));}
  await edit(join(lexical,'vocabulary-projection.mjs'),projectVocabulary);
  await edit(join(notebook,'core','edition-validation.js'),notebookValidator);
  await edit(join(notebook,'ui','atl-edition.js'),notebookEditor);
  await edit(join(notebook,'export','notebook-documents.js'),notebookWord);
  await edit(join(exam,'js','atl-exam-editor.js'),examEditor);
  await edit(join(exam,'js','render.js'),examRender);
  await integrateVocabularyCorrections(notebook,exam);
  await edit(join(exam,'index.html'),s=>patch(s,'<script src="js/render.js"></script>',
    '<script src="../shared/scrinium-lexico/verb-headwords.js"></script>\n<script src="js/render.js"></script>','Carga offline del repertorio verbal'));
  for(const p of [join(notebook,'examinator-cuadernos','atl-style.css'),join(exam,'atl-style.css')])
    await edit(p,s=>s+'\n'+switchCSS);
}
