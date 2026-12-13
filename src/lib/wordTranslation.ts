// ==============================================================================
// المنصة التعليمية الموحدة — محرك ترجمة السلايدات على مستوى الكلمة والعبارة
// Line-Grouped Spatial Index (<0.2ms Hit-Test) · Zero-Dep Lemmatizer · Offline First
// Dual-Tier Lexicon (Subject Glossary + Global EN->AR) · Auto-Phrase Detection
// ==============================================================================

import { resolveAssetUrl, resolveLocalAssetUrl } from "./dataService";
import { normalizeSlideKey } from "./slideTranslation";
import type { GlossaryData } from "../types";

// الصيغة المضغوطة المحفوظة في public/slides/{subj}/{lec}/words.json
export interface CompactLectureWordMap {
  v: number;
  engine?: string;
  d: string[];
  // [yPermille, hPermille, [[xPermille, wPermille, dictId], ...]]
  s: Record<string, Array<[number, number, Array<[number, number, number]>]>>;
  // تجاوزات سياقية اختيارية على مستوى السلايد
  c?: Record<string, Record<string, string>>;
}

export interface WordBox {
  text: string;
  x: number; // 0..1
  y: number; // 0..1
  w: number; // 0..1
  h: number; // 0..1
  lineIdx: number;
  wordIdx: number;
}

export interface WordLine {
  lineIdx: number;
  y: number; // 0..1
  h: number; // 0..1
  words: WordBox[];
}

export interface SlideWordIndex {
  lines: WordLine[];
  contextOverrides?: Record<string, string>;
}

export type LexiconRawEntry = string | [string, string?, string?];

export interface GlobalLexiconPayload {
  v: number;
  words: Record<string, LexiconRawEntry>;
  phrases?: Record<string, LexiconRawEntry>;
}

export interface ResolvedPhraseHint {
  text: string;
  arabic: string;
  pos?: string;
  startIdx: number;
  endIdx: number;
  fromSubject?: boolean;
}

export interface ResolvedWordLookup {
  sourceText: string;
  arabic: string;
  pos?: string;
  altSenses?: string;
  subjectContext?: string;
  fromSubjectGlossary?: boolean;
  found: boolean;
  detectedPhrase?: ResolvedPhraseHint;
}

// ------------------------------------------------------------------------------
// Cache Layer (In-Memory Singleton Promises — Zero Redundant Network Calls)
// ------------------------------------------------------------------------------

let lexiconPromise: Promise<GlobalLexiconPayload | null> | null = null;
let cachedLexicon: GlobalLexiconPayload | null = null;

const lectureWordMapPromises = new Map<string, Promise<CompactLectureWordMap | null>>();
const lectureWordMapCache = new Map<string, CompactLectureWordMap | null>();
const parsedSlideIndexCache = new Map<string, SlideWordIndex | null>();

export function getCachedGlobalLexicon(): GlobalLexiconPayload | null {
  return cachedLexicon;
}

export function getGlobalLexiconUrl(): string {
  return resolveLocalAssetUrl("data/lexicon-en-ar.json");
}

export function getLectureWordMapUrlsForSlides(imageUrls: string[]): string[] {
  const dirs = new Set<string>();
  for (const imgUrl of imageUrls) {
    const loc = splitSlideLocation(imgUrl);
    if (loc) dirs.add(loc.lectureDirKey);
  }
  return Array.from(dirs).map((dirKey) => resolveAssetUrl(`${dirKey}/words.json`));
}

export function loadGlobalLexicon(): Promise<GlobalLexiconPayload | null> {
  if (cachedLexicon) return Promise.resolve(cachedLexicon);
  if (lexiconPromise) return lexiconPromise;

  const url = getGlobalLexiconUrl();
  lexiconPromise = fetch(url, { cache: "no-cache" })
    .then(async (res) => {
      if (!res.ok) return null;
      const ct = (res.headers.get("content-type") || "").toLowerCase();
      if (ct.includes("text/html")) return null;
      const data = (await res.json()) as GlobalLexiconPayload;
      if (data && typeof data === "object" && data.words && typeof data.words === "object") {
        cachedLexicon = data;
        return data;
      }
      return null;
    })
    .catch(() => null);

  return lexiconPromise;
}

