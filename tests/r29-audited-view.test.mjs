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

test('la datación consular se añade solo a la vista del testimonio PAU cotejado', () => {
  const latin = 'C. Duillio et Cn. Cornelio Asina consulibus in mari dimicaverunt.';
  const id = 'pau.cv.2023.julio.b';
  const date = 'gram.ablativo.absoluto.datacion';
  const source = { id, latin, tagIds: ['gram.ratified.aa'], bankProvenance: 'selectividad' };
  const stored = { id, latin, tagIds: ['custom.lectura'] };
  assert.deepEqual(projectAuditedTags(stored, source).tagIds, ['custom.lectura', 'gram.ratified.aa', date]);
  assert.deepEqual(stored.tagIds, ['custom.lectura']);
  assert.deepEqual(source.tagIds, ['gram.ratified.aa']);
  assert.ok(!projectAuditedTags({ ...stored, id: 'doc.otra-version' }, source).tagIds.includes(date));
  assert.ok(!projectAuditedTags({ ...stored, latin: latin + ' Deinde.' }, source).tagIds.includes(date));
  const otherLatin = 'Cornelius Cinna, unus ex consulibus, bellum reparavit.';
  const other = { ...source, latin: otherLatin };
  assert.ok(!projectAuditedTags(other, other).tagIds.includes(date));
});
