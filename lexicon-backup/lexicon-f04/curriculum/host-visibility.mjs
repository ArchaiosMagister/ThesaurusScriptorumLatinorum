// Independent curriculum. General Lexicon is not imported here.
// Only explicitly confirmed exact identity assignments can hide a gloss.
export function requiredVisibility({curriculum,candidateKey,course,unit,hideRequired=false}={}){
 if(typeof curriculum?.membership!=='function'||typeof candidateKey!=='string'||typeof hideRequired!=='boolean')throw TypeError('Perfil curricular explícito requerido');
 const membership=curriculum.membership(candidateKey,course,unit,{includeReserve:false});
 return {status:membership.status,showGloss:!(hideRequired&&membership.status==='required'),rows:membership.rows,unassignedCount:membership.unassignedCount};
}
