# fetchpan

The [FetchPan API](https://developer.fetchpan.com) for Node: files from cloud drive shares (Baidu Netdisk, Quark,
PikPak, 123pan…) and file hosts, the videos and photos of **X (Twitter), Douyin (抖音), Xiaohongshu / RedNote (小红书)
and Instagram** posts, subtitles, the text on pictures and PDF translation. Node 18+, no dependencies, TypeScript types included.
Create an API key on [developer.fetchpan.com](https://developer.fetchpan.com/console/keys) and put it in
`FETCHPAN_API_KEY`.

```bash
export FETCHPAN_API_KEY=fp_...
npx fetchpan "https://x.com/user/status/1856412345678901234"
npx fetchpan "https://v.douyin.com/AbCdEfG/" downloads
npx fetchpan "https://www.xiaohongshu.com/explore/66aa11bb22cc33dd44ee55ff?xsec_token=..." --json
```

The whole share text an app copies works too (`4.17 复制打开抖音，看看… https://v.douyin.com/AbCdEfG/ …`).

```js
import { getPost, save } from "fetchpan"

const post = await getPost("https://www.instagram.com/p/AbCdEfGhIjK/")
// { status: "succeeded", site: "Instagram", title: "…", items: [{ filename, size_bytes, download_url, type }] }
for (const item of post.items) console.log(await save(item, "downloads"))
```

## The whole API

```js
import { FetchPan, FetchPanError } from "fetchpan"

const fp = new FetchPan()   // or new FetchPan({ apiKey: "fp_..." })

// a cloud drive share: start a job, wait for it, get a download link
const job = await fp.jobs.create({ url: "https://pan.quark.cn/s/abc123 提取码：8k2d" })
const done = await fp.jobs.wait(job.id)
const link = await fp.jobs.createLink(done.id, { tier: "free" })   // or "fast", from your traffic

// a share with several files answers 422 pick_required: pick one and send it back
try {
  await fp.jobs.create({ url: "https://pan.baidu.com/s/1AbCdEf?pwd=8k2d" })
} catch (e) {
  if (e instanceof FetchPanError && e.code === "pick_required") {
    const { share_id, files } = e.problem
    await fp.jobs.create({ share_id, file_id: files[0].id })
  }
}

// a whole folder of a Quark share, subfolders included: see what it uses, then take each file as it gets ready
const share = await fp.shares.open({ url: "https://pan.quark.cn/s/abc123", password: "8k2d" })
const quote = await fp.folders.quote(share.id)
if (quote.complete && !quote.unknown_sizes) {
  const folder = await fp.folders.create({ share_id: share.id, max_cost_bytes: quote.cost_bytes })
  for await (const file of fp.folders.ready(folder.id)) {
    const { url } = await fp.folders.createLink(file)   // never more than the file's part of the quote
    console.log(file.path, file.name, url)
  }
}

// subtitles of a video, and a translation
const subs = await fp.subtitles.wait((await fp.subtitles.create({ url: "https://youtu.be/…" })).id)
const srt = await fp.subtitles.content(subs.id, { format: "srt" })
await fp.subtitles.translate(subs.id, "en")

// the text on a picture (free pictures each day; members 3,000 a month)
const { text } = await fp.ocr.read(pngBytes, { type: "image/png" })

// a PDF in another language, its layout kept
const { files } = await fp.pdf.translate(pdfBytes, { language: "en", filename: "report.pdf" })
console.log(files.translated)

// a member's drive: keep a job's file, get it again any time
const kept = await fp.drive.wait((await fp.drive.save(job.id)).id)
console.log((await fp.drive.createLink(kept.id)).url)

// balance and today's free allowance
const me = await fp.account.get()
```

| | |
| --- | --- |
| `fp.jobs` | `create`, `get`, `list`, `all` (every page), `cancel`, `createLink`, `wait` |
| `fp.shares` | `open`, `files` |
| `fp.folders` | `quote`, `create`, `get`, `cancel`, `files` (every page), `ready` (each file as it gets ready), `createLink` |
| `fp.social` | `createPost`, `getPost`, `download` (waits for the files) |
| `fp.subtitles` | `create`, `get`, `transcribe`, `content`, `translate`, `translation`, `wait` |
| `fp.ocr` | `read` |
| `fp.pdf` | `translate`, `create`, `upload`, `get`, `list`, `retry`, `delete`, `wait` |
| `fp.drive` | `get`, `files`, `all`, `save`, `file`, `wait`, `createLink`, `delete` |
| `fp.account`, `fp.sites`, `fp.packages`, `fp.checkout` | `get`, `list`, `list`, `create` / `get` |

Errors are `FetchPanError` with `status`, `code` (stable: branch on it), `detail`, `requestId` and the whole answer in
`problem`. A `429` or `503` with `Retry-After` is sent again by itself (`maxRetries`, default 2). Pass
`{ idempotencyKey }` to a POST to send it again safely.

Docs: [developer.fetchpan.com/docs](https://developer.fetchpan.com/docs) ·
[API reference](https://developer.fetchpan.com/reference) · [OpenAPI](https://api.fetchpan.com/v1/openapi.json) ·
MCP server for AI apps: `https://fetchpan.com/mcp`. Source and Python:
[github.com/gpro-teams/social-media-downloader-api](https://github.com/gpro-teams/social-media-downloader-api).
