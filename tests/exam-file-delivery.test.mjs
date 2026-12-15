import test from 'node:test';
import assert from 'node:assert/strict';
import { Script } from 'node:vm';
import { readFile } from 'node:fs/promises';
import { offerExamFile, isAppleMobile, integrateExamFileAndPdf } from '../scripts/exam-exports.mjs';

function harness(support, share = () => Promise.resolve()) {
  const urls = new Map(), revoked = [], calls = [], notices = [], timers = [];
  let dialog;
  const env = {
    document: { createElement: tag => ({ tag, children: [], appendChild(el) { this.children.push(el); } }) },
    navigator: { canShare: ({files}) => support(files[0]), share: args => { calls.push(args); return share(args); } },
    URL: { createObjectURL(blob) { const url = 'blob:' + urls.size; urls.set(url,blob); return url; },
      revokeObjectURL(url) { revoked.push(url); } },
    Blob, File,
    M: { modal(title,body,actions,options) { dialog = { title,body,actions,options }; },
      toast(message) { notices.push(message); } },
    setTimeout(work, delay) { timers.push({work,delay}); }
  };
  return {env,urls,revoked,calls,notices,timers,get dialog(){return dialog;}};
}

test('iPad desktop-mode UA and standalone are detected without misclassifying Mac', () => {
  assert.equal(isAppleMobile({ userAgent:'Mozilla iPhone' }),true);
  assert.equal(isAppleMobile({ platform:'MacIntel',maxTouchPoints:5 }),true);
  assert.equal(isAppleMobile({ standalone:true }),true);
  assert.equal(isAppleMobile({ platform:'MacIntel',maxTouchPoints:0 }),false);
  assert.equal(isAppleMobile({ userAgent:'Android',maxTouchPoints:5 }),false);
});

test('both filenames contain the original bytes and rejected .examen share leaves JSON available', async () => {
  const h = harness(file=>file.name.endsWith('.json'));
  const data = JSON.stringify({examinator:1,texto:'Cæsar venit.',atlArchiveId:'id',atlArchiveRevision:'rev'});
  assert.deepEqual(offerExamFile('Examen.examen',data,h.env),{prepared:true,filename:'Examen.examen'});
  assert.deepEqual(h.dialog.body.children.slice(1).map(p=>p.children[0].download),['Examen.examen','Examen.json']);
  for(const blob of h.urls.values()) assert.equal(await blob.text(),data);
  assert.deepEqual(h.dialog.actions.map(a=>a.label),['Compartir .json','Cerrar']);
  assert.equal(h.dialog.actions[0].onclick(),false);
  assert.equal(h.calls.length,1); // Called during the user gesture, before any await.
  assert.equal(h.calls[0].files[0].name,'Examen.json');
  assert.equal(await h.calls[0].files[0].text(),data);
  assert.deepEqual(h.notices,[]);
  h.dialog.options.onClose();
  assert.deepEqual(h.revoked,[]);
  assert.equal(h.timers[0].delay,15*60*1000);
  h.timers[0].work();
  assert.deepEqual(h.revoked,['blob:0','blob:1']);
});

test('cancellation is silent; errors keep the dialog and fallback links usable', async () => {
  let error=Object.assign(new Error('cancelled'),{name:'AbortError'});
  const h=harness(()=>true,()=>Promise.reject(error));
  offerExamFile('A.examen','{}',h.env);
  assert.deepEqual(h.dialog.actions.map(a=>a.label),['Compartir .examen','Compartir .json','Cerrar']);
  assert.equal(h.dialog.actions[0].onclick(),false);
  await Promise.resolve();
  assert.deepEqual(h.notices,[]);
  error=new Error('unsupported');
  assert.equal(h.dialog.actions[0].onclick(),false);
  await Promise.resolve();
  assert.equal(h.notices.length,1);
  assert.match(h.notices[0],/No se pudo compartir/);
  assert.equal(h.dialog.body.children.length,3);
  assert.deepEqual(h.revoked,[]);
});

test('no sharing API or throwing canShare leaves both direct downloads', () => {
  for (const unsupported of [false,true]) {
    const h=harness(()=>{throw Error('unsupported');});
    if (unsupported) delete h.env.navigator.share;
    offerExamFile('B.examen','{}',h.env);
    assert.deepEqual(h.dialog.actions.map(a=>a.label),['Cerrar']);
    assert.equal(h.urls.size,2);
  }
});

test('integration patches the pinned shim exactly once and parses as a classic script', async () => {
  const source=await readFile(new URL('../vendor/examinator/js/shim.js',import.meta.url),'utf8');
  const integrated=integrateExamFileAndPdf(source);
  new Script(integrated);
  assert.match(integrated,/if \(isAppleMobile\(navigator\)\) return offerExamFile\(defaultName, data\)/);
  assert.match(integrated,/return \{ requested: true, filename: defaultName \}/);
});
