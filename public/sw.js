// ==============================================================================
// المنصة التعليمية الموحدة — عامل الخدمة للأوفلاين وبث الفيديو بدون تكرار (PWA SW)
// Two-Tier + Protected Offline Pack Caches · Same-Origin + Cloudflare R2 CORS Safe
// Unified 256KB IndexedDB Chunk Proxy for /videos/*.mp4 (Zero Double Bandwidth!)
// ==============================================================================

const RUNTIME_PREFIX = "usp-runtime-";
const OFFLINE_PREFIX = "usp-offline-";
const CORE = "usp-core-v81";
const RUNTIME = "usp-runtime-v81";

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
  "./data/subjects.json"
];

const inFlightVideoChunks = new Map();
let videoDbPromise = null;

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

function getScopedIndexUrl() {
  return new URL("./index.html", self.registration.scope).href;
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
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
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
    return null;
  }
}

async function clearVideoKey(key) {
  const db = await openVideoDb();
  if (!db) return;
  try {
    const oldMeta = await getVideoMeta(key);
    const tx = db.transaction([VIDEO_META_STORE, VIDEO_CHUNK_STORE], "readwrite");
    tx.objectStore(VIDEO_META_STORE).delete(key);
    const chunkStore = tx.objectStore(VIDEO_CHUNK_STORE);
    const toDel = Array.isArray(oldMeta?.storedChunks) ? oldMeta.storedChunks : [];
    for (const idx of toDel) {
      chunkStore.delete(`${key}::${idx}`);
    }
    await new Promise((resolve) => {
      tx.oncomplete = resolve;
      tx.onerror = resolve;
      tx.onabort = resolve;
    });
  } catch {
    // ignore cleanup failure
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

      chunkStore.put({
        k: `${key}::${index}`,
        key,
        index,
        data,
        size: data.byteLength
      });

      const getReq = metaStore.get(key);
      let updatedMeta = null;
      getReq.onsuccess = () => {
        const prev = getReq.result;
        const sameFile =
          prev &&
          prev.totalBytes === totalBytes &&
          (!version || !prev.version || prev.version === version);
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
  try {
    if (typeof BroadcastChannel !== "undefined") {
      const ch = new BroadcastChannel("usp-video-cache");
      ch.postMessage(msg);
      ch.close();
    }
  } catch {
    // ignore
  }
  self.clients
    .matchAll({ type: "window", includeUncontrolled: true })
    .then((list) => {
      for (const client of list) {
        try {
          client.postMessage(msg);
        } catch {
          // ignore
        }
      }
    })
    .catch(() => {});
}

function parseContentRangeTotal(val) {
  if (!val) return 0;
  const m = val.match(/\/(\d+)\s*$/);
  return m ? Number(m[1]) : 0;
}

async function fetchRangeWithRetry(url, rangeStart, rangeEnd, retries = 2) {
  let lastErr = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 22000);
    try {
      const res = await fetch(url, {
        headers: { Range: `bytes=${rangeStart}-${rangeEnd}` },
        cache: "default",
        signal: ctrl.signal
      });
      clearTimeout(timer);
      if (res.status === 206 || res.status === 200 || res.status === 416) {
        return res;
      }
      lastErr = new Error(`HTTP ${res.status}`);
    } catch (err) {
      clearTimeout(timer);
      lastErr = err;
    }
    if (attempt < retries) {
      await new Promise((r) => setTimeout(r, 900 * (attempt + 1)));
    }
  }
  throw lastErr || new Error("Video chunk fetch failed");
}

