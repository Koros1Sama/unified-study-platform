#!/usr/bin/env node
/**
 * Unified Study Platform — Local LiteParse + OCRia-nano-1.5 Bridge
 * ----------------------------------------------------------------
 * Invoked by `scripts/tg-curriculum-sync.py` and `scripts/extract_slide_words.py`
 * via strict temp-file JSON I/O (`--job <in.json> --out <out.json>`) so worker
 * stdout/native logs can never corrupt structured results.
 *
 * Resolves a globally installed `@llamaindex/liteparse` package dynamically via
 * `pathToFileURL` without adding native binaries to the repository `package.json`.
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

function parseArgs(argv) {
  const out = {};
  for (let i = 2; i < argv.length; i++) {
    const flag = argv[i];
    if (flag === "--job" && i + 1 < argv.length) {
      out.job = argv[++i];
    } else if (flag === "--out" && i + 1 < argv.length) {
      out.out = argv[++i];
    }
  }
  return out;
}

function candidateNodeModulesRoots() {
  const roots = [];
  const push = (dir) => {
    if (dir && !roots.includes(dir)) roots.push(dir);
  };

  if (process.env.LITEPARSE_MODULE_PATH) {
    push(process.env.LITEPARSE_MODULE_PATH);
  }
  if (process.env.NODE_PATH) {
    for (const entry of process.env.NODE_PATH.split(path.delimiter)) {
      push(entry.trim());
    }
  }
  if (process.platform === "win32") {
    if (process.env.APPDATA) {
      push(path.join(process.env.APPDATA, "npm", "node_modules"));
    }
  } else {
    if (process.env.PREFIX) {
      push(path.join(process.env.PREFIX, "lib", "node_modules"));
    }
    push("/usr/local/lib/node_modules");
    push("/usr/lib/node_modules");
  }
  return roots;
}

function findLiteParseEntry() {
  const checkRoot = (root) => {
    if (!root) return "";
    if (root.endsWith("lib.js") && fs.existsSync(root)) return root;
    const direct = path.join(root, "@llamaindex", "liteparse", "dist", "lib.js");
    if (fs.existsSync(direct)) return direct;
    const pkgEntry = path.join(root, "dist", "lib.js");
    if (fs.existsSync(pkgEntry)) return pkgEntry;
    return "";
  };

  for (const root of candidateNodeModulesRoots()) {
    const found = checkRoot(root);
    if (found) return found;
  }

  // Last-resort lookup via npm root -g (runs only if standard locations missed)
  try {
    const cmd = process.platform === "win32" ? "npm.cmd" : "npm";
    const globalRoot = execFileSync(cmd, ["root", "-g"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 8000,
      shell: process.platform === "win32",
    }).trim();
    const found = checkRoot(globalRoot);
    if (found) return found;
  } catch {
    // npm not available or global install missing
  }

  return "";
}

function defaultOcriaModelDir() {
  if (process.env.LITEPARSE_MODEL_DIR) {
    return path.join(process.env.LITEPARSE_MODEL_DIR, "ocria-nano");
  }
  if (process.platform === "win32") {
    const localApp = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
    return path.join(localApp, "liteparse", "models", "ocria-nano");
  }
  return path.join(os.homedir(), ".cache", "liteparse", "models", "ocria-nano");
}

function isOcriaNanoReady() {
  const dir = defaultOcriaModelDir();
  if (!fs.existsSync(path.join(dir, "det.onnx"))) return false;
  if (process.env.ORT_DYLIB_PATH && fs.existsSync(process.env.ORT_DYLIB_PATH)) return true;
  const libName =
    process.platform === "win32"
      ? "onnxruntime.dll"
      : process.platform === "darwin"
        ? "libonnxruntime.dylib"
        : "libonnxruntime.so";
  return fs.existsSync(path.join(dir, "runtime", libName));
}

function compressPageRanges(pageNums) {
  const sorted = Array.from(new Set(pageNums.map(Number).filter((n) => Number.isInteger(n) && n > 0))).sort(
    (a, b) => a - b
  );
  if (!sorted.length) return "";
  const ranges = [];
  let start = sorted[0];
  let prev = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] === prev + 1) {
      prev = sorted[i];
    } else {
      ranges.push(start === prev ? String(start) : `${start}-${prev}`);
      start = prev = sorted[i];
    }
  }
  ranges.push(start === prev ? String(start) : `${start}-${prev}`);
  return ranges.join(",");
}

function summarizeParsedPage(pg) {
  const items = pg?.textItems || [];
  let confNum = 0;
  let confDen = 0;
  for (const ti of items) {
    if (typeof ti.confidence === "number" && Number.isFinite(ti.confidence)) {
      const weight = Math.max(1, String(ti.text || "").trim().length);
      confNum += ti.confidence * weight;
      confDen += weight;
    }
  }
  const blocks = pg?.blocks || [];
  const hasFigureBlock = blocks.some((b) => b.kind === "figure");
  const tableCount = blocks.filter((b) => b.kind === "table").length;
  return {
    pageNum: pg?.pageNum || 1,
    markdown: (pg?.markdown || pg?.text || "").trim(),
    text: (pg?.text || "").trim(),
    meanConfidence: confDen > 0 ? Number((confNum / confDen).toFixed(3)) : null,
    hasFigureBlock,
    tableCount,
  };
}

async function parseSingleImageItem(parser, item) {
  try {
    const res = await parser.parse(item.path);
    return { key: item.key, ok: true, page: res.pages?.[0] || null };
  } catch (err) {
    return { key: item.key, ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

async function runBatchImages(LiteParse, items, parserOpts, maxPool = 4) {
  const results = {};
  if (!items.length) return results;

  const usePool = items.length > 1;
  const poolSize = usePool ? Math.min(maxPool, items.length, Math.max(1, os.cpus().length - 1)) : 1;

  if (usePool) {
    process.env.ORT_INTRA_OP_NUM_THREADS = "1";
  }

  const parser = usePool
    ? new LiteParse({ ...parserOpts, numWorkers: 1 }, { poolSize, parseTimeoutMs: 90000 })
    : new LiteParse(parserOpts);

  try {
    const settled = usePool
      ? await Promise.all(items.map((item) => parseSingleImageItem(parser, item)))
      : [await parseSingleImageItem(parser, items[0])];
    for (const entry of settled) {
      results[entry.key] = entry;
    }
  } finally {
    if (usePool && typeof parser.close === "function") {
      await parser.close();
    }
  }

  return results;
}

async function handlePdfJob(LiteParse, job) {
  const pdfPath = job.pdfPath;
  const maxPages = Math.max(1000, Number(job.totalPages || 1000));
  const ocrBackend = job.ocrBackend || "ocria-nano";
  const dpi = Number(job.dpi || 250);

  const response = {
    ok: true,
    ocriaReady: isOcriaNanoReady(),
    complexity: [],
    pagesByNum: {},
    imageOcrResults: {},
  };

  if (job.runComplexity) {
    const pComplex = new LiteParse({ ocrEnabled: false, ocrBackend: "tesseract", maxPages, quiet: true });
    const raw = await pComplex.isComplex(pdfPath);
    response.complexity = Array.isArray(raw) ? raw : [];
  }

  // 1) Pure single-script 2-column digital pages (fast PDFium without LayoutNet overhead)
  const colRange = compressPageRanges(job.digital2ColPages || []);
  if (colRange) {
    const pCol = new LiteParse({
      ocrEnabled: false,
      ocrBackend: "tesseract",
      imageMode: "off",
      outputFormat: "markdown",
      extractBlocks: true,
      maxPages,
      targetPages: colRange,
      quiet: true,
    });
    const res = await pCol.parse(pdfPath);
    for (const pg of res.pages || []) {
      response.pagesByNum[String(pg.pageNum)] = { ...summarizeParsedPage(pg), source: "liteparse-digital-2col" };
    }
  }

  // 2) Optional LayoutNet + TableNet table extraction on explicit --layout-tables digital pages
  // NOTE: LiteParse only executes OCRia-nano's LayoutNet/TableNet pipeline when ocrEnabled is true.
  const tblRange = compressPageRanges(job.layoutTablePages || []);
  if (tblRange) {
    const pTbl = new LiteParse({
      ocrEnabled: true,
      ocrBackend: "ocria-nano",
      imageMode: "off",
      outputFormat: "markdown",
      extractBlocks: true,
      dpi,
      maxPages,
      targetPages: tblRange,
      quiet: true,
    });
    const res = await pTbl.parse(pdfPath);
    for (const pg of res.pages || []) {
      response.pagesByNum[String(pg.pageNum)] = { ...summarizeParsedPage(pg), source: "liteparse-layout-tables" };
    }
  }

  // 3) Scanned / sparse / invisible-text PDF pages via OCRia-nano-1.5
  const ocrRange = compressPageRanges(job.ocrPages || []);
  if (ocrRange) {
    const pOcr = new LiteParse({
      ocrEnabled: true,
      ocrBackend,
      imageMode: "off",
      outputFormat: "markdown",
      extractBlocks: true,
      dpi,
      maxPages,
      targetPages: ocrRange,
      quiet: true,
    });
    const res = await pOcr.parse(pdfPath);
    for (const pg of res.pages || []) {
      response.pagesByNum[String(pg.pageNum)] = { ...summarizeParsedPage(pg), source: `liteparse-ocr:${ocrBackend}` };
    }
  }

  // 4) Rasterized image OCR (for corrupted-Arabic-CMap PDF pages where direct PDF parse skips OCR)
  const imgTasks = job.imageOcrTasks || [];
  if (imgTasks.length) {
    const rawBatch = await runBatchImages(
      LiteParse,
      imgTasks,
      {
        ocrEnabled: true,
        ocrBackend,
        imageMode: "off",
        outputFormat: "markdown",
        extractBlocks: true,
        dpi,
        quiet: true,
      },
      4
    );
    for (const [k, entry] of Object.entries(rawBatch)) {
      if (entry.ok && entry.page) {
        response.imageOcrResults[k] = {
          ok: true,
          ...summarizeParsedPage(entry.page),
          source: `liteparse-img-ocr:${ocrBackend}`,
        };
      } else {
        response.imageOcrResults[k] = { ok: false, error: entry.error || "empty" };
      }
    }
  }

  return response;
}

async function handleImagesOcrJob(LiteParse, job) {
  const items = job.items || [];
  const ocrBackend = job.ocrBackend || "ocria-nano";
  const dpi = Number(job.dpi || 250);
  const rawBatch = await runBatchImages(
    LiteParse,
    items,
    {
      ocrEnabled: true,
      ocrBackend,
      imageMode: "off",
      outputFormat: "markdown",
      extractBlocks: true,
      dpi,
      quiet: true,
    },
    Number(job.poolSize || 4)
  );
  const results = {};
  for (const [k, entry] of Object.entries(rawBatch)) {
    if (entry.ok && entry.page) {
      results[k] = { ok: true, ...summarizeParsedPage(entry.page) };
    } else {
      results[k] = { ok: false, error: entry.error || "empty" };
    }
  }
  return { ok: true, ocriaReady: isOcriaNanoReady(), results };
}

async function handleWordsJob(LiteParse, job) {
  const items = job.items || [];
  const dpi = Number(job.dpi || 250);
  const rawBatch = await runBatchImages(
    LiteParse,
    items,
    {
      ocrEnabled: true,
      ocrBackend: "ocria-nano",
      emitWordBoxes: true,
      skipDiagonalText: true,
      extractBlocks: false,
      imageMode: "off",
      outputFormat: "json",
      dpi,
      quiet: true,
    },
    Number(job.poolSize || 4)
  );

  const slides = {};
  for (const [k, entry] of Object.entries(rawBatch)) {
    if (!entry.ok || !entry.page) {
      slides[k] = { ok: false, error: entry.error || "empty" };
      continue;
    }
    const pg = entry.page;
    slides[k] = {
      ok: true,
      width: pg.width || 0,
      height: pg.height || 0,
      textItems: (pg.textItems || []).map((ti) => ({
        text: ti.text || "",
        x: ti.x || 0,
        y: ti.y || 0,
        width: ti.width || 0,
        height: ti.height || 0,
        confidence: typeof ti.confidence === "number" ? ti.confidence : 1.0,
        rotation: typeof ti.rotation === "number" ? ti.rotation : 0,
        words: Array.isArray(ti.words)
          ? ti.words.map((w) => ({
              text: w.text || "",
              x: w.x || 0,
              y: w.y || 0,
              width: w.width || 0,
              height: w.height || 0,
            }))
          : [],
      })),
    };
  }
  return { ok: true, ocriaReady: isOcriaNanoReady(), slides };
}

async function main() {
  const args = parseArgs(process.argv);
  if (!args.job || !args.out) {
    console.error("Usage: node scripts/liteparse_bridge.mjs --job <in.json> --out <out.json>");
    process.exit(2);
  }

  const job = JSON.parse(fs.readFileSync(args.job, "utf8"));
  const entryPath = findLiteParseEntry();

  if (job.mode === "probe") {
    const payload = {
      ok: true,
      available: Boolean(entryPath),
      ocriaReady: Boolean(entryPath) && isOcriaNanoReady(),
      modulePath: entryPath || "",
      modelDir: defaultOcriaModelDir(),
    };
    fs.writeFileSync(args.out, JSON.stringify(payload), "utf8");
    return;
  }

  if (!entryPath) {
    fs.writeFileSync(
      args.out,
      JSON.stringify({
        ok: false,
        error: "Global @llamaindex/liteparse not found. Install via: npm install -g @llamaindex/liteparse",
      }),
      "utf8"
    );
    process.exit(1);
  }

  const mod = await import(pathToFileURL(entryPath).href);
  const LiteParse = mod.LiteParse || mod.default;

  let result;
  if (job.mode === "pdf") {
    result = await handlePdfJob(LiteParse, job);
  } else if (job.mode === "images_ocr") {
    result = await handleImagesOcrJob(LiteParse, job);
  } else if (job.mode === "words") {
    result = await handleWordsJob(LiteParse, job);
  } else {
    throw new Error(`Unsupported bridge mode: ${job.mode}`);
  }

  fs.writeFileSync(args.out, JSON.stringify(result), "utf8");
}

main().catch((err) => {
  const args = parseArgs(process.argv);
  const msg = err instanceof Error ? err.message : String(err);
  if (args.out) {
    try {
      fs.writeFileSync(args.out, JSON.stringify({ ok: false, error: msg }), "utf8");
    } catch {
      // ignore write failure
    }
  }
  console.error(msg);
  process.exit(1);
});
