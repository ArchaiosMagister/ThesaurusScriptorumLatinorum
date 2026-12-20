import {TYPED_FIELDS,validateTypedRecord,normalizeTypedValue} from './teacher-schema.mjs';
// Isolated correction journal prototype. No OAuth, storage, network or live migration.
// Canonical target IDs are opaque and must be supplied by the eventual Lexicon identity adapter.
export const CORRECTIONS_SCHEMA='lexicon-corrections-pilot/1';
export const TYPED_CORRECTIONS_SCHEMA='lexicon-corrections-pilot/2';
export function schemaForEvents(events){return events.some(e=>TYPED_FIELDS.includes(e?.record?.field))?TYPED_CORRECTIONS_SCHEMA:CORRECTIONS_SCHEMA;}
const MAX_EVENTS=100000;
const APPS=new Set(['lexicon','generador','scrinium','philologus','migration']);
const KINDS=new Set(['lemma','sense','phrase','name','teacher-entry']);
const FIELDS=new Set(['citation','translation','sensePreference',...TYPED_FIELDS]);
const LOCALES=new Set(['es','ca-valencia']);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[45][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const text=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
const exactKeys=(v,keys)=>object(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const assert=(condition,message)=>{if(!condition)throw Error(message);};
const copy=structuredClone;
const sort=(a,b)=>a<b?-1:a>b?1:0;
const sorted=a=>[...a].sort(sort);
const serialize=value=>JSON.stringify(value);
function identifier(id){assert(typeof id==='string'&&uuid.test(id),'Expected stable UUID v4 or v5');return id;}
function normalizeRecord(r){
  assert(exactKeys(r,['language','kind','targetId','field','locale']),'Invalid correction record fields');
  assert(['la','grc'].includes(r.language)&&KINDS.has(r.kind)&&text(r.targetId,4096)&&FIELDS.has(r.field),'Invalid correction target');
  assert(r.field==='citation'||TYPED_FIELDS.includes(r.field)?r.locale===null:LOCALES.has(r.locale),'Invalid correction locale');
  validateTypedRecord(r);
  return {language:r.language,kind:r.kind,targetId:r.targetId,field:r.field,locale:r.locale};
}
export function correctionKey(record){
  const r=normalizeRecord(record);
  return serialize([r.language,r.kind,r.targetId,r.field,r.locale]);
}
function normalizeParents(ids){
  assert(Array.isArray(ids)&&ids.length<=128,'Invalid causal parents');
  const unique=new Set(ids.map(identifier));assert(unique.size===ids.length,'Duplicate causal parent');
  return sorted(unique);
}
function normalizeEvent(e){
  const set=e?.operation==='set';
  assert(exactKeys(e,['id','record','parents','operation','origin','at',...(set?['value']:[])]),'Invalid correction event fields');
  assert(set||e.operation==='delete','Invalid correction operation');
  assert(exactKeys(e.origin,['app','deviceId'])&&APPS.has(e.origin.app),'Invalid correction provenance');
  assert(typeof e.at==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/u.test(e.at)&&
    Number.isFinite(Date.parse(e.at))&&new Date(e.at).toISOString()===e.at,'Invalid timestamp');
  const record=normalizeRecord(e.record);
  let value;
  if(set){if(TYPED_FIELDS.includes(record.field))value=normalizeTypedValue(record,e.value);else{assert(text(e.value,4096),'Empty or oversized correction');value=e.value;}}
  return {id:identifier(e.id),record,parents:normalizeParents(e.parents),
    operation:e.operation,origin:{app:e.origin.app,deviceId:identifier(e.origin.deviceId)},at:e.at,...(set?{value}:{})};
}
// Validate every parent, same-record causality, graph acyclicity and event identity.
// Reject malformed or forward-version inputs instead of repairing destructively.
function index(journal){
  assert(exactKeys(journal,['schema','events'])&&Array.isArray(journal.events)&&journal.events.length<=MAX_EVENTS&&journal.schema===schemaForEvents(journal.events),'Unsupported correction journal');
  const byId=new Map(),byRecord=new Map(),children=new Map(),incoming=new Map(),notHeads=new Set();
  for(const raw of journal.events){
    const e=normalizeEvent(raw),k=correctionKey(e.record);
    assert(!byId.has(e.id),'Duplicate event ID');
    byId.set(e.id,e);incoming.set(e.id,e.parents.length);
    const bucket=byRecord.get(k)??[];bucket.push(e);byRecord.set(k,bucket);
  }
  for(const e of byId.values())for(const p of e.parents){
    const ancestor=byId.get(p);
    assert(ancestor&&correctionKey(ancestor.record)===correctionKey(e.record),'Missing or cross-record causal parent');
    notHeads.add(p);const list=children.get(p)??[];list.push(e.id);children.set(p,list);
  }
  const queue=[...byId.keys()].filter(id=>incoming.get(id)===0);
  for(let i=0;i<queue.length;i++)for(const child of children.get(queue[i])??[]){
    const count=incoming.get(child)-1;incoming.set(child,count);if(count===0)queue.push(child);
  }
  assert(queue.length===byId.size,'Cyclic correction history');
  return {byId,byRecord,notHeads};
}
function fromEvents(events){const ordered=[...events].sort((a,b)=>sort(a.id,b.id));return {schema:schemaForEvents(ordered),events:ordered};}
export function emptyJournal(){return fromEvents([]);}
export function normalizeJournal(journal){return fromEvents(index(journal).byId.values());}
export function mergeJournals(left,right){
  const a=index(left).byId,b=index(right).byId,union=new Map(a);
  for(const [id,e] of b){
    if(union.has(id))assert(serialize(union.get(id))===serialize(e),'Event ID reused for different content');
    else union.set(id,e);
  }
  assert(union.size<=MAX_EVENTS,'Correction journal size limit exceeded');
  return fromEvents(union.values());
}
function projection(idx,key,record){
  const events=idx.byRecord.get(key)??[],heads=events.filter(e=>!idx.notHeads.has(e.id)).sort((a,b)=>sort(a.id,b.id));
  const alternatives=new Map();
  for(const e of heads){
    const key=serialize([e.operation,e.value??null]);
    const a=alternatives.get(key)??{operation:e.operation,...(e.operation==='set'?{value:e.value}:{}),events:[]};
    a.events.push(e.id);alternatives.set(key,a);
  }
  const values=[...alternatives.values()];
  const state=!values.length?'absent':values.length>1?'conflict':values[0].operation==='delete'?'deleted':'active';
  return {key,record:copy(record),state,heads:heads.map(e=>e.id),alternatives:copy(values),
    ...(state==='active'?{value:values[0].value}:{})};
}
export function readCorrection(journal,record){
  const r=normalizeRecord(record);return projection(index(journal),correctionKey(r),r);
}
export function listCorrections(journal){
  const idx=index(journal);
  return sorted(idx.byRecord.keys()).map(key=>projection(idx,key,idx.byRecord.get(key)[0].record));
}
export function correctionHistory(journal,record){
  const idx=index(journal),key=correctionKey(record);
  return [...(idx.byRecord.get(key)??[])].sort((a,b)=>sort(a.at,b.at)||sort(a.id,b.id));
}
// The editor must supply exactly the heads it saw. Resolving competing values
// requires explicit consent and creates a new event referencing every competing head.
// A reset is a deletion event, never physical removal of history.
export function appendCorrection(journal,{record,id,operation,value,origin,at,expectedHeads,resolveConflict=false}={}){
  const idx=index(journal),r=normalizeRecord(record),key=correctionKey(r);
  const old=projection(idx,key,r),expected=normalizeParents(expectedHeads);
  assert(serialize(expected)===serialize(old.heads),'Correction changed since the editor opened');
  assert(old.state!=='conflict'||resolveConflict===true,'Explicit conflict resolution required');
  assert(!idx.byId.has(identifier(id)),'Event already exists');
  assert(idx.byId.size<MAX_EVENTS,'Correction journal size limit exceeded');
  assert(operation==='set'||value===undefined,'Deletion cannot carry a value');
  const e=normalizeEvent({id,record:r,operation,parents:old.heads,origin,at,...(operation==='set'?{value}:{})});
  return fromEvents([...idx.byId.values(),e]);
}
