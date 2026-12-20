import {movableNu27,protectedRow,rescue,supportPreference,supplement,prepositionSense,readerSupplement,schoolUse} from './respaldo.mjs';
const schoolGreekR3={
 "47194": [
  "γῆ, γῆς (ἡ)",
  "tierra",
  "terra"
 ],
 "97473": [
  "χώρα, χώρας (ἡ)",
  "región",
  "regió"
 ],
 "25665": [
  "βία, βίας (ἡ)",
  "fuerza",
  "força"
 ],
 "64087": [
  "ναῦς, νεώς (ἡ)",
  "nave",
  "nau"
 ],
 "69092": [
  "πᾶς, πᾶσα, πᾶν",
  "todo/a",
  "tot/tota"
 ],
 "48060": [
  "ἡδύς, ἡδεῖα, ἡδύ",
  "dulce, agradable",
  "dolç/a, agradable"
 ],
 "90978": [
  "τις, τι (pron. indef.)",
  "alguien, algo, algún",
  "algú, alguna cosa, algun"
 ],
 "65424": [
  "ὅς, ἥ, ὅ (pron. rel.)",
  "que, el cual",
  "que, el qual"
 ],
 "58671": [
  "λήθη, λήθης (ἡ)",
  "olvido",
  "oblit"
 ],
 "2874": [
  "Ὀδυσσεύς, Ὀδυσσέως (ὁ)",
  "Odiseo",
  "Odisseu"
 ],
 "5948": [
  "Κύκλωψ, Κύκλωπος (ὁ)",
  "cíclope",
  "ciclop"
 ],
 "6581": [
  "Λωτοφάγοι, Λωτοφάγων (οἱ; pl.)",
  "lotófagos",
  "lotòfags"
 ],
 "59840": [
  "λωτός, λωτοῦ (ὁ)",
  "loto",
  "lotus"
 ],
 "59480": [
  "λοιπός, –ή, –όν",
  "restante",
  "restant"
 ],
 "52752": [
  "καταντάω",
  "llegar",
  "arribar"
 ],
 "53607": [
  "κατοικέω",
  "habitar",
  "habitar"
 ],
 "52660": [
  "καταμένω",
  "permanecer",
  "romandre"
 ],
 "47124": [
  "γεύω",
  "dar a probar, probar (med.)",
  "donar a tastar, tastar (med.)"
 ],
 "24284": [
  "αἰσθάνομαι",
  "percibir, darse cuenta",
  "percebre, adonar-se"
 ],
 "61601": [
  "μετά (prep.)",
  "con, después de",
  "amb, després de"
 ],
 "79120": [
  "προσπλέω",
  "navegar hacia",
  "navegar cap a"
 ],
 "79098": [
  "προσπελάζω",
  "acercarse",
  "acostar-se"
 ],
 "38904": [
  "ἐπί (prep.)",
  "sobre, hacia",
  "sobre, cap a"
 ]
};
import {teacherHeads, teacherKey, formatCompatible} from './teacher-general.mjs';
import {foldGreek} from './lexicon-core/experimental/phraseology/greek-phraseology.mjs';
import {ordinaryGreekElision} from './lexicon-core/experimental/lexicon/greek-elision-context.mjs';

export const categories={noun:'nouns',nominal:'nouns','nominal-multiple-genders':'adjectives',verb:'verbs',
 adjective:'adjectives',pronoun:'pronouns',adverb:'adverbs',preposition:'prepositions',conjunction:'conjunctions',
 interjection:'interjections',particle:'particles',article:'articles',numeral:'numerals'};

const normalize=text=>text.normalize('NFC').trim().replace(/\s+/gu,' ');
const eligible=candidate=>candidate.lemmaStatus==='engine-attested' && candidate.exact!==false;

export function usableCitation(candidate){
 const c=candidate.citation;
 if(!eligible(candidate)||!c||c.referenceOnly)return null;
 if(c.status==='proposal'&&c.entry)return c.entry;
 // Partial quantity display retains unmarked members of the original citation.
 // It exists only after the common engine has accepted that citation.
 if(c.status==='pending'&&c.partial&&Array.isArray(c.witnesses)&&Array.isArray(c.unresolved))return c.partial;
 return null;
}

function corroboratedGreekGenitive(citation,entry){
 if(citation.category!=='nominal-multiple-genders')return false;
 const members=entry.replace(/\([^()]*\)/gu,'').split(',').map(p=>p.trim());
 const ending=members[1];
 if(members.length!==2||!ending||!/^[–—−-]\p{Script=Greek}[\p{Script=Greek}\p{M}]*$/u.test(ending))return false;
 const genitive=teacherKey(ending.slice(1),'grc');
 return Boolean(citation.native?.readings?.some(r=>!r.moods.length&&r.grammaticalCases.includes('genitive')&&
  r.numbers.length===1&&r.numbers[0]==='singular'&&teacherKey(r.surface,'grc').endsWith(genitive)));
}

// Normalize the old list serialization only at boundaries, not apostrophes
// inside words (important in Valencian). Never collapse different senses.
function cleanGreekTeacherMeaning(text){
 if(!text.includes(',')||!/[’‘]/u.test(text))return text;
 const parts=text.split(',').map(p=>p.trim());
 const clean=parts.map(p=>p.replace(/^[‘’]\s*/u,'').replace(/\s*[‘’]$/u,''));
 return clean.every(p=>p&&!/[‘’]/u.test(p))?clean.join(', '):text;
}
function readTeacher(candidate, language, citation, word, allCandidates=[]){
 const c=candidate.citation;
 const head=teacherKey(candidate.lemma,language);
 return (candidate.teacherProposals??[]).filter(proposal=>{
  if(!proposal.meaning||proposal.reviewOnly)return false;
  if(language==='grc'&&['article','particle','adverb','conjunction','preposition','interjection'].includes(c.category)&&
    /,.*\((?:ὁ|ἡ|τό|τὸ)\)\s*$/u.test(proposal.entry))return false;
  const relation=proposal.candidateRelations.find(r=>r.key===candidate.key&&r.sourceId===candidate.sourceId&&!r.reviewOnly);
  if(!relation)return false;
  // When the audited head is homographic, an EXPLICIT POS in the teacher
  // entry plus a single exact native candidate of that POS is positive evidence.
  // It only supplies the alternative's gloss; it does not select the identity.
  const label=proposal.entry.match(/\((conj\.|adv\.|part\.|prep\.|interj\.)\)\s*$/u)?.[1];
  const pos={'conj.':'conjunction','adv.':'adverb','part.':'particle','prep.':'preposition','interj.':'interjection'}[label];
  const sameHead=x=>x.normalize('NFC')===candidate.lemma.normalize('NFC');
  const qualified=language==='grc'&&candidate.exact===true&&pos===c.category&&proposal.nativeHeadAudit?.nativeIds.includes(candidate.sourceId)&&
   teacherHeads(proposal.entry,language).some(sameHead)&&candidate.readings.some(r=>r.exact===true&&r.partsOfSpeech.includes(pos))&&
   allCandidates.filter(x=>x.exact===true&&sameHead(x.lemma??'')&&x.citation?.category===pos).length===1;
  if(!relation.uniqueNativeHead&&!qualified)return false;
  if(!teacherHeads(proposal.entry,language).some(alias=>teacherKey(alias,language)===head))return false;
  if(formatCompatible(proposal.entry,{...c,entry:citation,status:'proposal'},language))return true;
  if(language==='grc'&&corroboratedGreekGenitive(c,proposal.entry))return true;
  if(c.category==='verb'&&c.convention==='present-lemma-only')return proposal.entry.trim().normalize('NFC')===candidate.lemma.normalize('NFC');
  // A unique audited invariable or a short verb citation has no comparable
  // second member. Keep the engine citation and the teacher's own wording.
  if(c.category==='verb'&&language==='la'&&/^\S+\s+\((?:[1-4]ª|mx\.|irr\.)\)$/u.test(citation))
   return /\((?:[1-4]ª|mx\.|irr\.)\)\s*$/u.test(proposal.entry);
  if(!['adverb','conjunction','preposition','particle','interjection','numeral','invariable','article'].includes(c.category))return false;
  // Preserve any government stated in the documented meaning. An audited
  // invariable is still anchored to the exact whole form in this context.
  return teacherKey(word,language)===head;
 });
}

// Separate a documented general-vocabulary gloss from citation completeness.
// A unique audited native head is necessary but not sufficient: the exact
// contextual form and the pinned paradigm must corroborate its category.
function recoverGreekTeacherGloss(candidate,word){
 const c=candidate.citation,p=c?.native;
 if(candidate.exact!==true||!p||p.status!=='ok'||p.sourceId!==String(candidate.sourceId)||p.nextOffset!==null||c.referenceOnly)return [];
 const k=v=>teacherKey(v,'grc');
 const head=k(candidate.lemma);
 const actual=candidate.readings.filter(r=>r.exact===true&&k(r.surface)===k(word));
 if(!actual.length)return [];
 const native=p.readings.filter(r=>!r.dialects?.some(d=>!['attic','prose'].includes(d))&&!r.degrees?.length&&!r.tagFlags?.some(f=>['adverbial','irreg_comp','irreg_superl'].includes(f)));
 const nominal=r=>!r.moods.length&&r.grammaticalCases.length&&!r.tagFlags?.includes('adverbial');
 const finiteOrParticiple=r=>r.moods.length>0;
 const matches=(form,witness)=>{
  const compressed=/^[–—−-]/u.test(form),a=k(form.replace(/^[–—−-]/u,'')),b=k(witness.surface);
  if(!compressed)return a===b;
  if(b.endsWith(a))return true;
  // An unaccented abbreviated genitive ending does not assert an accent.
  // This comparison occurs only inside a single pinned, exact head identity.
  // Never apply it to a whole queried form or candidate identity.
  const base=x=>x.normalize('NFD').replace(/\p{M}/gu,'').normalize('NFC');
  return !/\p{M}/u.test(a.normalize('NFD'))&&base(b).endsWith(base(a));
 };
 const slot=(gramCase,g,form)=>native.some(r=>nominal(r)&&r.numbers.length===1&&r.numbers[0]==='singular'&&r.grammaticalCases.includes(gramCase)&&r.genders.includes(g)&&matches(form,r));
 const gs=['masculine','feminine','neuter'];
 const headG=gs.filter(g=>slot('nominative',g,candidate.lemma));
 const explicitGender={ 'ὁ':'masculine','ἡ':'feminine','τό':'neuter' };
 return (candidate.teacherProposals??[]).flatMap(t=>{
  if(!t.meaning||t.reviewOnly||!t.candidateRelations.some(r=>r.key===candidate.key&&r.sourceId===candidate.sourceId&&r.uniqueNativeHead&&!r.reviewOnly))return [];
  if(!teacherHeads(t.entry,'grc').some(h=>k(h)===head))return [];
  const parts=t.entry.replace(/\([^()]*\)/gu,'').split(',').map(s=>s.trim());
  const gender=t.entry.match(/\((ὁ|ἡ|τό|τὸ)\)\s*$/u)?.[1];
  const genderExpected=gender?explicitGender[k(gender)]:null;
  const compatibleActual=g=>actual.every(r=>nominal(r)&&r.genders.includes(g));
  let category=null;
  // Single-gender noun: corroborate BOTH head and genitive in the same gender.
  // The actual form must be nominal in that gender (not an adverb or participle).
  if(parts.length===2&&headG.length===1&&!['verb','adverb','conjunction','preposition','article','particle','pronoun'].includes(c.category)&&
   (!gender||genderExpected===headG[0])&&compatibleActual(headG[0])&&slot('genitive',headG[0],parts[1]))category='nouns';
  // Adjective with three documented nominatives. For compressed school endings
  // require attestation of the full masculine stem, not only a common suffix.
  if(parts.length===3&&actual.every(nominal)&&!gender&&['nominal-multiple-genders','nominal','other'].includes(c.category)){
   const letters=String(candidate.lemma).normalize('NFD').match(/[^\p{M}]\p{M}*/gu)??[];
   const expand=x=>{
    if(!/^[–—−-]/u.test(x))return x;
    if(!/ος$/u.test(k(candidate.lemma).replace(/σ$/u,'ς')))return null;
    return letters.slice(0,-2).join('')+x.slice(1);
   };
   const forms=[parts[0],expand(parts[1]),expand(parts[2])];
   if(forms.every((f,i)=>f&&slot('nominative',gs[i],f))&&actual.every(r=>r.genders.some(g=>gs.includes(g))))category='adjectives';
  }
  // Verb with a present-head spelling or documented spelling variant only.
  if(c.category==='verb'&&c.convention==='present-lemma-only'&&parts.length===1&&actual.every(finiteOrParticiple)&&teacherHeads(t.entry,'grc').length>0)category='verbs';
  return category?[{...t,ordinaryGlossCategory:category,ordinaryGlossEvidence:'unique-audited-native-head+exact-reading+category-witness',certified:false}]:[];
 });
}

// Equivalencias de trabajo para la revisión escolar. Clave de fuente y lema,
// sin cambiar las tablas de identidad, las fichas exigibles ni el diario.
// El cuarto campo indica que el recorte original resulta impropio o incompleto.
const schoolNotes={
 la:{
  6804:['disco','aprender','aprendre',true],1273:['amo','amar','estimar',true],
  4491:['colligo','','recollir, reunir'],23404:['vendo','','vendre'],
  2872:['bonus','bueno/a','bo/bona',true],13121:['malus','malo/a','roín',true],
  18262:['pulcher','bello/a, hermoso/a','bell/bella, bonic/bonica',true],
  14520:['niger','','negre/negra'],687:['aeger','','malalt/malalta'],
  15793:['paro','preparar','preparar'],8775:['flos','','flor'],
  4257:['claudo','','tancar'],19233:['revoco','','tornar a cridar'],
  20338:['servus','esclavo','esclau',true],11731:['is','','ell, ella, això'],
  15989:['pecunia','dinero','diners'],2648:['Belgae','belgas','belgues',false,'Belgæ, –arum (m. pl.)'],6975:['divido','','dividir, repartir'],17205:['pons','','pont'],11838:['jubeo','','manar, ordenar'],19108:['rescindo','','tallar, separar'],
  5745:['cum','','quan, com'],
  22945:['ubi','donde, cuando','on, quan',true],9901:['hic','','este, esta, açò'],19146:['res','','cosa, assumpte'],
  14099:['munio','','fortificar, protegir'],
  7151:['dulcis','','dolç'],3462:['carmen','','poema, cant'],12053:['laetus','','alegre'],
  10541:['in','','en, sobre'],21651:['suus','su, suyo','seu, seua',true],
  20345:['se','','es, a si mateix'],17766:['primus','','primer'],12882:['lux','','llum, dia'],
  3089:['Caesar','','Cèsar'],406:['ad','','a, cap a'],18456:['quaero','','buscar, preguntar'],
  22798:['Tullus','','Tul·lus'],10081:['Hostilius','','Hostili'],962:['Albani','los albanos','els albans'],
  10799:['indico','anunciar, declarar','anunciar, declarar',true],18550:['qui','','que, qui, el qual'],
  22657:['trigeminus','triple, trillizo','triple, trigemin',true],3838:['certatio','competición, combate','competició, combat'],
  8662:['finio','terminar, poner fin a','acabar, posar fi a',true],1707:['apud','junto a, entre','al costat de, entre',true],
  19331:['Romani','','els romans'],5812:['Curiatius','','Curiaci'],8809:['foedus','','pacte, aliança'],
  10186:['icio','golpear, sellar un pacto','colpejar, segellar un pacte'],
  4840:['concurro','correr juntos, enfrentarse','córrer junts, enfrontar-se',true],
  20985:['statim','al instante','a l’instant',true],10413:['impar','','desigual, inferior'],
  9029:['fuga','','fugida'],20533:['simulo','fingir, simular','fingir, simular',true],
  20555:['singulus','de uno en uno','d’un en un'],16424:['per','','per, a través de'],
  11505:['intervallum','','interval, distància'],11226:['insequor','','seguir, perseguir'],
  11425:['interficio','matar','matar',true],12475:['liber','','lliure'],22905:['tu','','tu'],
  15690:['panis','','pa'],7281:['edo','','menjar'],908:['ago','llevar, hacer, actuar','portar, fer, actuar',true],
  1791:['arca','','caixa, cofre'],9375:['gladiator','','gladiador'],13579:['mercator','','mercader'],
  17518:['praemium','','premi'],11160:['inops','','pobre, necessitat'],18805:['recito','','recitar, llegir en veu alta'],
  16623:['peto','','dirigir-se a, demanar'],18363:['puto','pensar, considerar','pensar, considerar',true]
 },
 grc:{
  68216:['οἶνος','vino','vi'],56957:['κύριος','','senyor, sobirà'],
  25833:['βλέπω','mirar, ver','mirar, veure'],41958:['εἶδον','ver','veure'],
  35494:['ἐκ','','de, des de (+ gen.)'],
  47173:['γεωργός','campesino','llaurador',false,'γεωργός, –ου (ὁ)'],
  41371:['ἐργάζομαι','trabajar, cultivar','treballar, cultivar'],
  28523:['διαβαίνω','cruzar, atravesar','creuar, travessar'],
  42260:['εἰσέρχομαι','entrar','entrar'],28095:['δίδωμι','dar','donar'],65138:['νύξ','noche','nit'],76688:['πρός','','a, cap a, al costat de'],
  80440:['θάλασσα','mar','mar',false,'θάλασσα / θάλαττα, –ης'],
  47244:['γίγνομαι','llegar a ser, suceder','arribar a ser, succeir',true],
  65432:['ὅτε','cuando','quan'],11108:['ἄγγελος','mensajero','missatger'],
  33950:['ἔρχομαι','ir, venir','anar, vindre',true],44745:['φεύγω','huir, escapar','fugir, escapar',true],
  65371:['ὁ','el, la, lo','el, la',true],14110:['ἀκούω','oír, escuchar','sentir, escoltar',true],
  55379:['κόρη','muchacha','xica',false,'κόρη, –ης'],27403:['δέ','y, pero','i, però'],
  74713:['πόλις','ciudad','ciutat',false,'πόλις, –εως (ἡ)'],14952:['ἀλώπηξ','zorro','rabosa'],
  73861:['πίπτω','caer','caure'],42191:['εἰς','','a, cap a'],46103:['φρέαρ','pozo','pou'],
  81756:['θυγάτηρ','hija','filla',false,'θυγάτηρ, θυγατρός (ἡ)'],54392:['κῆπος','jardín, huerto','jardí, hort'],
  69168:['παίζω','jugar','jugar'],79915:['πύλη','puerta','porta',false,'πύλη, –ης (ἡ)'],
  54895:['κλείω','cerrar','tancar'],94047:['ὑπό','','davall, per'],15846:['ἀνάγκη','necesidad','necessitat',false,'ἀνάγκη, –ης'],
  60631:['μέν','por una parte, en efecto','d’una banda, en efecte'],59572:['λύκος','lobo','llop'],
  // Glosas escolares de las lecturas comunes. Las fichas homógrafas
  // siguen sin vínculo curricular ni ratificación.
  64955:['νόμος','ley','llei'],28123:['δίκαιος','justo/a','just/justa',false,'δίκαιος, –α, –ον'],
  48845:['ἵππος','caballo, yegua','cavall, egua'],
  95466:['ὦ','oh','oh'],65434:['ὅτι','que, porque','que, perquè'],
  19731:['ἀπέρχομαι','marcharse','anar-se’n'],58171:['λέγω','decir, hablar','dir, parlar',false,null,true],
  75000:['πολέμιος','enemigo','enemic'],76705:['πρόσειμι','acercarse','acostar-se'],
  60635:['μένω','permanecer, esperar','romandre, esperar',true],
  68282:['οἰκία','casa','casa',false,'οἰκία, –ας'],14639:['ἀλήθεια','verdad','veritat',false,'ἀλήθεια, –ας']
 }
};
function schoolNote(c,result){
 const a=schoolNotes[result.language]?.[c.sourceId];
 if(!a||a[0]!==c.lemma||c.translation.status==='identity-mismatch'||c.citation?.referenceOnly||
  c.references?.length||c.corrections?.some(y=>y.state!=='absent')||result.audit?.length)return null;
 return {meaning:a[result.locale==='va'?2:1],preferred:a[3],citation:a[4],verbSense:a[5],
  source:'C22 · equivalencia escolar provisional · '+c.source+' '+c.sourceId,certified:false,selected:null};
}

