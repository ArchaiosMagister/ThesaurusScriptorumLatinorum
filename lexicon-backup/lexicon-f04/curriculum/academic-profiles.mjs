// A host-side contract, not part of the lexical engine. No implicit cross-year fallback.
export const currentYear='2026-2027';
export const futureYear='2027-2028';
const years=new Set([currentYear,futureYear]);
const freeze=value=>{if(value&&typeof value==='object'){for(const v of Object.values(value))freeze(v);Object.freeze(value);}return value;};
const courses=new Set(['latin4','latin1','greek1']);
export function unitEnd(label){
 if(label==='Básicas')return 0;
 if(label==='Preposiciones')return 4;
 if(!/^UDs?\s*\d+(?:\s*[-–—]\s*\d+)?$/u.test(label))return Infinity;
 return Math.max(...label.match(/\d+/gu).map(Number));
}
export function storageKey(year,course,domain){
 if(!years.has(year)||!courses.has(course)||!['required','grammar','bank','history','draft','settings','exclusions'].includes(domain))throw Error('Unknown academic profile key');
 return `examina-academic/1/${year}/${course}/${domain}`;
}
export function createAcademicProfiles(profiles){
 const index=new Map();
 for(const profile of profiles){
  if(profile.schema!=='academic-profile/1'||!years.has(profile.year)||index.has(profile.year))throw Error('Invalid academic profile');
  if(profile.year===futureYear&&profile.state!=='future-draft-disabled')throw Error('Future profile not authorized');
  const ids=new Set();for(const row of profile.rows){
   if(row.year!==profile.year||!courses.has(row.course)||ids.has(row.id)||typeof row.entry!=='string'||!row.entry||!row.meaning||!Number.isFinite(unitEnd(row.unit)))throw Error('Invalid academic assignment');
   ids.add(row.id);
  }
  index.set(profile.year,freeze(structuredClone(profile)));
 }
 function get(year=currentYear){const p=index.get(year);if(!p)throw Error('Missing requested academic profile');return p;}
 function active(year,course,unit,{preview=false}={}){
  const p=get(year);if(!courses.has(course)||!Number.isInteger(unit)||unit<1||unit>p.maxUnits[course])throw Error('Invalid unit');
  if(p.state==='future-draft-disabled'&&!preview)throw Error('Future academic profile is not enabled');
  return p.rows.filter(r=>r.course===course&&!r.reserve&&unitEnd(r.unit)<=unit);
 }
 return Object.freeze({get,active,storageKey});
}
