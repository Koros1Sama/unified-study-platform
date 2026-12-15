// ==============================================================================
// المنصة التعليمية الموحدة — محرك التحميل الاستئنافي والتخزين المحلي للفيديو
// Resumable 256KB HTTP-Range IndexedDB Cache · Zero Double-Download Fast Path
// Safe Private-Mode Fallback · Abortable Pause/Resume · Zero Main-Thread Freeze
// ==============================================================================

const DB_NAME = "usp_video_cache_v1";
const DB_VERSION = 1;
const META_STORE = "meta";
const CHUNK_STORE = "chunks";
const CHUNK_SIZE = 256 * 1024; // 256 KB per resumable chunk

export interface VideoCacheMeta {
  url: string;
  totalBytes: number;
  downloadedBytes: number;
  chunkCount: number;
  complete: boolean;
  mimeType: string;
  updatedAt: number;
}

export interface VideoDownloadProgress {
  downloadedBytes: number;
  totalBytes: number;
  percent: number;
  complete: boolean;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openVideoDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(META_STORE)) {
          db.createObjectStore(META_STORE, { keyPath: "url" });
        }
        if (!db.objectStoreNames.contains(CHUNK_STORE)) {
          db.createObjectStore(CHUNK_STORE, { keyPath: "key" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

function idbGet<T>(store: IDBObjectStore, key: IDBValidKey): Promise<T | undefined> {
  return new Promise((resolve) => {
    try {
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result as T | undefined);
      req.onerror = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

function idbPut(store: IDBObjectStore, value: unknown): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const req = store.put(value);
      req.onsuccess = () => resolve(true);
      req.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function getVideoCacheMeta(url: string): Promise<VideoCacheMeta | null> {
  const db = await openVideoDb();
  if (!db) return null;
  try {
    const tx = db.transaction(META_STORE, "readonly");
    const meta = await idbGet<VideoCacheMeta>(tx.objectStore(META_STORE), url);
    return meta ?? null;
  } catch {
    return null;
  }
}

async function saveChunkAndMeta(
  url: string,
  chunkIndex: number,
  data: ArrayBuffer,
  meta: VideoCacheMeta
): Promise<boolean> {
  const db = await openVideoDb();
  if (!db) return false;
  try {
    const tx = db.transaction([CHUNK_STORE, META_STORE], "readwrite");
    const ok1 = await idbPut(tx.objectStore(CHUNK_STORE), {
      key: `${url}::${chunkIndex}`,
      url,
      index: chunkIndex,
      data,
    });
    const ok2 = await idbPut(tx.objectStore(META_STORE), meta);
    return ok1 && ok2;
  } catch {
    return false;
  }
}

export async function assembleCachedVideoBlob(url: string): Promise<Blob | null> {
  const db = await openVideoDb();
  if (!db) return null;
  try {
    const meta = await getVideoCacheMeta(url);
    if (!meta || !meta.complete || meta.chunkCount <= 0) return null;

    const tx = db.transaction(CHUNK_STORE, "readonly");
    const store = tx.objectStore(CHUNK_STORE);
    const parts: ArrayBuffer[] = [];
    for (let i = 0; i < meta.chunkCount; i++) {
      const rec = await idbGet<{ data: ArrayBuffer }>(store, `${url}::${i}`);
      if (!rec?.data) return null;
      parts.push(rec.data);
    }
    return new Blob(parts, { type: meta.mimeType || "video/mp4" });
  } catch {
    return null;
  }
}

export function triggerBlobFileSave(blob: Blob, filename: string): void {
  const objUrl = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = objUrl;
  a.download = filename;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // Delay revocation slightly so mobile browsers finish handing off the file stream
  window.setTimeout(() => {
    URL.revokeObjectURL(objUrl);
  }, 4000);
}

async function persistFullBufferAsChunks(
  url: string,
  buf: ArrayBuffer,
  mimeType: string
): Promise<void> {
  const totalBytes = buf.byteLength;
  const chunkCount = Math.max(1, Math.ceil(totalBytes / CHUNK_SIZE));
  for (let i = 0; i < chunkCount; i++) {
    const start = i * CHUNK_SIZE;
    const end = Math.min(totalBytes, start + CHUNK_SIZE);
    const slice = buf.slice(start, end);
    const complete = i === chunkCount - 1;
    await saveChunkAndMeta(url, i, slice, {
      url,
      totalBytes,
      downloadedBytes: end,
      chunkCount: i + 1,
      complete,
      mimeType,
      updatedAt: Date.now(),
    });
  }
}

function parseContentRangeTotal(headerVal: string | null): number {
  if (!headerVal) return 0;
  // Format: "bytes 0-262143/2296891"
  const m = headerVal.match(/\/(\d+)\s*$/);
  return m ? Number(m[1]) : 0;
}

/**
 * Resumable zero-double-download video fetcher:
 * 1. If already 100% cached in IndexedDB -> returns Blob instantly (0 network bytes).
 * 2. If `preferBrowserCache` is true (e.g. user finished watching online) -> tries
 *    `cache: "force-cache"` first so browser's HTTP disk cache serves it in <50ms with 0 extra bytes!
 * 3. Otherwise downloads ONLY missing 256 KB ranges (`Range: bytes=offset-end`), persisting
 *    each chunk to IndexedDB so pausing, closing, or losing connection resumes cleanly without
 *    ever re-downloading previous bytes!
 */
export async function downloadVideoResumable(options: {
  url: string;
  expectedBytes?: number;
  preferBrowserCache?: boolean;
  signal?: AbortSignal;
  onProgress?: (p: VideoDownloadProgress) => void;
}): Promise<Blob> {
  const { url, expectedBytes = 0, preferBrowserCache = false, signal, onProgress } = options;

  // 1. Fast path: already 100% cached in IndexedDB
  const existingBlob = await assembleCachedVideoBlob(url);
  if (existingBlob) {
    onProgress?.({
      downloadedBytes: existingBlob.size,
      totalBytes: existingBlob.size,
      percent: 100,
      complete: true,
    });
    return existingBlob;
  }

  // 2. Fast path: student watched 100% online -> pull straight from browser HTTP cache (0 network!)
  if (preferBrowserCache) {
    try {
      const res = await fetch(url, { cache: "force-cache", signal });
      if (res.ok && res.status === 200) {
        const mime = res.headers.get("content-type") || "video/mp4";
        const buf = await res.arrayBuffer();
        if (buf.byteLength > 0) {
          await persistFullBufferAsChunks(url, buf, mime);
          onProgress?.({
            downloadedBytes: buf.byteLength,
            totalBytes: buf.byteLength,
            percent: 100,
            complete: true,
          });
          return new Blob([buf], { type: mime });
        }
      }
    } catch (err) {
      if ((err as DOMException)?.name === "AbortError") throw err;
      // Fall through cleanly to resumable range download
    }
  }

  // 3. Resumable 256 KB Range Chunk Downloader persisted to IndexedDB
  const existingMeta = await getVideoCacheMeta(url);
  let downloadedBytes = existingMeta && !existingMeta.complete ? existingMeta.downloadedBytes : 0;
  let chunkIndex = existingMeta && !existingMeta.complete ? existingMeta.chunkCount : 0;
  let totalBytes = existingMeta?.totalBytes || expectedBytes || 0;
  let mimeType = existingMeta?.mimeType || "video/mp4";

  // Keep in-memory fallback parts in case IndexedDB is unavailable (e.g. strict Private Mode)
  const memFallbackParts: ArrayBuffer[] = [];

  if (downloadedBytes > 0 && totalBytes > 0) {
    onProgress?.({
      downloadedBytes,
      totalBytes,
      percent: Math.min(99, Math.round((downloadedBytes / totalBytes) * 100)),
      complete: false,
    });
  }

  while (true) {
    if (signal?.aborted) {
      throw new DOMException("Download paused", "AbortError");
    }

    const rangeStart = downloadedBytes;
    const rangeEnd =
      totalBytes > 0
        ? Math.min(totalBytes - 1, rangeStart + CHUNK_SIZE - 1)
        : rangeStart + CHUNK_SIZE - 1;

    const res = await fetch(url, {
      headers: { Range: `bytes=${rangeStart}-${rangeEnd}` },
      cache: "default",
      signal,
    });

    if (res.status === 206) {
      mimeType = res.headers.get("content-type") || mimeType;
      const rangeTotal = parseContentRangeTotal(res.headers.get("content-range"));
      if (rangeTotal > 0) totalBytes = rangeTotal;

      const chunkBuf = await res.arrayBuffer();
      if (chunkBuf.byteLength === 0) break;

      downloadedBytes += chunkBuf.byteLength;
      const isDone = totalBytes > 0 ? downloadedBytes >= totalBytes : chunkBuf.byteLength < CHUNK_SIZE;
      if (isDone && totalBytes === 0) totalBytes = downloadedBytes;

      const saved = await saveChunkAndMeta(url, chunkIndex, chunkBuf, {
        url,
        totalBytes,
        downloadedBytes,
        chunkCount: chunkIndex + 1,
        complete: isDone,
        mimeType,
        updatedAt: Date.now(),
      });
      if (!saved) memFallbackParts.push(chunkBuf);
      chunkIndex += 1;

      const pct =
        totalBytes > 0
          ? isDone
            ? 100
            : Math.min(99, Math.round((downloadedBytes / totalBytes) * 100))
          : 50;
      onProgress?.({ downloadedBytes, totalBytes, percent: pct, complete: isDone });

      if (isDone) break;
    } else if (res.status === 200) {
      // Server ignored Range and sent full 200 OK stream -> read incrementally with live progress!
      mimeType = res.headers.get("content-type") || mimeType;
      const cl = Number(res.headers.get("content-length") || 0);
      if (cl > 0) totalBytes = cl;

      if (res.body && typeof res.body.getReader === "function") {
        const reader = res.body.getReader();
        const streamParts: Uint8Array[] = [];
        let received = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value && value.byteLength > 0) {
            streamParts.push(value);
            received += value.byteLength;
            const pct = totalBytes > 0 ? Math.min(99, Math.round((received / totalBytes) * 100)) : 50;
            onProgress?.({ downloadedBytes: received, totalBytes: totalBytes || received, percent: pct, complete: false });
          }
        }
        const merged = new Uint8Array(received);
        let offset = 0;
        for (const p of streamParts) {
          merged.set(p, offset);
          offset += p.byteLength;
        }
        await persistFullBufferAsChunks(url, merged.buffer, mimeType);
        onProgress?.({ downloadedBytes: received, totalBytes: received, percent: 100, complete: true });
        return new Blob([merged.buffer], { type: mimeType });
      } else {
        const fullBuf = await res.arrayBuffer();
        await persistFullBufferAsChunks(url, fullBuf, mimeType);
        onProgress?.({
          downloadedBytes: fullBuf.byteLength,
          totalBytes: fullBuf.byteLength,
          percent: 100,
          complete: true,
        });
        return new Blob([fullBuf], { type: mimeType });
      }
    } else if (res.status === 416) {
      // Range not satisfiable -> already at EOF
      break;
    } else {
      throw new Error(`HTTP ${res.status}`);
    }
  }

  const finalBlob = await assembleCachedVideoBlob(url);
  if (finalBlob) return finalBlob;
  if (memFallbackParts.length > 0) {
    return new Blob(memFallbackParts, { type: mimeType });
  }
  throw new Error("Could not assemble downloaded video");
}
