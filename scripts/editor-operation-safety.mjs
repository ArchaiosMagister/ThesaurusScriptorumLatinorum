import { requiredPatch } from './required-patch.mjs';

// A cancellation is not a successful write. These adapters run after all
// editorial integrations, against the actual compiled notebook controller.
export function integrateSafeTextOperations(source) {
  function edit(name, next, changes) {
    const start = source.indexOf(name);
    const end = source.indexOf(next, start + name.length);
    if (start < 0 || end < 0) throw Error('No se encuentra la operación: ' + name);
    let part = source.slice(start, end);
    for (const [before, after] of changes)
      part = requiredPatch(part, before, () => after, 'Seguridad editorial: ' + name);
    source = source.slice(0, start) + part + source.slice(end);
  }
  edit('function addText(input) {', '/** Advierte sin bloquear', [
    ['        await addSourceText(input);', '        return addSourceText(input);'],
  ]);
  edit('async function addSourceText(input) {', 'M.setTextFromLibrary =', [
    ['    if (!match && !confirmPossibleDuplicates(before.corpus, input))\n        return;',
     '    if (!match && !confirmPossibleDuplicates(before.corpus, input))\n        return false;'],
    ['        void enrichVocabulary(input.latin, placement.id, editionId);\n    }\n}',
     '        void enrichVocabulary(input.latin, placement.id, editionId);\n    }\n    return true;\n}'],
  ]);
  edit("function pasteText(destination = 'notebook') {", 'function reviewWordImport(', [
    ['    let close = () => { };', '    let close = () => { };\n    let saving = false;'],
    ['        const value = (name) => inputs.get(name)?.value.trim() ?? \'\';\n        save.disabled = true;\n        try {',
     '        if (saving) return;\n        const value = (name) => inputs.get(name)?.value.trim() ?? \'\';\n        saving = true;\n        let saved = false;\n        setBusy(true);\n        try {'],
    ["            if (destination === 'bank')\n                await writeSource(() => saveBankText(data));\n            else\n                await addText(data);\n            close();\n        }\n        finally {\n            save.disabled = false;\n        }",
     "            if (destination === 'bank') {\n                await writeSource(() => saveBankText(data));\n                saved = true;\n            } else saved = await addText(data);\n        }\n        finally {\n            saving = false;\n            setBusy(false);\n        }\n        if (saved) close();"],
    ["    const modal = M.modal('Pegar texto latino', form, [{ label: 'Cancelar' }], { noFocus: true });",
     "    const modal = M.modal('Pegar texto latino', form, [{ label: 'Cancelar' }], { noFocus: true, beforeClose: () => !saving });\n    const saveLabel = save.textContent;\n    function setBusy(busy) {\n        form.inert = busy;\n        save.disabled = busy;\n        save.textContent = busy ? 'Guardando…' : saveLabel;\n        modal.el.setAttribute('aria-busy', String(busy));\n        for (const control of modal.el.querySelectorAll(':scope > .mh > .xbtn, :scope > .mf > button')) control.disabled = busy;\n    }"],
  ]);
  edit('function reviewWordImport(', 'function importWord(', [
    ['        importing = true;\n        try {', '        importing = true;\n        setImportBusy(true);\n        try {'],
    ['            importing = false;\n        }', '            importing = false;\n            setImportBusy(false);\n        }'],
    ["    M.modal('Revisar importación ' + format, panel, [{ label: 'Cancelar' },\n        ...(documents.length ? [{ label: importLabel, primary: true, onclick: confirm }] : [])], { width: 'min(700px, 96vw)', noFocus: true });",
     "    const modal = M.modal('Revisar importación ' + format, panel, [{ label: 'Cancelar' },\n        ...(documents.length ? [{ label: importLabel, primary: true, onclick: confirm }] : [])], { width: 'min(700px, 96vw)', noFocus: true, beforeClose: () => !importing });\n    function setImportBusy(busy) {\n        panel.inert = busy;\n        modal.el.setAttribute('aria-busy', String(busy));\n        for (const control of modal.el.querySelectorAll(':scope > .mh > .xbtn, :scope > .mf > button')) control.disabled = busy;\n        const submit = modal.el.querySelector(':scope > .mf > button.primary');\n        if (submit) submit.textContent = busy ? 'Guardando…' : importLabel;\n    }"],
  ]);
  edit('async function removeBankTexts(ids) {', 'async function removeBankText(text) {', [
    ["    await writeSource(async () => {\n        // Verificar ambos repositorios", "    const lock = window.parent.atlWithWorkspaceLock ?? (await import('../../../dropbox-plan.js')).withWorkspaceLock;\n    try {\n    await lock(() => writeSource(async () => {\n        // Verificar ambos repositorios"],
    ["        if (nextEditorial !== editorial.corpus)\n            await repo.save(nextEditorial, editorial.revision);\n        if (nextWorking !== working.corpus)\n            await workspace.saveCorpus(nextWorking, working.revision);\n    });",
     "        await persistBankWithdrawal({historical: editorial, working,\n            nextHistorical: nextEditorial, nextWorking,\n            saveHistorical: (next, revision) => repo.save(next, revision),\n            saveWorking: (next, revision) => workspace.saveCorpus(next, revision),\n            protect: async reason => (await import('../../../backup-store.js')).protectLocal(reason)});\n    }));\n    } catch (error) {\n        if (error.partialBankWithdrawal) {\n            try { await reload(); render(); } catch (refreshError) { console.error(refreshError); }\n        }\n        throw error;\n    }"],
  ]);
  return requiredPatch(source, 'async function removeBankTexts(ids) {',
    () => persistBankWithdrawal.toString() + '\nasync function removeBankTexts(ids) {', 'Retirada coordinada del banco');
}


export async function persistBankWithdrawal({ historical, working, nextHistorical, nextWorking, saveHistorical, saveWorking, protect }) {
  const changeHistorical = nextHistorical !== historical.corpus;
  const changeWorking = nextWorking !== working.corpus;
  if (!changeHistorical && !changeWorking) return;
  if (!changeHistorical) return saveWorking(nextWorking, working.revision);
  if (!changeWorking) return saveHistorical(nextHistorical, historical.revision);
  // There is no IndexedDB transaction spanning different databases.
  // Verify a durable recovery copy before either write; compensate using
  // CAS if the second transaction fails, never overwriting newer edits.
  const recovery = await protect('Antes de retirar textos de ambos almacenes del banco');
  const first = await saveHistorical(nextHistorical, historical.revision);
  try {
    await saveWorking(nextWorking, working.revision);
  } catch (error) {
    try {
      await saveHistorical(historical.corpus, first.revision);
    } catch (rollback) {
      const failure = Error('La retirada no pudo completarse ni revertirse sin riesgo. Se conserva la copia anterior en el historial de recuperación (' + recovery + '). No se han sobrescrito cambios posteriores. ' + rollback.message, { cause: error });
      failure.partialBankWithdrawal = true;
      throw failure;
    }
    throw Error('No se han retirado los textos: se ha revertido la primera escritura. ' + error.message, { cause: error });
  }
}
