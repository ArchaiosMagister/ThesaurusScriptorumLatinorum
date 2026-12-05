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
        if (ratifiedButton.disabled) return;
        ratifiedButton.disabled = true;
        try {
            await writeSource(async () => {
                const currentJournal = await workspace.readRatifiedSeed();
                if (!ratifiedRelease || !ratifiedJournal?.active || !currentJournal?.active ||
                    currentJournal.releaseSha256 !== ratifiedJournal.releaseSha256) {
                    M.toast('Preparando el banco de textos incluido…', 3000);
                    await activateRatified(true);
                }
                await reload();
            });
        } catch (error) {
            M.toast('No se pudo preparar el banco de textos: ' + error.message + '. Tus datos se conservan. Vuelve a intentarlo.', 11000);
            return;
        } finally {
            ratifiedButton.disabled = false;
        }
        let usageLookup;
        try {
            usageLookup = teacherUsageIndex(await loadUsageIndex());
        } catch (error) {
            M.toast('No se pudo consultar el historial docente: ' + error.message, 7000);
        }
        const reserved = reservationMatcher();
        showRatifiedPlanner({`);
  shared = requiredPatch(shared, 'returnFocus: () => ratifiedButton.focus({ preventScroll: true }),', `returnFocus: () => {
                if (ratifiedButton.isConnected && !ratifiedButton.closest('[hidden]')) ratifiedButton.focus({ preventScroll: true });
                else document.getElementById('btnNew')?.focus({ preventScroll: true });
            },`, 'Foco trimestral');
  shared = requiredPatch(shared, '                    render();', `                    render();
                    window.parent.document.getElementById('tab-cuadernos')?.click();`, 'Abrir cuaderno generado');
  shared = requiredPatch(shared, "        }), 'hbtn');\n        bankActions.append(ratifiedButton);\n    }", `        });
    }, primary ? 'hbtn primary' : 'hbtn');
    return ratifiedButton;
}`, 'Acceso trimestral común');
  if (shared === old || !shared.startsWith('function quarterlyEntry(')) throw Error('No se pudo extraer el acceso trimestral.');
  source = source.slice(0, start) + '    if (!administration) bankActions.append(quarterlyEntry());' + source.slice(end);
  source = requiredPatch(source, 'function renderHome() {', shared + '\nfunction renderHome() {', 'Acceso en Cuadernos');
  source = requiredPatch(source, "    const actions = el('div', 'cuaderno-home-actions');\n    // Reutilizar", "    const actions = el('div', 'cuaderno-home-actions');\n    actions.append(quarterlyEntry(true));\n    // Reutilizar", 'Botón principal trimestral');
  return source;
}
