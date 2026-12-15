import { requiredPatch } from './required-patch.mjs';

// The baseline belongs to this editor session, never to the last value read
// from another tab. A clean pagehide must not write an obsolete document.
export function createExamAutosave({read,lock}) {
  let baseline, baselineRevision, lastSaved, initialized = false, protectedOriginal = false, queued = 0;
  return {
    async start() {
      try {
        await lock(({current, revision}) => { baseline = current; baselineRevision = revision; });
        initialized = true;
      } catch {
        // The user can still read and download the draft if coordination is unavailable.
        try { baseline = read(); } catch { /* unavailable */ }
      }
    },
    original: () => baseline,
    protect: () => { protectedOriginal = true; },
    release: () => { protectedOriginal = false; },
    markClean(exam) { lastSaved = JSON.stringify(exam); },
    isDirty(exam) { return JSON.stringify(exam) !== lastSaved; },
    async verify(exam) {
      const serialized=JSON.stringify(exam);
      if(!initialized||protectedOriginal||queued||serialized!==lastSaved)return false;
      try{return await lock(({current,revision,stale})=>!protectedOriginal&&!queued&&!stale&&
        current===baseline&&revision===baselineRevision&&serialized===lastSaved);}
      catch{return false;}
    },
    async save(exam) {
      try {
        const serialized = JSON.stringify(exam);
        if (!initialized) return 'error';
        if (!queued && serialized === lastSaved) return 'unchanged';
        if (protectedOriginal) return 'protected';
        queued++;
        try { return await lock(async ({current: disk, stale, revision, write}) => {
          if (protectedOriginal) return 'protected';
          if (serialized === lastSaved) return 'unchanged';
          if (stale) return 'conflict';
          if (disk === serialized) {
            baseline = lastSaved = serialized;
            baselineRevision = revision;
            return 'unchanged';
          }
          if (disk !== baseline || revision !== baselineRevision) return 'conflict';
          baselineRevision = await write(serialized);
          baseline = lastSaved = serialized;
          return 'saved';
        }); } finally { queued--; }
      } catch { return 'error'; }
    }
  };
}

export function integrateExamAutosave(source) {
  source = requiredPatch(source, '  let saveTimer = null;', `  let saveTimer = null;
  const autosave = (${createExamAutosave.toString()})({
    read: () => localStorage.getItem('atl-v1:examinator.current'),
    lock: async work => {
      const { withExamDraftLock } = await import('../../../exam-draft-lock.js');
      return withExamDraftLock(work);
    }
  });
  M.atlStartAutosave = () => autosave.start();
  M.atlMarkAutosaveClean = () => autosave.markClean(M.S);
  M.atlVerifyUndoDraft = () => autosave.verify(M.S);
  function confirmPendingDraft(event) {
    if (M.atlPauseAutosave || !M.S || !autosave.isDirty(M.S)) return;
    event.preventDefault();
    event.returnValue = '';
  }
  M.persist = undefined;
  M.atlAutosaveOriginal = () => autosave.original();
  M.atlProtectAutosave = () => autosave.protect();
  M.atlReleaseAutosave = () => autosave.release();`, 'Control de revisión del examen activo');
  source = requiredPatch(source, '  M.persistNow = () => {', '  M.persistNow = async () => {', 'Espera del guardado del examen');
  source = requiredPatch(source, "  window.addEventListener('pagehide', M.persistNow);",
    "  window.addEventListener('pagehide', M.persistNow);\n  window.addEventListener('beforeunload', confirmPendingDraft);",
    'Aviso al cerrar con cambios pendientes');
  return requiredPatch(source, "    const saved = M.store.set('current', M.S);\n    if (saved === false) M.toast('No se pudo guardar automáticamente. Descarga el archivo .examen para conservar los cambios.', 8000);\n    return saved !== false;", `    const result = await autosave.save(M.S);
    if (result === 'conflict') M.toast('Otra ventana ha guardado una versión distinta. Descarga este examen como .examen antes de recargar. No se ha sobrescrito la versión guardada.', 10000);
    else if (result === 'protected') M.toast('La copia automática original está protegida. Descarga este examen; no se ha sustituido el original.', 10000);
    else if (result === 'error') M.toast('No se pudo guardar automáticamente. Descarga el archivo .examen para conservar los cambios.', 8000);
    return result === 'saved' || result === 'unchanged';`, 'Guardado sin sobrescritura silenciosa');
}

