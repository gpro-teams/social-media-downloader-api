#!/usr/bin/env python3
"""Download the videos and photos of an X (Twitter), Douyin, Xiaohongshu (RedNote) or Instagram post.

Uses the FetchPan API (https://developer.fetchpan.com), free with a FetchPan account: create an API key on
https://developer.fetchpan.com/console/keys and put it in FETCHPAN_API_KEY. Python 3.8+, standard library only;
keep fetchpan.py (the API client) next to this file.

    export FETCHPAN_API_KEY=fp_...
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
import urllib.request

from fetchpan import VERSION, FetchPan, FetchPanError

UA = "fetchpan-social-python/%s (+https://github.com/gpro-teams/social-media-downloader-api)" % VERSION


def get_post(url, wait=300, token=None):
    """The post's files, once ready:
    {"status": "succeeded", "site": "x", "title": "...", "items": [
        {"filename": "...", "size_bytes": 128450, "download_url": "https://fetchpan.com/v1/dl/...", "type": "photo"}]}

    ``url`` may also be the whole share text an app copies ("复制打开抖音 ... https://v.douyin.com/..."):
    the link in it is used. Waits up to ``wait`` seconds while the files are being fetched.

    ``token``: your FetchPan API key (https://developer.fetchpan.com/console/keys); by default FETCHPAN_API_KEY."""
    post = FetchPan(api_key=token, user_agent=UA).social.download(url, timeout=wait)
    items = [{"item": m.get("index"), "status": m.get("status"), "filename": m.get("filename"),
              "size_bytes": m.get("size_bytes"), "download_url": m.get("url"), "expires_at": m.get("expires_at"),
              "type": m.get("type")} for m in post["media"]]
    return {"status": post["status"], "post_url": post.get("url"), "site": post.get("platform"),
            "title": post.get("title"), "items": items, "post": post}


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
        sys.exit(str(error))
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
