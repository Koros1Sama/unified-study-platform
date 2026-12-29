// ==============================================================================
// المنصة التعليمية الموحدة — عامل الخدمة للأوفلاين وبث الفيديو بدون تكرار (PWA SW)
// Two-Tier + Protected Offline Pack Caches · Same-Origin + Cloudflare R2 CORS Safe
// Unified 256KB IndexedDB Chunk Proxy for /videos/*.mp4 (Zero Double Bandwidth!)
// ==============================================================================

const RUNTIME_PREFIX = "usp-runtime-";
const OFFLINE_PREFIX = "usp-offline-";
const CORE = "usp-core-v100";
const RUNTIME = "usp-runtime-v100";

const VIDEO_DB_NAME = "usp_video_cache_v2";
const VIDEO_DB_VERSION = 1;
const VIDEO_META_STORE = "meta";
const VIDEO_CHUNK_STORE = "chunks";
const VIDEO_CHUNK_SIZE = 256 * 1024; // 256 KB aligned chunks (~2.5s on 100 KB/s Yemen net!)
const VIDEO_CACHE_MAX_SERVE_CHUNKS = 4; // Up to 1 MB per local IDB hit

const CORE_ASSETS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./favicon.ico",
  "./icons/icon.svg",
  "./icons/icon-32.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/pip/pip-hero-carbon.svg",
  "./icons/pip/pip-hero-ceramic.svg",
  "./data/subjects.json"
];

const inFlightVideoChunks = new Map();
let videoDbPromise = null;
let sharedBroadcastChannel = null;

function isHtmlResponse(res) {
  const ct = (res.headers.get("content-type") || "").toLowerCase();
  return ct.includes("text/html");
}

function isAllowedR2SlideUrl(url) {
  return (
    url.protocol === "https:" &&
    url.hostname.endsWith(".r2.dev") &&
    url.pathname.includes("/slides/")
  );
}

function isAllowedR2VideoUrl(url) {
  return (
    url.protocol === "https:" &&
    url.hostname.endsWith(".r2.dev") &&
    url.pathname.includes("/videos/")
  );
}

function normalizeVideoCachePath(pathname) {
  const idx = pathname.indexOf("/videos/");
  return idx >= 0 ? pathname.slice(idx) : pathname;
}

function getScopedIndexUrl() {
  return new URL("./index.html", self.registration.scope).href;
}

function getBroadcastChannel() {
  if (typeof BroadcastChannel === "undefined") return null;
  if (!sharedBroadcastChannel) {
    try {
      sharedBroadcastChannel = new BroadcastChannel("usp-video-cache");
    } catch {
      return null;
    }
  }
  return sharedBroadcastChannel;
}

// ==============================================================================
// Unified 256KB Video Chunk Store (Shared 1:1 with src/lib/videoDownloadCache.ts)
// ==============================================================================
function openVideoDb() {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  if (videoDbPromise) return videoDbPromise;
  videoDbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(VIDEO_DB_NAME, VIDEO_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(VIDEO_META_STORE)) {
          db.createObjectStore(VIDEO_META_STORE, { keyPath: "key" });
        }
        if (!db.objectStoreNames.contains(VIDEO_CHUNK_STORE)) {
          db.createObjectStore(VIDEO_CHUNK_STORE, { keyPath: "k" });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        // Reset cached promise whenever WebKit/Android closes or upgrades an idle IDB connection
        db.onclose = () => {
          videoDbPromise = null;
        };
        db.onversionchange = () => {
          try {
            db.close();
          } catch {}
          videoDbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        videoDbPromise = null;
        resolve(null);
      };
      req.onblocked = () => {
        videoDbPromise = null;
        resolve(null);
      };
    } catch {
      videoDbPromise = null;
      resolve(null);
    }
  });
  return videoDbPromise;
}