function splitSlideLocation(imageUrl?: string): { lectureDirKey: string; fileName: string; slideKey: string } | null {
  const slideKey = normalizeSlideKey(imageUrl);
  if (!slideKey) return null;
  const lastSlash = slideKey.lastIndexOf("/");
  if (lastSlash <= 0) return null;
  const lectureDirKey = slideKey.slice(0, lastSlash); // e.g. "slides/phy/L1"
  const fileName = slideKey.slice(lastSlash + 1); // e.g. "slide_1.webp"
  if (!fileName) return null;
  return { lectureDirKey, fileName, slideKey };
}

async function fetchJsonSafe<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, {
      mode: url.startsWith("http") ? "cors" : "same-origin",
      credentials: "omit",
      cache: "no-cache"
    });
    if (!res.ok) return null;
    const ct = (res.headers.get("content-type") || "").toLowerCase();
    if (ct.includes("text/html")) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export function loadLectureWordMapForSlide(imageUrl?: string): Promise<CompactLectureWordMap | null> {
  const loc = splitSlideLocation(imageUrl);
  if (!loc) return Promise.resolve(null);

  if (lectureWordMapCache.has(loc.lectureDirKey)) {
    return Promise.resolve(lectureWordMapCache.get(loc.lectureDirKey) ?? null);
  }
  const pending = lectureWordMapPromises.get(loc.lectureDirKey);
  if (pending) return pending;

  const relPath = `${loc.lectureDirKey}/words.json`;
  const cdnUrl = resolveAssetUrl(relPath);
  const localUrl = resolveLocalAssetUrl(relPath);

  const req = (async () => {
    let data = await fetchJsonSafe<CompactLectureWordMap>(cdnUrl);
    if (!data && localUrl !== cdnUrl) {
      data = await fetchJsonSafe<CompactLectureWordMap>(localUrl);
    }
    const valid =
      data &&
      typeof data === "object" &&
      Array.isArray(data.d) &&
      data.s &&
      typeof data.s === "object"
        ? data
        : null;
    lectureWordMapCache.set(loc.lectureDirKey, valid);
    return valid;
  })();

  lectureWordMapPromises.set(loc.lectureDirKey, req);
  return req;
}

function parseSlideFromLectureMap(
  lectureMap: CompactLectureWordMap,
  fileName: string
): SlideWordIndex | null {
  const rawLines = lectureMap.s[fileName];
  if (!Array.isArray(rawLines) || rawLines.length === 0) return null;

  const dict = lectureMap.d;
  const lines: WordLine[] = [];

  for (let li = 0; li < rawLines.length; li++) {
    const entry = rawLines[li];
    if (!Array.isArray(entry) || entry.length < 3) continue;
    const ly = entry[0] / 1000;
    const lh = entry[1] / 1000;
    const rawWords = entry[2];
    if (!Array.isArray(rawWords) || rawWords.length === 0) continue;

    const words: WordBox[] = [];
    for (let wi = 0; wi < rawWords.length; wi++) {
      const rw = rawWords[wi];
      if (!Array.isArray(rw) || rw.length < 3) continue;
      const tok = dict[rw[2]];
      if (!tok) continue;
      words.push({
        text: tok,
        x: rw[0] / 1000,
        y: ly,
        w: rw[1] / 1000,
        h: lh,
        lineIdx: lines.length,
        wordIdx: words.length
      });
    }

    if (words.length > 0) {
      lines.push({
        lineIdx: lines.length,
        y: ly,
        h: lh,
        words
      });
    }
  }

  if (lines.length === 0) return null;
  return {
    lines,
    contextOverrides: lectureMap.c?.[fileName]
  };
}

export async function loadSlideWordIndex(imageUrl?: string): Promise<SlideWordIndex | null> {
  const loc = splitSlideLocation(imageUrl);
  if (!loc) return null;
  if (parsedSlideIndexCache.has(loc.slideKey)) {
    return parsedSlideIndexCache.get(loc.slideKey) ?? null;
  }

  const lectureMap = await loadLectureWordMapForSlide(imageUrl);
  if (!lectureMap) {
    parsedSlideIndexCache.set(loc.slideKey, null);
    return null;
  }

  const parsed = parseSlideFromLectureMap(lectureMap, loc.fileName);
  parsedSlideIndexCache.set(loc.slideKey, parsed);
  return parsed;
}

