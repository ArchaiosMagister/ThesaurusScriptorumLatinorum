import { IndexedDbCorpusRepository } from '../storage/indexeddb-corpus-repository.js';
import { WorkspaceRepository } from '../storage/workspace-repository.js';
import { combineNotebookCorpora } from '../storage/workspace-backup.js';
import { notebookTexts } from '../core/editor-operations.js';
import { authorityOfText } from '../core/bibliographic-authority.js';
import { selectividadLabel } from './atl-bank-curriculum.js';
import { pauCvIdentity } from './atl-pau-cv-seed.js';
import { groupPauPassages } from './pau-national-storage.js';

async function projectInstalledBank(combined, workspace) {
  return {texts:combined.texts, warnings:[]};
}

function sourceOf(text) {
  const {author,work,reference}=authorityOfText(text);
  return {title:text.title,author:author.kind==='uncredited'?'':author.label,work,reference};
}
function passageOf(text) {
  return {latin:text.latin,bibliography:sourceOf(text),sourceId:text.id};
}
export function bankSearchSnapshot(combined,groups,warnings=[],historicalCorpus=combined) {
  const sources=new Map(combined.texts.map(text=>[text.id,sourceOf(text)]));
  const rows=groups.active.map(text=>{
    const bibliography=sourceOf(text),members=groups.membersById.get(text.id)??[text];
    return {kind:'bank',id:text.id,title:text.title,
      meta:[bibliography.author,bibliography.work,bibliography.reference,selectividadLabel(text)].filter(Boolean).join(' · '),
      passages:[passageOf(text)],
      aliases:members.flatMap(item=>{const b=sourceOf(item);return [b.title,b.author,b.work,b.reference,selectividadLabel(item)];}),
      reference:{id:text.id,latin:text.latin}};
  });
  // The legacy reader opens the historical repository, not the current
  // projected PAU bank. Match that exact source and retained revisions.
  const historical=historicalCorpus.notebooks.map(book=>({kind:'notebook',id:'legacy:'+book.id,title:book.title,
    meta:'Cuaderno histórico',legacyId:book.id,
    passages:notebookTexts(historicalCorpus,book).filter(Boolean).map(passageOf),
    reference:{id:book.id,type:'histórico'}}));
  return {rows,historical,sources,warnings};
}
export async function loadBankSearchSnapshot() {
  const workspace=new WorkspaceRepository();
  const [historical,editorial]=await Promise.all([new IndexedDbCorpusRepository().load(),workspace.loadCorpus()]);
  const combined=combineNotebookCorpora(editorial.corpus,historical.corpus);
  const projected=await projectInstalledBank(combined,workspace);
  const groups=groupPauPassages(projected.texts,pauCvIdentity,projected.commonOptions);
  return bankSearchSnapshot({...combined,texts:projected.texts},groups,projected.warnings,historical.corpus);
}
