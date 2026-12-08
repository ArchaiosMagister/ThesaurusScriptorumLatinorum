import assert from 'node:assert/strict';
import test from 'node:test';
import { createTransientStatus } from '../app/shell-ui.js';
import { integrateScreenNotices, integrateDialogEscape, integrateDialogFocus } from '../scripts/screen-notice.mjs';
import { readFile } from 'node:fs/promises';

test('los avisos se eliminan al expirar y no borran un aviso posterior', () => {
  const node = { textContent: '', hidden: true };
  const callbacks = [];
  const cancelled = [];
  const set = createTransientStatus(node, {
    schedule(fn, delay) { callbacks.push({fn,delay}); return callbacks.length; },
    cancel(id) { cancelled.push(id); }
  });
  set('Actualizando', {pending:true});
  assert.equal(callbacks[0].delay,180000);
  set('Actualizado');
  assert.equal(callbacks[1].delay,8000);
  assert.deepEqual(cancelled,[1]);
  callbacks[0].fn();
  assert.equal(node.textContent,'Actualizado');
  callbacks[1].fn();
  assert.equal(node.hidden,true);
  assert.equal(node.textContent,'');
  set('Error',{duration:12000});
  set('');
  callbacks[2].fn();
  assert.equal(node.hidden,true);
  set('Otro aviso',{duration:5000});
  assert.equal(callbacks[3].delay,5000);
  node.textContent='Nuevo aviso externo';
  callbacks[3].fn();
  assert.equal(node.textContent,'Nuevo aviso externo');
  assert.equal(node.hidden,false);
});

test('el adaptador de avisos conserva el resto de util.js de los dos módulos originales', async () => {
  for (const name of ['vendor/examinator/js/util.js','vendor/cuaderno/reference/examinator2/js/util.js']) {
    const original = await readFile(new URL('../'+name,import.meta.url),'utf8');
    const adapted = integrateScreenNotices(original);
    assert.ok(adapted.includes('atl-toast-rail'));
    assert.ok(adapted.includes('atl-toast-inline'));
    assert.ok(adapted.includes('ms || 2600'));
    const before = original.slice(0,original.indexOf('M.toast = function'));
    const after = original.slice(original.indexOf('M.modal = function'));
    assert.ok(adapted.startsWith(before));
    assert.ok(adapted.endsWith(after));
    assert.throws(() => integrateScreenNotices(adapted), /Avisos de pantalla/);
    new Function(adapted);
  }
});


test('la adaptación de Escape solo instala un manejador de captura con retirada simétrica en ambos módulos', async () => {
  for (const name of ['vendor/examinator/js/util.js','vendor/cuaderno/reference/examinator2/js/util.js']) {
    const original = await readFile(new URL('../'+name,import.meta.url),'utf8');
    const adapted = integrateDialogEscape(integrateScreenNotices(original));
    assert.ok(adapted.includes("atlVisible('.modal-bg') !== bg"));
    assert.ok(adapted.includes("document.addEventListener('keydown', onKey, true);"));
    assert.ok(adapted.includes("document.removeEventListener('keydown', onKey, true);"));
    assert.ok(adapted.includes('e.stopImmediatePropagation()'));
    assert.ok(!adapted.includes("if (e.key === 'Escape') close();"));
    assert.throws(() => integrateDialogEscape(adapted), /Escape en la ventana superior/);
    new Function(adapted);
  }
});


test('la gestión del foco se integra en ambos util.js y conserva el cierre protegido',async()=>{
  for (const name of ['vendor/examinator/js/util.js','vendor/cuaderno/reference/examinator2/js/util.js']) {
    const original=await readFile(new URL('../'+name,import.meta.url),'utf8');
    const adapted=integrateDialogFocus(integrateDialogEscape(integrateScreenNotices(original)));
    assert.ok(adapted.includes('opts.beforeClose && !opts.beforeClose()'));
    for(const [event,listener] of [['keydown','onTab'],['focusin','onFocus']]){
      assert.ok(adapted.includes("document.addEventListener('"+event+"', "+listener+", true);"));
      assert.ok(adapted.includes("document.removeEventListener('"+event+"', "+listener+", true);"));
    }
    assert.throws(()=>integrateDialogFocus(adapted),/Foco y cierre protegido/);
    new Function(adapted);
  }
});