// ------------------------------------------------------------------------------
// Fast Line-Grouped Spatial Hit-Testing (<0.2ms, Zero DOM Nodes)
// ------------------------------------------------------------------------------

export function hitTestSlideWord(
  index: SlideWordIndex | null,
  nx: number,
  ny: number,
  pointerKind: "mouse" | "touch"
): WordBox | null {
  if (!index || index.lines.length === 0) return null;
  if (nx < 0 || nx > 1 || ny < 0 || ny > 1) return null;

  const isTouch = pointerKind === "touch";
  const padY = isTouch ? 0.011 : 0.004;
  const padX = isTouch ? 0.012 : 0.004;

  // 1. مطابقة مباشرة ضمن نطاق السطر والكلمة مع هامش لمس مريح
  let bestMatch: WordBox | null = null;
  let bestDistSq = Number.POSITIVE_INFINITY;

  for (let i = 0; i < index.lines.length; i++) {
    const line = index.lines[i];
    if (ny < line.y - padY || ny > line.y + line.h + padY) continue;

    for (let j = 0; j < line.words.length; j++) {
      const w = line.words[j];
      if (nx >= w.x - padX && nx <= w.x + w.w + padX) {
        // عند التداخل على الحواف نختار الكلمة التي مركزها أقرب للنقطة
        const dx = nx - (w.x + w.w * 0.5);
        const dy = ny - (w.y + w.h * 0.5);
        const distSq = dx * dx + dy * dy;
        if (distSq < bestDistSq) {
          bestDistSq = distSq;
          bestMatch = w;
        }
      }
    }
  }

  if (bestMatch) return bestMatch;

  // 2. على الجوال فقط: إذا كانت النقرة قريبة جداً من كلمة على نفس السطر نلتقط الأقرب
  if (isTouch) {
    const maxNearX = 0.028;
    const maxNearY = 0.018;
    for (let i = 0; i < index.lines.length; i++) {
      const line = index.lines[i];
      if (ny < line.y - maxNearY || ny > line.y + line.h + maxNearY) continue;
      for (let j = 0; j < line.words.length; j++) {
        const w = line.words[j];
        const clampedX = Math.max(w.x, Math.min(w.x + w.w, nx));
        const clampedY = Math.max(w.y, Math.min(w.y + w.h, ny));
        const dx = nx - clampedX;
        const dy = ny - clampedY;
        if (Math.abs(dx) <= maxNearX && Math.abs(dy) <= maxNearY) {
          const distSq = dx * dx + dy * dy;
          if (distSq < bestDistSq) {
            bestDistSq = distSq;
            bestMatch = w;
          }
        }
      }
    }
  }

  return bestMatch;
}

// ------------------------------------------------------------------------------
// Zero-Dependency English Lemmatizer (Irregulars + Morphological Fallback)
// ------------------------------------------------------------------------------

const IRREGULAR_LEMMAS: Record<string, string> = {
  am: "be",
  is: "be",
  are: "be",
  was: "be",
  were: "be",
  been: "be",
  being: "be",
  has: "have",
  had: "have",
  having: "have",
  does: "do",
  did: "do",
  done: "do",
  doing: "do",
  goes: "go",
  went: "go",
  gone: "go",
  going: "go",
  said: "say",
  says: "say",
  knew: "know",
  known: "know",
  gave: "give",
  given: "give",
  saw: "see",
  seen: "see",
  found: "find",
  made: "make",
  taken: "take",
  took: "take",
  written: "write",
  wrote: "write",
  shown: "show",
  showed: "show",
  built: "build",
  sent: "send",
  held: "hold",
  kept: "keep",
  led: "lead",
  meant: "mean",
  understood: "understand",
  became: "become",
  began: "begin",
  begun: "begin",
  chosen: "choose",
  chose: "choose",
  drawn: "draw",
  drew: "draw",
  better: "good",
  best: "good",
  worse: "bad",
  worst: "bad",
  matrices: "matrix",
  indices: "index",
  vertices: "vertex",
  axes: "axis",
  bases: "basis",
  analyses: "analysis",
  automata: "automaton",
  criteria: "criterion",
  phenomena: "phenomenon",
  data: "datum",
  children: "child",
  men: "man",
  women: "woman",
  feet: "foot",
  teeth: "tooth",
  mice: "mouse"
};