// Applied after the academic and option adapters have prepared start.js.
export function integrateExamStartSafety(source) {
  const fix=(anchor,replacement)=>{source=requiredPatch(source,anchor,()=>replacement,'Seguridad de archivos de Examinator: '+anchor.slice(0,60));};
  fix("    const saved = M.store.get('current', null);\n    // Una preferencia dañada no debe impedir abrir la aplicación.\n    const valid = saved && typeof saved === 'object' && !Array.isArray(saved) &&\n      typeof saved.texto === 'string';\n    try { M.loadExam(valid ? restoreExam(saved) : M.newExam()); }\n    catch (_) {\n      // Una copia automática dañada tampoco debe impedir arrancar.\n      M.loadExam(M.newExam());\n      M.toast('La copia automática estaba dañada. Puedes abrir una copia .examen guardada.', 7000);\n    }","    const original = M.atlAutosaveOriginal();\n    try {\n      if (original === undefined) throw Error('No se pudo leer el almacenamiento.');\n      M.loadExam(original === null ? M.newExam() : restoreExam(JSON.parse(original)));\n      if (original === null) await M.persistNow();\n      else M.atlMarkAutosaveClean();\n    } catch (error) {\n      // Do not allow timers or pagehide to replace the damaged bytes while\n      // the independent recovery transaction is pending.\n      M.atlProtectAutosave();\n      M.loadExam(M.newExam());\n      M.atlMarkAutosaveClean();\n      try {\n        if (typeof original !== 'string') throw error;\n        const { preserveDamagedExamDraft } = await import('../../../recovery-history.js');\n        await preserveDamagedExamDraft(original);\n        M.atlReleaseAutosave();\n        M.toast('La copia automática estaba dañada. Original conservado en Historial → Originales recuperados.', 10000);\n      } catch (issue) {\n        M.toast('No se pudo verificar una copia del examen dañado. El original sigue protegido; descarga tus nuevos cambios como .examen.', 12000);\n      }\n    }");
  fix('  async function saveExam() {','  let savingExam = false;\n  async function saveExam(independent = false) {');
  fix("    const current = M.S;\n    if (M.atlRecordExam && typeof current.atlArchiveId !== 'string') current.atlArchiveId = crypto.randomUUID();\n    const data = JSON.stringify(Object.assign({ examinator: 1 }, current));","    if (savingExam) return;\n    savingExam = true;\n    try {\n    const current = M.S, previousId = current.atlArchiveId, previousRevision = current.atlArchiveRevision;\n    const id = independent || !previousId ? crypto.randomUUID() : previousId;\n    const revision = crypto.randomUUID();\n    const data = JSON.stringify({ ...current, examinator: 1, atlArchiveId: id, atlArchiveRevision: revision });");
  fix("    if (M.atlRecordExam && (p || window.api.web)) {\n      try { await M.atlRecordExam(current.atlArchiveId, current.titulo || baseName(current), JSON.parse(data)); }\n      catch (error) { M.toast('Archivo descargado. No se pudo registrar en el historial local.', 6500); }\n      M.persistNow();\n    }","    if (M.atlRecordExam && (p || window.api.web)) {\n      const snapshot = JSON.parse(data);\n      try {\n        await M.atlRecordExam(id, snapshot.titulo || baseName(snapshot), snapshot, independent ? null : previousRevision ?? null);\n      } catch (error) {\n        if (error.name === 'ExamArchiveConflict') {\n          const message = document.createElement('p');\n          message.textContent = 'El historial conserva otra versión. Puedes guardar una copia independiente, con identificador propio, sin cambiar los registros docentes existentes. ' + error.message;\n          M.modal('Conflicto del historial', message, [\n            { label: 'Cerrar' }, { label: 'Guardar copia independiente', primary: true, onclick: () => {\n              if (M.S !== current) { M.toast('El documento cambió. Vuelve a abrir la copia que quieres guardar.'); return; }\n              void saveExam(true).catch(e=>M.toast(e.message,6500));\n            } }\n          ]);\n        } else M.toast('No se pudo registrar en el historial local: ' + error.message, 8000);\n        return;\n      }\n      if (M.S === current && current.atlArchiveId === previousId && current.atlArchiveRevision === previousRevision) {\n        current.atlArchiveId = id;\n        current.atlArchiveRevision = revision;\n        await M.persistNow();\n      }\n    }");
  fix("defaultName: baseName() + '.examen'","defaultName: baseName(current) + '.examen'");
  // Web APIs can request a download but cannot verify that Files saved it.
  fix("    if (p) M.toast('Guardado: ' + p, 3500); else if (window.api.web) M.toast('Examen descargado (archivo .examen).');",
      "    if (typeof p === 'string' && p) M.toast('Guardado: ' + p, 3500);\n    else if (window.api.web && !p?.prepared) M.toast('Descarga del archivo .examen solicitada. Comprueba Descargas.', 5000);");
  fix('  }\n  // Comprobar la estructura ANTES de sustituir el examen activo.','    } finally { savingExam = false; }\n  }\n  // Comprobar la estructura ANTES de sustituir el examen activo.');
  fix("    $('#btnSave').onclick = saveExam;","    $('#btnSave').onclick = () => saveExam().catch(error=>M.toast(error.message,6500));");
  return source;
}
