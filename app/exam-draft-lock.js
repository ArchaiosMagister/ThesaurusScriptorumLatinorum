// Both the editor and full-backup restoration serialize draft writes.
export function withExamDraftLock(work, locks = globalThis.navigator?.locks) {
  if (!locks?.request) throw Error('Este navegador no puede coordinar el guardado del examen entre ventanas.');
  return locks.request('atl-v1:examinator.current', work);
}
