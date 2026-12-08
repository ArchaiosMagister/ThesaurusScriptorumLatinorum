import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mergeAuto} from '../../scripts/scrinium-lexico/apply-auto-verbs.mjs';
const manual=Buffer.from(JSON.stringify({records:{}}));
const records=[{key:'amo',model:'amo',uid:3,line:3,head:'ămō',source:['amo','amo','','',''],flags:[],forms:{121:['ămō̆'],139:['ămāvī'],265:['ămātŭm']}}];
const registry={schema:'scrinium-auto-verbs-v1',ruleVersion:1,manualSha256:createHash('sha256').update(manual).digest('hex'),rows:[['amo','amo',3,3,1,'1ª','active','ămō̆','ămāvī','ămātŭm','all-four','n1']]};
test('automatic registry merges identity-bound exact motor forms',()=>{
 const p=mergeAuto(records,manual,registry)[0];
 assert.equal(p.reviewMethod,'automatic');assert.equal(p.parts.perfect.form,'ămāvī');
});
test('refuse stale, duplicate, malformed and invented forms',()=>{
 const alter=fn=>{const r=structuredClone(registry);fn(r);assert.throws(()=>mergeAuto(records,manual,r));};
 alter(r=>r.manualSha256='bad');alter(r=>r.rows.push(r.rows[0]));alter(r=>r.rows[0][3]=4);
 alter(r=>r.rows[0][8]='amui');alter(r=>r.rows[0][9]=null);alter(r=>r.rows[0][11]=null);
 alter(r=>r.rows[0][6]='perfect-only');alter(r=>r.rows[0][5]='2ª');
});
