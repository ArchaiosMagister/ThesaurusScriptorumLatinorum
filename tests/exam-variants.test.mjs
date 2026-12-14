import test from 'node:test';
import assert from 'node:assert/strict';
import { createExamVariant } from '../app/exam-variants.js';
const date='2026-12-13';
const original={titulo:'A',texto:'Caesar venit.',textAnalyzed:'Caesar venit.',tokens:[],subr:[],
  prev:[{txt:'venit',n:3,i:1,lplain:'venio',rows:[2]},{txt:'manual',n:2}],
  evol:[{w:'uenit',g:''},{w:'noctem',g:''}],pref:['anteponer'],latin:['in situ'],
  atlQuestionAnchors:[{kind:'evol',index:0,value:'uenit',anchor:{startUtf16:7,endUtf16:12,exact:'venit'}}],
  atlBankSource:{id:'pau.a',updatedAt:date},atlSyntax:{startUtf16:0,endUtf16:6,exact:'Caesar'},
  scriniumLexical:[{test:'A'}],fuente:'Palatino Linotype',tamano:10.5,documento:'final',asig:'Latín II',
  textoB:{titulo:'B',texto:'Roma ardet.',textAnalyzed:'Roma ardet.',tokens:[],subr:[],qty:'modelo',vocMode:'elegir',prev:[],
    atlBankSource:{id:'personal.b',updatedAt:date},atlSyntax:{startUtf16:0,endUtf16:4,exact:'Roma'},
    vocabItems:[{manual:true,head:'Roma',trad:'Roma',on:true}]},
  literatura:{texto:'Liber.',traduccion:'Libro'},atlArchiveId:'original',atlArchiveRevision:'1d79c676-202b-4dd4-a335-adef9c4901b0'};
test('variantes de ambos textos o solo A son independientes y conservan sus ejercicios',()=>{
 const before=JSON.stringify(original);
 const both=createExamVariant(original,{},'both');
 assert.deepEqual(both.textoB,original.textoB);
 assert.deepEqual(both.prev,original.prev);
 assert.deepEqual(both.literatura,original.literatura);
 assert.equal(both.atlArchiveRevision,undefined);
 const a=createExamVariant(original,{passages:'a',literature:false},'a');
 assert.equal(a.textoB,undefined);assert.equal(a.literatura.texto,'');
 assert.deepEqual(a.atlQuestionAnchors,original.atlQuestionAnchors);
 a.prev[0].txt='cambio';
 assert.equal(JSON.stringify(original),before);
 assert.throws(()=>createExamVariant(original,{},'original'));
 assert.throws(()=>createExamVariant({...original,textoB:undefined},{passages:'b'},'b'));
});
test('promover B conserva su procedencia y análisis y no transfiere anclajes de A',()=>{
 const b=createExamVariant(original,{passages:'b',literature:false},'b');
 assert.equal(b.texto,'Roma ardet.');assert.equal(b.titulo,'B');
 assert.deepEqual(b.atlBankSource,original.textoB.atlBankSource);
 assert.deepEqual(b.atlSyntax,original.textoB.atlSyntax);
 assert.deepEqual(b.vocabItems,original.textoB.vocabItems);
 assert.equal(b.scriniumLexical,undefined);assert.equal(b.atlQuestionAnchors,undefined);
 assert.deepEqual(b.prev,[{txt:'',n:3,rows:[],lplain:''},{txt:'manual',n:2}]);
 assert.deepEqual(b.evol,[{w:'',g:''},{w:'noctem',g:''}]);
 assert.deepEqual(b.pref,original.pref);assert.equal(b.tamano,10.5);
 assert.equal(b.documento,'final');assert.equal(b.textoB,undefined);
 const own={...original,textoB:{...original.textoB,atlPauLexical:true,prev:[{txt:'ardet',n:3}],
   evol:[{w:'romam',g:''}],pref:['releer'],latin:['in situ']}};
 const independent=createExamVariant(own,{passages:'b'},'independent');
 assert.deepEqual(independent.prev,own.textoB.prev);
 assert.deepEqual(independent.evol,own.textoB.evol);
 const aPau=createExamVariant({...original,atlPauLexical:true},{passages:'b'},'b-pau');
 assert.deepEqual(aPau.pref,['']);assert.deepEqual(aPau.evol,[{w:'',g:''},{w:'',g:''}]);
});