// Presentación escolar. El paradigma completo, las cantidades y la
// identidad nativa siguen disponibles para auditoría y exigibilidad.
function adjectiveHead(c,entry){
 if(c.posRaw!=='a'||c.citation?.native?.category!=='genders'||c.citation?.status!=='proposal')return entry;
 const fields=entry.split(', ');
 if(fields.length!==3||fields[0].includes('/')||entry.includes('('))return entry;
 const [head,f,n]=fields,ff=f.split(' / '),nn=n.split(' / ');
 const ends=stem=>ff.includes(stem+'a')&&nn.includes(stem+'um');
 // Solo abreviar dos formas efectivamente atestiguadas del mismo tema.
 if(head.endsWith('us')&&ends(head.slice(0,-2))||head.endsWith('er')&&ends(head))
  return head+', –a, –um';
 if(head.endsWith('er')){
  const stem=head.slice(0,-2)+'r';
  const suffix=stem.match(/(?:[cpt]h|[bcdfghjklmnpqrstvxz])r$/iu)?.[0];
  if(suffix&&ends(stem))return head+', –'+suffix+'a, –'+suffix+'um';
  if(suffix&&ff.includes(stem+'is')&&nn.includes(stem+'e'))return head+', –'+suffix+'is, –'+suffix+'e';
 }
 return entry;
}
export function pairedGloss(c,meaning,locale){
 if(c.posRaw!=='a'||c.citation?.category!=='adjective'||!meaning)return meaning;
 if(locale==='va'){
  const approved={blanc:'blanc/blanca',fort:'fort/forta',trist:'trist/trista',dolç:'dolç/dolça',roig:'roig/roja',romà:'romà/romana',negre:'negre/negra'};
  return meaning.split(', ').map(x=>Object.hasOwn(approved,x)?approved[x]:x).join(', ');
 }
 // Limitar la transformación a adjetivos simples. No inferir el género
 // de perífrasis, sustantivos, numerales ni palabras invariables como "grande".
 const supported=new Set(['malvado','malo','bueno','propicio','robusto','bello','hermoso','largo','corto','pequeño','alto','bajo','blanco','negro','rojo','amarillo','nuevo','viejo','antiguo','sacro','enfermo','mísero','tierno','rico','poco','mucho','agudo','público','duro','falso','sano','abierto','lento','rápido','digno','único','justo','injusto','frío','mismo','ciego','cierto','vacío','lleno','profundo','sencillo','serio','seguro','sucio','limpio']);
 const rows=c.teacherProposals?.filter(p=>!p.reviewOnly&&p.candidateRelations?.some(x=>x.key===c.key&&!x.reviewOnly))??[];
 return meaning.split(', ').map(x=>{
  if(!/^[a-záéíóúüñ]+o$/u.test(x))return x;
  const known=rows.some(p=>p.originalSpanish?.split(/[,;’‘ ]+/u).includes(x+'/a'));
  return known||supported.has(x)||/(?:oso|ivo|ano|ino|ado|ido|ento|undo|ario|ísimo)$/u.test(x)?x+'/a':x;
 }).join(', ');
}
const utFamily=c=>c?.posRaw==='c'&&((c.sourceId==='23149'&&c.lemma==='uti')||(c.sourceId==='23155'&&c.lemma==='ut'));
function schoolUt(view,locale,mood=''){
 const values=mood==='subjunctive'?['para que, que','perquè, que']:mood==='indicative'?['como, cuando','com, quan']:
   ['como, cuando, para que, que','com, quan, perquè, que'];
 return {...view,entry:'ut / uti (conj.)',category:'other',schoolFamily:'ut-uti',meaning:values[locale==='va'?1:0],
  source:'C22R1 · variantes de la conjunción · Collatinus 23155 y 23149'};
}
// Propuesta de traducción únicamente para una forma nominal corroborada.
// No modifica el enunciado, la categoría, el dialecto ni la lista curricular.
function ordinaryNounGloss(record,c){
 const result=record.result,paradigm=c.citation?.native;
 if(result.language!=='grc'||result.audit?.length||record.stamp?.locked||!c.exact||
    c.references?.length||c.citation?.referenceOnly||c.corrections?.some(x=>x.state!=='absent')||
    c.translation.status!=='pending'||!['noun','nominal','other'].includes(c.citation?.category)||
    !/^\p{Ll}/u.test(record.span.exact)||!/^\p{Ll}/u.test(c.lemma)||paradigm?.status!=='ok'||
    paradigm.sourceId!==c.sourceId||paradigm.nextOffset!==null)return null;
 const key=s=>teacherKey(s,'grc');
 const witness=r=>!r.editorialCorrection&&!r.moods.length&&r.grammaticalCases.length&&!r.tagFlags?.includes('adverbial');
 const attested=c.readings.filter(r=>r.exact&&key(r.surface)===key(record.span.exact));
 if(!attested.length||!attested.every(witness))return null;
 const same=result.candidates.filter(x=>x.exact&&x.lemma===c.lemma);
 if(same.length!==1||same[0].key!==c.key)return null;
 const labels=(c.teacherProposals??[]).filter(p=>!p.reviewOnly&&p.nativeHeadAudit?.nativeIds.includes(c.sourceId)&&
   p.entry.split(',').length===2&&teacherHeads(p.entry,'grc').some(h=>h.normalize('NFC')===c.lemma.normalize('NFC'))&&
   p.candidateRelations.some(r=>r.key===c.key&&r.sourceId===c.sourceId&&!r.reviewOnly));
 if(labels.length!==1)return null;
 const p=labels[0],parts=p.entry.match(/,\s*[–−—-]([\p{Script=Greek}\p{M}]+)(?:\s*\((ὁ|ἡ|τό|τὸ)\))?\s*$/u);
 if(!parts)return null;
 const explicit=parts[2]&&({'ὁ':'masculine','ἡ':'feminine','τό':'neuter'})[key(parts[2])];
 const unique=p.nativeHeadAudit.status==='uniqueHead';
 // Con homónimos se exige contraste real entre nombre propio y común
 // y genitivo del lema común inequívoco en el paradigma de la misma fuente.
 if(!unique&&!result.candidates.some(x=>x.exact&&proper(x)&&key(x.lemma)===key(c.lemma)))return null;
 const nom=paradigm.readings.filter(r=>witness(r)&&r.grammaticalCases.includes('nominative')&&
    r.numbers.includes('singular')&&key(r.surface)===key(c.lemma));
 const genders=new Set(nom.flatMap(r=>r.genders));
 if(genders.size!==1)return null;
 const [g]=genders;
 if(explicit&&explicit!==g||!attested.every(r=>r.genders.includes(g)))return null;
 const ending=key(parts[1]);
 const compatible=r=>witness(r)&&r.genders.includes(g)&&r.grammaticalCases.includes('genitive')&&r.numbers.includes('singular');
 const plain=x=>x.normalize('NFD').replace(/\p{M}/gu,'');
 const gen=paradigm.readings.filter(compatible).filter(r=>key(r.surface).endsWith(ending)||
  plain(ending)===ending&&plain(key(r.surface)).endsWith(ending));
 if(!gen.length)return null;
 // Una variante dialectal documentada solo corrobora la ficha junto con
 // un género expreso y una identidad única. Nunca cambia la forma examinada.
 if(!gen.some(r=>!r.dialects?.length||r.dialects.includes('attic')||r.dialects.includes('prose'))&&!(unique&&explicit))return null;
 const meaning=p.meaning??(c.ordinaryListEvidence?.id===p.id?c.ordinaryListEvidence.meaning:null);
 if(!meaning)return null;
 return {meaning:cleanGreekTeacherMeaning(meaning),source:'C22R2 · glosa nominal con paradigma contrastado · '+p.id,
    displayOnlyGloss:true,ordinaryGlossEvidence:'source-head+gender+genitive+context'};
}

