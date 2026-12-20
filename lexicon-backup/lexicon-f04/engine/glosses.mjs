// F01: conservative source-bound gloss proposals. No language substitution.
const string=v=>typeof v==='string'&&v.trim()?v.trim():null;
const norm=v=>v.normalize('NFC').trim().replace(/\s+/gu,' ').toLocaleLowerCase('es');
const safeShort=(short,full)=>{if(!short)return full;const opens=(short.match(/\(/g)??[]).length,closes=(short.match(/\)/g)??[]).length;return opens>closes?short.slice(0,short.lastIndexOf('(')).trim()||full:short;};
const exact=(g)=>JSON.stringify([g.sourceKey,g.model,g.head]);
// R03 experimental source-bound short-gloss repair, independent of sense selection.
// A changed fingerprint, source text or short gloss disables the repair.
const shortRepairs=Object.freeze({
 '13824':{fingerprint:JSON.stringify(['mitto','lego','mītto']),short:'1',full:'I. 1. enviar 2. transmitir 3. proporcionar 4. arrojar, lanzar II. dejar ir, abandonar',text:'enviar'},
 '5571':{fingerprint:JSON.stringify(['credo','lego','crēdo']),short:'1',full:'I. 1. confiar en préstamo 2. tener por verdadero 3. creer II. tener confianza, fiarse',text:'confiar en préstamo; creer, tener por verdadero; confiar, fiarse'},
 '22551':{fingerprint:JSON.stringify(['trans','inv','trāns']),short:'+ Acc',full:'+ Acc. : del otro lado de',text:'del otro lado de (+ Ac.)'}
});
const lexicalShort=(id,row,f)=>{
 const s=shortRepairs[id];
 return s&&f===s.fingerprint&&row[2]===s.short&&row[4]===s.full?s.text:safeShort(row[2],row[4]);
};
const r1={
 '13207':{fingerprint:JSON.stringify(['manumissio','miles','mănūmīssĭo']),es:'manumisión, liberación de un esclavo; perdón',va:'manumissió, alliberament d’un esclau; perdó',source:'R1: Gaffiot 1934, p. 948; Lewis & Short, s.v. manumissio'},
 '2879':{fingerprint:JSON.stringify(['bos','miles','bōs']),va:'bou, vaca',source:'R1: equivalencia editorial de bos'}
};
export function createGlossResolver(catalogue,valencian){
 if(catalogue.schema!=='collatinus-school-glosses/1'||catalogue.language!=='es'||valencian.schema!=='lexicon-f01-va-exact/1')throw Error('Invalid gloss sources');
 const index=new Map();for(const row of catalogue.rows){if(index.has(row[1]))throw Error('Duplicate glossary ID');index.set(row[1],row);}
 const va=new Map(Object.entries(valencian.translations));
 return function resolve(candidate,locale='es'){
  if(!['es','va'].includes(locale))throw TypeError('Expected es or va');
  const g=candidate.gloss,alternatives=[],references=[];let mismatch=false;
  if(g&&candidate.source==='Collatinus'&&String(candidate.sourceId)===g.sourceId){
   const id=g.sourceId,f=exact(g),r=index.get(id),s=r1[id];
   if(r&&r[0]!==f||s&&s.fingerprint!==f)mismatch=true;
   if(g.resolved?.text)references.push({source:'Collatinus',language:g.resolved.language,text:g.resolved.text,sourceId:g.resolved.sourceId,links:g.references});
   if(!mismatch){
    const es=[];const add=(array,text,source,details={})=>{if(string(text))array.push({text:text.trim(),source,...details,certified:false,selected:null});};
    if(r)add(es,lexicalShort(id,r,f),'Collatinus: catálogo escolar fijado',{note:r[3],full:r[4],...(lexicalShort(id,r,f)!==safeShort(r[2],r[4])?{originalShort:r[2]}:{}),fingerprint:f});
    if(s?.es)add(es,s.es,s.source,{fingerprint:f});
    if(g.resolved?.language==='es'&&g.resolved.sourceId===id)add(es,safeShort(g.short,g.resolved.text),'Collatinus: glosa original castellana',{note:g.note,full:g.resolved.text,fingerprint:f});
    if(g.resolved?.language==='es'&&g.resolved.sourceId!==id)add(es,safeShort(g.short,g.resolved.text),'Collatinus: remisión castellana',{sourceId:g.resolved.sourceId,links:g.references,reviewRequired:true});
    if(locale==='es'){alternatives.push(...es);for(const a of es){if(a.full&&a.full!==a.text&&a.full.includes(';'))add(alternatives,a.full,a.source+' (glosa íntegra)',{reviewRequired:true,fingerprint:f});}}
    else{
     if(s?.va)add(alternatives,s.va,s.source,{fingerprint:f});
     for(const a of es){const value=va.get(norm(a.text));if(value)add(alternatives,value,'Equivalencia valenciana textual del repertorio legado',{via:a,reviewRequired:true});}
    }
   }
  }
  // Deduplicate only identical displayed texts, preserve source trails.
  const unique=new Map();for(const row of alternatives){const prior=unique.get(row.text);if(prior)prior.otherSources.push(row);else unique.set(row.text,{...row,otherSources:[]});}
  const proposals=[...unique.values()];
  return {locale,status:mismatch?'identity-mismatch':proposals.length?'proposals':'pending',proposals,references,selected:null,certified:false,
   reason:mismatch?'La huella de la glosa no coincide':proposals.length?null:'Sin glosa local en la lengua solicitada; consulta explícita o corrección docente'};
 };
}
