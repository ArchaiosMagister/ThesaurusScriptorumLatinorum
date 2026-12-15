import { requiredPatch } from './required-patch.mjs';
const fix=(s,a,b)=>requiredPatch(s,a,b,'Historial léxico');
export function integrateExamLexicalHistoryEditor(source){
  const start=source.indexOf('function renderQ4('),end=source.indexOf('/* ---------- vocabulario ---------- */',start);
  if(start<0||end<0)throw Error('No se encuentra el editor léxico');
  let section=fix(source.slice(start,end),'box.oninput = (e) => {','M.atlLexicalAnnotate?.(box,S);\n    box.oninput = (e) => {');
  section=fix(section,"      if (q === 'latin') S.latin[k] = e.target.value;\n      changed();","      if (q === 'latin') S.latin[k] = e.target.value;\n      M.atlLexicalAnnotate?.(box,S);\n      changed();");
  return source.slice(0,start)+section+source.slice(end);
}
export function integrateExamLexicalProposals(source){
  source=fix(source,'  const CATS =','  const order=(kind,items)=>M.atlLexicalOrder?.(kind,items)??items;\n  const CATS =');
  source=fix(source,'const pool = M.shuffle(all.filter((c) => !c.sum)).concat(M.shuffle(all.filter((c) => c.sum)));','const pool = order("preverb", M.shuffle(all.filter((c) => !c.sum))).concat(order("preverb", M.shuffle(all.filter((c) => c.sum))));');
  source=fix(source,'const c = M.pick(pool.length ? pool : all);','const c = order("preverb", M.shuffle(pool.length ? pool : all))[0];');
  source=fix(source,'M.shuffle(M.LexicalFilters.evolCandidates(S)).slice(0, 4)','order("phonetics", M.shuffle(M.LexicalFilters.evolCandidates(S))).slice(0, 4)');
  source=fix(source,'M.pick(M.LexicalFilters.evolCandidates(S).filter(entry => !blocked.has(key(entry.w))))','order("phonetics", M.shuffle(M.LexicalFilters.evolCandidates(S).filter(entry => !blocked.has(key(entry.w)))))[0]');
  source=fix(source,'function pickN(list, n, current, k)','function pickN(kind, list, n, current, k)');
  source=fix(source,'return k === undefined ? M.shuffle(list).slice(0, n) : M.pick(pool);','return k === undefined ? order(kind,M.shuffle(list)).slice(0,n) : order(kind,M.shuffle(pool))[0];');
  source=source.replaceAll('pickN((M.lists.prefijos','pickN("prefix", (M.lists.prefijos').replaceAll('pickN(latinCandidates','pickN("latinism", latinCandidates');
  return source;
}
export function integrateNotebookLexicalControls(source){
  source="import { appendNotebookSlotIndicator, appendNotebookBaseIndicators, preferenceControl, preferNotebookLexical, notebookHistoricalBases } from '../../../lexical-history.js';\n"+source;
  const part=(name,next,change)=>{
    const start=source.indexOf('function '+name+'('),end=source.indexOf('function '+next+'(',start);
    if(start<0||end<0)throw Error('Controles léxicos: '+name);
    source=source.slice(0,start)+change(source.slice(start,end))+source.slice(end);
  };
  part('renderOption','renderSlot',s=>fix(s,'section.append(ui);','appendNotebookBaseIndicators(ui,o,bind.snapshot()?.edition);\n        section.append(ui);'));
  part('renderSlot','renderQuestion',s=>fix(s,'section.append(propose);','section.append(propose);\n        appendNotebookSlotIndicator(section,o,slotId,bind.snapshot()?.edition);'));
  part('renderQuestion','renderMorph',s=>fix(s,'section.append(ui);','ui.prepend(preferenceControl());\n        section.append(ui);'));
  source=fix(source,"const rows = candidateRows(o.kind, view.candidates);","const rows = candidateRows(o.kind, autoApply ? preferNotebookLexical(view.candidates,o.kind,s.edition) : view.candidates);");
  part('usedPreverbKeys','preverbBasesFor',s=>fix(s,'return [...used].sort();','return [...new Set([...used,...notebookHistoricalBases(edition)])].sort();'));
  return source;
}
export function integrateNotebookLexicalEngine(source){
  source="import { preferNotebookLexical } from '../../../lexical-history.js';\n"+source;
  source=fix(source,/assignOption\(q, option, count, sourceForms, newIds, allowManualReplacement, seed, excluded, usedInNotebook, selectedPhoneticRules\) \{/,'assignOption(q, option, count, sourceForms, newIds, allowManualReplacement, seed, excluded, usedInNotebook, selectedPhoneticRules, edition) {');
  source=fix(source,'choose(preferNew(candidates, usedInNotebook), seed + i)','choose(preferNotebookLexical(preferNew(candidates, usedInNotebook),option.kind,edition), seed + i)');
  source=fix(source,'new Set(), notebookUsage(valid), target.phoneticRules)','new Set(), notebookUsage(valid), target.phoneticRules, valid)');
  source=fix(source,'usedInNotebook, target.phoneticRules)','usedInNotebook, target.phoneticRules, valid)');
  return source;
}
