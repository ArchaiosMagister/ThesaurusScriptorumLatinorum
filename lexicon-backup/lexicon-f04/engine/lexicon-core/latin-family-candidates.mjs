// Conservative family candidates from explicitly printed Gaffiot signatures.
// No dictionary text is rewritten. No missing principal part is inferred.
import {normalizeLatinEvidence} from './lexicon-normalizers.mjs';
const uq=s=>String(s??'').normalize('NFD').replace(/[\u0304\u0306]/gu,'').normalize('NFC').trim();
const prefixes=new Set(['','ab','abs','ad','ac','af','ag','al','an','ap','ar','as','at','amb','ante','circum','cis','co','com','con','col','cor','contra','de','dis','dif','di','e','ex','ef','ec','extra','in','im','il','ir','inter','intro','ob','oc','of','op','per','post','prae','præ','pre','pro','prod','re','red','retro','se','sub','suc','suf','sug','sum','sup','sur','sus','super','trans','tra','ultra']);
const roots=[
 ['mitto','misi','missum','3ª'],['duco','duxi','ductum','3ª'],['dico','dixi','dictum','3ª'],
 ['ago','egi','actum','3ª'],['igo','egi','actum','3ª'],
 ['lego','legi','lectum','3ª'],['ligo','legi','lectum','3ª'],
 ['capio','cepi','captum','mx.'],['cipio','cepi','ceptum','mx.'],
 ['facio','feci','factum','mx.'],['ficio','feci','fectum','mx.'],
 ['jacio','jeci','jactum','mx.'],['jicio','jeci','jectum','mx.'],
 ['iacio','ieci','iactum','mx.'],['icio','ieci','iectum','mx.'],
 ['scribo','scripsi','scriptum','3ª'],['pello','pepuli','pulsum','3ª'],['pello','puli','pulsum','3ª'],
 ['tendo','tetendi','tensum','3ª'],['tendo','tetendi','tentum','3ª'],['tendo','tendi','tensum','3ª'],['tendo','tendi','tentum','3ª'],
 ['curro','cucurri','cursum','3ª'],['curro','curri','cursum','3ª'],
 ['cado','cecidi','casum','3ª'],['cido','cidi','casum','3ª'],
 ['caedo','cecidi','caesum','3ª'],['cædo','cecidi','cæsum','3ª'],['cido','cidi','cisum','3ª'],
 ['claudo','clausi','clausum','3ª'],['cludo','clusi','clusum','3ª'],
 ['traho','traxi','tractum','3ª'],['veho','vexi','vectum','3ª'],['movo','movi','motum','2ª'],
 ['vinco','vici','victum','3ª'],['vincio','vinxi','vinctum','4ª'],['cingo','cinxi','cinctum','3ª'],
 ['fingo','finxi','fictum','3ª'],['pingo','pinxi','pictum','3ª'],
 ['frango','fregi','fractum','3ª'],['fringo','fregi','fractum','3ª'],['rumpo','rupi','ruptum','3ª'],
 ['rego','rexi','rectum','3ª'],['rigo','rexi','rectum','3ª'],['surgo','surrexi','surrectum','3ª'],
 ['pono','posui','positum','3ª'],['sino','sivi','situm','3ª'],
 ['sero','sevi','satum','3ª'],['sero','serui','sertum','3ª'],
 ['peto','petivi','petitum','3ª'],['peto','petii','petitum','3ª'],
 ['quaero','quaesivi','quaesitum','3ª'],['quæro','quæsivi','quæsitum','3ª'],['quiro','quisivi','quisitum','3ª'],
 ['linquo','liqui','lictum','3ª'],['do','didi','ditum','3ª'],
 ['fundo','fudi','fusum','3ª'],['figo','fixi','fixum','3ª'],['tego','texi','tectum','3ª'],
 ['ludo','lusi','lusum','3ª'],['rodo','rosi','rosum','3ª'],['rado','rasi','rasum','3ª'],
 ['credo','credidi','creditum','3ª'],['bibo','bibi','bibitum','3ª'],
 ['sumo','sumpsi','sumptum','3ª'],['emo','emi','emptum','3ª'],['imo','emi','emptum','3ª'],
 ['scindo','scidi','scissum','3ª'],['findo','fidi','fissum','3ª'],['sperno','sprevi','spretum','3ª'],
 ['sterno','stravi','stratum','3ª'],['tollo','sustuli','sublatum','3ª'],
 ['dormio','dormivi','dormitum','4ª'],['venio','veni','ventum','4ª'],['sentio','sensi','sensum','4ª'],
 ['sedeo','sedi','sessum','2ª'],['sideo','sedi','sessum','2ª'],['video','vidi','visum','2ª'],
 ['rideo','risi','risum','2ª'],['teneo','tenui','tentum','2ª'],['tineo','tinui','tentum','2ª'],
 ['jubeo','jussi','jussum','2ª'],['iubeo','iussi','iussum','2ª'],
 ['eo','ii','itum','irr.'],['eo','ivi','itum','irr.'],
 ['loquor','locutus sum',null,'3ª'],['sequor','secutus sum',null,'3ª'],['utor','usus sum',null,'3ª'],
 ['patior','passus sum',null,'mx.'],['petior','pessus sum',null,'mx.'],
 ['morior','mortuus sum',null,'mx.'],['nascor','natus sum',null,'3ª'],
 ['nanciscor','nactus sum',null,'3ª'],['ficiscor','fectus sum',null,'3ª'],
 ['gradior','gressus sum',null,'mx.'],['gredior','gressus sum',null,'mx.'],
 ['labor','lapsus sum',null,'3ª'],['fungor','functus sum',null,'3ª'],
 ['queror','questus sum',null,'3ª'],['fruor','fructus sum',null,'3ª'],['fruor','fruitus sum',null,'3ª'],
 ['mereor','meritus sum',null,'2ª'],['vereor','veritus sum',null,'2ª'],['tueor','tuitus sum',null,'2ª']
];
const eoPrefixes=new Set(['','ab','ad','circum','co','ex','in','inter','intro','ob','per','præ','prae','præter','praeter','red','sub','trans']);
const irregularFero=new Map([
 ['fero',['tuli','latum']],['affero',['attuli','allatum']],['aufero',['abstuli','ablatum']],
 ['confero',['contuli','collatum']],['defero',['detuli','delatum']],['differo',['distuli','dilatum']],
 ['effero',['extuli','elatum']],['infero',['intuli','illatum']],['offero',['obtuli','oblatum']],
 ['perfero',['pertuli','perlatum']],['profero',['protuli','prolatum']],['refero',['rettuli','relatum']],
 ['suffero',['sustuli','sublatum']],['transfero',['transtuli','translatum']]
]);
function classMatches(inf,conj,head){
  const dep=head.endsWith('or');
  if(conj==='irr.')return /(?:īre|ferre)$/u.test(inf);
  if(dep){
    if(conj==='3ª'||conj==='mx.')return /ī$/u.test(inf)&&!/ērī$|ārī$|īrī$/u.test(inf);
    if(conj==='2ª')return /ērī$/u.test(inf);
    return false;
  }
  return (conj==='3ª'||conj==='mx.')?/ĕre$/u.test(inf):conj==='2ª'?/ēre$/u.test(inf):conj==='4ª'?/īre$/u.test(inf):false;
}
function explicitMatch(source,ending,full){return source===ending||source===full;}
export function latinFamilyCandidates(input){
  const basic=normalizeLatinEvidence(input),head=basic.lemma;
  if(input.genders?.length||!/^[a-zæœ]+$/u.test(head)||input.des?.length!==1)return [];
  const parts=input.des[0].split(/\s*,\s*/u).map(s=>s.trim());
  if(parts.length<2||parts.length>3)return [];
  const inf=parts.at(-1),p=uq(parts[0]),s=parts.length===3?uq(parts[1]):null;
  const out=[];
  function emit(perfect,supine,conjugation,rule,partial=false){
    const candidate={lemma:head,perfect,supine,conjugation,rule,status:'candidate-needs-check',source:{rawHead:input.rawHead,head:input.head,grammar:input.des[0]},partial};
    if(!partial)candidate.teacher={latin:[head,perfect,...(supine?[supine]:[])].join(', '),meta:'('+conjugation+')'};
    if(!out.some(c=>c.perfect===perfect&&c.supine===supine&&c.conjugation===conjugation))out.push(candidate);
  }
  for(const [root,perf,sup,conj] of roots){
    if(!head.endsWith(root)||!classMatches(inf,conj,head))continue;
    const prefix=head.slice(0,-root.length);
    if(!(root==='eo'?eoPrefixes:prefixes).has(prefix))continue;
    // Compound variants with changed prefixes are intentionally excluded,
    // except the explicit irregular-fero table below.
    const perfect=prefix+perf, supine=sup?prefix+sup:null;
    if(!explicitMatch(p,perf,perfect))continue;
    if(sup===null){if(s!==null||!head.endsWith('or'))continue;emit(perfect,null,conj,root);continue;}
    if(s===null){emit(perfect,null,conj,root,true);continue;}
    if(explicitMatch(s,sup,supine))emit(perfect,supine,conj,root);
  }
  const irr=irregularFero.get(head);
  if(irr&&/ferre$/u.test(inf)&&s!==null&&p===irr[0]&&s===irr[1])emit(irr[0],irr[1],'irr.','fero-full-source');
  return out;
}
