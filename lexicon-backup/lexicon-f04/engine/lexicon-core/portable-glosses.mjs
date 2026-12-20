// Portable lexical translation. Host-owned data and provider choice stay separate.
import {partitionTranslation,translateWithFallback,translateLocal,frenchTranslationInput,MAX_TRANSLATION_CHARS} from './translation.mjs';
import {translateOnline,translateValencianOnline} from './online-translation.mjs';

export const GLOSS_SCHEMA='lexicon-glosses/1';
const targets=Object.freeze({'es':'es','ca':'ca','ca-ES-valencia':'ca'});
const maxRecords=120;
const canonical=value=>String(value??'').normalize('NFC').trim().toLowerCase().replace(/[\s.,;:!?]+/gu,' ').trim();

// No guessed senses, no translation of the headword, and no citation examples by default.
export function entryGlosses(entry,{includeExampleGlosses=false}={}){
  if(!['la','grc'].includes(entry?.language)||!Number.isInteger(entry.ordinal)||entry.ordinal<0||
     !['Gaffiot 2016','Bailly 2020 4.8'].includes(entry.authority)||!Array.isArray(entry.meanings))
    throw TypeError('Expected source-backed dictionary entry with meanings');
  return entry.meanings.flatMap((sense,index)=>{
    const source=typeof sense?.text==='string'?sense.text.trim():'';
    if(!source||source.length>MAX_TRANSLATION_CHARS||/[\p{Script=Greek}]/u.test(source)||
       (!includeExampleGlosses&&sense.kind==='gloss'))return [];
    return [{language:entry.language,authority:entry.authority,ordinal:entry.ordinal,index,
      senseId:typeof sense.id==='string'?sense.id:null,
      source,qualifier:typeof sense.qualifier==='string'?sense.qualifier:'',
      label:typeof sense.label==='string'?sense.label:'',
      path:Array.isArray(sense.path)?[...sense.path]:[],
      span:Array.isArray(sense.span)?[...sense.span]:null,kind:sense.kind??'source-extract'}];
  });
}
function validate(records){
  if(!Array.isArray(records)||records.length>maxRecords)throw TypeError('Select at most 120 dictionary senses');
  for(const record of records){
    if(!['la','grc'].includes(record?.language)||!['Gaffiot 2016','Bailly 2020 4.8'].includes(record.authority)||
       (record.language==='la')!==(record.authority==='Gaffiot 2016')||
       !Number.isInteger(record.ordinal)||record.ordinal<0||!Number.isInteger(record.index)||record.index<0||
       typeof record.source!=='string'||!record.source.trim()||record.source.length>MAX_TRANSLATION_CHARS||
       /[\p{Script=Greek}]/u.test(record.source))
      throw TypeError('Invalid source-backed dictionary sense');
  }
}
function outcome(record,value,provider){
  const translated=typeof value==='string'?value.trim():'';
  let status='unavailable';
  if(translated&&/[\p{L}\p{N}]/u.test(translated)){
    if(/(?:^|[\s([{,;])[*#][\p{L}]/u.test(translated))status='partial';
    else if(canonical(translated)===canonical(record.source)||canonical(translated)===canonical(frenchTranslationInput(record.source)))status='unchanged';
    else status='candidate';
  }
  return {...record,translated:status==='unavailable'?null:translated,provider:provider??null,status,verified:false};
}

// Optional, explicitly typed verb-gloss experiment. The carrier is grammar
// context only, never persisted as a dictionary source or a teacher meaning.
export function verbGlossCarrier(source){
 const value=frenchTranslationInput(source).replace(/\.\s*$/u,'');
 if(!value||value.length>300||!/^\p{L}/u.test(value)||/[,;!?:\n\r.()\[\]«»"]/u.test(value))return null;
 return 'Il faut '+value+'.';
}
// Only a simple list of explicitly identified verb glosses is eligible.
// Punctuation within quotations/parentheses or complex clauses is left intact
// in the direct result. Never split the source record or its identity.
export function verbGlossSegments(source){
 if(typeof source!=='string')return [];
 const value=frenchTranslationInput(source).replace(/\.\s*$/u,'');
 if(!value||value.length>300||/[;!?:\n\r.()\[\]«»"]/u.test(value))return [];
 const parts=value.split(',').map(p=>p.trim());
 if(parts.length>6||parts.some(p=>!verbGlossCarrier(p)))return [];
 return parts.map(fragment=>({fragment,carrier:verbGlossCarrier(fragment)}));
}
const obligation=/^(hay que|es necesario|es preciso|es menester|se debe|se necesita|debemos|debe|debes|tenemos que|tiene que|tienes que|se tiene que)\s+(.+?)\.?$/iu;
export function extractVerbGloss(raw){
 if(typeof raw!=='string')return null;
 const match=raw.trim().match(obligation);
 if(!match)return null;
 const value=match[2].trim().replace(/\.\s*$/u,'');
 // Reject another clause or a repeated obligation, even if the first word
 // looks like an infinitive. Personal clitics introduced by the carrier
 // are not automatically normalized into a dictionary reflexive.
 if(/[,.!?;#*]/u.test(value)||/\b(?:debo|debes|debe|debemos|deben|tengo|tienes|tiene|tenemos|tienen)\s+(?:que\s+)?\p{L}/iu.test(value))return null;
 const first=value.split(/\s+/u)[0];
 if(!/^(?:ir|\p{L}+(?:ar|er|ir|ír))(?:se|lo|la|los|las|le|les)?$/iu.test(first))return null;
 if(/(?:ar|er|ir|ír)(?:me|te|nos|os)$/iu.test(first))return null;
 return {value,wrapper:match[1],method:'infinitive-carrier',verified:false};
}

// A local provider is passed by the host. No implicit downloads or online fallback.
// "ca-ES-valencia" requests Catalan output as a proposal; Valencian normative
// adaptation must be reviewed or supplied by a host-qualified provider.
export async function translateGlosses(records,{targetLanguage='es',mode='local',nativeApi=null,localApi=null,
  onlineConsent=false,valencianPivot=false,verbContext=false,signal,fetcher,timeout}={}){
  validate(records);
  if(!Object.hasOwn(targets,targetLanguage)||!['local','online'].includes(mode))throw TypeError('Unsupported translation option');
  if(mode==='online'&&onlineConsent!==true)throw Error('Online translation requires explicit consent');
  if(typeof valencianPivot!=='boolean'||valencianPivot&&(targetLanguage!=='ca-ES-valencia'||mode!=='online'))throw TypeError('Valencian pivot requires online Valencian translation');
  if(typeof verbContext!=='boolean'||verbContext&&(targetLanguage!=='es'||mode!=='local'))throw TypeError('Verb context requires local Spanish translation');
  signal?.throwIfAborted();
  const actualTarget=targets[targetLanguage],providerResults=Array(records.length).fill(null),errors=[];
  const attempts=records.map(()=>[]),pivots=records.map(()=>null),contexts=records.map(()=>null);
  const groups=partitionTranslation(records.map(r=>r.source));
  for(const indices of groups){
    signal?.throwIfAborted();
    const texts=indices.map(i=>records[i].source);
    let provider=null;
    const save=(value,index,name)=>{
      const i=indices[index],next=outcome(records[i],value,name);
      attempts[i].push({translated:next.translated,provider:next.provider,status:next.status});
      const previous=providerResults[i];
      if(!previous||next.status==='candidate'||previous.status==='unavailable')providerResults[i]=next;
    };
    try{
      if(mode==='online'){
        if(valencianPivot){
          const result=await translateValencianOnline(texts,{signal,fetcher,timeout});
          result.output.forEach((value,i)=>{
            pivots[indices[i]]={pairs:result.pairs,intermediateSpanish:result.intermediate[i],status:result.states[i],endpoint:result.endpoint,attemptedEndpoints:result.attemptedEndpoints};
            if(value!==null)save(value,i,result.engine);
          });
          errors.push(...result.errors);
        }else{
          const result=await translateOnline(texts,{targetLanguage:actualTarget,signal,fetcher,timeout,onResult:(value,i)=>save(value,i,'apertium')});
          errors.push(...(result.errors??[]));
        }
      }else{
        await translateWithFallback(texts,{targetLanguage:actualTarget,nativeApi,localApi,signal,
          onEngine:name=>{provider=name;},onResult:(value,i)=>save(value,i,provider)});
        // Retry untranslated or partial lexical fragments with the other
        // explicitly supplied local provider; retain all evidence.
        if(actualTarget==='es'&&localApi?.create&&nativeApi?.create){
          const retry=indices.flatMap((index,i)=>{
            const item=providerResults[index];
            return item?.provider==='bergamot'&&['partial','unchanged'].includes(item.status)?[i]:[];
          });
          if(retry.length){
            await translateLocal(nativeApi,retry.map(i=>texts[i]),{targetLanguage:actualTarget,signal,allowPartial:true,
              onResult:(value,j)=>save(value,retry[j],'native')});
          }
        }
      }
    }catch(error){signal?.throwIfAborted();errors.push(String(error?.message??error));}
    if(verbContext){
      const selected=[];
      for(const i of indices){
        if(records[i].lexicalClass!=='verb')continue;
        const segments=verbGlossSegments(records[i].source);
        if(!segments.length)continue;
        contexts[i]={carrier:segments.length===1?segments[0].carrier:null,rawOutput:null,provider:null,
          proposal:null,status:'unresolved',method:'infinitive-carrier',verified:false,
          segments:segments.map(segment=>({...segment,rawOutput:null,provider:null,proposal:null,status:'unavailable'}))};
        segments.forEach((s,j)=>selected.push({i,j,carrier:s.carrier}));
      }
      if(selected.length){
        let contextualProvider=null;
        try{
          for(const group of partitionTranslation(selected.map(x=>x.carrier))){
            await translateWithFallback(group.map(j=>selected[j].carrier),{targetLanguage:'es',nativeApi,localApi,signal,
              onEngine:name=>{contextualProvider=name;},onResult:(raw,j)=>{
                const row=selected[group[j]],parsed=extractVerbGloss(raw);
                Object.assign(contexts[row.i].segments[row.j],{rawOutput:raw,provider:contextualProvider,
                  proposal:parsed?.value??null,status:parsed?'candidate':'unresolved'});
              }});
          }
        }catch(error){signal?.throwIfAborted();errors.push(String(error?.message??error));}
        for(const i of indices){
          const c=contexts[i];if(!c)continue;
          const providers=[...new Set(c.segments.map(s=>s.provider).filter(Boolean))];
          c.provider=providers.length===1?providers[0]:providers.length?'mixed':null;
          if(c.segments.length===1)c.rawOutput=c.segments[0].rawOutput;
          if(c.segments.every(s=>s.status==='candidate')){
            const proposals=c.segments.map(s=>s.proposal);
            // Do not call a collapsed list complete if a model duplicates
            // the same translation for different source alternatives.
            if(new Set(proposals.map(canonical)).size===proposals.length){
              c.proposal=proposals.join(', ');c.status='candidate';
            }else c.status='ambiguous';
          }else if(c.segments.some(s=>s.status==='candidate'))c.status='partial';
        }
      }
    }
  }
  signal?.throwIfAborted();
  return {schema:GLOSS_SCHEMA,targetLanguage,providerTarget:valencianPivot?'cat_valencia':actualTarget,
    localeReviewRequired:targetLanguage==='ca-ES-valencia',mode,errors,
    items:records.map((r,i)=>({... (providerResults[i]??outcome(r,null,null)),attempts:attempts[i],...(verbContext?{contextual:contexts[i]}:{}),...(valencianPivot?{pivot:pivots[i]??{pairs:['fra|spa','spa|cat_valencia'],intermediateSpanish:null,status:'unavailable'}}:{})}))};
}
