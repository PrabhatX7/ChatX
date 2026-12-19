// Sending and receiving files of any size up to the limit, one 4 MB part at a time, so a phone never holds the
// whole file in memory twice. Every part is encrypted in this browser before it leaves.
import { api } from './api.js';
import { decryptPart, encryptPart, partCount, PART_BYTES } from './crypto.js';

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

async function sendPart(bytes, meta, onBytes) {
  let last;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      return await api.uploadPart(bytes, meta, onBytes);
    } catch (e) {
      last = e;
      // A bad request, a full storage or an expired upload will not get better by trying again.
      if (e.status && e.status < 500) throw e;
      await pause(700 * (attempt + 1));
    }
  }
  throw last;
}

/** Encrypt and upload a File. Returns { fileId, chunks }. onProgress(percent, phase). */
export async function uploadEncrypted(key, file, aad, onProgress) {
  const n = partCount(file.size);
  let fileId = '';
  let done = 0;
  for (let i = 0; i < n; i += 1) {
    const slice = file.slice(i * PART_BYTES, Math.min(file.size, (i + 1) * PART_BYTES));
    const bytes = await encryptPart(key, await slice.arrayBuffer(), aad, i, n);
    const res = await sendPart(bytes, { id: fileId, n: i, of: n, size: i === 0 ? file.size : undefined }, (loaded) =>
      onProgress?.(Math.min(99, Math.round(((done + loaded) / (file.size + n * 28)) * 100)), 'uploading')
    );
    fileId = res.fileId;
    done += bytes.length;
  }
  onProgress?.(100, 'uploading');
  return { fileId, chunks: n };
}

/** Download, decrypt and join the parts. Returns a Blob (the browser keeps big ones on disk, not in memory). */
export async function downloadDecrypted(key, fileId, aad, chunks, mime, onProgress) {
  const info = await api.fileInfo(fileId);
  if (info.n !== chunks) throw new Error('This file does not match its message');
  const parts = [];
  for (let i = 0; i < chunks; i += 1) {
    let bytes;
    for (let attempt = 0; ; attempt += 1) {
      try {
        bytes = await api.downloadPart(fileId, i);
        break;
      } catch (e) {
        if (attempt >= 2 || (e.status && e.status < 500)) throw e;
        await pause(600 * (attempt + 1));
      }
    }
    parts.push(await decryptPart(key, bytes, aad, i, chunks));
    onProgress?.(Math.round(((i + 1) / chunks) * 100));
  }
  return new Blob(parts, { type: mime });
}
