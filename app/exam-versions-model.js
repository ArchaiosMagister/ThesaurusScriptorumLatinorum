import { validateExamStructure } from './exam-file-validation.js';

// Full local snapshots, not the reduced Dropbox usage projection. A version
// without a recorded save date remains undated. No automatic pruning.
const canonical = value => JSON.stringify(value,(_,item)=>item&&typeof item==='object'&&!Array.isArray(item)
  ?Object.fromEntries(Object.keys(item).sort().map(key=>[key,item[key]])):item);
const versionKey = entry => entry.snapshot.atlArchiveRevision
  ?'revision:'+entry.snapshot.atlArchiveRevision:'legacy:'+canonical(entry.snapshot);
const same = (a,b) => canonical(a)===canonical(b);
const validDate=value=>value===null||(typeof value==='string'&&value.length<=30&&Number.isFinite(Date.parse(value)));
export function examVersionFromRow(row) {
  if(!row||row.usageOnly)return null;
  return {title:row.snapshot.titulo||row.title,snapshot:row.snapshot,savedAt:row.savedAt??null};
}
export function mergeExamVersions(...lists) {
  const versions=new Map();
  for(const entry of lists.flat()){
    if(!entry)continue;
    const key=versionKey(entry),previous=versions.get(key);
    if(!previous)versions.set(key,entry);
    else {
      if(!same(previous.snapshot,entry.snapshot))throw Error('Dos documentos distintos declaran la misma revisión de examen.');
      // A repeated copy can supply a real date missing from a legacy copy.
      const savedAt=[previous.savedAt,entry.savedAt].filter(Boolean).sort()[0]??null;
      versions.set(key,{title:previous.snapshot.titulo||[previous.title,entry.title].sort()[0],snapshot:previous.snapshot,savedAt});
    }
  }
  return [...versions.values()];
}
export function validateExamVersionArchive(row,validateSnapshot=validateExamStructure) {
  if(Object.hasOwn(row,'savedAt')&&(!validDate(row.savedAt)||row.usageOnly))
    throw Error('Fecha de versión de examen inválida.');
  if(!Object.hasOwn(row,'versions'))return row;
  if(row.usageOnly||!Array.isArray(row.versions))throw Error('Archivo de versiones de examen inválido.');
  const keys=new Set([versionKey(examVersionFromRow(row))]);
  for(const entry of row.versions){
    if(!entry||typeof entry!=='object'||Array.isArray(entry)||Object.keys(entry).length!==3||
       !['title','snapshot','savedAt'].every(key=>Object.hasOwn(entry,key))||
       typeof entry.title!=='string'||!validDate(entry.savedAt))throw Error('Versión de examen inválida.');
    validateSnapshot(entry.snapshot);
    if(entry.snapshot.atlArchiveRevision&&entry.snapshot.atlArchiveId!==row.id)
      throw Error('Versión referida a otro examen.');
    const key=versionKey(entry);
    if(keys.has(key))throw Error('Revisión de examen repetida.');
    keys.add(key);
  }
  return row;
}
export function archiveNextExamVersion(existing,id,title,snapshot,savedAt) {
  const next={id,title,snapshot,savedAt};
  if(existing){
    validateExamVersionArchive(existing);
    const previous=examVersionFromRow(existing);
    if(previous){
      const combined=mergeExamVersions(existing.versions??[],[previous],[examVersionFromRow(next)]);
      const key=versionKey(examVersionFromRow(next));
      next.versions=combined.filter(entry=>versionKey(entry)!==key);
    }
  }
  return validateExamVersionArchive(next);
}
// Exact restore of a document already present in both workspaces must not
// throw away its later full versions. A reduced reference is never promoted
// into a full version. The original withdrawal policy remains authoritative.
export function retainExamVersions(local,incoming) {
  if(!local||!incoming||local.usageOnly||(!local.versions&&!Object.hasOwn(local,'savedAt')&&!incoming.versions&&!Object.hasOwn(incoming,'savedAt')))
    return incoming;
  validateExamVersionArchive(local);validateExamVersionArchive(incoming);
  const target=incoming.usageOnly?{
    ...local,title:incoming.title,usage:incoming.usage??incoming.snapshot,
    syncSuppressed:Boolean(incoming.syncSuppressed),usageOnly:false
  }:{...incoming};
  const current=examVersionFromRow(target);
  const merged=mergeExamVersions(target.versions??[],local.versions??[],[examVersionFromRow(local)],[current]);
  const key=versionKey(current);
  const sameCurrent=merged.find(entry=>versionKey(entry)===key);
  if(sameCurrent.savedAt!==null)target.savedAt=sameCurrent.savedAt;
  target.versions=merged.filter(entry=>versionKey(entry)!==key);
  return validateExamVersionArchive(target);
}
export function examVersionsForRow(row) {
  if(!row||row.usageOnly)return [];
  validateExamVersionArchive(row);
  return [{...examVersionFromRow(row),current:true},...(row.versions??[]).slice().reverse().map(entry=>({...entry,current:false}))];
}
