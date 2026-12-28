#!/usr/bin/env python3
"""
Unified Study Platform — Cloud Video & Captions Sync to Cloudflare R2
---------------------------------------------------------------------
1. Ensures the Cloudflare R2 bucket CORS policy permits cross-origin GET/HEAD
   with Range requests and exposes Content-Range, Content-Length, Accept-Ranges,
   and ETag headers (required by the 256 KB Service Worker & IndexedDB chunk
   streamer in public/sw.js and src/lib/videoDownloadCache.ts).
2. Incrementally syncs all media under public/videos/** (MP4/WebM/captions/posters,
   excluding manifest.json which stays local on Vercel/GH Pages) using single-PUT
   uploads up to 100 MB so R2 ETags equal exact plain MD5 hashes (zero redundant
   re-uploads on subsequent CI runs).
3. With --verify-public, proves every local file exists in R2 with exact byte size
   AND runs a live HTTPS Range (206 Partial Content) + CORS preflight/header check
   against R2_PUBLIC_URL before CI is allowed to prune public/videos/*/.
"""

from __future__ import annotations

import argparse
import hashlib
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

ROOT = Path(__file__).resolve().parent.parent
VIDEOS_DIR = ROOT / "public" / "videos"
VIDEO_ASSET_EXTS = {".mp4", ".webm", ".json", ".webp", ".png", ".jpg", ".jpeg"}
SKIP_FILENAMES = {"manifest.json"}
CORS_TEST_ORIGIN = "https://unified-study-platform.vercel.app"
SINGLE_PUT_THRESHOLD_BYTES = 100 * 1024 * 1024  # 100 MB (R2 single-PUT limit is 5 GB)

REQUIRED_EXPOSE_HEADERS = {
    "content-range",
    "content-length",
    "accept-ranges",
    "etag",
}


def make_r2_client() -> Tuple[Any, str, str]:
    import boto3
    from botocore.config import Config as BotoConfig

    account_id = os.environ["R2_ACCOUNT_ID"].strip()
    access_key = os.environ["R2_ACCESS_KEY_ID"].strip()
    secret_key = os.environ["R2_SECRET_ACCESS_KEY"].strip()
    bucket = os.environ["R2_BUCKET"].strip()
    public_url = os.environ.get("R2_PUBLIC_URL", "").strip().rstrip("/")

    client = boto3.client(
        "s3",
        endpoint_url=f"https://{account_id}.r2.cloudflarestorage.com",
        aws_access_key_id=access_key,
        aws_secret_access_key=secret_key,
        region_name="auto",
        config=BotoConfig(retries={"max_attempts": 4, "mode": "standard"}),
    )
    return client, bucket, public_url


def content_type_for(path: Path) -> str:
    name = path.name.lower()
    if name.endswith(".captions.json") or path.suffix.lower() == ".json":
        return "application/json; charset=utf-8"
    return {
        ".mp4": "video/mp4",
        ".webm": "video/webm",
        ".webp": "image/webp",
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
    }.get(path.suffix.lower(), "application/octet-stream")


def file_hashes_and_size(path: Path) -> Tuple[str, str, int]:
    md5 = hashlib.md5()
    sha = hashlib.sha256()
    size = 0
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            md5.update(chunk)
            sha.update(chunk)
            size += len(chunk)
    return md5.hexdigest(), sha.hexdigest(), size


def discover_video_assets(subject_filter: Optional[str] = None) -> List[Path]:
    if not VIDEOS_DIR.exists():
        return []
    files: List[Path] = []
    for p in sorted(VIDEOS_DIR.rglob("*")):
        if not p.is_file():
            continue
        if p.name in SKIP_FILENAMES:
            continue
        if p.suffix.lower() not in VIDEO_ASSET_EXTS:
            continue
        rel = p.relative_to(VIDEOS_DIR)
        if len(rel.parts) < 2:
            # Top-level metadata files stay local; only subject folders are synced & pruned
            continue
        subj = rel.parts[0].lower()
        if subject_filter and subj != subject_filter.lower():
            continue
        files.append(p)
    return files


def to_r2_key(path: Path) -> str:
    return "videos/" + path.relative_to(VIDEOS_DIR).as_posix()


def list_r2_objects(client: Any, bucket: str, prefix: str = "videos/") -> Dict[str, Tuple[str, int]]:
    objects: Dict[str, Tuple[str, int]] = {}
    paginator = client.get_paginator("list_objects_v2")
    for page in paginator.paginate(Bucket=bucket, Prefix=prefix):
        for obj in page.get("Contents", []):
            key = obj["Key"]
            etag = obj.get("ETag", "").strip('"')
            size = int(obj.get("Size", 0))
            objects[key] = (etag, size)
    return objects


