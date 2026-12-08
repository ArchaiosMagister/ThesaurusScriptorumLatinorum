import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {unpackCollatinus,readMotor,loadMotor} from '../../scripts/scrinium-lexico/verb-audit.mjs';
import {MODEL_CONJUGATIONS,resolveVerbalParadigm,canFormatVerbalParadigm,formatVerbalParadigm} from '../../scripts/scrinium-lexico/verbal-paradigm.mjs';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const data=unpackCollatinus(read('vendor/examinator/js/datos.js'));
const examSource=read('vendor/examinator/js/motor.js');
const notebookSource=read('vendor/cuaderno/reference/examinator2/js/motor.js');
const a=readMotor(examSource,data), b=readMotor(notebookSource,data);
const reviewed=JSON.parse(read('docs/auditoria-verbos/reviewed-paradigms.json')).records;
const X=loadMotor(examSource,data);
X.lat('/app/data');
const lookup=new Map(a.rows.map(r=>[r.key,r]));
const resolve=key=>resolveVerbalParadigm(lookup.get(key),reviewed);
const render=p=>formatVerbalParadigm(p,w=>X.qty(w,'ninguna'));
test('real Collatinus: identical 9673 verbal identities, 28 models, 9682 source rows',()=>{
 assert.equal(a.rawVerbs,9682);assert.equal(a.rows.length,9673);assert.equal(b.rows.length,9673);
 assert.equal(Object.keys(MODEL_CONJUGATIONS).length,28);
 for(let i=0;i<a.rows.length;i++){
   assert.deepEqual(resolveVerbalParadigm(a.rows[i],reviewed),resolveVerbalParadigm(b.rows[i],reviewed));
 }
});
test('reviewed headwords follow the requested exact convention',()=>{
 const expected={"amo":"amo, amavi, amatum (1ª)","moneo":"moneo, monui, monitum (2ª)","mitto":"mitto, misi, missum (3ª)","audio":"audio, audivi, auditum (4ª)","capio":"capio, cepi, captum (mx.)","proficiscor":"proficiscor, profectus sum (3ª)","audeo":"audeo, ausus sum (2ª)","sum":"sum, fui – (irr.)","possum":"possum, potui – (irr.)","timeo":"timeo, timui – (2ª)","fero":"fero, tuli, latum (irr.)","fio":"fio, factus sum (irr.)","gaudeo":"gaudeo, gavisus sum (2ª)","soleo":"soleo, solitus sum (2ª)","fido":"fido, fisus sum (3ª)","confido":"confido, confisus sum (3ª)","diffido":"diffido, diffisus sum (3ª)","morior":"morior, mortuus sum (mx.)","commorior":"commorior, commortuus sum (mx.)","molo":"molo, molui, molitum (3ª)","neglego":"neglego, neglexi, neglectum (3ª)","misereor":"misereor, miseritus sum (2ª)","do":"do, dedi, datum (1ª)","facio":"facio, feci, factum (mx.)","potior":"potior, potitus sum (4ª)","patior":"patior, passus sum (mx.)","nolo":"nolo, nolui – (irr.)","malo":"malo, malui – (irr.)","scio":"scio, scivi, scitum (4ª)","incipio":"incipio, incepi, inceptum (mx.)","perfero":"perfero, pertuli, perlatum (irr.)","refero":"refero, retuli, relatum (irr.)","aufero":"aufero, abstuli, ablatum (irr.)","absum":"absum, afui – (irr.)","praesum":"praesum, praefui – (irr.)","eo":"eo, ii, itum (irr.)","queo":"queo, quivi, quitum (irr.)","nequeo":"nequeo, nequivi, nequitum (irr.)","edo":"edo, edi, esum (irr.)","edo2":"edo, edidi, editum (3ª)","uolo":"volo, volui – (irr.)","uolo2":"volo, volavi, volatum (1ª)","reor":"reor, ratus sum (2ª)","loquor":"loquor, locutus sum (3ª)","sequor":"sequor, secutus sum (3ª)"};
 for(const [key,head] of Object.entries(expected))assert.equal(render(resolve(key)).text,head,key);
});
test('unknowns and undecided defective citation layout cannot be printed as absent',()=>{
 for(const key of ["memini","commemini","rememini","odi","licet","piget","oporteo","luceo","sapio","abhorreo","commico","foetido","praeculco"])assert.equal(render(resolve(key)),null,key);
 assert.equal(resolve('memini').parts.present.state,'absent');
 assert.equal(resolve('memini').parts.perfect.state,'verified');
 assert.equal(resolve('luceo').parts.perfect.state,'verified');
 assert.equal(resolve('luceo').parts.supine.state,'unknown');
 assert.equal(resolve('commico').parts.perfect.state,'unknown');
});
test('reviewed records are identity-bound and the formatter never mutates the input',()=>{
 const row=lookup.get('uolo2');assert.throws(()=>resolveVerbalParadigm({...row,uid:row.uid+1},reviewed));
 const p=resolve('sum'),copy=JSON.stringify(p);
 const out=render(p);assert.equal(JSON.stringify(p),copy);
 assert.deepEqual(out.runs,[{text:'sum',italic:true},{text:', ',italic:false},{text:'fui',italic:true},{text:' –',italic:false},{text:' (irr.)',italic:false}]);
 assert.equal(render(resolve('audeo')).runs.filter(r=>r.italic).map(r=>r.text).join('|'),'audeo|ausus sum');
 for(const mode of ['ninguna','modelo','largas','todas'])assert.ok(formatVerbalParadigm(resolve('praesum'),w=>X.qty(w,mode)));
});

