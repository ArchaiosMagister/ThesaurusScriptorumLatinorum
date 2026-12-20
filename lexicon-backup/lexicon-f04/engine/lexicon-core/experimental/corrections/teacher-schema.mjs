// Typed teacher-owned lexical records. All supplied forms and labels are
// teacher assertions, not source attestations or engine-certified paradigms.
import {pinnedCandidateIdentity,pinnedDictionaryIdentity} from './migration-identities.mjs';
export const TYPED_FIELDS=Object.freeze(['lexicalDefinition','senseDefinition','paradigm']);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[45][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const languages=['la','grc'];
const assert=(ok,msg)=>{if(!ok)throw Error(msg);};
const shape=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const text=(s,n)=>typeof s==='string'&&s.trim()===s&&s.length>0&&s.length<=n&&!/[\u0000-\u001f\u007f<>]/u.test(s);
function parseId(s){try{const a=JSON.parse(s);return Array.isArray(a)&&JSON.stringify(a)===s?a:null;}catch{return null;}}
export function teacherIdentity(kind,language,id){
 assert(['teacher-entry','sense'].includes(kind)&&languages.includes(language)&&typeof id==='string'&&uuid.test(id),'Invalid teacher lexical UUID');
 return JSON.stringify([kind==='teacher-entry'?'lexicon-teacher-entry/1':'lexicon-teacher-sense/1',language,id]);
}
export function parseTeacherIdentity(id){
 const a=parseId(id);
 if(!a||a.length!==3||!['lexicon-teacher-entry/1','lexicon-teacher-sense/1'].includes(a[0])||!languages.includes(a[1])||typeof a[2]!=='string'||!uuid.test(a[2]))return null;
 return {kind:a[0]==='lexicon-teacher-entry/1'?'teacher-entry':'sense',language:a[1],id:a[2],targetId:id};
}
export function validLexicalParent({kind,language,targetId}={}){
 if(!languages.includes(language)||typeof targetId!=='string')return false;
 if(kind==='lemma'){const p=pinnedCandidateIdentity(targetId)??pinnedDictionaryIdentity(targetId);return p?.language===language;}
 if(kind==='teacher-entry'){const p=parseTeacherIdentity(targetId);return p?.kind===kind&&p.language===language;}
 if(kind==='phrase'||kind==='name'){
  const p=parseId(targetId);
  if(!p||p.length!==3||p[1]!==language||typeof p[2]!=='string')return false;
  if(p[0]==='lexicon-phraseology/1')return language==='la'?new RegExp('^'+kind+':[a-z0-9-]+$','u').test(p[2]):new RegExp('^grc:'+kind+':[a-z0-9-]+$','u').test(p[2]);
  return kind==='name'&&language==='grc'&&p[0]==='lexicon-greek-onomastics/1'&&/^grc:proper:[a-z0-9-]+$/u.test(p[2]);
 }
 return false;
}
const lexicalWord={
 la:/^\p{Script=Latin}[\p{Script=Latin}\p{M}]*(?:[-’'][\p{Script=Latin}\p{M}]+)*$/u,
 grc:/^\p{Script=Greek}[\p{Script=Greek}\p{M}]*(?:[-’'][\p{Script=Greek}\p{M}]+)*[’']?$/u
};
function lexicalText(s,language,{max=256,maxWords=12}={}){
 assert(text(s,max)&&s===s.normalize('NFC')&&s.split(' ').length<=maxWords&&s.split(' ').every(w=>lexicalWord[language].test(w)),'Invalid lexical form for language');
 return s;
}
const pos=['noun','adjective','verb','adverb','pronoun','preposition','conjunction','particle','interjection','numeral','proper-name','phrase','other'];
const genders=['m','f','n','mf','mfn','common',null],numbers=['singular','plural','dual',null];
const features=Object.freeze({
 case:['nominative','vocative','accusative','genitive','dative','ablative','locative'],
 number:['singular','plural','dual'],gender:['m','f','n','mf','mfn','common'],person:['1','2','3'],
 tense:['present','imperfect','future','aorist','perfect','pluperfect','future-perfect'],
 mood:['indicative','subjunctive','optative','imperative','infinitive','participle','gerund','gerundive','supine'],
 voice:['active','middle','passive','middle-passive'],degree:['positive','comparative','superlative']
});
// Expose the same language restrictions to the visual editor. No independent
// UI grammar table that can accidentally accept an unsupported value.
export function paradigmFeatureOptions(language){
 assert(languages.includes(language),'Invalid paradigm language');
 return Object.fromEntries(Object.entries(features).map(([field,values])=>[field,values.filter(value=>language==='la'?
 !(field==='number'&&value==='dual'||field==='mood'&&value==='optative'||field==='voice'&&['middle','middle-passive'].includes(value)||field==='tense'&&value==='aorist'):
 !(field==='case'&&['ablative','locative'].includes(value)||field==='mood'&&['gerund','gerundive','supine'].includes(value)))]));
}
export function validateTypedRecord(record){
 if(!TYPED_FIELDS.includes(record.field))return;
 assert(record.locale===null,'Typed lexical field is not locale-specific');
 if(record.field==='lexicalDefinition'||record.field==='senseDefinition'){
  const p=parseTeacherIdentity(record.targetId),expected=record.field==='lexicalDefinition'?'teacher-entry':'sense';
  assert(record.kind===expected&&p?.kind===expected&&p.language===record.language,'Invalid teacher identity for typed definition');
 }else assert(['lemma','name','teacher-entry'].includes(record.kind)&&validLexicalParent(record),'Invalid paradigm target');
}
export function normalizeTypedValue(record,value){
 validateTypedRecord(record);
 if(record.field==='lexicalDefinition'){
  assert(shape(value,['lemma','entryType','partOfSpeech','gender','number'])&&['word','phrase','name'].includes(value.entryType)&&pos.includes(value.partOfSpeech)&&genders.includes(value.gender)&&numbers.includes(value.number),'Invalid teacher entry definition');
  const lemma=lexicalText(value.lemma,record.language),n=lemma.split(' ').length;
  assert(value.entryType!=='word'||n===1,'Simple word must have one unit');
  assert(value.entryType!=='phrase'||n>=2,'Phrase requires at least two units');
  assert(value.entryType!=='name'||value.partOfSpeech==='proper-name','Explicit proper-name category required');
  assert(record.language!=='la'||value.number!=='dual','Latin dual is not supported');
  return {lemma,entryType:value.entryType,partOfSpeech:value.partOfSpeech,gender:value.gender,number:value.number};
 }
 if(record.field==='senseDefinition'){
  assert(shape(value,['parentKind','parentId','label'])&&validLexicalParent({kind:value.parentKind,language:record.language,targetId:value.parentId})&&(value.label===null||text(value.label,160)),'Invalid teacher sense parent or label');
  return {parentKind:value.parentKind,parentId:value.parentId,label:value.label};
 }
 if(record.field==='paradigm'){
  assert(shape(value,['forms'])&&Array.isArray(value.forms)&&value.forms.length>0&&value.forms.length<=256,'Invalid teacher paradigm');
  const seen=new Set(),forms=[];
  for(const f of value.forms){
   assert(shape(f,['surface','features'])&&f.features&&typeof f.features==='object'&&!Array.isArray(f.features)&&Object.keys(f.features).length>0,'Invalid teacher paradigm form');
   const surface=lexicalText(f.surface,record.language),grammar={};
   for(const k of Object.keys(f.features).sort()){
    assert(Object.hasOwn(features,k)&&features[k].includes(f.features[k]),'Unknown grammatical feature');
    grammar[k]=f.features[k];
   }
   assert(record.language!=='la'||(grammar.number!=='dual'&&grammar.mood!=='optative'&&grammar.voice!=='middle'&&grammar.voice!=='middle-passive'&&grammar.tense!=='aorist'),'Greek-only form feature in Latin paradigm');
   assert(record.language!=='grc'||(!['ablative','locative'].includes(grammar.case)&&!['gerund','gerundive','supine'].includes(grammar.mood)),'Latin-only feature in Greek paradigm');
   const row={surface,features:grammar},key=JSON.stringify(row);
   assert(!seen.has(key),'Duplicate teacher paradigm form');seen.add(key);forms.push(row);
  }
  forms.sort((a,b)=>{const x=JSON.stringify(a),y=JSON.stringify(b);return x<y?-1:x>y?1:0;});
  assert(JSON.stringify(forms).length<=65536,'Oversized teacher paradigm');
  return {forms};
 }
 throw Error('Unsupported typed lexical field');
}
