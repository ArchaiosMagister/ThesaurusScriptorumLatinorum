/* Private preview storage. No access to existing Generador localStorage keys. */
const schema='academic-preview-record/C07';
const domains=['settings','draft','history','bank','exclusions'];
const own=(o,k)=>Object.hasOwn(o,k);
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const check=(ok,msg)=>{if(!ok)throw Error(msg);};
export function createAnnualPreviewStore(storage,policy){
 function key(year,course,domain){check(domains.includes(domain),'Read-only or invalid domain');return policy.storageKey(year,course,domain)+'/preview-C07';}
 function validate(year,course,domain,value){
  key(year,course,domain);
  const query=q=>{const x=policy.validateQuery(q);check(x.year===year&&x.course===course,'Foreign preview query');return x;};
  const ids=x=>{check(Array.isArray(x)&&new Set(x).size===x.length&&x.every(id=>typeof id==='string'&&policy.projection(year,course,id)),'Foreign or invalid projection IDs');return [...x];};
  const snapshot=x=>{check(record(x)&&typeof x.savedAt==='string'&&Number.isFinite(Date.parse(x.savedAt))&&typeof x.note==='string'&&x.note.length<=2000,'Invalid preview snapshot');return {query:query(x.query),savedAt:x.savedAt,note:x.note};};
  if(domain==='settings')return query(value);
  if(domain==='draft')return snapshot(value);
  if(domain==='history'){check(Array.isArray(value)&&value.length<=50,'Invalid preview history');return value.map(snapshot);}
  if(domain==='bank'||domain==='exclusions')return ids(value);
  throw Error('Read-only domain');
 }
 function read(year,course,domain){const k=key(year,course,domain),raw=storage.getItem(k);if(raw===null)return null;return unwrap(year,course,domain,JSON.parse(raw));}
 function unwrap(year,course,domain,envelope){
  check(record(envelope)&&envelope.schema===schema&&envelope.year===year&&envelope.course===course&&envelope.domain===domain&&envelope.activation===false&&own(envelope,'value'),'Invalid or foreign preview envelope');
  return validate(year,course,domain,envelope.value);
 }
 function write(year,course,domain,value){const k=key(year,course,domain),data=validate(year,course,domain,value);storage.setItem(k,JSON.stringify({schema,year,course,domain,activation:false,value:data}));return data;}
 function exportRecord(year,course,domain){const value=read(year,course,domain);return value===null?null:{schema,year,course,domain,activation:false,value};}
 function importRecord(year,course,domain,envelope){const value=unwrap(year,course,domain,envelope);return write(year,course,domain,value);}
 return Object.freeze({key,read,write,exportRecord,importRecord});
}