def cors_rule_supports_video_streaming(rule: Dict[str, Any]) -> bool:
    origins = {str(o).strip() for o in rule.get("AllowedOrigins", [])}
    methods = {str(m).strip().upper() for m in rule.get("AllowedMethods", [])}
    headers = {str(h).strip().lower() for h in rule.get("AllowedHeaders", [])}
    expose = {str(h).strip().lower() for h in rule.get("ExposeHeaders", [])}

    if "*" not in origins:
        return False
    if not {"GET", "HEAD"}.issubset(methods):
        return False
    if "*" not in headers and "range" not in headers:
        return False
    if not REQUIRED_EXPOSE_HEADERS.issubset(expose):
        return False
    return True


def ensure_r2_cors(client: Any, bucket: str) -> None:
    from botocore.exceptions import ClientError

    existing_rules: List[Dict[str, Any]] = []
    try:
        resp = client.get_bucket_cors(Bucket=bucket)
        existing_rules = list(resp.get("CORSRules", []))
        if any(cors_rule_supports_video_streaming(r) for r in existing_rules):
            print("[R2 CORS] Bucket CORS already allows GET/HEAD + Range + Content-Range.")
            return
    except ClientError as exc:
        code = exc.response.get("Error", {}).get("Code", "")
        if code not in ("NoSuchCORSConfiguration", "404"):
            print(f"[R2 CORS] Warning reading bucket CORS ({code}): {exc}")

    video_rule = {
        "AllowedOrigins": ["*"],
        "AllowedMethods": ["GET", "HEAD"],
        "AllowedHeaders": ["*"],
        "ExposeHeaders": [
            "Content-Range",
            "Content-Length",
            "Accept-Ranges",
            "ETag",
            "Content-Type",
        ],
        "MaxAgeSeconds": 86400,
    }

    # Replace wildcard rule if present, otherwise append cleanly alongside any custom rules
    next_rules = [r for r in existing_rules if "*" not in set(r.get("AllowedOrigins", []))]
    next_rules.append(video_rule)

    try:
        client.put_bucket_cors(Bucket=bucket, CORSConfiguration={"CORSRules": next_rules})
        print("[R2 CORS] Updated bucket CORS policy for cross-origin 256 KB Range streaming.")
    except ClientError as exc:
        code = exc.response.get("Error", {}).get("Code", "")
        print(
            f"[R2 CORS] Warning: could not update bucket CORS ({code}); "
            "will verify live CORS headers via --verify-public."
        )


def sync_videos_to_r2(client: Any, bucket: str, files: List[Path], force: bool = False) -> Tuple[int, int]:
    from boto3.s3.transfer import TransferConfig
    from botocore.exceptions import ClientError

    print(f"[R2 Videos] Listing existing objects in s3://{bucket}/videos/ ...")
    existing = list_r2_objects(client, bucket, prefix="videos/")
    transfer_cfg = TransferConfig(multipart_threshold=SINGLE_PUT_THRESHOLD_BYTES)

    uploaded = 0
    skipped = 0
    uploaded_mb = 0.0

    for idx, path in enumerate(files, 1):
        key = to_r2_key(path)
        md5_hex, sha256_hex, size = file_hashes_and_size(path)
        prev = existing.get(key)

        if not force and prev is not None:
            prev_etag, prev_size = prev
            if prev_size == size and prev_etag == md5_hex:
                skipped += 1
                continue
            if prev_size == size and "-" in prev_etag:
                # Handle legacy multipart uploads via sha256 metadata if present
                try:
                    head = client.head_object(Bucket=bucket, Key=key)
                    if head.get("Metadata", {}).get("sha256") == sha256_hex:
                        skipped += 1
                        continue
                except ClientError as exc:
                    print(f"[R2 Videos] head_object fallback for {key} ({exc}); will re-upload as single PUT.")

        mb = size / (1024 * 1024)
        print(f"[R2 Videos] Uploading ({idx}/{len(files)}): {key} ({mb:.2f} MB) ...")
        client.upload_file(
            str(path),
            bucket,
            key,
            ExtraArgs={
                "ContentType": content_type_for(path),
                "CacheControl": "public, max-age=31536000, immutable",
                "Metadata": {"sha256": sha256_hex},
            },
            Config=transfer_cfg,
        )
        uploaded += 1
        uploaded_mb += mb

    print(
        f"[R2 Videos] Sync complete: uploaded={uploaded} ({uploaded_mb:.2f} MB), "
        f"skipped={skipped}, total={len(files)}"
    )
    return uploaded, skipped


