import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseGaffiotMarkup, appendGaffiotMarkup } from '../../scripts/scrinium-lexico/gaffiot.mjs';

const text = value => ({ type: 'text', value });
const command = (name, ...children) => ({ type: 'command', name, children });

test('Gaffiot conserva el contenido y la jerarquía del marcado TeX', () => {
  const source = '\\gen{f.}, \\lat{prima luce} \\aut{Cic.} \\oeuv{Att.} \\refch{1, 2}\\par\\rub{I} \\pp{1} \\qq{a)} \\gras{sens} || \\cl{a Cæsare redire}';
  assert.deepEqual(parseGaffiotMarkup(source), [
    command('gen', text('f.')), text(', '),
    command('lat', text('prima luce')), text(' '),
    command('aut', text('Cic.')), text(' '),
    command('oeuv', text('Att.')), text(' '),
    command('refch', text('1, 2')), { type: 'break' },
    command('rub', text('I')), text(' '),
    command('pp', text('1')), text(' '),
    command('qq', text('a)')), text(' '),
    command('gras', text('sens')), text(' '), { type: 'separator' }, text(' '),
    command('cl', text('a Cæsare redire')),
  ]);
});

test('Marcado anidado, cantidades, griego, referencias y caracteres de TeX', () => {
  const source = '\\etymgr{(\\grec{λόγος}),} \\lat{L.~Cæsar} \\up{2} \\ital{d.} \\{x\\}';
  assert.deepEqual(parseGaffiotMarkup(source), [
    command('etymgr', text('('), command('grec', text('λόγος')), text('),')),
    text(' '), command('lat', text('L.\u00a0Cæsar')), text(' '),
    command('up', text('2')), text(' '), command('ital', text('d.')), text(' {x}'),
  ]);
  assert.deepEqual(parseGaffiotMarkup('\\F arch.\\break\\nouvelle{a {b} c}'), [
    { type: 'marker', value: 'F' }, text(' arch.'), { type: 'break' },
    command('nouvelle', text('a '), text('{'), text('b'), text('}'), text(' c')),
  ]);
});

test('Las marcas sin argumento y las entradas mal formadas no pierden información', () => {
  for (const raw of ['\\inconnue texte', 'mot \\lat{inachevé', '\\lat{'+ '{'.repeat(100)+'x'+'}'.repeat(100)+'}']) {
    assert.deepEqual(parseGaffiotMarkup(raw), [text(raw)]);
  }
  assert.deepEqual(parseGaffiotMarkup('suivant'), [text('suivant')]);
});

// DOM seam: every node is allocated from a closed list of element types; even
// strings resembling HTML must enter only through createTextNode/textContent.
function fakeDocument() {
  const doc = {};
  function node(name, value = '') {
    return {
      ownerDocument: doc, nodeName: name.toUpperCase(), nodeType: name === '#text' ? 3 : 1,
      textContent: value, children: [],
      append(child) { child.parent = this; this.children.push(child); },
      get lastChild() { return this.children.at(-1); },
      get previousSibling() { return this.parent?.children[this.parent.children.indexOf(this) - 1]; },
      remove() { this.parent.children.splice(this.parent.children.indexOf(this), 1); },
    };
  }
  doc.createElement = name => node(name);
  doc.createTextNode = value => node('#text', value);
  return doc;
}

test('El renderizado crea cursiva, negrita, superíndices y referencias sin interpretar HTML', () => {
  const doc = fakeDocument();
  const root = doc.createElement('div');
  appendGaffiotMarkup(root, '\\gras{sens} \\lat{amāre}\\par\\rub{I} \\grec{λόγος}\\up{2} \\gen{m.} \\future{<img src=x>}');
  const elements = root.children.filter(node => node.nodeType === 1);
  assert.deepEqual(elements.map(node => node.nodeName), ['STRONG', 'I', 'BR', 'STRONG', 'SPAN', 'SUP', 'SPAN', 'SPAN']);
  assert.equal(elements[1].lang, 'la');
  assert.equal(elements[4].lang, 'el');
  assert.equal(elements[6].className, 'scrinium-gaffiot-gen');
  assert.equal(elements[7].children[0].nodeName, '#TEXT');
  assert.equal(elements[7].children[0].textContent, '<img src=x>');
  assert.equal(elements[7].title, 'Marca editorial: \\future');
});


test('La paginación de la edición impresa no se muestra como comandos y las secciones conservan §', () => {
  const doc = fakeDocument();
  const root = doc.createElement('div');
  appendGaffiotMarkup(root, '\\S{} 2 \\S 3 \\douzerm\\endtriplecolumns\\vfill\\eject\\begintriplecolumns\\latp{amo \\refch{1}}');
  const elements = root.children.filter(node => node.nodeType === 1);
  assert.deepEqual(elements.map(node => node.nodeName), ['SPAN', 'I']);
  assert.equal(elements[0].children[0].textContent, '§');
  assert.equal(root.children[1].textContent, ' 2 § 3 ');
  assert.equal(elements[1].lang, 'la');
  assert.equal(elements[1].children[1].className, 'scrinium-gaffiot-refch');
});