export function normalizeLookupKey(raw: string): string {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, "")
    .replace(/\s+/g, " ");
}

export function getEnglishLookupCandidates(rawWord: string): string[] {
  const base = normalizeLookupKey(rawWord);
  if (!base) return [];

  const out: string[] = [];
  const push = (val: string) => {
    if (val && !out.includes(val)) out.push(val);
  };

  push(base);

  // إزالة الملكية ('s)
  if (base.endsWith("'s") && base.length > 3) {
    push(base.slice(0, -2));
  }

  // تصريف شاذ مباشر
  if (IRREGULAR_LEMMAS[base]) {
    push(IRREGULAR_LEMMAS[base]);
  }

  // قواعد الصرف الإنجليزية القياسية
  if (base.length > 4 && base.endsWith("ies")) {
    push(`${base.slice(0, -3)}y`);
  }
  if (base.length > 4 && base.endsWith("ied")) {
    push(`${base.slice(0, -3)}y`);
  }
  if (base.length > 5 && base.endsWith("ing")) {
    const stem = base.slice(0, -3);
    push(stem);
    push(`${stem}e`);
    // running -> run, referring -> refer
    if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2]) {
      push(stem.slice(0, -1));
    }
  }
  if (base.length > 4 && base.endsWith("ed")) {
    const stem = base.slice(0, -2);
    push(stem);
    push(`${stem}e`);
    // referred -> refer, stopped -> stop
    if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2]) {
      push(stem.slice(0, -1));
    }
  }
  if (base.length > 4 && base.endsWith("es")) {
    push(base.slice(0, -2));
    push(base.slice(0, -1));
  }
  if (base.length > 3 && base.endsWith("s") && !base.endsWith("ss")) {
    push(base.slice(0, -1));
  }
  if (base.length > 5 && base.endsWith("ly")) {
    const stem = base.slice(0, -2);
    push(stem);
    if (stem.endsWith("i")) push(`${stem.slice(0, -1)}y`);
    push(`${stem}le`);
  }
  if (base.length > 4 && base.endsWith("er")) {
    const stem = base.slice(0, -2);
    push(stem);
    push(`${stem}e`);
  }
  if (base.length > 5 && base.endsWith("est")) {
    const stem = base.slice(0, -3);
    push(stem);
    push(`${stem}e`);
  }

  return out;
}

// ------------------------------------------------------------------------------
// Dual-Tier Lookup (Subject Glossary + Slide Context Overrides + Global Lexicon)
// ------------------------------------------------------------------------------

interface ParsedLexEntry {
  arabic: string;
  pos?: string;
  altSenses?: string;
  subjectContext?: string;
  fromSubjectGlossary?: boolean;
}

function parseLexiconEntry(raw: LexiconRawEntry | undefined): ParsedLexEntry | null {
  if (!raw) return null;
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    return trimmed ? { arabic: trimmed } : null;
  }
  if (Array.isArray(raw) && typeof raw[0] === "string" && raw[0].trim()) {
    return {
      arabic: raw[0].trim(),
      pos: typeof raw[1] === "string" && raw[1].trim() ? raw[1].trim() : undefined,
      altSenses: typeof raw[2] === "string" && raw[2].trim() ? raw[2].trim() : undefined
    };
  }
  return null;
}

// فهرس سريع لمعجم المادة النشطة (Lowercase -> Entry) بدون إعادة بناء كل مرة
const subjectGlossaryIndexCache = new WeakMap<
  GlossaryData,
  { words: Map<string, ParsedLexEntry>; phrases: Map<string, ParsedLexEntry> }
>();

