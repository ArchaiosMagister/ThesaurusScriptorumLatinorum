import { requiredPatch } from './required-patch.mjs';

// Candidate only: expose the same wizard from the notebook catalogue and bank.
export function integrateQuarterlyEntry(source) {
  const start = source.indexOf('    if (!administration && ratifiedJournal?.active) {\n        const ratifiedButton');
  const anchor = '\n        bankActions.append(ratifiedButton);\n    }';
  const after = source.indexOf(anchor, start);
  const end = after < 0 ? -1 : after + anchor.length;
  if (start < 0 || end < 0) throw Error('No se localiza el acceso trimestral.');
  const old = source.slice(start, end);
  let shared = old.replace('    if (!administration && ratifiedJournal?.active) {\n        const ratifiedButton = button("Programación ratificada", () => showRatifiedPlanner({', `function quarterlyEntry(primary = false) {
    const ratifiedButton = button('Crear cuaderno por trimestres', async () => {
        if (quarterlyOpening || document.querySelector('.quarterly-dialog')) return;
        quarterlyOpening = true;
        ratifiedButton.disabled = true;
        try {
            await writeSource(async () => {
                const currentJournal = await workspace.readRatifiedSeed();
                if (!ratifiedRelease || !ratifiedJournal?.active || !currentJournal?.active ||
                    currentJournal.releaseSha256 !== ratifiedJournal.releaseSha256) {
                    M.toast('Preparando el banco de textos incluido…', 3000);
                    await activateRatified(true);
                    document.body.dataset.scriniumBank = 'ready';
                }
                await reload();
            });
            let usageLookup;
            const refreshUsage = async () => {
                usageLookup = teacherUsageIndex(await loadUsageIndex());
            };
            const reserved = reservationMatcher();
            const grammar = bankStates[bankSection];
            const catalogue = allGrammarTags(corpus);
            const memo = new Map();
            function matches(tag, filter) {
                if (!memo.has(filter)) memo.set(filter, new Map());
                const results = memo.get(filter);
                if (!results.has(tag)) results.set(tag, matchesBankGrammarTag(tag, filter, catalogue));
                return results.get(tag);
            }
            const grammarIds = grammar.tags.length ? new Set(corpus.texts.filter(text =>
                matchesGrammarCriteria(text, bankTagIds(text), grammar, matches,
                    item => auditedReadingSpans(ratifiedRelease.data, item))).map(text => text.id)) : null;
            showRatifiedPlanner({
            grammarIds,`);
  shared = requiredPatch(shared, 'returnFocus: () => ratifiedButton.focus({ preventScroll: true }),', `returnFocus: () => {
                if (ratifiedButton.isConnected && !ratifiedButton.closest('[hidden]')) ratifiedButton.focus({ preventScroll: true });
                else document.getElementById('btnNew')?.focus({ preventScroll: true });
            },`, 'Foco trimestral');
  shared = requiredPatch(shared, '                    render();', `                    render();
                    window.parent.document.getElementById('tab-cuadernos')?.click();`, 'Abrir cuaderno generado');
  shared = requiredPatch(shared, "        }), 'hbtn');\n        bankActions.append(ratifiedButton);\n    }", `            });
        } catch (error) {
            M.toast('No se pudo abrir el creador trimestral. ' + error.message, 11000);
        } finally {
            quarterlyOpening = false;
            ratifiedButton.disabled = false;
        }
    }, primary ? 'hbtn primary' : 'hbtn');
    return ratifiedButton;
}`, 'Acceso trimestral común');
  if (shared === old || !shared.startsWith('function quarterlyEntry(')) throw Error('No se pudo extraer el acceso trimestral.');
  source = source.slice(0, start) + '    if (!administration) bankActions.append(quarterlyEntry());' + source.slice(end);
  source = requiredPatch(source, 'function renderHome() {', 'let quarterlyOpening = false;\n' + shared + '\nfunction renderHome() {', 'Acceso en Cuadernos');
  source = requiredPatch(source, "    const actions = el('div', 'cuaderno-home-actions');\n    // Reutilizar", "    const actions = el('div', 'cuaderno-home-actions');\n    actions.append(quarterlyEntry(true));\n    // Reutilizar", 'Botón principal trimestral');
  return source;
}
