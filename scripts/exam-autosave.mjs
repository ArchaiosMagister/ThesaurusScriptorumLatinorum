import { requiredPatch } from './required-patch.mjs';

// The baseline belongs to this editor session, never to the last value read
// from another tab. A clean pagehide must not write an obsolete document.
export function createExamAutosave({read,write}) {
  let baseline, lastSaved, initialized = false;
  return {
    start() {
      try { baseline = read(); initialized = true; return true; }
      catch { return false; }
    },
    save(exam) {
      try {
        const serialized = JSON.stringify(exam);
        if (!initialized) return 'error';
        if (serialized === lastSaved) return 'unchanged';
        const disk = read();
        if (disk === serialized) {
          baseline = lastSaved = serialized;
          return 'unchanged';
        }
        if (disk !== baseline) return 'conflict';
        if (write(exam) === false) return 'error';
        baseline = lastSaved = serialized;
        return 'saved';
      } catch { return 'error'; }
    }
  };
}

export function integrateExamAutosave(source) {
  source = requiredPatch(source, '  let saveTimer = null;', `  let saveTimer = null;
  const autosave = (${createExamAutosave.toString()})({
    read: () => localStorage.getItem('atl-v1:examinator.current'),
    write: exam => M.store.set('current', exam)
  });
  M.atlStartAutosave = () => autosave.start();`, 'Control de revisión del examen activo');
  return requiredPatch(source, "    const saved = M.store.set('current', M.S);\n    if (saved === false) M.toast('No se pudo guardar automáticamente. Descarga el archivo .examen para conservar los cambios.', 8000);\n    return saved !== false;", `    const result = autosave.save(M.S);
    if (result === 'conflict') M.toast('Otra ventana ha guardado una versión distinta. Descarga este examen como .examen antes de recargar. No se ha sobrescrito la versión guardada.', 10000);
    else if (result === 'error') M.toast('No se pudo guardar automáticamente. Descarga el archivo .examen para conservar los cambios.', 8000);
    return result === 'saved' || result === 'unchanged';`, 'Guardado sin sobrescritura silenciosa');
}