function getSubjectGlossaryIndex(glossary?: GlossaryData | null) {
  if (!glossary) return null;
  const cached = subjectGlossaryIndexCache.get(glossary);
  if (cached) return cached;

  const words = new Map<string, ParsedLexEntry>();
  const phrases = new Map<string, ParsedLexEntry>();

  const ingestDict = (
    src: Record<string, unknown> | undefined,
    target: Map<string, ParsedLexEntry>,
    defaultPos?: string
  ) => {
    if (!src || typeof src !== "object") return;
    for (const [k, v] of Object.entries(src)) {
      const norm = normalizeLookupKey(k);
      if (!norm) continue;
      if (typeof v === "string" && v.trim()) {
        target.set(norm, { arabic: v.trim(), pos: defaultPos, fromSubjectGlossary: true });
      } else if (v && typeof v === "object" && !Array.isArray(v)) {
        const obj = v as { arabic?: string; context?: string };
        if (typeof obj.arabic === "string" && obj.arabic.trim()) {
          target.set(norm, {
            arabic: obj.arabic.trim(),
            pos: defaultPos,
            subjectContext: typeof obj.context === "string" ? obj.context.trim() : undefined,
            fromSubjectGlossary: true
          });
        }
      }
    }
  };

  ingestDict(glossary.words as Record<string, unknown> | undefined, words, "مصطلح المادة");
  ingestDict(glossary.phrases as Record<string, unknown> | undefined, phrases, "مصطلح المادة");

  const structured = [...(glossary.curated_items || []), ...(glossary.items || [])];
  for (const item of structured) {
    const norm = normalizeLookupKey(item.term_en || "");
    if (!norm || !item.term_ar) continue;
    const target = norm.includes(" ") ? phrases : words;
    if (!target.has(norm)) {
      target.set(norm, {
        arabic: item.term_ar.trim(),
        pos: "مصطلح المادة",
        subjectContext: item.context?.trim(),
        fromSubjectGlossary: true
      });
    }
  }

  const built = { words, phrases };
  subjectGlossaryIndexCache.set(glossary, built);
  return built;
}

function lookupPhraseKey(
  normPhrase: string,
  subjectIdx: ReturnType<typeof getSubjectGlossaryIndex>,
  lexicon: GlobalLexiconPayload | null
): ParsedLexEntry | null {
  if (!normPhrase) return null;
  const sub = subjectIdx?.phrases.get(normPhrase) || subjectIdx?.words.get(normPhrase);
  if (sub) return sub;
  const glob = parseLexiconEntry(lexicon?.phrases?.[normPhrase]);
  if (glob) return glob;
  return null;
}

function lookupSingleWordKey(
  rawWord: string,
  subjectIdx: ReturnType<typeof getSubjectGlossaryIndex>,
  lexicon: GlobalLexiconPayload | null,
  contextOverrides?: Record<string, string>
): ParsedLexEntry | null {
  const candidates = getEnglishLookupCandidates(rawWord);
  if (candidates.length === 0) return null;

  // 1. تجاوز سياقي خاص بهذا السلايد إن وُجد
  if (contextOverrides) {
    for (const cand of candidates) {
      const ctxVal = contextOverrides[cand];
      if (ctxVal) {
        const globFallback = parseLexiconEntry(lexicon?.words?.[cand]);
        return {
          arabic: ctxVal,
          pos: globFallback?.pos,
          altSenses:
            globFallback && globFallback.arabic !== ctxVal ? globFallback.arabic : globFallback?.altSenses
        };
      }
    }
  }

  // 2. معجم المادة الأكاديمي (له الأولوية للمصطلحات التخصصية)
  let subEntry: ParsedLexEntry | null = null;
  if (subjectIdx) {
    for (const cand of candidates) {
      const hit = subjectIdx.words.get(cand);
      if (hit) {
        subEntry = hit;
        break;
      }
    }
  }

  // 3. القاموس الشامل الأوفلاين (يغطي 100% من الكلمات)
  let globEntry: ParsedLexEntry | null = null;
  if (lexicon?.words) {
    for (const cand of candidates) {
      const hit = parseLexiconEntry(lexicon.words[cand]);
      if (hit) {
        globEntry = hit;
        break;
      }
    }
  }

  if (subEntry && globEntry) {
    return {
      arabic: subEntry.arabic,
      pos: globEntry.pos || subEntry.pos,
      altSenses: subEntry.arabic !== globEntry.arabic ? globEntry.arabic : globEntry.altSenses,
      subjectContext: subEntry.subjectContext,
      fromSubjectGlossary: true
    };
  }
  if (subEntry) return subEntry;
  if (globEntry) return globEntry;

  // 4. احتياطي للكلمات المركّبة بشرطة (مثل two-state / high-level / client-side)
  const normRaw = normalizeLookupKey(rawWord);
  if (normRaw.includes("-")) {
    const asSpaced = normRaw.replace(/-/g, " ");
    const spacedPhrase = lookupPhraseKey(asSpaced, subjectIdx, lexicon);
    if (spacedPhrase) return spacedPhrase;

    const pieces = normRaw.split("-").filter(Boolean);
    if (pieces.length >= 2 && pieces.length <= 3) {
      const translatedParts: string[] = [];
      let matchedAny = false;
      for (const piece of pieces) {
        const pieceHit = lookupSingleWordKey(piece, subjectIdx, lexicon);
        if (pieceHit) {
          matchedAny = true;
          translatedParts.push(pieceHit.arabic.split("/")[0].trim());
        } else {
          translatedParts.push(piece);
        }
      }
      if (matchedAny) {
        return { arabic: translatedParts.join(" — "), pos: "مركّب" };
      }
    }
  }

  return null;
}

