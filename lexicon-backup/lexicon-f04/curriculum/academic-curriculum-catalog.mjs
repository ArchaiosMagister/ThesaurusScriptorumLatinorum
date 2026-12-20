// C06: reuse the existing annual profile contract, with document-backed consultation.
// This catalog cannot activate future generation or infer grammatical eligibility.
import {createAcademicProfiles,currentYear,futureYear} from './academic-profiles.mjs';
const courses=['latin4','latin1','greek1'];
const freeze=o=>{if(o&&typeof o==='object'){for(const v of Object.values(o))freeze(v);Object.freeze(o);}return o;};
export function createAcademicCurriculumCatalog(data){
 if(data?.schema!=='academic-curriculum-catalog/C06'||data.private!==true||data.activation!==false||!Array.isArray(data.programs)||!Array.isArray(data.profiles))throw Error('Invalid private curriculum catalog');
 const acad=createAcademicProfiles(data.profiles),programs=new Map();
 for(const row of data.programs){
  const profile=acad.get(row.year),k=[row.year,row.course,row.locale].join('/');
  if(!courses.includes(row.course)||!['es','va'].includes(row.locale)||programs.has(k)||!row.document||!(/^[a-f0-9]{64}$/.test(row.sha256))||!Array.isArray(row.units))throw Error('Invalid documentary curriculum');
  const first=row.course==='latin4'?1:0,max=profile.maxUnits[row.course];
  if(row.units.length!==max-first+1)throw Error('Incomplete unit list');
  row.units.forEach((u,i)=>{
   if(u.unit!==first+i||u.introductory!==(u.unit===0)||!u.title||!Number.isInteger(u.headingParagraph)||!Number.isInteger(u.contentsParagraph)||u.contentsParagraph<=u.headingParagraph||!u.topics?.length)throw Error('Invalid unit anchor');
   let last=u.contentsParagraph;for(const t of u.topics){if(typeof t.text!=='string'||!t.text||!Number.isInteger(t.paragraph)||t.paragraph<=last)throw Error('Invalid topic anchor');last=t.paragraph;}
  });
  programs.set(k,freeze(structuredClone(row)));
 }
 for(const y of [currentYear,futureYear])for(const c of courses)if(!programs.has([y,c,'es'].join('/')))throw Error('Missing annual curriculum');
 function syllabus(year,course,{locale='es',preview=false}={}){
  // Explicit year always required; future is consultation only.
  if(![currentYear,futureYear].includes(year)||!courses.includes(course)||!['es','va'].includes(locale))throw Error('Invalid academic request');
  if(year===futureYear&&!preview)throw Error('Future academic profile is not enabled');
  const program=programs.get([year,course,locale].join('/'));if(!program)throw Error('Missing documentary language; no silent substitution');
  return program;
 }
 function examUnits(year,course,options={}){
  return syllabus(year,course,options).units.filter(u=>!u.introductory).map(u=>`UD${u.unit}`);
 }
 function contents(year,course,selected,{locale='es',preview=false,cumulative=true}={}){
  const program=syllabus(year,course,{locale,preview});
  if(!Array.isArray(selected)||selected.some(u=>!Number.isInteger(u)||!program.units.some(r=>r.unit===u)))throw Error('Invalid selected unit');
  const chosen=new Set(selected),limit=Math.max(-1,...chosen);
  return program.units.filter(u=>cumulative?u.unit<=limit:chosen.has(u.unit));
 }
 // Lexical requirements always delegate to the C04 explicit-list mechanism.
 // Topic titles and all vocabulary occurring in a workbook are NOT requirements.
 const required=(year,course,unit,opts={})=>acad.active(year,course,unit,opts);
 return Object.freeze({syllabus,examUnits,contents,required,storageKey:acad.storageKey});
}