function idbGet(store, key) {
  return new Promise((resolve) => {
    try {
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

async function getVideoMeta(key) {
  const db = await openVideoDb();
  if (!db) return null;
  try {
    const tx = db.transaction(VIDEO_META_STORE, "readonly");
    return (await idbGet(tx.objectStore(VIDEO_META_STORE), key)) || null;
  } catch {
    videoDbPromise = null;
    return null;
  }
}

async function getVideoChunk(key, index) {
  const db = await openVideoDb();
  if (!db) return null;
  try {
    const tx = db.transaction(VIDEO_CHUNK_STORE, "readonly");
    const rec = await idbGet(tx.objectStore(VIDEO_CHUNK_STORE), `${key}::${index}`);
    return rec && rec.data ? rec.data : null;
  } catch {
    videoDbPromise = null;
    return null;
  }
}

function chunkKeyRangeFor(key) {
  return IDBKeyRange.bound(`${key}::`, `${key}::\uffff`);
}

async function clearVideoKey(key) {
  const db = await openVideoDb();
  if (!db) return;
  try {
    const tx = db.transaction([VIDEO_META_STORE, VIDEO_CHUNK_STORE], "readwrite");
    tx.objectStore(VIDEO_META_STORE).delete(key);
    tx.objectStore(VIDEO_CHUNK_STORE).delete(chunkKeyRangeFor(key));
    await new Promise((resolve) => {
      tx.oncomplete = resolve;
      tx.onerror = resolve;
      tx.onabort = resolve;
    });
  } catch {
    videoDbPromise = null;
  }
}

function computeDownloadedBytes(storedChunks, totalBytes, chunkSize, totalChunks) {
  if (!totalBytes || !Array.isArray(storedChunks) || storedChunks.length === 0) return 0;
  const lastIdx = totalChunks - 1;
  const lastSize = totalBytes - lastIdx * chunkSize;
  let sum = 0;
  for (const idx of storedChunks) {
    sum += idx === lastIdx ? lastSize : chunkSize;
  }
  return Math.min(totalBytes, sum);
}

async function saveVideoChunkAtomic(key, version, index, data, totalBytes, mimeType) {
  const db = await openVideoDb();
  if (!db) return null;
  const totalChunks = Math.max(1, Math.ceil(totalBytes / VIDEO_CHUNK_SIZE));
  return new Promise((resolve) => {
    try {
      const tx = db.transaction([VIDEO_CHUNK_STORE, VIDEO_META_STORE], "readwrite");
      const metaStore = tx.objectStore(VIDEO_META_STORE);
      const chunkStore = tx.objectStore(VIDEO_CHUNK_STORE);

      const getReq = metaStore.get(key);
      let updatedMeta = null;
      getReq.onsuccess = () => {
        const prev = getReq.result;
        const sameFile =
          prev &&
          prev.totalBytes === totalBytes &&
          (!version || !prev.version || prev.version === version);

        // If totalBytes or version changed, atomically purge all stale chunks before writing new one!
        if (prev && !sameFile) {
          chunkStore.delete(chunkKeyRangeFor(key));
        }

        chunkStore.put({
          k: `${key}::${index}`,
          key,
          index,
          data,
          size: data.byteLength
        });

        const set = new Set(sameFile && Array.isArray(prev.storedChunks) ? prev.storedChunks : []);
        set.add(index);
        const storedChunks = Array.from(set).sort((a, b) => a - b);
        const downloadedBytes = computeDownloadedBytes(
          storedChunks,
          totalBytes,
          VIDEO_CHUNK_SIZE,
          totalChunks
        );
        updatedMeta = {
          key,
          version: version || (sameFile ? prev.version : "") || "",
          totalBytes,
          chunkSize: VIDEO_CHUNK_SIZE,
          totalChunks,
          storedChunks,
          downloadedBytes,
          complete: storedChunks.length >= totalChunks && totalBytes > 0,
          mimeType: mimeType || prev?.mimeType || "video/mp4",
          updatedAt: Date.now()
        };
        metaStore.put(updatedMeta);
      };

      tx.oncomplete = () => resolve(updatedMeta);
      tx.onerror = () => resolve(null);
      tx.onabort = () => resolve(null);
    } catch {
      videoDbPromise = null;
      resolve(null);
    }
  });
}

function broadcastVideoProgress(meta) {
  if (!meta || !meta.totalBytes) return;
  const percent = meta.complete
    ? 100
    : Math.min(99, Math.round((meta.downloadedBytes / meta.totalBytes) * 100));
  const msg = {
    type: "usp-video-cache-progress",
    key: meta.key,
    downloadedBytes: meta.downloadedBytes,
    totalBytes: meta.totalBytes,
    percent,
    complete: meta.complete
  };
  const ch = getBroadcastChannel();
  if (ch) {
    try {
      ch.postMessage(msg);
      return;
    } catch {
      sharedBroadcastChannel = null;
    }
  }
  self.clients
    .matchAll({ type: "window", includeUncontrolled: true })
    .then((list) => {
      for (const client of list) {
        try {
          client.postMessage(msg);
        } catch {}
      }
    })
    .catch(() => {});
}

function parseContentRange(val) {
  if (!val) return null;
  const m = val.match(/^bytes\s+(\d+)-(\d+)\/(\d+)$/i);
  if (!m) return null;
  return { start: Number(m[1]), end: Number(m[2]), total: Number(m[3]) };
}

class NetworkChunkError extends Error {
  constructor(message) {
    super(message);
    this.name = "NetworkChunkError";
  }
}

async function fetchRangeWithRetry(url, rangeStart, rangeEnd, retries = 2) {
  let lastErr = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (self.navigator && self.navigator.onLine === false) {
      throw new NetworkChunkError("Offline");
    }
    const ctrl = new AbortController();
    // Generous 40s timeout for 256 KB chunk so congested 10-20 KB/s Yemen links never waste partial bytes!
    const timer = setTimeout(() => ctrl.abort(), 40000);
    try {
      const isCrossOrigin = new URL(url, self.location.href).origin !== self.location.origin;
      const res = await fetch(url, {
        headers: { Range: `bytes=${rangeStart}-${rangeEnd}` },
        cache: "default",
        signal: ctrl.signal,
        ...(isCrossOrigin ? { mode: "cors", credentials: "omit" } : {})
      });
      clearTimeout(timer);
      if (res.status === 206 || res.status === 200 || res.status === 416) {
        return res;
      }
      lastErr = new NetworkChunkError(`HTTP ${res.status}`);
    } catch (err) {
      clearTimeout(timer);
      lastErr = err;
    }
    if (attempt < retries && (!self.navigator || self.navigator.onLine !== false)) {
      await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
    }
  }
  throw new NetworkChunkError(lastErr?.message || "Video chunk fetch failed");
}

function getOrFetchChunk(fullUrl, key, version, chunkIndex, knownTotalBytes) {
  const flightKey = `${key}::${version}::${chunkIndex}`;
  const existing = inFlightVideoChunks.get(flightKey);
  if (existing) return existing;

  const task = (async () => {
    // Check meta membership BEFORE reading chunk bytes so orphaned stale chunks can NEVER be served!
    const metaBefore = await getVideoMeta(key);
    if (
      metaBefore &&
      metaBefore.totalBytes > 0 &&
      (!version || !metaBefore.version || metaBefore.version === version) &&
      Array.isArray(metaBefore.storedChunks) &&
      metaBefore.storedChunks.includes(chunkIndex)
    ) {
      const cached = await getVideoChunk(key, chunkIndex);
      if (cached && cached.byteLength > 0) {
        return {
          data: cached,
          totalBytes: metaBefore.totalBytes,
          mimeType: metaBefore.mimeType,
          fromCache: true,
          persisted: true
        };
      }
    }

    const cStart = chunkIndex * VIDEO_CHUNK_SIZE;
    const cEnd =
      knownTotalBytes > 0
        ? Math.min(knownTotalBytes - 1, cStart + VIDEO_CHUNK_SIZE - 1)
        : cStart + VIDEO_CHUNK_SIZE - 1;

    const res = await fetchRangeWithRetry(fullUrl, cStart, cEnd, 2);
    if (res.status === 206) {
      const mimeType = res.headers.get("content-type") || "video/mp4";
      const parsedCr = parseContentRange(res.headers.get("content-range"));
      const totalBytes = parsedCr?.total || knownTotalBytes;
      const buf = await res.arrayBuffer();
      const expectedLen =
        totalBytes > 0 ? Math.min(VIDEO_CHUNK_SIZE, Math.max(0, totalBytes - cStart)) : buf.byteLength;
      const rangeMatches = !parsedCr || parsedCr.start === cStart;
      const lenMatches = expectedLen > 0 && buf.byteLength === expectedLen;

      if (totalBytes > 0 && buf.byteLength > 0 && rangeMatches && lenMatches) {
        const savedMeta = await saveVideoChunkAtomic(key, version, chunkIndex, buf, totalBytes, mimeType);
        if (savedMeta) broadcastVideoProgress(savedMeta);
        return {
          data: buf,
          totalBytes,
          mimeType,
          fromCache: false,
          persisted: Boolean(savedMeta)
        };
      }
      if (buf.byteLength > 0 && totalBytes > 0 && rangeMatches) {
        // Proxy returned a shorter/unexpected 206 — serve bytes without poisoning persistent cache
        return { data: buf, totalBytes, mimeType, fromCache: false, persisted: false };
      }
    }
    return { fallbackResponse: res };
  })();

  inFlightVideoChunks.set(flightKey, task);
  task.finally(() => {
    if (inFlightVideoChunks.get(flightKey) === task) {
      inFlightVideoChunks.delete(flightKey);
    }
  });
  return task;
}

async function handleVideoStreamRequest(req, url) {
  const key = normalizeVideoCachePath(url.pathname);
  const version = url.searchParams.get("v") || "";
  const rangeHeader = req.headers.get("range");

  try {
    let meta = await getVideoMeta(key);
    // Invalidate stale cached chunks if a video MP4 was re-rendered with a new ?v= version!
    if (meta && version && meta.version && meta.version !== version) {
      await clearVideoKey(key);
      meta = null;
    }

    // Non-Range GET (rare): serve full assembled Blob if 100% cached, else native network
    if (!rangeHeader) {
      if (meta && meta.complete && meta.totalChunks > 0) {
        const parts = [];
        let ok = true;
        for (let i = 0; i < meta.totalChunks; i++) {
          const buf = await getVideoChunk(key, i);
          if (!buf) {
            ok = false;
            break;
          }
          parts.push(buf);
        }
        if (ok) {
          const blob = new Blob(parts, { type: meta.mimeType || "video/mp4" });
          return new Response(blob, {
            status: 200,
            headers: {
              "Content-Type": meta.mimeType || "video/mp4",
              "Accept-Ranges": "bytes",
              "Content-Length": String(blob.size),
              "Cache-Control": "no-store",
              "Access-Control-Allow-Origin": "*",
              "Access-Control-Expose-Headers": "Content-Range, Content-Length, Accept-Ranges, X-USP-Cache",
              "X-USP-Cache": "hit"
            }
          });
        }
      }
      return fetch(req);
    }

    const m = rangeHeader.match(/^bytes=(\d+)-(\d*)$/i);
    if (!m) {
      return fetch(req);
    }

    const reqStart = Number(m[1]);
    const reqEnd = m[2] !== "" ? Number(m[2]) : null;
    if (!Number.isFinite(reqStart) || reqStart < 0) {
      return fetch(req);
    }

    const startChunk = Math.floor(reqStart / VIDEO_CHUNK_SIZE);

    let preloadedFirst = null;
    if (!meta || !meta.totalBytes) {
      const firstRes = await getOrFetchChunk(req.url, key, version, startChunk, 0);
      if (firstRes.fallbackResponse) {
        if (firstRes.fallbackResponse.status === 200 && reqStart > 0) {
          return new Response(null, { status: 502 });
        }
        return firstRes.fallbackResponse.clone();
      }
      preloadedFirst = { index: startChunk, ...firstRes };
      meta = await getVideoMeta(key);
      if (!meta || !meta.totalBytes) {
        meta = {
          key,
          version,
          totalBytes: firstRes.totalBytes,
          chunkSize: VIDEO_CHUNK_SIZE,
          totalChunks: Math.ceil(firstRes.totalBytes / VIDEO_CHUNK_SIZE),
          storedChunks: firstRes.persisted ? [startChunk] : [],
          downloadedBytes: firstRes.persisted ? firstRes.data.byteLength : 0,
          complete: false,
          mimeType: firstRes.mimeType
        };
      }
    }

    const totalBytes = meta.totalBytes;
    if (reqStart >= totalBytes) {
      return new Response(null, {
        status: 416,
        headers: { "Content-Range": `bytes */${totalBytes}` }
      });
    }

    const storedSet = new Set(Array.isArray(meta.storedChunks) ? meta.storedChunks : []);
    const startCached = storedSet.has(startChunk);
    const totalChunks = Math.max(1, Math.ceil(totalBytes / VIDEO_CHUNK_SIZE));

    let serveEnd;
    if (reqEnd !== null && Number.isFinite(reqEnd)) {
      const clampedEnd = Math.min(reqEnd, totalBytes - 1);
      if (clampedEnd - reqStart + 1 <= 2 * VIDEO_CHUNK_SIZE) {
        serveEnd = clampedEnd;
      } else if (startCached) {
        let lastCached = startChunk;
        while (
          lastCached + 1 < totalChunks &&
          lastCached - startChunk + 1 < VIDEO_CACHE_MAX_SERVE_CHUNKS &&
          storedSet.has(lastCached + 1)
        ) {
          lastCached++;
        }
        serveEnd = Math.min(clampedEnd, (lastCached + 1) * VIDEO_CHUNK_SIZE - 1, totalBytes - 1);
      } else {
        serveEnd = Math.min(clampedEnd, (startChunk + 1) * VIDEO_CHUNK_SIZE - 1, totalBytes - 1);
      }
    } else {
      if (startCached) {
        let lastCached = startChunk;
        while (
          lastCached + 1 < totalChunks &&
          lastCached - startChunk + 1 < VIDEO_CACHE_MAX_SERVE_CHUNKS &&
          storedSet.has(lastCached + 1)
        ) {
          lastCached++;
        }
        serveEnd = Math.min(totalBytes - 1, (lastCached + 1) * VIDEO_CHUNK_SIZE - 1);
      } else {
        serveEnd = Math.min(totalBytes - 1, (startChunk + 1) * VIDEO_CHUNK_SIZE - 1);
      }
    }

    if (serveEnd < reqStart) serveEnd = reqStart;

    const endChunk = Math.floor(serveEnd / VIDEO_CHUNK_SIZE);
    const outLen = serveEnd - reqStart + 1;
    const outBytes = new Uint8Array(outLen);
    let outOffset = 0;
    let allFromCache = true;
    let allPersisted = true;

    for (let c = startChunk; c <= endChunk; c++) {
      let chunkData;
      if (preloadedFirst && preloadedFirst.index === c) {
        chunkData = preloadedFirst.data;
        if (!preloadedFirst.fromCache) allFromCache = false;
        if (!preloadedFirst.persisted) allPersisted = false;
      } else {
        const resChunk = await getOrFetchChunk(req.url, key, version, c, totalBytes);
        if (resChunk.fallbackResponse) {
          if (resChunk.fallbackResponse.status === 200 && reqStart > 0) {
            return new Response(null, { status: 502 });
          }
          return resChunk.fallbackResponse.clone();
        }
        chunkData = resChunk.data;
        if (!resChunk.fromCache) allFromCache = false;
        if (!resChunk.persisted) allPersisted = false;
      }

      const chunkGlobalStart = c * VIDEO_CHUNK_SIZE;
      const sliceStart = Math.max(0, reqStart - chunkGlobalStart);
      const sliceEnd = Math.min(chunkData.byteLength, serveEnd - chunkGlobalStart + 1);
      if (sliceEnd > sliceStart) {
        outBytes.set(new Uint8Array(chunkData, sliceStart, sliceEnd - sliceStart), outOffset);
        outOffset += sliceEnd - sliceStart;
      }
    }

    const finalSlice = outOffset === outLen ? outBytes : outBytes.subarray(0, outOffset);
    if (finalSlice.byteLength === 0) {
      return new Response(null, {
        status: 416,
        headers: { "Content-Range": `bytes */${totalBytes}` }
      });
    }
    const actualEnd = reqStart + finalSlice.byteLength - 1;
    const cacheTag = allFromCache ? "hit" : allPersisted ? "stored" : "bypass";

    return new Response(finalSlice, {
      status: 206,
      statusText: "Partial Content",
      headers: {
        "Content-Type": meta.mimeType || "video/mp4",
        "Accept-Ranges": "bytes",
        "Content-Range": `bytes ${reqStart}-${actualEnd}/${totalBytes}`,
        "Content-Length": String(finalSlice.byteLength),
        "Cache-Control": "no-store",
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Expose-Headers": "Content-Range, Content-Length, Accept-Ranges, X-USP-Cache",
        "X-USP-Cache": cacheTag
      }
    });
  } catch (err) {
    // If our chunk fetch already exhausted retries or device is offline, do NOT trigger a 4th raw uncached stream!
    if (err && err.name === "NetworkChunkError") {
      return new Response("", { status: 503, statusText: "Service Unavailable" });
    }
    // Unexpected non-network error (e.g. broken IDB env) -> let native fetch serve cleanly
    return fetch(req);
  }
}

// ==============================================================================
// Service Worker Lifecycle
// ==============================================================================
self.addEventListener("install", (e) => {
  e.waitUntil(
    caches
      .open(CORE)
      .then((c) => c.addAll(CORE_ASSETS))
      .catch((err) => console.warn("PWA: Could not pre-cache all core assets", err))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    (async () => {
      const keys = await caches.keys();
      const targetRuntime = await caches.open(RUNTIME);

      for (const k of keys) {
        if (k.startsWith(RUNTIME_PREFIX) && k !== RUNTIME) {
          try {
            const oldC = await caches.open(k);
            const oldReqs = await oldC.keys();
            const slideReqs = oldReqs.filter((req) => {
              const u = new URL(req.url);
              if (u.pathname.startsWith("/src/")) return false;
              return (
                u.pathname.includes("/slides/") ||
                u.pathname.includes("/icons/") ||
                (u.pathname.endsWith(".captions.json") && u.searchParams.has("v"))
              );
            });

            for (let b = 0; b < slideReqs.length; b += 10) {
              const batch = slideReqs.slice(b, b + 10);
              await Promise.all(
                batch.map(async (req) => {
                  try {
                    const res = await oldC.match(req);
                    if (res) await targetRuntime.put(req, res);
                  } catch {}
                })
              );
            }
          } catch {}
        }
      }

      await Promise.all(
        keys.map((k) => {
          if (k !== CORE && k !== RUNTIME && !k.startsWith(OFFLINE_PREFIX)) {
            return caches.delete(k);
          }
          return null;
        })
      );

      try {
        if (typeof indexedDB !== "undefined") {
          indexedDB.deleteDatabase("usp_video_cache_v1");
        }
      } catch {}

      await self.clients.claim();
    })()
  );
});

async function matchAnyCache(req, ignoreSearch = false) {
  const direct = await caches.match(req, { ignoreSearch });
  if (direct) return direct;
  if (!ignoreSearch) {
    return caches.match(req, { ignoreSearch: true });
  }
  return undefined;
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  const isR2Slide = isAllowedR2SlideUrl(url);
  const isR2Video = isAllowedR2VideoUrl(url);

  if (url.origin !== self.location.origin && !isR2Slide && !isR2Video) return;

  if (
    url.origin === self.location.origin &&
    (url.pathname.startsWith("/api/") ||
      url.pathname.startsWith("/src/") ||
      url.pathname.startsWith("/@") ||
      url.pathname.startsWith("/node_modules/"))
  ) {
    return;
  }

  // 0-أ. بث وتحميل فيديوهات الشرح الموحّد (/videos/*.mp4 محلياً أو عبر Cloudflare R2) — 0 بايت استهلاك مكرر!
  if ((url.origin === self.location.origin || isR2Video) && /\/videos\/.+\.mp4$/i.test(url.pathname)) {
    e.respondWith(handleVideoStreamRequest(req, url));
    return;
  }

  // 0-ب. ملفات الترجمة التفاعلية للفيديو (/videos/*.captions.json محلياً أو عبر R2) — تراعي ?v= لتحديث النسخ الجديدة
  if ((url.origin === self.location.origin || isR2Video) && /\/videos\/.+\.captions\.json$/i.test(url.pathname)) {
    const isVersionedCap = url.searchParams.has("v");
    const cacheKey = isR2Video ? req.url : req;
    const networkReq = isR2Video ? new Request(req.url, { mode: "cors", credentials: "omit" }) : req;
    e.respondWith(
      caches.match(cacheKey, { ignoreSearch: !isVersionedCap }).then((cached) => {
        if (cached) return cached;
        return fetch(networkReq)
          .then((res) => {
            if (res.ok && res.type !== "opaque" && !isHtmlResponse(res)) {
              const copy = res.clone();
              caches.open(RUNTIME).then((c) => c.put(cacheKey, copy));
            }
            return res;
          })
          .catch(async () => {
            const fallback = await matchAnyCache(cacheKey, true);
            return fallback || new Response("{}", { status: 503, headers: { "Content-Type": "application/json" } });
          });
      })
    );
    return;
  }

  if (req.headers.has("range")) {
    return;
  }

  // 0-ج. طلبات Cloudflare R2 (السلايدات الأصلية والمترجمة + manifest الترجمة)
  if (isR2Slide) {
    if (url.pathname.endsWith("/translation-manifest.json")) {
      e.respondWith(
        fetch(new Request(req.url, { mode: "cors", credentials: "omit" }))
          .then((res) => {
            if (res.ok && res.type !== "opaque" && !isHtmlResponse(res)) {
              const copy = res.clone();
              caches.open(RUNTIME).then((c) => c.put(req.url, copy));
            }
            return res;
          })
          .catch(async () => {
            const cached = await matchAnyCache(req.url, true);
            return cached || new Response("{}", { status: 503, headers: { "Content-Type": "application/json" } });
          })
      );
      return;
    }

    const isVersionedSlide = url.searchParams.has("rv");
    e.respondWith(
      caches.match(req.url, { ignoreSearch: !isVersionedSlide }).then((cached) => {
        if (cached) return cached;
        return fetch(new Request(req.url, { mode: "cors", credentials: "omit" }))
          .then((res) => {
            if (res.ok && res.type !== "opaque" && !isHtmlResponse(res)) {
              const copy = res.clone();
              caches.open(RUNTIME).then((c) => c.put(req.url, copy));
            }
            return res;
          })
          .catch(async () => {
            const fallback = await matchAnyCache(req.url, true);
            return fallback || new Response("", { status: 503, statusText: "Offline" });
          });
      })
    );
    return;
  }

  // 1. طلبات التنقل (صفحات الـ SPA)
  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CORE).then((c) => c.put(getScopedIndexUrl(), copy));
          }
          return res;
        })
        .catch(async () => {
          const match = await matchAnyCache(req, true);
          if (match) return match;
          const fallback = await caches.match(getScopedIndexUrl(), { ignoreSearch: true });
          return fallback || new Response("Offline", { status: 503, statusText: "Offline" });
        })
    );
    return;
  }

  // 2. ملفات البيانات (/data/ و /videos/manifest.json)
  if (url.pathname.includes("/data/") || url.pathname.endsWith("/videos/manifest.json")) {
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok && !isHtmlResponse(res)) {
            const copy = res.clone();
            caches.open(RUNTIME).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(async () => {
          const cached = await matchAnyCache(req, true);
          return cached || new Response("{}", { status: 503, headers: { "Content-Type": "application/json" } });
        })
    );
    return;
  }

  // 3. السلايدات وصور السبورة وصفحات الكتب والوسائط
  if (
    url.pathname.includes("/slides/") ||
    url.pathname.includes("/boards/") ||
    url.pathname.includes("/assets/") ||
    /\.(webp|png|jpg|jpeg|svg|woff2)$/i.test(url.pathname)
  ) {
    e.respondWith(
      matchAnyCache(req, true).then((cached) => {
        if (cached) return cached;
        return fetch(req)
          .then((res) => {
            if (res.ok && !isHtmlResponse(res)) {
              const copy = res.clone();
              caches.open(RUNTIME).then((c) => c.put(req, copy));
            }
            return res;
          })
          .catch(() => new Response("", { status: 503, statusText: "Offline" }));
      })
    );
    return;
  }

  // 4. بقية أصول نفس النطاق
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CORE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(async () => {
        const cached = await matchAnyCache(req, true);
        return cached || new Response("", { status: 503, statusText: "Offline" });
      })
  );
});