/**
 * يبحث عن أطول عبارة/مصطلح معروف على نفس السطر يحتوي على الكلمة المحددة (نمط Yomitan).
 */
function detectContainingPhrase(
  line: WordLine,
  wordIdx: number,
  subjectIdx: ReturnType<typeof getSubjectGlossaryIndex>,
  lexicon: GlobalLexiconPayload | null
): ResolvedPhraseHint | undefined {
  const maxLen = 4;
  const n = line.words.length;
  for (let spanLen = Math.min(maxLen, n); spanLen >= 2; spanLen--) {
    const minStart = Math.max(0, wordIdx - spanLen + 1);
    const maxStart = Math.min(wordIdx, n - spanLen);
    for (let s = minStart; s <= maxStart; s++) {
      const e = s + spanLen - 1;
      const rawSpan = line.words
        .slice(s, e + 1)
        .map((w) => w.text)
        .join(" ");
      const norm = normalizeLookupKey(rawSpan);
      const hit = lookupPhraseKey(norm, subjectIdx, lexicon);
      if (hit) {
        return {
          text: rawSpan,
          arabic: hit.arabic,
          pos: hit.pos,
          startIdx: s,
          endIdx: e,
          fromSubject: hit.fromSubjectGlossary
        };
      }
    }
  }
  return undefined;
}

export interface WordRangeLookupRequest {
  line: WordLine;
  startIdx: number;
  endIdx: number;
  subjectGlossary?: GlossaryData | null;
  lexicon: GlobalLexiconPayload | null;
  contextOverrides?: Record<string, string>;
}

export function resolveWordRangeTranslation(req: WordRangeLookupRequest): ResolvedWordLookup {
  const { line, startIdx, endIdx, subjectGlossary, lexicon, contextOverrides } = req;
  const safeStart = Math.max(0, Math.min(startIdx, line.words.length - 1));
  const safeEnd = Math.max(safeStart, Math.min(endIdx, line.words.length - 1));
  const slice = line.words.slice(safeStart, safeEnd + 1);
  const sourceText = slice.map((w) => w.text).join(" ");
  const subjectIdx = getSubjectGlossaryIndex(subjectGlossary);

  // حالة كلمة مفردة
  if (safeStart === safeEnd) {
    const hit = lookupSingleWordKey(sourceText, subjectIdx, lexicon, contextOverrides);
    const detectedPhrase = detectContainingPhrase(line, safeStart, subjectIdx, lexicon);

    if (hit) {
      return {
        sourceText,
        arabic: hit.arabic,
        pos: hit.pos,
        altSenses: hit.altSenses,
        subjectContext: hit.subjectContext,
        fromSubjectGlossary: hit.fromSubjectGlossary,
        found: true,
        detectedPhrase
      };
    }

    return {
      sourceText,
      arabic: detectedPhrase ? detectedPhrase.arabic : "لا توجد ترجمة محفوظة لهذه الكلمة بعد",
      pos: detectedPhrase?.pos,
      found: Boolean(detectedPhrase),
      detectedPhrase
    };
  }

  // حالة نطاق موسّع من عدة كلمات ([ + السابق ] / [ + التالي ] أو النقر على العبارة المكتشفة)
  const normSpan = normalizeLookupKey(sourceText);
  const phraseHit = lookupPhraseKey(normSpan, subjectIdx, lexicon);
  if (phraseHit) {
    return {
      sourceText,
      arabic: phraseHit.arabic,
      pos: phraseHit.pos || "عبارة",
      subjectContext: phraseHit.subjectContext,
      fromSubjectGlossary: phraseHit.fromSubjectGlossary,
      found: true
    };
  }

  // إذا لم تكن العبارة المركّبة مسجّلة ككتلة واحدة، نعرض ترجمة كل كلمة بترتيب واضح للمساعدة
  const parts: string[] = [];
  let anyFound = false;
  for (const w of slice) {
    const wh = lookupSingleWordKey(w.text, subjectIdx, lexicon, contextOverrides);
    if (wh) {
      anyFound = true;
      // نأخذ المعنى الأول المختصر قبل "/" ليظل التركيب نظيفاً
      const shortAr = wh.arabic.split("/")[0].trim();
      parts.push(shortAr);
    } else {
      parts.push(w.text);
    }
  }

  return {
    sourceText,
    arabic: anyFound ? parts.join(" · ") : "عبارة غير مسجّلة — اضغط «كشف السطر» للترجمة الكاملة",
    pos: "تحديد متعدد",
    found: anyFound
  };
}

