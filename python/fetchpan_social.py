#!/usr/bin/env python3
"""Download the videos and photos of an X (Twitter), Douyin, Xiaohongshu (RedNote) or Instagram post.

Uses the FetchPan API (https://fetchpan.com), free with a FetchPan account: create an API token on
https://fetchpan.com/developers and put it in FETCHPAN_TOKEN. Python 3.8+, standard library only.

    export FETCHPAN_TOKEN=fp_...
    python fetchpan_social.py "https://x.com/user/status/1856412345678901234"
    python fetchpan_social.py "https://v.douyin.com/AbCdEfG/" -o downloads
    python fetchpan_social.py "https://www.xiaohongshu.com/explore/..." --json   # file URLs only

As a library:

    from fetchpan_social import get_post
    post = get_post("https://www.instagram.com/p/AbCdEfGhIjK/")
    for item in post["items"]:
        print(item["filename"], item["download_url"])
"""

import argparse
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

API = "https://fetchpan.com/v1/web/social"
UA = "fetchpan-social-python/1.1 (+https://github.com/gpro-teams/social-media-downloader-api)"


class FetchPanError(Exception):
    """FetchPan could not give the post's files: ``code`` says why (signin_required, daily_limit, no_video, ...)."""

    def __init__(self, code, message):
        super().__init__(f"{code}: {message}")
        self.code = code


def get_post(url, wait=40, attempts=10, token=None):
    """The post's files, once ready:
    {"status": "succeeded", "site": "X", "title": "...", "items": [
        {"filename": "...", "size_bytes": 128450, "download_url": "https://fetchpan.com/v1/dl/...", ...}]}

    ``url`` may also be the whole share text an app copies ("复制打开抖音 ... https://v.douyin.com/..."):
    the link in it is used. While the files are still being fetched ("running") it asks again.

    ``token``: your FetchPan API token (https://fetchpan.com/developers); by default FETCHPAN_TOKEN."""
    token = token or os.environ.get("FETCHPAN_TOKEN", "").strip()
    if not token:
        raise FetchPanError("signin_required", "Set FETCHPAN_TOKEN to your API token: create one, free, on "
                            "https://fetchpan.com/developers.")
    query = urllib.parse.urlencode({"url": url, "wait": wait})
    headers = {"User-Agent": UA, "Accept": "application/json", "Authorization": f"Bearer {token}"}
    post = {}
    for _ in range(attempts):
        request = urllib.request.Request(f"{API}?{query}", headers=headers)
        try:
            with urllib.request.urlopen(request, timeout=wait + 30) as response:
                post = json.load(response)
        except urllib.error.HTTPError as error:
            try:
                detail = json.loads(error.read() or b"{}").get("detail") or {}
            except ValueError:
                detail = {}
            raise FetchPanError(detail.get("code", str(error.code)), detail.get("message", error.reason)) from None
        if post.get("status") != "running":
            return post
        time.sleep(20)
    return post


def _safe_name(name, limit=200):
    """A file name the disk takes: no path characters, at most ``limit`` bytes. A long title is
    shortened; the " [post id-01]" at its end, which tells a post's files apart, is kept."""
    name = re.sub(r'[\\/:*?"<>|\x00-\x1f]+', " ", name).strip() or "file"
    match = re.match(r"^(.*?)((?: \[[^\]]*\])?(?:\.[A-Za-z0-9]{1,5})?)$", name)
    title, tail = match.group(1), match.group(2)
    while title and len((title + tail).encode("utf-8")) > limit:
        title = title[:-1]
    return (title.rstrip() + tail).strip() or "file"


def save(item, folder="."):
    """Download one file of the post into ``folder``; returns its path."""
    os.makedirs(folder, exist_ok=True)
    path = os.path.join(folder, _safe_name(item["filename"]))
    request = urllib.request.Request(item["download_url"], headers={"User-Agent": UA})
    with urllib.request.urlopen(request, timeout=300) as response, open(path, "wb") as out:
        while True:
            chunk = response.read(1 << 16)
            if not chunk:
                break
            out.write(chunk)
    return path


def main():
    parser = argparse.ArgumentParser(description="Download a social media post's videos and photos (FetchPan API).")
    parser.add_argument("url", help="link to the post (or the share text that holds it)")
    parser.add_argument("-o", "--out", default=".", help="folder to save the files in")
    parser.add_argument("--json", action="store_true", help="print the post's files as JSON, download nothing")
    args = parser.parse_args()
    try:
        post = get_post(args.url)
    except FetchPanError as error:
        sys.exit(f"FetchPan: {error}")
    if args.json:
        print(json.dumps(post, ensure_ascii=False, indent=2))
        return
    ready = [item for item in post.get("items", []) if item.get("download_url")]
    if not ready:
        sys.exit(f"FetchPan: no file ready ({post.get('status')}): {json.dumps(post, ensure_ascii=False)}")
    for item in ready:
        print(save(item, args.out))


if __name__ == "__main__":
    main()
