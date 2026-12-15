import { expect } from '@playwright/test';

// Verify the download against the complete archive and the active draft,
// waiting for the asynchronous explicit save to commit before navigation.
export async function expectSavedExamRevision(root, snapshot) {
  expect(snapshot.atlArchiveId).toEqual(expect.any(String));
  expect(snapshot.atlArchiveId).not.toBe('');
  expect(snapshot.atlArchiveRevision).toEqual(expect.any(String));
  expect(snapshot.atlArchiveRevision).not.toBe('');
  // Locator.evaluate receives the matched DOM element FIRST, and the explicit
  // argument SECOND. Never pass the HTML element to IndexedDB as a key.
  await expect.poll(() => root.evaluate(async (_element, id) => {
    const { savedExam } = await import('../shared/text-usage.js');
    return {
      archived: await savedExam(id),
      activeRevision: M.S.atlArchiveRevision,
      persistedRevision: JSON.parse(localStorage.getItem('atl-v1:examinator.current') || 'null')?.atlArchiveRevision
    };
  }, snapshot.atlArchiveId)).toEqual({
    archived: snapshot,
    activeRevision: snapshot.atlArchiveRevision,
    persistedRevision: snapshot.atlArchiveRevision
  });
}