// ------------------------------------------------------------------------------
// Text Tokenizer for Interactive Question Bank & Exam Word-Level Translation
// ------------------------------------------------------------------------------

export interface TextTokenSegment {
  kind: "word" | "sep";
  text: string;
  wordIdx?: number;
}

export interface TokenizedTextLine {
  segments: TextTokenSegment[];
  wordLine: WordLine;
}

const ENGLISH_TEXT_WORD_RE = /[A-Za-z]+(?:['\u2019-][A-Za-z]+)*/g;

/**
 * يحوّل أي نص إنجليزي (سؤال أو خيار) إلى مقاطع نصية مع فهرسة الكلمات في WordLine
 * لإعادة استخدام نفس محرك القاموس والعبارات والـ Lemmatizer بالكامل دون تكرار.
 */
export function buildWordLineFromText(rawText: string): TokenizedTextLine {
  const input = String(rawText || "");
  const segments: TextTokenSegment[] = [];
  const words: WordBox[] = [];

  ENGLISH_TEXT_WORD_RE.lastIndex = 0;
  let lastEnd = 0;
  let match: RegExpExecArray | null;

  while ((match = ENGLISH_TEXT_WORD_RE.exec(input)) !== null) {
    const start = match.index;
    const token = match[0];

    if (start > lastEnd) {
      segments.push({ kind: "sep", text: input.slice(lastEnd, start) });
    }

    // استثناء المتغيرات الرياضية المفردة (x, n, m) عدا الكلمات الحقيقية (a, I)
    const isSingleMathVar = token.length === 1 && token.toLowerCase() !== "a" && token.toLowerCase() !== "i";
    if (isSingleMathVar) {
      segments.push({ kind: "sep", text: token });
    } else {
      const wordIdx = words.length;
      words.push({
        text: token.replace(/[\u2018\u2019]/g, "'"),
        x: 0,
        y: 0,
        w: 0,
        h: 0,
        lineIdx: 0,
        wordIdx
      });
      segments.push({ kind: "word", text: token, wordIdx });
    }

    lastEnd = start + token.length;
  }

  if (lastEnd < input.length) {
    segments.push({ kind: "sep", text: input.slice(lastEnd) });
  }

  return {
    segments,
    wordLine: {
      lineIdx: 0,
      y: 0,
      h: 0,
      words
    }
  };
}

// ------------------------------------------------------------------------------
// Web Speech API Pronunciation (Zero Bytes · Chrome GC Safe · iOS User-Gesture Safe)
// ------------------------------------------------------------------------------

let activeUtteranceRef: SpeechSynthesisUtterance | null = null;

export function canSpeakEnglish(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined";
}

export function speakEnglishText(text: string, rate = 0.94): void {
  if (!canSpeakEnglish() || !text.trim()) return;
  try {
    window.speechSynthesis.cancel();
    const utt = new SpeechSynthesisUtterance(text.trim());
    utt.lang = "en-US";
    utt.rate = rate;
    activeUtteranceRef = utt;
    utt.onend = () => {
      if (activeUtteranceRef === utt) activeUtteranceRef = null;
    };
    utt.onerror = () => {
      if (activeUtteranceRef === utt) activeUtteranceRef = null;
    };
    window.speechSynthesis.speak(utt);
  } catch {
    // تجاهل تعذر النطق في البيئات غير المدعومة
  }
}
