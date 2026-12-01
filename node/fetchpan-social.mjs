#!/usr/bin/env node
// Download the videos and photos of an X (Twitter), Douyin, Xiaohongshu (RedNote) or Instagram post.
// Uses the free FetchPan API (https://fetchpan.com): no API key, no sign-in. Node 18+, no dependencies.
//
//   npx fetchpan "https://x.com/user/status/1856412345678901234"
//   node fetchpan-social.mjs "https://v.douyin.com/AbCdEfG/" downloads
//
// As a module:
//   import { getPost } from "./fetchpan-social.mjs"
//   const post = await getPost("https://www.instagram.com/p/AbCdEfGhIjK/")

import { createWriteStream, realpathSync } from "node:fs"
import { mkdir } from "node:fs/promises"
import { join } from "node:path"
import { Readable } from "node:stream"
import { pipeline } from "node:stream/promises"
import { fileURLToPath } from "node:url"

const API = "https://fetchpan.com/v1/web/social"
const UA = "fetchpan-social-node/1.0 (+https://github.com/gpro-teams/social-media-downloader-api)"

/** The post's files once ready: { status, site, title, items: [{ filename, size_bytes, download_url }] }.
 *  `url` may be the whole share text an app copies; the link in it is used. Asks again while "running". */
export async function getPost(url, { wait = 40, attempts = 10 } = {}) {
  const query = new URLSearchParams({ url, wait: String(wait) })
  let post = {}
  for (let i = 0; i < attempts; i++) {
    const res = await fetch(`${API}?${query}`, { headers: { "User-Agent": UA, Accept: "application/json" } })
    post = await res.json().catch(() => ({}))
    if (!res.ok) {
      const detail = post.detail ?? {}
      throw new Error(`FetchPan: ${detail.code ?? res.status}: ${detail.message ?? res.statusText}`)
    }
    if (post.status !== "running") return post
    await new Promise((r) => setTimeout(r, 20_000))
  }
  return post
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
Posts on X (Twitter), Douyin, Xiaohongshu (RedNote) and Instagram. No key, no sign-in: https://fetchpan.com`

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
