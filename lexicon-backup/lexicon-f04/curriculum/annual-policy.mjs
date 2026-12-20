/* C07: executable documentary gates, not a generator or authorization. */
import {createAcademicCurriculumCatalog} from './academic-curriculum-catalog.mjs';
import {currentYear,futureYear,storageKey} from './academic-profiles.mjs';
const years=[currentYear,futureYear],courses=['latin4','latin1','greek1'],scopes=['exam','review'];
const states=new Set(['conservar_historico_no_reemplazar','alta_ordinaria_preparada_no_importable','futuro_ordinario_preparado_inactivo','fuera_preparacion_ordinaria_conservar_evidencia','candidatura_focal_no_desbloqueada']);
const freeze=o=>{if(o&&typeof o==='object'){for(const v of Object.values(o))freeze(v);Object.freeze(o);}return o;};
const fail=(ok,msg)=>{if(!ok)throw Error(msg);};
const isRecord=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const opts=y=>({preview:y===futureYear});
export function createAnnualPolicy({catalog,ruleData,projectionData,bankData,bankPolicy}){
 const curricular=createAcademicCurriculumCatalog(catalog),ruleMap=new Map(),rows=new Map(),sourceRows=new Map();
 fail(ruleData?.schema==='academic-grammar-rules/C07'&&ruleData.private===true&&ruleData.activation===false&&Array.isArray(ruleData.rules),'Invalid rule set');
 fail(projectionData?.schema==='academic-projections/C07'&&projectionData.private===true&&projectionData.activation===false&&Array.isArray(projectionData.rows),'Invalid projections');
 fail(bankData?.schema==='academic-bank-policy/C06'&&bankData.activation===false&&typeof bankPolicy?.classify==='function','Invalid exclusion policy');
 function validateContext(year,course){fail(years.includes(year)&&courses.includes(course),'Unknown annual context');}
 function validateUnit(year,course,unit){validateContext(year,course);fail(Number.isInteger(unit)&&curricular.examUnits(year,course,opts(year)).includes('UD'+unit),'Invalid annual unit');}
 function validSource(b,year,course){
  if(!b||!hash(b.sha256)||typeof b.file!=='string')return false;
  if('startLine' in b)return year===futureYear&&catalog.grammarSources.some(g=>g.course===course&&g.file===b.file&&g.sha256===b.sha256&&g.startLine===b.startLine&&g.endLine===b.endLine);
  return catalog.programs.some(p=>p.year===year&&p.course===course&&p.locale==='es'&&p.document===b.file&&p.sha256===b.sha256&&p.units.some(u=>u.unit===b.unit&&u.headingParagraph===b.headingParagraph&&u.contentsParagraph===b.contentsParagraph));
 }
 for(const r of ruleData.rules){
  fail(courses.includes(r.course)&&typeof r.id==='string'&&/^[a-z0-9-]+$/.test(r.id)&&r.label&&!ruleMap.has(r.course+'/'+r.id),'Invalid rule');
  for(const [year,v] of [[currentYear,r.current],[futureYear,r.future]]){
   fail(isRecord(v),'Missing rule profile');
   for(const k of ['ordinaryFrom','guidedFrom'])if(v[k]!==null)validateUnit(year,r.course,v[k]);
   fail(v.basis===null&&year===currentYear&&v.ordinaryFrom===null&&v.guidedFrom===null||validSource(v.basis,year,r.course),'Unanchored rule');
  }
  ruleMap.set(r.course+'/'+r.id,freeze(structuredClone(r)));
 }
 for(const r of bankData.rows){fail(!sourceRows.has(r.id)&&hash(r.sha256),'Invalid source row');sourceRows.set(r.id,freeze(structuredClone(r)));}
 for(const r of projectionData.rows){
  validateContext(r.year,r.course);
  const key=r.year+'/'+r.id,src=sourceRows.get(r.id);
  fail(src&&src.course===r.course&&src.sha256===r.sha256&&!rows.has(key)&&(scopes.includes(r.scope)||r.scope==='no_web'&&r.state==='fuera_preparacion_ordinaria_conservar_evidencia')&&states.has(r.state)&&r.activated===false&&r.importable===false,'Invalid projection');
  fail(src.hold===r.hold&&src.caution===r.caution&&bankPolicy.classify(src).hold===r.hold,'Exposure mismatch');
  if(r.unit!==null)validateUnit(r.year,r.course,r.unit);
  if(r.state==='conservar_historico_no_reemplazar'){fail(r.year===currentYear,'Future historical activation');validateUnit(r.year,r.course,r.archivedUnit);}
  if(r.state==='alta_ordinaria_preparada_no_importable'||r.state==='futuro_ordinario_preparado_inactivo'){
   fail(r.year===(r.state.startsWith('alta')?currentYear:futureYear)&&r.unit!==null,'Invalid ordinary projection');
  }
  fail(Array.isArray(r.conditions)&&Array.isArray(r.originalBlocks),'Lost original restrictions');
  rows.set(key,freeze(structuredClone(r)));
 }
 fail(sourceRows.size===5117&&rows.size===10223,'Incomplete A36 corpus');
 function feature(year,course,unit,id){
  validateUnit(year,course,unit);
  const r=ruleMap.get(course+'/'+id);
  if(!r)return {id,status:'unmapped',ordinary:false,guided:false,basis:null};
  const v=year===currentYear?r.current:r.future;
  const ordinary=v.ordinaryFrom!==null&&unit>=v.ordinaryFrom,guided=v.guidedFrom!==null&&unit>=v.guidedFrom;
  return {...r,ordinary,guided,status:ordinary?'ordinary_reference':guided?'guided_only':v.ordinaryFrom===null&&v.guidedFrom===null?(year===currentYear?'unresolved_current':'not_enabled'):'later_unit',basis:v.basis};
 }
 function checkFeatures(year,course,unit,ids,{activity='ordinary'}={}){
  validateUnit(year,course,unit);fail(['ordinary','guided'].includes(activity),'Unknown activity');
  fail(Array.isArray(ids)&&ids.length>0&&ids.every(x=>typeof x==='string'),'Explicit feature set required');
  const items=[...new Set(ids)].map(id=>feature(year,course,unit,id));
  return {year,course,unit,activity,passesDocumentaryGate:items.every(x=>x.ordinary||(activity==='guided'&&x.guided)),items,productionAuthorized:false};
 }
 function features(year,course,unit){validateUnit(year,course,unit);return [...ruleMap.values()].filter(r=>r.course===course).map(r=>feature(year,course,unit,r.id));}
 function projection(year,course,id){validateContext(year,course);const row=rows.get(year+'/'+id);return row?.course===course?row:null;}
 function validateQuery(q){
  fail(isRecord(q),'Query missing');validateContext(q.year,q.course);fail(scopes.includes(q.scope)&&typeof q.cumulative==='boolean'&&['all','B','M','A'].includes(q.difficulty),'Invalid query');
  fail(Array.isArray(q.units)&&q.units.length>0&&new Set(q.units).size===q.units.length,'Invalid selection');for(const u of q.units)validateUnit(q.year,q.course,u);
  return {year:q.year,course:q.course,scope:q.scope,units:[...q.units].sort((a,b)=>a-b),cumulative:q.cumulative,difficulty:q.difficulty};
 }
 function inspect(q,{extraHolds=[]}={}){
  q=validateQuery(q);fail(Array.isArray(extraHolds)&&extraHolds.every(id=>projection(q.year,q.course,id)),'Foreign local hold');
  const local=new Set(extraHolds),end=Math.max(...q.units),selected=new Set(q.units),out=[];
  for(const r of rows.values()){
   if(r.year!==q.year||r.course!==q.course||r.scope!==q.scope||(q.difficulty!=='all'&&r.difficulty!==q.difficulty))continue;
   const unit=r.state==='conservar_historico_no_reemplazar'?r.archivedUnit:r.unit;
   if(unit===null||!(q.cumulative?unit<=end:selected.has(unit)))continue;
   const src=sourceRows.get(r.id),info=bankPolicy.classify(src);
   const ordinary=['conservar_historico_no_reemplazar','alta_ordinaria_preparada_no_importable','futuro_ordinario_preparado_inactivo'].includes(r.state);
   // This is a count of the prepared pool *without exposure holds*, not an eligibility certificate.
   const poolWithoutExposureHold=ordinary&&!info.hold&&!local.has(r.id);
   out.push({...r,effectiveUnit:unit,sourceText:src.text,origin:info.origin,source:info.source,localHold:local.has(r.id),poolWithoutExposureHold,productionAuthorized:false});
  }
  const priority=r=>r.origin.color==='blue'||r.origin.color==='green'?2:r.origin.color==='gray'?1:0;
  out.sort((a,b)=>Number(b.poolWithoutExposureHold)-Number(a.poolWithoutExposureHold)||priority(b)-priority(a)||a.effectiveUnit-b.effectiveUnit||a.id.localeCompare(b.id));
  const counts={all:out.length,withoutExposureHold:out.filter(r=>r.poolWithoutExposureHold).length,held:out.filter(r=>r.hold||r.localHold).length,states:{},origins:{}};
  for(const r of out){counts.states[r.state]=(counts.states[r.state]||0)+1;counts.origins[r.origin.color]=(counts.origins[r.origin.color]||0)+1;}
  return {query:q,counts,rows:out,productionAuthorized:false};
 }
 return Object.freeze({syllabus:curricular.syllabus,examUnits:curricular.examUnits,contents:curricular.contents,required:curricular.required,storageKey,feature,features,checkFeatures,projection,validateQuery,inspect});
}
// Do not reinterpret a historical grouped label as a new individual grammar unit.
export function inspectLegacyUnits(course,labels){
 fail(courses.includes(course)&&Array.isArray(labels),'Invalid legacy selection');
 const max={latin4:8,latin1:10,greek1:14}[course],confirmed=[],review=[];
 for(const raw of labels){const m=typeof raw==='string'&&/^UD(\d+)$/.exec(raw);if(m&&Number(m[1])>=1&&Number(m[1])<=max)confirmed.push(Number(m[1]));else review.push(raw);}
 return {confirmed:[...new Set(confirmed)].sort((a,b)=>a-b),review,canMigrateAutomatically:review.length===0,originalLabels:structuredClone(labels)};
}
