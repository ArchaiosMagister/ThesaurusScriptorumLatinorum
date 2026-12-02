import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
const compiled = process.env.THESAURUS_ENTRY_COMPILED;
test('quarterly entry retries failed bank incorporation without a separate step', {skip: !compiled}, async () => {
  const source = await readFile(compiled, 'utf8');
  const start = source.indexOf('function quarterlyEntry('), end = source.indexOf('\nfunction renderHome()', start);
  assert.ok(start >= 0 && end > start);
  assert.match(source, /actions\.append\(quarterlyEntry\(true\)\)/);
  assert.match(source, /if \(!administration\) bankActions\.append\(quarterlyEntry\(\)\)/);
  const notices = [], opened = []; let active = false, loads = 0, attempts = 0, fail = true;
  const context = vm.createContext({
    button: (text, click, css) => ({text, click, css, disabled: false}),
    M: {toast: (...args) => notices.push(args)},
    ratifiedRelease: undefined, ratifiedJournal: undefined,
    workspace: {readRatifiedSeed: async () => ({active})},
    writeSource: fn => fn(), reload: async () => { loads++; },
    activateRatified: async () => { attempts++; if (fail) throw Error('Load failed'); active = true; context.ratifiedJournal = {active}; context.ratifiedRelease = {data:{}}; },
    bindLocalRatifiedTexts: () => ({}), corpus: {texts: []}, notebooks: [],
    showRatifiedPlanner: args => opened.push(args)
  });
  vm.runInContext(source.slice(start, end), context);
  const entry = vm.runInContext('quarterlyEntry(true)', context);
  await entry.click(); assert.equal(attempts, 1); assert.equal(opened.length, 0); assert.match(notices.at(-1)[0], /Load failed/); assert.equal(entry.disabled, false);
  fail = false; await entry.click(); assert.equal(attempts, 2); assert.equal(opened.length, 1); assert.equal(loads, 1);
  await entry.click(); assert.equal(attempts, 2); assert.equal(opened.length, 2); assert.equal(loads, 2);
  active = false; await entry.click(); assert.equal(attempts, 3); assert.equal(opened.length, 3);
  assert.equal(entry.css, 'hbtn primary'); assert.equal(vm.runInContext('quarterlyEntry()', context).css, 'hbtn');
});