def probe_public_url(url: str, headers: Dict[str, str], max_bytes: int = 2048) -> Optional[Tuple[int, Dict[str, str], bytes]]:
    req = urllib.request.Request(
        url,
        method="GET",
        headers={"User-Agent": "UnifiedStudyPlatform-CI/1.0", **headers},
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            hdrs = {k.lower(): v.strip() for k, v in resp.headers.items()}
            return resp.status, hdrs, resp.read(max_bytes)
    except urllib.error.HTTPError as exc:
        print(f"[R2 Verify] FAIL: HTTP {exc.code} for {url}", file=sys.stderr)
        return None
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        print(f"[R2 Verify] FAIL: network error for {url}: {exc}", file=sys.stderr)
        return None


def verify_live_cors_and_range(public_url: str, sample_mp4_key: str, sample_cap_key: Optional[str]) -> bool:
    if not public_url:
        print("[R2 Verify] FAIL: R2_PUBLIC_URL is empty.", file=sys.stderr)
        return False

    mp4_url = f"{public_url}/{sample_mp4_key}"
    mp4_res = probe_public_url(mp4_url, {"Origin": CORS_TEST_ORIGIN, "Range": "bytes=0-1023"})
    if mp4_res is None:
        return False

    status, hdrs, body = mp4_res
    acao = hdrs.get("access-control-allow-origin", "")
    cr = hdrs.get("content-range", "")
    if status != 206 or len(body) != 1024:
        print(f"[R2 Verify] FAIL: expected HTTP 206 (1024 B), got HTTP {status} ({len(body)} B) for {mp4_url}", file=sys.stderr)
        return False
    if acao not in ("*", CORS_TEST_ORIGIN):
        print(f"[R2 Verify] FAIL: missing/invalid Access-Control-Allow-Origin={acao!r} for {mp4_url}", file=sys.stderr)
        return False
    if not cr.lower().startswith("bytes 0-1023/"):
        print(f"[R2 Verify] FAIL: missing/invalid Content-Range={cr!r} for {mp4_url}", file=sys.stderr)
        return False

    print(f"[R2 Verify] OK MP4 Range+CORS: {sample_mp4_key} -> HTTP {status}, ACAO={acao}, Content-Range={cr}")

    if sample_cap_key:
        cap_url = f"{public_url}/{sample_cap_key}"
        cap_res = probe_public_url(cap_url, {"Origin": CORS_TEST_ORIGIN}, max_bytes=256)
        if cap_res is None:
            return False
        c_status, c_hdrs, _ = cap_res
        c_acao = c_hdrs.get("access-control-allow-origin", "")
        if c_status != 200 or c_acao not in ("*", CORS_TEST_ORIGIN):
            print(f"[R2 Verify] FAIL: Captions HTTP {c_status}, ACAO={c_acao!r} for {cap_url}", file=sys.stderr)
            return False
        print(f"[R2 Verify] OK Captions CORS: {sample_cap_key} -> HTTP {c_status}, ACAO={c_acao}")

    return True


def verify_all_uploaded(client: Any, bucket: str, public_url: str, files: List[Path]) -> bool:
    remote = list_r2_objects(client, bucket, prefix="videos/")
    missing: List[str] = []
    size_mismatches: List[str] = []
    sample_mp4: Optional[str] = None
    sample_cap: Optional[str] = None

    for path in files:
        key = to_r2_key(path)
        local_size = path.stat().st_size
        entry = remote.get(key)
        if entry is None:
            missing.append(key)
            continue
        _, remote_size = entry
        if remote_size != local_size:
            size_mismatches.append(f"{key} (local={local_size}, r2={remote_size})")
            continue
        if sample_mp4 is None and path.suffix.lower() == ".mp4":
            sample_mp4 = key
        if sample_cap is None and path.name.lower().endswith(".captions.json"):
            sample_cap = key

    if missing or size_mismatches:
        print(
            f"[R2 Verify] FAIL: missing={len(missing)}, size_mismatches={len(size_mismatches)}",
            file=sys.stderr,
        )
        for item in (missing + size_mismatches)[:10]:
            print(f"  - {item}", file=sys.stderr)
        return False

    print(f"[R2 Verify] OK: all {len(files)} video/caption assets exist on R2 with exact byte sizes.")
    if sample_mp4:
        return verify_live_cors_and_range(public_url, sample_mp4, sample_cap)
    return True


def main() -> int:
    parser = argparse.ArgumentParser(description="Sync public/videos assets to Cloudflare R2.")
    parser.add_argument("--subject", default="", help="Optional subject subfolder filter (e.g. cg, alg).")
    parser.add_argument("--force", action="store_true", help="Re-upload even if ETag/size matches.")
    parser.add_argument(
        "--verify-public",
        action="store_true",
        help="Verify every asset exists on R2 and passes live HTTPS Range+CORS probe.",
    )
    parser.add_argument(
        "--skip-cors-update",
        action="store_true",
        help="Do not call put_bucket_cors before uploading.",
    )
    args = parser.parse_args()

    files = discover_video_assets(args.subject.strip() or None)
    if not files:
        print("[R2 Videos] No video assets found under public/videos/*/. Nothing to sync.")
        return 0

    client, bucket, public_url = make_r2_client()

    if not args.skip_cors_update:
        ensure_r2_cors(client, bucket)

    sync_videos_to_r2(client, bucket, files, force=args.force)

    if args.verify_public:
        if not verify_all_uploaded(client, bucket, public_url, files):
            return 1

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
