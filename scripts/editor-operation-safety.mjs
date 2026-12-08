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
  return source;
}
