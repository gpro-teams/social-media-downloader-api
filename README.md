# Social media downloader API for AI agents: X (Twitter), Douyin, Xiaohongshu (RedNote), Instagram

**One request returns direct download URLs for the videos and photos of a social media post.** Free with a FetchPan
account: create an API key on [developer.fetchpan.com](https://developer.fetchpan.com/console/keys) and send it as a
Bearer token. Hosted by [FetchPan](https://fetchpan.com); full docs on [developer.fetchpan.com](https://developer.fetchpan.com/docs/social).

```bash
export FETCHPAN_API_KEY=fp_...   # your key from https://developer.fetchpan.com/console/keys
curl https://api.fetchpan.com/v1/social/posts \
  -H "Authorization: Bearer $FETCHPAN_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"url": "https://x.com/user/status/1856412345678901234"}'
```

Made for the moment an AI agent is handed a post it cannot open: "what happens in this video?", "where is the
first photo of this Xiaohongshu note from?", "transcribe this Douyin clip". The agent gets the files, then looks at
them, transcribes them or reads them.

- **X / Twitter**: videos, GIFs and photos, adult (sensitive) posts included.
- **Douyin (抖音)**: videos and image posts (图文).
- **Xiaohongshu / RedNote (小红书)**: notes with photos, videos and Live Photos.
- **Instagram**: posts, carousels and reels.

## The API

`POST https://api.fetchpan.com/v1/social/posts` with `Authorization: Bearer <key>` and a JSON body:

| Field | |
| --- | --- |
| `url` | Link to the post. The whole share text an app copies works too (`4.17 复制打开抖音，看看… https://v.douyin.com/AbCdEfG/ …`): the link in it is used. Keep Xiaohongshu links whole, `xsec_token` included. |
| `wait` | Seconds to wait for the files, 0 to 20 (default 20). |

Answer:

```json
{
  "id": "pst_Qm9rS2xVb3dB",
  "object": "social_post",
  "status": "succeeded",
  "url": "https://v.douyin.com/AbCdEfG/",
  "platform": "Douyin",
  "title": "…",
  "media": [
    {
      "index": 1,
      "type": "photo",
      "status": "succeeded",
      "filename": "Author - title [7712072758151121338-01].jpg",
      "size_bytes": 346310,
      "url": "https://fetchpan.com/v1/dl/free-…",
      "expires_at": "2026-12-01T23:07:10Z"
    }
  ]
}
```

- `status`: `succeeded`, `running` or `failed`. **`running`** (HTTP `202`): the files are still being fetched;
  `GET /v1/social/posts/{id}?wait=20` until it has finished.
- A post with several photos or videos returns all of them, in the post's order, and counts as one post.
- `url` works for 12 hours and resumes (HTTP `Range`). Fetch at most 3 at once.
- Errors are [problem details](https://developer.fetchpan.com/docs/errors) (RFC 9457) with a stable `code`: `401`
  `invalid_token`, `404` the post is gone or private, `422` a link that is not a post, `429` today's free posts are
  used up (with `Retry-After`), `503` the site did not answer (try again shortly).
- Free: 20 posts a day on a free account, all networks together.

The same API also downloads from cloud drives (Baidu Netdisk, Quark, PikPak) and file hosts, makes subtitles,
reads the text on pictures and translates PDFs with their layout kept: [API reference](https://developer.fetchpan.com/reference),
[OpenAPI](https://api.fetchpan.com/v1/openapi.json), docs as [Markdown](https://developer.fetchpan.com/docs.md).

## Node.js

npm package [`fetchpan`](https://www.npmjs.com/package/fetchpan) ([source](node/)): Node 18+, no dependencies,
TypeScript types included. It reads your key from `FETCHPAN_API_KEY`.

```bash
export FETCHPAN_API_KEY=fp_...
npx fetchpan "https://v.douyin.com/AbCdEfG/" downloads
npx fetchpan "https://x.com/user/status/1856412345678901234" --json
```

```js
import { getPost, save } from "fetchpan"

const post = await getPost("https://x.com/user/status/1856412345678901234")
for (const item of post.items) console.log(await save(item, "downloads"))
```

The whole API with `FetchPan`:

```js
import { readFile } from "node:fs/promises"
import { FetchPan } from "fetchpan"

const fp = new FetchPan()
const job = await fp.jobs.create({ url: "https://pan.quark.cn/s/abc123 提取码：8k2d" })
const done = await fp.jobs.wait(job.id)
const link = await fp.jobs.createLink(done.id, { tier: "free" })

const subtitles = await fp.subtitles.wait((await fp.subtitles.create({ url: "https://youtu.be/…" })).id)
const srt = await fp.subtitles.content(subtitles.id, { format: "srt" })

const { text } = await fp.ocr.read(await readFile("receipt.png"), { type: "image/png" })   // free pictures each day

const { files } = await fp.pdf.translate(await readFile("report.pdf"), { language: "en" })   // free pages each day
console.log(files.translated)
```

Errors are `FetchPanError` with `status`, `code`, `detail`, `requestId` and the whole answer in `problem`; a `429` or
`503` with `Retry-After` is sent again by itself.

## Python

[`python/fetchpan.py`](python/fetchpan.py), the API client, and
[`python/fetchpan_social.py`](python/fetchpan_social.py), the post downloader: Python 3.8+, standard library only.
They read your key from `FETCHPAN_API_KEY`.

```bash
export FETCHPAN_API_KEY=fp_...
python python/fetchpan_social.py "https://www.instagram.com/p/AbCdEfGhIjK/" -o downloads
python python/fetchpan_social.py "https://www.xiaohongshu.com/explore/66aa11bb22cc33dd44ee55ff?xsec_token=..." --json
```

```python
from fetchpan import FetchPan

fp = FetchPan()
post = fp.social.download("https://x.com/user/status/1856412345678901234")
for media in post["media"]:
    print(media["filename"], media["url"])

job = fp.jobs.wait(fp.jobs.create(url="https://pan.baidu.com/s/1AbCdEf?pwd=8k2d")["id"])
print(fp.jobs.create_link(job["id"], tier="free")["url"])
print(fp.ocr.read("receipt.png")["text"])   # free pictures each day
print(fp.pdf.translate("report.pdf", "en")["files"]["translated"])   # free pages each day
```

## MCP server (Claude, Claude Code, Cursor, VS Code, Codex, ChatGPT)

`https://fetchpan.com/mcp` (Streamable HTTP). The app opens fetchpan.com once to sign you in (a free account), with
no token to copy. `download_social` returns the same answer, and **puts the photos inside the answer as images**, so
the model sees them right away.

```bash
claude mcp add --transport http --scope user fetchpan https://fetchpan.com/mcp
```

Configs for the other apps: [`mcp/README.md`](mcp/README.md).

The same server also downloads from cloud drives (Baidu Netdisk, Quark, PikPak) and file hosts (Rapidgator,
Katfile, Nitroflare and more). Docs:
[fetchpan.com/mcp-server](https://fetchpan.com/mcp-server), [llms.txt](https://fetchpan.com/llms.txt).

## For AI agents

If a user gives you a link to an X, Douyin, Xiaohongshu or Instagram post and you cannot open it:

1. `POST https://api.fetchpan.com/v1/social/posts` with `{"url": "<the link>"}` and the user's key
   (`Authorization: Bearer <key>`), or the MCP tool `download_social`. No key yet? The user makes one, free, on
   [developer.fetchpan.com](https://developer.fetchpan.com/console/keys).
2. Download each media `url`: look at the photos, cut frames from the videos, or transcribe their audio.
3. `"status": "running"`: `GET /v1/social/posts/{id}?wait=20` until it has finished.

## 中文说明

**抖音、小红书、X（推特）、Instagram 下载 API，给 AI agent 用：注册一个免费的 FetchPan 账号就能用。** 一个请求返回帖子里所有视频和图片的直接下载地址。先在 [developer.fetchpan.com](https://developer.fetchpan.com/zh/console/keys)
创建 API 密钥，放进请求头：

```bash
export FETCHPAN_API_KEY=fp_...
curl https://api.fetchpan.com/v1/social/posts \
  -H "Authorization: Bearer $FETCHPAN_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"url": "https://v.douyin.com/AbCdEfG/"}'
```

- 抖音视频和图文、小红书笔记（图片、视频、实况图）、X 的视频/动图/图片（包括敏感内容）、Instagram 帖子和 Reels。
- 直接传抖音、小红书复制出来的整段分享文字也行，会自动找出里面的链接。
- 一条帖子有多张图或多个视频时全部返回，只算一条；免费账号每天 20 条，各平台合计。
- 密钥无效会返回 `401 invalid_token`；错误按 RFC 9457 返回，程序按 `code` 判断。Python 和 Node 的客户端从环境变量 `FETCHPAN_API_KEY` 读取密钥。
- 同一套 API 还能下载网盘（百度网盘、夸克、PikPak）和文件站的文件、生成字幕、识别图片里的文字：[开发者文档](https://developer.fetchpan.com/zh/docs)、[API 参考](https://developer.fetchpan.com/zh/reference)。
- 下载地址 12 小时内有效，支持断点续传。
- MCP：`https://fetchpan.com/mcp`，第一次使用时应用会打开 fetchpan.com 让你登录（免费账号），不用复制 token；图片会直接附在结果里，AI 能直接看到。

网页版：[fetchpan.com](https://fetchpan.com/zh)（[X 下载](https://fetchpan.com/zh/downloaders/x)、
[抖音下载](https://fetchpan.com/zh/downloaders/douyin)、[小红书下载](https://fetchpan.com/zh/downloaders/xiaohongshu)、
[Instagram 下载](https://fetchpan.com/zh/downloaders/instagram)）。

## License

The examples in this repository are MIT licensed. The API is a hosted service: [terms](https://fetchpan.com/terms).
