#!/usr/bin/env python3
"""
Unified Study Platform — Cloud & Local Slide Word-Level Bounding Box Extractor
------------------------------------------------------------------------------
Extracts compact, line-grouped, normalized (0..1000) word bounding boxes for
slide/book images and optionally uploads per-lecture `words.json` files
directly to Cloudflare R2 (`slides/{subj}/{lec}/words.json`).

Supports three high-precision word-level engines:
  1. `onnxtr` (DocTR quantized ONNX — true native word-polygon detection, zero
     CTC proportional-font drift, zero API rate limits; ideal for bulk backfill
     across 3,083+ slides on GitHub Actions CPU).
  2. `lens` (`chrome-lens-py` `output_format="detailed"` — Google Lens native
     word boxes + FORMULA tags; used automatically during new-slide translation
     in `scripts/translate_slides.py`).
  3. `ocria-nano` (LlamaIndex LiteParse + OCRia-nano-1.5 local CPU ONNX via
     `scripts/liteparse_bridge.mjs` — CTC-aligned word boxes, 100% offline on
     Windows with worker-pool parallelism).

Output schema (per-lecture `words.json`):
{
  "v": 1,
  "engine": "onnxtr" | "google-lens" | "ocria-nano",
  "d": ["the", "information", "state", ...],
  "s": {
    "slide_1.webp": [
      [yPermille, hPermille, [[xPermille, wPermille, dictId], ...]],
      ...
    ]
  }
}
"""

from __future__ import annotations

import argparse
import asyncio
import hashlib
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from collections import Counter
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

ROOT = Path(__file__).resolve().parent.parent
SLIDES_DIR = ROOT / "public" / "slides"
SUBJECTS_JSON = ROOT / "public" / "data" / "subjects.json"
LITEPARSE_BRIDGE = ROOT / "scripts" / "liteparse_bridge.mjs"
IMAGE_EXTS = {".webp", ".png", ".jpg", ".jpeg"}

_HAS_ALPHA_RE = re.compile(r"[A-Za-z]")
_ARABIC_CHAR_RE = re.compile(r"[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFC]")
_EDGE_PUNCT_RE = re.compile(r"^[^A-Za-z0-9]+|[^A-Za-z0-9]+$")
_MATH_SYMBOL_RE = re.compile(r"[=+\-*/^∑∫∏√∞≈≠≤≥∈∉⊂⊃∪∩∀∃⇒⇔→←↔⊗⊕⟨⟩]")


def clean_display_token(raw: str) -> str:
    """Clean OCR token while preserving valid contractions/hyphens and skipping math/Arabic noise."""
    token = (raw or "").strip()
    if not token or _ARABIC_CHAR_RE.search(token) or not _HAS_ALPHA_RE.search(token):
        return ""
    token = (
        token.replace("\u2019", "'")
        .replace("\u2018", "'")
        .replace("\u2013", "-")
        .replace("\u2014", "-")
    )
    cleaned = _EDGE_PUNCT_RE.sub("", token)
    if not cleaned or not _HAS_ALPHA_RE.search(cleaned):
        return ""
    # Skip standalone single-letter math variables (x, y, z, n, m, q, p) except real English words 'a'/'I'
    if len(cleaned) == 1 and cleaned.lower() not in ("a", "i"):
        return ""
    # Skip tokens containing digits mixed with math operators like 2^n or x_1
    if len(cleaned) <= 3 and any(ch.isdigit() for ch in cleaned):
        return ""
    return cleaned


def clamp_permille(val: float) -> int:
    return max(0, min(1000, int(round(val * 1000.0))))


def _is_math_only_line(raw_tokens: List[str], kept_words: List[Dict[str, Any]]) -> bool:
    """Heuristic guard to skip pure displayed math equations while preserving prose."""
    if not kept_words:
        return True
    multi_alpha = [w for w in kept_words if len(re.findall(r"[A-Za-z]", w["text"])) >= 3]
    if len(multi_alpha) >= 2:
        return False
    joined = " ".join(raw_tokens)
    if len(multi_alpha) == 0 and (_MATH_SYMBOL_RE.search(joined) or any(ch.isdigit() for ch in joined)):
        return True
    return False