function getOrFetchChunk(fullUrl, key, version, chunkIndex, knownTotalBytes) {
  const flightKey = `${key}::${version}::${chunkIndex}`;
  const existing = inFlightVideoChunks.get(flightKey);
  if (existing) return existing;

  const task = (async () => {
    const cached = await getVideoChunk(key, chunkIndex);
    if (cached) {
      const meta = await getVideoMeta(key);
      if (meta && meta.totalBytes > 0 && (!version || !meta.version || meta.version === version)) {
        return { data: cached, totalBytes: meta.totalBytes, mimeType: meta.mimeType, fromCache: true };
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
      const totalBytes = parseContentRangeTotal(res.headers.get("content-range")) || knownTotalBytes;
      const buf = await res.arrayBuffer();
      if (totalBytes > 0 && buf.byteLength > 0) {
        const meta = await saveVideoChunkAtomic(key, version, chunkIndex, buf, totalBytes, mimeType);
        if (meta) broadcastVideoProgress(meta);
        return { data: buf, totalBytes, mimeType, fromCache: false };
      }
    }
    // Upstream did not support 206 (e.g. non-range proxy)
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
  const key = url.pathname;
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

    // If we don't know totalBytes yet, fetch the requested chunk (or chunk 0) once to learn exact size!
    let preloadedFirst = null;
    if (!meta || !meta.totalBytes) {
      const firstRes = await getOrFetchChunk(req.url, key, version, startChunk, 0);
      if (firstRes.fallbackResponse) return firstRes.fallbackResponse;
      preloadedFirst = { index: startChunk, ...firstRes };
      meta = await getVideoMeta(key);
      if (!meta || !meta.totalBytes) {
        meta = {
          key,
          version,
          totalBytes: firstRes.totalBytes,
          chunkSize: VIDEO_CHUNK_SIZE,
          totalChunks: Math.ceil(firstRes.totalBytes / VIDEO_CHUNK_SIZE),
          storedChunks: [startChunk],
          downloadedBytes: firstRes.data.byteLength,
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
        // Small bounded probe (Safari bytes=0-1, moov header, or Downloader exact 256KB chunk)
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
        // Uncached large bounded request -> cap to 1 single 256KB chunk to prevent slow-net waste!
        serveEnd = Math.min(clampedEnd, (startChunk + 1) * VIDEO_CHUNK_SIZE - 1, totalBytes - 1);
      }
    } else {
      // Open-ended Range (e.g. <video> sending bytes=0-):
      // - Local IDB HIT: serve up to 4 contiguous cached chunks (1 MB) in <3ms (0 network!)
      // - Cache MISS: fetch ONLY 1 aligned 256 KB chunk (~2.5s on 100 KB/s, zero wasted read-ahead!)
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

    for (let c = startChunk; c <= endChunk; c++) {
      let chunkData;
      if (preloadedFirst && preloadedFirst.index === c) {
        chunkData = preloadedFirst.data;
        if (!preloadedFirst.fromCache) allFromCache = false;
      } else {
        const resChunk = await getOrFetchChunk(req.url, key, version, c, totalBytes);
        if (resChunk.fallbackResponse) return resChunk.fallbackResponse;
        chunkData = resChunk.data;
        if (!resChunk.fromCache) allFromCache = false;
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
    const actualEnd = reqStart + finalSlice.byteLength - 1;

    return new Response(finalSlice, {
      status: 206,
      statusText: "Partial Content",
      headers: {
        "Content-Type": meta.mimeType || "video/mp4",
        "Accept-Ranges": "bytes",
        "Content-Range": `bytes ${reqStart}-${actualEnd}/${totalBytes}`,
        "Content-Length": String(finalSlice.byteLength),
        "Cache-Control": "no-store",
        "X-USP-Cache": allFromCache ? "hit" : "stored"
      }
    });
  } catch {
    // Bulletproof fallback: if IDB or Range proxy hits any unexpected error, let native fetch handle it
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

      // ترحيل الشرائح (المحلية و R2) والأيقونات وترجمات الفيديوهات من كاش التشغيل السابق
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
                u.pathname.endsWith(".captions.json")
              );
            });

            for (let b = 0; b < slideReqs.length; b += 10) {
              const batch = slideReqs.slice(b, b + 10);
              await Promise.all(
                batch.map(async (req) => {
                  try {
                    const res = await oldC.match(req);
                    if (res) await targetRuntime.put(req, res);
                  } catch {
                    // تجاهل الملف الفردي التالف أثناء الترحيل
                  }
                })
              );
            }
          } catch {
            // تجاهل تعذر قراءة كاش قديم
          }
        }
      }

      // حذف الكاشات القديمة مع حماية كاشات حزم الأوفلاين الدائمة (usp-offline-*)
      await Promise.all(
        keys.map((k) => {
          if (k !== CORE && k !== RUNTIME && !k.startsWith(OFFLINE_PREFIX)) {
            return caches.delete(k);
          }
          return null;
        })
      );

      // تنظيف قاعدة كاش الفيديو القديمة (v1) لمنع ازدواج التخزين على الجوال
      try {
        if (typeof indexedDB !== "undefined") {
          indexedDB.deleteDatabase("usp_video_cache_v1");
        }
      } catch {
        // ignore
      }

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

  // عدم اعتراض الطلبات الخارجية عدا سلايدات Cloudflare R2 المعتمدة
  if (url.origin !== self.location.origin && !isR2Slide) return;

  // عدم اعتراض واجهات الـ API أو وحدات التطوير
  if (
    url.origin === self.location.origin &&
    (url.pathname.startsWith("/api/") ||
      url.pathname.startsWith("/src/") ||
      url.pathname.startsWith("/@") ||
      url.pathname.startsWith("/node_modules/"))
  ) {
    return;
  }

  // 0-أ. بث وتحميل فيديوهات الشرح الموحّد (/videos/*.mp4) — 0 بايت استهلاك مكرر!
  if (url.origin === self.location.origin && /\/videos\/.+\.mp4$/i.test(url.pathname)) {
    e.respondWith(handleVideoStreamRequest(req, url));
    return;
  }

  // 0-ب. ملفات الترجمة التفاعلية للفيديو (/videos/*.captions.json) — كاش أوفلاين
  if (url.origin === self.location.origin && /\/videos\/.+\.captions\.json$/i.test(url.pathname)) {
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
          .catch(() => new Response("{}", { status: 503, headers: { "Content-Type": "application/json" } }));
      })
    );
    return;
  }

  // عدم اعتراض أي طلب Range عشوائي آخر خارج /videos/*.mp4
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

  // 2. ملفات البيانات (/data/ و /videos/manifest.json): الشبكة أولاً مع fallback للكاش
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

  // 3. السلايدات وصور السبورة وصفحات الكتب والوسائط (/slides/, /boards/, /assets/, webp, png, woff2)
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
