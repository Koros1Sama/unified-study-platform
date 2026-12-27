// ==============================================================================
// المنصة التعليمية الموحدة — محرك التحميل الاستئنافي والتخزين المشترك للفيديو (v2)
// Unified 256KB Sparse IndexedDB Chunk Store Shared 1:1 with Service Worker!
// Zero Duplicate Bandwidth Between Online Streaming & Offline Downloads
// Playback-Aware Priority Queue · Resilient Slow-Net Retries · Live KB/s Meter
// ==============================================================================

const DB_NAME = "usp_video_cache_v2";
const DB_VERSION = 1;
const META_STORE = "meta";
const CHUNK_STORE = "chunks";
export const VIDEO_CHUNK_SIZE = 256 * 1024; // 256 KB aligned chunks (~2.5s on 100 KB/s net!)

export interface VideoCacheMeta {
  key: string;
  version: string;
  totalBytes: number;
  chunkSize: number;
  totalChunks: number;
  storedChunks: number[];
  downloadedBytes: number;
  complete: boolean;
  mimeType: string;
  updatedAt: number;
}

export interface VideoDownloadProgress {
  downloadedBytes: number;
  totalBytes: number;
  percent: number;
  complete: boolean;
  speedKBps?: number;
  retrying?: boolean;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;
const progressListeners = new Map<string, Set<(p: VideoDownloadProgress) => void>>();
let channelBound = false;

export function normalizeVideoCacheKey(url: string): { key: string; version: string } {
  try {
    const base = typeof window !== "undefined" ? window.location.origin : "https://local.usp";
    const parsed = new URL(url, base);
    return {
      key: parsed.pathname,
      version: parsed.searchParams.get("v") || ""
    };
  } catch {
    const [pathOnly, qs = ""] = String(url || "").split("?");
    const m = qs.match(/(?:^|&)v=([^&]+)/);
    return { key: pathOnly, version: m ? decodeURIComponent(m[1]) : "" };
  }
}

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function emitProgress(key: string, p: VideoDownloadProgress): void {
  const subs = progressListeners.get(key);
  if (!subs || subs.size === 0) return;
  for (const cb of subs) {
    try {
      cb(p);
    } catch {
      // ignore listener errors
    }
  }
}

function ensureProgressBridge(): void {
  if (channelBound || typeof window === "undefined") return;
  channelBound = true;

  const handleMsg = (data: unknown) => {
    if (!data || typeof data !== "object") return;
    const msg = data as {
      type?: string;
      key?: string;
      downloadedBytes?: number;
      totalBytes?: number;
      percent?: number;
      complete?: boolean;
    };
    if (msg.type !== "usp-video-cache-progress" || !msg.key) return;
    emitProgress(msg.key, {
      downloadedBytes: Number(msg.downloadedBytes || 0),
      totalBytes: Number(msg.totalBytes || 0),
      percent: Number(msg.percent || 0),
      complete: Boolean(msg.complete)
    });
  };

  try {
    if (typeof BroadcastChannel !== "undefined") {
      const ch = new BroadcastChannel("usp-video-cache");
      ch.onmessage = (ev) => handleMsg(ev.data);
    }
  } catch {
    // ignore
  }

  try {
    navigator.serviceWorker?.addEventListener("message", (ev) => handleMsg(ev.data));
  } catch {
    // ignore
  }
}

/**
 * Subscribe to real-time chunk-cache progress updates for a video (from BOTH
 * online <video> streaming through SW AND resumable downloading!).
 */
export function subscribeVideoCacheProgress(
  url: string,
  cb: (p: VideoDownloadProgress) => void
): () => void {
  ensureProgressBridge();
  const { key } = normalizeVideoCacheKey(url);
  let set = progressListeners.get(key);
  if (!set) {
    set = new Set();
    progressListeners.set(key, set);
  }
  set.add(cb);
  return () => {
    set?.delete(cb);
    if (set && set.size === 0) progressListeners.delete(key);
  };
}

function openVideoDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(META_STORE)) {
          db.createObjectStore(META_STORE, { keyPath: "key" });
        }
        if (!db.objectStoreNames.contains(CHUNK_STORE)) {
          db.createObjectStore(CHUNK_STORE, { keyPath: "k" });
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

export async function getVideoCacheMeta(url: string): Promise<VideoCacheMeta | null> {
  const db = await openVideoDb();
  if (!db) return null;
  const { key, version } = normalizeVideoCacheKey(url);
  try {
    const tx = db.transaction(META_STORE, "readonly");
    const meta = await idbGet<VideoCacheMeta>(tx.objectStore(META_STORE), key);
    if (!meta) return null;
    if (version && meta.version && meta.version !== version) {
      // Stale older render — auto-clear so student always gets fresh audio/video
      await deleteCachedVideo(url);
      return null;
    }
    return meta;
  } catch {
    return null;
  }
}

export async function listAllCachedVideos(): Promise<VideoCacheMeta[]> {
  const db = await openVideoDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(META_STORE, "readonly");
      const req = tx.objectStore(META_STORE).getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? (req.result as VideoCacheMeta[]) : []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function deleteCachedVideo(url: string): Promise<void> {
  const db = await openVideoDb();
  if (!db) return;
  const { key } = normalizeVideoCacheKey(url);
  try {
    const txRead = db.transaction(META_STORE, "readonly");
    const oldMeta = await idbGet<VideoCacheMeta>(txRead.objectStore(META_STORE), key);
    const tx = db.transaction([META_STORE, CHUNK_STORE], "readwrite");
    tx.objectStore(META_STORE).delete(key);
    const chunkStore = tx.objectStore(CHUNK_STORE);
    const toDelete = Array.isArray(oldMeta?.storedChunks) ? oldMeta.storedChunks : [];
    for (const idx of toDelete) {
      chunkStore.delete(`${key}::${idx}`);
    }
    await new Promise<void>((resolve) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
    emitProgress(key, {
      downloadedBytes: 0,
      totalBytes: oldMeta?.totalBytes || 0,
      percent: 0,
      complete: false
    });
  } catch {
    // ignore
  }
}

export async function clearAllCachedVideos(): Promise<void> {
  const db = await openVideoDb();
  if (!db) return;
  try {
    const all = await listAllCachedVideos();
    const tx = db.transaction([META_STORE, CHUNK_STORE], "readwrite");
    tx.objectStore(META_STORE).clear();
    tx.objectStore(CHUNK_STORE).clear();
    await new Promise<void>((resolve) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
    for (const m of all) {
      emitProgress(m.key, {
        downloadedBytes: 0,
        totalBytes: m.totalBytes || 0,
        percent: 0,
        complete: false
      });
    }
  } catch {
    // ignore
  }
}

function computeDownloadedBytes(
  storedChunks: number[],
  totalBytes: number,
  chunkSize: number,
  totalChunks: number
): number {
  if (!totalBytes || storedChunks.length === 0) return 0;
  const lastIdx = totalChunks - 1;
  const lastSize = totalBytes - lastIdx * chunkSize;
  let sum = 0;
  for (const idx of storedChunks) {
    sum += idx === lastIdx ? lastSize : chunkSize;
  }
  return Math.min(totalBytes, sum);
}

async function saveChunkAtomic(
  key: string,
  version: string,
  chunkIndex: number,
  data: ArrayBuffer,
  totalBytes: number,
  mimeType: string
): Promise<VideoCacheMeta | null> {
  const db = await openVideoDb();
  if (!db) return null;
  const totalChunks = Math.max(1, Math.ceil(totalBytes / VIDEO_CHUNK_SIZE));
  return new Promise<VideoCacheMeta | null>((resolve) => {
    try {
      const tx = db.transaction([CHUNK_STORE, META_STORE], "readwrite");
      const chunkStore = tx.objectStore(CHUNK_STORE);
      const metaStore = tx.objectStore(META_STORE);

      chunkStore.put({
        k: `${key}::${chunkIndex}`,
        key,
        index: chunkIndex,
        data,
        size: data.byteLength
      });

      const getReq = metaStore.get(key);
      let nextMeta: VideoCacheMeta | null = null;
      getReq.onsuccess = () => {
        const prev = getReq.result as VideoCacheMeta | undefined;
        const same =
          prev &&
          prev.totalBytes === totalBytes &&
          (!version || !prev.version || prev.version === version);
        const set = new Set<number>(same && Array.isArray(prev.storedChunks) ? prev.storedChunks : []);
        set.add(chunkIndex);
        const storedChunks = Array.from(set).sort((a, b) => a - b);
        const downloadedBytes = computeDownloadedBytes(
          storedChunks,
          totalBytes,
          VIDEO_CHUNK_SIZE,
          totalChunks
        );
        nextMeta = {
          key,
          version: version || (same ? prev?.version : "") || "",
          totalBytes,
          chunkSize: VIDEO_CHUNK_SIZE,
          totalChunks,
          storedChunks,
          downloadedBytes,
          complete: storedChunks.length >= totalChunks && totalBytes > 0,
          mimeType: mimeType || prev?.mimeType || "video/mp4",
          updatedAt: Date.now()
        };
        metaStore.put(nextMeta);
      };

      tx.oncomplete = () => resolve(nextMeta);
      tx.onerror = () => resolve(null);
      tx.onabort = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function assembleCachedVideoBlob(url: string): Promise<Blob | null> {
  const db = await openVideoDb();
  if (!db) return null;
  const { key } = normalizeVideoCacheKey(url);
  try {
    const meta = await getVideoCacheMeta(url);
    if (!meta || !meta.complete || meta.totalChunks <= 0) return null;

    const tx = db.transaction(CHUNK_STORE, "readonly");
    const store = tx.objectStore(CHUNK_STORE);
    const parts: ArrayBuffer[] = [];
    for (let i = 0; i < meta.totalChunks; i++) {
      const rec = await idbGet<{ data: ArrayBuffer }>(store, `${key}::${i}`);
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
  window.setTimeout(() => {
    URL.revokeObjectURL(objUrl);
  }, 4000);
}

async function persistFullBufferAsChunks(
  url: string,
  buf: ArrayBuffer,
  mimeType: string
): Promise<VideoCacheMeta | null> {
  const { key, version } = normalizeVideoCacheKey(url);
  const totalBytes = buf.byteLength;
  const totalChunks = Math.max(1, Math.ceil(totalBytes / VIDEO_CHUNK_SIZE));
  let latest: VideoCacheMeta | null = null;
  for (let i = 0; i < totalChunks; i++) {
    const start = i * VIDEO_CHUNK_SIZE;
    const end = Math.min(totalBytes, start + VIDEO_CHUNK_SIZE);
    latest = await saveChunkAtomic(key, version, i, buf.slice(start, end), totalBytes, mimeType);
  }
  if (latest) {
    emitProgress(key, {
      downloadedBytes: latest.downloadedBytes,
      totalBytes: latest.totalBytes,
      percent: 100,
      complete: true
    });
  }
  return latest;
}

function parseContentRangeTotal(headerVal: string | null): number {
  if (!headerVal) return 0;
  const m = headerVal.match(/\/(\d+)\s*$/);
  return m ? Number(m[1]) : 0;
}

function waitForOnlineOrAbort(signal?: AbortSignal): Promise<void> {
  if (typeof navigator === "undefined" || navigator.onLine !== false) {
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Download paused", "AbortError"));
      return;
    }
    const onOnline = () => {
      cleanup();
      resolve();
    };
    const onAbort = () => {
      cleanup();
      reject(new DOMException("Download paused", "AbortError"));
    };
    const cleanup = () => {
      window.removeEventListener("online", onOnline);
      signal?.removeEventListener("abort", onAbort);
    };
    window.addEventListener("online", onOnline, { once: true });
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

async function fetchChunkWithResilience(
  url: string,
  rangeStart: number,
  rangeEnd: number,
  signal?: AbortSignal,
  onRetry?: () => void
): Promise<Response> {
  const backoffs = [1000, 2500, 5000];
  let lastErr: unknown = null;

  for (let attempt = 0; attempt <= backoffs.length; attempt++) {
    if (signal?.aborted) {
      throw new DOMException("Download paused", "AbortError");
    }
    await waitForOnlineOrAbort(signal);

    const reqCtrl = new AbortController();
    const onParentAbort = () => reqCtrl.abort();
    signal?.addEventListener("abort", onParentAbort, { once: true });
    const timeoutId = window.setTimeout(() => reqCtrl.abort(), 25000);

    try {
      const res = await fetch(url, {
        headers: { Range: `bytes=${rangeStart}-${rangeEnd}` },
        cache: "default",
        signal: reqCtrl.signal
      });
      window.clearTimeout(timeoutId);
      signal?.removeEventListener("abort", onParentAbort);

      if (res.status === 206 || res.status === 200 || res.status === 416) {
        return res;
      }
      if (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429) {
        throw new Error(`HTTP ${res.status}`);
      }
      lastErr = new Error(`HTTP ${res.status}`);
    } catch (err) {
      window.clearTimeout(timeoutId);
      signal?.removeEventListener("abort", onParentAbort);
      if (signal?.aborted) {
        throw new DOMException("Download paused", "AbortError");
      }
      lastErr = err;
    }

    if (attempt < backoffs.length) {
      onRetry?.();
      await new Promise<void>((resolve, reject) => {
        const t = window.setTimeout(() => {
          signal?.removeEventListener("abort", onAbort);
          resolve();
        }, backoffs[attempt]);
        const onAbort = () => {
          window.clearTimeout(t);
          reject(new DOMException("Download paused", "AbortError"));
        };
        signal?.addEventListener("abort", onAbort, { once: true });
      });
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("Network download failed");
}

function pickNextMissingChunk(
  totalChunks: number,
  storedSet: Set<number>,
  priorityChunk: number
): number {
  const start = Math.max(0, Math.min(totalChunks - 1, priorityChunk));
  // 1. Prioritize chunks at or ahead of the current playback position so watching never stalls!
  for (let i = start; i < totalChunks; i++) {
    if (!storedSet.has(i)) return i;
  }
  // 2. Wrap around and fill any earlier skipped holes
  for (let i = 0; i < start; i++) {
    if (!storedSet.has(i)) return i;
  }
  return -1;
}

/**
 * Unified Zero-Double-Download Video Downloader:
 * - Shares the EXACT same `usp_video_cache_v2` 256 KB chunk store with Service Worker `<video>` streaming!
 * - Skips EVERY single chunk already fetched while watching online (even partial or sparse!).
 * - Prioritizes missing chunks right ahead of the playhead when downloading during playback!
 * - Single-stream concurrency (1 chunk at a time) + resilient exponential backoff for 100 KB/s Yemen net!
 */
export async function downloadVideoResumable(options: {
  url: string;
  expectedBytes?: number;
  getPriorityByteOffset?: () => number;
  signal?: AbortSignal;
  onProgress?: (p: VideoDownloadProgress) => void;
}): Promise<Blob> {
  const { url, expectedBytes = 0, getPriorityByteOffset, signal, onProgress } = options;
  const { key, version } = normalizeVideoCacheKey(url);

  // 1. Instant path: already 100% cached in IndexedDB (0 network bytes!)
  const existingBlob = await assembleCachedVideoBlob(url);
  if (existingBlob) {
    const doneProg: VideoDownloadProgress = {
      downloadedBytes: existingBlob.size,
      totalBytes: existingBlob.size,
      percent: 100,
      complete: true
    };
    onProgress?.(doneProg);
    emitProgress(key, doneProg);
    return existingBlob;
  }

  let meta = await getVideoCacheMeta(url);
  let totalBytes = meta?.totalBytes || expectedBytes || 0;
  let mimeType = meta?.mimeType || "video/mp4";
  const memFallback = new Map<number, ArrayBuffer>();
  let smoothedKBps = 0;

  if (meta && meta.downloadedBytes > 0 && meta.totalBytes > 0) {
    const pct = Math.min(99, Math.round((meta.downloadedBytes / meta.totalBytes) * 100));
    onProgress?.({
      downloadedBytes: meta.downloadedBytes,
      totalBytes: meta.totalBytes,
      percent: pct,
      complete: false
    });
  }

  while (true) {
    if (signal?.aborted) {
      throw new DOMException("Download paused", "AbortError");
    }

    // Re-read meta before EVERY chunk so any chunk streamed by <video> online is skipped immediately!
    meta = await getVideoCacheMeta(url);
    if (meta?.complete) break;
    if (meta?.totalBytes) totalBytes = meta.totalBytes;

    const totalChunks = totalBytes > 0 ? Math.max(1, Math.ceil(totalBytes / VIDEO_CHUNK_SIZE)) : 1;
    const storedSet = new Set<number>(meta?.storedChunks || []);
    for (const idx of memFallback.keys()) storedSet.add(idx);

    const priorityByte = Math.max(0, getPriorityByteOffset?.() || 0);
    const priorityChunk = Math.floor(priorityByte / VIDEO_CHUNK_SIZE);
    const nextIdx =
      meta && meta.totalBytes > 0 ? pickNextMissingChunk(totalChunks, storedSet, priorityChunk) : 0;

    if (nextIdx === -1) break;

    const rangeStart = nextIdx * VIDEO_CHUNK_SIZE;
    const rangeEnd =
      totalBytes > 0
        ? Math.min(totalBytes - 1, rangeStart + VIDEO_CHUNK_SIZE - 1)
        : rangeStart + VIDEO_CHUNK_SIZE - 1;

    const t0 = performance.now();
    const res = await fetchChunkWithResilience(url, rangeStart, rangeEnd, signal, () => {
      const curBytes = meta?.downloadedBytes || 0;
      const pct = totalBytes > 0 ? Math.min(99, Math.round((curBytes / totalBytes) * 100)) : 0;
      onProgress?.({
        downloadedBytes: curBytes,
        totalBytes,
        percent: pct,
        complete: false,
        speedKBps: smoothedKBps || undefined,
        retrying: true
      });
    });

    const swCacheTag = res.headers.get("X-USP-Cache");

    if (res.status === 206) {
      mimeType = res.headers.get("content-type") || mimeType;
      const rangeTotal = parseContentRangeTotal(res.headers.get("content-range"));
      if (rangeTotal > 0) totalBytes = rangeTotal;

      const chunkBuf = await res.arrayBuffer();
      if (chunkBuf.byteLength === 0) break;

      const elapsedSec = Math.max(0.05, (performance.now() - t0) / 1000);
      if (swCacheTag !== "hit") {
        const instKBps = chunkBuf.byteLength / 1024 / elapsedSec;
        smoothedKBps = smoothedKBps > 0 ? smoothedKBps * 0.6 + instKBps * 0.4 : instKBps;
      }

      // If SW already persisted this chunk ("hit" or "stored"), skip redundant IDB write!
      let updatedMeta: VideoCacheMeta | null = null;
      if (swCacheTag === "hit" || swCacheTag === "stored") {
        updatedMeta = await getVideoCacheMeta(url);
      }
      if (!updatedMeta) {
        updatedMeta = await saveChunkAtomic(
          key,
          version,
          nextIdx,
          chunkBuf,
          totalBytes || rangeStart + chunkBuf.byteLength,
          mimeType
        );
        if (!updatedMeta) {
          memFallback.set(nextIdx, chunkBuf);
        }
      }

      const downloadedBytes = updatedMeta
        ? updatedMeta.downloadedBytes
        : Array.from(memFallback.values()).reduce((s, b) => s + b.byteLength, 0);
      const isDone = updatedMeta
        ? updatedMeta.complete
        : totalBytes > 0 && downloadedBytes >= totalBytes;
      const pct =
        totalBytes > 0
          ? isDone
            ? 100
            : Math.min(99, Math.round((downloadedBytes / totalBytes) * 100))
          : 50;

      const progObj: VideoDownloadProgress = {
        downloadedBytes,
        totalBytes,
        percent: pct,
        complete: isDone,
        speedKBps: smoothedKBps > 0 ? Math.round(smoothedKBps) : undefined
      };
      onProgress?.(progObj);
      emitProgress(key, progObj);

      if (isDone) break;
    } else if (res.status === 200) {
      // Upstream ignored Range -> read streamed body incrementally
      mimeType = res.headers.get("content-type") || mimeType;
      const cl = Number(res.headers.get("content-length") || 0);
      if (cl > 0) totalBytes = cl;

      if (res.body && typeof res.body.getReader === "function") {
        const reader = res.body.getReader();
        const streamParts: Uint8Array[] = [];
        let received = 0;
        const streamStart = performance.now();
        while (true) {
          if (signal?.aborted) {
            await reader.cancel().catch(() => {});
            throw new DOMException("Download paused", "AbortError");
          }
          const { done, value } = await reader.read();
          if (done) break;
          if (value && value.byteLength > 0) {
            streamParts.push(value);
            received += value.byteLength;
            const elapsed = Math.max(0.1, (performance.now() - streamStart) / 1000);
            const pct = totalBytes > 0 ? Math.min(99, Math.round((received / totalBytes) * 100)) : 50;
            onProgress?.({
              downloadedBytes: received,
              totalBytes: totalBytes || received,
              percent: pct,
              complete: false,
              speedKBps: Math.round(received / 1024 / elapsed)
            });
          }
        }
        const merged = new Uint8Array(received);
        let offset = 0;
        for (const p of streamParts) {
          merged.set(p, offset);
          offset += p.byteLength;
        }
        await persistFullBufferAsChunks(url, merged.buffer, mimeType);
        return new Blob([merged.buffer], { type: mimeType });
      } else {
        const fullBuf = await res.arrayBuffer();
        await persistFullBufferAsChunks(url, fullBuf, mimeType);
        return new Blob([fullBuf], { type: mimeType });
      }
    } else if (res.status === 416) {
      break;
    } else {
      throw new Error(`HTTP ${res.status}`);
    }
  }

  const finalBlob = await assembleCachedVideoBlob(url);
  if (finalBlob) {
    const doneProg: VideoDownloadProgress = {
      downloadedBytes: finalBlob.size,
      totalBytes: finalBlob.size,
      percent: 100,
      complete: true
    };
    onProgress?.(doneProg);
    emitProgress(key, doneProg);
    return finalBlob;
  }

  if (memFallback.size > 0) {
    const ordered = Array.from(memFallback.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([, buf]) => buf);
    return new Blob(ordered, { type: mimeType });
  }
  throw new Error("Could not assemble downloaded video");
}
