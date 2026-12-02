import test from 'node:test';
import assert from 'node:assert/strict';
import { openLocalDatabase } from '../app/recovery-history.js';

test('R9 · las aperturas bloqueadas se notifican y no dejan conexiones tardías abiertas', async () => {
  const request = {};
  const factory = { open: () => request };
  let closed = 0, aborted = 0, upgraded = 0;
  const pending = openLocalDatabase('test', () => { upgraded++; }, 'Otra pestaña bloquea la copia.', factory);
  request.onblocked();
  await assert.rejects(pending, /Otra pestaña bloquea/);
  request.transaction = {abort() { aborted++; }};
  request.onupgradeneeded();
  assert.equal(aborted, 1);
  assert.equal(upgraded, 0);
  request.result = {close() { closed++; }};
  request.onsuccess();
  assert.equal(closed, 1);
});

test('R9 · las conexiones normales se cierran si otra pestaña solicita cambiar de versión', async () => {
  const request = {}; let closed = 0, upgraded = 0;
  const db = { close() { closed++; } };
  const pending = openLocalDatabase('test', target => { assert.equal(target, db); upgraded++; }, 'bloqueado', {open: () => request});
  request.result = db;
  request.onupgradeneeded(); request.onsuccess();
  assert.equal(await pending, db); assert.equal(upgraded, 1);
  db.onversionchange(); assert.equal(closed, 1);
});
