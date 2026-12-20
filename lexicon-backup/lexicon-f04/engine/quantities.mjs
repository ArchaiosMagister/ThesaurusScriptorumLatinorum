// F02: annotate school members using their native morphological slots.
// A witness is a Collatinus-generated reading, not a textual attestation.
const splitNote=s=>{const m=String(s).match(/^(.*?)(\s*\([^()]*\))?$/u);return [m[1],m[2]??''];};
const plain=s=>String(s??'').normalize('NFD').replace(/[\u0304\u0306]/gu,'').replace(/æ/giu,'ae').replace(/œ/giu,'oe').toLowerCase().replace(/v/gu,'u').replace(/j/gu,'i');
const exact=s=>String(s??'').normalize('NFC');
const abbreviation=/^[–—−-]\s*/u;
const isDash=s=>/^[–—−-]$/u.test(s);
const auxiliaryId='21493';
const noGrammar=(r)=>typeof r.surface==='string'&&r.evidence==='engine-generated';
function tagMatch(readings,tags,token,abbrev=false){
 const sig=plain(token.replace(abbreviation,''));
 const list=readings.filter(r=>noGrammar(r)&&(!tags||tags.includes(r.sourceTagId))&&(abbrev?plain(r.surface).endsWith(sig):plain(r.surface)===sig));
 const found=new Map();for(const r of list){const k=exact(r.surface);if(!found.has(k))found.set(k,[]);found.get(k).push(r.sourceTagId);}
 if(!found.size)return null;
 const alternatives=[];for(const [surface,sourceTagIds] of found){let display=surface;
 if(abbrev){const clusters=surface.normalize('NFD').match(/[^\p{M}]\p{M}*/gu)??[];const count=sig.length;let cut=clusters.length;while(cut>0&&plain(clusters.slice(cut).join('')).length<count)cut--;const suffix=clusters.slice(cut).join('').normalize('NFC');if(plain(suffix)!==sig)return null;display='–'+suffix;}
 alternatives.push({display,surface,sourceTagIds:[...new Set(sourceTagIds)]});}
 // Multiple stems are harmless only when the displayed abbreviation is identical.
 if(new Set(alternatives.map(x=>x.display)).size!==1)return null;
 return {display:alternatives[0].display,alternatives};
}
function plan(c,native,fields,school){
 const pos=String(c.posRaw??'');const head=fields[0]?.split(' / ')[0]??'';
 if(native.model==='inv')return fields.map(()=>null);
 if(pos.includes('v')||school?.native?.category==='verb'){
  const key=String(native.sourceKey??'').replace(/\d+$/u,'');
  const defective=/^(?:coepio|odi|memini|commemini|rememini|praecoepi)$/u.test(key);
  const impersonal=!defective&&(/impers\.|défectif utilisé seulement à la 3ème/u.test(native.rawGrammar??'')||['oporteo','paeniteo','piget','licet','libet','decet'].includes(key));
  return fields.map((f,i)=>i===0?defective?[139]:impersonal?[123]:[121]:defective?[265]:i===1?(/\bsum(?:\s*\/|$)/u.test(f)?[303,375]:impersonal?[141]:[139]):[265]);
 }
 if(pos.includes('n')){const nom=tagMatch(native.readings,[1],head);return fields.map((_,i)=>i===0?nom?[1]:[7]:nom?[4]:[10]);}
 if(/[ap]/u.test(pos)){
  const sing=school?.pluralOnly?null:tagMatch(native.readings,[13],head),nom=sing?[13,25,37]:[19,31,43];
  if(school?.numeralEndings===2)return [[19],[43]];
  const n=school?.adjectiveEndings;
  if(n===2)return [nom.slice(0,1),nom.slice(2,3)];
  if(n===1)return [nom.slice(0,1),sing?[16]:[22]];
  return fields.map((_,i)=>[nom[i]].filter(Number.isInteger));
 }
 return fields.map(()=>null);
}
export function quantityCitation(c,native,entry,{school=null,auxiliary=null}={}){
 if(!Array.isArray(native?.readings)||native.sourceId!==String(c.sourceId)||(c.rawLemma!=null&&exact(native.rawLemma).replace(/,\s*/gu,',')!==exact(c.rawLemma).replace(/,\s*/gu,','))||['sourceKey','model','rawGrammar'].some(k=>c[k]!=null&&native[k]!==c[k]))return {entry:null,unresolved:[entry],status:'pending'};
 const [body,note]=splitNote(entry),fields=body.split(/,\s*/u),slots=plan(c,native,fields,school),unresolved=[],witnesses=[];
 const partial=fields.map((field,i)=>field.split(/\s*\/\s*/u).map(token=>{
  if(isDash(token))return token;
  const compound=/^(.+?)\s+sum$/u.exec(token),base=compound?compound[1]:token;
  const match=tagMatch(native.readings,slots[i],base,abbreviation.test(base));
  if(!match){unresolved.push(token);return token;}
  for(const witness of match.alternatives)witnesses.push({display:base,native:witness.surface,sourceId:native.sourceId,sourceTagIds:witness.sourceTagIds,evidence:'engine-generated'});
  if(!compound)return match.display;
  const aux=auxiliary?.sourceId===auxiliaryId&&auxiliary.sourceKey==='sum'?tagMatch(auxiliary.readings,[121],'sum'):null;
  if(!aux){unresolved.push('sum');return match.display+' sum';}
  for(const witness of aux.alternatives)witnesses.push({display:'sum',native:witness.surface,sourceId:auxiliaryId,sourceTagIds:witness.sourceTagIds,evidence:'engine-generated'});
  return match.display+' '+aux.display;
 }).join(' / ')).join(', ')+note;
 return {entry:unresolved.length?null:partial,status:unresolved.length?'pending':'proposal',partial,unresolved,witnesses};
}