export function documentedWord(record, candidate){
 const result=record.result;
 if(!result||result.audit?.length||!candidate||!eligible(candidate))return null;
 const c=candidate.citation;
 const citation=usableCitation(candidate);
 // A native head can be shown as a lemma while its school citation is pending.
 // Never present a protected or unavailable citation this way.
 const partial=!citation&&c?.status==='pending'&&!c.referenceOnly&&c.head&&candidate.lemma;
 if(!citation&&!partial)return null;
 const sourceNote=schoolNote(candidate,result);
 // Para las recuperaciones con homónimo propio se exige además paradigma,
 // grafía y testimonio de lectura nominal. La glosa no vota en la selección.
 const commonRecovery=result.language==='grc'&&['64955','28123'].includes(candidate.sourceId);
 const nominalWitness=commonRecovery&&candidate.exact===true&&/^\p{Ll}/u.test(record.span.exact)&&
   c.native?.status==='ok'&&c.native.nextOffset===null&&c.native.sourceId===candidate.sourceId&&
   candidate.readings.some(r=>r.exact&&!r.editorialCorrection&&r.grammaticalCases.length&&!r.moods.length)&&
   (candidate.sourceId==='64955'?c.category==='noun'&&c.native.readings.some(r=>r.surface.normalize('NFC')==='νόμου'&&
    r.grammaticalCases.includes('genitive')&&r.genders.includes('masculine')&&r.numbers.includes('singular')):
    ['δίκαιος','δικαία','δίκαιον'].every((f,i)=>c.native.readings.some(r=>r.surface.normalize('NFC')===f&&
      r.grammaticalCases.includes('nominative')&&r.numbers.includes('singular')&&r.genders.includes(['masculine','feminine','neuter'][i]))));
 const note=commonRecovery&&!nominalWitness?null:sourceNote?.citation?.endsWith('(ὁ)')&&c.category==='nominal-multiple-genders'&&
    !candidate.readings.some(r=>r.exact&&r.genders.includes('masculine')&&r.grammaticalCases.length)?null:sourceNote;
 const entry=note?.citation??citation??c.head;
 const parts=new Set(candidate.readings.flatMap(r=>r.partsOfSpeech??[]));
 const category=categories[c.category]??(parts.size===1?categories[[...parts][0]]:null)??'other';
 const local=(candidate.translation.proposals??[]).filter(p=>
  !p.reviewRequired || p.source==='Equivalencia valenciana textual del repertorio legado' &&
   p.via?.reviewRequired!==true);
 const valid=text=>text&&!/^(?:tr|intr|trans|intrans|adj|adv|pl|pron|prep|conj|sing|m|f|n|v|sust)\.?$/iu.test(text.trim());
 const native=local.find(p=>p.source.startsWith('R1:'))??local.find(p=>valid(p.text));
 const query=result.orthography?.query??record.span.exact;
 const teacher=citation?readTeacher(candidate,result.language,entry,query,result.candidates):[];
 const cleanMeaning=p=>cleanGreekTeacherMeaning(p.meaning).replace(/[’‘](?=\s+\(\+)/gu,'');
 const recovered=result.language==='grc'&&!native&&!teacher.length?recoverGreekTeacherGloss(candidate,query):[];
 const recoveredMeanings=new Set(recovered.map(p=>normalize(p.meaning)));
 const recovery=recoveredMeanings.size===1?recovered[0]:null;
 const legacy=!teacher.length&&!recovered.length?candidate.legacyGloss:null;
 // Una ficha escolar cuyo paradigma coincide con el de la lectura puede
 // abreviar la glosa. No se usa para vincular exigibilidad ni para ratificar.
 const latin=result.language==='la';
 const key=x=>teacherKey(x,result.language);
 const canonical=x=>key(x).replace(/[–—−]/gu,'-').replace(/\s+/gu,'');
 const matches=p=>p.candidateRelations.some(r=>r.key===candidate.key&&r.sourceId===candidate.sourceId&&!r.reviewOnly&&
    (r.uniqueNativeHead||r.relation==='school-form-compatible'&&p.nativeHeadAudit?.nativeIds.includes(candidate.sourceId)&&
      result.candidates.filter(x=>x.exact!==false&&x.citation&&formatCompatible(p.entry,x.citation,result.language)).length===1));
 const alternate=entry.replace(/\s+\/\s+[^,()]+/gu,'').replace(/\s+\(pron\.\)$/u,'');
 const acceptedSchoolForm=p=>valid(p.meaning)&&!p.reviewOnly&&matches(p)&&
   teacherHeads(p.entry,result.language).some(h=>key(h)===key(candidate.lemma)&&proper(candidate)===/^\p{Lu}/u.test(h))&&
   (formatCompatible(p.entry,{entry:alternate,status:'proposal'},result.language)||
    latin&&c.category==='verb'&&/\((?:[1-4]ª|mx\.|irr\.)\)$/u.test(entry)&&entry.slice(entry.lastIndexOf('('))===p.entry.slice(p.entry.lastIndexOf('('))||
    !latin&&partial&&p.entry.split(',').length===2&&candidate.readings.some(r=>r.exact&&r.grammaticalCases.length&&!r.moods.length)&&
     c.native?.readings?.some(r=>r.grammaticalCases.includes('genitive')&&r.numbers.includes('singular')&&key(r.surface).endsWith(key(p.entry.split(',')[1].trim().replace(/^[–—−-]/u,'')))));
 const extras=(candidate.teacherProposals??[]).filter(acceptedSchoolForm);
 const schoolRows=[...new Set([...teacher,...extras])].filter(p=>valid(p.meaning));
 const unique=new Set(schoolRows.map(p=>normalize(cleanMeaning(p))));
 const bestSchool=unique.size===1?schoolRows[0]:schoolRows.find(p=>canonical(p.entry)===canonical(entry)&&
   (native?.full??native?.via?.full??'').toLowerCase().includes(p.originalSpanish.toLowerCase()));
 const schoolGloss=bestSchool?{...bestSchool,meaning:cleanMeaning(bestSchool)}:null;
 const preferSchool=latin&&schoolGloss&&native&&!native.source.startsWith('R1:')&&
   (/^\d[. ]/u.test(native.full??'')||c.category==='verb'&&native.full?.includes(';')&&!native.text.includes(schoolGloss.meaning));
 const fallback=(preferSchool?schoolGloss:native)??schoolGloss??recovery??legacy;
 const documented=note?.meaning&&(!fallback||note.preferred&&!fallback.source?.startsWith('R1:'))?note:fallback;
 const compact=latin&&entry.includes(' / ')&&candidate.posRaw==='ap'&&extras.length&&
    !/[\u0304\u0306]/u.test(entry.normalize('NFD'))?alternate+' (pron.)':null;
 // A recovered gloss is not a new identity binding, a certified sense, or a
 // full school citation. The original teacher array remains unchanged for curriculum.
 const school=result.language==='grc'&&!recovery&&c.category!=='article'&&documented?.entry;
 const nominal=school&&corroboratedGreekGenitive(c,school);
 const displayed=compact??(school&&(nominal||formatCompatible(school,{...c,entry,status:'proposal'},'grc'))?school:entry);
 const standard={...(nominalWitness&&documented===note?{displayOnlyGloss:true}:{}),entry:displayed,meaning:documented?.text??documented?.meaning??'',category:recovery?.ordinaryGlossCategory??(legacy?.category==='noun'?'nouns':nominal?'nouns':category),partial:Boolean(partial),
  source:documented?.source??'',candidate,teacher,...(recovery?{ordinaryGlossEvidence:recovery.ordinaryGlossEvidence}:legacy?{ordinaryGlossEvidence:'legacy-source-bound-gloss-only'}:{}),decision:'ordinary-display',certified:false};
 // Validar el enunciado y el análisis con los mismos comprobadores del
 // repertorio general. No trasladar una equivalencia a una ficha curricular.
 const list=candidate.ordinaryListEvidence;
 if(!latin&&result.locale==='va'&&!standard.meaning&&list&&!record.stamp?.locked&&
    !candidate.citation?.referenceOnly&&!candidate.references?.length&&!candidate.corrections?.some(y=>y.state!=='absent')){
  const p=candidate.teacherProposals.find(x=>x.id===list.id&&x.originalSpanish===list.originalSpanish&&
    x.meaning==null&&!x.reviewOnly&&x.candidateRelations.some(r=>r.key===candidate.key&&r.sourceId===candidate.sourceId&&r.uniqueNativeHead&&!r.reviewOnly));
  if(p){
   const proposal={...candidate,teacherProposals:[{...p,meaning:list.meaning}]};
   const attested=(citation&&readTeacher(proposal,'grc',entry,query,result.candidates).length)||
    recoverGreekTeacherGloss(proposal,query).length||acceptedSchoolForm(proposal.teacherProposals[0]);
   if(attested)return {...standard,meaning:list.meaning,displayOnlyGloss:true,
    source:'C22R2 · equivalencia valenciana de la lista completa · '+p.id,ordinaryGlossEvidence:'legacy-exact-list+audited-head'};
  }
 }
 if(!latin&&!standard.meaning){
  const gloss=ordinaryNounGloss(record,candidate);
  if(gloss)return {...standard,...gloss};
 }
 if(!latin||partial||candidate.references?.length||candidate.corrections?.some(y=>y.state!=='absent')||standard.source.startsWith('R1:'))return standard;
 if(utFamily(candidate))return schoolUt(standard,result.locale);
 const short=adjectiveHead(candidate,standard.entry),paired=pairedGloss(candidate,standard.meaning,result.locale);
 return {...standard,entry:short,meaning:paired,...(paired!==standard.meaning?{unpairedMeaning:standard.meaning}:{} )};
}

const withoutQuantities=text=>text.normalize('NFD').replace(/[\u0304\u0306]/gu,'').normalize('NFC');

const proper=candidate=>/^\p{Lu}/u.test(candidate.lemma);
const finite=candidate=>candidate.readings.some(r=>r.persons.length&&
 r.moods.some(m=>['indicative','subjunctive','optative','imperative'].includes(m)));
const hasCase=(candidate,name)=>candidate.readings.some(r=>r.grammaticalCases.includes(name));
const letterKey=value=>withoutQuantities(value).toLowerCase();
const quantityCompatible=(word,surface)=>{
 if(!surface||letterKey(word)!==letterKey(surface))return false;
 const marks=value=>value.normalize('NFD').toLowerCase().match(/\p{L}\p{M}*/gu)??[];
 const witnesses=marks(surface);
 return marks(word).every((part,i)=>[...part].filter(c=>/[\u0304\u0306]/u.test(c)).every(c=>witnesses[i]?.includes(c)));
};

// Señales ordinarias efímeras. Solo se puntúan lecturas ya emitidas por el motor.
const admissible=c=>c.readings.filter(r=>r.exact!==false&&!r.editorialCorrection);
const agree=(a,b)=>['numbers','genders','grammaticalCases'].every(k=>!a[k].length||!b[k].length||a[k].some(x=>b[k].includes(x)));
const numeral=c=>/\(num\.\)/u.test(c.citation?.entry??'')||c.citation?.category==='numeral';
const grammatical=c=>c.citation?.category;
const schoolNoun=c=>['noun','nominal','pronoun'].includes(grammatical(c))||c.posRaw==='n';
const article=c=>grammatical(c)==='article';
const participle=r=>r.moods.includes('participle')||/^participio /u.test(r.raw);
const limited=(rows,predicate)=>{const a=rows.filter(predicate);return a.length?a:rows};
// Seleccionar el sentido después de desambiguar. Las reglas no dan votos,
// no modifican el repertorio y se descartan con evidencias contradictorias.
// Ayudas de lectura escolares. Cada clave pertenece a la versión exacta
// del repertorio. No crea lecturas, equivalencias curriculares ni ratificaciones.
const school5=Object.freeze({
 "35414": [
  "p",
  "ἐγώ, ἡμεῖς (pron. pers.)",
  "yo, nosotros/as",
  "jo, nosaltres"
 ],
 "86276": [
  "p",
  "σύ, ὑμεῖς (pron. pers.)",
  "tú, vosotros/as",
  "tu, vosaltres"
 ],
 "24704": [
  "p",
  "αὐτός, –ή, –ό (pron.)",
  "él, ella, él mismo",
  "ell, ella, ell mateix"
 ],
 "68604": [
  "p",
  "οὗτος, αὕτη, τοῦτο (pron. dem.)",
  "este, esta, esto",
  "este, esta, açò"
 ],
 "35629": [
  "p",
  "ἐκεῖνος, –η, –ο (pron. dem.)",
  "aquel, aquella, aquello",
  "aquell, aquella, allò"
 ],
 "65372": [
  "p",
  "ὅδε, ἥδε, τόδε (pron. dem.)",
  "este, esta, esto",
  "este, esta, açò"
 ],
 "65430": [
  "p",
  "ὅστις, ἥτις, ὅ τι (pron. rel.)",
  "quienquiera que, el que",
  "qualsevol que, el qui"
 ],
 "90874": [
  "p",
  "τίς, τί (pron. interr.)",
  "quién, qué, cuál",
  "qui, què, quin"
 ],
 "32376": [
  "p",
  "ἑαυτοῦ, –ῆς, –οῦ (pron. refl.)",
  "de sí mismo/a",
  "de si mateix/a"
 ],
 "14758": [
  "p",
  "ἀλλήλων (pron. recípr.)",
  "unos a otros",
  "els uns als altres"
 ],
 "68672": [
  "p",
  "οὐδείς, οὐδεμία, οὐδέν",
  "nadie, ninguno, nada",
  "ningú, cap, res"
 ],
 "91112": [
  "p",
  "τοιοῦτος, τοιαύτη, τοιοῦτο",
  "tal, de esta clase",
  "tal, d’esta classe"
 ],
 "91253": [
  "p",
  "τοσοῦτος, τοσαύτη, τοσοῦτο",
  "tan grande, tanto",
  "tan gran, tant"
 ],
 "83331": [
  "p",
  "σφεῖς, σφῶν (pron. pers.)",
  "ellos/as",
  "ells/elles"
 ],
 "48197": [
  "a",
  "ἡμέτερος, –α, –ον",
  "nuestro/a",
  "nostre/nostra"
 ],
 "93061": [
  "a",
  "ὑμέτερος, –α, –ον",
  "vuestro/a",
  "vostre/vostra"
 ],
 "36975": [
  "a",
  "ἐμός, –ή, –όν",
  "mi, mío/a",
  "meu/meua"
 ],
 "84826": [
  "a",
  "σός, –ή, –όν",
  "tu, tuyo/a",
  "teu/teua"
 ],
 "75394": [
  "a",
  "πολύς, πολλή, πολύ",
  "mucho/a, numeroso/a",
  "molt/a, nombrós/osa"
 ],
 "60593": [
  "a",
  "μέγας, μεγάλη, μέγα",
  "grande",
  "gran"
 ],
 "10444": [
  "a",
  "ἅπας, ἅπασα, ἅπαν",
  "todo/a, entero/a",
  "tot/tota, sencer/a"
 ],
 "11335": [
  "a",
  "ἄλλος, –η, –ο",
  "otro/a",
  "altre/altra"
 ],
 "32362": [
  "a",
  "ἕτερος, –α, –ον",
  "otro/a, distinto/a",
  "altre/altra, diferent"
 ],
 "32296": [
  "a",
  "ἕκαστος, –η, –ον",
  "cada uno/a",
  "cadascú, cadascuna"
 ],
 "13154": [
  "a",
  "ἀγαθός, –ή, –όν",
  "bueno/a",
  "bo/bona"
 ],
 "50636": [
  "a",
  "κακός, –ή, –όν",
  "malo/a",
  "dolent/a"
 ],
 "51105": [
  "a",
  "καλός, –ή, –όν",
  "bello/a, noble",
  "bell/a, noble"
 ],
 "67736": [
  "a",
  "ὀρθός, –ή, –όν",
  "recto/a, correcto/a",
  "recte/a, correcte/a"
 ],
 "27562": [
  "a",
  "δεινός, –ή, –όν",
  "terrible, hábil",
  "terrible, hàbil"
 ],
 "68258": [
  "a",
  "οἰκεῖος, –α, –ον",
  "propio/a, familiar",
  "propi/pròpia, familiar"
 ],
 "68158": [
  "a",
  "οἷος, –α, –ον",
  "tal como, de qué clase",
  "tal com, de quina classe"
 ],
 "31347": [
  "a",
  "δυνατός, –ή, –όν",
  "capaz, posible",
  "capaç, possible"
 ],
 "65426": [
  "a",
  "ὅσιος, –α, –ον",
  "piadoso/a, sagrado/a",
  "pietós/osa, sagrat/ada"
 ],
 "32667": [
  "a",
  "ἑκών, ἑκοῦσα, ἑκόν",
  "voluntario/a",
  "voluntari/ària"
 ],
 "26979": [
  "a",
  "ξύλινος, –η, –ον",
  "de madera",
  "de fusta"
 ],
 "89958": [
  "a",
  "ταχύς, ταχεῖα, ταχύ",
  "rápido/a, veloz",
  "ràpid/a, veloç"
 ],
 "26381": [
  "a",
  "βραδύς, βραδεῖα, βραδύ",
  "lento/a",
  "lent/a"
 ],
 "73034": [
  "a",
  "περιμήκης, –ες",
  "muy largo/a, muy alto/a",
  "molt llarg/a, molt alt/a"
 ],
 "242": [
  "n",
  "Ἑρμῆς, Ἑρμοῦ (ὁ)",
  "Hermes",
  "Hermes"
 ],
 "13418": [
  "n",
  "ἀγορά, –ᾶς (ἡ)",
  "plaza, mercado",
  "plaça, mercat"
 ],
 "45039": [
  "n",
  "φιλία, –ας (ἡ)",
  "amistad",
  "amistat"
 ],
 "95481": [
  "n",
  "ὠφέλεια, –ας (ἡ)",
  "beneficio, utilidad",
  "benefici, utilitat"
 ],
 "53861": [
  "n",
  "κέρδος, κέρδους (τό)",
  "ganancia, beneficio",
  "guany, benefici"
 ],
 "12741": [
  "n",
  "ἀετός, –οῦ (ὁ)",
  "águila",
  "àguila"
 ],
 "14952": [
  "n",
  "ἀλώπηξ, ἀλώπεκος (ἡ)",
  "zorra, zorro",
  "rabosa"
 ],
 "27431": [
  "n",
  "δένδρον, –ου (τό)",
  "árbol",
  "arbre"
 ],
 "25575": [
  "n",
  "βεβαίωσις, –εως (ἡ)",
  "confirmación, garantía",
  "confirmació, garantia"
 ],
 "88607": [
  "n",
  "συνήθεια, –ας (ἡ)",
  "costumbre, trato habitual",
  "costum, tracte habitual"
 ],
 "80453": [
  "n",
  "θάμνος, –ου (ὁ)",
  "arbusto, matorral",
  "arbust, matoll"
 ],
 "17627": [
  "n",
  "ἀνήρ, ἀνδρός (ὁ)",
  "hombre",
  "home"
 ],
 "71609": [
  "n",
  "πατήρ, πατρός (ὁ)",
  "padre",
  "pare"
 ],
 "62183": [
  "n",
  "μήτηρ, μητρός (ἡ)",
  "madre",
  "mare"
 ],
 "33919": [
  "n",
  "ἔργον, –ου (τό)",
  "obra, trabajo",
  "obra, treball"
 ],
 "28130": [
  "n",
  "δίκη, –ης (ἡ)",
  "justicia",
  "justícia"
 ],
 "48193": [
  "n",
  "ἡμέρα, –ας (ἡ)",
  "día",
  "dia"
 ],
 "25451": [
  "n",
  "βασιλεύς, –έως (ὁ)",
  "rey",
  "rei"
 ],
 "92526": [
  "n",
  "ὕδωρ, ὕδατος (τό)",
  "agua",
  "aigua"
 ],
 "97998": [
  "n",
  "ψυχή, –ῆς (ἡ)",
  "alma, vida",
  "ànima, vida"
 ],
 "22125": [
  "n",
  "ἀρετή, –ῆς (ἡ)",
  "virtud, excelencia",
  "virtut, excel·lència"
 ],
 "66234": [
  "n",
  "ὄνομα, ὀνόματος (τό)",
  "nombre",
  "nom"
 ],
 "87181": [
  "n",
  "συμφορά, –ᾶς (ἡ)",
  "suceso, desgracia",
  "succés, desgràcia"
 ],
 "29337": [
  "n",
  "διαθήκη, –ης (ἡ)",
  "disposición, testamento",
  "disposició, testament"
 ],
 "10764": [
  "n",
  "ἁμαρτία, –ας (ἡ)",
  "error, falta",
  "error, falta"
 ],
 "45869": [
  "n",
  "φονεύς, –έως (ὁ)",
  "asesino",
  "assassí"
 ],
 "47490": [
  "n",
  "γνώμη, –ης (ἡ)",
  "opinión, decisión",
  "opinió, decisió"
 ],
 "24350": [
  "n",
  "αἰτία, –ας (ἡ)",
  "causa, acusación",
  "causa, acusació"
 ],
 "30610": [
  "n",
  "δόμος, –ου (ὁ)",
  "casa, morada",
  "casa, llar"
 ],
 "60944": [
  "n",
  "μειράκιον, –ου (τό)",
  "joven, muchacho",
  "jove, xic"
 ],
 "86040": [
  "n",
  "στρατός, –οῦ (ὁ)",
  "ejército",
  "exèrcit"
 ],
 "68211": [
  "n",
  "οἶκος, –ου (ὁ)",
  "casa, familia",
  "casa, família"
 ],
 "74725": [
  "n",
  "πόνος, –ου (ὁ)",
  "trabajo, fatiga, dolor",
  "treball, fatiga, dolor"
 ],
 "95751": [
  "n",
  "χάρις, χάριτος (ἡ)",
  "gracia, favor, gratitud",
  "gràcia, favor, gratitud"
 ],
 "65456": [
  "n",
  "ὁδός, –οῦ (ἡ)",
  "camino, viaje",
  "camí, viatge"
 ],
 "53073": [
  "v",
  "κατασκευάζω",
  "preparar, construir",
  "preparar, construir"
 ],
 "78719": [
  "v",
  "προσφέρω",
  "llevar, ofrecer",
  "portar, oferir"
 ],
 "80387": [
  "v",
  "πωλέω",
  "vender",
  "vendre"
 ],
 "20836": [
  "v",
  "ἀποκρίνω",
  "separar, distinguir",
  "separar, distingir"
 ],
 "27434": [
  "v",
  "δέομαι",
  "necesitar, pedir",
  "necessitar, demanar"
 ],
 "33895": [
  "v",
  "ἔθω",
  "acostumbrar",
  "acostumar"
 ],
 "73192": [
  "v",
  "περιποιέω",
  "procurar, proporcionar",
  "procurar, proporcionar"
 ],
 "28692": [
  "v",
  "διαγιγνώσκω",
  "distinguir, decidir",
  "distingir, decidir"
 ],
 "16040": [
  "v",
  "ἀναβαίνω",
  "subir",
  "pujar"
 ],
 "64597": [
  "v",
  "νεοσσοποιέω",
  "anidar",
  "fer niu"
 ],
 "94110": [
  "v",
  "ὑπόκειμαι",
  "estar debajo",
  "estar davall"
 ],
 "90854": [
  "v",
  "τίκτω",
  "dar a luz, parir",
  "donar a llum, parir"
 ],
 "68205": [
  "v",
  "οἶδα",
  "saber, conocer",
  "saber, conéixer"
 ],
 "41963": [
  "v",
  "εἶπον",
  "decir",
  "dir"
 ],
 "21233": [
  "v",
  "ἀποθνήσκω",
  "morir",
  "morir"
 ],
 "81446": [
  "v",
  "θνήσκω",
  "morir",
  "morir"
 ],
 "60618": [
  "v",
  "μέλλω",
  "ir a, estar a punto de",
  "anar a, estar a punt de"
 ],
 "51479": [
  "v",
  "καθίστημι",
  "establecer, colocar",
  "establir, col·locar"
 ],
 "92355": [
  "v",
  "τυγχάνω",
  "obtener, encontrarse",
  "obtindre, trobar-se"
 ],
 "44779": [
  "v",
  "φημί",
  "decir, afirmar",
  "dir, afirmar"
 ],
 "33841": [
  "v",
  "ἔοικα",
  "parecer, asemejarse",
  "semblar, assemblar-se"
 ],
 "10758": [
  "v",
  "ἁμαρτάνω",
  "errar, equivocarse",
  "errar, equivocar-se"
 ],
 "30958": [
  "v",
  "δράω",
  "hacer, actuar",
  "fer, actuar"
 ],
 "20944": [
  "v",
  "ἀπολύω",
  "soltar, liberar",
  "soltar, alliberar"
 ],
 "80075": [
  "v",
  "πυνθάνομαι",
  "informarse, preguntar",
  "informar-se, preguntar"
 ],
 "68194": [
  "v",
  "οἴομαι",
  "creer, pensar",
  "creure, pensar"
 ],
 "14083": [
  "v",
  "ἀκοντίζω",
  "lanzar la jabalina",
  "llançar la javelina"
 ],
 "89286": [
  "v",
  "σώζω",
  "salvar, conservar",
  "salvar, conservar"
 ],
 "42195": [
  "v",
  "εἰσάγω",
  "introducir, llevar dentro",
  "introduir, portar dins"
 ],
 "11858": [
  "v",
  "ἄρχω",
  "gobernar, comenzar",
  "governar, començar"
 ],
 "78766": [
  "v",
  "προσήκω",
  "corresponder, convenir",
  "correspondre, convindre"
 ],
 "89994": [
  "t",
  "τε (part.)",
  "y",
  "i"
 ],
 "11444": [
  "t",
  "ἄν (part.)",
  "partícula modal",
  "partícula modal"
 ],
 "46886": [
  "t",
  "γε (part.)",
  "al menos, precisamente",
  "almenys, precisament"
 ],
 "27906": [
  "t",
  "δή (part.)",
  "precisamente, en efecto",
  "precisament, en efecte"
 ],
 "91105": [
  "t",
  "τοίνυν (part.)",
  "por tanto, pues",
  "per tant, doncs"
 ],
 "76300": [
  "d",
  "ποτέ (adv.)",
  "alguna vez, en otro tiempo",
  "alguna vegada, en altre temps"
 ],
 "41904": [
  "c",
  "εἰ (conj.)",
  "si",
  "si"
 ],
 "33992": [
  "c",
  "ἐάν (conj.)",
  "si",
  "si"
 ],
 "95432": [
  "c",
  "ὡς (conj.)",
  "como, que, para que",
  "com, que, perquè"
 ],
 "95378": [
  "c",
  "ὥστε (conj.)",
  "de modo que",
  "de manera que"
 ],
 "38699": [
  "c",
  "ἐπεί (conj.)",
  "cuando, puesto que",
  "quan, ja que"
 ],
 "65401": [
  "c",
  "ὅπως (conj.)",
  "cómo, para que",
  "com, perquè"
 ],
 "95376": [
  "c",
  "ὥσπερ (conj.)",
  "como, igual que",
  "com, igual que"
 ],
 "59877": [
  "d",
  "μάλα (adv.)",
  "muy, mucho",
  "molt"
 ],
 "48564": [
  "d",
  "ἤδη (adv.)",
  "ya",
  "ja"
 ],
 "68601": [
  "d",
  "οὕτως (adv.)",
  "así",
  "així"
 ],
 "10437": [
  "d",
  "ἅμα (adv.)",
  "al mismo tiempo",
  "al mateix temps"
 ],
 "28270": [
  "r",
  "διά (prep.)",
  "a través de, por causa de",
  "a través de, a causa de"
 ],
 "93283": [
  "r",
  "ὑπέρ (prep.)",
  "sobre, en favor de",
  "sobre, a favor de"
 ],
 "9617": [
  "n",
  "Σωκράτης, –ους (ὁ)",
  "Sócrates",
  "Sòcrates"
 ],
 "10968": [
  "a",
  "ἄξιος, –α, –ον",
  "digno/a, merecedor/a",
  "digne/a, mereixedor/a"
 ],
 "47668": [
  "n",
  "γραφή, –ῆς (ἡ)",
  "escritura, acusación",
  "escriptura, acusació"
 ],
 "91111": [
  "p",
  "τοιόσδε, τοιάδε, τοιόνδε",
  "tal, como sigue",
  "tal, com seguix"
 ],
 "50488": [
  "a",
  "καινός, –ή, –όν",
  "nuevo/a",
  "nou/nova"
 ],
 "27219": [
  "a",
  "δαιμόνιος, –α, –ον",
  "divino/a, sobrenatural",
  "diví, divina, sobrenatural"
 ],
 "27218": [
  "n",
  "δαιμόνιον, –ου (τό)",
  "divinidad",
  "divinitat"
 ],
 "64209": [
  "a",
  "νέος, –α, –ον",
  "joven, nuevo/a",
  "jove, nou/nova"
 ],
 "31147": [
  "m",
  "δύο (num.)",
  "dos",
  "dos"
 ],
 "91424": [
  "m",
  "τρεῖς, τρία (num.)",
  "tres",
  "tres"
 ],
 "90055": [
  "m",
  "τέσσαρες, τέσσαρα (num.)",
  "cuatro",
  "quatre"
 ],
 "71791": [
  "m",
  "πέντε (num.)",
  "cinco",
  "cinc"
 ],
 "41883": [
  "m",
  "εἷς, μία, ἕν (num.)",
  "uno, una",
  "un, una"
 ],
 "27411": [
  "m",
  "δέκα (num.)",
  "diez",
  "deu"
 ],
 "76479": [
  "n",
  "πρέσβυς, –εως (ὁ)",
  "anciano, embajador",
  "ancià, ambaixador"
 ],
 "64694": [
  "a",
  "νεώτερος, –α, –ον",
  "más joven, menor",
  "més jove, menor"
 ],
 "23054": [
  "v",
  "ἀσθενέω",
  "estar enfermo/a, estar débil",
  "estar malalt/a, estar dèbil"
 ],
 "94819": [
  "v",
  "ὑποπτεύω",
  "sospechar",
  "sospitar"
 ],
 "15524": [
  "a",
  "ἀμφότερος, –α, –ον",
  "ambos/as",
  "tots dos, totes dues"
 ],
 "69018": [
  "v",
  "πάρειμι",
  "estar presente",
  "estar present"
 ],
 "7828": [
  "n",
  "Παρύσατις, Παρυσάτιδος (ἡ)",
  "Parisátide",
  "Parisàtide"
 ],
 "2008": [
  "n",
  "Ἀρταξέρξης, –ου (ὁ)",
  "Artajerjes",
  "Artaxerxes"
 ],
 "5983": [
  "n",
  "Κῦρος, –ου (ὁ)",
  "Ciro",
  "Cir"
 ],
 "7892": [
  "n",
  "Πέρσης, –ου (ὁ)",
  "persa",
  "persa"
 ],
 "65158": [
  "d",
  "νῦν (adv.)",
  "ahora",
  "ara"
 ],
 "59298": [
  "a",
  "λόγιος, –α, –ον",
  "erudito/a, instruido/a",
  "erudit/a, instruït/instruïda"
 ],
 "4741": [
  "n",
  "Φοῖνιξ, Φοίνικος (ὁ)",
  "fenicio",
  "fenici"
 ],
 "24011": [
  "a",
  "αἴτιος, –α, –ον",
  "responsable, culpable",
  "responsable, culpable"
 ],
 "28645": [
  "n",
  "διαφορά, –ᾶς (ἡ)",
  "diferencia, disputa",
  "diferència, disputa"
 ],
 "20083": [
  "r",
  "ἀπό (prep.)",
  "de, desde",
  "de, des de"
 ],
 "41605": [
  "a",
  "ἐρυθρός, –ά, –όν",
  "rojo/a",
  "roig/roja"
 ],
 "97480": [
  "n",
  "χῶρος, –ου (ὁ)",
  "lugar, territorio",
  "lloc, territori"
 ],
 "24620": [
  "d",
  "αὐτίκα (adv.)",
  "inmediatamente",
  "immediatament"
 ],
 "64173": [
  "n",
  "ναυτιλία, –ας (ἡ)",
  "navegación",
  "navegació"
 ],
 "60121": [
  "a",
  "μακρός, –ά, –όν",
  "largo/a, lejano/a",
  "llarg/a, llunyà/ana"
 ],
 "40825": [
  "v",
  "ἐπιτίθημι",
  "poner encima, añadir",
  "posar damunt, afegir"
 ],
 "19424": [
  "v",
  "ἀπαγινέω",
  "transportar, llevar",
  "transportar, portar"
 ],
 "45943": [
  "n",
  "φορτίον, –ου (τό)",
  "carga, mercancía",
  "càrrega, mercaderia"
 ],
 "3178": [
  "a",
  "Αἰγύπτιος, –α, –ον",
  "egipcio/a",
  "egipci, egípcia"
 ],
 "2138": [
  "a",
  "Ἀσσύριος, –α, –ον",
  "asirio/a",
  "assiri, assíria"
 ],
 "42205": [
  "v",
  "εἰσαφικνέομαι",
  "llegar a",
  "arribar a"
 ],
 "759": [
  "n",
  "Ἄργος, Ἄργους (τό)",
  "Argos",
  "Argos"
 ],
 "77280": [
  "v",
  "προέχω",
  "sobresalir, aventajar",
  "sobreeixir, avantatjar"
 ],
 "38308": [
  "v",
  "ἐπαινέω",
  "alabar",
  "lloar"
 ],
 "86034": [
  "n",
  "στρατιώτης, –ου (ὁ)",
  "soldado",
  "soldat"
 ],
 "74575": [
  "n",
  "πλοῖον, –ου (τό)",
  "barco, nave",
  "vaixell, nau"
 ],
 "11960": [
  "n",
  "ἄστυ, ἄστεως (τό)",
  "ciudad",
  "ciutat"
 ],
 "48117": [
  "n",
  "ἡγεμών, ἡγεμόνος (ὁ)",
  "guía, jefe",
  "guia, cap"
 ],
 "50529": [
  "n",
  "καιρός, –οῦ (ὁ)",
  "momento oportuno, ocasión",
  "moment oportú, ocasió"
 ],
 "12338": [
  "n",
  "ἀδελφή, –ῆς (ἡ)",
  "hermana",
  "germana"
 ],
 "80701": [
  "n",
  "θεά, –ᾶς (ἡ)",
  "diosa",
  "deessa"
 ],
 "96233": [
  "n",
  "χείρ, χειρός (ἡ)",
  "mano",
  "mà"
 ],
 "81715": [
  "n",
  "θύρα, –ας (ἡ)",
  "puerta",
  "porta"
 ],
 "74507": [
  "a",
  "πλησίος, –α, –ον",
  "cercano/a",
  "pròxim/a"
 ],
 "74774": [
  "d",
  "πότε (adv.)",
  "cuándo",
  "quan"
 ],
 "28651": [
  "v",
  "διαφθείρω",
  "destruir, corromper",
  "destruir, corrompre"
 ],
 "69170": [
  "n",
  "παῖς, παιδός (ὁ o ἡ)",
  "niño/a, hijo/a",
  "xiquet/a, fill/a"
 ],
 "47244": [
  "v",
  "γίγνομαι",
  "llegar a ser, suceder",
  "arribar a ser, succeir"
 ],
 "27927": [
  "a",
  "δῆλος, –η, –ον",
  "claro/a, evidente",
  "clar/a, evident"
 ],
 "44502": [
  "a",
  "φανερός, –ά, –όν",
  "manifiesto/a, evidente",
  "manifest/a, evident"
 ],
 "47014": [
  "n",
  "γενεά, –ᾶς (ἡ)",
  "generación, linaje",
  "generació, llinatge"
 ],
 "10904": [
  "n",
  "ἁρπαγή, –ῆς (ἡ)",
  "rapto, robo",
  "rapte, robatori"
 ],
 "52599": [
  "v",
  "καταλιμπάνω",
  "dejar, abandonar",
  "deixar, abandonar"
 ],
 "12245": [
  "v",
  "ἀξιόω",
  "considerar digno, pedir",
  "considerar digne, demanar"
 ],
 "87539": [
  "v",
  "συμπράσσω",
  "colaborar, ayudar",
  "col·laborar, ajudar"
 ],
 "87056": [
  "v",
  "συλλέγω",
  "reunir, recoger",
  "reunir, arreplegar"
 ],
 "18922": [
  "d",
  "ἀντιπέρας (adv.)",
  "enfrente de",
  "enfront de"
 ],
 "92030": [
  "n",
  "τρόπος, –ου (ὁ)",
  "modo, manera",
  "manera, mode"
 ],
 "27858": [
  "a",
  "δεύτερος, –α, –ον",
  "segundo/a",
  "segon/a"
 ],
 "19465": [
  "v",
  "ἀπαιτέω",
  "reclamar, exigir",
  "reclamar, exigir"
 ],
 "10900": [
  "v",
  "ἁρπάζω",
  "arrebatar, raptar",
  "arrabassar, raptar"
 ],
 "68987": [
  "d",
  "πάντως (adv.)",
  "en todo caso, sin duda",
  "en tot cas, sens dubte"
 ],
 "1276": [
  "n",
  "Ἀλέξανδρος, –ου (ὁ)",
  "Alejandro",
  "Alexandre"
 ],
 "8398": [
  "n",
  "Πρίαμος, –ου (ὁ)",
  "Príamo",
  "Príam"
 ],
 "189": [
  "n",
  "Ἑλένη, –ης (ἡ)",
  "Helena",
  "Helena"
 ],
 "9955": [
  "n",
  "Τισσαφέρνης, –ου (ὁ)",
  "Tisafernes",
  "Tissafernes"
 ],
 "10240": [
  "n",
  "Χερρόνησος, –ου (ἡ)",
  "Quersoneso",
  "Quersonés"
 ],
 "606": [
  "n",
  "Ἄβυδος, –ου (ἡ)",
  "Abido",
  "Abidos"
 ],
 "48562": [
  "c",
  "ἤ (conj.)",
  "o",
  "o"
 ],
 "68762": [
  "n",
  "οὐρανός, –οῦ (ὁ)",
  "cielo",
  "cel"
 ],
 "88593": [
  "a",
  "συνεχής, –ές",
  "continuo/a, incesante",
  "continu, contínua, incessant"
 ],
 "38653": [
  "v",
  "ἐπέρχομαι",
  "sobrevenir, llegar",
  "sobrevindre, arribar"
 ],
 "40898": [
  "v",
  "ἐπιτυγχάνω",
  "conseguir, alcanzar",
  "aconseguir, assolir"
 ],
 "74441": [
  "v",
  "πλήσσω",
  "golpear, herir",
  "colpejar, ferir"
 ],
 "50411": [
  "v",
  "κάτειμι",
  "bajar, descender",
  "baixar, descendir"
 ],
 "89929": [
  "d",
  "ταχέως (adv.)",
  "rápidamente",
  "ràpidament"
 ],
 "51818": [
  "r",
  "κατά (prep.)",
  "según, por, contra",
  "segons, per, contra"
 ]
});
const schoolKey5=c=>c.key===JSON.stringify(['lexicon-identity/1','candidate','Eulexis',
 'sha256:df91d6022de006f005babf6ca25411fbd3feb3dc9f9e71492206d3d4dc7178b9',c.sourceId]);
const categories5={m:'numerals',p:'pronouns',n:'nouns',a:'adjectives',v:'verbs',d:'adverbs',t:'particles',c:'conjunctions',r:'prepositions'};
const simpleGreek5=s=>s.normalize('NFD').toLowerCase().replace(/\u0300/gu,'\u0301').normalize('NFC');
function generalCitation5(view,forms){
 const c=view.candidate,n=c.citation?.native;
 if(!view.meaning||view.entry!==c.lemma||!n||n.status!=='ok'||n.sourceId!==c.sourceId||n.nextOffset!==null||
    !forms.every(r=>r.grammaticalCases.length&&!r.moods.length)||!['noun','nominal','other'].includes(c.citation.category))return;
 const head=teacherKey(c.lemma,'grc');
 const valid=n.readings.filter(r=>!r.editorialCorrection&&!r.moods.length&&r.numbers.length===1&&r.numbers[0]==='singular'&&
   r.genders.length===1&&(!r.dialects?.length||r.dialects.includes('attic')||r.dialects.includes('prose'))&&!r.tagFlags?.includes('adverbial'));
 const gen=new Set(valid.filter(r=>r.grammaticalCases.includes('nominative')&&teacherKey(r.surface,'grc')===head).map(r=>r.genders[0]));
 if(gen.size!==1)return;
 const [gender]=gen,article=({feminine:'ἡ',masculine:'ὁ',neuter:'τό'})[gender];
 if(!article||!forms.every(r=>r.genders.includes(gender)))return;
 const gs=valid.filter(r=>r.genders[0]===gender&&r.grammaticalCases.includes('genitive'));
 const witnesses=c.teacherProposals?.filter(p=>!p.reviewOnly&&p.candidateRelations.some(r=>r.key===c.key&&r.uniqueNativeHead&&!r.reviewOnly)&&
  p.entry.split(',').length===2&&teacherKey(p.entry.split(',')[0].trim(),'grc')===head);
 if(!witnesses?.length)return;
 const compatible=new Set();
 for(const p of witnesses){
  const m=p.entry.match(/,\s*([–−—-]?)([\p{Script=Greek}\p{M}]+)(?:\s*\((ὁ|ἡ|τό|τὸ)\))?\s*$/u);
  if(!m||m[3]&&simpleGreek5(m[3])!==article)continue;
  const end=teacherKey(m[2],'grc');
  for(const g of gs){
   const key=teacherKey(g.surface,'grc');
   if(m[1]?key.endsWith(end):key===end)compatible.add(g.surface.normalize('NFC'));
  }
 }
 if(compatible.size===1){
  view.entry=c.lemma+', '+[...compatible][0]+' ('+article+')';
  view.partial=false;view.citationEvidence='Eulexis + enunciado escolar concordante';
 }
}
function greekSchool5(view,record,seg,all,scope){
 const c=view.candidate,n=c.citation?.native,locale=record.result.locale;
 if(!c.exact||!schoolKey5(c)||!c.schoolEligible5||c.translation.status!=='pending'||n?.status!=='ok'||n.sourceId!==c.sourceId||
    record.stamp?.locked||view.source?.startsWith('R1:')||view.priorGloss)return;
 const forms=admissible(c).filter(r=>r.exact);
 if(!forms.length)return;
 const row=school5[c.sourceId];
 if(!row)return generalCitation5(view,forms);
 let [kind,entry,es,va]=row;
 if(entry.split(/[, ]/u)[0]!==c.lemma.normalize('NFC'))return;
 // Preferir el sentido infantil o familiar según la construcción, sin
 // asignar otro lema a παῖς ni confundirlo con todos los usos de γίγνομαι.
 const nominal=r=>r.grammaticalCases.length&&!r.moods.length;
 const middle=forms.every(r=>r.voices.length&&r.voices.every(x=>['middle','medio-passive'].includes(x)));
 const adverb=forms.every(r=>r.partsOfSpeech?.includes('adverb')||r.tagFlags?.includes('adverbial'));
 const pos=seg.indexOf(record);
 const word=simpleGreek5(record.span.exact);
 const local=r=>r&&!r.stamp?.locked&&all(r).length&&all(r).every(y=>y.schoolEligible5);
 const contains=(r,l)=>local(r)&&all(r).some(x=>x.lemma===l);
 const has=(r,l,feature)=>contains(r,l)&&all(r).some(x=>x.lemma===l&&admissible(x).some(feature));
 const ageForms=/^(?:πρεσβύτερ|νεώτερ)/u;
 const context=(spanish,valencian,why)=>{
  const previousPrep=c.lemma==='κατά'&&view.source?.startsWith('Generador anterior a F04, paradigma/glosa de respaldo,');
  if(view.meaning&&!previousPrep&&!/^(?:C22 · equivalencia escolar provisional|Repertorio docente general T29)/u.test(view.source??''))return;
  if(view.meaning)view.priorGloss={meaning:view.meaning,source:view.source};
  view.meaning=locale==='va'?valencian:spanish;
  view.source='C22R5 · Eulexis '+c.sourceId+' · '+why;
  view.displayOnlyGloss=true;
 };
 if(c.lemma==='γίγνομαι'||c.lemma==='παῖς'){
  const gen=r=>r.grammaticalCases.includes('genitive');
  const birth=(j,seg0=seg)=>{
   const v=seg0[j],p=seg0[j+1];
   if(!has(v,'γίγνομαι',r=>r.persons.includes(3))||!has(p,'παῖς',r=>r.grammaticalCases.includes('nominative')))return false;
   const prev=seg0.slice(Math.max(0,j-4),j);
   return prev.length>0&&prev.every(local)&&prev.some(x=>all(x).some(y=>proper(y)&&admissible(y).some(gen)))&&
     all(prev.at(-1)).some(y=>admissible(y).some(gen));
  };
  if(c.lemma==='γίγνομαι'&&birth(pos))context('nacer','nàixer','filiación con genitivo');
  // El dual con artículo y «ambos» puede retomar una pareja de hijos
  // explícita. Solo en el mismo período, con antecedente único y sin lagunas.
  const samePair=()=>{
   if(!['παῖδε','παίδοιν'].includes(word)||!contains(seg[pos-1],'ὁ')||!contains(seg[pos+1],'ἀμφότερος'))return false;
   const end=scope.rows.indexOf(record);
   const prior=scope.rows.slice(Math.max(0,end-32),end);
   const j=prior.findLastIndex(r=>contains(r,'παῖς'));
   if(j<2||!contains(prior[j+1],'δύο')||!birth(j-1,prior))return false;
   const rest=prior.slice(j-1).concat(record);
   return rest.every(local)&&rest.slice(1).every((r,i)=> (i<2?/^\s+$/u:/^[,·\t ]+$/u).test(scope.scope.text.slice(rest[i].span.end,r.span.start)));
  };
  if(c.lemma==='παῖς'&&(birth(pos-1)||samePair()))context('hijo/a','fill/a','filiación con genitivo');
 }
 if(c.lemma==='κατά'&&record.result.orthography?.kind==='native-elision-orthography'&&
    ['ἕκαστος','εἷς'].some(l=>has(seg[pos+1],l,f=>f.grammaticalCases.includes('accusative')))){
  es='por (+ acus. distributivo)';va='per (+ acus. distributiu)';
  context(es,va,'distribución con acusativo');
 }
 if(c.lemma==='ἤ'&&contains(seg[pos-1],'μᾶλλον')&&local(seg[pos+1])){
  es='que';va='que';
  context(es,va,'segundo término de comparación');
 }
 if(c.lemma==='διαφθείρω'&&[seg[pos-1],seg[pos+1]].some(r=>has(r,'νέος',f=>f.grammaticalCases.includes('accusative')&&f.numbers.includes('plural'))))
  context('corromper','corrompre','objeto personal en acusativo plural');
 if(c.lemma==='πλησίος'&&word==='πλησίον'&&forms.some(r=>r.partsOfSpeech.includes('adverb'))&&
    local(seg[pos+1])&&all(seg[pos+1]).some(x=>hasCase(x,'genitive'))){
  kind='d';entry='πλησίον (adv.)';es='cerca de';va='prop de';
 }
 if(c.lemma==='πρέσβυς'&&ageForms.test(word)){
  entry='πρεσβύτερος, –α, –ον';kind='a';es='mayor, de más edad';va='major, de més edat';
 }
 if(c.lemma==='νέος'&&ageForms.test(word)&&forms.some(r=>r.degrees.includes('comparative'))){
  entry='νεώτερος, –α, –ον';es='más joven, menor';va='més jove, menor';
 }
 if(c.lemma==='ἐπιτίθημι'&&middle){
  entry='ἐπιτίθεμαι';es='emprender, atacar';va='emprendre, atacar';
 }
 if(c.lemma==='ἐπεί'&&word==='ἐπειδή')entry='ἐπεί / ἐπειδή (conj.)';
 if(c.lemma==='νῦν'&&word==='νυν'&&forms.some(r=>r.tagFlags?.includes('enclitic')||r.raw.includes('enclítica'))){
  entry='νυν (part.)';kind='t';es='pues, entonces';va='doncs, aleshores';
 }
 if(c.lemma==='ταχύς'&&word==='ταχέως'&&forms.every(f=>f.tagFlags?.includes('adverbial')||f.raw==='uso adverbial')){
  entry='ταχέως (adv.)';kind='d';es='rápidamente';va='ràpidament';
 }
 if(c.lemma==='πλησίος'&&word==='πλησίον'&&forms.some(f=>f.partsOfSpeech.includes('adverb'))&&
   has(seg[pos+1],'εἰμί',f=>participle(f)&&f.numbers.includes('plural'))){
  entry='πλησίον (adv.)';kind='d';es='cerca';va='prop';
 }
 if(c.lemma==='βραδύς'&&adverb&&word==='βραδέως'){
  kind='d';entry='βραδέως (adv.)';es='lentamente';va='lentament';
 }
 if(kind==='v'&&!forms.some(r=>r.moods.length)||['p','n','a'].includes(kind)&&!forms.some(nominal))return;
 if(c.lemma==='ἀποκρίνω'&&middle){
  entry='ἀποκρίνομαι';es='responder, contestar';va='respondre, contestar';
 }
 if(c.lemma==='ἔθω'&&forms.every(r=>r.tenses.includes('perfect'))){
  entry='εἴωθα';es='soler, estar acostumbrado/a';va='soler, estar acostumat/ada';
 }
 if(c.lemma==='δέομαι'&&!middle)return;
 if(c.lemma==='ὅστις'&&simpleGreek5(record.span.exact)==='ὅτι')return;
 if(['ἐγώ','σύ'].includes(c.lemma)){
  const word=simpleGreek5(record.span.exact);
  const family=c.lemma==='ἐγώ'?['ἐγώ','ἐμοῦ','μου','ἐμοί','μοι','ἐμέ','με','ἡμεῖς','ἡμῶν','ἡμῖν','ἡμᾶς']:
   ['σύ','σοῦ','σου','σοί','σοι','σέ','σε','ὑμεῖς','ὑμῶν','ὑμῖν','ὑμᾶς'];
  const i=family.indexOf(word);
  if(i<0||!forms.some(r=>r.numbers.includes(i<7?'singular':'plural')))return;
 }
 if(!view.meaning){
  view.meaning=locale==='va'?va:es;
  view.source='C22R5 · ayuda escolar provisional · Eulexis '+c.sourceId;
  view.ordinaryGlossEvidence='school-source-id+native-reading';view.displayOnlyGloss=true;
 }
 if(view.entry===c.lemma||view.partial||['p','a','c','v','d','n','t','m'].includes(kind)&&
    !view.source?.startsWith('C22R2 · glosa nominal')){
  view.entry=entry;view.partial=false;view.category=categories5[kind];
  view.citationEvidence='C22R5 · ficha escolar '+c.sourceId;
 }
}

function greekSense(view,locale,seg,index,clause,all){
 const c=view.candidate,forms=admissible(c);
 const worldList=c.lemma==='κόσμος'&&c.sourceId==='55410'&&locale==='va'&&
    view.ordinaryGlossEvidence==='legacy-exact-list+audited-head'&&view.meaning==='ordre, bellesa';
 if(!forms.length||!c.exact||c.translation.status!=='pending'||!view.meaning||!worldList&&
    !/^(?:Repertorio docente general T29|C22R3 · ayuda escolar provisional · Eulexis \d+)$/u.test(view.source))return;
 const hasLemma=lemma=>row=>all(row).some(x=>x.exact&&x.lemma===lemma);
 const visible=rows=>rows.every(r=>!r.stamp?.locked&&all(r).length);
 const middle=forms.every(r=>r.voices.length&&r.voices.every(x=>['middle','medio-passive'].includes(x)));
 const choose=(rule,es,va)=>{
  view.priorGloss={meaning:view.meaning,source:view.source};
  view.meaning=locale==='va'?va:es;
  view.source='C22R4 · Eulexis '+c.sourceId+' · '+rule;
  view.displayOnlyGloss=true;
 };
 if(c.lemma==='γεύω'&&c.sourceId==='47124'){
  if(middle)choose('voz media','probar','tastar');
  else if(forms.every(r=>r.voices.length===1&&r.voices[0]==='active')||
    (index>0&&visible(seg.slice(index-1,index+3))&&
     all(seg[index-1]).some(x=>hasCase(x,'nominative')&&admissible(x).some(r=>r.numbers.includes('singular')))&&
     all(seg[index+1]).some(x=>article(x)&&hasCase(x,'accusative'))&&
     all(seg[index+2]).some(x=>hasCase(x,'accusative'))&&
     forms.some(r=>r.persons.includes(3))&&forms.filter(r=>r.persons.includes(3)).every(r=>r.voices.includes('active'))))
   choose('voz activa','dar a probar','donar a tastar');
 }
 if(c.lemma==='φύω'&&c.sourceId==='46325'&&middle&&
    forms.every(r=>r.tenses.some(t=>['present','imperfect'].includes(t)))){
  const context=seg.slice(Math.max(0,index-4),index+8);
  if(visible(context)&&context.some(r=>['καρπός','δένδρον','φυτόν','ἄνθος','δένδρος','χόρτος','σῖτος'].some(l=>hasLemma(l)(r))))
   choose('medio intransitivo en contexto vegetal','crecer','créixer');
 }
 if(c.lemma==='μανθάνω'&&c.sourceId==='60323'&&middle&&
    forms.every(r=>participle(r)&&r.tenses.includes('future')&&r.grammaticalCases.includes('accusative'))){
  const before=seg.slice(Math.max(0,index-4),index),after=seg.slice(index+1,index+4);
  if(visible([...before,...after])&&before.some(r=>all(r).some(x=>['πέμπω','ἀποπέμπω','ἀποστέλλω'].includes(x.lemma)&&finite(x)))&&
     after.some(r=>all(r).some(x=>admissible(x).some(a=>participle(a)&&a.grammaticalCases.includes('accusative')))))
   choose('participio de finalidad con verbo de envío','averiguar','esbrinar');
 }
 if(c.lemma==='κόσμος'&&c.sourceId==='55410'){
  const pos=clause.indexOf(seg[index]),near=clause.slice(Math.max(0,pos-12),pos+13);
  const marker=near.find(r=>/^κοσμοποι/iu.test(r.span.exact.normalize('NFD').replace(/\p{M}/gu,''))||
    ['δημιουργός','κοσμοπολίτης','κοσμοποιία'].some(l=>hasLemma(l)(r)));
  const whole=index>0&&visible(seg.slice(index-1,index+2))&&hasLemma('σύμπας')(seg[index-1])&&
    seg[index+1]&&hasLemma('διοικέω')(seg[index+1])&&forms.some(r=>r.grammaticalCases.includes('nominative'));
  if(whole||marker&&visible(near.slice(Math.min(near.indexOf(marker),near.indexOf(seg[index])),Math.max(near.indexOf(marker),near.indexOf(seg[index]))+1)))
   choose('contexto cosmogónico','mundo','món');
 }
}

// La evidencia de género acota lecturas de Collatinus ya presentes. No
// completar por defecto el género de un adjetivo sustantivado.
function latinAgreement(c,rows,ctx){
 const {clause,segment,index,all,finiteReading,adjacent}=ctx;
 const holds=(r,k,n)=>r.grammaticalCases.includes(k)&&r.numbers.includes(n);
 const plural=(x,k)=>admissible(x).some(r=>holds(r,k,'plural'));
 const narrow=(k,g)=>rows.filter(r=>holds(r,k,'plural')&&r.genders.includes(g));
 const open=xs=>xs.every(r=>!r.stamp?.locked&&all(r).length);
 const personal=x=>x.posRaw==='n'&&(/\(m\.\)/u.test(x.citation?.entry??'')||/us$/u.test(x.lemma)&&(proper(x)||/, –i$/u.test(x.citation?.entry??'')));
 const pluralVerb=r=>all(r).some(x=>admissible(x).some(a=>finiteReading(a)&&a.persons.includes(3)&&a.numbers.includes('plural')));
 if(c.lemma==='is'&&rows.every(r=>holds(r,'genitive','plural'))&&index>0&&
    all(segment[index-1]).some(x=>['verbum','vox','oratio','sententia'].includes(x.lemma))&&open(clause)){
  const prefix=clause.slice(0,clause.indexOf(segment[0]));
  const subjects=prefix.filter((r,i)=>pluralVerb(prefix[i+1])&&all(r).some(x=>x.posRaw==='n'&&plural(x,'nominative')));
  if(subjects.length===1&&prefix.length<=5&&prefix.at(-2)===subjects[0]&&
     all(subjects[0]).filter(x=>x.posRaw==='n'&&plural(x,'nominative')).every(personal)&&
     segment.slice(0,index-1).every(r=>!all(r).some(x=>x.posRaw==='n'&&plural(x,'nominative'))))
   return narrow('genitive','masculine');
 }
 if(c.posRaw!=='a')return [];
 if(numeral(c)&&index>0&&open(segment.slice(index-1,index+2))&&
    all(segment[index-1]).some(x=>['r','rd'].includes(x.posRaw)&&['cum','sine','de','ex','e','a','ab','pro'].includes(x.lemma))){
  const heads=all(segment[index+1]).filter(x=>x.posRaw==='n'&&plural(x,'ablative'));
  const gender=x=>({m:'masculine',f:'feminine',n:'neuter'})[x.citation?.entry?.match(/\(([mfn])\.\)/u)?.[1]];
  if(heads.length&&gender(heads[0])&&heads.every(x=>gender(x)===gender(heads[0])))return narrow('ablative',gender(heads[0]));
 }
 if(numeral(c)&&all(segment[index+1]).some(x=>['impar','par','similis'].includes(x.lemma))&&open(clause)){
  const prev=adjacent(-1);
  // Numeral retomado tras un grupo partitivo y un predicado en plural.
  if(prev.length&&open(prev))for(let i=prev.length-4;i>=Math.max(0,prev.length-7);i--){
   if(all(prev[i]).some(x=>x.key===c.key&&plural(x,'nominative'))&&
      all(prev[i+1]).some(x=>x.posRaw==='n'&&plural(x,'genitive'))&&
      all(prev[i+2]).some(x=>admissible(x).some(r=>participle(r)&&holds(r,'nominative','plural')&&r.genders.includes('masculine')))&&
      pluralVerb(prev[i+3]))return narrow('dative','masculine');
  }
 }
 if(!numeral(c)&&rows.every(r=>holds(r,'genitive','plural'))&&open(clause)&&
    !all(segment[index+1]).some(x=>x.posRaw==='n'&&plural(x,'genitive'))){
  const next=adjacent(1);
  // La misma identidad reaparece en concordancia con un nombre personal.
  if(next.length&&open(next))for(let i=0;i<Math.min(next.length-1,8);i++){
   const repeated=all(next[i]).filter(x=>x.key===c.key);
   if(repeated.length===1&&admissible(repeated[0]).some(r=>holds(r,'nominative','plural')&&r.genders.includes('masculine'))&&
      all(next[i+1]).some(x=>proper(x)&&personal(x)&&plural(x,'nominative')))return narrow('genitive','masculine');
  }
 }
 return [];
}

function contextualReading(c,ctx){
 let rows=admissible(c).filter(r=>r.raw);
 if(!rows.length)return '';
 const {left,right,segment,index,witness,finiteReading,all,language,word,clause}=ctx;
 const cut=clause.indexOf(segment[0]);
 const prefix=clause.slice(0,cut);
 const attached=prefix.length>0&&prefix.every(r=>!r.stamp?.locked&&all(r).length)&&
   !ctx.gaps.some(g=>!/^[,\s]+$/u.test(g));
 const finiteNext=right.flatMap(admissible).filter(finiteReading);
 const subject=segment.slice(0,index).some(r=>all(r).some(x=>(schoolNoun(x)||language==='grc')&&hasNom(x)));
 function hasNom(x){return admissible(x).some(r=>r.grammaticalCases.includes('nominative'))}
 const has=(r,k)=>r.grammaticalCases.includes(k);
 const byCase=k=>{rows=limited(rows,r=>has(r,k))};
 if(language==='la'&&/[\u0304\u0306]/u.test(word.normalize('NFD')))rows=limited(rows,r=>quantityCompatible(word,r.surface));
 if(language==='grc'){
  rows=limited(rows,r=>!r.dialects?.length||r.dialects.includes('attic'));
  // Si el artículo admite varios géneros, un acusativo nominal con otro
  // artículo y un verbo activo pueden acreditar al destinatario personal.
  // El testimonio ha de incluir la lectura acotada, no se sintetizan etiquetas.
  if(!article(c)&&left.some(article)&&right.some(article)&&
     left.filter(article).flatMap(admissible).every(r=>has(r,'dative'))&&
     segment.slice(0,index-1).some(r=>all(r).some(x=>hasNom(x)&&!article(x)))&&
     all(segment[index+2]).some(n=>hasCase(n,'accusative'))&&
     all(segment[index+3]).some(n=>finite(n)&&['φέρω','δίδωμι','πέμπω','δείκνυμι','παρέχω','λέγω'].includes(n.lemma))&&
     c.teacherProposals?.some(t=>!t.reviewOnly&&corroboratedGreekGenitive(c.citation,t.entry))&&
     rows.every(r=>has(r,'dative'))){
   const narrow=rows.filter(r=>r.genders.length===1&&left.filter(article).flatMap(admissible).some(a=>agree(r,a)));
   if(narrow.length&&rows.every(r=>narrow.some(n=>n.genders.every(g=>r.genders.includes(g)))))rows=narrow;
  }
  // Una lectura sincrética se puede acotar al conjunto que acredita
  // la concordancia, nunca a un género ausente de las etiquetas nativas.
  const art=article(c)?[c]:left.filter(article);
  const governorForm=all(segment[index+(article(c)?2:1)]).flatMap(admissible)
     .filter(r=>participle(r)&&has(r,'genitive'));
  if(art.length&&governorForm.length&&art.flatMap(admissible).every(r=>has(r,'genitive'))){
   rows=limited(rows,r=>has(r,'genitive')&&r.genders.length&&governorForm.some(p=>agree(p,r)&&r.genders.every(g=>p.genders.includes(g))));
  }
  if(!article(c)&&art.length&&art.flatMap(admissible).every(r=>r.genders.length===1))
   rows=limited(rows,r=>r.genders.length===1&&art.flatMap(admissible).some(a=>agree(r,a)));
  if(left.some(x=>hasCase(x,'genitive'))&&index>1&&all(segment[index-2]).some(article)&&rows.some(participle))
    rows=limited(rows,r=>participle(r)&&has(r,'genitive')&&left.flatMap(admissible).some(a=>agree(r,a)));
  if(article(c)&&subject&&right.some(x=>hasCase(x,'accusative'))&&segment.slice(index+2).some(r=>all(r).some(finite)))
    rows=limited(rows,r=>r.grammaticalCases.length===1&&has(r,'accusative')&&right.flatMap(admissible).some(a=>agree(r,a)));
 }
 if(segment.length>1){
  if(left.some(article))rows=limited(rows,r=>left.filter(article).flatMap(admissible).some(a=>agree(r,a)));
  if(article(c))rows=limited(rows,r=>right.flatMap(admissible).some(a=>agree(r,a)));
  if(rows.some(finiteReading)&&subject&&(!right.length||right.some(x=>grammatical(x)==='conjunction'))&&language==='grc'){
   rows=limited(rows,r=>finiteReading(r)&&r.persons.includes(3)&&r.moods.includes('indicative'));
  }
  // El sujeto de una principal separada por una subordinada puede seguir
  // gobernando el verbo final. No atravesar intervenciones ni texto excluido.
  if(language==='grc'&&attached&&!right.length&&prefix.length===2&&segment.length>=3&&
     all(prefix[0]).some(article)&&all(prefix[1]).some(x=>admissible(x).some(r=>has(r,'nominative')&&r.numbers.includes('plural')))&&
     all(segment[0]).some(x=>grammatical(x)==='conjunction')&&
     segment.slice(1,index).every(item=>all(item).length&&!item.stamp?.locked&&all(item).some(x=>hasCase(x,'accusative')))&&
     segment.slice(1,index).some(item=>all(item).filter(article).some(x=>admissible(x).every(r=>has(r,'accusative'))))&&
     clause.slice(cut+segment.length).some(r=>!r.stamp?.locked&&all(r).some(x=>admissible(x).some(a=>finiteReading(a)&&a.persons.includes(3)&&a.numbers.includes('plural')))))
    rows=limited(rows,r=>r.persons.includes(3)&&r.numbers.includes('plural')&&r.moods.includes('indicative'));
  if(language==='grc'&&attached&&!right.length&&segment.length>=2&&
    segment.slice(0,index).every((item,i)=>all(item).length&&!item.stamp?.locked&&
     (!all(item).some(hasNom)||all(segment[i-1]).some(x=>grammatical(x)==='preposition')||
      all(item).some(x=>grammatical(x)==='preposition')))&&
    prefix.length>2&&all(prefix[0]).some(article)&&all(prefix[1]).some(x=>hasNom(x))&&
    all(prefix[2]).some(x=>x.citation?.category==='conjunction'||x.posRaw==='c')&&
    all(prefix[0]).filter(article).flatMap(admissible).some(r=>has(r,'nominative')&&r.numbers.includes('plural'))&&
    all(prefix[1]).flatMap(admissible).some(r=>has(r,'nominative')&&r.numbers.includes('plural'))&&
    prefix.slice(3).some(r=>all(r).some(finite))&&
    rows.every(finiteReading))
   rows=limited(rows,r=>r.persons.includes(3)&&r.numbers.includes('plural'));
  if(language==='la'){
   const prev=letterKey(segment[index-1]?.span.exact??''),next=letterKey(segment[index+1]?.span.exact??'');
   const preceding=segment.slice(0,index).flatMap(all);
   if(left.some(x=>x.lemma==='utor')&&all(segment[index-2]).some(x=>['possum','volo','soleo','debeo','cupio','licet','nolo','malo'].includes(x.lemma)))byCase('ablative');
   if(index===0&&proper(c)&&c.posRaw==='n'&&/–orum/u.test(c.citation?.entry??'')&&right.some(x=>x.posRaw==='r')&&
    segment.slice(2).some(item=>all(item).some(x=>admissible(x).some(r=>finiteReading(r)&&r.numbers.includes('plural')))))byCase('nominative');
   // Tras adverbio o nexo, el nombre puede ser sujeto de un verbo que
   // concuerda con él, aun si les separa un complemento de dirección.
   if(index===1&&c.posRaw==='n'&&hasNom(c)&&left.some(x=>['d','c'].includes(x.posRaw))&&
      (segment.length===3||segment.length===5&&right.some(x=>x.posRaw==='r')&&
       all(segment[3]).some(x=>hasCase(x,'accusative')))&&
      segment.every(r=>!r.stamp?.locked&&all(r).length)){
    const predicates=all(segment.at(-1)).flatMap(admissible).filter(finiteReading);
    if(predicates.length&&predicates.every(a=>a.persons.includes(3)&&a.numbers.includes('plural')))
     rows=limited(rows,r=>has(r,'nominative')&&r.numbers.includes('plural'));
   }
   // Objeto de un verbo transitivo de cruce con sujeto inequívoco delante
   // del nexo temporal y sin segundo sujeto en la subordinada corta.
   if(attached&&prefix.length===1&&all(prefix[0]).every(x=>x.posRaw==='n'&&hasNom(x))&&
      index===1&&segment.length===3&&['postquam','ubi','cum'].includes(prev)&&
      c.posRaw==='n'&&right.some(x=>['transeo','traicio','supero'].includes(x.lemma)&&finite(x)))
    byCase('accusative');
   if(index===0&&c.posRaw==='n'&&segment.length===3&&right.some(n=>n.posRaw==='n'&&hasCase(n,'accusative'))&&
     all(segment[2]).length&&all(segment[2]).every(finite))
    rows=limited(rows,r=>has(r,'nominative')&&all(segment[2]).flatMap(admissible).some(v=>finiteReading(v)&&v.persons.includes(3)&&agree(r,v)));
   const gender=n=>({templum:'neuter',bellum:'neuter',lupus:'masculine',dominus:'masculine',filius:'masculine',
    res:'feminine'})[n.gloss?.model]??({m:'masculine',f:'feminine',n:'neuter'})[n.citation?.entry?.match(/\(([mfn])\.\)/u)?.[1]];
   const caseNoun=(x,k)=>x.posRaw==='n'&&hasCase(x,k);
   const absolute=x=>caseNoun(x,'ablative')&&admissible(x).every(r=>['ablative','dative'].some(k=>has(r,k)));
   const absoluteNoun=left.find(absolute);
   const followingNoun=right.find(absolute);
   if(absoluteNoun&&rows.some(r=>participle(r)&&has(r,'ablative'))){
    rows=limited(rows,r=>participle(r)&&has(r,'ablative')&&r.genders.includes(gender(absoluteNoun))&&admissible(absoluteNoun).some(a=>agree(r,a)));
   }
   if(followingNoun&&['a','ap'].includes(c.posRaw)&&all(segment[index+2]).some(x=>admissible(x).some(r=>participle(r)&&has(r,'ablative')))){
    rows=limited(rows,r=>has(r,'ablative')&&r.genders.includes(gender(followingNoun))&&admissible(followingNoun).some(a=>agree(a,r)));
   }
   if(index===0&&c.posRaw==='a'&&right.some(n=>caseNoun(n,'ablative')&&admissible(n).every(r=>has(r,'ablative'))))
    rows=limited(rows,r=>has(r,'ablative')&&right.flatMap(admissible).some(a=>agree(r,a)));
   if(c.posRaw==='n'&&left.some(x=>admissible(x).some(r=>participle(r)&&has(r,'ablative')))&&
     right.some(x=>caseNoun(x,'accusative'))&&all(segment[index+2]).some(finite))byCase('nominative');
   if(c.posRaw==='ap'&&left.some(x=>x.posRaw==='d')&&finiteNext.length&&!right.some(x=>x.lemma==='sum'))
    byCase('accusative');
   // Régimen de doble complemento con acusativo y dativo expresos.
   const transfer=x=>finite(x)&&['do','trado','mitto','dico','indico','ostendo','offero','dono','reddo'].includes(x.lemma);
   const object=x=>x.posRaw==='n'&&hasCase(x,'accusative');
   const recipient=x=>x.posRaw==='n'&&hasCase(x,'dative');
   if(left.some(x=>x.posRaw==='c')&&right.length&&right.every(finite)&&c.posRaw==='n'&&
     finiteNext.some(f=>f.moods.includes('subjunctive')&&f.persons.includes(3))&&
     !segment.slice(index+1).some(r=>all(r).some(x=>x.posRaw==='n'&&hasNom(x))))
    rows=limited(rows,r=>has(r,'nominative')&&finiteNext.some(f=>agree(r,f)));
   if(recipient(c)&&subject&&right.some(n=>object(n)&&admissible(n).every(a=>has(a,'accusative')))&&
     all(segment[index+2]).some(transfer)&&!left.some(x=>x.posRaw==='r'))byCase('dative');
   else if(right.some(transfer)&&preceding.some(object)&&recipient(c)&&!left.some(x=>x.posRaw==='r'))byCase('dative');
   else if(object(c)&&right.some(recipient)&&all(segment[index+2]).some(transfer))byCase('accusative');
   else if(['a','ap'].includes(c.posRaw)&&subject&&right.some(object)&&all(segment[index+2]).some(x=>finite(x)&&x.lemma!=='sum')){
    rows=limited(rows,r=>has(r,'accusative')&&right.filter(object).flatMap(admissible).some(a=>agree(r,a)));
    rows=limited(rows,r=>right.filter(object).some(n=>r.genders.includes(gender(n))));
   }
   else if(c.posRaw==='p'&&c.lemma==='se'&&subject&&finiteNext.length){
    const person=preceding.find(x=>proper(x)&&x.posRaw==='n'&&hasNom(x));
    if(person&&gender(person)==='masculine')rows=limited(rows,r=>has(r,'accusative')&&r.genders.includes('masculine')&&admissible(person).some(a=>a.numbers.some(n=>r.numbers.includes(n))));
   }
   else if(c.posRaw==='p'&&index===0&&segment.some(r=>all(r).some(finite))&&['quod','quem','quam','quos','quas'].includes(letterKey(word))&&
      !segment.slice(1).some(r=>all(r).some(x=>hasCase(x,'accusative'))))byCase('accusative');
   else if(left.some(x=>x.posRaw==='r')){
    if(['ad','per','apud','contra','inter','post','ante','trans','propter','ob'].includes(prev))byCase('accusative');
    if(['cum','sine','de','ex','e','a','ab','pro'].includes(prev))byCase('ablative');
   }else if(numeral(c)&&['impar','par','similis'].includes(next))byCase('dative');
   else if(right.some(x=>x.lemma==='sum')&&rows.some(participle)){
    rows=limited(rows,r=>participle(r)&&has(r,'nominative')&&finiteNext.some(f=>agree(r,f)));
   }else if(left.some(numeral)&&rows.some(r=>has(r,'nominative')&&r.numbers.includes('plural'))&&
      left.filter(numeral).some(n=>admissible(n).some(r=>r.numbers.includes('plural')))){
     rows=limited(rows,r=>has(r,'nominative')&&r.numbers.includes('plural'));
   }else if(numeral(c)&&right.some(x=>proper(x)&&schoolNoun(x))){
    rows=limited(rows,r=>r.numbers.includes('plural')&&has(r,'nominative'));
    if(right.some(x=>admissible(x).every(r=>has(r,'genitive'))))rows=limited(rows,r=>!r.genders.includes('neuter'));
   }else if(index===0&&!witness&&segment.some(r=>all(r).some(finite))&&schoolNoun(c)&&!left.length&&
     !segment.slice(1).some(r=>all(r).some(x=>schoolNoun(x)&&admissible(x).every(t=>has(t,'nominative')))))byCase('nominative');
   else if(subject&&finiteNext.length&&schoolNoun(c)&&!right.some(x=>x.lemma==='sum')&&rows.some(r=>has(r,'nominative')))byCase('accusative');
  }
 }
 if(language==='la'&&rows.length>1){
  const nouns=segment.slice(0,index).flatMap(all).filter(c=>c.posRaw==='n'&&hasNom(c));
  const nearest=nouns.at(-1);
  const genderOf=c=>({m:'masculine',n:'neuter',f:'feminine'})[c?.citation?.entry?.match(/\(([mnf])\.\)/u)?.[1]]||
   (/us$/u.test(c?.lemma??'')&&c?.posRaw==='n'?'masculine':null);
  if(c.posRaw==='a'&&nearest&&left.includes(nearest)&&!witness){
   rows=limited(rows,r=>has(r,'nominative')&&admissible(nearest).some(a=>agree(r,a)));
   rows=limited(rows,r=>r.genders.includes(genderOf(nearest)));
  }
  if(numeral(c)&&right.some(x=>x.posRaw==='n'&&proper(x))&&has(rows[0],'nominative')){
   const head=right.find(x=>proper(x)&&x.posRaw==='n');
   const g=genderOf(head)??(/i$/u.test(head.lemma)&&/–orum/u.test(head.citation?.entry??'')?'masculine':null);
   rows=limited(rows,r=>r.genders.includes(g));
  }
 }
 // Una concordancia local inequívoca puede resolver el género que
 // el modelo estadístico no distingue en una forma sin marca superficial.
 if(language==='la'&&rows.length>1){
  if(ctx.inheritedGender&&finiteNext.some(r=>r.numbers.includes('singular')))
   rows=limited(rows,r=>has(r,'nominative')&&r.numbers.includes('singular')&&r.genders.includes(ctx.inheritedGender));
  const before=segment.slice(Math.max(0,index-4),index);
  if(rows.some(participle)&&rows.some(r=>r.grammaticalCases.includes('accusative'))&&finiteNext.length){
   // La frase preposicional intermedia no es el antecedente.
   const obj=before.filter((item,j)=>!all(before[j-1]).some(x=>x.posRaw==='r')).flatMap(all)
    .filter(x=>x.posRaw==='a'&&admissible(x).length&&admissible(x).every(a=>a.grammaticalCases.includes('accusative')));
   // Dos lemas del mismo token pueden acreditar el mismo caso, género y número.
   const positions=before.filter(item=>all(item).some(x=>obj.includes(x)));
   if(positions.length===1&&all(positions[0]).every(x=>obj.includes(x)))
    rows=limited(rows,r=>participle(r)&&obj.every(x=>admissible(x).some(a=>agree(a,r))));
  }
  if(numeral(c)&&right.some(x=>x.posRaw==='n'&&proper(x)&&/–orum/u.test(x.citation?.entry??'')&&hasCase(x,'genitive'))&&
    segment.slice(index+1).some(r=>all(r).some(x=>admissible(x).some(a=>finiteReading(a)&&a.numbers.includes('plural')))))
   rows=limited(rows,r=>has(r,'nominative')&&r.numbers.includes('plural')&&r.genders.includes('masculine'));
 }
 if(language==='la'&&rows.length>1){
  const matched=latinAgreement(c,rows,ctx);
  if(matched.length===1)return matched[0].raw;
 }
 const native=rows.find(r=>r.raw===witness);
 if(native)return native.raw;
 const single=[...new Set(rows.map(r=>r.raw))];
 return single.length===1?single[0]:'';
}
function initialAnalysis27(result, hints,{nativeSignals=[]}={}){
 const byAnchor=new Map();
 for(const row of nativeSignals){
  const s=row?.signal,a=row?.span;
  if(!s||s.scope!=='identity-only'||s.certified!==false||s.selected!==null||!a)continue;
  const k=a.start+':'+a.end;
  if(byAnchor.has(k))byAnchor.set(k,null);else byAnchor.set(k,row);
 }
 const relations=new Map(), clauses=new Map(), simpleSegments=new Map(), elidedGovernors=new Map();
 function relate(span,references,other,rule){
  if(!references.length)return;
  const key=span.start+':'+span.end;
  if(!relations.has(key))relations.set(key,new Map());
  const targets=relations.get(key),relation=rule+':'+other.start;
  if(!targets.has(relation))targets.set(relation,new Set());
  for(const reference of references)targets.get(relation).add(reference.identity);
 }
 for(const h of hints){
  // Keep the readings of all admissible regimes of the same relation together.
  // A pair carrying unresolved attachment is evidence for review only.
  if(h.risks?.some(risk=>risk!=='multiple-regimes'&&risk!=='editorial-morphology-evidence'))continue;
  if(h.ordinaryGovernorOnly===true){
   if(h.rule==='elided-preposition-case'&&h.orthography?.kind==='bounded-attic-elision'&&h.governor&&h.dependent){
    const k=h.governor.start+':'+h.governor.end;
    const entries=elidedGovernors.get(k)??[];entries.push(h);elidedGovernors.set(k,entries);
   }
   continue; // An implicit elision proof must not rank the dependent.
  }
  if(h.governor&&h.dependent){
   relate(h.governor,h.governor.readings,h.dependent,h.rule);
   relate(h.dependent,h.dependent.readings,h.governor,h.rule);
  }else if(h.left&&h.right&&h.pairs?.length){
   relate(h.left,h.pairs.map(p=>p.left),h.right,h.rule);
   relate(h.right,h.pairs.map(p=>p.right),h.left,h.rule);
  }
 }
 let group=[];
 for(const record of result.rows){
  const previous=group.at(-1);
  if(previous&&/[.!?;·;\n]/u.test(result.scope.text.slice(previous.span.end,record.span.start)))group=[];
  group.push(record);clauses.set(record.id,group);
 }
 // Independent local clause segments. Any punctuation, excluded span,
 // conjunction or relative particle makes the rule inapplicable; we do not
 // connect across a protected token or an unknown analysis.
 let segment=[];
 for(const row of result.rows){
  const previous=segment.at(-1);
  if(previous&&!/^\s+$/u.test(result.scope.text.slice(previous.span.end,row.span.start)))segment=[];
  segment.push(row);simpleSegments.set(row.id,segment);
 }
 const direct=row=>row?.result&&!row.result.audit?.length?row.result.candidates.filter(eligible):[];
 const isProtected=c=>c.citation?.referenceOnly||c.references?.length||c.corrections?.some(y=>y.state!=='absent');
 const finiteReading=r=>r.persons.length>0&&r.moods.some(m=>['indicative','subjunctive','optative','imperative'].includes(m));
 const isSoleFinite=row=>direct(row).length>0&&direct(row).every(c=>c.readings.length&&c.readings.every(finiteReading));
 const isRelativeOrLink=c=>['c','cd','cr'].includes(c.posRaw)||['qui','quis','quicumque','quod','quam','quoniam','dum','cum','ut','ne','si','nisi','aut','nec','neque'].includes(letterKey(c.lemma));
 const nominativePerson=(row)=>{
  const v=letterKey(row.span.exact),p={ego:[1,'singular'],tu:[2,'singular'],nos:[1,'plural'],vos:[2,'plural']}[v];
  return p&&direct(row).some(c=>c.posRaw==='p'&&letterKey(c.lemma)===v&&c.readings.some(r=>r.grammaticalCases.includes('nominative')&&r.numbers.includes(p[1])))?p:null;
 };
 return record=>{
  const res=record.result,word=record.span.exact;
  const candidates=res?.audit?.length?[]:res?.candidates.filter(eligible)??[];
  const clause=clauses.get(record.id)??[],initial=clause[0]===record;
  const views=candidates.map(candidate=>documentedWord(record,candidate)).filter(Boolean);
  if(!views.length){
   const reason=['invalid-token','unresolved-elision','resource-not-installed','lookup-failed'].includes(record.errorKind)?record.errorKind:record.error?'unavailable':res?.audit?.length||candidates.some(c=>c.citation?.referenceOnly)?'t29':
    res?.excludedCandidates?.length?'excluded-reading':!res?.candidates.length?'not-found':!candidates.length?'non-direct':'incomplete';
   return rescue(record,reason,clause)??{views,reason};
  }
  if(res.language==='la'&&word==='que'&&candidates.every(c=>c.lemma==='Q')){
   const support=rescue(record,'enclitic');if(support)return support;
  }
  // Narrow a proposal only with positive native evidence. Competing grammatical
  // relations vote independently, and a tie leaves the lexical alternatives visible.
  const signals=[...(relations.get(record.id)?.values()??[])];
  const prefer=(predicate)=>{
   const keys=candidates.filter(predicate).map(c=>c.key);
   if(keys.length&&keys.length<candidates.length)signals.push(new Set(keys));
  };
  const beforeCap5=signals.length;
  if(/\p{Ll}/u.test(word)&&(!initial||/^\p{Ll}/u.test(word)))prefer(c=>proper(c)===/^\p{Lu}/u.test(word));
  const capital5=signals.length>beforeCap5?signals.at(-1):null;
  if(res.language==='la'&&/[\u0304\u0306]/u.test(word.normalize('NFD')))
   prefer(c=>c.readings.some(r=>quantityCompatible(word,r.surface)));
  if(clause.length===1)prefer(finite);
  if(res.language==='la'&&initial&&clause.length>=2&&clause.length<=3){
   const verb=clause.at(-1).result;
   const object=clause[1].result;
   if(!verb?.audit?.length&&verb?.candidates.some(c=>eligible(c)&&c.readings.some(r=>
    r.persons.includes(3)&&r.moods.some(m=>m==='indicative'||m==='subjunctive')))&&
    (clause.length===2||!object?.audit?.length&&object?.candidates.some(c=>eligible(c)&&hasCase(c,'accusative'))))
    prefer(c=>['n','p','ap'].includes(c.posRaw)&&hasCase(c,'nominative'));
  }
  // Two sources of the same noun gloss can list different head spellings for
  // one surface. Prefer the actual head spelling only within that equivalence.
  const spelling=views.filter(v=>v.meaning&&letterKey(v.candidate.lemma)===letterKey(word));
  const graphCompetitor=(v,w)=>v.candidate.key!==w.candidate.key&&v.meaning===w.meaning&&
   v.candidate.posRaw===w.candidate.posRaw&&proper(v.candidate)===proper(w.candidate)&&
   letterKey(v.candidate.lemma)!==letterKey(w.candidate.lemma);
  if(spelling.some(v=>views.some(w=>graphCompetitor(v,w))))
   prefer(c=>!views.some(v=>v.candidate===c&&spelling.some(w=>graphCompetitor(v,w))));
  // Positive local predicate evidence. Restrict to short contiguous clauses
  // with no relative/conjunction reading and no protected/unknown tokens.
  // We propose identity only: no morphology, gloss sense or lasting decision.
  let localEvidence=null;
  const seg=simpleSegments.get(record.id)??[];
  if(res.language==='la'&&seg.length>=2&&seg.length<=6&&candidates.length>1&&
   seg.every(r=>direct(r).length>0&&direct(r).every(c=>!isProtected(c)&&!isRelativeOrLink(c)))){
   const pushLocal=(ks,rule)=>{
    if(ks.length&&ks.length<candidates.length&&signals.every(set=>ks.some(k=>set.has(k)))){
     signals.push(new Set(ks));localEvidence={rule,scope:'identity-only',source:'Lexicon: bounded clause grammar',certified:false,selected:null};
    }
   };
   const otherFinite=seg.filter(r=>r!==record&&direct(r).some(finite));
   const subject=nominativePerson(seg[0]);
   if(subject&&seg[0]!==record&&!otherFinite.length){
    const [person,number]=subject;
    pushLocal(candidates.filter(c=>c.readings.some(r=>finiteReading(r)&&r.persons.includes(person)&&r.numbers.includes(number))).map(c=>c.key),'explicit-person-predicate');
   }else if(otherFinite.length===1&&otherFinite[0]===seg.at(-1)&&isSoleFinite(otherFinite[0])&&candidates.some(finite)){
    const nonfinite=candidates.filter(c=>!finite(c));
    if(nonfinite.every(c=>c.readings.some(r=>!r.moods.length&&r.grammaticalCases.length)))pushLocal(nonfinite.map(c=>c.key),'single-finite-clause-nominal-slot');
   }
  }
  if(res.language==='grc'&&candidates.length>1&&candidates.every(c=>!isProtected(c))){
   const exact=c=>c.readings.filter(r=>r.exact===true&&!r.editorialCorrection);
   const allowedRow=r=>r&&direct(r).length&&direct(r).every(c=>!isProtected(c));
   const i=seg.indexOf(record),before=seg[i-1],prev2=seg[i-2],after=seg[i+1];
   const readings=r=>allowedRow(r)?direct(r).flatMap(exact):[];
   const nominal=r=>!r.moods.length&&r.grammaticalCases.length;
   const preferGreek=(c,rule)=>{if(c&&signals.every(set=>set.has(c.key))){signals.push(new Set([c.key]));localEvidence={rule,scope:'identity-only',source:'Lexicon: bounded Greek syntax',certified:false,selected:null};}};
   // Se exige una lectura nativa exacta. La frecuencia externa no participa.
   const anchored=(id,lemma)=>candidates.find(c=>c.sourceId===id&&c.lemma===lemma&&exact(c).length);
   const clear=r=>allowedRow(r)&&!r.stamp?.locked;
   if(i>=0&&clear(record)){
    if(i===0&&clear(after)&&readings(after).some(r=>nominal(r)&&r.grammaticalCases.includes('vocative')))
     preferGreek(anchored('95466','ὦ'),'address-vocative');
    const potential=anchored('11444','ἄν');
    if(potential&&i>0&&clear(before)){
     const tail=seg.slice(i+1,i+10);
     const j=tail.findIndex(r=>readings(r).some(finiteReading));
     if(j>=0&&tail.slice(0,j+1).every(clear)&&readings(tail[j]).filter(finiteReading).every(r=>r.moods.includes('optative'))&&
        tail.slice(0,j).every(r=>direct(r).every(c=>c.citation?.category!=='conjunction')))
      preferGreek(potential,'potential-optative');
    }
    const pronounced=simpleGreek5(word);
    const head5=(id,l)=>{const c=anchored(id,l);return c?.schoolEligible5&&schoolKey5(c)?c:null};
    const need=head5('27434','δέομαι');
    if(need&&exact(need).every(r=>r.voices.some(v=>v==='middle'||v==='medio-passive'))&&
      (pronounced==='δέομαι'||[before,after].some(r=>clear(r)&&readings(r).some(a=>nominal(a)&&a.grammaticalCases.includes('genitive')))))
     preferGreek(need,'middle-need-genitive');
    if(['τίς','τί','τίνος','τίνι','τίνα','τίνες','τίνας','τίνων','τίσι','τίσιν'].includes(word.normalize('NFC').toLowerCase())&&
       clear(after)&&readings(after).some(nominal))
     preferGreek(head5('90874','τίς'),'accented-interrogative');
    if(['μοι','με','σοι','σε','μου','σου','ἐμέ','σέ','ἐμοί','σοί','ἐμοῦ','σοῦ','ἡμᾶς','ὑμᾶς','ἡμῶν','ὑμῶν'].includes(pronounced)&&
       (!clear(after)||!readings(after).some(a=>nominal(a)&&direct(after).some(x=>x.citation?.category==='noun')))&&
       [before,after].some(r=>clear(r)&&readings(r).some(finiteReading)))
     preferGreek(head5('35414','ἐγώ')||head5('86276','σύ'),'oblique-personal-pronoun');
    const nextWord=seg[i+2];
    const nativeAdverb=head5('74507','πλησίος');
    if(pronounced==='πλησίον'&&nativeAdverb&&clear(after)&&readings(after).some(r=>nominal(r)&&r.grammaticalCases.includes('genitive'))&&
       exact(nativeAdverb).some(r=>r.partsOfSpeech.includes('adverb')))
     preferGreek(nativeAdverb,'adverb-near-genitive');
    if(pronounced==='ποτέ'&&clear(before)&&clear(after)&&
       (direct(before).some(x=>['τίς','τις'].includes(x.lemma))||direct(after).some(finite)))
     preferGreek(head5('76300','ποτέ'),'enclitic-after-interrogative');
    // Una mayúscula interior no decide por sí sola entre un topónimo
    // y un adjetivo. Solo cede ante una concordancia inequívoca.
    const safeWord5=r=>clear(r)&&direct(r).every(x=>x.schoolEligible5&&schoolKey5(x));
    const adjective=x=>school5[x.sourceId]?.[0]==='a'&&x.citation?.category==='nominal-multiple-genders';
    const common5=(a,b)=>['genders','numbers','grammaticalCases'].every(k=>a[k].some(x=>b[k].includes(x)));
    const chooseModifier=(x,rule)=>{
     const evidence=signals.filter(t=>t!==capital5);
     if(!evidence.every(t=>t.has(x.key)))return;
     if(capital5)signals.splice(signals.indexOf(capital5),1);
     preferGreek(x,rule);
    };
    if(/^\p{Lu}/u.test(word)&&candidates.every(x=>x.schoolEligible5&&schoolKey5(x))&&candidates.filter(adjective).length===1){
     const x=candidates.find(adjective);
     const named=safeWord5(before)&&direct(before).some(y=>y.lemma==='ὁ')&&
      safeWord5(after)&&direct(after).some(y=>y.lemma==='καλέω')&&safeWord5(nextWord)&&direct(nextWord).length===1;
     if(named&&candidates.filter(y=>y!==x).every(y=>proper(y)&&/\bpl\./u.test(views.find(z=>z.candidate===y)?.entry||''))&&
      exact(x).some(a=>nominal(a)&&a.numbers.includes('singular')&&
       [before,after,nextWord].every(r=>readings(r).some(b=>common5(a,b)&&(r!==after||participle(b))))))
      chooseModifier(x,'article-modifier-naming-participle-noun');
     const noun=seg[i-4],other=seg[i-3];
     if([noun,other,prev2,before].every(safeWord5)&&direct(prev2).some(y=>y.lemma==='τε')&&direct(before).some(y=>y.lemma==='καί')&&
        direct(noun).length===1&&school5[direct(noun)[0].sourceId]?.[0]==='n'&&direct(other).length===1&&adjective(direct(other)[0])&&
        readings(noun).some(a=>nominal(a)&&a.numbers.length===1&&a.genders.length===1&&
         readings(other).some(b=>common5(a,b))&&exact(x).some(b=>common5(a,b))&&
         candidates.filter(y=>y!==x).every(y=>exact(y).length&&exact(y).every(b=>!common5(a,b)))))
      chooseModifier(x,'coordinated-adjectives-with-noun');
    }
    for(const [id,l] of [['91424','τρεῖς'],['27411','δέκα']]){
     if(!head5(id,l)||pronounced!==l)continue;
     if([before,after].some(r=>clear(r)&&direct(r).some(x=>['noun','nominal'].includes(x.citation?.category)&&exact(x).some(a=>nominal(a)&&a.numbers.includes('plural')))))
      preferGreek(head5(id,l),'cardinal-with-plural');
    }
    // Predicado impersonal neutro con cópula y subordinada declarativa.
    if(pronounced==='ὅτι'&&i===0&&clear(after)){
     const j=clause.indexOf(record),cop=clause[j-1],d=clause[j-2];
     const personal=safeWord5(d)&&direct(d).length===1&&direct(d)[0].lemma==='αὐτός'&&readings(d).every(f=>f.grammaticalCases.includes('dative'));
     const adj=clause[j-(personal?3:2)];
     if(safeWord5(cop)&&safeWord5(adj)&&/^\s*,\s*$/u.test(result.scope.text.slice(cop.span.end,record.span.start))&&
        /^\s+$/u.test(result.scope.text.slice(adj.span.end,personal?d.span.start:cop.span.start))&&
        (!personal||/^\s+$/u.test(result.scope.text.slice(d.span.end,cop.span.start)))&&direct(cop).some(y=>y.lemma==='εἰμί'&&exact(y).some(f=>finiteReading(f)&&f.numbers.includes('singular')&&f.persons.includes(3)))&&
        direct(adj).some(y=>['φανερός','δῆλος'].includes(y.lemma)&&exact(y).some(f=>f.genders.includes('neuter')&&f.numbers.includes('singular')&&f.grammaticalCases.includes('nominative')))&&
        seg.slice(1).every(safeWord5)&&seg.slice(1).some(r=>readings(r).some(finiteReading)))
      preferGreek(head5('65434','ὅτι'),'declarative-after-impersonal-predicate');
    }
    // Repetición distributiva del numeral con κατά y régimen de acusativo.
    if(pronounced==='ἕν'&&head5('41883','εἷς')){
     const post=r=>safeWord5(r)&&direct(r).length===1&&['δέ','μέν'].includes(direct(r)[0].lemma);
     for(const step of [-1,1]){
      const one=i+step;
      const prep=seg[one+(step>0&&post(seg[one])?1:0)];
      const two=i+2*step;
      const twin=seg[two+(post(seg[step>0?one:two])?step:0)];
      if(!safeWord5(prep)||!safeWord5(twin)||simpleGreek5(twin.span.exact)!=='ἕν')continue;
      if(direct(prep).some(y=>y.lemma==='κατά'&&y.sourceId==='51818'&&exact(y).length)&&
         direct(twin).some(y=>y.lemma==='εἷς'&&y.sourceId==='41883'&&exact(y).some(f=>f.grammaticalCases.includes('accusative'))))
       preferGreek(head5('41883','εἷς'),'distributive-numeral-kata');
     }
    }
    if(pronounced==='πλησίον'&&nativeAdverb&&safeWord5(after)&&exact(nativeAdverb).some(r=>r.partsOfSpeech.includes('adverb'))&&
       direct(after).some(y=>y.lemma==='εἰμί'&&exact(y).some(r=>participle(r)&&r.numbers.includes('plural')))&&
       candidates.filter(y=>y!==nativeAdverb).every(y=>exact(y).every(r=>!r.numbers.includes('plural'))))
     preferGreek(nativeAdverb,'adverb-near-plural-copula');
    if(head5('51818','κατά')&&safeWord5(after)&&res.orthography?.kind==='native-elision-orthography'&&
       ordinaryGreekElision(record.span,result.scope.text,result.scope.protectedRanges)?.query==='κατά'){
     const left5=safeWord5(before)&&direct(before).length===1&&['δέ','μέν'].includes(direct(before)[0].lemma)?prev2:before;
     const repeated=safeWord5(left5)&&simpleGreek5(left5.span.exact)==='ἕν'&&direct(left5).some(y=>y.lemma==='εἷς'&&exact(y).length);
     if(direct(after).some(y=>(y.lemma==='ἕκαστος'||repeated&&y.lemma==='εἷς'&&simpleGreek5(after.span.exact)==='ἕν')&&
        exact(y).some(f=>f.grammaticalCases.includes('accusative'))))
      preferGreek(head5('51818','κατά'),'distributive-kata-accusative');
    }
    const declarative=anchored('65434','ὅτι');
    if(declarative&&clear(before)&&direct(before).some(c=>(['λέγω','φημί','οἶδα','γιγνώσκω','ἀκούω'].includes(c.lemma)||c.lemma==='ἀποκρίνω'&&exact(c).some(r=>r.voices.includes('middle')))&&exact(c).some(finiteReading))&&
      seg.slice(i+1).every(clear)&&seg.slice(i+1).some(r=>readings(r).some(finiteReading)))
     preferGreek(declarative,'declarative-complement');
   }
   // Use the PRE-EXISTING Attic elision/government rule, not a second
   // preposition table. The full-form query must agree with the exact native
   // elided candidate AND an anchored native dependent. Never rank the
   // dependent, change its case, or promote a T29/teacher-protected reading.
   const p=ordinaryGreekElision(record.span,result.scope.text,result.scope.protectedRanges);
   if(p?.preposition&&res.orthography?.kind==='native-elision-orthography'&&!record.stamp?.locked&&allowedRow(after)&&!after.stamp?.locked){
    const anchored=(a,b)=>a?.start===b.start&&a?.end===b.end&&a?.exact===b.exact;
    const matching=(r,a)=>r.exact===true&&typeof r.surface==='string'&&foldGreek(r.surface)===foldGreek(a.exact)&&!r.editorialCorrection;
    const keys=new Set();
    for(const h of elidedGovernors.get(record.id)??[]){
     if(!anchored(h.governor,record.span)||!anchored(h.dependent,after.span)||h.orthography.query!==p.query||h.orthography.original!==record.span.exact||h.orthography.following!==after.span.exact||h.orthography.breathing!==p.breathing||h.selected!==null)continue;
     const dependent=direct(after).some(c=>h.dependent.readings.some(w=>w.identity===c.key&&w.sourceId===c.sourceId&&exact(c).some(r=>matching(r,after.span)&&r.sourceTagId===w.sourceTagId&&r.grammaticalCases.includes(h.expectedCase))));
     if(!dependent)continue;
     for(const c of candidates)if(c.lemma===p.query&&c.citation?.category==='preposition'&&h.governor.readings.some(w=>w.identity===c.key&&w.sourceId===c.sourceId&&w.source==='Eulexis')&&exact(c).some(r=>matching(r,record.span)&&r.partsOfSpeech.includes('preposition')))keys.add(c.key);
    }
    if(keys.size===1){const chosen=candidates.find(c=>keys.has(c.key));// Identity evidence is independent of the requested gloss language.
    if(views.some(v=>v.candidate===chosen&&!v.partial))preferGreek(chosen,'recovered-elided-preposition-government');}
   }
   // The postpositive particle can separate an article from its noun. Require
   // positive concordance and a plural finite predicate, not a blanket dialect filter.
   const article=candidates.find(c=>c.sourceId==='65371'&&c.citation?.category==='article');
   if(article&&candidates.every(c=>c===article||c.sourceId==='32279'&&exact(c).length&&exact(c).every(r=>r.dialects?.length&&r.dialects.every(d=>['epic','ionic'].includes(d))))&&
    allowedRow(after)&&direct(after).length===1&&['27403','60631'].includes(direct(after)[0].sourceId)){
    const noun=seg[i+2];const head=readings(noun);
    const compatible=exact(article).some(a=>a.grammaticalCases.includes('nominative')&&a.numbers.includes('plural')&&
     head.some(n=>nominal(n)&&n.grammaticalCases.includes('nominative')&&n.numbers.includes('plural')&&n.genders.some(g=>a.genders.includes(g))));
    const tail=seg.slice(i+3,i+9);
    if(compatible&&tail.length&&tail.every(allowedRow)&&tail.some(r=>readings(r).some(x=>finiteReading(x)&&x.numbers.includes('plural'))))preferGreek(article,'postpositive-article-nominative-concordance');
   }
   // eta: a medial conjunction supported by comparison or coordination of
   // compatible nominal slots. Initial/interjective uses remain ambiguous.
   const eta=candidates.find(c=>c.sourceId==='48562'&&c.citation?.category==='conjunction');
   if(eta&&candidates.every(c=>c===eta||c.sourceId==='48563')&&allowedRow(before)&&allowedRow(after)){
    const left=readings(before),right=readings(after),comparative=r=>readings(r).some(x=>x.degrees?.includes('comparative'))||direct(r).length===1&&direct(r)[0].lemma==='μᾶλλον';
    const comparison=comparative(before)||direct(before).length===1&&direct(before)[0].lemma==='εἰμί'&&comparative(prev2);
    const coordinated=left.length&&right.length&&left.every(nominal)&&right.every(nominal)&&left.some(a=>right.some(b=>a.grammaticalCases.some(c=>c!=='vocative'&&b.grammaticalCases.includes(c))));
    if(comparison&&right.length||coordinated)preferGreek(eta,comparison?'comparative-eta':'nominal-coordination-eta');
   }
  }
  const n=byAnchor.get(record.id),s=n?.signal;
  const native=res.language==='la'&&s&&n.span.exact===word&&n.span.start===record.span.start&&n.span.end===record.span.end?
   candidates.find(c=>c.key===s.key&&c.sourceId===s.sourceId&&admissible(c).some(r=>r.raw===s.nativeMorphologyWitness)):null;
  const index=seg.indexOf(record);
  const all=r=>direct(r).filter(c=>!isProtected(c));
  const left=all(seg[index-1]),right=all(seg[index+1]);
  // La reserva de un homógrafo no autoriza a consultarlo para la salida ordinaria.
  // El otro verbo se admite únicamente con testigo nativo exacto, infinitivo expreso,
  // una sola identidad pública y sin referencias, correcciones ni bloqueos en la fila.
  const independentVerb=!record.stamp?.locked&&native&&!isProtected(native)&&views.length===1&&views[0].candidate===native&&
    candidates.every(x=>x===native||x.citation?.referenceOnly&&!x.references?.length&&!x.corrections?.some(y=>y.state!=='absent'))&&
    index>0&&index===seg.length-1&&!seg[index-1].stamp?.locked&&left.length===1&&
    admissible(left[0]).length>0&&admissible(left[0]).every(a=>a.moods.includes('infinitive'))&&
    admissible(native).some(a=>a.raw===s.nativeMorphologyWitness&&finiteReading(a));
  const free=!record.stamp?.locked&&(candidates.every(c=>!isProtected(c))||!!independentVerb);
  // Concordancia de un atributo en una causal sin sujeto explícito, tras
  // sujeto inequívoco con modificador. No atravesar lagunas ni texto docente.
  let inheritedGender=null;
  if(free&&res.language==='la'&&candidates.length===1&&candidates[0].posRaw==='a'&&
    right.some(x=>x.lemma==='sum'&&finite(x))&&clause.indexOf(seg[0])===2&&
    all(seg[0]).some(x=>x.lemma==='quia')&&all(clause[1]).some(x=>x.posRaw==='n'&&hasCase(x,'nominative'))&&
    clause.slice(0,clause.indexOf(record)+2).every(r=>!r.stamp?.locked&&all(r).length===direct(r).length&&all(r).length)&&
    /^[,\s]+$/u.test(result.scope.text.slice(clause[1].span.end,seg[0].span.start))&&
    seg.slice(1,index).every(r=>all(r).some(x=>numeral(x)&&hasCase(x,'dative')))){
    const mod=all(clause[0]).flatMap(admissible);
    if(mod.length&&mod.every(a=>a.grammaticalCases.includes('nominative')&&a.numbers.includes('singular'))){
     const genders=new Set(mod.flatMap(a=>a.genders));
     if(genders.size===1)inheritedGender=[...genders][0];
    }
  }
  const bounded=free&&seg.length>1;
  const predicateElsewhere=seg.some(r=>r!==record&&all(r).some(finite));
  const contextAvailable=free&&clause.length>1&&(predicateElsewhere||clause.some(r=>isSoleFinite(r))||seg.length<=3);
  const publicSegment=bounded&&seg.every(item=>!item.stamp?.locked&&all(item).length&&direct(item).length===all(item).length);
  // Un nexo temporal al inicio de una subordinada debe poder competir
  // con los gentilicios en mayúscula. Se requieren las dos predicaciones.
  const temporal=publicSegment&&res.language==='la'&&initial&&seg.length>=3&&seg.length<=6&&
   clause.length>seg.length&&/^\s*,\s*$/u.test(result.scope.text.slice(seg.at(-1).span.end,clause[seg.length].span.start))&&
   clause.every(item=>!item.stamp?.locked&&all(item).length===direct(item).length&&all(item).length)&&
   right.some(x=>x.posRaw==='n'&&hasCase(x,'nominative'))&&all(seg.at(-1)).some(finite)&&
   clause.slice(seg.length).some(r=>all(r).some(finite));
  const hasUti=res.language==='la'&&candidates.some(utFamily)&&free;
  const infinitiveSignal=hasUti&&publicSegment&&(left.some(x=>['possum','volo','soleo','debeo','cupio','licet','nolo','malo'].includes(x.lemma))||
   right.some(x=>['possum','volo','soleo','debeo','cupio','licet'].includes(x.lemma)))&&!/[ŭ]/iu.test(word.normalize('NFC'));
  const following=hasUti&&publicSegment?seg.slice(index+1,index+9).find(row=>all(row).some(finite)) : null;
  const moods=new Set(all(following).flatMap(admissible).filter(finiteReading).flatMap(a=>a.moods));
  const nextMood=moods.size===1?[...moods][0]:'';
  const asConjunction=hasUti&&!infinitiveSignal&&!/^ū/iu.test(word.normalize('NFC'))&&
    (nextMood==='subjunctive'||nextMood==='indicative'||clause.length===1&&candidates.some(c=>c.lemma==='uti'));
  if(hasUti)for(let k=0;k<views.length;k++){
   if(utFamily(views[k].candidate)&&views[k].schoolFamily)views[k]=schoolUt(views[k],res.locale,nextMood);
  }
  const syntax=c=>{
   if(utFamily(c)&&asConjunction)return 10;
   if(publicSegment&&res.language==='la'&&c.posRaw==='n'&&hasCase(c,'nominative')&&
      left.some(utFamily)&&right.some(x=>admissible(x).some(a=>finiteReading(a)&&a.persons.includes(3)&&
       a.moods.includes('subjunctive')&&admissible(c).some(r=>r.grammaticalCases.includes('nominative')&&agree(r,a)))))return 9;
   // Infinitivo de utor con verbo modal y complemento en ablativo.
   if(publicSegment&&res.language==='la'&&c.posRaw==='n'&&hasCase(c,'ablative')&&
      left.some(x=>x.lemma==='utor')&&all(seg[index-2]).some(x=>['possum','volo','soleo','debeo','cupio','licet','nolo','malo'].includes(x.lemma)))
    return 7+Number(c.teacherProposals?.some(t=>!t.reviewOnly&&t.originalSpanish&&t.nativeHeadAudit?.nativeIds.includes(c.sourceId)))*3;
   if(c.lemma==='utor'&&infinitiveSignal&&admissible(c).some(a=>a.moods.includes('infinitive')))return 10;
   if(!bounded)return 0;
   const forms=admissible(c);
   if(res.language==='grc'){
    const near=left.filter(article).flatMap(admissible);
    if(near.length&&forms.some(r=>r.grammaticalCases.length&&near.some(a=>agree(r,a))))return 7;
    if(article(c)&&forms.some(a=>right.flatMap(admissible).some(r=>r.grammaticalCases.length&&agree(r,a))))return 7;
    if(finite(c)&&index===seg.length-1&&seg.slice(0,index).some(r=>all(r).some(x=>hasCase(x,'nominative')))){
     const preferred=forms.some(r=>finiteReading(r)&&r.persons.includes(3)&&r.moods.includes('indicative')&&r.tenses.includes('present'));
     return 5+Number(preferred)+Number(schoolNote(c,res)?.verbSense===true&&
      (left.some(x=>x.citation?.category==='conjunction'||hasCase(x,'accusative'))));
    }
    return 0;
   }
   // No anteponer sistemáticamente el pluscuamperfecto sincopado a
   // un presente regular documentado. Exigir sujeto y objeto expresos,
   // terminación regular, paradigma escolar coincidente y verbo único.
   if(publicSegment&&index===seg.length-1&&index>=2&&c.posRaw==='v'&&
      forms.some(r=>finiteReading(r)&&r.tenses.includes('present')&&r.moods.includes('indicative')&&
       r.persons.includes(3)&&r.numbers.includes('plural'))&&
      c.lemma.endsWith('o')&&letterKey(word)===letterKey(c.lemma.slice(0,-1)+'ant')&&
      candidates.some(x=>x!==c&&admissible(x).some(r=>/^pluscuamperfecto /u.test(r.raw)))&&
      candidates.every(x=>x===c||!admissible(x).some(r=>r.tenses.includes('present')))&&
      c.teacherProposals?.some(p=>!p.reviewOnly&&p.originalSpanish&&p.candidateRelations.some(r=>
         r.key===c.key&&!r.reviewOnly&&r.relation==='school-form-compatible')&&
         formatCompatible(p.entry,c.citation,'la'))&&
      seg.slice(0,index-1).some(item=>all(item).some(x=>x.posRaw==='n'&&admissible(x).some(r=>r.grammaticalCases.includes('nominative')&&r.numbers.includes('plural'))))&&
      left.some(x=>x.posRaw==='n'&&admissible(x).every(r=>r.grammaticalCases.includes('accusative'))))return 8;
   // Sustantivo personal como objeto de un envío con destino expreso.
   if(publicSegment&&index>0&&c.posRaw==='n'&&hasCase(c,'accusative')&&
      left.some(x=>x.posRaw==='n'&&hasCase(x,'nominative'))&&right.some(x=>x.lemma==='ad'&&x.posRaw==='r')&&
      all(seg[index+2]).some(x=>x.posRaw==='n'&&hasCase(x,'accusative'))&&
      all(seg[index+3]).some(x=>['mitto','dimitto','praemitto','transmitto'].includes(x.lemma)&&finite(x))&&
      candidates.some(x=>admissible(x).some(participle)))return 9;
   // Gentilicio colectivo, verbo de movimiento en plural y destino.
   if(publicSegment&&index===0&&proper(c)&&c.posRaw==='n'&&/–orum/u.test(c.citation?.entry??'')&&
      forms.some(r=>r.numbers.includes('plural')&&r.grammaticalCases.includes('nominative'))&&
      right.some(x=>['in','ad'].includes(x.lemma)&&x.posRaw==='r')&&
      all(seg[2]).some(x=>x.posRaw==='n'&&hasCase(x,'accusative'))&&
      all(seg[3]).some(x=>admissible(x).some(r=>finiteReading(r)&&r.numbers.includes('plural')&&r.persons.includes(3))))return 8;
   if(temporal&&['d','c'].includes(c.posRaw)&&['ubi','quando','postquam','dum','ut'].includes(c.lemma))return 9;
   // Con un destinatario y un objeto inequívoco, resolver la oposición
   // sustantivo/adjetivo y la variante arcaica en -os del mismo paradigma.
   if(publicSegment&&index>0&&c.posRaw==='n'&&hasCase(c,'dative')&&
      left.some(x=>x.posRaw==='n'&&hasCase(x,'nominative'))&&
      right.some(x=>x.posRaw==='n'&&admissible(x).length&&admissible(x).every(r=>r.grammaticalCases.includes('accusative')))&&
      all(seg[index+2]).some(x=>finite(x)&&['do','trado','mitto','dico','indico','ostendo','offero','dono','reddo'].includes(x.lemma))&&
      candidates.some(x=>x.lemma===c.lemma&&x.posRaw==='a')&&c.lemma.endsWith('us')&&
      candidates.some(x=>x.posRaw==='n'&&x.lemma===c.lemma.slice(0,-2)+'os'&&hasCase(x,'dative')))return 8;
   if(finite(c)&&index===seg.length-1&&left.some(x=>admissible(x).some(r=>r.moods.includes('infinitive')))&&
     forms.some(r=>r.moods.includes('indicative')))return 6;
   // En una secuencia sujeto + objeto + predicado plural, preferir la
   // forma clásica -us a la arcaica -os del mismo paradigma común.
   // No generalizar a nombres propios ni a homónimos de distinta categoría.
   if(index===0&&seg.length===3&&c.posRaw==='n'&&!proper(c)&&c.lemma.endsWith('us')&&
      candidates.some(x=>x.posRaw==='n'&&x.lemma===c.lemma.slice(0,-2)+'os'&&hasCase(x,'nominative'))&&
      right.some(x=>x.posRaw==='n'&&admissible(x).length&&admissible(x).every(r=>r.grammaticalCases.includes('accusative')))&&
      isSoleFinite(seg[2])&&all(seg[2]).some(x=>admissible(x).some(r=>r.persons.includes(3)&&r.numbers.includes('plural')))&&
      forms.some(r=>r.grammaticalCases.includes('nominative')&&r.numbers.includes('plural')))return 9;
   // En posición inicial la mayúscula por sí sola no distingue un nombre
   // común de uno propio. Exigir un objeto y un predicado en tercera persona.
   if(initial&&index===0&&seg.length===3&&c.posRaw==='n'&&!proper(c)&&hasCase(c,'nominative')&&
      candidates.some(x=>proper(x)&&x.posRaw==='n'&&letterKey(x.lemma)===letterKey(c.lemma)&&hasCase(x,'nominative'))&&
      candidates.some(x=>finite(x)&&admissible(x).some(a=>a.persons.includes(2)))&&
      c.teacherProposals?.some(p=>!p.reviewOnly&&p.originalSpanish&&p.nativeHeadAudit?.nativeIds.includes(c.sourceId))&&
      right.some(x=>x.posRaw==='n'&&hasCase(x,'accusative'))&&isSoleFinite(seg[2])&&
      all(seg[2]).some(x=>admissible(x).some(r=>r.persons.includes(3)&&forms.some(a=>a.grammaticalCases.includes('nominative')&&agree(a,r)))))return 6;
   const person=nominativePerson(seg[0]);
   if(person&&index===0&&c.posRaw==='p'&&hasCase(c,'nominative')&&seg.slice(1).some(r=>all(r).some(finite)))return 10;
   if(person&&index>0&&forms.some(r=>finiteReading(r)&&r.persons.includes(person[0])&&r.numbers.includes(person[1])))return 10;
   const next=letterKey(seg[index+1]?.span.exact??'');
   if(numeral(c)&&hasCase(c,'dative')&&['impar','par','similis'].includes(next))return 9;
   // Est copulativo frente a est transitivo, como en el lector escolar.
   if(letterKey(word)==='est'&&index===seg.length-1&&seg.length<=3&&left.length){
    if(c.lemma==='edo'&&left.every(x=>x.posRaw==='n'&&admissible(x).every(r=>r.grammaticalCases.includes('accusative'))))return 9;
    if(c.lemma==='sum'&&left.some(x=>hasCase(x,'nominative')))return 6;
   }
   if(index===1&&predicateElsewhere&&left.some(x=>x.posRaw==='n'&&hasCase(x,'nominative'))&&c.posRaw==='a'&&hasCase(c,'nominative')&&right.some(x=>hasCase(x,'accusative')))return 6;
   if(left.some(x=>x.posRaw==='r')&&schoolNoun(c)&&right.every(x=>!hasCase(x,'accusative'))&&
     forms.every(r=>r.numbers.includes('plural'))&&/–orum/u.test(c.citation?.entry??''))return 5;
   if(left.some(x=>x.posRaw==='r')&&forms.some(r=>r.grammaticalCases.length)&&finite(c)===false)return 1;
   if(index===0&&c.posRaw==='p'&&forms.some(r=>r.grammaticalCases.includes('accusative'))&&right.length&&
      clause[0]!==record&&clause.slice(0,clause.indexOf(record)).some(x=>all(x).some(y=>hasCase(y,'accusative')&&y.posRaw==='n'))&&predicateElsewhere)return 4;
   if(contextAvailable&&finite(c)&&!predicateElsewhere&&index===seg.length-1&&left.some(x=>hasCase(x,'accusative')))return 5;
   return 0;
  };
  const strength=new Map(candidates.map(c=>[c,syntax(c)]));
  const hasGloss=v=>!!v.meaning&&!v.displayOnlyGloss;
  const objectAfterVerb=res.language==='grc'&&free&&left.length===1&&left[0].lemma==='ποιέω'&&finite(left[0])&&
   index>=2&&all(seg[index-2]).some(x=>hasCase(x,'genitive'))&&
   clause.at(-1)===record;
  const object=c=>c.lemma==='λήθη'&&!proper(c)&&hasCase(c,'accusative')&&admissible(c).some(r=>r.genders.includes('feminine')&&r.numbers.includes('singular')&&r.grammaticalCases.includes('accusative')&&!r.moods.length);
  const evidence23=free?supportPreference(record,candidates,clause.length===1):null;
  const score=c=>(c===evidence23?.candidate?evidence23.weight:0)+(objectAfterVerb&&object(c)&&candidates.filter(object).length===1?6:0)+signals.filter(set=>set.has(c.key)).length*3+strength.get(c)+
    (contextAvailable&&c===native?2:0)+(bounded&&res.language==='grc'&&c.caseMatch?1:0);
  const freq=c=>res.language==='grc'&&bounded?c.frequency??0:0;
  views.sort((a,b)=>score(b.candidate)-score(a.candidate)||freq(b.candidate)-freq(a.candidate)||
   Number(hasGloss(b))-Number(hasGloss(a))||Number(proper(a.candidate))-Number(proper(b.candidate)));
  const best=views[0],winner=best.candidate,top=score(winner);
  // Recuperar el sentido de movimiento del repertorio escolar solo
  // con un complemento de destino y sin objeto directo independiente.
  if(publicSegment&&res.language==='la'&&winner.sourceId==='5200'&&winner.lemma==='contendo'&&
    finite(winner)&&index===seg.length-1&&index>=2&&all(seg[index-2]).some(x=>x.lemma==='ad'&&x.posRaw==='r')&&
    left.some(x=>x.posRaw==='n'&&hasCase(x,'accusative'))&&
    seg.slice(0,index-2).every(r=>all(r).some(x=>['c','d'].includes(x.posRaw)||hasCase(x,'nominative')))&&
    !best.source?.startsWith('R1:')&&winner.teacherProposals?.some(p=>!p.reviewOnly&&p.originalSpanish==='dirigirse a'&&p.nativeHeadAudit?.nativeIds.includes(winner.sourceId))){
   best.meaning=res.locale==='va'?'dirigir-se a':'dirigirse a';
   best.source='C22 · sentido escolar provisional de dirección · Collatinus '+winner.sourceId;
  }
  // Acusativo neutro con valor adverbial. No fabricar un adverbio nativo.
  if(publicSegment&&res.language==='grc'&&winner.sourceId==='89958'&&winner.lemma==='ταχύς'&&!best.meaning&&
    admissible(winner).some(r=>r.grammaticalCases.includes('accusative')&&r.genders.includes('neuter')&&r.numbers.includes('singular'))&&
    index>0&&index===seg.length-2&&left.some(c=>hasCase(c,'nominative')&&!article(c))&&
    right.length===1&&finite(right[0])&&['τρέχω','φεύγω','βαίνω','ἔρχομαι'].includes(right[0].lemma)){
   best.meaning=res.locale==='va'?'ràpidament':'rápidamente';
   best.source='C22R1 · acusativo de valor adverbial · Eulexis 89958';
  }
  if(publicSegment&&res.language==='grc'&&winner.sourceId==='56957'&&winner.lemma==='κύριος'&&
    left.some(article)&&right.some(article)&&winner.teacherProposals?.some(t=>!t.reviewOnly&&corroboratedGreekGenitive(winner.citation,t.entry))&&
    !best.source?.startsWith('R1:')){
   best.entry=winner.teacherProposals.find(t=>!t.reviewOnly&&corroboratedGreekGenitive(winner.citation,t.entry)).entry;
   best.category='nouns';
  }
  // Ayuda escolar provisional posterior a la selección. No participa en la puntuación.
  if(res.language==='grc'&&free&&!res.audit?.length&&!record.stamp?.locked&&winner.exact&&
     !winner.references?.length&&!winner.citation?.referenceOnly&&winner.translation.status==='pending'&&
     !winner.corrections?.some(x=>x.state!=='absent')&&!best.source?.startsWith('R1:')){
   const fruit=winner.lemma==='καρπός'&&hasCase(winner,'nominative')&&
     right.some(x=>x.lemma==='ἡδύς'&&hasCase(x,'nominative'));
   const row=fruit?['καρπός, καρποῦ (ὁ)','fruto','fruit']:schoolGreekR3[winner.sourceId];
   if(row&&row[0].split(/[, ]/)[0]===winner.lemma){
    if(best.entry===winner.lemma)best.entry=row[0];
    if(!best.meaning){
     best.meaning=row[res.locale==='va'?2:1];best.displayOnlyGloss=true;
     best.source='C22R3 · ayuda escolar provisional · Eulexis '+winner.sourceId;
    }
    if(best.entry===row[0])best.partial=false;
   }
  }
  const competing=candidates.some(c=>!(independentVerb&&c.citation?.referenceOnly)&&c.key!==winner.key&&(score(c)>top||score(c)===top&&freq(c)>=freq(winner)));
  const witness=native===winner&&free?s.nativeMorphologyWitness:null;
  if(!competing&&free&&res.language==='grc'&&!res.audit?.length)
   {greekSense(best,res.locale,seg,index,clause,all);greekSchool5(best,record,seg,r=>direct(r).length===all(r).length?all(r):[],result);}
  for(const view of views){
   supplement(view,record);
   readerSupplement(view,record);
  }
  if(free&&!competing)schoolUse(best,record,clause);
  if(free&&!competing)prepositionSense(best,record,seg.slice(index+1,index+6));
  const adjacent=direction=>{
   const edge=direction===1?clause.at(-1):clause[0];
   const r=result.rows[result.rows.indexOf(edge)+direction];
   if(!r)return [];
   const [u,v]=direction===1?[edge,r]:[r,edge];
   if(!/^\s*\.\s+$/u.test(result.scope.text.slice(u.span.end,v.span.start)))return [];
   return clauses.get(r.id)??[];
  };
  const morphology=free?contextualReading(winner,{left,right,segment:seg,index,witness,finiteReading,all,language:res.language,word,inheritedGender,adjacent,clause,gaps:clause.slice(1).map((r,j)=>result.scope.text.slice(clause[j].span.end,r.span.start))}):'';
  let ordinaryEvidence=localEvidence?.rule==='recovered-elided-preposition-government'?{...localEvidence,source:'Lexicon: existing bounded Attic elision/government evidence',orthography:res.orthography}:res.orthography??localEvidence;
  if(!competing&&!ordinaryEvidence&&free&&(native===winner||strength.get(winner)||freq(winner)))ordinaryEvidence={
   rule:strength.get(winner)?'contextual-grammar':res.language==='la'?'native-document':'native-exact-rank',
   source:res.language==='la'?'Collatinus':'Eulexis',scope:'ordinary',certified:false,selected:null};
  if(evidence23?.candidate===winner&&!competing)ordinaryEvidence={...ordinaryEvidence,source:evidence23.source,rule:'form-attestation',scope:'ordinary',certified:false,selected:null};
  const status=competing?'alternatives':candidates.length>1?'context-proposal':'ordinary-display';
  return {views,best,status,morphology:competing?'':morphology,certified:false,reason:best.partial?'incomplete':best.meaning?null:'no-local-translation',...(ordinaryEvidence?{ordinaryEvidence}:{})};
 };
}


// Propuesta morfológica por aparición. No crea una entrada fraseológica
// ni altera las dos formas originales que recibe el analizador de examen.
export function latinPassivePairs(result,analyses){
 if(result.scope.language!=='la')return [];
 const pairs=[],rows=result.rows,byId=new Map(rows.map((r,j)=>[r.id,analyses[j]]));
 const safe=r=>r.result&&!r.stamp?.locked&&!r.result.audit?.length&&!r.error&&
  !r.result.candidates.some(c=>c.citation?.referenceOnly||c.references?.length||c.corrections?.some(y=>y.state!=='absent'));
 for(let i=1;i<rows.length;i++)for(let gap=1;gap<=Math.min(i,3);gap++){
  const a=rows[i-gap],b=rows[i],inside=rows.slice(i-gap+1,i);
  if(inside.length){
   const path=[a,...inside,b];
   if(!path.every(safe)||!path.slice(1).every((r,j)=>/^\p{Zs}+$/u.test(result.scope.text.slice(path[j].span.end,r.span.start))))continue;
   const mid=inside.map(r=>byId.get(r.id));
   if(mid.some(m=>!m?.best||m.status==='alternatives'))continue;
   const first=mid[0].best.candidate;
   if(gap===2&&!(first.posRaw==='d'&&admissible(first).length>0))continue;
   if(gap===3&&!(first.posRaw==='r'&&['a','ab','abs'].includes(first.lemma)&&
     mid[1].best.candidate.posRaw==='n'&&hasCase(mid[1].best.candidate,'ablative')))continue;
  }
  if(!safe(a)||!safe(b)||gap===1&&!/^\p{Zs}+$/u.test(result.scope.text.slice(a.span.end,b.span.start)))continue;
  const auxViews=r=>byId.get(r.id).views.filter(v=>v.candidate.lemma==='sum'&&v.candidate.sourceId==='21493'&&!v.partial);
  const [part,aux]=auxViews(b).length?[a,b]:[b,a],helper=auxViews(aux)[0];
  if(!helper)continue;
  const evidence=admissible(helper.candidate).filter(r=>r.persons.length&&r.numbers.length===1&&
   (r.moods.includes('indicative')||r.moods.includes('subjunctive'))&&
   r.tenses.some(t=>['present','imperfect','future'].includes(t))&&!r.enclitic);
  const choices=[];
  for(const view of byId.get(part.id).views){
   const c=view.candidate;
   if(view.partial||c.posRaw!=='v'||/or$/u.test(c.lemma)||/\bsum\b/u.test(view.entry))continue;
   for(const auxForm of evidence){
    const witnesses=admissible(c).filter(r=>participle(r)&&r.tenses.includes('perfect')&&r.voices.includes('passive')&&
     r.grammaticalCases.includes('nominative')&&r.numbers.includes(auxForm.numbers[0])&&!r.enclitic);
    if(!witnesses.length)continue;
    const tense=auxForm.tenses[0],sub=auxForm.moods.includes('subjunctive');
    const es=({present:'perfecto',imperfect:'pluscuamperfecto',future:'futuro perfecto'})[tense];
    const va=({present:'perfet',imperfect:'plusquamperfet',future:'futur perfet'})[tense];
    if(!es)continue;
    choices.push({view,key:c.key,raw:auxForm.raw,witnesses:witnesses.map(r=>r.raw),
     es:es+(sub?' de subjuntivo pasivo':' de indicativo pasivo'),
     va:va+(sub?' de subjuntiu passiu':' d’indicatiu passiu')});
   }
  }
  if(!choices.length)continue;
  const pv=byId.get(part.id),av=byId.get(aux.id);
  const auto=choices.length===1&&choices[0].view.meaning&&pv.status!=='alternatives'&&pv.best?.candidate.key===choices[0].key&&
   av.status!=='alternatives'&&av.best?.candidate.key===helper.candidate.key&&
   (!pv.morphology||choices[0].witnesses.includes(pv.morphology))&&(!av.morphology||av.morphology===choices[0].raw);
  pairs.push({part,aux,choices,helper,inside,auto:auto&&gap===1,text:result.scope.text.slice(a.span.start,b.span.end),certified:false});
 }
 return pairs;
}

// La abreviatura es de presentación. No se recorta una raíz por simple prefijo común.
const stemKey27=s=>s.normalize('NFD').replace(/[\u0300\u0301\u0342]/gu,'').normalize('NFC');
function nominalStem27(nom,gen,article){
 const n=stemKey27(nom),g=stemKey27(gen);
 const endings=article==='ἡ'?[['α','ας'],['α','ης'],['η','ης'],['ος','ου']]:
  article==='ὁ'?[['ας','ου'],['ης','ου'],['ος','ου']]:[['ον','ου']];
 return endings.find(([a,b])=>n.endsWith(a)&&g.endsWith(b)&&n.length>a.length+1&&
  n.slice(0,-a.length)===g.slice(0,-b.length));
}
export function schoolGenitive(entry){
 const m=/^([\p{Script=Greek}\p{M}]+),\s+([\p{Script=Greek}\p{M}]+)\s+\((ὁ|ἡ|τό)\)$/u.exec(entry?.normalize('NFC'));
 if(!m)return entry;
 const [,nom,gen,article]=m,pair=nominalStem27(nom,gen,article);
 if(!pair)return entry;
 const suffix=gen.slice(-pair[1].length);
 if(stemKey27(suffix)!==pair[1])return entry;
 return nom+', –'+suffix+' ('+article+')';
}
export function ordinaryAnalysis(result,hints,opts){
 const analyze=initialAnalysis27(result,hints,opts);
 if(result.scope.language!=='grc')return analyze;
 return record=>{
  const a=analyze(record);
  if(!a.best||protectedRow(record))return a;
  const nu=a.status==='context-proposal'?movableNu27(record,a.views):null;
  if(nu&&nu.view!==a.best){
    a.best=nu.view;a.morphology=nu.tag;
    a.best.provisional=true;a.best.source=nu.source+' · '+a.best.source+' · revisar';
    a.ordinaryEvidence={source:nu.source,scope:'ordinary',selected:null,certified:false};
    a.reason=a.best.partial?'incomplete':null;
  }
  // Complemento de dirección εἰς + acusativo ante un participio de movimiento.
  // Dar preferencia al verbo de movimiento solo si las dos lecturas son nativas.
  if(a.best.candidate.lemma==='εἰμί'&&a.status==='context-proposal'){
   const i=result.rows.indexOf(record),prep=result.rows[i-2],noun=result.rows[i-1];
   const move=a.views.find(v=>v.candidate.lemma==='εἶμι'&&v.meaning&&v.candidate.readings.some(r=>r.exact&&r.moods.includes('participle')));
   if(move&&prep&&noun&&!protectedRow(prep)&&!protectedRow(noun)&&
      prep.span.exact.normalize('NFC').toLowerCase()==='εἰς'&&
      /^\s+$/u.test(result.scope.text.slice(prep.span.end,noun.span.start))&&
      /^\s+$/u.test(result.scope.text.slice(noun.span.end,record.span.start))&&
      noun.result.candidates.some(c=>c.exact&&c.readings.some(r=>r.exact&&r.grammaticalCases.includes('accusative')))){
    const tags=[...new Set(move.candidate.readings.filter(r=>r.exact&&r.moods.includes('participle')).map(r=>r.raw))];
    a.best=move;a.morphology=tags.length===1?tags[0]:'';
    move.provisional=true;move.source='εἰς + acusativo · '+move.source+' · revisar';
    a.ordinaryEvidence={source:move.source,scope:'ordinary',selected:null,certified:false};
    a.reason=move.partial?'incomplete':null;
   }
  }
  for(const view of new Set([...a.views,a.best])){
   if(view.category!=='nouns'||view.manualEntry||view.locked)continue;
   let entry=schoolGenitive(view.entry);
   // Si ya venía abreviado, recuperar el genitivo de tema distinto
   // únicamente cuando lo acredita el paradigma de esa misma identidad.
   const native=view.candidate?.citation,attested=native?.native?.readings;
   const abbr=/^([^,]+), [–−-]([^ ]+) ([(][ὁἡτό]+[)])$/u.exec(entry.normalize('NFC'));
   const full=/^([^,]+), ([^ ]+) ([(][ὁἡτό]+[)])$/u.exec(native?.entry?.normalize('NFC'));
   if(abbr&&full&&abbr[1]===full[1]&&abbr[3]===full[3]&&full[2].endsWith(abbr[2])&&
     !nominalStem27(full[1],full[2],full[3].slice(1,-1))&&
     attested?.some(r=>r.surface?.normalize('NFC')===full[2]&&r.grammaticalCases.includes('genitive')&&r.numbers.includes('singular')))
    entry=native.entry;
   if(entry!==view.entry){view.fullEntry=view.entry;view.entry=entry}
  }
  return a;
 };
}
