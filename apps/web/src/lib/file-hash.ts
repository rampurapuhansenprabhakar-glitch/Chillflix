/**
 * Compute a fast deterministic fingerprint for a local movie file by hashing
 * the file size + first 1MB + middle 1MB + last 1MB via Web Crypto SHA-256.
 * Never uploads the file; runs in milliseconds even on 4 GB+ movies.
 */
export async function computePartialFileHash(file: File): Promise<string> {
  const chunkSize = 1024 * 1024; // 1 MB
  const slices: ArrayBuffer[] = [];

  const readSlice = async (start: number, end: number) => {
    const blob = file.slice(start, Math.min(end, file.size));
    return blob.arrayBuffer();
  };

  slices.push(await readSlice(0, chunkSize));
  if (file.size > chunkSize * 2) {
    const mid = Math.floor(file.size / 2) - Math.floor(chunkSize / 2);
    slices.push(await readSlice(mid, mid + chunkSize));
  }
  if (file.size > chunkSize) {
    slices.push(await readSlice(Math.max(0, file.size - chunkSize), file.size));
  }

  const sizeBytes = new TextEncoder().encode(`size:${file.size}:`);
  const totalBytes =
    sizeBytes.byteLength + slices.reduce((sum, buf) => sum + buf.byteLength, 0);
  const combined = new Uint8Array(totalBytes);
  combined.set(sizeBytes, 0);
  let offset = sizeBytes.byteLength;
  for (const buf of slices) {
    combined.set(new Uint8Array(buf), offset);
    offset += buf.byteLength;
  }

  const digest = await crypto.subtle.digest('SHA-256', combined);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 24);
}