test('PAU priority manual review respects Gaffiot ordering, homographs and corrections',()=>{
 const expected={"peto":"peto, petivi, petitum (3ª)","dico2":"dico, dixi, dictum (3ª)","redeo":"redeo, redii, reditum (irr.)","uinco":"vinco, vici, victum (3ª)","sustineo":"sustineo, sustinui, sustentum (2ª)","infero":"infero, intuli, illatum (irr.)","occido":"occido, occidi, occisum (3ª)","occido2":"occido, occidi, occasum (3ª)","paro":"paro, paravi, paratum (1ª)","transeo":"transeo, transii, transitum (irr.)","dimico":"dimico, dimicavi, dimicatum (1ª)","oppugno":"oppugno, oppugnavi, oppugnatum (1ª)","pereo":"pereo, perii, peritum (irr.)","appello2":"appello, appellavi, appellatum (1ª)","educo2":"educo, eduxi, eductum (3ª)","trado":"trado, tradidi, traditum (3ª)","inuito":"invito, invitavi, invitatum (1ª)","nanciscor":"nanciscor, nactus sum (3ª)","confero":"confero, contuli, collatum (irr.)","reperio":"reperio, repperi, repertum (4ª)","uerto":"verto, verti, versum (3ª)","prosum":"prosum, profui – (irr.)","adeo":"adeo, adii, aditum (irr.)","exeo":"exeo, exii, exitum (irr.)","quaero":"quaero, quaesivi, quaesitum (3ª)","tango":"tango, tetigi, tactum (3ª)","comparo":"comparo, comparavi, comparatum (1ª)","defero":"defero, detuli, delatum (irr.)","moror":"moror, moratus sum (1ª)","munio":"munio, munivi, munitum (4ª)","regno":"regno, regnavi, regnatum (1ª)","traduco":"traduco, traduxi, traductum (3ª)","sitio":"sitio, sitivi, sititum (4ª)"};
 for(const [key,head] of Object.entries(expected))assert.equal(render(resolve(key)).text,head,key);
 for(const key of ["resto","calleo","congruo","niteo","puteo","fugio","posco","incolo"]){assert.equal(resolve(key).parts.supine.state,'unknown',key);assert.equal(render(resolve(key)),null,key);}
 assert.notEqual(resolve('occido').gaffiotId,resolve('occido2').gaffiotId);
 assert.equal(resolve('sitio').parts.supine.evidence,'gaffiot-manual-correction');
});

