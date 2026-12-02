// Native Playwright identities, independent of JSON reporter path formatting.
export function identities(suite) {
  return suite.allTests().map(test => {
    if (typeof test.id !== 'string' || !test.id) throw Error('Prueba sin identificador nativo');
    return test.id;
  });
}
export default class InventoryReporter {
  printsToStdio() { return true; }
  onBegin(_config, suite) {
    console.log('WEBKIT_INVENTORY=' + JSON.stringify(identities(suite)));
  }
}
