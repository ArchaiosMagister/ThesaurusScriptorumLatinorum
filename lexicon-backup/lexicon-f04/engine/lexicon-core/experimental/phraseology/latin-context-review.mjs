// Narrow, evidence-bound negative contexts; never promote an entry automatically.
import {fold,isWordGap} from './recognizer.mjs';
const RULES=Object.freeze([{"id":"phrase:magno-itinere","sequence":"ex itinere magno impetu","offset":1,"length":2,"source":"caes-bg","ref":"2.6.1","reason":"itinere depends on ex; magno modifies impetu"},{"id":"phrase:quo-minus","sequence":"eo gravius ferre quo minus merito","offset":3,"length":2,"source":"caes-bg","ref":"1.14.1","reason":"comparative correlation, not an impediment conjunction"},{"id":"phrase:hoc-est","sequence":"genus hoc est ex essedis pugnae","offset":1,"length":2,"source":"caes-bg","ref":"4.33.1","reason":"demonstrative and copula, not reformulator"},{"id":"phrase:ad-extremum","sequence":"ad extremum perducta casum","offset":0,"length":2,"source":"caes-bg","ref":"3.5.1","reason":"extremum agrees with casum"},{"id":"phrase:res-gestae","sequence":"his rebus gestis omni gallia pacata","offset":1,"length":2,"source":"caes-bg","ref":"2.35.1","reason":"ablative absolute, not lexical noun deeds"},{"id":"phrase:hac-re","sequence":"hac re statim caesar per speculatores cognita","offset":0,"length":2,"source":"caes-bg","ref":"2.11.2","reason":"discontinuous ablative absolute"},{"id":"phrase:qua-re","sequence":"qua re concessa","offset":0,"length":2,"source":"caes-bg","ref":"3.18.8","reason":"ablative absolute, not causal discourse marker"},{"id":"phrase:magna-ex-parte","sequence":"ex magna parte morinorum","offset":0,"length":3,"source":"caes-bg","ref":"4.22.1","reason":"partitive source, not adverbial in large part"},{"id":"phrase:paulo-post","sequence":"paulo post mediam noctem","offset":0,"length":2,"source":"caes-bg","ref":"4.36.3","reason":"post governs mediam noctem; not autonomous adverb"}].map(r=>Object.freeze({...r,keys:r.sequence.split(' ').map(fold)})));
export function applyLatinContextReview(text,result){
  const tokens=result.tokens,rejected=[];
  function conflict(h){
    for(const rule of RULES){
      if(rule.id!==h.id||h.members.length!==rule.length)continue;
      const at=h.members[0].index-rule.offset;
      if(at<0||at+rule.keys.length>tokens.length)continue;
      if(!h.members.every((m,j)=>m.index===at+rule.offset+j))continue;
      if(!rule.keys.every((key,j)=>tokens[at+j].key===key&&(j===0||isWordGap(text.slice(tokens[at+j-1].end,tokens[at+j].start)))))continue;
      return rule;
    }
    return null;
  }
  function keep(h){const r=conflict(h);if(!r)return true;rejected.push({id:h.id,occurrenceId:h.occurrenceId,start:h.start,end:h.end,source:r.source,ref:r.ref,reason:r.reason});return false;}
  return {...result,automatic:result.automatic.filter(keep),suggestions:result.suggestions.filter(keep),contextRejected:rejected};
}
export function reviewedLatinEngine(engine){
  return Object.freeze({...engine,detect(text,options){return applyLatinContextReview(text,engine.detect(text,options));}});
}