def _merge_visual_rows(raw_lines: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Sorts visual lines top-to-bottom and merges horizontally-split fragments on the same row."""
    raw_lines.sort(key=lambda ln: (ln["cy"], ln["words"][0]["x1"]))
    merged: List[Dict[str, Any]] = []
    for ln in raw_lines:
        if merged:
            prev = merged[-1]
            same_row = abs(ln["cy"] - prev["cy"]) <= max(ln["h"], prev["h"]) * 0.55
            if same_row:
                prev["words"].extend(ln["words"])
                prev["words"].sort(key=lambda item: item["x1"])
                prev["y1"] = min(prev["y1"], ln["y1"])
                prev["y2"] = max(prev["y2"], ln["y2"])
                prev["cy"] = (prev["y1"] + prev["y2"]) * 0.5
                prev["h"] = prev["y2"] - prev["y1"]
                continue
        merged.append(ln)
    return merged


# ------------------------------------------------------------------------------
# Engine 1: Google Lens (`chrome-lens-py` detailed_blocks)
# ------------------------------------------------------------------------------
def lens_blocks_to_raw_lines(
    detailed_blocks: List[Dict[str, Any]],
    word_meta_list: Optional[List[Dict[str, Any]]] = None,
) -> List[Dict[str, Any]]:
    """Converts chrome-lens-py detailed_blocks into normalized line-grouped word boxes."""
    formula_texts: set[str] = set()
    if word_meta_list:
        for wm in word_meta_list:
            if wm.get("type") == "FORMULA" and wm.get("word"):
                formula_texts.add(str(wm["word"]).strip())

    raw_lines: List[Dict[str, Any]] = []
    for block in detailed_blocks or []:
        for line in block.get("lines") or []:
            raw_tokens: List[str] = []
            line_words: List[Dict[str, Any]] = []
            for w in line.get("words") or []:
                raw_txt = str(w.get("text") or "").strip()
                if not raw_txt:
                    continue
                raw_tokens.append(raw_txt)
                if raw_txt in formula_texts and len(re.findall(r"[A-Za-z]", raw_txt)) <= 2:
                    continue
                token = clean_display_token(raw_txt)
                if not token:
                    continue
                geom = w.get("geometry")
                if not geom:
                    continue
                cx = float(geom.get("center_x", 0.0))
                cy = float(geom.get("center_y", 0.0))
                bw = float(geom.get("width", 0.0))
                bh = float(geom.get("height", 0.0))
                if bw <= 0.001 or bh <= 0.001:
                    continue

                angle = math.radians(float(geom.get("angle_deg") or 0.0))
                cos_a, sin_a = abs(math.cos(angle)), abs(math.sin(angle))
                half_w = (cos_a * bw + sin_a * bh) * 0.5
                half_h = (sin_a * bw + cos_a * bh) * 0.5

                x1 = max(0.0, cx - half_w)
                y1 = max(0.0, cy - half_h)
                x2 = min(1.0, cx + half_w)
                y2 = min(1.0, cy + half_h)
                if x2 <= x1 or y2 <= y1:
                    continue

                line_words.append({"text": token, "x1": x1, "y1": y1, "x2": x2, "y2": y2})

            if not line_words or _is_math_only_line(raw_tokens, line_words):
                continue

            line_words.sort(key=lambda item: item["x1"])
            ly1 = min(item["y1"] for item in line_words)
            ly2 = max(item["y2"] for item in line_words)
            raw_lines.append({
                "y1": ly1,
                "y2": ly2,
                "cy": (ly1 + ly2) * 0.5,
                "h": ly2 - ly1,
                "words": line_words,
            })

    return _merge_visual_rows(raw_lines)


async def extract_words_lens(image_path: Path) -> List[Dict[str, Any]]:
    from chrome_lens_py import LensAPI

    lens = LensAPI()
    try:
        res = await lens.process_image(
            image_path=str(image_path),
            output_format="detailed",
            ocr_language="en",
        )
        return lens_blocks_to_raw_lines(res.get("detailed_blocks") or [], res.get("word_data") or [])
    finally:
        await lens.aclose()


# ------------------------------------------------------------------------------
# Engine 2: OnnxTR (Native Word-Polygon DocTR ONNX — Zero Rate Limit)
# ------------------------------------------------------------------------------
_ONNXTR_PREDICTOR: Any = None


def get_onnxtr_predictor():
    global _ONNXTR_PREDICTOR
    if _ONNXTR_PREDICTOR is None:
        from onnxtr.models import ocr_predictor

        _ONNXTR_PREDICTOR = ocr_predictor(
            det_arch="db_mobilenet_v3_large",
            reco_arch="crnn_mobilenet_v3_small",
            assume_straight_pages=True,
            preserve_aspect_ratio=True,
            symmetric_pad=True,
        )
    return _ONNXTR_PREDICTOR


def extract_words_onnxtr_batch(image_paths: List[Path], batch_size: int = 8) -> Dict[str, List[Dict[str, Any]]]:
    """Runs OnnxTR in batches over images, returning normalized line-grouped word boxes."""
    import numpy as np
    from PIL import Image

    predictor = get_onnxtr_predictor()
    results: Dict[str, List[Dict[str, Any]]] = {}

    for start in range(0, len(image_paths), batch_size):
        chunk_paths = image_paths[start : start + batch_size]
        arrays = []
        valid_paths = []
        for p in chunk_paths:
            try:
                with Image.open(p) as im:
                    arrays.append(np.array(im.convert("RGB")))
                    valid_paths.append(p)
            except Exception as exc:
                print(f"[OnnxTR] Skip unreadable image {p.name}: {exc}")

        if not arrays:
            continue

        doc = predictor(arrays)
        for p, page in zip(valid_paths, doc.pages):
            raw_lines: List[Dict[str, Any]] = []
            for block in page.blocks:
                for line in block.lines:
                    raw_tokens: List[str] = []
                    line_words: List[Dict[str, Any]] = []
                    for word in line.words:
                        raw_txt = str(getattr(word, "value", "") or "").strip()
                        conf = float(getattr(word, "confidence", 1.0))
                        if not raw_txt:
                            continue
                        raw_tokens.append(raw_txt)
                        if conf < 0.32:
                            continue
                        token = clean_display_token(raw_txt)
                        if not token:
                            continue
                        geom = getattr(word, "geometry", None)
                        if not geom or len(geom) != 2:
                            continue
                        (x1, y1), (x2, y2) = geom
                        x1 = max(0.0, min(1.0, float(x1)))
                        y1 = max(0.0, min(1.0, float(y1)))
                        x2 = max(0.0, min(1.0, float(x2)))
                        y2 = max(0.0, min(1.0, float(y2)))
                        if (x2 - x1) <= 0.001 or (y2 - y1) <= 0.001:
                            continue
                        line_words.append({"text": token, "x1": x1, "y1": y1, "x2": x2, "y2": y2})

                    if not line_words or _is_math_only_line(raw_tokens, line_words):
                        continue

                    line_words.sort(key=lambda item: item["x1"])
                    ly1 = min(item["y1"] for item in line_words)
                    ly2 = max(item["y2"] for item in line_words)
                    raw_lines.append({
                        "y1": ly1,
                        "y2": ly2,
                        "cy": (ly1 + ly2) * 0.5,
                        "h": ly2 - ly1,
                        "words": line_words,
                    })

            results[p.name] = _merge_visual_rows(raw_lines)

    return results


# ------------------------------------------------------------------------------
# Engine 3: LiteParse + OCRia-nano-1.5 (Local Offline CPU ONNX with Worker Pool)
# ------------------------------------------------------------------------------
def _invoke_ocria_words_bridge(image_paths: List[Path], dpi: int) -> Dict[str, Any]:
    if not LITEPARSE_BRIDGE.exists():
        raise RuntimeError(f"LiteParse bridge not found: {LITEPARSE_BRIDGE}")
    node_bin = shutil.which("node")
    if not node_bin:
        raise RuntimeError("Node.js not found on PATH; cannot run --engine ocria-nano")

    with tempfile.TemporaryDirectory(prefix="usp_ocria_words_") as tmp_dir:
        tmp_path = Path(tmp_dir)
        job_file = tmp_path / "job.json"
        out_file = tmp_path / "out.json"
        job_payload = {
            "mode": "words",
            "dpi": dpi,
            "items": [{"key": p.name, "path": str(p)} for p in image_paths],
        }
        job_file.write_text(json.dumps(job_payload, ensure_ascii=False), encoding="utf-8")

        proc = subprocess.run(
            [node_bin, str(LITEPARSE_BRIDGE), "--job", str(job_file), "--out", str(out_file)],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=max(180, len(image_paths) * 20),
        )
        if not out_file.exists():
            raise RuntimeError(proc.stderr.strip() or f"OCRia-nano bridge failed (exit {proc.returncode})")
        bridge_out = json.loads(out_file.read_text(encoding="utf-8"))
        if proc.returncode != 0 or not bridge_out.get("ok"):
            raise RuntimeError(str(bridge_out.get("error") or proc.stderr.strip() or "OCRia-nano bridge error"))
        if not bridge_out.get("ocriaReady"):
            raise RuntimeError("OCRia-nano-1.5 models are not installed. Run: lit models pull ocria-nano")
        return bridge_out.get("slides") or {}


def _append_clamped_word(
    line_words: List[Dict[str, Any]],
    raw_token: str,
    box: Tuple[float, float, float, float],
) -> None:
    token = clean_display_token(raw_token)
    if not token:
        return
    x1 = max(0.0, min(1.0, box[0]))
    y1 = max(0.0, min(1.0, box[1]))
    x2 = max(0.0, min(1.0, box[2]))
    y2 = max(0.0, min(1.0, box[3]))
    if (x2 - x1) > 0.001 and (y2 - y1) > 0.001:
        line_words.append({"text": token, "x1": x1, "y1": y1, "x2": x2, "y2": y2})


def _extract_ocria_item_words(
    item: Dict[str, Any],
    page_w: float,
    page_h: float,
    norm_box: Tuple[float, float, float, float],
) -> Tuple[List[str], List[Dict[str, Any]]]:
    ix, iy, iw, ih = norm_box
    raw_tokens: List[str] = []
    line_words: List[Dict[str, Any]] = []
    word_boxes = item.get("words") or []

    if word_boxes:
        for wb in word_boxes:
            raw_txt = str(wb.get("text") or "").strip()
            if not raw_txt:
                continue
            raw_tokens.append(raw_txt)
            wx = float(wb.get("x") or 0.0)
            wy = float(wb.get("y") or 0.0)
            ww = float(wb.get("width") or 0.0)
            wh = float(wb.get("height") or 0.0)
            _append_clamped_word(line_words, raw_txt, (wx / page_w, wy / page_h, (wx + ww) / page_w, (wy + wh) / page_h))
        return raw_tokens, line_words

    # Single-word lines (mod.rs omits words[] when len < 2) or proportional fallback split
    raw_line = str(item.get("text") or "").strip()
    # Skip mixed RTL Arabic lines without native word sub-boxes to avoid wrong BiDi x-offsets
    if _ARABIC_CHAR_RE.search(raw_line):
        return raw_tokens, line_words
    parts = raw_line.split()
    if len(parts) == 1:
        raw_tokens.append(parts[0])
        _append_clamped_word(line_words, parts[0], (ix, iy, ix + iw, iy + ih))
    elif len(parts) > 1:
        total_chars = sum(len(pt) for pt in parts) + (len(parts) - 1)
        cursor = 0
        for pt in parts:
            raw_tokens.append(pt)
            f0 = cursor / float(max(1, total_chars))
            f1 = (cursor + len(pt)) / float(max(1, total_chars))
            cursor += len(pt) + 1
            _append_clamped_word(line_words, pt, (ix + iw * f0, iy, ix + iw * f1, iy + ih))
    return raw_tokens, line_words


def _parse_ocria_slide_lines(entry: Dict[str, Any]) -> List[Dict[str, Any]]:
    page_w = float(entry.get("width") or 0.0)
    page_h = float(entry.get("height") or 0.0)
    if page_w <= 1.0 or page_h <= 1.0:
        return []

    raw_lines: List[Dict[str, Any]] = []
    for item in entry.get("textItems") or []:
        if float(item.get("confidence", 1.0)) < 0.32 or abs(float(item.get("rotation", 0.0))) > 15.0:
            continue
        ix = float(item.get("x") or 0.0) / page_w
        iy = float(item.get("y") or 0.0) / page_h
        iw = float(item.get("width") or 0.0) / page_w
        ih = float(item.get("height") or 0.0) / page_h
        # Guard against vertical axis labels / giant rotated spans corrupting row merges
        if iw <= 0.001 or ih <= 0.001 or ih > 0.18:
            continue

        raw_tokens, line_words = _extract_ocria_item_words(item, page_w, page_h, (ix, iy, iw, ih))
        if not line_words or _is_math_only_line(raw_tokens, line_words):
            continue

        line_words.sort(key=lambda w: w["x1"])
        ly1 = min(w["y1"] for w in line_words)
        ly2 = max(w["y2"] for w in line_words)
        raw_lines.append({"y1": ly1, "y2": ly2, "cy": (ly1 + ly2) * 0.5, "h": ly2 - ly1, "words": line_words})

    return _merge_visual_rows(raw_lines)


def extract_words_ocria_batch(image_paths: List[Path], dpi: int = 250) -> Dict[str, List[Dict[str, Any]]]:
    """Runs LiteParse + OCRia-nano-1.5 via liteparse_bridge.mjs, returning normalized word rows."""
    if not image_paths:
        return {}
    slides_map = _invoke_ocria_words_bridge(image_paths, dpi)
    results: Dict[str, List[Dict[str, Any]]] = {}
    for p in image_paths:
        entry = slides_map.get(p.name) or {}
        if not entry.get("ok"):
            print(f"[OCRia-nano] Skip {p.name}: {entry.get('error', 'unreadable')}")
            continue
        results[p.name] = _parse_ocria_slide_lines(entry)
    return results


# ------------------------------------------------------------------------------
# Serialization & Cloudflare R2 Sync Helpers
# ------------------------------------------------------------------------------
def serialize_lecture_wordmap(
    existing_payload: Optional[Dict[str, Any]],
    new_slides_raw: Dict[str, List[Dict[str, Any]]],
    engine: str = "onnxtr",
) -> Dict[str, Any]:
    """Merges slide word maps into one frequency-compressed lecture JSON payload."""
    merged_slides: Dict[str, List[Tuple[int, int, List[Tuple[int, int, str]]]]] = {}

    if existing_payload and isinstance(existing_payload.get("s"), dict):
        old_d = existing_payload.get("d") or []
        for slide_name, lines in existing_payload["s"].items():
            if slide_name in new_slides_raw:
                continue
            decoded_lines = []
            for line in lines:
                ly, lh, words = line[0], line[1], line[2]
                decoded_words = []
                for wx, ww, wid in words:
                    if 0 <= wid < len(old_d):
                        decoded_words.append((int(wx), int(ww), str(old_d[wid])))
                if decoded_words:
                    decoded_lines.append((int(ly), int(lh), decoded_words))
            if decoded_lines:
                merged_slides[slide_name] = decoded_lines

    for slide_name, raw_lines in new_slides_raw.items():
        encoded_lines = []
        for ln in raw_lines:
            ly = clamp_permille(ln["y1"])
            lh = max(1, clamp_permille(ln["y2"] - ln["y1"]))
            w_entries = []
            for w in ln["words"]:
                wx = clamp_permille(w["x1"])
                ww = max(1, clamp_permille(w["x2"] - w["x1"]))
                w_entries.append((wx, ww, w["text"]))
            if w_entries:
                encoded_lines.append((ly, lh, w_entries))
        if encoded_lines:
            merged_slides[slide_name] = encoded_lines

    freq: Counter[str] = Counter()
    for lines in merged_slides.values():
        for _, _, words in lines:
            for _, _, txt in words:
                freq[txt] += 1

    dict_list = [tok for tok, _ in freq.most_common()]
    tok_to_id = {tok: idx for idx, tok in enumerate(dict_list)}

    compact_slides: Dict[str, Any] = {}
    for slide_name in sorted(merged_slides.keys()):
        compact_lines = []
        for ly, lh, words in merged_slides[slide_name]:
            compact_lines.append([ly, lh, [[wx, ww, tok_to_id[txt]] for wx, ww, txt in words]])
        compact_slides[slide_name] = compact_lines

    return {
        "v": 1,
        "engine": engine,
        "d": dict_list,
        "s": compact_slides,
    }


def make_r2_client() -> Tuple[Any, str]:
    import boto3
    from botocore.config import Config as BotoConfig

    account_id = os.environ["R2_ACCOUNT_ID"].strip()
    access_key = os.environ["R2_ACCESS_KEY_ID"].strip()
    secret_key = os.environ["R2_SECRET_ACCESS_KEY"].strip()
    bucket = os.environ["R2_BUCKET"].strip()

    client = boto3.client(
        "s3",
        endpoint_url=f"https://{account_id}.r2.cloudflarestorage.com",
        aws_access_key_id=access_key,
        aws_secret_access_key=secret_key,
        region_name="auto",
        config=BotoConfig(retries={"max_attempts": 4, "mode": "standard"}),
    )
    return client, bucket


def r2_get_json(client: Any, bucket: str, key: str) -> Optional[Dict[str, Any]]:
    from botocore.exceptions import ClientError

    try:
        resp = client.get_object(Bucket=bucket, Key=key)
        return json.loads(resp["Body"].read().decode("utf-8"))
    except ClientError as exc:
        code = exc.response.get("Error", {}).get("Code", "")
        if code not in ("NoSuchKey", "404"):
            print(f"[R2] Warning reading {key}: {exc}")
        return None
    except Exception:
        return None


def r2_put_json(client: Any, bucket: str, key: str, payload: Dict[str, Any], max_age: int = 86400) -> int:
    body = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    client.put_object(
        Bucket=bucket,
        Key=key,
        Body=body,
        ContentType="application/json; charset=utf-8",
        CacheControl=f"public, max-age={max_age}",
    )
    return len(body)


def lecture_signature(images: List[Path]) -> str:
    h = hashlib.sha256()
    for p in sorted(images):
        st = p.stat()
        h.update(f"{p.name}:{st.st_size}".encode("utf-8"))
    return h.hexdigest()[:16]


def load_arabic_only_subjects() -> set[str]:
    if not SUBJECTS_JSON.exists():
        return set()
    try:
        items = json.loads(SUBJECTS_JSON.read_text(encoding="utf-8"))
        return {
            str(s["code"]).lower()
            for s in items
            if isinstance(s, dict) and (s.get("arabic_only") is True or s.get("source_language") == "ar")
        }
    except Exception:
        return set()


async def run_extraction(
    images: List[Path],
    engine: str = "onnxtr",
    merge_existing: bool = True,
    upload_r2: bool = False,
    write_local: bool = True,
    force: bool = False,
    export_tokens_path: Optional[Path] = None,
) -> None:
    arabic_subjects = load_arabic_only_subjects()
    by_lecture: Dict[Path, List[Path]] = {}
    for img in images:
        rel = img.relative_to(SLIDES_DIR)
        subj = rel.parts[0].lower() if rel.parts else ""
        if subj in arabic_subjects:
            continue
        by_lecture.setdefault(img.parent, []).append(img)

    r2_client = None
    r2_bucket = ""
    if upload_r2:
        r2_client, r2_bucket = make_r2_client()

    all_tokens_counter: Counter[str] = Counter()
    total_lectures = len(by_lecture)
    total_slides_done = 0
    t0 = time.time()

    for lec_idx, (lec_dir, lec_images) in enumerate(sorted(by_lecture.items()), 1):
        lec_images = sorted(lec_images)
        rel_lec = lec_dir.relative_to(SLIDES_DIR).as_posix()  # e.g. phy/L1
        r2_key = f"slides/{rel_lec}/words.json"
        out_path = lec_dir / "words.json"
        sig = lecture_signature(lec_images)

        existing = None
        if upload_r2 and r2_client:
            existing = r2_get_json(r2_client, r2_bucket, r2_key)
        if existing is None and out_path.exists():
            try:
                existing = json.loads(out_path.read_text(encoding="utf-8"))
            except Exception:
                existing = None

        # Incremental skip if same lecture signature & all slide filenames already present
        if (
            not force
            and isinstance(existing, dict)
            and existing.get("sig") == sig
            and isinstance(existing.get("s"), dict)
            and len(existing["s"]) >= max(1, int(len(lec_images) * 0.8))
        ):
            for tok in existing.get("d") or []:
                all_tokens_counter[str(tok).lower()] += 1
            print(f"[WordMap] ({lec_idx}/{total_lectures}) Cached {rel_lec} ({len(existing['s'])} slides)")
            continue

        print(f"[WordMap] ({lec_idx}/{total_lectures}) Extracting {rel_lec} ({len(lec_images)} slides, engine={engine}) ...")
        t_lec = time.time()
        new_raw: Dict[str, List[Dict[str, Any]]] = {}

        if engine == "onnxtr":
            new_raw = extract_words_onnxtr_batch(lec_images, batch_size=8)
        elif engine == "ocria-nano":
            new_raw = extract_words_ocria_batch(lec_images, dpi=250)
        else:
            for img_path in lec_images:
                try:
                    new_raw[img_path.name] = await extract_words_lens(img_path)
                except Exception as exc:
                    print(f"[WordMap]   Lens error on {img_path.name}: {exc}")
                await asyncio.sleep(0.35)

        engine_tag = "google-lens" if engine == "lens" else engine
        payload = serialize_lecture_wordmap(
            existing if merge_existing else None,
            new_raw,
            engine=engine_tag,
        )
        payload["sig"] = sig

        for tok in payload.get("d") or []:
            all_tokens_counter[str(tok).lower()] += 1

        compact_json = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
        raw_bytes = len(compact_json.encode("utf-8"))

        if write_local:
            out_path.write_text(compact_json, encoding="utf-8")

        if upload_r2 and r2_client:
            r2_put_json(r2_client, r2_bucket, r2_key, payload, max_age=86400)

        total_slides_done += len(lec_images)
        print(
            f"[WordMap]   -> {rel_lec}: {len(payload['s'])}/{len(lec_images)} indexed slides, "
            f"{len(payload['d'])} unique tokens, {raw_bytes} B ({time.time() - t_lec:.1f}s)"
        )

    if export_tokens_path:
        export_tokens_path.parent.mkdir(parents=True, exist_ok=True)
        export_tokens_path.write_text(
            json.dumps(
                {"tokens": [t for t, _ in all_tokens_counter.most_common()], "counts": dict(all_tokens_counter)},
                ensure_ascii=False,
            ),
            encoding="utf-8",
        )
        print(f"[WordMap] Exported {len(all_tokens_counter)} unique OCR tokens -> {export_tokens_path}")

    print(
        f"[WordMap] Done! {total_slides_done} slides processed across {total_lectures} lectures "
        f"in {time.time() - t0:.1f}s"
    )


def main() -> int:
    parser = argparse.ArgumentParser(description="Extract compact word bounding boxes for slides")
    parser.add_argument("--image", default="", help="Single slide image path")
    parser.add_argument("--subject", default="", help="Subject code (e.g. phy, comp, toc) or empty for ALL")
    parser.add_argument("--lecture", default="", help="Optional lecture folder (e.g. L1)")
    parser.add_argument(
        "--engine",
        choices=["onnxtr", "lens", "ocria-nano"],
        default="onnxtr",
        help="OCR engine (default: onnxtr; use ocria-nano for local Windows offline extraction)",
    )
    parser.add_argument("--upload-r2", action="store_true", help="Upload per-lecture words.json to Cloudflare R2")
    parser.add_argument("--no-local", action="store_true", help="Do not write words.json files to local disk")
    parser.add_argument("--replace", action="store_true", help="Replace existing lecture words.json instead of merging")
    parser.add_argument("--force", action="store_true", help="Force re-extraction even if lecture signature matches")
    parser.add_argument("--export-tokens", default="", help="Optional path to save discovered unique OCR tokens JSON")
    args = parser.parse_args()

    images: List[Path] = []
    if args.image:
        p = Path(args.image)
        if not p.is_absolute():
            p = ROOT / p
        if not p.exists():
            print(f"[WordMap] Error: file not found: {p}", file=sys.stderr)
            return 1
        images.append(p)
    else:
        base = SLIDES_DIR / args.subject if args.subject else SLIDES_DIR
        if args.lecture:
            base = base / args.lecture
        if not base.exists():
            print(f"[WordMap] Error: directory not found: {base}", file=sys.stderr)
            return 1
        for p in sorted(base.rglob("*")):
            if p.is_file() and p.suffix.lower() in IMAGE_EXTS and not p.name.endswith(".ar.webp"):
                images.append(p)

    if not images:
        print("[WordMap] No slide images found.")
        return 0

    asyncio.run(
        run_extraction(
            images=images,
            engine=args.engine,
            merge_existing=not args.replace,
            upload_r2=args.upload_r2,
            write_local=not args.no_local,
            force=args.force,
            export_tokens_path=Path(args.export_tokens) if args.export_tokens else None,
        )
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
