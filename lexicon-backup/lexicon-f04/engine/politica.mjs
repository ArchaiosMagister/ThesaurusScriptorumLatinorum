const meta=['rawLemma','sourceKey','model','rawGrammar'];
const sameIdentity=(anchor,native)=>meta.every(k=>anchor[k]===native[k]);
export function classifyReading(registry,key,native,reading){
  const target=registry.targets[key];
  return target&&sameIdentity(target,native)&&reading.surface===target.surface&&
    reading.sourceTagId===target.tag&&reading.sourceTag===target.rawTag?'auditoria':'original';
}

export function projectPrivate(registry,key,native,historical){
  const banned=registry.projections[key]??[];
  const rejected=[];
  const proposed=[];
  const projectionKey=(tag,surface)=>JSON.stringify([tag,surface]);
  const protectedNative=new Set();
  for(const reading of native.readings){
    if(classifyReading(registry,key,native,reading)==='auditoria'){
      protectedNative.add(projectionKey(reading.sourceTagId,reading.surface));
    }
  }
  for(const reading of historical.readings){
    if(protectedNative.has(projectionKey(reading.sourceTagId,reading.surface))){
      rejected.push({reading,reason:'lectura original de auditoría'});
      continue;
    }
    const proof=reading.editorialCorrection;
    if(proof?.kind==='replace-incorrect-radical'){
      const original=reading.originalReading;
      const match=banned.some(row=>sameIdentity(row,native)&&row.reviewId===proof.id&&
        row.tag===reading.sourceTagId&&row.tag===original?.sourceTagId&&row.original===original?.surface&&row.projected===reading.surface);
      if(!match)throw Error('Proyección de radical sin vínculo verificable en el ensayo.');
      rejected.push({reading,reason:'proyección histórica en reserva'});
      continue;
    }
    proposed.push(reading);
  }
  return {original:native,consulta:proposed,revision:rejected,selected:null,certified:false,apply:false};
}
