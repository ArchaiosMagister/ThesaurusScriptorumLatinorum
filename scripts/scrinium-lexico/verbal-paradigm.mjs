// Offline, renderer-neutral prototype. No mutations to lemmata or saved vocabulary.
// Source-backed forms are candidates, not certified. Unknown != absent.
export const MODEL_CONJUGATIONS=Object.freeze({"amo":"1ª","do":"1ª","imitor":"1ª","moneo":"2ª","licet":"2ª","uereor":"2ª","lego":"3ª","dico":"3ª","sequor":"3ª","capio":"mx.","facio":"mx.","patior":"mx.","morior":"mx.","audio":"4ª","scio":"4ª","potior":"4ª","fero":"irr.","aio":"irr.","uolo":"irr.","nolo":"irr.","malo":"irr.","sum":"irr.","absum":"irr.","possum":"irr.","prosum":"irr.","fio":"irr.","eo":"irr.","edo":"irr."});
const DEPONENT_MODELS=new Set(["imitor","uereor","sequor","patior","morior","potior"]);
const FORM_CODES=Object.freeze({present:121,impersonalPresent:123,perfect:139,impersonalPerfect:141,supine:265,participle:303,deponentParticiple:375});
const normalize=s=>String(s??"").normalize("NFD").replace(/\p{M}/gu,"").replace(/æ/gi,"ae").replace(/œ/gi,"oe").toLowerCase().replace(/v/g,"u").replace(/j/g,"i").replace(/\s+/g," ").trim();
const unknown=(reason)=>({state:"unknown",evidence:reason});
const na=()=>({state:"not-applicable",evidence:"periphrastic-layout"});
function fromStem(row,field,code,suffix,aux=""){
 const stems=String(row.source[field]||"").split(",").map(normalize).filter(s=>/^[a-z]+$/u.test(s));
 if(!stems.length)return unknown("no-explicit-lexical-stem");
 const matches=(row.forms[code]||[]).filter(f=>stems.some(stem=>normalize(f)===stem+suffix));
 if(!matches.length)return unknown("generated-form-does-not-match-lexical-stem");
 return {state:"source-backed",form:matches[0]+aux,alternatives:matches.slice(1).map(f=>f+aux),evidence:"explicit-collatinus-stem"};
}
export function resolveVerbalParadigm(row,reviewed={}){
 if(!row||!Object.hasOwn(MODEL_CONJUGATIONS,row.model)||row.source?.[1]!==row.model)
   throw Error("Identidad verbal o modelo sin revisar");
 if(Object.hasOwn(reviewed,row.key)){
   const r=reviewed[row.key];
   if(r.key!==row.key||r.model!==row.model||r.uid!==row.uid||r.sourceLine!==row.line)throw Error("Excepción para otra identidad léxica");
   return {key:row.key,model:row.model,uid:row.uid,conjugation:r.conjugation,kind:r.kind,parts:JSON.parse(JSON.stringify(r.parts)),gaffiotId:r.gaffiotId,reviewed:true};
 }
 const kind=DEPONENT_MODELS.has(row.model)?"periphrastic":row.model==="licet"||/\bimpers\b|3ème personne|3e personne/iu.test(row.source[4])?"impersonal":row.model==="fio"||/\p{L}+us\s+sum\b/iu.test(row.source[4])?"periphrastic":"active";
 const code=kind==="impersonal"?FORM_CODES.impersonalPresent:FORM_CODES.present;
 const exact=(row.forms[code]||[]).find(f=>normalize(f)===normalize(row.head));
 const present=exact?{state:"source-backed",form:exact,evidence:"generated-present-matches-lexical-head"}:unknown("present-mismatch-or-unavailable");
 let perfect,supine;
 if(kind==="periphrastic"){
   perfect=fromStem(row,3,DEPONENT_MODELS.has(row.model)?FORM_CODES.deponentParticiple:FORM_CODES.participle,"us"," sum");
   supine=na();
 }else{
   perfect=fromStem(row,2,kind==="impersonal"?FORM_CODES.impersonalPerfect:FORM_CODES.perfect,kind==="impersonal"?"it":"i");
   supine=kind==="impersonal"?unknown("impersonal-supine-not-established"):fromStem(row,3,FORM_CODES.supine,"um");
 }
 return {key:row.key,model:row.model,uid:row.uid,conjugation:MODEL_CONJUGATIONS[row.model],kind,parts:{present,perfect,supine},reviewed:false};
}
export function canFormatVerbalParadigm(p){
 if(!p?.reviewed||!Object.values(MODEL_CONJUGATIONS).includes(p.conjugation)||!["active","impersonal","periphrastic","perfect-only"].includes(p.kind))return false;
 const {present,perfect,supine}=p.parts||{};
 const validForm=x=>x?.state==="verified"&&typeof x.form==="string"&&x.form.trim().length>0;
 if(p.kind==="perfect-only")return p.conjugation==="irr."&&present?.state==="absent"&&validForm(perfect)&&supine?.state==="absent";
 if(!validForm(present)||!validForm(perfect))return false;
 return p.kind==="periphrastic"?supine?.state==="not-applicable":validForm(supine)||supine?.state==="absent";
}
export function formatVerbalParadigm(p,renderWord=word=>word){
 if(!canFormatVerbalParadigm(p))return null;
 const runs=[];
 const add=(text,italic)=>{if(text)runs.push({text,italic});};
 const addForm=(part,separator="")=>{
   if(separator)add(separator,false);
   add(part.form.split(" ").map(renderWord).join(" "),true);
 };
 if(p.kind==="perfect-only")addForm(p.parts.perfect);
 else {addForm(p.parts.present);addForm(p.parts.perfect,", ");}
 if(p.kind!=="periphrastic"){
   if(p.parts.supine.state==="absent")add(" –",false);
   else addForm(p.parts.supine,", ");
 }
 add(" ("+p.conjugation+")",false);
 return {text:runs.map(r=>r.text).join(""),runs};
}