test('Second PAU manual review: exact principal parts, Gaffiot ordering and unresolved omissions',()=>{
 const expected={"habeo":"habeo, habui, habitum (2ª)","interficio":"interficio, interfeci, interfectum (mx.)","uideo":"video, vidi, visum (2ª)","gero":"gero, gessi, gestum (3ª)","pugno":"pugno, pugnavi, pugnatum (1ª)","constituo":"constituo, constitui, constitutum (3ª)","duco":"duco, duxi, ductum (3ª)","iubeo":"jubeo, jussi, jussum (2ª)","relinquo":"relinquo, reliqui, relictum (3ª)","recipio":"recipio, recepi, receptum (mx.)","accipio":"accipio, accepi, acceptum (mx.)","ago":"ago, egi, actum (3ª)","peruenio":"pervenio, perveni, perventum (4ª)","pono":"pono, posui, positum (3ª)","impero":"impero, imperavi, imperatum (1ª)","moueo":"moveo, movi, motum (2ª)","contendo":"contendo, contendi, contentum (3ª)","uenio":"venio, veni, ventum (4ª)","accedo":"accedo, accessi, accessum (3ª)","conficio":"conficio, confeci, confectum (mx.)","cognosco":"cognosco, cognovi, cognitum (3ª)","conuenio":"convenio, conveni, conventum (4ª)","puto":"puto, putavi, putatum (1ª)","reduco":"reduco, reduxi, reductum (3ª)","succedo":"succedo, successi, successum (3ª)","teneo":"teneo, tenui, tentum (2ª)","supero":"supero, superavi, superatum (1ª)","uoco":"voco, vocavi, vocatum (1ª)","neco":"neco, necavi, necatum (1ª)","uiuo":"vivo, vixi, victum (3ª)","committo":"committo, commisi, commissum (3ª)","instituo":"instituo, institui, institutum (3ª)","dimitto":"dimitto, dimisi, dimissum (3ª)","inuenio":"invenio, inveni, inventum (4ª)","nuntio":"nuntio, nuntiavi, nuntiatum (1ª)","expello":"expello, expuli, expulsum (3ª)","prohibeo":"prohibeo, prohibui, prohibitum (2ª)","subigo":"subigo, subegi, subactum (3ª)","respondeo":"respondeo, respondi, responsum (2ª)","suscipio":"suscipio, suscepi, susceptum (mx.)","defendo":"defendo, defendi, defensum (3ª)","lego":"lego, legi, lectum (3ª)","colo":"colo, colui, cultum (3ª)","disco":"disco, didici, discitum (3ª)","differo":"differo, distuli, dilatum (irr.)","muto":"muto, mutavi, mutatum (1ª)","offero":"offero, obtuli, oblatum (irr.)","tendo":"tendo, tetendi, tentum (3ª)","desum":"desum, defui – (irr.)","insequor":"insequor, insecutus sum (3ª)","occurro":"occurro, occurri, occursum (3ª)","transfero":"transfero, transtuli, translatum (irr.)","intro":"intro, intravi, intratum (1ª)","subeo":"subeo, subii, subitum (irr.)","egredior":"egredior, egressus sum (mx.)","ostendo":"ostendo, ostendi, ostentum (3ª)","interimo":"interimo, interemi, interemptum (3ª)","persequor":"persequor, persecutus sum (3ª)","pando":"pando, pandi, pansum (3ª)","cedo":"cedo, cessi, cessum (3ª)","augeo":"augeo, auxi, auctum (2ª)","abeo":"abeo, abii, abitum (irr.)","depello":"depello, depuli, depulsum (3ª)"};
 for(const [key,head] of Object.entries(expected))assert.equal(render(resolve(key)).text,head,key);
 for(const key of ["consisto","ardeo","concurro","resisto","iaceo","sto","ceno"]){assert.equal(resolve(key).parts.supine.state,'unknown',key);assert.equal(render(resolve(key)),null,key);}
 assert.equal(resolve('colo').parts.perfect.form,'cŏlŭī');
 assert.equal(resolve('pando').parts.supine.evidence,'gaffiot-manual-correction');
 assert.equal(resolve('disco').parts.supine.evidence,'gaffiot-manual-correction');
});

