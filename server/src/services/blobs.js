import { fileInUse } from './accounts.js';
import { removeFile, listOldFiles, FILE_ID } from './storage.js';

/** A stored file can be deleted once no one's chat points at it any more. */
export async function removeFilesIfOrphaned(fileIds) {
  for (const id of new Set(fileIds)) {
    if (!id || !FILE_ID.test(id)) continue;
    if (await fileInUse(id)) continue;
    await removeFile(id);
  }
}

const SIX_HOURS = 6 * 60 * 60 * 1000; // a big upload on a slow connection can take a while

/** Files that no message uses (an upload that was never sent, or a leftover) and are over six hours old. */
export async function sweepOrphanFiles() {
  let removed = 0;
  for (const id of await listOldFiles(SIX_HOURS)) {
    if (await fileInUse(id)) continue;
    await removeFile(id);
    removed += 1;
  }
  return removed;
}
