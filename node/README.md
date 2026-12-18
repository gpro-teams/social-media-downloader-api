# fetchpan

Download the videos and photos of **X (Twitter), Douyin (抖音), Xiaohongshu / RedNote (小红书) and Instagram**
posts. Uses the [FetchPan](https://fetchpan.com) API, free with a FetchPan account: create an API token on
[fetchpan.com/developers](https://fetchpan.com/developers) and put it in `FETCHPAN_TOKEN`. Node 18+, no dependencies.

```bash
export FETCHPAN_TOKEN=fp_...
npx fetchpan "https://x.com/user/status/1856412345678901234"
npx fetchpan "https://v.douyin.com/AbCdEfG/" downloads
npx fetchpan "https://www.xiaohongshu.com/explore/66aa11bb22cc33dd44ee55ff?xsec_token=..." --json
```

The whole share text an app copies works too (`4.17 复制打开抖音，看看… https://v.douyin.com/AbCdEfG/ …`).

```js
import { getPost, save } from "fetchpan"

const post = await getPost("https://www.instagram.com/p/AbCdEfGhIjK/")
// { status: "succeeded", site: "Instagram", title: "…", items: [{ filename, size_bytes, download_url }] }
for (const item of post.items) console.log(await save(item, "downloads"))
```

- A post with several photos or videos returns all of them, in order, and counts as one post (20 free a day on a free account, all networks together).
- `download_url` works for 12 hours and resumes (HTTP Range).
- Made for AI agents handed a post they cannot open: get the files, then look at them or transcribe them.

The same over HTTP: `GET https://fetchpan.com/v1/web/social?url=<post link>` with `Authorization: Bearer <token>`. As an MCP server (photos come back as
images): `https://fetchpan.com/mcp`. Docs and Python: [github.com/gpro-teams/social-media-downloader-api](https://github.com/gpro-teams/social-media-downloader-api).
