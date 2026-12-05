import { degreeConcepts, present, absent } from './ratified-data.js';

const keys = ['comparativo', 'superlativo'];
const fail = message => { throw Error('Revisión de grados: ' + message); };
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
function validSpan(latin, span) {
  const {startUtf16:start,endUtf16:end,exact}=span ?? {};
  return Number.isSafeInteger(start) && Number.isSafeInteger(end) &&
    start>=0 && start<end && end<=latin.length && latin.slice(start,end)===exact &&
    /^\p{L}[\p{L}\p{M}]*$/u.test(exact) &&
    !/[\p{L}\p{M}]$/u.test(latin.slice(0,start)) &&
    !/^[\p{L}\p{M}]/u.test(latin.slice(end));
}

// This is an explicit, versioned review of every witness, not a suffix tagger.
// Changing/adding a Latin witness requires an updated review row. The original
// 87 concepts, witness bytes, aliases and historical tags remain untouched.
export function applyDegreeReview(source, review) {
  const {exchange,catalogue,evidence,commonOptions}=source;
  const texts=exchange.bank.payload.corpus.texts;
  const annotations=new Map(exchange.annotations.map(a=>[a.id,a]));
  if(catalogue.concepts.length!==87 || degreeConcepts.some(c=>catalogue.concepts.some(d=>d.id===c.id)) ||
      review?.schema!==1 || !Array.isArray(review.rows) || !Array.isArray(review.rejected) ||
      !review.counts || review.rows.length!==texts.length || annotations.size!==texts.length)
    fail('fuente o censo incompatible');
  const byId=new Map(review.rows.map(row=>[row.id,row]));
  if(byId.size!==texts.length) fail('fichas repetidas o ausentes');
  const aliases=new Set(commonOptions.map(p=>p.aliasId));
  const counts={records:texts.length,visible:texts.length-aliases.size,comparativo:0,superlativo:0,both:0,
    visibleComparativo:0,visibleSuperlativo:0,visibleBoth:0,occurrencesComparativo:0,occurrencesSuperlativo:0};
  const textById=new Map(texts.map(t=>[t.id,t]));
  const byHash=new Map(), byTextStarts=new Map();
  const ids=new Set(evidence.records.map(r=>r.evidenceId));
  for (const [ordinal,text] of texts.entries()) {
    const row=byId.get(text.id), a=annotations.get(text.id);
    if(!row || !a?.PAU || row.latinSha256!==a.latinSha256 ||
        row.latinSha256!==exchange.bank.payload.latinHashes[text.id] ||
        !keys.every(key=>Array.isArray(row[key]))) fail('testimonio sin revisión vigente: '+text.id);
    const signature=JSON.stringify(keys.map(key=>row[key]));
    if(byHash.has(row.latinSha256) && byHash.get(row.latinSha256)!==signature)
      fail('testimonios idénticos con distinta revisión: '+text.id);
    byHash.set(row.latinSha256,signature);
    const starts=new Set();
    byTextStarts.set(text.id,starts);
    for(const [k,key] of keys.entries()){
      const concept=degreeConcepts[k].id, spans=row[key], refs=[];
      let previousEnd=-1;
      for(const span of spans){
        if(!validSpan(text.latin,span)||span.startUtf16<previousEnd||starts.has(span.startUtf16))
          fail('ancla de grado inválida o duplicada: '+text.id+' '+key);
        previousEnd=span.endUtf16;
        starts.add(span.startUtf16);
        const evidenceId='GRADO-'+ordinal+'-'+k+'-'+span.startUtf16;
        if(ids.has(evidenceId)) fail('evidencia repetida: '+evidenceId);
        ids.add(evidenceId);
        evidence.records.push({evidenceId,anchor:{ordinal,id:text.id,...span,latinSha256:a.latinSha256},
          features:[concept],state:present});
        refs.push(evidenceId);
      }
      if(refs.length){
        a.candidateTagIds.push(concept);
        a.featureStates[concept]={state:present,evidence:{[present]:refs}};
        counts[key]++;
        counts[k===0?'occurrencesComparativo':'occurrencesSuperlativo']+=refs.length;
        if(!aliases.has(text.id)) counts[k===0?'visibleComparativo':'visibleSuperlativo']++;
      } else {
        a.featureStates[concept]={state:absent,evidence:{},reviewRef:'data/pau/degree-review.json#'+text.id+':'+key};
      }
    }
    if(row.comparativo.length&&row.superlativo.length){
      counts.both++;
      if(!aliases.has(text.id)) counts.visibleBoth++;
    }
  }
  for(const item of review.rejected){
    const t=textById.get(item.id);
    if(!t || typeof item.exact!=='string' || typeof item.reason!=='string' || !item.reason.trim() ||
        !validSpan(t.latin,{startUtf16:item.at,endUtf16:item.at+item.exact.length,exact:item.exact}) ||
        byTextStarts.get(t.id).has(item.at)) fail('descarte incompatible: '+item.id);
  }
  if(Object.keys(counts).some(key=>counts[key]!==review.counts[key]))
    fail('los recuentos no coinciden con la revisión');
  catalogue.concepts.push(...structuredClone(degreeConcepts));
  return counts;
}