test('Third PAU manual review: exact principal parts, alternatives and distinct homographs',()=>{
 const expected={"nomino":"nomino, nominavi, nominatum (1ª)","expugno":"expugno, expugnavi, expugnatum (1ª)","rogo":"rogo, rogavi, rogatum (1ª)","rapio":"rapio, rapui, raptum (mx.)","fugo":"fugo, fugavi, fugatum (1ª)","instruo":"instruo, instruxi, instructum (3ª)","hiemo":"hiemo, hiemavi, hiematum (1ª)","triumpho":"triumpho, triumphavi, triumphatum (1ª)","seruo":"servo, servavi, servatum (1ª)","sedeo":"sedeo, sedi, sessum (2ª)","adduco":"adduco, adduxi, adductum (3ª)","traho":"traho, traxi, tractum (3ª)","amitto":"amitto, amisi, amissum (3ª)","reficio":"reficio, refeci, refectum (mx.)","creo":"creo, creavi, creatum (1ª)","impono":"impono, imposui, impositum (3ª)","procedo":"procedo, processi, processum (3ª)","recedo":"recedo, recessi, recessum (3ª)","cogo":"cogo, coegi, coactum (3ª)","incendo":"incendo, incendi, incensum (3ª)","ualeo":"valeo, valui, valitum (2ª)","occupo":"occupo, occupavi, occupatum (1ª)","aedifico":"aedifico, aedificavi, aedificatum (1ª)","contineo":"contineo, continui, contentum (2ª)","deduco":"deduco, deduxi, deductum (3ª)","uasto":"vasto, vastavi, vastatum (1ª)","animaduerto":"animadverto, animadverti, animadversum (3ª)","uagor":"vagor, vagatus sum (1ª)","exerceo":"exerceo, exercui, exercitum (2ª)","deleo":"deleo, delevi, deletum (2ª)","consumo":"consumo, consumpsi, consumptum (3ª)","iuuo":"juvo, juvi, jutum (1ª)","reparo":"reparo, reparavi, reparatum (1ª)","subsequor":"subsequor, subsecutus sum (3ª)","perdo":"perdo, perdidi, perditum (3ª)","concito":"concito, concitavi, concitatum (1ª)","discedo":"discedo, discessi, discessum (3ª)","libero":"libero, liberavi, liberatum (1ª)","premo":"premo, pressi, pressum (3ª)","addo":"addo, addidi, additum (3ª)","adfero":"adfero, adtuli, adlatum (irr.)","certo":"certo, certavi, certatum (1ª)","deligo2":"deligo, delegi, delectum (3ª)","deligo":"deligo, deligavi, deligatum (1ª)","pario":"pario, peperi, partum (mx.)","alo":"alo, alui, altum (3ª)","orior":"orior, ortus sum (4ª)","mereo":"mereo, merui, meritum (2ª)","fallo":"fallo, fefelli, falsum (3ª)","intereo":"intereo, interii, interitum (irr.)","praesto":"praesto, praestiti, praestatum (1ª)","sepelio":"sepelio, sepelivi, sepultum (4ª)","prosequor":"prosequor, prosecutus sum (3ª)"};
 for(const [key,head] of Object.entries(expected))assert.equal(render(resolve(key)).text,head,key);
 for(const key of ["confugio"]){assert.equal(resolve(key).parts.supine.state,'unknown',key);assert.equal(render(resolve(key)),null,key);}
 assert.notEqual(resolve('deligo').gaffiotId,resolve('deligo2').gaffiotId);
 assert.equal(resolve('alo').parts.supine.form,'āltŭm');
});
