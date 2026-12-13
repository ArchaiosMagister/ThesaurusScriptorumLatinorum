import test from 'node:test';
import assert from 'node:assert/strict';
import { comparePassages } from '../app/passage-comparison.js';
test('la comparación conserva literalmente grafías, puntuación, saltos y espacios',()=>{
 const a='Cæsar  uenit.\nRoma est.',b='Caesar venit; Roma est.';
 const diff=comparePassages(a,b);
 assert.equal(diff.left.map(r=>r.text).join(''),a);
 assert.equal(diff.right.map(r=>r.text).join(''),b);
 assert.equal(diff.identical,false);
 assert.equal(diff.detailed,true);
 assert.deepEqual(diff.words,[4,4]);
 assert.ok(diff.left.some(r=>r.changed&&r.text.includes('Cæsar')));
 assert.ok(diff.right.some(r=>r.changed&&r.text.includes('Caesar')));
 assert.deepEqual(comparePassages(a,a).left,[{text:a,changed:false}]);
});
test('la comparación acota el coste sin omitir texto y distingue adiciones y omisiones',()=>{
 const a='a '.repeat(1600),b='b '.repeat(1600),long=comparePassages(a,b);
 assert.equal(long.detailed,false);
 assert.equal(long.left.map(r=>r.text).join(''),a);
 assert.equal(long.right.map(r=>r.text).join(''),b);
 for(const [x,y] of [['','Roma est.'],['Roma est.',''],['Roma est.','Roma non est.'],['a b a','b a b'],['a\u0304','ā']]){
   const diff=comparePassages(x,y);
   assert.equal(diff.left.map(r=>r.text).join(''),x);
   assert.equal(diff.right.map(r=>r.text).join(''),y);
   assert.equal(diff.identical,false);
 }
});
