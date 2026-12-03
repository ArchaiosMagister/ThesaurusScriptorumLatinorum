import test from 'node:test';
import assert from 'node:assert/strict';
import {projectAuditedTags,projectR29OfficialWitness,isExactAuditedWitness} from '../scripts/ratified-bank.js';
test('los subrayados históricos no vuelven a introducir etiquetas antiguas en R29',()=>{
 const old={id:'a',latin:'Roma est.',tagIds:['gram.old','custom.own'],grammaticalSpans:[{tagIds:['gram.old']},{tagIds:['gram.ratified.obsolete','custom.span']}]};
 const canonical={id:'a',latin:old.latin,tagIds:['gram.ratified.new']};
 const before=structuredClone(old);
 const view=projectAuditedTags(old,canonical);
 assert.deepEqual(view.tagIds,['custom.own','gram.ratified.new']);
 assert.deepEqual(view.grammaticalSpans,[{tagIds:['custom.span']}]);
 assert.deepEqual(old,before);
 const changed={...old,latin:'Roma fuit.'};
 assert.equal(isExactAuditedWitness({texts:new Map([['a',canonical]])},changed),false);
 assert.equal(isExactAuditedWitness({texts:new Map([['a',canonical]])},old),true);
 assert.deepEqual(projectAuditedTags(changed,canonical).grammaticalSpans,[{tagIds:['gram.old']},{tagIds:['custom.span']}]);
});
test('la ficha PAU de latín idéntico muestra metadatos ratificados sin modificar datos locales',async()=>{
 const old={id:'a',latin:'Roma est.',title:'Antiguo',source:{author:'Cicerón',work:'In VerremII'},notes:'Nota local',selectividad:{year:2025,hecho:true}};
 const canonical={...old,title:'Ratificado',source:{author:'Cicerón',work:'In Verrem II'},selectividad:{year:2025,session:'Ordinaria'},notes:undefined};
 const before=structuredClone(old);
 const result=await projectR29OfficialWitness(old,canonical);
 assert.equal(result.title,'Ratificado');
 assert.equal(result.source.work,'In Verrem II');
 assert.equal(result.notes,'Nota local');
 assert.deepEqual(result.selectividad,{year:2025,session:'Ordinaria',hecho:true});
 assert.deepEqual(old,before);
});
