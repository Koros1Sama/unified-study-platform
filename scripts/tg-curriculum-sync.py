#!/usr/bin/env python3
"""
Unified Study Platform — Telegram Scientific Committee Curriculum Discovery & Safe Downloader.

Scans the CS25 Scientific Committee Telegram Forum (or any specified forum/chat),
filters topics by academic year.term (e.g. 3.2), reads EVERY message via --source live
with full pagination, groups multi-photo albums, detects syllabus indices & deletions,
classifies items into 3 decision tiers (CONFIRMED_THEORY / NEEDS_CONFIRMATION / EXCLUDED)
plus INDEX_REFERENCE metadata, and downloads ONLY approved items with integrity & FloodWait safety.

Zero-Emoji, Western Latin digits (0-9), Windows UTF-8 safe, stdlib-only.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import re
import shutil
import subprocess
import sys
import tempfile
import time
import unicodedata
import zipfile
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

# Ensure clean UTF-8 output on Windows consoles (cp1252 otherwise corrupts Arabic).
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8")

DEFAULT_CHAT_ID = "-1002333768205"
DEFAULT_STAGING_ROOT = Path("D:/College/Coursework/HW/Telegram_Curriculum")
REPO_ROOT = Path(__file__).resolve().parent.parent
SUBJECTS_JSON = REPO_ROOT / "public" / "data" / "subjects.json"

MAX_AUTO_DOWNLOAD_BYTES = 45 * 1024 * 1024  # 45 MB guard against video/huge dumps
MAX_FILENAME_STEM_LEN = 80  # Prevent Windows MAX_PATH failures

ARABIC_DIGITS_MAP = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "01234567890123456789")

# Ordered longest-first (11-15 before 1-10) so matched spans are stripped before shorter ordinals run.
ARABIC_ORDINALS: list[tuple[str, int]] = [
    (r"(?:ال)?حادي(?:ه|ة)?\s*عشر(?:ه|ة)?", 11),
    (r"(?:ال)?ثاني(?:ه|ة)?\s*عشر(?:ه|ة)?", 12),
    (r"(?:ال)?ثالث(?:ه|ة)?\s*عشر(?:ه|ة)?", 13),
    (r"(?:ال)?رابع(?:ه|ة)?\s*عشر(?:ه|ة)?", 14),
    (r"(?:ال)?خامس(?:ه|ة)?\s*عشر(?:ه|ة)?", 15),
    (r"(?:ال)?اول(?:ي|ى)?", 1),
    (r"(?:ال)?ثاني(?:ه|ة)?", 2),
    (r"(?:ال)?ثالث(?:ه|ة)?", 3),
    (r"(?:ال)?رابع(?:ه|ة)?", 4),
    (r"(?:ال)?خامس(?:ه|ة)?", 5),
    (r"(?:ال)?سادس(?:ه|ة)?", 6),
    (r"(?:ال)?سابع(?:ه|ة)?", 7),
    (r"(?:ال)?ثامن(?:ه|ة)?", 8),
    (r"(?:ال)?تاسع(?:ه|ة)?", 9),
    (r"(?:ال)?عاشر(?:ه|ة)?", 10),
]

CODE_OR_TOOL_ARCHIVE_PATTERN = re.compile(
    r"(?<![a-z\u0621-\u064a])(?:"
    r"glfw|glew|renderengine|tools|setup|installer|sdk|jdk|"
    r"code|video|كود|تسجيل|فيديو"
    r")(?![a-z\u0621-\u064a])"
)

VIDEO_EXTS = {".mp4", ".mkv", ".mov", ".avi", ".webm", ".m4v", ".wmv"}
AUDIO_EXTS = {".mp3", ".m4a", ".ogg", ".wav", ".opus"}
DOC_SLIDE_EXTS = {".pdf", ".ppt", ".pptx", ".doc", ".docx"}
ARCHIVE_EXTS = {".zip", ".rar", ".7z"}
EXTERNAL_SYLLABUS_DOMAINS = ("t.me/", "drive.google.com/", "docs.google.com/", "share.gemini.google")


def to_western_digits(text: str) -> str:
    return text.translate(ARABIC_DIGITS_MAP)


def norm_ar(text: str) -> str:
    s = to_western_digits(text or "")
    s = re.sub(r"[\u064B-\u065F\u0670\u0640]", "", s)  # strip harakat & tatweel
    s = s.replace("أ", "ا").replace("إ", "ا").replace("آ", "ا")
    s = s.replace("ى", "ي").replace("ة", "ه")
    return s.strip()


def strip_al_prefix(text: str) -> str:
    """Remove leading Arabic definite article 'ال' from words for resilient matching."""
    return re.sub(r"(?<!\S)ال(?=[\u0621-\u064a]{3,})", "", text)


def sanitize_filename(name: str, fallback: str = "file") -> str:
    """
    Produce a Windows & cmd.exe safe filename (tgcli resolves to tgcli.CMD on Windows,
    so strip !, &, %, ^ as well as reserved filesystem chars and cap stem length).
    """
    cleaned = to_western_digits(name or "")
    cleaned = re.sub(r'[!&%^<>:"/\\|?*\x00-\x1f]', "_", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip(" .")
    if not cleaned:
        return fallback
    p = Path(cleaned)
    ext = p.suffix[:12]
    stem = p.stem[:MAX_FILENAME_STEM_LEN].strip(" .")
    return f"{stem}{ext}" if stem else fallback


def slugify_topic(title: str) -> str:
    ascii_part = re.sub(r"[^A-Za-z0-9]+", "_", title).strip("_").lower()
    if len(ascii_part) >= 3:
        return ascii_part[:48]
    return "topic"


def parse_iso_ts(date_str: str | None) -> float:
    if not date_str:
        return 0.0
    try:
        dt = datetime.fromisoformat(date_str.replace("Z", "+00:00"))
        return dt.timestamp()
    except ValueError:
        return 0.0


def find_tgcli() -> str:
    tg = shutil.which("tgcli")
    if not tg:
        raise RuntimeError(
            "tgcli binary not found in PATH. Install with `npm i -g @kfastov/tgcli` and authenticate via `tgcli auth`."
        )
    return tg


def run_tgcli(
    tg: str,
    args: list[str],
    timeout_sec: int = 90,
    expect_json: bool = True,
    retries: int = 2,
) -> Any:
    cmd = [tg, "--timeout", f"{timeout_sec}s", *args]
    last_err = ""
    for attempt in range(retries + 1):
        try:
            proc = subprocess.run(
                cmd,
                stdin=subprocess.DEVNULL,
                capture_output=True,
                text=True,
                encoding="utf-8-sig",
                errors="replace",
                timeout=timeout_sec + 30,
            )
        except subprocess.TimeoutExpired:
            last_err = f"subprocess hard timeout after {timeout_sec + 30}s"
            if attempt < retries:
                time.sleep(4.0)
            continue

        out = (proc.stdout or "").lstrip("\ufeff").strip()
        err = (proc.stderr or "").strip()
        if proc.returncode == 0:
            if not expect_json:
                return out
            if out:
                try:
                    return json.loads(out)
                except json.JSONDecodeError as exc:
                    last_err = f"JSON parse error: {exc}; preview={out[:200]}"
            else:
                last_err = "Empty stdout from tgcli"
        else:
            last_err = err or out or f"exit code {proc.returncode}"

        if attempt < retries:
            time.sleep(4.0)
    raise RuntimeError(f"tgcli failed ({' '.join(args)}): {last_err}")


def warmup_tgcli(tg: str, chat_id: str) -> None:
    """Wake tgcli control server after idle periods."""
    for _ in range(3):
        try:
            run_tgcli(
                tg,
                ["messages", "list", "--json", "--chat", chat_id, "--limit", "1"],
                timeout_sec=45,
                expect_json=True,
                retries=0,
            )
            return
        except RuntimeError:
            time.sleep(3.0)


def resolve_chat(tg: str, explicit_chat: str | None, discover: bool = False) -> dict[str, Any]:
    if explicit_chat and not discover:
        return {"id": explicit_chat, "title": "Explicit Chat"}
    data = run_tgcli(tg, ["groups", "list", "--json"], timeout_sec=90)
    groups = data if isinstance(data, list) else (data.get("groups") or data.get("chats") or [])
    if explicit_chat:
        for g in groups:
            if str(g.get("id")) == str(explicit_chat):
                return g
        return {"id": explicit_chat, "title": "Explicit Chat"}
    for g in groups:
        if str(g.get("id")) == DEFAULT_CHAT_ID:
            return g
    for g in groups:
        title = str(g.get("title") or "")
        if "اللج" in title and any(k in title for k in ("25", "٢٥", "\U0001D7EE\U0001D7F1")):
            return g
    raise RuntimeError("Could not find CS25 Scientific Committee chat. Pass --chat <id> explicitly.")


def load_existing_subjects() -> list[dict[str, Any]]:
    if not SUBJECTS_JSON.exists():
        return []
    try:
        data = json.loads(SUBJECTS_JSON.read_text(encoding="utf-8"))
        if isinstance(data, list):
            return data
        return data.get("subjects", []) if isinstance(data, dict) else []
    except (OSError, json.JSONDecodeError):
        return []


def match_platform_subjects(
    topic_title: str, subjects: list[dict[str, Any]]
) -> dict[str, str | None]:
    """Match a Telegram topic title to existing theory AND practical subjects in subjects.json."""
    nt = norm_ar(topic_title).lower()
    nt_no_al = strip_al_prefix(nt)
    best_theory: tuple[int, str | None] = (0, None)
    best_practical: tuple[int, str | None] = (0, None)

    for s in subjects:
        name_en = norm_ar(str(s.get("name_en", ""))).lower()
        name_ar = norm_ar(str(s.get("name_ar", ""))).lower()
        code = str(s.get("code", "")).lower()
        is_lab = s.get("track") == "practical"
        base_en = re.sub(r"\([^)]*\)", "", name_en).strip()
        base_ar = strip_al_prefix(re.sub(r"\([^)]*\)", "", name_ar).strip())
        # Strip lab suffix words for practical matching against parent topic title
        if is_lab:
            base_en = re.sub(r"\b(?:lab|practical)\b", "", base_en).strip(" -:")
            base_ar = re.sub(r"(?:عملي|معمل)", "", base_ar).strip(" -:")

        score = 0
        if base_en and len(base_en) >= 4 and re.search(rf"(?<![a-z]){re.escape(base_en)}(?![a-z])", nt):
            score = max(score, len(base_en))
        if base_ar and len(base_ar) >= 4 and base_ar in nt_no_al:
            score = max(score, len(base_ar))

        if score > 0:
            if is_lab:
                if score > best_practical[0]:
                    best_practical = (score, code)
            else:
                if score > best_theory[0]:
                    best_theory = (score, code)

    # Also match linked practical twin via parent_subject_code even if its name differs
    theory_code = best_theory[1]
    practical_code = best_practical[1]
    if theory_code and not practical_code:
        for s in subjects:
            if s.get("track") == "practical" and str(s.get("parent_subject_code", "")).lower() == theory_code:
                practical_code = str(s.get("code", "")).lower()
                break

    return {"theory": theory_code, "practical": practical_code}


def match_platform_subject(topic_title: str, subjects: list[dict[str, Any]]) -> str | None:
    """Backward-compatible wrapper returning primary theory code (or practical if standalone)."""
    m = match_platform_subjects(topic_title, subjects)
    return m["theory"] or m["practical"]


def topic_matches_term(title: str, term_tag: str) -> bool:
    norm_title = to_western_digits(title)
    target = to_western_digits(term_tag).strip()
    escaped = re.escape(target)
    if re.search(rf"<\s*{escaped}\s*>", norm_title):
        return True
    if re.search(rf"(?<![0-9.]){escaped}(?![0-9.])", norm_title):
        return True
    return False


def fetch_all_topic_messages(
    tg: str, chat_id: str, topic_id: int, page_size: int = 100, max_pages: int = 50
) -> list[dict[str, Any]]:
    """Fetch ALL messages in a topic using --source live + --before-id pagination."""
    all_msgs: dict[int, dict[str, Any]] = {}
    before_id: int | None = None

    for _ in range(max_pages):
        args = [
            "messages",
            "list",
            "--json",
            "--chat",
            chat_id,
            "--topic",
            str(topic_id),
            "--source",
            "live",
            "--limit",
            str(page_size),
        ]
        if before_id is not None:
            args.extend(["--before-id", str(before_id)])

        res = run_tgcli(tg, args, timeout_sec=90)
        batch = res.get("messages") or []
        if not batch:
            break

        oldest_in_batch: int | None = None
        new_count = 0
        for m in batch:
            mid = m.get("messageId")
            if mid is None:
                continue
            mid_int = int(mid)
            if mid_int not in all_msgs:
                all_msgs[mid_int] = m
                new_count += 1
            if oldest_in_batch is None or mid_int < oldest_in_batch:
                oldest_in_batch = mid_int

        if not res.get("hasMore") or new_count == 0 or oldest_in_batch is None:
            break
        if before_id is not None and oldest_in_batch >= before_id:
            break
        before_id = oldest_in_batch
        time.sleep(0.35)

    return [all_msgs[k] for k in sorted(all_msgs.keys())]


def group_albums(messages: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """
    Reconstruct Telegram media albums from consecutive chronological messages:
    - Photo albums collapse into ONE logical album item (all member photos download together).
    - Document albums NEVER collapse (prevents dropping files 2..N or swapping filenames/bytes);
      instead, the shared caption is propagated onto each individual document item.
    """
    grouped: list[dict[str, Any]] = []
    i = 0
    n = len(messages)
    while i < n:
        cur = messages[i]
        cur_media = cur.get("media")
        cur_type = cur_media.get("type") if cur_media else None
        if cur_type not in ("photo", "document"):
            grouped.append({"primary": cur, "members": [cur], "inherited_text": None})
            i += 1
            continue

        members = [cur]
        base_ts = parse_iso_ts(cur.get("date"))
        base_from = cur.get("fromId")
        cur_has_text = bool((cur.get("text") or "").strip())

        j = i + 1
        while j < n:
            nxt = messages[j]
            nxt_media = nxt.get("media")
            if not nxt_media or nxt_media.get("type") != cur_type:
                break
            if nxt.get("fromId") != base_from:
                break
            nxt_ts = parse_iso_ts(nxt.get("date"))
            if abs(nxt_ts - base_ts) > 5.0:
                break
            if int(nxt.get("messageId", 0)) - int(members[-1].get("messageId", 0)) > 10:
                break
            nxt_has_text = bool((nxt.get("text") or "").strip())
            if cur_has_text and nxt_has_text:
                break
            members.append(nxt)
            if nxt_has_text:
                cur_has_text = True
            j += 1

        if cur_type == "photo":
            primary = next((m for m in members if (m.get("text") or "").strip()), members[0])
            grouped.append({"primary": primary, "members": members, "inherited_text": None})
        else:
            shared_text = next(
                ((m.get("text") or "").strip() for m in members if (m.get("text") or "").strip()),
                "",
            )
            for doc_msg in members:
                own_text = (doc_msg.get("text") or "").strip()
                grouped.append(
                    {
                        "primary": doc_msg,
                        "members": [doc_msg],
                        "inherited_text": None if own_text else (shared_text or None),
                    }
                )
        i = j

    return grouped


def extract_lecture_numbers(text: str, is_filename: bool = False) -> list[int]:
    """Extract lecture/chapter numbers cleanly without false matches on years/editions/mid-word letters."""
    s = norm_ar(text).lower()
    nums: list[int] = []

    if is_filename:
        stem = Path(s).stem
        # Strip browser duplicate suffixes like " (1)", " (7)" and timestamp suffixes like "_105015"
        stem = re.sub(r"\s*\(\d+\)\s*$", "", stem)
        stem = re.sub(r"[_-]\d{5,}$", "", stem)
        # Strip edition/standard tokens like PMBOK8, 8th, 2nd (even adjacent to underscores)
        stem = re.sub(r"(?<![a-z0-9])(?:pmbok\d+|\d+(?:st|nd|rd|th))(?![a-z0-9])", " ", stem)

        # Match bounded lec2,3,4 / chapters_4_5_6 / L1 / م3
        multi_pat = (
            r"(?<![a-z0-9\u0621-\u064a])"
            r"(?:lectures?|lecs?|chapters?|chs?|l|م)"
            r"\s*[_.-]?\s*(\d+(?:\s*[,&_ -]+\s*\d+)*)(?![0-9])"
        )
        for m in re.findall(multi_pat, stem):
            for d in re.findall(r"\d+", m):
                v = int(d)
                if 1 <= v <= 30 and v not in nums:
                    nums.append(v)

        # Match Arabic ordinals longest-first, removing matched spans so 12 never double-matches 2
        work = stem
        for pat, val in ARABIC_ORDINALS:
            found = re.search(rf"(?<![\u0621-\u064a]){pat}(?![\u0621-\u064a])", work)
            if found:
                if val not in nums:
                    nums.append(val)
                work = work[: found.start()] + " " + work[found.end() :]

        # Fallback small lecture number (1..15) only when cleanly delimited or after lecture/summary/course stem
        # Avoid false matches on tech/batch versions like html5, opengl3, cs25, final_25, win64
        if not nums:
            cleaned_fb = re.sub(
                r"(?<![a-z0-9])(?:html|css|opengl|glsl|webgl|python|py|jdk|es|utf|win|http|sha|md|cs|final|term|year|batch|v|ver)\s*[_.-]?\s*\d+",
                " ",
                work,
            )
            for d in re.findall(r"(?<![a-z0-9])(\d{1,2})(?![a-z0-9])", cleaned_fb):
                v = int(d)
                if 1 <= v <= 15 and v not in nums:
                    nums.append(v)
            if not nums:
                for d in re.findall(r"(?:management|managment|summary|lecture|slide|part)\s*(\d{1,2})(?!\d)", cleaned_fb):
                    v = int(d)
                    if 1 <= v <= 15 and v not in nums:
                        nums.append(v)
        return nums

    # Caption / post text: inspect first 3 lines and strip non-lecture phrases like "الترم الثاني"
    head_lines = "\n".join(s.splitlines()[:3])
    work = re.sub(
        r"(?:الترم|المستوي|الفصل\s*الدراسي|الدفعه|الطبعه)\s*(?:ال)?(?:اول(?:ي|ى)?|ثاني(?:ه)?|ثالث(?:ه)?|رابع(?:ه)?|\d+)",
        " ",
        head_lines,
    )

    # Extract Arabic ordinals (longest-first, stripping matched spans) paired with lecture/chapter keywords
    # or listed sequentially after them (e.g. "المحاضرة الثانية ، الثالثة ، والرابعة")
    has_lec_anchor = bool(re.search(r"(?:محاضر[هة]|فصل|شابتر|وحد[هة]|درس)", work))
    if has_lec_anchor:
        for pat, val in ARABIC_ORDINALS:
            regex = re.compile(rf"(?<![\u0621-\u064a])و?{pat}(?![\u0621-\u064a])")
            m = regex.search(work)
            if m:
                if val not in nums:
                    nums.append(val)
                work = work[: m.start()] + " " + work[m.end() :]

    # Bounded numeric patterns in caption (support multi-number like "Lecture 2, 3" or "محاضرة 1 و 2")
    cap_num_pat = (
        r"(?<![a-z0-9\u0621-\u064a])"
        r"(?:محاضر[هة]|فصل|شابتر|lectures?|lecs?|chapters?|chs?|م)"
        r"\s*[:#._-]?\s*(\d{1,2}(?:\s*(?:,|&|\+|و)\s*\d{1,2})*)(?![0-9])"
    )
    for m in re.findall(cap_num_pat, work):
        for d in re.findall(r"\d{1,2}", m):
            v = int(d)
            if 1 <= v <= 30 and v not in nums:
                nums.append(v)

    return nums


def parse_item_metadata(group: dict[str, Any]) -> dict[str, Any]:
    primary = group["primary"]
    members = group["members"]
    own_text = (primary.get("text") or "").strip()
    raw_text = own_text or (group.get("inherited_text") or "").strip()
    nt = norm_ar(raw_text)
    nt_lower = nt.lower()

    hashtags_raw = re.findall(r"#([^\s#]+)", raw_text)
    hashtags_norm = [norm_ar(h).lower() for h in hashtags_raw]
    ht_set = set(hashtags_norm)

    # Extract teacher name after مُدرس/مُدرسة المقرر
    teacher = ""
    tm = re.search(r"مدرس(?:ه)?\s*المق+ر+ر\s*[:：]\s*([^\n]+)", nt)
    if tm:
        t_clean = re.sub("[#\U0001F539\U0001F538\u2022]+", " ", tm.group(1))
        t_clean = re.sub(r"_+", " ", t_clean)  # convert underscores BEFORE stripping titles!
        t_clean = re.sub(r"(?<!\S)(?:د|ا|م|استاذ|استاذه|دكتور|دكتوره)\.?(?!\S)", "", t_clean)
        t_clean = re.sub(r"\s+", " ", t_clean).strip(" :-|")
        teacher = t_clean

    # Media summary
    media_list = [m["media"] for m in members if m.get("media")]
    first_media = media_list[0] if media_list else None
    media_type = first_media.get("type") if first_media else "text_only"
    file_name = (first_media.get("fileName") or "") if first_media else ""
    file_size = sum(int(m.get("fileSize") or 0) for m in media_list)
    ext = Path(file_name).suffix.lower() if file_name else ""
    has_slide_doc = ext in DOC_SLIDE_EXTS

    # Content kind (explicit #محاضرة / #مرجع / #ملخصات with real document beats incidental caption words)
    if "الفهرس" in ht_set or "فهرس" in ht_set or re.search(r"(?:^|\s)فهرس\s+", nt):
        kind = "index"
    elif ext in VIDEO_EXTS or media_type == "video":
        kind = "video"
    elif ext in AUDIO_EXTS or media_type in ("audio", "voice"):
        kind = "audio"
    elif "مرجع" in ht_set or "مراجع" in ht_set or re.search(r"مرجع\s*(?:ال)?ماد|المرجع\s*(?:الاساسي|الثانوي)", nt):
        kind = "reference"
    elif "ملخصات" in ht_set or "ملخص" in ht_set or re.search(r"^(?:ملخص|تلخيص)\b", nt):
        kind = "summary"
    elif ("محاضره" in ht_set or "محاضرات" in ht_set) and (has_slide_doc or media_type == "photo" or ext in ARCHIVE_EXTS):
        if "فيديو" in ht_set or re.search(r"تسجيل\s*(?:ال)?محاضر", nt):
            kind = "video"
        else:
            kind = "lecture"
    elif "فيديو" in ht_set or re.search(r"فيديو|تسجيل\s*(?:ال)?محاضر", nt):
        kind = "video"
    elif "اثراء" in ht_set or "مصادر" in ht_set or "learning resources" in nt_lower:
        kind = "enrichment"
    elif "تذكير" in ht_set or re.search("(?:^|\\s)(?:تذكير|تنبيه|تعميم)(?:\\s|$|!|\u2B55)", nt):
        kind = "reminder"
    elif "المشروع" in ht_set or "مشروع" in ht_set or "قالب المشروع" in nt or "تفاصيل المشروع" in nt:
        kind = "project"
    elif "محاضره" in ht_set or "محاضرات" in ht_set or re.search(r"(?:^|\s)(?:ال)?محاضر[هة]\b|جميع السلايدات", nt):
        kind = "lecture"
    elif "تقسيم الدرجات" in nt:
        kind = "grading_info"
    else:
        kind = "other"

    # Track: theory vs practical (exclude phrases like "مثال عملي" / "تطبيق عملي")
    nt_for_track = re.sub(r"(?:مثال|تطبيق|تمرين|جانب)\s*عملي", " ", nt_lower)
    has_practical_word = (
        bool(ht_set & {"عملي", "العملي", "معمل", "المعمل"})
        or bool(re.search(r"(?<![\u0621-\u064a])(?:ال)?(?:عملي|معمل|لاب)(?![\u0621-\u064a])", nt_for_track))
        or bool(re.search(r"(?<![a-z])lab(?![a-z])", nt_for_track))
        or bool(re.search(r"(?:^|[_\s-])(?:lab|عملي)(?:[_\s\d.-]|$)", norm_ar(file_name).lower()))
    )
    has_theory_word = (
        bool(ht_set & {"نظري", "النظري"})
        or bool(re.search(r"(?<![\u0621-\u064a])(?:ال)?نظري(?![\u0621-\u064a])", nt_for_track))
        or "المرجع الاساسي" in nt
        or "جميع السلايدات" in nt
    )
    if has_practical_word and not has_theory_word:
        track = "practical"
    elif has_theory_word and not has_practical_word:
        track = "theory"
    elif has_practical_word and has_theory_word:
        track = "mixed"
    else:
        track = "unknown"

    # External URLs
    urls: list[str] = []
    if isinstance(primary.get("urls"), list):
        urls.extend(str(u) for u in primary["urls"] if u)
    for u in re.findall(r"https?://[^\s<>\"']+", raw_text):
        if u not in urls:
            urls.append(u)

    # Lecture numbering & conflict detection
    cap_nums = extract_lecture_numbers(raw_text, is_filename=False)
    file_nums = extract_lecture_numbers(file_name, is_filename=True) if file_name else []
    numbering_conflict = bool(cap_nums and file_nums and set(cap_nums) != set(file_nums))

    # Special flags
    flags: list[str] = []
    if re.search(r"محذوف|ملغي|غير\s*مطلوب", nt):
        flags.append("contains_deletion_notice")
    if "المرجع الثانوي" in nt or ("مرجع" in ht_set and "ثانوي" in nt):
        flags.append("secondary_reference")
    if "المرجع الاساسي" in nt or "مرجع الماده" in nt:
        flags.append("primary_reference")
    if "جميع السلايدات" in nt or "كل السلايدات" in nt:
        flags.append("bulk_slides_pack")
    if ext in ARCHIVE_EXTS:
        flags.append("archive_file")
        fn_low = norm_ar(file_name).lower()
        if CODE_OR_TOOL_ARCHIVE_PATTERN.search(fn_low):
            flags.append("code_or_lab_or_video_archive")
    if file_size > MAX_AUTO_DOWNLOAD_BYTES:
        flags.append("oversized_media")
    if numbering_conflict:
        flags.append(f"numbering_conflict(caption={cap_nums},file={file_nums})")
    if group.get("inherited_text"):
        flags.append("inherited_album_caption")

    # Format classification
    if media_type == "photo":
        fmt = f"photo_album({len(members)})" if len(members) > 1 else "photo"
    elif media_type == "document":
        fmt = ext.lstrip(".") or "document"
    elif media_type == "webpage":
        fmt = "webpage"
    elif raw_text:
        fmt = "text_only"
    else:
        fmt = "empty"

    return {
        "primary_msg_id": int(primary["messageId"]),
        "member_msg_ids": [int(m["messageId"]) for m in members],
        "date": str(primary.get("date") or "")[:10],
        "kind": kind,
        "track": track,
        "teacher": teacher,
        "format": fmt,
        "media_type": media_type,
        "media_count": len(media_list),
        "file_name": file_name,
        "file_ext": ext,
        "file_size_bytes": file_size,
        "caption_lecture_nums": cap_nums,
        "file_lecture_nums": file_nums,
        "numbering_conflict": numbering_conflict,
        "urls": urls,
        "flags": flags,
        "text_preview": re.sub(r"\s+", " ", raw_text)[:180],
        "full_text": raw_text,
    }


def classify_topic_items(items: list[dict[str, Any]]) -> dict[str, Any]:
    """
    Two-pass Dual-Track certainty classification:
    Pass 1: Learn per-teacher track evidence across the topic (theory vs practical).
    Pass 2: Assign CONFIRMED_THEORY / CONFIRMED_PRACTICAL / INDEX_REFERENCE / NEEDS_CONFIRMATION / EXCLUDED.
    Theory and Practical stay 100% isolated by `effective_track` so each exam uses only its own instructor's sources.
    """
    teacher_tracks: dict[str, set[str]] = defaultdict(set)
    for it in items:
        if not it["teacher"]:
            continue
        if it["track"] in ("theory", "practical"):
            teacher_tracks[it["teacher"]].add(it["track"])
        elif it["kind"] == "reference" and it["track"] != "practical":
            teacher_tracks[it["teacher"]].add("theory")

    has_official_theory_docs = any(
        it["kind"] in ("lecture", "reference")
        and it["track"] != "practical"
        and it["file_ext"] in (DOC_SLIDE_EXTS | ARCHIVE_EXTS)
        for it in items
    )
    has_official_practical_docs = any(
        it["kind"] in ("lecture", "reference")
        and it["track"] == "practical"
        and it["file_ext"] in (DOC_SLIDE_EXTS | ARCHIVE_EXTS)
        for it in items
    )
    has_any_docs = any(it["media_type"] in ("document", "photo") for it in items)

    indices: list[dict[str, Any]] = []
    deletions: list[dict[str, Any]] = []

    for it in items:
        reasons: list[str] = []
        inferred_track = it["track"]
        if inferred_track == "unknown" and it["teacher"]:
            known = teacher_tracks.get(it["teacher"], set())
            if known == {"theory"}:
                inferred_track = "theory"
                reasons.append(f"track inferred=theory from teacher ({it['teacher']})")
            elif known == {"practical"}:
                inferred_track = "practical"
                reasons.append(f"track inferred=practical from teacher ({it['teacher']})")
        it["effective_track"] = inferred_track

        if "contains_deletion_notice" in it["flags"]:
            deletions.append(
                {"msg_id": it["primary_msg_id"], "kind": it["kind"], "preview": it["text_preview"]}
            )

        if it["kind"] == "index":
            it["tier"] = "INDEX_REFERENCE"
            it["decision_reason"] = "Official topic syllabus index (#الفهرس) — use to verify included/deleted lectures"
            indices.append({"msg_id": it["primary_msg_id"], "text": it["full_text"]})
            continue

        if it["format"] == "empty" or (
            it["format"] in ("text_only", "webpage") and len(it["full_text"]) < 30 and not it["urls"]
        ):
            it["tier"] = "EXCLUDED"
            it["decision_reason"] = "Empty/service message"
            continue

        if it["kind"] in ("video", "audio", "enrichment", "reminder", "project"):
            it["tier"] = "EXCLUDED"
            it["decision_reason"] = f"Non-syllabus content kind={it['kind']}"
            continue

        if "code_or_lab_or_video_archive" in it["flags"]:
            it["tier"] = "EXCLUDED"
            it["decision_reason"] = "Tool/SDK/code/video archive (not slide/PDF syllabus)"
            continue

        if "oversized_media" in it["flags"]:
            it["tier"] = "NEEDS_CONFIRMATION"
            it["decision_reason"] = f"File exceeds {MAX_AUTO_DOWNLOAD_BYTES // (1024*1024)} MB auto-download limit — confirm before downloading"
            continue

        if it["kind"] == "grading_info":
            it["tier"] = "INDEX_REFERENCE"
            it["decision_reason"] = "Grading breakdown / syllabus metadata"
            continue

        if it["numbering_conflict"]:
            it["tier"] = "NEEDS_CONFIRMATION"
            it["decision_reason"] = (
                f"CONFLICT ({inferred_track}): caption says lecture {it['caption_lecture_nums']} "
                f"but filename says {it['file_lecture_nums']} — DO NOT GUESS, confirm with user"
            )
            continue

        if inferred_track == "mixed":
            it["tier"] = "NEEDS_CONFIRMATION"
            it["decision_reason"] = "Mentions both theory & practical — confirm which track owns this file"
            continue

        if "secondary_reference" in it["flags"]:
            it["tier"] = "NEEDS_CONFIRMATION"
            it["decision_reason"] = "Marked secondary reference (#مرجع ثانوي) — confirm if needed"
            continue

        if it["file_ext"] in ARCHIVE_EXTS:
            track_lbl = "Practical" if inferred_track == "practical" else "Theory" if inferred_track == "theory" else "Unclassified"
            it["tier"] = "NEEDS_CONFIRMATION"
            it["decision_reason"] = f"{track_lbl} archive (.zip/.rar) — inspect/confirm contents before extracting into sessions"
            continue

        if it["media_type"] == "photo":
            track_lbl = "Practical" if inferred_track == "practical" else "Theory" if inferred_track == "theory" else "Unclassified"
            it["tier"] = "NEEDS_CONFIRMATION"
            it["decision_reason"] = (
                f"{track_lbl} photo/board capture ({it['media_count']} image(s)) — verify legibility & whether slides exist before converting"
            )
            continue

        # Handle text-only AND webpage-preview text posts consistently
        if it["format"] in ("text_only", "webpage"):
            has_syllabus_url = any(
                any(dom in u.lower() for dom in EXTERNAL_SYLLABUS_DOMAINS) for u in it["urls"]
            )
            if it["kind"] in ("summary", "lecture") and not has_any_docs:
                it["tier"] = "NEEDS_CONFIRMATION"
                it["decision_reason"] = (
                    "Text-only Telegram lecture/summary (no PDF/PPTX in topic) — confirm building text-based Arabic course"
                )
            elif has_syllabus_url:
                track_lbl = "practical" if inferred_track == "practical" else "theory/course"
                it["tier"] = "NEEDS_CONFIRMATION"
                it["decision_reason"] = (
                    f"External {track_lbl} channel/link ({it['urls'][0]}) — confirm if official syllabus source"
                )
            else:
                it["tier"] = "EXCLUDED"
                it["decision_reason"] = "General intro/web link post (no curriculum attachment)"
            continue

        # Direct document files (PDF / PPT / PPTX / DOCX)
        if it["kind"] == "reference" and it["file_ext"] in DOC_SLIDE_EXTS:
            if inferred_track == "practical":
                it["tier"] = "CONFIRMED_PRACTICAL"
                it["decision_reason"] = "Official practical reference (#مرجع عملي)"
            else:
                it["tier"] = "CONFIRMED_THEORY"
                it["decision_reason"] = "Primary official theory textbook/reference (#مرجع)"
            continue

        if it["kind"] == "lecture" and it["file_ext"] in DOC_SLIDE_EXTS:
            if inferred_track == "theory":
                it["tier"] = "CONFIRMED_THEORY"
                it["decision_reason"] = "; ".join(["Official theory lecture document (#محاضرة نظري)"] + reasons)
            elif inferred_track == "practical":
                it["tier"] = "CONFIRMED_PRACTICAL"
                it["decision_reason"] = "; ".join(["Official practical lecture document (#محاضرة عملي)"] + reasons)
            else:
                it["tier"] = "NEEDS_CONFIRMATION"
                it["decision_reason"] = "Lecture document lacks explicit #نظري/#عملي tag and teacher track is unproven — confirm"
            continue

        if it["kind"] == "summary" and it["file_ext"] in DOC_SLIDE_EXTS:
            has_official_for_track = (
                has_official_practical_docs if inferred_track == "practical" else has_official_theory_docs
            )
            track_lbl = "Practical" if inferred_track == "practical" else "Theory"
            if has_official_for_track:
                it["tier"] = "NEEDS_CONFIRMATION"
                it["decision_reason"] = f"{track_lbl} summary (#ملخصات) while official slides/reference exist — confirm as supplementary only"
            else:
                it["tier"] = "NEEDS_CONFIRMATION"
                it["decision_reason"] = f"{track_lbl} summary (#ملخصات) with no official instructor slides posted yet — confirm using as primary"
            continue

        it["tier"] = "NEEDS_CONFIRMATION"
        it["decision_reason"] = f"Unclassified attachment ({it['format']}) — confirm with user before use"

    counts = defaultdict(int)
    for it in items:
        counts[it["tier"]] += 1

    return {
        "teachers_detected": {k: sorted(v) for k, v in teacher_tracks.items()},
        "indices": indices,
        "deletion_notices": deletions,
        "counts": dict(counts),
        "items": items,
    }


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def inspect_zip_contents(path: Path) -> list[str]:
    if path.suffix.lower() != ".zip":
        return []
    try:
        with zipfile.ZipFile(path, "r") as zf:
            return [name for name in zf.namelist() if not name.endswith("/")]
    except zipfile.BadZipFile:
        return ["[INVALID_ZIP]"]


def load_or_init_receipt(receipt_path: Path, chat_id: str, tid: int, title: str) -> dict[str, Any]:
    if receipt_path.exists():
        try:
            existing = json.loads(receipt_path.read_text(encoding="utf-8"))
            if isinstance(existing, dict) and isinstance(existing.get("files"), list):
                existing["updated_at"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
                return existing
        except (OSError, json.JSONDecodeError):
            pass
    now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    return {
        "chat_id": chat_id,
        "topic_id": tid,
        "topic_title": title,
        "downloaded_at": now,
        "updated_at": now,
        "files": [],
    }


def upsert_receipt_entry(receipt: dict[str, Any], entry: dict[str, Any]) -> None:
    key = (entry.get("primary_msg_id"), entry.get("member_msg_id"))
    for idx, old in enumerate(receipt["files"]):
        if (old.get("primary_msg_id"), old.get("member_msg_id")) == key:
            receipt["files"][idx] = entry
            return
    receipt["files"].append(entry)


def cmd_topics(args: argparse.Namespace) -> int:
    term = to_western_digits(args.term).strip()
    tg = find_tgcli()
    chat = resolve_chat(tg, args.chat, discover=args.discover)
    chat_id = str(chat["id"])
    warmup_tgcli(tg, chat_id)

    raw_topics = run_tgcli(tg, ["topics", "list", "--json", "--chat", chat_id], timeout_sec=90)
    topics = raw_topics if isinstance(raw_topics, list) else (raw_topics.get("topics") or raw_topics.get("items") or [])
    subjects = load_existing_subjects()

    matched: list[dict[str, Any]] = []
    special: list[dict[str, Any]] = []
    for t in topics:
        tid = int(t.get("id") or t.get("topicId") or 0)
        title = str(t.get("title") or t.get("name") or "")
        wired = match_platform_subjects(title, subjects)
        entry = {
            "topic_id": tid,
            "title": title,
            "slug": slugify_topic(title),
            "platform_code": wired["theory"] or wired["practical"],
            "theory_code": wired["theory"],
            "practical_code": wired["practical"],
        }
        if topic_matches_term(title, term):
            matched.append(entry)
        elif "mcq" in norm_ar(title).lower() or "\U0001D67C\U0001D672\U0001D680" in title or tid == 440:
            special.append(entry)

    result = {
        "chat_id": chat_id,
        "chat_title": chat.get("title"),
        "term": term,
        "matched_topics": matched,
        "special_topics": special,
    }
    if args.json:
        print(json.dumps(result, ensure_ascii=False, indent=2))
        return 0

    print(f"Chat: {chat_id} | Term Filter: <{term}> | Matched Subjects: {len(matched)}")
    print("-" * 104)
    print(f"{'TopicID':<10} {'Theory/Lab Status':<24} {'Slug':<32} Title")
    print("-" * 104)
    for m in matched:
        th = f"TH:{m['theory_code']}" if m["theory_code"] else "TH:NEW"
        lb = f"LAB:{m['practical_code']}" if m["practical_code"] else "LAB:NEW"
        st = f"{th} | {lb}"
        print(f"{m['topic_id']:<10} {st:<24} {m['slug']:<32} {m['title']}")
    if special:
        print("\nSpecial Cross-Subject Topics:")
        for s in special:
            print(f"  topic={s['topic_id']} | {s['title']}")
    return 0


def cmd_scan(args: argparse.Namespace) -> int:
    term = to_western_digits(args.term).strip()
    tg = find_tgcli()
    chat = resolve_chat(tg, args.chat, discover=args.discover)
    chat_id = str(chat["id"])
    warmup_tgcli(tg, chat_id)

    raw_topics = run_tgcli(tg, ["topics", "list", "--json", "--chat", chat_id], timeout_sec=90)
    topics = raw_topics if isinstance(raw_topics, list) else (raw_topics.get("topics") or raw_topics.get("items") or [])
    subjects = load_existing_subjects()

    selected: list[dict[str, Any]] = []
    if args.topic:
        wanted = {int(x.strip()) for x in str(args.topic).split(",") if x.strip()}
        for t in topics:
            tid = int(t.get("id") or t.get("topicId") or 0)
            if tid in wanted:
                selected.append(t)
    else:
        for t in topics:
            title = str(t.get("title") or t.get("name") or "")
            if topic_matches_term(title, term):
                selected.append(t)

    if not selected:
        print(f"No topics found matching term={term} topic={args.topic}", file=sys.stderr)
        return 1

    manifest: dict[str, Any] = {
        "schema_version": 1,
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "chat_id": chat_id,
        "chat_title": chat.get("title"),
        "term": term,
        "topics": [],
    }

    for t in selected:
        tid = int(t.get("id") or t.get("topicId") or 0)
        title = str(t.get("title") or t.get("name") or "")
        wired = match_platform_subjects(title, subjects)
        msgs = fetch_all_topic_messages(tg, chat_id, tid)
        groups = group_albums(msgs)
        parsed_items = [parse_item_metadata(g) for g in groups]
        classified = classify_topic_items(parsed_items)

        manifest["topics"].append(
            {
                "topic_id": tid,
                "title": title,
                "slug": slugify_topic(title),
                "platform_code": wired["theory"] or wired["practical"],
                "theory_code": wired["theory"],
                "practical_code": wired["practical"],
                "raw_message_count": len(msgs),
                "logical_item_count": len(parsed_items),
                **classified,
            }
        )

    if args.out:
        out_path = Path(args.out)
    else:
        out_dir = DEFAULT_STAGING_ROOT / term
        out_dir.mkdir(parents=True, exist_ok=True)
        suffix = f"topic_{re.sub(r'[^0-9]+', '_', str(args.topic)).strip('_')}" if args.topic else "all_topics"
        out_path = out_dir / f"curriculum_manifest_{suffix}.json"

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")

    if args.json:
        print(json.dumps(manifest, ensure_ascii=False, indent=2))
        return 0

    print(f"Manifest saved: {out_path}")
    print("=" * 104)
    for tdata in manifest["topics"]:
        th = f"TH:{tdata['theory_code']}" if tdata.get("theory_code") else "TH:NEW"
        lb = f"LAB:{tdata['practical_code']}" if tdata.get("practical_code") else "LAB:NEW"
        c = tdata["counts"]
        print(
            f"\n[TOPIC {tdata['topic_id']}] {tdata['title']} ({th} | {lb}) | "
            f"msgs={tdata['raw_message_count']} items={tdata['logical_item_count']} | "
            f"THEORY={c.get('CONFIRMED_THEORY',0)} "
            f"PRACTICAL={c.get('CONFIRMED_PRACTICAL',0)} "
            f"CONFIRM_NEEDED={c.get('NEEDS_CONFIRMATION',0)} "
            f"INDEX={c.get('INDEX_REFERENCE',0)} "
            f"EXCLUDED={c.get('EXCLUDED',0)}"
        )
        if tdata["teachers_detected"]:
            print(f"  Teachers: {json.dumps(tdata['teachers_detected'], ensure_ascii=False)}")
        if tdata["deletion_notices"]:
            for d in tdata["deletion_notices"]:
                print(f"  [DELETION NOTICE #{d['msg_id']}]: {d['preview']}")
        for it in tdata["items"]:
            if it["tier"] == "EXCLUDED" and not args.show_excluded:
                continue
            if args.track != "all" and it["tier"] != "INDEX_REFERENCE":
                if it["effective_track"] != args.track and it["effective_track"] != "unknown":
                    continue
            ids_str = (
                f"#{it['member_msg_ids'][0]}..#{it['member_msg_ids'][-1]}"
                if len(it["member_msg_ids"]) > 1
                else f"#{it['primary_msg_id']}"
            )
            name_or_txt = it["file_name"] or it["text_preview"][:60]
            print(
                f"  - [{it['tier']:<19}] {ids_str:<14} {it['date']} | {it['format']:<16} | "
                f"track={it['effective_track']:<9} | {name_or_txt}"
            )
            print(f"      reason: {it['decision_reason']}")
    return 0


def cmd_download(args: argparse.Namespace) -> int:
    manifest_path = Path(args.manifest)
    if not manifest_path.exists():
        print(f"Manifest not found: {manifest_path}", file=sys.stderr)
        return 1

    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    chat_id = str(manifest["chat_id"])
    term = to_western_digits(str(manifest.get("term") or "3.2")).strip()

    target_topics = [
        t for t in manifest.get("topics", [])
        if not args.topic or int(t["topic_id"]) == int(args.topic)
    ]
    if not target_topics:
        print(f"Topic {args.topic} not found in manifest.", file=sys.stderr)
        return 1

    explicit_ids: set[int] = set()
    if args.ids:
        explicit_ids = {int(x.strip().lstrip("#")) for x in args.ids.split(",") if x.strip()}

    allowed_tiers: set[str] = set()
    if args.tier == "confirmed":
        allowed_tiers = {"CONFIRMED_THEORY", "CONFIRMED_PRACTICAL"}
    elif args.tier == "confirmed-theory":
        allowed_tiers = {"CONFIRMED_THEORY"}
    elif args.tier == "confirmed-practical":
        allowed_tiers = {"CONFIRMED_PRACTICAL"}

    if not explicit_ids and not allowed_tiers:
        print(
            "Safety block: specify --ids <msg_id,...> or --tier confirmed|confirmed-theory|confirmed-practical. "
            "NEEDS_CONFIRMATION and EXCLUDED items require explicit --ids approval.",
            file=sys.stderr,
        )
        return 1

    # Validate explicit IDs exist in target_topics (accept primary OR any album member ID)
    if explicit_ids:
        available_ids = {
            int(mid)
            for tdata in target_topics
            for it in tdata["items"]
            for mid in it["member_msg_ids"]
        }
        missing = sorted(explicit_ids - available_ids)
        if missing:
            print(
                f"ERROR: Requested --ids not found in manifest/topic: {missing}",
                file=sys.stderr,
            )
            return 1

    tg = find_tgcli()
    warmup_tgcli(tg, chat_id)

    total_downloaded = 0
    for tdata in target_topics:
        tid = int(tdata["topic_id"])
        slug = str(tdata.get("slug") or f"topic_{tid}")
        if args.dest:
            dest_dir = Path(args.dest) / f"{tid}_{slug}" if len(target_topics) > 1 else Path(args.dest)
        else:
            dest_dir = DEFAULT_STAGING_ROOT / term / f"{tid}_{slug}"
        dest_dir.mkdir(parents=True, exist_ok=True)

        receipt_path = dest_dir / "download_receipt.json"
        receipt = load_or_init_receipt(receipt_path, chat_id, tid, tdata["title"])

        selected_items: list[dict[str, Any]] = []
        for it in tdata["items"]:
            member_set = {int(mid) for mid in it["member_msg_ids"]}
            if explicit_ids:
                if explicit_ids & member_set:
                    selected_items.append(it)
            elif it["tier"] in allowed_tiers:
                selected_items.append(it)

        print(f"[TOPIC {tid}] {tdata['title']} -> {len(selected_items)} item(s) selected -> {dest_dir}")

        for it in selected_items:
            pid = int(it["primary_msg_id"])
            members = [int(x) for x in it["member_msg_ids"]]
            eff_track = str(it.get("effective_track") or "unknown")
            track_sub = "theory" if eff_track == "theory" else "practical" if eff_track == "practical" else "unclassified"
            item_dir = dest_dir / track_sub
            item_dir.mkdir(parents=True, exist_ok=True)

            if it["format"] in ("text_only", "webpage"):
                out_file = item_dir / f"msg_{pid}_text.md"
                urls_block = (
                    "\n## Extracted URLs\n" + "\n".join(f"- {u}" for u in it["urls"]) + "\n"
                    if it.get("urls")
                    else ""
                )
                out_file.write_text(
                    f"# Telegram Post #{pid} ({it['date']} | track={eff_track})\n\n{it['full_text']}\n{urls_block}",
                    encoding="utf-8",
                )
                upsert_receipt_entry(
                    receipt,
                    {
                        "primary_msg_id": pid,
                        "member_msg_id": pid,
                        "track": eff_track,
                        "path": str(out_file),
                        "size": out_file.stat().st_size,
                        "sha256": sha256_file(out_file),
                        "kind": "text_post",
                    },
                )
                print(f"  [SAVED TEXT/{track_sub}] #{pid} -> {out_file.name}")
                total_downloaded += 1
                continue

            if it["media_type"] == "photo":
                album_dir = item_dir / f"album_{pid}"
                album_dir.mkdir(parents=True, exist_ok=True)
                for idx, mid in enumerate(members, start=1):
                    out_file = album_dir / f"p{idx:02d}_msg_{mid}.jpg"
                    if out_file.exists() and out_file.stat().st_size > 0:
                        print(f"  [SKIP EXISTING/{track_sub}] #{mid} -> {out_file.name}")
                    else:
                        run_tgcli(
                            tg,
                            ["media", "download", "--chat", chat_id, "--id", str(mid), "--output", str(out_file)],
                            timeout_sec=120,
                            expect_json=False,
                        )
                        if not out_file.exists() or out_file.stat().st_size == 0:
                            raise RuntimeError(f"Zero-byte or missing download for photo #{mid}")
                        print(f"  [DOWNLOADED/{track_sub}] #{mid} -> {out_file.name} ({out_file.stat().st_size} bytes)")
                        time.sleep(args.delay)
                    upsert_receipt_entry(
                        receipt,
                        {
                            "primary_msg_id": pid,
                            "member_msg_id": mid,
                            "track": eff_track,
                            "path": str(out_file),
                            "size": out_file.stat().st_size,
                            "sha256": sha256_file(out_file),
                            "kind": "photo",
                        },
                    )
                    total_downloaded += 1
                continue

            # Document download (guaranteed single-document item per group_albums)
            raw_name = sanitize_filename(it["file_name"] or f"msg_{pid}.bin", fallback=f"msg_{pid}.bin")
            out_file = item_dir / f"msg_{pid}_{raw_name}"
            if out_file.exists() and out_file.stat().st_size > 0:
                print(f"  [SKIP EXISTING/{track_sub}] #{pid} -> {out_file.name}")
            else:
                run_tgcli(
                    tg,
                    ["media", "download", "--chat", chat_id, "--id", str(pid), "--output", str(out_file)],
                    timeout_sec=180,
                    expect_json=False,
                )
                if not out_file.exists() or out_file.stat().st_size == 0:
                    raise RuntimeError(f"Zero-byte or missing download for document #{pid}")
                print(f"  [DOWNLOADED/{track_sub}] #{pid} -> {out_file.name} ({out_file.stat().st_size} bytes)")
                time.sleep(args.delay)

            zip_entries = inspect_zip_contents(out_file)
            upsert_receipt_entry(
                receipt,
                {
                    "primary_msg_id": pid,
                    "member_msg_id": pid,
                    "track": eff_track,
                    "path": str(out_file),
                    "size": out_file.stat().st_size,
                    "sha256": sha256_file(out_file),
                    "kind": "document",
                    "zip_contents": zip_entries if zip_entries else None,
                },
            )
            if zip_entries:
                print(f"    [ZIP INVENTORY] {len(zip_entries)} file(s): {zip_entries[:10]}")
            total_downloaded += 1

        receipt_path.write_text(json.dumps(receipt, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"  Receipt written: {receipt_path} ({len(receipt['files'])} total tracked file(s))")

    # Post-batch session health check
    run_tgcli(tg, ["messages", "list", "--json", "--chat", chat_id, "--limit", "1"], timeout_sec=45)
    print(f"DONE: {total_downloaded} file(s) ready. Telegram session verified healthy.")
    return 0


def _render_md_table(rows: list[list[Any]]) -> str:
    clean_rows = [
        [re.sub(r"\s+", " ", str(cell or "")).replace("|", "\\|").strip() for cell in row]
        for row in rows
        if any(str(cell or "").strip() for cell in row)
    ]
    if not clean_rows:
        return ""
    width = max(len(r) for r in clean_rows)
    padded = [r + [""] * (width - len(r)) for r in clean_rows]
    head = "| " + " | ".join(padded[0]) + " |"
    sep = "| " + " | ".join(["---"] * width) + " |"
    body = ["| " + " | ".join(r) + " |" for r in padded[1:]]
    return "\n".join([head, sep, *body])


LITEPARSE_BRIDGE = REPO_ROOT / "scripts" / "liteparse_bridge.mjs"
_LITEPARSE_PROBE_CACHE: dict[str, Any] | None = None
_ARABIC_PF_RE = re.compile(r"[\uFB50-\uFDFF\uFE70-\uFEFC]")
_ARABIC_WORD_RE = re.compile(r"[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFC]{3,}")


def _normalize_arabic_pf_char(match: re.Match[str]) -> str:
    ch = match.group(0)
    cp = ord(ch)
    norm = unicodedata.normalize("NFKC", ch)
    # 25 spacing-diacritic presentation forms (0xFC5E..0xFC63, 0xFE70..0xFE7F) decompose to
    # leading ASCII space or tatweel + combining mark; strip that prefix so vocalized words never split.
    if (0xFC5E <= cp <= 0xFC63) or (0xFE70 <= cp <= 0xFE7F):
        norm = norm.lstrip(" \u0640")
    return norm


def _normalize_arabic_presentation_forms(text: str) -> str:
    if not text:
        return ""
    cleaned = text.replace("\ufeff", "")
    if not _ARABIC_PF_RE.search(cleaned):
        return cleaned
    return _ARABIC_PF_RE.sub(_normalize_arabic_pf_char, cleaned)


def _detect_corrupted_arabic_cmap(text: str) -> bool:
    """Detects Arabic PDFs whose broken CMap maps Kashida to Alef ('رساالة', 'فاي') or emits U+FFFD."""
    words = _ARABIC_WORD_RE.findall(text or "")
    if len(words) < 15:
        return False
    bad = sum(1 for w in words if "اا" in w or "\ufffd" in w)
    return bad >= 3 and (bad / float(len(words))) >= 0.02


def _is_mixed_ar_en(text: str) -> bool:
    ar_cnt = len(re.findall(r"[\u0600-\u06FF]", text or ""))
    en_cnt = len(re.findall(r"[A-Za-z]", text or ""))
    return ar_cnt >= 4 and en_cnt >= 6


def _safe_render_zoom(page_w: float, page_h: float) -> float:
    w = max(1.0, float(page_w))
    h = max(1.0, float(page_h))
    zoom = min(2.5, 1600.0 / w, 3200.0 / h, math.sqrt(20_000_000.0 / (w * h)))
    return max(0.05, zoom)


def _render_page_temp_png(page: Any, out_path: Path, fitz_mod: Any) -> Path:
    zoom = _safe_render_zoom(page.rect.width, page.rect.height)
    pix = page.get_pixmap(matrix=fitz_mod.Matrix(zoom, zoom), alpha=False)
    pix.save(str(out_path))
    return out_path


def _run_liteparse_bridge(job: dict[str, Any], timeout_sec: int = 900) -> dict[str, Any]:
    if not LITEPARSE_BRIDGE.exists():
        raise RuntimeError(f"LiteParse bridge script missing: {LITEPARSE_BRIDGE}")
    node_bin = shutil.which("node")
    if not node_bin:
        raise RuntimeError("Node.js not found on PATH; cannot invoke liteparse_bridge.mjs")

    with tempfile.TemporaryDirectory(prefix="usp_lp_") as tmp_dir:
        tmp_path = Path(tmp_dir)
        job_file = tmp_path / "job.json"
        out_file = tmp_path / "out.json"
        job_file.write_text(json.dumps(job, ensure_ascii=False), encoding="utf-8")

        proc = subprocess.run(
            [node_bin, str(LITEPARSE_BRIDGE), "--job", str(job_file), "--out", str(out_file)],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=timeout_sec,
        )
        if out_file.exists():
            data = json.loads(out_file.read_text(encoding="utf-8"))
            if proc.returncode != 0 or not data.get("ok"):
                raise RuntimeError(str(data.get("error") or proc.stderr.strip() or f"Bridge exit {proc.returncode}"))
            return data
        raise RuntimeError(proc.stderr.strip() or f"LiteParse bridge failed with exit code {proc.returncode}")


def _probe_liteparse() -> dict[str, Any]:
    global _LITEPARSE_PROBE_CACHE
    if _LITEPARSE_PROBE_CACHE is not None:
        return _LITEPARSE_PROBE_CACHE
    try:
        _LITEPARSE_PROBE_CACHE = _run_liteparse_bridge({"mode": "probe"}, timeout_sec=20)
    except Exception as exc:
        _LITEPARSE_PROBE_CACHE = {"ok": False, "available": False, "ocriaReady": False, "error": str(exc)}
    return _LITEPARSE_PROBE_CACHE


def _format_ocr_banner(backend_label: str, conf: float | None = None, reason: str = "") -> str:
    details = [f"OCR draft via {backend_label}"]
    if conf is not None:
        details.append(f"conf={conf:.2f}")
    if reason:
        details.append(reason)
    return f"[NEEDS_VISUAL_OCR | {' · '.join(details)} — verify equations, symbols, names, and diagrams on slide image]"


def _run_rapidocr_on_image(img_path: Path, engine_box: list[Any]) -> str:
    try:
        if not engine_box:
            from rapidocr_onnxruntime import RapidOCR  # type: ignore

            engine_box.append(RapidOCR())
        ocr = engine_box[0]
        res, _ = ocr(str(img_path))
        if not res:
            return ""
        lines = [str(item[1]).strip() for item in res if len(item) >= 2 and str(item[1]).strip()]
        return "\n".join(lines).strip()
    except Exception:
        return ""


def _save_pil_webp(img: Any, out_path: Path, max_width: int = 1600, quality: int = 84) -> None:
    from PIL import Image, ImageOps  # type: ignore

    img = ImageOps.exif_transpose(img)
    if img.mode not in ("RGB", "RGBA"):
        img = img.convert("RGB")
    if img.width > max_width:
        ratio = max_width / float(img.width)
        new_h = max(1, int(round(img.height * ratio)))
        img = img.resize((max_width, new_h), Image.Resampling.LANCZOS)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    img.save(out_path, format="WEBP", quality=quality, method=6)


def cmd_extract_md(args: argparse.Namespace) -> int:
    """
    Text-First Extraction Pipeline:
    Convert a PDF, PPTX, DOCX, or Photo/Album folder into:
      1. `<lecture>.md` (clean page-by-page Markdown ready for AI extraction of notes/questions)
      2. `<lecture>.pages.json` (structured array ready to populate SlideItem.content_md & content_en)
      3. Optional `slide_<k>.webp` images (1600px, quality=84) when --slides-out is specified.
    Pages with <30 chars of digital text or raw photos are tagged [NEEDS_VISUAL_OCR].
    """
    src = Path(args.input)
    if not src.exists():
        print(f"ERROR: Input path not found: {src}", file=sys.stderr)
        return 1

    lec_id = str(args.lecture or "L1").strip()
    out_dir = Path(args.out_dir) if args.out_dir else ((src if src.is_dir() else src.parent) / "extracted_md")
    out_dir.mkdir(parents=True, exist_ok=True)
    slides_out = Path(args.slides_out) if args.slides_out else None
    if slides_out:
        slides_out.mkdir(parents=True, exist_ok=True)

    url_prefix = str(args.image_url_prefix or "").rstrip("/")
    engine_choice = str(getattr(args, "engine", "auto") or "auto")
    ocr_backend_choice = str(getattr(args, "ocr_backend", "auto") or "auto")
    use_layout_tables = bool(getattr(args, "layout_tables", False))

    lp_info = _probe_liteparse() if (engine_choice != "pymupdf" or ocr_backend_choice != "rapidocr" or use_layout_tables) else {
        "available": False,
        "ocriaReady": False,
    }
    lp_available = bool(lp_info.get("available"))
    ocria_ready = bool(lp_info.get("ocriaReady"))

    if engine_choice == "liteparse" and not lp_available:
        print(
            "ERROR: --engine liteparse requested, but @llamaindex/liteparse is not installed globally. "
            "Install via: npm install -g @llamaindex/liteparse",
            file=sys.stderr,
        )
        return 1
    if (ocr_backend_choice == "ocria-nano" or use_layout_tables) and not (lp_available and ocria_ready):
        print(
            "ERROR: OCRia-nano-1.5 requested (--ocr-backend ocria-nano / --layout-tables), "
            "but models or @llamaindex/liteparse are not ready. Run: lit models pull ocria-nano",
            file=sys.stderr,
        )
        return 1

    use_liteparse_pdf = (engine_choice == "liteparse") or (engine_choice == "auto" and lp_available)
    use_ocria_ocr = (
        ocr_backend_choice == "ocria-nano"
        or (ocr_backend_choice == "auto" and lp_available and ocria_ready)
    )

    ocr_box: list[Any] = []
    pages: list[dict[str, Any]] = []

    if src.is_dir() or src.suffix.lower() in {".jpg", ".jpeg", ".png", ".webp"}:
        from PIL import Image, ImageOps  # type: ignore

        img_files = (
            sorted(
                [p for p in src.iterdir() if p.is_file() and p.suffix.lower() in {".jpg", ".jpeg", ".png", ".webp"}],
                key=lambda p: p.name.lower(),
            )
            if src.is_dir()
            else [src]
        )
        if not img_files:
            print(f"ERROR: No image files found in {src}", file=sys.stderr)
            return 1

        with tempfile.TemporaryDirectory(prefix="usp_img_ocr_") as tmp_dir:
            tmp_root = Path(tmp_dir)
            prepared: list[tuple[int, str, Path, Path, str]] = []
            for idx, img_file in enumerate(img_files, start=1):
                ref = f"{lec_id}-S{idx:03d}"
                img_url = ""
                ocr_target = img_file
                if slides_out:
                    webp_path = slides_out / f"slide_{idx}.webp"
                    with Image.open(img_file) as im:
                        _save_pil_webp(im, webp_path)
                    ocr_target = webp_path
                    img_url = f"{url_prefix}/slide_{idx}.webp" if url_prefix else str(webp_path)
                elif args.ocr:
                    # Apply EXIF orientation before OCR even when --slides-out is omitted
                    tmp_png = tmp_root / f"img_{idx}.png"
                    with Image.open(img_file) as im:
                        im_t = ImageOps.exif_transpose(im)
                        if im_t.mode not in ("RGB", "RGBA"):
                            im_t = im_t.convert("RGB")
                        im_t.save(tmp_png, format="PNG")
                    ocr_target = tmp_png
                prepared.append((idx, ref, img_file, ocr_target, img_url))

            ocria_img_map: dict[str, dict[str, Any]] = {}
            if args.ocr and use_ocria_ocr:
                batch_res = _run_liteparse_bridge(
                    {
                        "mode": "images_ocr",
                        "ocrBackend": "ocria-nano",
                        "dpi": 250,
                        "items": [{"key": str(idx), "path": str(ocr_target)} for idx, _, _, ocr_target, _ in prepared],
                    }
                )
                ocria_img_map = batch_res.get("results") or {}

            for idx, ref, img_file, ocr_target, img_url in prepared:
                ocr_text = ""
                banner = "[NEEDS_VISUAL_OCR — Inspect slide image visually with read_file to transcribe exact text, equations, and diagrams.]"
                if args.ocr:
                    if use_ocria_ocr:
                        entry = ocria_img_map.get(str(idx)) or {}
                        if entry.get("ok") and entry.get("markdown"):
                            ocr_text = str(entry["markdown"]).strip()
                            banner = _format_ocr_banner("ocria-nano", entry.get("meanConfidence"))
                    else:
                        ocr_text = _run_rapidocr_on_image(ocr_target, ocr_box)
                        if ocr_text:
                            banner = _format_ocr_banner("rapidocr")

                md_body = f"{banner}\n\n{ocr_text}".strip() if ocr_text else banner
                pages.append(
                    {
                        "slide_num": idx,
                        "ref": ref,
                        "title": f"{lec_id} — {img_file.stem}",
                        "content_md": md_body,
                        "needs_visual_ocr": True,
                        "has_visuals": True,
                        "image_url": img_url,
                    }
                )

    elif src.suffix.lower() == ".pdf":
        import fitz  # type: ignore
        from PIL import Image  # type: ignore

        doc = fitz.open(str(src))
        total_pdf_pages = len(doc)

        # Optional fast LiteParse complexity probe (6-600ms) for 2-col, table, & invisible-text detection
        complexity_by_pnum: dict[int, dict[str, Any]] = {}
        if use_liteparse_pdf and total_pdf_pages > 0:
            try:
                probe_res = _run_liteparse_bridge(
                    {"mode": "pdf", "pdfPath": str(src), "totalPages": total_pdf_pages, "runComplexity": True},
                    timeout_sec=120,
                )
                for c_item in probe_res.get("complexity") or []:
                    pnum = int(c_item.get("pageNumber") or 0)
                    if pnum > 0:
                        complexity_by_pnum[pnum] = c_item
            except Exception as exc:
                if engine_choice == "liteparse":
                    doc.close()
                    raise RuntimeError(f"LiteParse complexity inspection failed: {exc}") from exc
                use_liteparse_pdf = False

        with tempfile.TemporaryDirectory(prefix="usp_pdf_ocr_") as tmp_dir:
            tmp_root = Path(tmp_dir)
            page_records: list[dict[str, Any]] = []
            slide_num = 0

            for pno in range(total_pdf_pages):
                page = doc[pno]
                pdf_page = pno + 1
                raw_txt = _normalize_arabic_presentation_forms((page.get_text("text") or "").strip())
                images_on_page = page.get_images(full=True)
                drawings_count = len(page.get_drawings() or [])

                # Skip genuinely blank pages (no text and no images)
                if not raw_txt and not images_on_page and drawings_count == 0:
                    continue

                slide_num += 1
                ref = f"{lec_id}-S{slide_num:03d}"
                img_url = ""
                rendered_webp: Path | None = None
                if slides_out:
                    zoom = _safe_render_zoom(page.rect.width, page.rect.height)
                    pix = page.get_pixmap(matrix=fitz.Matrix(zoom, zoom), alpha=False)
                    pil_img = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
                    rendered_webp = slides_out / f"slide_{slide_num}.webp"
                    _save_pil_webp(pil_img, rendered_webp)
                    img_url = f"{url_prefix}/slide_{slide_num}.webp" if url_prefix else str(rendered_webp)

                comp = complexity_by_pnum.get(pdf_page) or {}
                comp_layout = comp.get("layout") or {}
                comp_reasons = set(comp.get("reasons") or [])
                corrupt_cmap = _detect_corrupted_arabic_cmap(raw_txt)
                sparse_text = len(re.sub(r"\s+", "", raw_txt)) < 30
                scanned_by_lp = bool(
                    comp.get("needsOcr")
                    and bool(comp_reasons & {"scanned", "no-text", "sparse-text", "invisible-text-layer", "garbled"})
                )
                needs_ocr = sparse_text or scanned_by_lp or corrupt_cmap
                has_tables_hint = (
                    (int(comp_layout.get("ruledTableCount") or 0) > 0)
                    or (int(comp_layout.get("textTableRunCount") or 0) > 0)
                )
                has_visuals = (
                    bool(images_on_page)
                    or drawings_count > 12
                    or int(comp_layout.get("figureCount") or 0) > 0
                )

                page_records.append(
                    {
                        "pno": pno,
                        "pdf_page": pdf_page,
                        "slide_num": slide_num,
                        "ref": ref,
                        "raw_txt": raw_txt,
                        "rendered_webp": rendered_webp,
                        "img_url": img_url,
                        "corrupt_cmap": corrupt_cmap,
                        "needs_ocr": needs_ocr,
                        "has_visuals": has_visuals,
                        "has_tables_hint": has_tables_hint,
                        "has_complexity": bool(comp),
                        "column_count": int(comp_layout.get("columnCount") or 1),
                        "mixed_ar_en": _is_mixed_ar_en(raw_txt),
                    }
                )

            # Classify pages into selective LiteParse buckets (single Node invocation per PDF)
            digital_2col_pages: list[int] = []
            layout_table_pages: list[int] = []
            direct_ocr_pages: list[int] = []
            image_ocr_tasks: list[dict[str, str]] = []

            for rec in page_records:
                pdf_page = rec["pdf_page"]
                if rec["needs_ocr"]:
                    if args.ocr and use_ocria_ocr:
                        if rec["corrupt_cmap"]:
                            # Corrupted CMap has valid Unicode chars so direct PDF parse skips OCR:
                            # render to image and force visual OCRia-nano-1.5 on pixels!
                            img_for_ocr = rec["rendered_webp"]
                            if not img_for_ocr or not img_for_ocr.exists():
                                img_for_ocr = _render_page_temp_png(
                                    doc[rec["pno"]], tmp_root / f"cmap_p{pdf_page}.png", fitz
                                )
                            image_ocr_tasks.append({"key": str(pdf_page), "path": str(img_for_ocr)})
                        else:
                            direct_ocr_pages.append(pdf_page)
                elif use_liteparse_pdf:
                    if use_layout_tables and ocria_ready and (not rec["mixed_ar_en"] or engine_choice == "liteparse"):
                        layout_table_pages.append(pdf_page)
                    elif engine_choice == "liteparse":
                        digital_2col_pages.append(pdf_page)
                    elif rec["column_count"] >= 2 and not rec["mixed_ar_en"]:
                        # Pure single-script multi-column digital page (e.g. 2-col IEEE):
                        # LiteParse fixes column reading order & strips headers without BiDi scrambling.
                        digital_2col_pages.append(pdf_page)

            lp_pages_by_num: dict[str, dict[str, Any]] = {}
            lp_img_ocr_by_num: dict[str, dict[str, Any]] = {}
            if digital_2col_pages or layout_table_pages or direct_ocr_pages or image_ocr_tasks:
                lp_res = _run_liteparse_bridge(
                    {
                        "mode": "pdf",
                        "pdfPath": str(src),
                        "totalPages": total_pdf_pages,
                        "ocrBackend": "ocria-nano",
                        "dpi": 250,
                        "digital2ColPages": digital_2col_pages,
                        "layoutTablePages": layout_table_pages,
                        "ocrPages": direct_ocr_pages,
                        "imageOcrTasks": image_ocr_tasks,
                    }
                )
                lp_pages_by_num = lp_res.get("pagesByNum") or {}
                lp_img_ocr_by_num = lp_res.get("imageOcrResults") or {}

            for rec in page_records:
                pdf_page = rec["pdf_page"]
                p_key = str(pdf_page)
                raw_txt = rec["raw_txt"]
                needs_ocr = rec["needs_ocr"]
                has_visuals = rec["has_visuals"]

                parts: list[str] = []
                title_source = raw_txt

                if needs_ocr:
                    ocr_draft = ""
                    banner = "[NEEDS_VISUAL_OCR]"
                    reason = "corrupted-arabic-cmap" if rec["corrupt_cmap"] else ""
                    if args.ocr:
                        if use_ocria_ocr:
                            entry = lp_img_ocr_by_num.get(p_key) or lp_pages_by_num.get(p_key) or {}
                            if entry.get("markdown"):
                                ocr_draft = str(entry["markdown"]).strip()
                                banner = _format_ocr_banner("ocria-nano", entry.get("meanConfidence"), reason)
                                if entry.get("hasFigureBlock"):
                                    has_visuals = True
                        else:
                            # RapidOCR fallback — works even when --slides-out is omitted!
                            ocr_target = rec["rendered_webp"]
                            if not ocr_target or not ocr_target.exists():
                                ocr_target = _render_page_temp_png(
                                    doc[rec["pno"]], tmp_root / f"rapid_p{pdf_page}.png", fitz
                                )
                            ocr_draft = _run_rapidocr_on_image(ocr_target, ocr_box)
                            if ocr_draft:
                                banner = _format_ocr_banner("rapidocr", None, reason)
                    elif reason:
                        banner = f"[NEEDS_VISUAL_OCR | {reason}]"

                    parts.append(banner)
                    if ocr_draft:
                        parts.append(ocr_draft)
                        title_source = ocr_draft
                    elif raw_txt and not rec["corrupt_cmap"]:
                        parts.append(raw_txt)
                else:
                    lp_entry = lp_pages_by_num.get(p_key)
                    if lp_entry and lp_entry.get("markdown"):
                        lp_md = str(lp_entry["markdown"]).strip()
                        parts.append(lp_md)
                        title_source = lp_md
                        if lp_entry.get("hasFigureBlock"):
                            has_visuals = True
                    else:
                        parts.append(raw_txt)
                        # Only run slow PyMuPDF find_tables() when complexity probe didn't rule out tables
                        should_find_tables = (not rec["has_complexity"]) or rec["has_tables_hint"]
                        if should_find_tables and hasattr(doc[rec["pno"]], "find_tables"):
                            try:
                                tf = doc[rec["pno"]].find_tables()
                                tables_md = []
                                for tb in getattr(tf, "tables", []) or []:
                                    t_md = _render_md_table(tb.extract() or [])
                                    if t_md:
                                        tables_md.append(t_md)
                                if tables_md:
                                    parts.append("\n\n".join(tables_md))
                            except Exception:
                                pass

                    if has_visuals:
                        parts.append("[HAS_VISUAL_DIAGRAMS — Verify equations/figures visually on slide image if needed]")

                first_line = next(
                    (re.sub(r"^#+\s*", "", ln.strip()) for ln in title_source.splitlines() if ln.strip()),
                    "",
                )
                pages.append(
                    {
                        "slide_num": rec["slide_num"],
                        "ref": rec["ref"],
                        "title": first_line[:110] or f"Page {rec['slide_num']}",
                        "content_md": "\n\n".join(p for p in parts if p).strip(),
                        "needs_visual_ocr": needs_ocr,
                        "has_visuals": has_visuals,
                        "image_url": rec["img_url"],
                    }
                )
        doc.close()

    elif src.suffix.lower() == ".pptx":
        from pptx import Presentation  # type: ignore
        from pptx.enum.shapes import MSO_SHAPE_TYPE  # type: ignore

        prs = Presentation(str(src))
        for idx, slide in enumerate(prs.slides, start=1):
            ref = f"{lec_id}-S{idx:03d}"
            title = ""
            blocks: list[str] = []
            has_visuals = False

            if slide.shapes.title and slide.shapes.title.text:
                title = re.sub(r"\s+", " ", slide.shapes.title.text).strip()

            visual_shape_types = {
                t
                for name in ("PICTURE", "CHART", "DIAGRAM", "LINKED_PICTURE")
                if (t := getattr(MSO_SHAPE_TYPE, name, None)) is not None
            }
            for shape in slide.shapes:
                if shape.shape_type in visual_shape_types:
                    has_visuals = True
                if getattr(shape, "has_table", False):
                    t_rows = [[cell.text for cell in row.cells] for row in shape.table.rows]
                    t_md = _render_md_table(t_rows)
                    if t_md:
                        blocks.append(t_md)
                    continue
                if getattr(shape, "has_text_frame", False):
                    if slide.shapes.title is not None and shape == slide.shapes.title:
                        continue
                    para_lines: list[str] = []
                    for para in shape.text_frame.paragraphs:
                        pt = para.text.strip()
                        if not pt:
                            continue
                        indent = "  " * int(para.level or 0)
                        para_lines.append(f"{indent}- {pt}" if para.level and para.level > 0 else pt)
                    if para_lines:
                        blocks.append("\n".join(para_lines))

            speaker_notes = ""
            if slide.has_notes_slide and slide.notes_slide.notes_text_frame:
                speaker_notes = slide.notes_slide.notes_text_frame.text.strip()
            if speaker_notes:
                blocks.append(f"**Speaker Notes:**\n{speaker_notes}")

            body_text = "\n\n".join(blocks).strip()
            needs_ocr = len(re.sub(r"\s+", "", f"{title} {body_text}")) < 25 and has_visuals
            if needs_ocr:
                body_text = ("[NEEDS_VISUAL_OCR]\n\n" + body_text).strip()
            elif has_visuals:
                body_text = (body_text + "\n\n[HAS_VISUAL_DIAGRAMS]").strip()

            pages.append(
                {
                    "slide_num": idx,
                    "ref": ref,
                    "title": title[:110] or f"Slide {idx}",
                    "content_md": body_text or title,
                    "needs_visual_ocr": needs_ocr,
                    "has_visuals": has_visuals,
                    "image_url": f"{url_prefix}/slide_{idx}.webp" if url_prefix else "",
                }
            )

    elif src.suffix.lower() == ".docx":
        import docx  # type: ignore

        d = docx.Document(str(src))
        lines: list[str] = []
        for para in d.paragraphs:
            txt = para.text.strip()
            if not txt:
                continue
            style_name = (para.style.name or "").lower() if para.style else ""
            if "heading 1" in style_name:
                lines.append(f"## {txt}")
            elif "heading 2" in style_name:
                lines.append(f"### {txt}")
            else:
                lines.append(txt)
        for tbl in d.tables:
            t_rows = [[c.text for c in r.cells] for r in tbl.rows]
            t_md = _render_md_table(t_rows)
            if t_md:
                lines.append(t_md)
        full_md = "\n\n".join(lines).strip()
        pages.append(
            {
                "slide_num": 1,
                "ref": f"{lec_id}-S001",
                "title": src.stem,
                "content_md": full_md,
                "needs_visual_ocr": len(full_md) < 30,
                "has_visuals": False,
                "image_url": "",
            }
        )
    else:
        print(
            f"ERROR: Unsupported input format '{src.suffix}'. Supported: .pdf, .pptx, .docx, or image/album directory. "
            "(For legacy .ppt, convert to .pptx/.pdf first.)",
            file=sys.stderr,
        )
        return 1

    # Write unified Markdown file + structured pages JSON
    md_path = out_dir / f"{lec_id}.md"
    json_path = out_dir / f"{lec_id}.pages.json"

    ocr_count = sum(1 for p in pages if p["needs_visual_ocr"])
    md_sections = [
        f"# {lec_id} — {src.name}",
        f"> Source: `{src.name}` | Pages/Slides: {len(pages)} | Needs Visual OCR: {ocr_count}",
        "",
    ]
    for p in pages:
        md_sections.append(f"## Slide {p['slide_num']} ({p['ref']}) — {p['title']}")
        md_sections.append("")
        md_sections.append(p["content_md"])
        md_sections.append("")

    md_path.write_text("\n".join(md_sections).strip() + "\n", encoding="utf-8")
    json_path.write_text(json.dumps(pages, ensure_ascii=False, indent=2), encoding="utf-8")

    print(
        f"EXTRACTED {len(pages)} page(s)/slide(s) | needs_visual_ocr={ocr_count}\n"
        f"  MD  : {md_path}\n"
        f"  JSON: {json_path}"
    )
    if slides_out:
        print(f"  WEBP: {slides_out}")
    if ocr_count > 0 and not args.ocr:
        ocr_name = "ocria-nano" if use_ocria_ocr else "rapidocr"
        print(f"  TIP : {ocr_count} page(s) need visual OCR — re-run with --ocr to generate automatic drafts via {ocr_name}.")
    return 0


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        description="CS25 Scientific Committee Telegram Curriculum Discovery & Safe Downloader"
    )
    sub = p.add_subparsers(dest="cmd", required=True)

    p_topics = sub.add_parser("topics", help="List topics matching a Year.Term tag (e.g. 3.2)")
    p_topics.add_argument("--term", default="3.2", help="Academic Year.Term tag (default: 3.2)")
    p_topics.add_argument("--chat", default=None, help="Optional explicit Telegram chat ID")
    p_topics.add_argument("--discover", action="store_true", help="Force chat discovery by title")
    p_topics.add_argument("--json", action="store_true", help="Output JSON")
    p_topics.set_defaults(func=cmd_topics)

    p_scan = sub.add_parser("scan", help="Scan ALL messages in topic(s) and build Dual-Track certainty manifest")
    p_scan.add_argument("--term", default="3.2", help="Academic Year.Term tag (default: 3.2)")
    p_scan.add_argument("--topic", default=None, help="Specific topic ID (or comma-separated IDs)")
    p_scan.add_argument(
        "--track",
        choices=["all", "theory", "practical"],
        default="all",
        help="Filter printed items by track (manifest always captures full Dual-Track data)",
    )
    p_scan.add_argument("--chat", default=None, help="Optional explicit Telegram chat ID")
    p_scan.add_argument("--discover", action="store_true", help="Force chat discovery by title")
    p_scan.add_argument("--out", default=None, help="Output manifest JSON path")
    p_scan.add_argument("--show-excluded", action="store_true", help="Print EXCLUDED items in stdout table")
    p_scan.add_argument("--json", action="store_true", help="Print full JSON to stdout")
    p_scan.set_defaults(func=cmd_scan)

    p_dl = sub.add_parser("download", help="Safely download ONLY approved/confirmed items from a manifest")
    p_dl.add_argument("--manifest", required=True, help="Path to manifest JSON created by `scan`")
    p_dl.add_argument("--topic", type=int, default=None, help="Restrict download to one topic ID")
    p_dl.add_argument("--ids", default=None, help="Comma-separated message IDs explicitly approved")
    p_dl.add_argument(
        "--tier",
        choices=["confirmed", "confirmed-theory", "confirmed-practical"],
        default=None,
        help="Download confirmed Theory, Practical, or both (never auto-downloads NEEDS_CONFIRMATION)",
    )
    p_dl.add_argument("--dest", default=None, help="Override download directory")
    p_dl.add_argument("--delay", type=float, default=2.0, help="Seconds between downloads (FloodWait guard)")
    p_dl.set_defaults(func=cmd_download)

    p_md = sub.add_parser(
        "extract-md",
        help="Convert PDF/PPTX/DOCX/Photo-Album into page-by-page .md + .pages.json (+ optional WebP)",
    )
    p_md.add_argument("--input", required=True, help="Path to .pdf, .pptx, .docx, image file, or album directory")
    p_md.add_argument("--lecture", default="L1", help="Lecture/chapter ID prefix (e.g. L1, L2)")
    p_md.add_argument("--out-dir", default=None, help="Output directory for <lecture>.md & <lecture>.pages.json")
    p_md.add_argument("--slides-out", default=None, help="Optional directory to render slide_<k>.webp images")
    p_md.add_argument(
        "--image-url-prefix",
        default="",
        help="Optional public URL prefix for image_url in .pages.json (e.g. /slides/comp/L1)",
    )
    p_md.add_argument(
        "--ocr",
        action="store_true",
        help="Run local OCR draft (OCRia-nano-1.5 when installed, else RapidOCR) on scanned, broken-CMap, or photo pages",
    )
    p_md.add_argument(
        "--engine",
        choices=["auto", "pymupdf", "liteparse"],
        default="auto",
        help="PDF extraction engine: auto (smart PyMuPDF + LiteParse 2-col/OCR), pymupdf, or liteparse",
    )
    p_md.add_argument(
        "--ocr-backend",
        choices=["auto", "ocria-nano", "rapidocr"],
        default="auto",
        help="OCR engine used when --ocr is enabled (default: auto -> ocria-nano if installed, else rapidocr)",
    )
    p_md.add_argument(
        "--layout-tables",
        action="store_true",
        help="Run OCRia-nano-1.5 LayoutNet + TableNet table reconstruction on digital PDF pages",
    )
    p_md.set_defaults(func=cmd_extract_md)

    return p


def main() -> int:
    parser = build_parser()
    args = parser.parse_args()
    try:
        return int(args.func(args))
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
