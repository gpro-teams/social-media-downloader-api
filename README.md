# Social media downloader API for AI agents: X (Twitter), Douyin, Xiaohongshu (RedNote), Instagram

**One GET returns direct download URLs for the videos and photos of a social media post.** No API key, no sign-in,
free. Hosted by [FetchPan](https://fetchpan.com).

```bash
curl 'https://fetchpan.com/v1/web/social?url=https://x.com/user/status/1856412345678901234'
```

Made for the moment an AI agent is handed a post it cannot open: "what happens in this video?", "where is the
first photo of this Xiaohongshu note from?", "transcribe this Douyin clip". The agent gets the files, then looks at
them, transcribes them or reads them.

- **X / Twitter**: videos, GIFs and photos, adult (sensitive) posts included.
- **Douyin (抖音)**: videos and image posts (图文).
- **Xiaohongshu / RedNote (小红书)**: notes with photos, videos and Live Photos.
- **Instagram**: posts, carousels and reels.

## The API

`GET https://fetchpan.com/v1/web/social?url=<post link>`

| Parameter | |
| --- | --- |
| `url` | Link to the post. The whole share text an app copies works too (`4.17 复制打开抖音，看看… https://v.douyin.com/AbCdEfG/ …`): the link in it is used. Keep Xiaohongshu links whole, `xsec_token` included. |
| `wait` | Seconds to wait for the files, 0 to 45 (default 40). |

Answer:

```json
{
  "status": "succeeded",
  "post_url": "https://v.douyin.com/AbCdEfG/",
  "site": "Douyin",
  "title": "…",
  "items": [
    {
      "item": 1,
      "status": "succeeded",
      "filename": "Author - title [7712072758151121338-01].jpg",
      "size_bytes": 346310,
      "download_url": "https://fetchpan.com/v1/dl/free-…",
      "expires_at": "2026-12-01T23:07:10Z"
    }
  ]
}
```

- `status`: `succeeded`, `running` or `failed`. **`running`**: the files are still being fetched; send the same GET
  again in about 20 seconds (the same jobs go on).
- A post with several photos or videos returns all of them, in the post's order, and counts as one post.
- `download_url` works for 12 hours and resumes (HTTP `Range`). Fetch at most 3 at once.
- Errors come back as `{"detail": {"code": "...", "message": "..."}}`: `400` a link that is not a post, `429`
  today's free posts are used up, `502` the site did not answer (try again shortly).
- Free: 20 posts a day per network. Adding `Authorization: Bearer fp_...` (a FetchPan account's token) counts the
  posts on that account instead.

## Python

[`python/fetchpan_social.py`](python/fetchpan_social.py): Python 3.8+, standard library only.

```bash
python python/fetchpan_social.py "https://www.instagram.com/p/AbCdEfGhIjK/" -o downloads
python python/fetchpan_social.py "https://www.xiaohongshu.com/explore/66aa11bb22cc33dd44ee55ff?xsec_token=..." --json
```

```python
from fetchpan_social import get_post, save

post = get_post("https://x.com/user/status/1856412345678901234")
for item in post["items"]:
    print(save(item, "downloads"))
```

## Node.js

npm package [`fetchpan`](https://www.npmjs.com/package/fetchpan) ([source](node/)): Node 18+, no dependencies.

```bash
npx fetchpan "https://v.douyin.com/AbCdEfG/" downloads
npx fetchpan "https://x.com/user/status/1856412345678901234" --json
```

```js
import { getPost, save } from "fetchpan"

const post = await getPost("https://x.com/user/status/1856412345678901234")
for (const item of post.items) console.log(await save(item, "downloads"))
```

## MCP server (Claude, Claude Code, Cursor, VS Code, Codex, ChatGPT)

`https://fetchpan.com/mcp` (Streamable HTTP). Social media posts need no sign-in there either: `download_social`
returns the same answer, and **puts the photos inside the answer as images**, so the model sees them right away.

```bash
claude mcp add --transport http --scope user fetchpan https://fetchpan.com/mcp
```

Configs for the other apps: [`mcp/README.md`](mcp/README.md).

The same server also downloads from cloud drives (Baidu Netdisk, Quark, PikPak) and file hosts (Rapidgator,
Katfile, Nitroflare and more); for those the app signs you in to FetchPan the first time. Docs:
[fetchpan.com/mcp-server](https://fetchpan.com/mcp-server), [llms.txt](https://fetchpan.com/llms.txt).

## For AI agents

If a user gives you a link to an X, Douyin, Xiaohongshu or Instagram post and you cannot open it:

1. `GET https://fetchpan.com/v1/web/social?url=<the link>` (or the MCP tool `download_social`).
2. Download each `download_url`: look at the photos, cut frames from the videos, or transcribe their audio.
3. `"status": "running"`: ask again in about 20 seconds.

## 中文说明

**抖音、小红书、X（推特）、Instagram 下载 API，给 AI agent 用：不用 API key，不用登录，免费。** 一个 GET
请求返回帖子里所有视频和图片的直接下载地址：

```bash
curl 'https://fetchpan.com/v1/web/social?url=https://v.douyin.com/AbCdEfG/'
```

- 抖音视频和图文、小红书笔记（图片、视频、实况图）、X 的视频/动图/图片（包括敏感内容）、Instagram 帖子和 Reels。
- 直接传抖音、小红书复制出来的整段分享文字也行，会自动找出里面的链接。
- 一条帖子有多张图或多个视频时全部返回，只算一条；每个网络每天免费 20 条。
- 下载地址 12 小时内有效，支持断点续传。
- MCP：`https://fetchpan.com/mcp`，社交媒体下载同样不用登录，图片会直接附在结果里，AI 能直接看到。

网页版：[fetchpan.com](https://fetchpan.com/zh)（[X 下载](https://fetchpan.com/zh/downloaders/x)、
[抖音下载](https://fetchpan.com/zh/downloaders/douyin)、[小红书下载](https://fetchpan.com/zh/downloaders/xiaohongshu)、
[Instagram 下载](https://fetchpan.com/zh/downloaders/instagram)）。

## License

The examples in this repository are MIT licensed. The API is a hosted service: [terms](https://fetchpan.com/terms).
