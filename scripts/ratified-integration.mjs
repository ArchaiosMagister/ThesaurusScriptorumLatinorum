import { requiredPatch } from './required-patch.mjs';

export function integrateRatifiedJournal(source) {
  const label = 'Diario de migración ratificada';
  const edit = (old, value) => { source = requiredPatch(source, old, value, label); };
  edit('                    const mr = m.map(metaRow);',
    "                    const mr = m.filter(row => row.key !== 'migration-ratified-v1').map(metaRow);");
  edit('    async saveCorpus(corpus, expectedRevision) {', `    async readRatifiedSeed() {
        return this.transact(['meta'], 'readonly', (tx, finish) => {
            const req = tx.objectStore('meta').get('migration-ratified-v1');
            req.onsuccess = () => finish(req.result?.value);
        });
    }
    async saveCorpus(corpus, expectedRevision, ratifiedChange) {`);
  const start = source.indexOf('    async saveCorpus(corpus, expectedRevision, ratifiedChange) {');
  const end = source.indexOf('\n    }', start) + 6;
  let method = source.slice(start, end);
  const patch = (a, b) => { method = requiredPatch(method, a, b, label); };
  patch('            let pending = 2;', `            const migration = ratifiedChange ? tx.objectStore('meta').get('migration-ratified-v1') : undefined;
            let pending = migration ? 3 : 2;`);
  patch('                    const ep = epoch(er.result);', `                    const ep = epoch(er.result);
                    if (migration && (JSON.stringify(migration.result?.value) !== JSON.stringify(ratifiedChange.previous) ||
                        (ratifiedChange.expectedWorkspaceRevision !== undefined && ratifiedChange.expectedWorkspaceRevision !== ep))) {
                        throw new WorkspaceConflictError(expectedRevision, previous);
                    }`);
  patch("                    tx.objectStore('corpus').put(next);", `                    if (migration) tx.objectStore('meta').put({ key: 'migration-ratified-v1', value: ratifiedChange.journal });
                    tx.objectStore('corpus').put(next);`);
  patch('            er.onsuccess = ready;', '            er.onsuccess = ready;\n            if (migration) migration.onsuccess = ready;');
  return source.slice(0, start) + method + source.slice(end);
}
