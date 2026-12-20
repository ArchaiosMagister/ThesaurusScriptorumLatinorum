// A curricular service; never import this in the general lexical engine.
export const PIN=Object.freeze({commit:'c8ee78ed5314a50c0baca1116acd4c464507bdf1',blob:'d838e5c4a58f96bbbe4335fdb9cddb6fdb1ed66c',revision:'2026-12-11',fnv:'1fbfbc61',length:10406});
function fnv(s){let x=2166136261;for(let i=0;i<s.length;i++)x=Math.imul(x^s.charCodeAt(i),16777619)>>>0;return x.toString(16).padStart(8,'0');}
export function parseRequired(text){
 if(text.length!==PIN.length||fnv(text)!==PIN.fnv)throw Error('Curricular source fingerprint mismatch');
 let course,unit;const rows=[];
 for(const line of text.split('\n')){if(!line)continue;if(line.startsWith('#')){[course,unit]=line.slice(1).split('/');continue;}const [entry,meaning,...rest]=line.split('\t');if(!course||!unit||!entry||!meaning||rest.length)throw Error('Invalid curricular row');rows.push(Object.freeze({id:`2026-12-11/${course}/${unit}/${rows.length}`,course,unit,entry,meaning}));}
 if(rows.length!==416)throw Error('Unexpected curricular count');return Object.freeze(rows);
}
const endUnit=unit=>unit==='Básicas'?0:unit==='Preposiciones'?4:Number(unit.match(/\d+$/u)?.[0]);
export function createRequiredVocabulary(rows,{identityAssignments=[]}={}){
 const byId=new Map(rows.map(r=>[r.id,r]));const assignments=new Map();
 for(const a of identityAssignments){if(!byId.has(a.rowId)||a.confirmed!==true||typeof a.candidateKey!=='string')throw Error('Explicit row identity confirmation required');if(assignments.has(a.rowId))throw Error('Repeated assignment');assignments.set(a.rowId,a.candidateKey);}
 function active(course,unit,{includeReserve=false}={}){if(!['latin1','latin4','greek1'].includes(course)||!Number.isInteger(unit)||unit<1||unit>({latin4:10,latin1:10,greek1:14}[course]))throw TypeError('Invalid curricular scope');return rows.filter(r=>r.course===course&&endUnit(r.unit)<=unit&&(course!=='latin4'||includeReserve||endUnit(r.unit)<9));}
 function membership(key,course,unit,options={}){const eligible=active(course,unit,options);const matched=eligible.filter(r=>assignments.get(r.id)===key);return {status:matched.length?'required':eligible.some(r=>!assignments.has(r.id))?'unresolved':'not-required',rows:matched,unassignedCount:eligible.filter(r=>!assignments.has(r.id)).length};}
 return Object.freeze({revision:PIN.revision,rows,active,membership});
}
export async function loadRequiredVocabulary(options){const r=await fetch(new URL('./exigible-20261211.tsv',import.meta.url));if(!r.ok)throw Error('Curricular source unavailable');return createRequiredVocabulary(parseRequired(await r.text()),options);}
