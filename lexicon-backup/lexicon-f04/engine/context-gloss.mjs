import {teacherKey,teacherHeads,formatCompatible} from './teacher-general.mjs';
// Only approved, selected bank occurrences. This is display evidence, not a
// lexical identity assignment, a curriculum row or a durable correction.
const norm=value=>String(value??'').normalize('NFC').trim().replace(/\s+/gu,' ').replace(/[-—−]/gu,'–');
export function sourceForm(value,language){
 return language==='grc'?String(value).normalize('NFC'):String(value).normalize('NFD').replace(/[\u0300-\u036f]/gu,'').replace(/æ/giu,'ae').replace(/œ/giu,'oe').toLowerCase().replace(/[^a-z]/gu,'').replace(/v/gu,'u');
}
const protectedCandidate=c=>c?.citation?.referenceOnly||c?.references?.length||c?.corrections?.some(y=>y.state!=='absent');
const overlap=(a,b)=>a.start<b.end&&b.start<a.end;
export function contextGlossEvidence({scope,records,record,view,analysisStatus,contexts=[],year,course,documentScope,journalStatus,manual=false}){
 const fail=reason=>({status:'withheld',reason});
 if(manual||journalStatus!=='ok'||record.stamp?.locked||record.error||record.result?.audit?.length||record.result?.candidates?.some(protectedCandidate))return fail('protected-or-unavailable');
 if(!view||view.partial||!view.candidate||analysisStatus==='alternatives')return fail('ordinary-identity-not-resolved');
 const c=view.candidate;
 if(c.lemmaStatus!=='engine-attested'||c.exact===false||protectedCandidate(c)||!c.citation||c.citation.status!=='proposal')return fail('native-identity-not-eligible');
 if(scope.protectedRanges?.some(r=>overlap(r,record.span)))return fail('protected-range');
 if(!Array.isArray(contexts)||!Array.isArray(records))return fail('invalid-context-source');
 const ranges=contexts.filter(r=>r&&Number.isInteger(r.start)&&Number.isInteger(r.end)&&r.start>=0&&r.end<=scope.text.length&&r.start<=record.span.start&&r.end>=record.span.end);
 if(ranges.length!==1)return fail('no-unique-approved-context');
 const ctx=ranges[0];
 if(ctx.approved!==true||year!=='2026-2027'||ctx.year!==year||!ctx.id||ctx.scope!==documentScope||!['review','exam'].includes(ctx.scope)||ctx.course!==course||scope.text.slice(ctx.start,ctx.end)!==ctx.text||(scope.language==='grc')!==(course==='greek1')||!['greek1','latin4','latin1'].includes(course))return fail('wrong-context');
 const form=sourceForm(record.span.exact,scope.language);
 if(!Array.isArray(ctx.glosses))return fail('invalid-context-source');
 const gloss=ctx.glosses.filter(g=>g?.form===form);
 if(gloss.length!==1)return fail('no-unique-source-gloss');
 // A source spelling occurring twice is not a unique textual anchor.
 const same=records.filter(r=>ctx.start<=r.span.start&&ctx.end>=r.span.end&&sourceForm(r.span.exact,scope.language)===form);
 if(same.length!==1)return fail('repeated-anchor');
 const {original}=gloss[0];
 if(!Array.isArray(original)||original.length!==4||!original.every(v=>typeof v==='string')||!original[0].trim()||!original[1].trim())return fail('invalid-source-gloss');
 const [lemma,entry,es,va]=original;
 const heads=teacherHeads(entry,scope.language);
 const k=v=>teacherKey(v,scope.language);
 // The exact school head (including Greek breathing and accent) is primary;
 // the old Greek lemma key could be unaccented, so never use it alone.
 if(!heads.some(h=>k(h)===k(c.lemma)))return fail('school-head-mismatch');
 if(scope.language==='la'&&k(lemma)!==k(c.lemma))return fail('source-lemma-mismatch');
 const matches=(record.result?.candidates??[]).filter(n=>n.lemmaStatus==='engine-attested'&&n.exact!==false&&heads.some(h=>k(h)===k(n.lemma)));
 if(matches.length!==1||matches[0].key!==c.key||matches.some(protectedCandidate))return fail('native-homograph');
 // Require full citation compatibility or an existing audited teacher witness;
 // no new interpretation of incomplete school heads. Same-head verb labels
 // are permitted only when the explicit conjugation agrees with native citation.
 const canonical=v=>scope.language==='la'?k(norm(v)):norm(v);
 const explicit=(v)=>String(v).match(/\((?:[1-4]ª|mx\.|irr\.)\)/u)?.[0];
 const comparable=canonical(entry)===canonical(c.citation.entry)||formatCompatible(entry,c.citation,scope.language)||
  scope.language==='la'&&c.citation.category==='verb'&&!!explicit(entry)&&explicit(entry)===explicit(c.citation.entry)&&/^[^,]+\s+\((?:[1-4]ª|mx\.|irr\.)\)$/u.test(entry)||
  (view.teacher??[]).some(t=>canonical(t.entry)===canonical(entry)&&t.candidateRelations?.some(rel=>rel.key===c.key&&rel.uniqueNativeHead&&!rel.reviewOnly));
 if(!comparable)return fail('citation-not-corroborated');
 const meaning=scope.locale==='va'?va:es;
 if(typeof meaning!=='string'||!meaning.trim())return fail('missing-localized-gloss');
 return {status:'proposed',identity:c.key,meaning,source:'Glosa contextual del banco aprobado',evidence:{id:ctx.id,year:ctx.year,course:ctx.course,scope:ctx.scope,anchor:{...record.span},entry,original:[...original]},certified:false};
}
