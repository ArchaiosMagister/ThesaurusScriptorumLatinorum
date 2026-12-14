import { validateExamStructure } from './exam-file-validation.js';

// Full local snapshots, not the reduced Dropbox usage projection. A version
// without a recorded save date remains undated. No automatic pruning.
// A withdrawal only removes a snapshot from the versions catalogue: the
// independent archive and academic history keep their exact documents.
const canonical = value => JSON.stringify(value,(_,item)=>item&&typeof item==='object'&&!Array.isArray(item)
  ?Object.fromEntries(Object.keys(item).sort().map(key=>[key,item[key]])):item);
const versionKey = entry => entry.snapshot.atlArchiveRevision
  ?'revision:'+entry.snapshot.atlArchiveRevision:'legacy:'+canonical(entry.snapshot);
const same = (a,b) => canonical(a)===canonical(b);
const validDate=value=>value===null||(typeof value==='string'&&value.length<=30&&Number.isFinite(Date.parse(value)));
export function examVersionFromRow(row) {
  if(!row||row.usageOnly)return null;
  return {title:row.snapshot.titulo||row.title,snapshot:row.snapshot,savedAt:row.savedAt??null,
    ...(row.versionRetired===true&&{retired:true})};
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
      versions.set(key,{title:previous.snapshot.titulo||[previous.title,entry.title].sort()[0],snapshot:previous.snapshot,savedAt,
        ...((previous.retired===true||entry.retired===true)&&{retired:true})});
    }
  }
  return [...versions.values()];
}
export function validateExamVersionArchive(row,validateSnapshot=validateExamStructure) {
  if(Object.hasOwn(row,'savedAt')&&(!validDate(row.savedAt)||row.usageOnly))
    throw Error('Fecha de versión de examen inválida.');
  if(Object.hasOwn(row,'versionRetired')&&(row.versionRetired!==true||row.usageOnly))
    throw Error('Retirada de versión de examen inválida.');
  if(!Object.hasOwn(row,'versions'))return row;
  if(row.usageOnly||!Array.isArray(row.versions))throw Error('Archivo de versiones de examen inválido.');
  const keys=new Set([versionKey(examVersionFromRow(row))]);
  for(const entry of row.versions){
    if(!entry||typeof entry!=='object'||Array.isArray(entry)||
       Object.keys(entry).length!==(Object.hasOwn(entry,'retired')?4:3)||
       !['title','snapshot','savedAt'].every(key=>Object.hasOwn(entry,key))||
       (Object.hasOwn(entry,'retired')&&entry.retired!==true)||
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
      if(combined.find(entry=>versionKey(entry)===key)?.retired===true)next.versionRetired=true;
      next.versions=combined.filter(entry=>versionKey(entry)!==key);
    }
  }
  return validateExamVersionArchive(next);
}
// A delivery is an immutable complete local revision, not another working
// version. It uses the same protected archive and restore rules as retired
// revisions, but is addressed by the explicit academic record.
export function archiveExamDelivery(existing,id,title,snapshot,savedAt) {
  validateExamStructure(snapshot);
  if(snapshot.atlArchiveId!==id||!snapshot.atlArchiveRevision||!validDate(savedAt)||savedAt===null)
    throw Error('Identidad de entrega de examen inválida.');
  if(existing&&existing.id!==id)throw Error('La entrega pertenece a otro documento.');
  if(existing)validateExamVersionArchive(existing);
  if(!existing||existing.usageOnly){
    const next={...existing,id,title:existing?.title??(snapshot.titulo||title),snapshot,savedAt,versionRetired:true,
      ...(existing&&{usageOnly:false,usage:existing.usage??existing.snapshot})};
    return validateExamVersionArchive(next);
  }
  const entry={title:snapshot.titulo||title,snapshot,savedAt,retired:true};
  if(examVersionFromRow(existing).snapshot.atlArchiveRevision===snapshot.atlArchiveRevision||
      (existing.versions??[]).some(version=>version.snapshot.atlArchiveRevision===snapshot.atlArchiveRevision))
    throw Error('La revisión de entrega ya existe.');
  return validateExamVersionArchive({...existing,versions:[...(existing.versions??[]),entry]});
}
export function deliveredExamRevision(row,revision) {
  if(!row||row.usageOnly||typeof revision!=='string'||!revision)return undefined;
  validateExamVersionArchive(row);
  const candidates=[examVersionFromRow(row),...(row.versions??[])];
  const found=candidates.find(entry=>entry.snapshot.atlArchiveRevision===revision);
  if(!found)return undefined;
  validateExamStructure(found.snapshot);
  if(found.snapshot.atlArchiveId!==row.id)throw Error('Identidad de entrega incoherente.');
  return found.snapshot;
}

// Exact restore of a document already present in both workspaces must not
// throw away its later full versions. A reduced reference is never promoted
// into a full version. The original withdrawal policy remains authoritative.
export function retainExamVersions(local,incoming) {
  if(!local||!incoming||local.usageOnly||(!local.versions&&!Object.hasOwn(local,'savedAt')&&!local.versionRetired&&
    !incoming.versions&&!Object.hasOwn(incoming,'savedAt')&&!incoming.versionRetired))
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
  if(sameCurrent.retired===true)target.versionRetired=true;
  else delete target.versionRetired;
  target.versions=merged.filter(entry=>versionKey(entry)!==key);
  return validateExamVersionArchive(target);
}
export function examVersionsForRow(row) {
  if(!row||row.usageOnly)return [];
  validateExamVersionArchive(row);
  return [{...examVersionFromRow(row),current:true},...(row.versions??[]).slice().reverse().map(entry=>({...entry,current:false}))]
    .filter(entry=>entry.retired!==true);
}

// Catalogue projection is intentionally cheap; the selected document is
// validated in full before opening or withdrawing a version.
export function visibleExamVersionCount(row) {
  return !row||row.usageOnly?0:Number(row.versionRetired!==true)+
    (row.versions??[]).filter(entry=>entry.retired!==true).length;
}

// Status is read from actual academic records, never inferred from title,
// Latin equality, author or the presence of a saved file.
export function completedExamIds(records) {
  return new Set(records.filter(([key,row])=>row.documentId&&(
    (key.startsWith('atl-v1:docente:exam:')&&row.status==='held')||
    (key.startsWith('atl-v1:docente:notebook:')&&row.editor==='examinator'&&
      ['delivered','archived'].includes(row.status)))).map(([,row])=>row.documentId));
}

// Explicit withdrawal with an exact compare-and-write precondition. null
// means all currently visible versions. A new explicit save is a new revision
// and may appear in the catalogue; withdrawn revisions stay withdrawn even
// when an older complete backup is restored.
export function retireExamVersions(row,expected,index=null) {
  const actual=examVersionsForRow(row);
  if(!actual.length||!Array.isArray(expected)||!same(actual,expected))
    throw Error('Las versiones han cambiado o ya no están disponibles. Vuelve a abrir el archivo.');
  if(index!==null&&(!Number.isInteger(index)||index<0||index>=actual.length))
    throw Error('Selecciona una versión válida.');
  const keys=new Set((index===null?actual:[actual[index]]).map(versionKey));
  const next={...row};
  if(keys.has(versionKey(examVersionFromRow(row))))next.versionRetired=true;
  if(row.versions)next.versions=row.versions.map(entry=>keys.has(versionKey(entry))?{...entry,retired:true}:entry);
  return validateExamVersionArchive(next);
}
