#!/usr/bin/env node
// Download the videos and photos of an X (Twitter), Douyin, Xiaohongshu (RedNote) or Instagram post.
// Uses the FetchPan API (https://developer.fetchpan.com), free with a FetchPan account: create an API key on
// https://developer.fetchpan.com/console/keys and put it in FETCHPAN_API_KEY. Node 18+, no dependencies.
//
//   export FETCHPAN_API_KEY=fp_...
//   npx fetchpan "https://x.com/user/status/1856412345678901234"
//   node fetchpan-social.mjs "https://v.douyin.com/AbCdEfG/" downloads
//
// As a module:
//   import { getPost } from "fetchpan"
//   const post = await getPost("https://www.instagram.com/p/AbCdEfGhIjK/")
// The whole API (jobs, cloud drive shares, subtitles, OCR, account): `import { FetchPan } from "fetchpan"`.

import { createWriteStream, realpathSync } from "node:fs"
import { mkdir } from "node:fs/promises"
import { join } from "node:path"
import { Readable } from "node:stream"
import { pipeline } from "node:stream/promises"
import { fileURLToPath } from "node:url"

import { FetchPan, VERSION } from "./client.mjs"

export { API_BASE, FetchPan, FetchPanError, VERSION } from "./client.mjs"

const UA = `fetchpan-social-node/${VERSION} (+https://github.com/gpro-teams/social-media-downloader-api)`

/** The post's files once ready: { status, site, title, items: [{ filename, size_bytes, download_url }] }.
 *  `url` may be the whole share text an app copies; the link in it is used. Waits up to `wait` seconds.
 *  `token`: your FetchPan API key (https://developer.fetchpan.com/console/keys); by default FETCHPAN_API_KEY. */
export async function getPost(url, { wait = 300, token } = {}) {
  const fp = new FetchPan({ apiKey: token, userAgent: UA })
  const post = await fp.social.download(url, { timeoutS: wait })
  return {
    status: post.status,
    post_url: post.url,
    site: post.platform,
    title: post.title,
    items: post.media.map((m) => ({
      item: m.index, status: m.status, filename: m.filename, size_bytes: m.size_bytes, download_url: m.url,
      expires_at: m.expires_at, type: m.type,
    })),
    post,
  }
}

/** A file name the disk takes: no path characters, at most `limit` bytes. A long title is shortened;
 *  the " [post id-01]" at its end, which tells a post's files apart, is kept. */
function safeName(name, limit = 200) {
  const clean = (name || "file").replace(/[\\/:*?"<>|\x00-\x1f]+/g, " ").trim() || "file"
  const [, head, tail] = clean.match(/^(.*?)((?: \[[^\]]*\])?(?:\.[A-Za-z0-9]{1,5})?)$/)
  let title = head
  while (title && Buffer.byteLength(title + tail) > limit) title = title.slice(0, -1)
  return (title.trimEnd() + tail).trim() || "file"
}

/** Download one file of the post into `folder`; resolves to its path. */
export async function save(item, folder = ".") {
  await mkdir(folder, { recursive: true })
  const path = join(folder, safeName(item.filename))
  const res = await fetch(item.download_url, { headers: { "User-Agent": UA } })
  if (!res.ok || !res.body) throw new Error(`download failed: ${res.status}`)
  await pipeline(Readable.fromWeb(res.body), createWriteStream(path))
  return path
}

/** The command line: `fetchpan "<post link>" [folder]` (or `--json` to print the files only). */
const USAGE = `usage: fetchpan "<post link>" [folder]     save the post's videos and photos
       fetchpan "<post link>" --json             print the files' download URLs only
Posts on X (Twitter), Douyin, Xiaohongshu (RedNote) and Instagram. Free with a FetchPan account:
set FETCHPAN_API_KEY to an API key from https://developer.fetchpan.com/console/keys`

export async function main(args = process.argv.slice(2)) {
  if (args.includes("-h") || args.includes("--help")) return console.log(USAGE)
  const json = args.includes("--json")
  const [url, out = "."] = args.filter((a) => a !== "--json")
  if (!url) {
    console.error(USAGE)
    process.exit(2)
  }
  try {
    const post = await getPost(url)
    if (json) return console.log(JSON.stringify(post, null, 2))
    const ready = (post.items ?? []).filter((item) => item.download_url)
    if (!ready.length) throw new Error(`no file ready (${post.status}): ${JSON.stringify(post)}`)
    for (const item of ready) console.log(await save(item, out))
  } catch (error) {
    console.error(error.message)
    process.exit(1)
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) await main()
